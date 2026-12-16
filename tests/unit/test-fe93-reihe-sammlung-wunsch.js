/**
 * FE-93 (16.12.2026, Hausi): Archetyp-Box
 *  - Suche „+ Entwicklungsreihe“ (Vorstufen aus data/pokemon_vorstufen.json)
 *  - Karten ohne Exemplar in der Sammlung grau, Bestand an der Kachel
 *  - Wunschliste je Print im Kartenfenster
 *  - Reverse nicht mehr gesperrt, nur weil der Reverse-PREIS fehlt (ASC 18)
 * Die Regeln werden AUSGEFUEHRT; die Verdrahtung wird ohne Kommentare gelesen.
 */
const { describe, it } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');

const ROOT = path.join(__dirname, '..', '..');
const L = require(path.join(ROOT, 'js', 'archetyp-box.js'));
const QUELLE = fs.readFileSync(path.join(ROOT, 'js', 'archetyp-box.js'), 'utf8');
const CSS = fs.readFileSync(path.join(ROOT, 'css', 'archetyp-box.css'), 'utf8');
const ohneKommentare = (s) => s.replace(/\/\*[\s\S]*?\*\//g, '').replace(/(^|[^:])\/\/[^\n]*/g, '$1');
const q = ohneKommentare(QUELLE);
const DATEN = JSON.parse(fs.readFileSync(path.join(ROOT, 'data', 'pokemon_vorstufen.json'), 'utf8'));

describe('FE-93: Entwicklungsreihe', () => {
    const v = { B: ['A'], 'C ex': ['B'], 'C VMAX': ['C V'], 'C V': ['B'], Y: ['X'] };
    it('der Name ohne Zusatz ist die Art', () => {
        assert.equal(L.artName('Decidueye ex'), 'Decidueye');
        assert.equal(L.artName('Venusaur VMAX'), 'Venusaur');
        assert.equal(L.artName('Charizard-GX'), 'Charizard');
        assert.equal(L.artName('​Thievul'), 'Thievul');
        assert.equal(L.artName("Team Rocket's Spidops"), "Team Rocket's Spidops");
    });
    it('aus einer Stufe wird die ganze Reihe, vorwaerts und rueckwaerts', () => {
        assert.deepEqual([...L.entwicklungsFamilie(['A'], v)].sort(), ['A', 'B', 'C']);
        assert.deepEqual([...L.entwicklungsFamilie(['C ex'], v)].sort(), ['A', 'B', 'C']);
    });
    it('fremde Reihen bleiben draussen, unbekannte Namen stehen fuer sich', () => {
        assert.deepEqual([...L.entwicklungsFamilie(['X'], v)].sort(), ['X', 'Y']);
        assert.deepEqual([...L.entwicklungsFamilie(['Z'], v)], ['Z']);
    });
    it('die Datei traegt Vorstufen und keine Fossil-Kante', () => {
        const n = Object.keys(DATEN.vorstufen || {});
        assert.ok(n.length, 'Datei leer');
        assert.equal(DATEN._meta.namen, n.length);
        for (const k of n) {
            assert.ok(Array.isArray(DATEN.vorstufen[k]) && DATEN.vorstufen[k].length, k);
            assert.ok(!DATEN.vorstufen[k].some((x) => /fossil|amber/i.test(x)), k);
        }
    });
    it('die Suche nimmt die Familie dazu, nur fuer Pokemon und nur mit Schalter', () => {
        assert.match(q, /const mitReihe = sucheAn && ansicht\.reihe && !!vorstufenDaten;/);
        assert.match(q, /familie !== null && e\.k\.typ === 'Pokemon' && familie\.has\(artName\(e\.k\.name\)\)/);
        assert.match(q, /jsonHolen\('pokemon_vorstufen\.json'\)/);
        assert.match(q, /onclick="ArchetypBox\.reihe\(\)"/);
    });
});

describe('FE-93: Sammlung an der Kachel', () => {
    const besitz = new Map([['a|S|1', 2], ['a|S|2', 1]]);
    const sk = (d) => 'a|' + d.set + '|' + d.number;
    const b = (s) => besitz.get(s) || 0;
    it('zaehlt jeden Druck einmal, ueber alle Drucke', () => {
        assert.equal(L.bestandSumme([{ set: 'S', number: '1' }, { set: 's', number: '001' }, { set: 'S', number: '2' }], sk, b), 3);
    });
    it('ohne Exemplar ist der Bestand 0', () => {
        assert.equal(L.bestandSumme([{ set: 'S', number: '9' }], sk, b), 0);
    });
    it('beide Kacheln werden grau und tragen die Zeile', () => {
        assert.equal((q.match(/bestand === 0 \? ' abx-ohne-sammlung' : ''/g) || []).length, 2);
        assert.equal((q.match(/sammlungZeile\(bestand\)/g) || []).length, 2);
        assert.match(CSS, /\.abx-ohne-sammlung \.abx-bild img \{ filter: grayscale\(1\)/);
    });
});

describe('FE-93: Wunschliste je Print', () => {
    it('Menge = Bedarf der gewaehlten Box, hoechstens 4', () => {
        assert.match(q, /const wunschMenge = Math\.min\(4, Math\.max\(1, t\.soll \|\| 1\)\);/);
        assert.match(q, /addToWishlistWithCount\(sk, fenster\.wunschMenge \|\| 1\)/);
        assert.match(q, /\+ wunschKnopf\(sk, wunschMenge, i\)/);
    });
});

describe('FE-93: Reverse ohne Preis', () => {
    it('Common/Uncommon/Rare kennen einen Reverse, auch ohne Preis', () => {
        assert.equal(L.reverseMoeglich('Common', null), true);
        assert.equal(L.reverseMoeglich('Uncommon', null), true);
        assert.equal(L.reverseMoeglich('Rare', null), true);
    });
    it('Art Rare ohne Preis bleibt gesperrt, mit Preis nie', () => {
        assert.equal(L.reverseMoeglich('Art Rare', null), false);
        assert.equal(L.reverseMoeglich('Double Rare', null), false);
        assert.equal(L.reverseMoeglich('Art Rare', 0.5), true);
    });
    it('der Zaehler sperrt ueber die Seltenheit, nicht ueber den Preis', () => {
        assert.doesNotMatch(q, /rp == null/);
        assert.match(q, /const revOk = reverseMoeglich\(/);
    });
});

describe('FE-93: Laden kappt die Sammlung nicht mehr auf 4', () => {
    const G = ohneKommentare(fs.readFileSync(path.join(ROOT, 'js', 'firebase-globals.js'), 'utf8'));
    it('kein Zurueckschreiben hoeherer Bestaende beim Laden', () => {
        assert.match(G, /window.userCollectionCounts = new Map/, 'das Ausschneiden hat zu viel entfernt');
        assert.doesNotMatch(G, /clampFixes/);
        assert.doesNotMatch(G, /counts\[cardId\]\s*=\s*4/);
    });
});
