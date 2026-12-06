/* FE-73 bis FE-75 (Hausi 06.12.2026, Vergleichsseite „Vergleich
 * Kartenkorrelation“, „Sieht gut aus — bitte alles bauen“): Usage-Band
 * antippen → Verteilung je Kopienzahl mit WR, grüner/roter Rahmen für
 * situative Karten, „Kombi prüfen“ im Deck Builder.
 *
 * js/karten-korrelation.js wird in einem vm-Kontext AUSGEFÜHRT; die Eingaben
 * sind von Hand gebaut, die Erwartungen von Hand gerechnet. Dass die
 * Deck-Analyse markiere() aufruft und der Knopf existiert, sind vorhandene
 * Aufrufe und werden am Quelltext OHNE Kommentare geprüft.
 */
const fs = require('fs');
const path = require('path');
const vm = require('vm');
const assert = require('assert');

const ROOT = path.join(__dirname, '..', '..');
const lies = (p) => fs.readFileSync(path.join(ROOT, p), 'utf8');
const ohneKommentare = (s) => s
    .replace(/\/\*[\s\S]*?\*\//g, '')
    .replace(/(^|[^:])\/\/[^\n]*/g, '$1');

let ok = 0;
function pruefe(name, fn) { fn(); ok++; console.log('  ✓ ' + name); }

const ctx = {
    document: { addEventListener() {}, getElementById() { return null; }, querySelector() { return null; } },
    fetch: () => Promise.resolve({ ok: false }),
    console,
};
ctx.window = ctx;
vm.createContext(ctx);
vm.runInContext(lies('js/karten-korrelation.js'), ctx);
const KK = ctx.KartenKorrelation;

/* Deck: 100 Listen, 1.000 Spiele, 500 Siege. Karte X:
 *   1× in 20 Listen, 150 Siege aus 200 Spielen (75 %)
 *   2× in 79 Listen, 349 aus 790
 *   0× in  1 Liste,    1 aus  10 (unter 100 Spielen → keine WR) */
const deck = { n: 100, s: 500, sp: 1000, k: {} };
const X = { v: [[0, 1, 1, 10], [1, 20, 150, 200], [2, 79, 349, 790]], m: [499, 990], o: [1, 10], r: 0,
    p: [['Partner', 0.62, 40], ['Gegner', -0.55, 0], ['Paket', 0.98, 50], ['Weiter', 0.31, 5], ['Noch', 0.35, 6], ['Mehr', 0.4, 7]] };
deck.k.X = X;

pruefe('quote: WR erst ab 100 Spielen', () => {
    assert.strictEqual(KK.quote(1, 10), null);
    assert.strictEqual(KK.quote(150, 200), 75);
    assert.strictEqual(KK.quote(1, 10, 1), 10);
});

pruefe('zeilen: Anteil je Kopienzahl und WR, gefärbt nur die seltenere Wahl', () => {
    const z = KK.zeilen(X, deck);
    assert.deepStrictEqual(z.map(r => [r.kopien, r.listen, Math.round(r.anteil)]), [[0, 1, 1], [1, 20, 20], [2, 79, 79]]);
    assert.strictEqual(z[0].wr, null);
    assert.strictEqual(z[1].wr, 75);
    // 1×: 75 % gegen den Rest 350/800 = 43,75 % → klar grün
    assert.strictEqual(z[1].ton, 1);
    // 2× ist die Mehrheit (79 %) — nie gefärbt, obwohl sie unter dem Rest liegt
    assert.strictEqual(z[2].ton, 0);
});

pruefe('paareTeilen: höchstens drei je Richtung, stärkste zuerst wie geliefert', () => {
    const p = KK.paareTeilen(X);
    assert.deepStrictEqual(p.mit.map(x => x[0]), ['Partner', 'Paket', 'Weiter']);
    assert.deepStrictEqual(p.statt.map(x => x[0]), ['Gegner']);
});

pruefe('fensterHtml: Kopf, Zeilen, Einzahl „1 Liste“, Paare und Basis', () => {
    const h = KK.fensterHtml(deck, X, 'X', 'Testdeck', 'de', 'AAA-BBB');
    assert.ok(h.includes('X <span class="kk-titel-deck">· in Testdeck</span>'));
    assert.ok(h.includes('100 Listen · WR des Decks 50,0 % (1.000 Spiele)'));
    assert.ok(h.includes('1 Liste<'), 'Einzahl fehlt');
    assert.ok(h.includes('<span class="kk-wr kk-gut">75,0 %</span>'));
    assert.ok(h.includes('10 Spiele, zu wenig'));
    assert.ok(h.includes('immer zusammen') && h.includes('selten zusammen'));
    assert.ok(h.includes('Format AAA-BBB'));
});

pruefe('tauschHtml: Tauschkarten je Kopienzahl mit Listen und WR (FE-76)', () => {
    const e = { v: [[1, 121, 0, 0], [2, 664, 0, 0], [3, 200, 0, 0]],
        t: { modus: 2, g: { '1': [['Chi-Yu', 0.4, 50, 276, 469], ['Klein', 0.2, 6, 3, 40]], '3': [['Weg', 0.5, 9, 60, 120]] } } };
    const h = KK.tauschHtml(e, 'de').replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ');
    assert.ok(h.includes('1× statt 2× (121 Listen) — dafür mehr gespielt'), h);
    assert.ok(h.includes('Chi-Yu 50 Listen · 58,8 % 469 Spiele'), h);
    assert.ok(h.includes('Klein 6 Listen · – 40 Spiele, zu wenig'), h);
    assert.ok(h.includes('3× statt 2× (200 Listen) — dafür weggelassen'), h);
    // groessere Gruppe zuerst (3× hat hier 200 Listen, 1× 121)
    assert.ok(h.indexOf('3× statt') < h.indexOf('1× statt'));
    assert.strictEqual(KK.tauschHtml({ v: [] }, 'de'), '');
    const f = KK.fensterHtml({ n: 797, s: 1, sp: 2, k: {} }, e, 'Budew', 'D', 'de', 'F');
    assert.ok(f.indexOf('dafür mehr gespielt') > f.indexOf('kk-tabelle'), 'Tauschkarten stehen unter der Tabelle');
});

pruefe('fensterHtml sagt ehrlich, wenn Deck oder Karte fehlen', () => {
    assert.ok(KK.fensterHtml(null, null, 'X', 'Leer', 'de', 'F').includes('keine Einzellisten'));
    assert.ok(KK.fensterHtml(deck, null, 'Y', 'Testdeck', 'de', 'F').includes('höchstens einer Einzelliste'));
});

pruefe('rahmen: nur mit Regel-Ergebnis aus der Datei, Abstand in Punkten', () => {
    assert.strictEqual(KK.rahmen(X), null);
    const r = KK.rahmen({ m: [584, 1000], o: [532, 1000], r: 1 });
    assert.strictEqual(r.art, 'gut');
    assert.ok(Math.abs(r.abstand - 5.2) < 1e-9);
    assert.strictEqual(KK.rahmen({ m: [488, 1000], o: [543, 1000], r: -1 }).art, 'schlecht');
});

const kurz = { immer: ['Kern'], karten: ['A', 'B', 'C'], l: [[3, 5, '0.1'], [2, 5, '0'], [4, 5, '0.1.2'], [1, 5, '2']] };
pruefe('kombiZaehlen: zählt Listen mit ALLEN Karten, „immer“ zählt mit', () => {
    assert.deepStrictEqual(Object.assign({}, KK.kombiZaehlen(kurz, ['A', 'B'])), { treffer: 2, n: 4, s: 7, sp: 10 });
    assert.deepStrictEqual(Object.assign({}, KK.kombiZaehlen(kurz, ['A', 'B', 'C', 'Kern'])), { treffer: 1, n: 4, s: 4, sp: 5 });
    assert.strictEqual(KK.kombiZaehlen(kurz, ['A', 'Unbekannt']).treffer, 0);
    // Indexgrenzen: '1' darf nicht in '12' gefunden werden
    const k2 = { immer: [], karten: Array.from({ length: 13 }, (_, i) => 'K' + i), l: [[1, 1, '12']] };
    assert.strictEqual(KK.kombiZaehlen(k2, ['K1', 'K12']).treffer, 0);
});

pruefe('kombiErgebnisHtml: „x von n Listen“ und ehrliches „niemand“', () => {
    assert.ok(KK.kombiErgebnisHtml(kurz, ['A'], 'de').includes('mindestens zwei'));
    const h = KK.kombiErgebnisHtml(kurz, ['A', 'B'], 'de');
    assert.ok(h.includes('2 von 4 Listen') && h.includes('50,0 % spielen diese Karten zusammen'));
    // Hausi 06.12., 01:43: die gewaehlten Karten stehen ueber dem Ergebnis
    assert.ok(h.includes('<div class="kk-auswahl">A + B</div>'), 'Auswahl fehlt im Ergebnis');
    assert.ok(KK.kombiErgebnisHtml(kurz, ['B', 'Unbekannt'], 'de').includes('B + Unbekannt'));
    assert.ok(KK.kombiErgebnisHtml(kurz, ['B', 'Unbekannt'], 'de').includes('niemand'));
});

pruefe('deckNamen: Druckangabe weg, Karten mit 0 Kopien weg', () => {
    const n = KK.deckNamen({ 'Budew (PRE 4)': 2, 'Budew (ASC 12)': 1, "Boss's Orders": 3, 'Weg (MEG 1)': 0 });
    assert.deepStrictEqual([...n].sort(), ["Boss's Orders", 'Budew']);
});

pruefe('die Deck-Analyse ruft markiere nach dem letzten Schub auf', () => {
    const roh = lies('js/app-current-meta-analysis.js');
    const code = ohneKommentare(roh);
    assert.ok(code.length > roh.length * 0.3, 'das Ausschneiden hat zu viel entfernt');
    const f = code.slice(code.indexOf('function _currentMetaFilterNachziehen'), code.indexOf('function renderCurrentMetaDeckGrid'));
    assert.ok(/KartenKorrelation\.markiere\(document\.getElementById\('currentMetaDeckGrid'\)/.test(f));
});

pruefe('Knopf „Kombi prüfen“ in „Dein Deck“, Skript eingebunden, Texte in beiden Sprachen', () => {
    const html = lies('index.html');
    assert.ok(/<button class="btn-modern" onclick="KartenKorrelation\.kombiOeffnen\(\)" data-i18n="kk\.kombiBtn"/.test(html));
    assert.ok(/<script src="js\/karten-korrelation\.js\?v=\d+" defer><\/script>/.test(html));
    const i18n = lies('js/i18n.js');
    assert.ok(i18n.includes("'kk.kombiBtn':              'Kombi prüfen'"));
    assert.ok(i18n.includes("'kk.kombiBtn':              'Check combo'"));
});

/* Hausi 06.12.2026, 01:32: „Warum geht das Usage-Feld jetzt über 2 Zeilen?"
 * css/tippziele.css zieht am Telefon jedes [role=button] auf 44 px; das Band
 * muss die dort vorgesehene Ausnahme data-klein tragen. markiere() wird
 * dafuer AUSGEFUEHRT, an einer nachgebauten Kachel. */
async function bandProbe() {
    const attrs = {};
    const band = {
        hasAttribute: (k) => k in attrs, setAttribute: (k, v) => { attrs[k] = v; },
    };
    const item = {
        querySelector: (sel) => (sel === '.city-league-card-info-text' ? band : null),
        getAttribute: () => 'budew', classList: { remove() {}, add() {} },
    };
    const grid = { querySelectorAll: () => [item], querySelector: () => null };
    await KK.markiere(grid, 'Testdeck');
    assert.strictEqual(attrs.role, 'button');
    assert.ok('data-klein' in attrs, 'Band ohne data-klein — tippziele.css macht es am Telefon 44 px hoch');
    const css = ohneKommentare(lies('css/tippziele.css'));
    assert.ok(/\[role="button"\]:not\(\.card-badge\):not\(\[data-klein\]\)/.test(css), 'Ausnahme data-klein fehlt in tippziele.css');
    ok++; console.log('  ✓ das antippbare Band traegt data-klein und bleibt einzeilig');
}
bandProbe().then(() => console.log(`test-fe73-kartenkorrelation: ${ok} Zusicherungen grün`))
    .catch((e) => { console.error(e); process.exit(1); });
