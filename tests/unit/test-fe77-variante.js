/* FE-77 (Hausi 07.12.2026, Vergleichsseite „Vergleich Variante“, Antworten
 * „1. ja 2. ja 3. auf jeden Fall“): Deck-Analyse auf eine Variante
 * eingrenzen — bis zu 4 Karten mit/ohne.
 *
 * js/deck-variante.js und js/karten-korrelation.js werden in einem
 * vm-Kontext AUSGEFÜHRT, auf gesetzten Listen (Werte von Hand gerechnet).
 * Die Anschlüsse in den anderen Dateien sind vorhandene Aufrufe und werden
 * am Quelltext OHNE Kommentare geprüft.
 */
const fs = require('fs');
const path = require('path');
const vm = require('vm');
const assert = require('assert');

const ROOT = path.join(__dirname, '..', '..');
const lies = (p) => fs.readFileSync(path.join(ROOT, p), 'utf8');
const ohneKommentare = (s) => s.replace(/\/\*[\s\S]*?\*\//g, '').replace(/(^|[^:])\/\/[^\n]*/g, '$1');

let ok = 0;
function pruefe(name, fn) { fn(); ok++; console.log('  ✓ ' + name); }

const ctx = {
    document: { addEventListener() {}, getElementById() { return null; }, querySelector() { return null; } },
    fetch: () => Promise.resolve({ ok: false }), console,
};
ctx.window = ctx;
vm.createContext(ctx);
vm.runInContext(lies('js/deck-variante.js'), ctx);
vm.runInContext(lies('js/karten-korrelation.js'), ctx);
const V = ctx.DeckVariante;
const KK = ctx.KartenKorrelation;

/* Zehn Builder-Listen: Liste i spielt Dudunsparce (2) in i < 6, Hariyama in
 * i >= 7; Poffin in i < 5. Bilanz: i < 6 → 4-1-0, sonst 1-3-1. */
const L = [];
for (let i = 0; i < 10; i++) {
    const cards = [{ name: 'Mega Lucario ex', count: 3 }];
    if (i < 6) cards.push({ name: 'Dudunsparce', count: 2 });
    if (i >= 7) cards.push({ name: 'Hariyama', count: 1 });
    if (i < 5) cards.push({ name: 'Buddy-Buddy Poffin', count: i < 2 ? 3 : 2 });
    L.push({ cards, wins: i < 6 ? 4 : 1, losses: i < 6 ? 1 : 3, ties: i < 6 ? 0 : 1, quelle: i % 2 ? 'online' : 'papier' });
}

pruefe('passt/filtere: „mit“ verlangt die Karte, „ohne“ verbietet sie (Groß/Klein egal)', () => {
    assert.strictEqual(V.filtere(L, [{ name: 'dudunsparce', art: 'mit' }]).length, 6);
    assert.strictEqual(V.filtere(L, [{ name: 'Dudunsparce', art: 'ohne' }]).length, 4);
    assert.strictEqual(V.filtere(L, [{ name: 'Dudunsparce', art: 'ohne' }, { name: 'Hariyama', art: 'mit' }]).length, 3);
    assert.strictEqual(V.filtere(L, []).length, 10);
});

pruefe('bilanz zählt Siege und Spiele (S+N+U)', () => {
    const b = V.bilanz(V.filtere(L, [{ name: 'Dudunsparce', art: 'mit' }]));
    assert.deepStrictEqual([b.s, b.sp], [24, 30]);
});

pruefe('variantenKarten: Anteil und Ø aus den Listen der Variante, fremde Karten fallen heraus', () => {
    const original = [
        { card_name: 'Buddy-Buddy Poffin', set_code: 'ASC', set_number: '184', percentage_in_archetype: 50 },
        { card_name: 'Hariyama', set_code: 'X', set_number: '1', percentage_in_archetype: 30 },
    ];
    const v = V.variantenKarten(original, V.filtere(L, [{ name: 'Dudunsparce', art: 'mit' }]));
    assert.strictEqual(v.length, 1, 'Hariyama spielt keine Liste der Variante');
    const p = v[0];
    // Poffin in 5 von 6 Listen, Kopien 3+3+2+2+2 = 12
    assert.ok(Math.abs(p.percentage_in_archetype - 500 / 6) < 1e-9);
    assert.strictEqual(p.deck_count, 5);
    assert.strictEqual(p.total_decks_in_archetype, 6);
    assert.strictEqual(p.average_count, 12 / 5);
    assert.strictEqual(p.average_count_overall, 2);
    assert.strictEqual(p.max_count, 3);
    assert.strictEqual(p.set_code, 'ASC', 'der Druck bleibt');
    assert.strictEqual(original[0].percentage_in_archetype, 50, 'das Original bleibt unverändert');
});

pruefe('vorschlaege: nur Karten zwischen 5 und 95 % der Listen', () => {
    const n = V.vorschlaege(L).map(v => v.name);
    assert.ok(!n.includes('Mega Lucario ex'), 'Karte in jeder Liste grenzt nichts ein');
    assert.deepStrictEqual(JSON.parse(JSON.stringify(n)), ['Dudunsparce', 'Buddy-Buddy Poffin', 'Hariyama']);
});

pruefe('naechsteArt: mit ↔ ohne, nie „weg“ (Hausi 07.12.2026: hin und her schalten; entfernen nur über ×)', () => {
    assert.strictEqual(V.naechsteArt('mit'), 'ohne');
    assert.strictEqual(V.naechsteArt('ohne'), 'mit');
    assert.strictEqual(V.naechsteArt(undefined), 'mit');
    const q = ohneKommentare(lies('js/deck-variante.js'));
    assert.ok(/data-cmv-weg="\$\{esc\(k\.name\)\}"/.test(q), 'kein ×-Knopf je Karte');
    assert.ok(/closest\('#cmVariante \[data-cmv-weg\]'\)[\s\S]{0,200}_zustand\.karten\.splice\(i, 1\)/.test(q), '× entfernt nicht');
});

pruefe('die Sprite-Schnellwahl steht ÜBER dem Auswahlfeld (Hausi 07.12.2026)', () => {
    const html = ohneKommentare(lies('index.html'));
    const qw = html.indexOf('id="cmQuickWahl"');
    const sel = html.indexOf('id="currentMetaDeckSelect"');
    assert.ok(qw > 0 && sel > 0, 'eins von beiden fehlt');
    assert.ok(qw < sel, 'Schnellwahl steht unter dem Auswahlfeld');
});

/* deckAusListen: dieselbe Rechnung wie scripts/build_karten_korrelation.py
 * — Fall aus tests/python/test_fe73_kartenkorrelation.py
 * (test_tauschkarte_zaehlt_nur_die_listen_die_sie_spielen) nachgebaut. */
pruefe('deckAusListen rechnet Verteilung, mit/ohne und Tauschkarten wie das Bauskript', () => {
    const liste = [{ karten: { X: 1, Ypsi: 1 }, s: 10, sp: 10 }];
    for (let i = 0; i < 3; i++) liste.push({ karten: { X: 1 }, s: 5, sp: 10 });
    for (let i = 0; i < 6; i++) liste.push({ karten: { X: 2 }, s: 5, sp: 10 });
    const d = KK.deckAusListen(liste);
    assert.deepStrictEqual([d.n, d.s, d.sp], [10, 55, 100]);
    assert.deepStrictEqual(JSON.parse(JSON.stringify(d.k.X.v)), [[1, 4, 25, 40], [2, 6, 30, 60]]);
    assert.deepStrictEqual(JSON.parse(JSON.stringify(d.k.X.m)), [55, 100]);
    // Tauschkarten greifen erst ab 10 Listen je Gruppe → hier keine
    assert.strictEqual(d.k.X.t, undefined);
    assert.strictEqual(d.k.Ypsi, undefined, 'Karte in nur einer Liste: kein Eintrag (wie MIN_LISTEN_KARTE)');
});

pruefe('deckAusListen: Rahmen nach derselben Regel (Anteil < 90 %, ≥ 300 Spiele, z ≥ 2)', () => {
    const liste = [];
    for (let i = 0; i < 12; i++) {
        const karten = { Kern: 4 };
        if (i < 6) karten.Eee = 1;
        liste.push({ karten, s: i < 6 ? 40 : 20, sp: 50 });
    }
    const d = KK.deckAusListen(liste);
    assert.strictEqual(d.k.Eee.r, 1);
    assert.strictEqual(d.k.Kern.r, 0);
});

pruefe('kurzformAusListen trägt jede Liste, „immer“ getrennt', () => {
    const k = KK.kurzformAusListen([{ karten: { A: 1, B: 2 }, s: 1, sp: 2 }, { karten: { A: 1 }, s: 0, sp: 2 }]);
    assert.deepStrictEqual(JSON.parse(JSON.stringify(k.immer)), ['A']);
    assert.deepStrictEqual(JSON.parse(JSON.stringify(k.karten)), ['B']);
    assert.strictEqual(KK.kombiZaehlen(k, ['A', 'B']).treffer, 1);
});

pruefe('der Consistency-Bau filtert nach der Variante', () => {
    const roh = lies('js/deck-builder-consistency.js');
    const q = ohneKommentare(roh);
    assert.ok(q.length > roh.length * 0.3);
    const m = /function\s+listePasstZuVariante\s*\(/.exec(q);
    let t = 0, ende = -1;
    for (let i = q.indexOf('{', m.index); i < q.length; i++) { if (q[i] === '{') t++; else if (q[i] === '}' && --t === 0) { ende = i; break; } }
    const passt = new Function(q.slice(m.index, ende + 1) + '; return listePasstZuVariante;')();
    assert.strictEqual(passt(L[0], [{ name: 'Dudunsparce', art: 'mit' }]), true);
    assert.strictEqual(passt(L[0], [{ name: 'Dudunsparce', art: 'ohne' }]), false);
    assert.strictEqual(passt(L[8], [{ name: 'hariyama', art: 'mit' }]), true);
    assert.ok(/lists = lists\.filter\(l => listePasstZuVariante\(l, variante\)\)/.test(q), 'build() filtert nicht');
});

pruefe('Anschlüsse: Kartenübersicht, Bau-Aufruf ohne stillen Rückfall, Referenz-Listen, Usage-Fenster', () => {
    const cma = ohneKommentare(lies('js/app-current-meta-analysis.js'));
    assert.ok(/_var\.variantenKarten\(window\.currentCurrentMetaDeckCards, _var\.listenDerVariante\(archetype\)\)/.test(cma));
    const adb = ohneKommentare(lies('js/app-deck-builder.js'));
    assert.ok(/variante: _var,/.test(adb), 'build() bekommt die Variante nicht');
    assert.ok(/Phase Y\.2 declined, falling back to legacy stages:', _newPath\?\.reason\);\s*if \(source === 'currentMeta' && window\.DeckVariante\s*&& window\.DeckVariante\.aktiv\(_archetypeForNewBuilder\)\) \{[\s\S]{0,700}?return;\s*\}\s*\} catch/.test(adb), 'stiller Rückfall aufs ganze Deck');
    const qr = ohneKommentare(lies('js/current-meta-quickref.js'));
    assert.ok(/if \(_varAktiv\) lists = _var\.filtere\(lists, _var\.zustand\(\)\.karten\);/.test(qr));
    assert.ok(/if \(_var && _var\.aktiv\(archetype\)\) return _besteOnlineDerVariante\(archetype\);/.test(qr));
    const kk = ohneKommentare(lies('js/karten-korrelation.js'));
    assert.ok((kk.match(/variantenDeck\(arch\) \|\|/g) || []).length === 2, 'Fenster und Rahmen');
    assert.ok(/variantenKurz\(arch\) \|\|/.test(kk), 'Kombi prüfen');
    const html = lies('index.html');
    assert.ok(/<div id="cmVariante" class="cm-variante" hidden><\/div>/.test(html));
    assert.ok(/<script src="js\/deck-variante\.js\?v=\d[\w-]*" defer><\/script>/.test(html));
});

console.log(`test-fe77-variante: ${ok} Zusicherungen grün`);
