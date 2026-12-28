/* FE-138 (Hausi 23.12.2026): „Warum diese Karten?“ in der Deck-Analyse.
 * js/karten-gruende.js wird ausgefuehrt; die Pflegedatei wird auf Form geprueft. */
const { test } = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const path = require('path');
const vm = require('vm');
const lies = (p) => fs.readFileSync(path.join(__dirname, '../..', p), 'utf8');

let sprache = 'de';
const ctx = vm.createContext({ window: {}, console, getLang: () => sprache });
vm.runInContext(lies('js/karten-gruende.js'), ctx);
const KG = ctx.window.KartenGruende;
const hilfe = { bild: (s, n) => `b/${s}/${n}.png`, drucke: (s, n) => (s === 'AAA' && n === '1' ? ['AAA-1', 'BBB-9'] : []) };

test('der Anteil kommt aus den geladenen Karten: Pokemon ueber den Druck, Trainer ueber den Namen', () => {
    const karten = [
        { card_name: 'Tier', set_code: 'BBB', set_number: '009', type: 'Basic', percentage_in_archetype: '64,6' },
        { card_name: 'Tier', set_code: 'CCC', set_number: '3', type: 'Basic', percentage_in_archetype: '99' },
        { card_name: 'Helfer', set_code: 'ZZZ', set_number: '7', type: 'Supporter', percentage_in_archetype: '20' },
    ];
    assert.deepStrictEqual([
        KG.anteil({ set: 'AAA', nr: '1', name: 'Tier' }, karten, hilfe.drucke('AAA', '1')),
        KG.anteil({ set: 'DDD', nr: '4', name: 'Tier' }, karten, []),        // gleicher Name, anderes Pokemon
        KG.anteil({ set: 'DDD', nr: '4', name: 'Helfer' }, karten, []),
    ], [64.6, null, 20]);
});

test('eine Karte, die in keiner geladenen Liste steht, wird nicht begruendet; ohne Karte kein Block', () => {
    const e = [{ set: 'DDD', nr: '4', name: 'Helfer', de: 'Grund <b>', en: 'Reason', grenze_de: 'Grenze', grenze_en: 'Limit' }];
    assert.strictEqual(KG.html(e, [], hilfe), '');
    assert.strictEqual(KG.html(undefined, [], hilfe), '');
    const k = [{ card_name: 'Helfer', set_code: 'ZZZ', set_number: '7', type: 'Supporter', percentage_in_archetype: '20' }];
    const de = KG.html(e, k, hilfe);
    assert.ok(de.includes('Warum diese Karten?') && de.includes('Grund &lt;b&gt;') && de.includes('20 % der Listen'));
    sprache = 'en';
    const en = KG.html(e, k, hilfe);
    sprache = 'de';
    assert.ok(en.includes('Why these cards?') && en.includes('Reason') && en.includes('Limit') && !en.includes('Grund'));
});

test('jeder gepflegte Eintrag nennt Grund, Grenze und Beleg in beiden Sprachen — und keine Prozentzahl', () => {
    const d = JSON.parse(lies('data/karten_gruende.json')).decks;
    const maengel = [];
    Object.entries(d).forEach(([deck, liste]) => liste.forEach((x) => {
        ['set', 'nr', 'name', 'de', 'en', 'grenze_de', 'grenze_en', 'beleg'].forEach((f) => { if (!x[f]) maengel.push(`${deck}/${x.name}: ${f} fehlt`); });
        if (/\d\s?%/.test([x.de, x.en, x.grenze_de, x.grenze_en].join(' '))) maengel.push(`${deck}/${x.name}: Anteile gehoeren nicht in die Datei`);
        if (!String(x.beleg).includes(`${x.set} ${x.nr}`)) maengel.push(`${deck}/${x.name}: der eigene Kartentext fehlt im Beleg`);
    }));
    assert.deepStrictEqual(maengel, []);
});

test('die Deck-Analyse zeichnet den Block', () => {
    assert.ok(lies('index.html').includes('id="currentMetaKartenGruende"'));
    // allCards = dieselben Karten wie die Kacheln, auch unter einer Variante
    assert.ok(/KartenGruende\.zeichnen\(document\.getElementById\('currentMetaKartenGruende'\), archetype, allCards, !!\(_var && _var\.aktiv\(archetype\)\)\)/.test(lies('js/app-current-meta-analysis.js')));
});

