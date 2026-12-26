/* Hausi 06.12.2026, 21:05 („????“ mit Labs-Link 0082/ogerpon-meganium-
 * hydrapple): „Aktuelles Major“ sagte bei Ogerpon Meganium Hydrapple
 * „keine Liste von einem Major“, obwohl Regional Stuttgart (0082) das Deck
 * mit 174 Piloten fuehrt. Die Decklisten-Datei nennt es dort 'Hydrapple'
 * (Limitless-Hauptseite), labs 'Ogerpon Meganium Hydrapple'. Die geprüfte
 * Brücke in data/archetype_aliases.json galt bisher nur für die
 * Pilotenzahl, nicht für die Suche nach Listen.
 *
 * brueckenListen wird aus js/deck-builder-consistency.js geschnitten und
 * AUSGEFÜHRT (Kommentare vorher entfernt).
 */
const fs = require('fs');
const path = require('path');
const assert = require('assert');

const ROOT = path.join(__dirname, '..', '..');
const ohneKommentare = (s) => s.replace(/\/\*[\s\S]*?\*\//g, '').replace(/(^|[^:])\/\/[^\n]*/g, '$1');
const roh = fs.readFileSync(path.join(ROOT, 'js', 'deck-builder-consistency.js'), 'utf8');
const Q = ohneKommentare(roh);
assert.ok(Q.length > roh.length * 0.3, 'das Ausschneiden hat zu viel entfernt');
function schneide(name) {
    const m = new RegExp(`function\\s+${name}\\s*\\(`).exec(Q);
    assert.ok(m, name + ' fehlt');
    let t = 0;
    for (let i = Q.indexOf('{', m.index); i < Q.length; i++) {
        if (Q[i] === '{') t++; else if (Q[i] === '}' && --t === 0) return Q.slice(m.index, i + 1);
    }
    throw new Error('Rumpf nicht abgegrenzt: ' + name);
}
const brueckenListen = new Function(schneide('brueckenListen') + '; return brueckenListen;')();

let ok = 0;
function pruefe(name, fn) { fn(); ok++; console.log('  ✓ ' + name); }

const ziel = 'ogerpon meganium hydrapple';
const bruecke = new Map([['hydrapple', ziel], ['ogerpon box', 'basic box']]);
const listen = {
    hydrapple: [
        { tournament_id: '0082', player_name: 'Achille Poupard', place: 14 },   // labs: nur Zielname
        { tournament_id: '0060', player_name: 'CRI-Spieler', place: 3 },        // labs: BEIDE Namen → eigenes Deck
        { tournament_id: '0099', player_name: 'Unbekannt', place: 1 },          // labs kennt das Turnier nicht
    ],
    // andere Brücke (→ Basic Box), selbes Turnier: gehört NICHT zu Hydrapple
    'ogerpon box': [{ tournament_id: '0082', player_name: 'Box-Spieler', place: 5 }],
};
const piloten = new Map([
    ['0082|' + ziel, 174],
    ['0060|' + ziel, 40], ['0060|hydrapple', 25],
]);
const von = (n) => listen[n] || [];

pruefe('Liste unter „Hydrapple“ zählt, wo labs nur den Zielnamen führt', () => {
    const r = brueckenListen(ziel, bruecke, piloten, von);
    assert.deepStrictEqual(r.map(l => l.tournament_id), ['0082']);
});

pruefe('nie in einem Turnier, in dem labs den kurzen Namen selbst führt (TEF-CRI)', () => {
    const r = brueckenListen(ziel, bruecke, piloten, von);
    assert.ok(!r.some(l => l.tournament_id === '0060'));
});

pruefe('nie ohne labs-Beleg für das Turnier', () => {
    assert.ok(!brueckenListen(ziel, bruecke, piloten, von).some(l => l.tournament_id === '0099'));
});

pruefe('andere Ziele und fehlende Brücke liefern nichts', () => {
    assert.deepStrictEqual(brueckenListen('dragapult', bruecke, piloten, von), []);
    assert.deepStrictEqual(brueckenListen(ziel, null, piloten, von), []);
});

pruefe('die echte Brücke führt Hydrapple → Ogerpon Meganium Hydrapple', () => {
    const al = JSON.parse(fs.readFileSync(path.join(ROOT, 'data', 'archetype_aliases.json'), 'utf8'));
    assert.strictEqual(al.decklisten_zu_labs.Hydrapple.labs, 'Ogerpon Meganium Hydrapple');
});

pruefe('die Major-Kachel sucht mit Brücke', () => {
    const qr = ohneKommentare(fs.readFileSync(path.join(ROOT, 'js', 'current-meta-quickref.js'), 'utf8'));
    const f = qr.slice(qr.indexOf('async function findBestMajorList'), qr.indexOf('NUR PRAESENZTURNIERE') > 0 ? undefined : undefined);
    assert.ok(/builder\.listsForArchetypeMitBruecke/.test(f) && /let lists = \(holen\(archetype\)/.test(f));
    assert.ok(/listsForArchetypeMitBruecke,/.test(Q), 'nicht exportiert');
});

pruefe('der Consistency-Bau holt seine Listen mit Brücke (Hausi 07.12.2026)', () => {
    const f = schneide('build');
    assert.ok(/let lists = listsForArchetypeMitBruecke\(archetype, bestand\);/.test(f), 'build() sucht ohne Brücke');
    // Pilotenzahl je Turnier: erst eigener Name, dann Brücke (wie turnierFeld)
    const dq = schneide('_assessDataQuality');
    assert.ok(/_archJeTurnier\.get\(tid\)/.test(dq) && /_archetypBruecke\.get\(a\)/.test(dq),
        'Pilotenzahl nimmt nicht den Namen je Turnier');
});

console.log(`test-referenz-major-namensbruecke: ${ok} Zusicherungen grün`);
