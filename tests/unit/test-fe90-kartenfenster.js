/**
 * FE-90 (16.12.2026, Hausi): EIN Kartenfenster in der Archetyp-Box —
 * je Print Normal und ✦ Reverse fuer die Sammlung und fuer die Box.
 *
 * Gespeichert wird je Print n (Summe) und r (davon Reverse). Fehlt r,
 * zaehlen alle Kopien als Normal (Entscheidung Hausi: Bestand = Normal).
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

const liste = () => [
    { id: 'MEG-1', set: 'MEG', number: '1', n: 0, r: 0 },
    { id: 'MEG-133', set: 'MEG', number: '133', n: 0, r: 0 },
];
const box = (drucke) => ({ id: 'b', karten: [{ id: 'MEG-1', name: 'Bulbasaur', set: 'MEG', number: '1', gefordert: 3, status: drucke.length ? 'original' : 'fehlt', drucke }] });

describe('FE-90: Zaehler „In der Box“', () => {
    it('Normal +1 erhoeht nur den Normal-Teil', () => {
        const x = L.druckVariante(liste(), 0, 'n', 1)[0];
        assert.deepEqual([x.n, x.r], [1, 0]);
    });

    it('Reverse +1 erhoeht Summe und Reverse-Teil', () => {
        let l = L.druckVariante(liste(), 0, 'n', 1);
        l = L.druckVariante(l, 0, 'r', 1);
        l = L.druckVariante(l, 0, 'r', 1);
        assert.deepEqual([l[0].n, l[0].r], [3, 2], '1 Normal + 2 Reverse');
    });

    it('Normal −1 nimmt nie eine Reverse weg, Reverse −1 nie eine Normal', () => {
        let l = L.druckVariante(liste(), 0, 'r', 1);         // 1 Reverse
        l = L.druckVariante(l, 0, 'n', -1);
        assert.deepEqual([l[0].n, l[0].r], [1, 1]);
        l = L.druckVariante(L.druckVariante(liste(), 0, 'n', 1), 0, 'r', -1);
        assert.deepEqual([l[0].n, l[0].r], [1, 0]);
    });

    it('andere Prints bleiben unberuehrt', () => {
        const l = L.druckVariante(liste(), 1, 'n', 1);
        assert.deepEqual([l[0].n, l[1].n], [0, 1]);
    });
});

describe('FE-90: Speichern und Bestand', () => {
    it('druckeSetzen merkt den Reverse-Teil, „drin“ ist die Summe', () => {
        const l = L.druckVariante(L.druckVariante(liste(), 0, 'r', 2), 0, 'n', 1);
        const k = L.druckeSetzen(box([]), 'MEG-1', l).karten[0];
        assert.deepEqual(k.drucke, [{ id: 'MEG-1', set: 'MEG', number: '1', n: 3, r: 2 }]);
        assert.equal(k.status, 'original');
    });

    it('alter Bestand ohne Reverse-Angabe zaehlt als Normal', () => {
        const k = L.normiert(box([{ id: 'MEG-1', set: 'MEG', number: '1', n: 2 }]).karten[0]);
        assert.equal(k.drucke[0].n, 2);
        assert.equal(k.drucke[0].r, undefined);
    });

    it('der Reverse-Teil ist nie groesser als der Print', () => {
        const k = L.normiert(box([{ id: 'MEG-1', set: 'MEG', number: '1', n: 1, r: 3 }]).karten[0]);
        assert.equal(k.drucke[0].r, 1);
        const weniger = L.drinSetzen(box([{ id: 'MEG-1', set: 'MEG', number: '1', n: 3, r: 3 }]), 'MEG-1', 1).karten[0];
        assert.deepEqual([weniger.drucke[0].n, weniger.drucke[0].r], [1, 1]);
    });
});

describe('FE-90: eingebaut', () => {
    const q = ohneKommentare(QUELLE);
    it('das Ausschneiden laesst den Code stehen', () => {
        assert.ok(q.length > QUELLE.length * 0.3);
    });
    it('★ oeffnet dasselbe Fenster mit der Box gewaehlt — kein zweiter Dialog', () => {
        assert.match(q, /function druckeOeffnen\(boxId, id\) \{[\s\S]{0,200}verteilungOeffnen\(g\.id, boxId\)/);
        assert.doesNotMatch(q, /abxDruckDialog/);
    });
    it('Sammlung: Normal und Reverse in dieselben Felder wie die Kartendatenbank (seit FE-94 ueber den Setzer)', () => {
        assert.match(q, /fensterZahlSetzen\(art, i, key, jetzt \+ delta\)/);
        assert.match(q, /window\.sammlungZahlSetzen\(sk, ziel, key === 'r' \? 'reverse' : 'normal'\)/);
    });
    it('Box: Zaehler schreiben ueber druckeSetzen', () => {
        assert.match(q, /druckeSetzen\(b, fenster\.kartenId, neu\)/);
    });
    it('das Fenster ist hoechstens 640 px breit und hat keine seitwaerts scrollende Tabelle mehr', () => {
        assert.match(ohneKommentare(CSS), /\.abx-dialog-inhalt\.abx-fenster \{ width: min\(640px, 100%\); \}/);
        assert.doesNotMatch(q, /abx-vert-tabelle/);
    });
});

describe('FE-91: Zahl eintippen, Spielbox im Fenster', () => {
    const q = ohneKommentare(QUELLE);
    it('jeder Zaehler hat ein Zahlenfeld, das die Zahl direkt setzt', () => {
        assert.match(q, /<input type="number" class="abx-z-zahl"/);
        assert.match(q, /onchange="ArchetypBox\._fzSetzen\(/);
        assert.match(q, /window\.sammlungZahlSetzen\(sk, ziel, key === 'r' \? 'reverse' : 'normal'\)/);
    });
    it('Box: aus der eingetippten Zahl wird die Differenz zum jetzigen Stand', () => {
        assert.match(q, /druckVariante\(fenster\.liste, i, key, ziel - boxWert\(x, key\)\)/);
    });
    it('das Fenster nimmt die Spielbox dazu und nennt sie zuerst', () => {
        assert.match(q, /sb = spielboxBereitstellen\(\)/);
        assert.match(q, /return \[sb, lg, rot\]\.filter\(Boolean\)\.concat\(boxen\)/);
        assert.match(q, /istRotSpielbox\(box\) \? 1 : \(istLegalSpielbox\(box\) \? 2 : \(istAutoSpielbox\(box\) \? 3 : 0\)\)/);
    });
});

describe('FE-92: Zusammen-Ansicht zaehlt die Spielbox wie das Fenster', () => {
    const q = ohneKommentare(QUELLE);
    it('die Kacheln der Zusammen-Ansicht nehmen die Spielbox-Eintraege dazu', () => {
        assert.match(q, /zusammenfassen\(eintraege\.concat\(spielboxEintraege\(eintraege\)\)\)/);
    });
    it('nur Karten mit Kachel, aus der Spielbox des Fensters', () => {
        assert.match(q, /const autos = fensterBoxen\(\)\.filter\(istAutoSpielbox\)/);
        assert.match(q, /\.filter\(function \(k\) \{ return ids\.has\(kartenId\(k\.set, k\.number\) \|\| k\.id\); \}\)/);
    });
});