test('zeichnen zeigt den Block, versteckt ihn ohne Eintrag und schreibt nicht in ein inzwischen anderes Deck', async () => {
    const x = { set: 'DDD', nr: '4', name: 'Helfer', de: 'Grund', en: 'R', grenze_de: 'G', grenze_en: 'L' };
    let frei; const bereit = new Promise(r => { frei = r; });
    const c = vm.createContext({ window: {}, getLang: () => 'de', fetch: () => bereit.then(() => ({ ok: true, json: () => ({ decks: { A: [x] } }) })) });
    vm.runInContext(lies('js/karten-gruende.js'), c);
    const K = c.window.KartenGruende, karten = [
        { card_name: 'Helfer', set_code: 'ZZZ', set_number: '7', type: 'Supporter', percentage_in_archetype: '20' },
        { card_name: 'Helfer', set_code: 'YYY', set_number: '8', type: 'Supporter', percentage_in_archetype: '35' }];
    const ziel = { dataset: {}, hidden: true, innerHTML: '' };
    const alt = K.zeichnen(ziel, 'A', karten), neu = K.zeichnen(ziel, 'B', karten);
    frei(); await alt; await neu;
    assert.deepStrictEqual([ziel.hidden, ziel.innerHTML], [true, '']);
    await K.zeichnen(ziel, 'A', karten);
    assert.strictEqual(ziel.hidden, false);
    assert.ok(ziel.innerHTML.includes('35 % der Listen'), 'der Anteil des haeufigsten Drucks');
});

test('FE-145: eine Fassung, die die Uebersicht unter einem gleichnamigen Pokemon mitzaehlt, bekommt ihren eigenen Anteil', async () => {
    const abra = { set: 'TWM', nr: '80', name: 'Abra', de: 'Grund', en: 'R', grenze_de: 'G', grenze_en: 'L' };
    const fehlt = Object.assign({}, abra, { set: 'XYZ', nr: '1', de: 'gibtesnicht' });
    const fassungen = { archetypen: { a: { Abra: [['MEG', '54', 98.4], ['TWM', '80', 34.3]] } } };
    const c = vm.createContext({ window: {}, console, getLang: () => 'de',
        fetch: (u) => Promise.resolve({ ok: true, json: () => (String(u).includes('fassungen') ? fassungen : { decks: { A: [abra, fehlt] } }) }) });
    c.document = { querySelectorAll: () => [], addEventListener() {} };
    vm.runInContext(lies('js/karten-fassungen.js'), c);
    vm.runInContext(lies('js/karten-gruende.js'), c);
    const karten = [{ card_name: 'Abra', set_code: 'MEG', set_number: '54', type: 'Basic', percentage_in_archetype: '100,0' }];
    const ziel = { dataset: {}, hidden: true, innerHTML: '' };
    await c.window.KartenGruende.zeichnen(ziel, 'A', karten);
    assert.ok(ziel.innerHTML.includes('34 % aller Listen im Format') && !ziel.innerHTML.includes('100 %'), ziel.innerHTML);
    assert.ok(!ziel.innerHTML.includes('gibtesnicht'));
    await c.window.KartenGruende.zeichnen(ziel, 'A', karten, true);
    assert.strictEqual(ziel.hidden, true, 'in einer Variante heisst fehlt wirklich fehlt');
});

test('FE-145: die gepflegten Decks heissen wie in den Daten', () => {
    const d = JSON.parse(lies('data/karten_gruende.json')).decks;
    const namen = new Set(lies('data/limitless_online_decks.csv').split('\n').flatMap((z) => z.split(';')));
    const fremd = Object.keys(d).filter((x) => !namen.has(x));
    assert.ok(fremd.length <= Object.keys(d).length / 2, 'Decknamen passen nicht mehr zu den Daten: ' + fremd.join(', '));
    // Ein Deck darf aus den Daten verschwinden (Rotation), ein Tippfehler nicht: dann fehlte der Block still
    const abstand = (a, b) => { let v = Array.from({ length: b.length + 1 }, (_, i) => i); for (let i = 1; i <= a.length; i++) { const n = [i]; for (let j = 1; j <= b.length; j++) n[j] = Math.min(v[j] + 1, n[j - 1] + 1, v[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1)); v = n; } return v[b.length]; };
    assert.deepStrictEqual(fremd.filter((x) => [...namen].some((n) => Math.abs(n.length - x.length) <= 2 && x.length > 5 && abstand(x, n) <= 2)), [], 'Tippfehler im Decknamen');
});
