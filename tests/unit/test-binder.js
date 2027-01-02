/* FE-158, FE-159 (02.01.2027): eigener Binder und geteilter Link. Die Logik wird ausgefuehrt, alle Karten sind gesetzt. */
'use strict';
const { test } = require('node:test'), assert = require('node:assert/strict'), fs = require('fs'), path = require('path');
const W = path.join(__dirname, '../..'), lies = (f) => fs.readFileSync(path.join(W, f), 'utf8');
const B = require(path.join(W, 'js/binder-buch.js')), D = require(path.join(W, 'js/binder.js'));
const k = (id, e, p, c = 1) => ({ id, n: id, s: 'AAA', nr: '1', v: '', c, p, e, b: 'https://images.pokemontcg.io/' + id + '.png', cm: '', st: null });
const ids = (seiten) => seiten.map((s) => s.map((x) => x && x.id));
const auto = (dazu) => B.einstellung(Object.assign({ c: 2, r: 1 }, dazu));

test('automatisch: je Element, teuerste zuerst, ohne Preis hinten; neue Seite je Element abschaltbar', () => {
    const l = [k('a', 'Water', 1), k('b', 'Grass', null), k('c', 'Grass', 2), k('d', 'Grass', 5), k('t', 'Trainer', 9)];
    assert.deepEqual(ids(B.seitenBauen(l, auto())), [['d', 'c'], ['b'], ['a'], ['t']]);
    assert.deepEqual(ids(B.seitenBauen(l, auto({ neu: false }))), [['d', 'c'], ['b', 'a'], ['t']]);
    assert.deepEqual(ids(B.seitenBauen([k('a', 'Water', 1, 3)], auto({ einzeln: true }))), [['a', 'a'], ['a']]);
});
test('keine Karte geht verloren, auch nicht mit unbekanntem Element, und ein leerer Binder hat eine Seite', () => {
    const l = ['Grass', 'Quatsch', '', undefined].map((e, i) => k('k' + i, e, 1));
    assert.deepEqual(B.seitenBauen(l, auto()).flat().map((x) => x.id).sort(), ['k0', 'k1', 'k2', 'k3']);
    assert.deepEqual(B.seitenBauen([], auto()), [[]]);
});
test('von Hand: Lücken bleiben, Neues kommt hinten dazu, Entferntes hinterlässt ein leeres Fach', () => {
    const S = B.einstellung({ c: 2, r: 1, ordnung: 'hand', plan: ['b', null, 'weg', 'a'] });
    assert.deepEqual(ids(B.seitenBauen([k('a', 'Grass', 1), k('b', 'Fire', 1), k('neu', 'Fire', 1)], S)), [['b', null], [null, 'a'], ['neu']]);
});
test('verschieben tauscht zwei Fächer und verliert nichts, auch ans Ende', () => {
    assert.deepEqual(B.tausche(['a', 'b', null], 0, 1), ['b', 'a']);
    assert.deepEqual(B.tausche(['a', 'b'], 0, 4), [null, 'b', null, null, 'a']);
    const s = B.seitenBauen([k('a', 'Grass', 1), k('b', 'Fire', 1)], auto());
    assert.deepEqual(B.planAus(s, 2), ['a', null, 'b'], 'der Plan hält jede Karte auf ihrer Seite');
});
test('Einstellungen aus fremder Hand bleiben in Grenzen', () => {
    const e = B.einstellung({ c: 99, r: -3, farbe: 'url(x)', plan: 'x', ordnung: 'boese' });
    assert.deepEqual([e.c, e.r, e.farbe, e.plan, e.ordnung], [6, 1, 'Beere', [], 'auto']);
    assert.equal(B.einstellung({ farbe: '#12ab34' }).farbe, '#12ab34');
});
test('der geteilte Binder trägt Karten, Farbe, Fächer und Reihenfolge, aber keine Kennung', () => {
    const l = [Object.assign(k('Mew|AAA|1|reverse', 'Psychic', 1.5, 2), { cm: 'https://www.cardmarket.com/de/Pokemon/Products?idProduct=1', st: { art: 'play', x: .8, y: .4, w: .18 } }), k('Abra|AAA|2', 'Psychic', null)];
    const b = Object.assign(B.einstellung({ c: 4, r: 2, farbe: 'Petrol', ordnung: 'hand', plan: ['Abra|AAA|2', null, 'Mew|AAA|1|reverse'] }), { name: 'Tausch', uid: 'geheim', link: { id: 'alt' } });
    const text = D.packe(b, l, '2027-01-02'), e = D.entpacke(text);
    assert.ok(!text.includes('geheim') && !text.includes('alt"'));
    assert.deepEqual([e.name, e.stand, e.binder.farbe, e.binder.c, e.binder.r], ['Tausch', '2027-01-02', 'Petrol', 4, 2]);
    assert.deepEqual(ids(B.seitenBauen(e.karten, B.einstellung(e.binder))), [['k1', null, 'k0']]);
    assert.deepEqual([e.karten[0].p, e.karten[0].c, e.karten[1].p, e.karten[0].st.x], [1.5, 2, null, .8]);
});
test('ein gefälschter Binder bringt keine fremden Adressen und keine falschen Zahlen herein', () => {
    const e = D.entpacke(JSON.stringify({ v: 1, name: 'x'.repeat(999), k: [['<b>', 'S', '1', '', 'viele', 'gratis', 'Grass', 'javascript:alert(1)', 'https://boese.test/', ['constructor', 9, -1, 9]], 'quatsch'] }));
    assert.equal(e.karten.length, 1); const q = e.karten[0];
    assert.deepEqual([q.b, q.cm, q.p, q.c, q.st, e.name.length], ['', '', null, 1, null, 40]);
    for (const t of ['', '{', 'null', '{"v":2,"k":[]}', '{"v":1}']) assert.equal(D.entpacke(t), null, t);
});
test('dazulegen verdoppelt nichts, die Anzahl folgt der Liste', () => {
    assert.deepEqual(D.dazu([{ id: 'a', n: 1 }], [{ id: 'a', n: 3 }, { id: 'b', n: 1 }]), [{ id: 'a', n: 3 }, { id: 'b', n: 1 }]);
});
test('die Gästeseite kann nur lesen: keine Datenbank-Bibliothek, kein Schreiben, nur dieser Speicher', () => {
    const html = lies('binder.html'), gast = lies('js/binder-gast.js').replace(/\/\*[\s\S]*?\*\//g, '');
    assert.ok(!/firestore-compat|firebase-auth|firebase-app/.test(html)); assert.match(html, /noindex/);
    assert.ok(!/method\s*:|\.set\(|\.update\(|commit/.test(gast)); assert.match(gast, /gast: true/);
    for (const f of [...html.matchAll(/(?:src|href)="((?:js|css|images)\/[^"?]+)/g)].map((m) => m[1]).filter((f) => !f.includes('firebase-credentials'))) assert.ok(fs.existsSync(path.join(W, f)), f);
});
test('das geteilte Dokument passt zu den Regeln der geteilten Decks', () => {
    const regel = /match \/shared_decks[\s\S]*?hasOnly\(\[([^\]]+)\]/.exec(lies('firestore.rules'))[1].match(/'(\w+)'/g).map((x) => x.slice(1, -1));
    const block = /s\.set\(link, \{([^\n]*)\}\);/.exec(lies('js/binder.js'))[1], felder = [...block.matchAll(/(?:^|, )\s*(\w+):/g)].map((m) => m[1]);
    assert.deepEqual(felder.filter((f) => !regel.includes(f)), []); assert.ok(felder.length >= 4);
});
test('fremde Farbe oder fremdes Element wie „constructor“ bleibt ohne Wirkung, ohne „Preise zeigen“ geht kein Preis hinaus', () => {
    assert.equal(B.einstellung({ farbe: 'constructor' }).farbe, 'Beere');
    assert.equal(B.seitenBauen([k('a', 'constructor', 1)], auto()).flat().length, 1);
    assert.equal(D.entpacke(D.packe(Object.assign(auto({ preise: false }), { name: 'X' }), [k('a', 'Fire', 7)], '2027-01-02')).karten[0].p, null);
    assert.equal(D.entpacke(JSON.stringify({ v: 1, name: 'x', k: [['a', 'S', '1', '', 1, 1, 'Fire', 'https://boese.test/zaehler.png', '', 0]] })).karten[0].b, '', 'Bilder nur von bekannten Servern');
});
test('jede Karte steht im Plan einmal, auch wenn Doppelte einzeln liegen', () => {
    assert.deepEqual(B.planAus(B.seitenBauen([k('a', 'Fire', 1, 3)], auto({ einzeln: true })), 2), ['a']);
});
test('das offene Buch liegt über dem Seitenkopf, sonst sind Schließen und Teilen nicht antippbar', () => {
    const ohne = (s) => s.replace(/\/\*[\s\S]*?\*\//g, ''), lies = (d) => ohne(fs.readFileSync(path.join(W, d), 'utf8'));
    const z = (css, waehler) => [...css.matchAll(/([^{}]+)\{([^{}]*)\}/g)].filter((m) => waehler.test(m[1])).map((m) => /z-index:\s*(\d+)/.exec(m[2])).filter(Boolean).map((m) => +m[1]);
    const buch = z(lies('css/binder.css'), /^\s*\.bb\s*$/), kopf = ['css/styles.css', 'css/pokeball-menu.css', 'css/mobile-responsive.css', 'css/ui-components.css'].flatMap((d) => z(lies(d), /header-flex-row|pokeball-wrapper|bottom-nav|app-header/));
    assert.equal(buch.length, 1); assert.ok(kopf.length > 0, 'kein Seitenkopf gefunden');
    assert.ok(buch[0] > Math.max(...kopf), `Buch ${buch[0]}, Kopf ${Math.max(...kopf)}`);
});
