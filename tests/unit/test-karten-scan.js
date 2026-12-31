'use strict';
/*
 * Karte scannen (FE-154): Aus dem, was die Texterkennung des iPhones gelesen hat, muss die richtige Karte werden.
 * Die Lesungen in tests/fixtures/karten_scan_gelesen.json sind echt: 95 Kartenbilder, je einmal gerade („leicht“) und einmal
 * schief, unscharf und dunkel („schwer“), gelesen mit Apples Vision auf einem Mac-Läufer (31.12.2026).
 */
const test = require('node:test'), assert = require('node:assert'), fs = require('fs'), path = require('path');
const WURZEL = path.join(__dirname, '..', '..');
const { finde, verzeichnis } = require(path.join(WURZEL, 'js/karten-scan.js'));

function csv(t) {
    const zeilen = []; let feld = '', zeile = [], q = false;
    for (let i = 0; i < t.length; i++) {
        const c = t[i];
        if (q) { if (c === '"') { if (t[i + 1] === '"') { feld += '"'; i++; } else q = false; } else feld += c; }
        else if (c === '"') q = true; else if (c === ',') { zeile.push(feld); feld = ''; }
        else if (c === '\n') { zeile.push(feld); zeilen.push(zeile); zeile = []; feld = ''; } else if (c !== '\r') feld += c;
    }
    const kopf = zeilen.shift();
    return zeilen.map((r) => Object.fromEntries(kopf.map((h, i) => [h, r[i]])));
}
const v = verzeichnis(csv(fs.readFileSync(path.join(WURZEL, 'data/all_cards_database.csv'), 'utf8').replace(/^\uFEFF/, '')));
const gelesen = JSON.parse(fs.readFileSync(path.join(WURZEL, 'tests/fixtures/karten_scan_gelesen.json'), 'utf8'));
// Schranken an den EINGEFRORENEN Lesungen, keine Wochenwerte
const MINDEST_LESUNGEN = 180, MINDEST_GERADE = 0.9, HOECHSTENS_FALSCH = 0.02, MINDEST_FAELSCHUNGEN = 2000;
const id = (k) => `${k.set} ${String(k.number).replace(/^0+(?=\d)/, '')}`;

test('nie eine falsche Karte, bei keiner der echten Lesungen', () => {
    assert.ok(gelesen.length >= MINDEST_LESUNGEN, `nur ${gelesen.length} Lesungen`);
    const falsch = gelesen.map((g) => [g, finde(g.texte, v)]).filter(([g, e]) => e && id(e.karte) !== g.karte).map(([g, e]) => `${g.karte} ${g.art} → ${id(e.karte)}`);
    assert.deepEqual(falsch, []);
});
test('gerade Aufnahmen werden fast alle erkannt', () => {
    const l = gelesen.filter((g) => g.art === 'leicht'), da = l.filter((g) => finde(g.texte, v));
    assert.ok(da.length / l.length >= MINDEST_GERADE, `${da.length} von ${l.length}`);
});
test('Karten mit gleichem Namen unterscheidet die Nummer, nicht der Name', () => {
    const a = finde(['Dragapult ex', 'TWM EN', '130/167'], v), b = finde(['Dragapult ex', 'TWM EN', '200/167'], v);
    assert.equal(id(a.karte), 'TWM 130'); assert.equal(id(b.karte), 'TWM 200'); assert.ok(a.sicher && b.sicher);
    assert.equal(finde(['Dragapult ex'], v), null, 'der Name allein entscheidet nie');
});
test('ein zufälliges Kürzel mit falscher Set-Größe zählt nicht', () => {
    assert.equal(finde(['Illus. H1 61/146'], v), null);
});
test('sicher ist nur, was Kürzel, Nummer und Namen trägt; ohne Namen gibt es keine Karte', () => {
    assert.equal(finde(['Dragapult ex', '130/167'], v).sicher, false, 'ohne Kürzel nie sicher');
    assert.equal(finde(['TWM EN', '130/167'], v), null, 'ohne Namen nichts');
    const e = finde(['Dragapult ex', 'Evolves from Drakloak', 'TWM EN', '129/167'], v);
    assert.ok(!e, 'die Vorstufe auf der Karte bestätigt keine falsch gelesene Nummer');
});
test('eine falsch gelesene Ziffer ergibt höchstens in zwei von hundert Fällen eine andere Karte', () => {
    let n = 0, falsch = 0;
    for (const g of gelesen) g.texte.forEach((t, i) => {
        const m = t.match(/(\d{1,3})\s*\/\s*\d{2,3}/);
        if (!m) return;
        for (let k = 0; k < m[1].length; k++) for (let z = 0; z < 10; z++) {
            if (m[1][k] === String(z)) continue;
            const texte = [...g.texte]; texte[i] = t.replace(m[1], m[1].slice(0, k) + z + m[1].slice(k + 1));
            const e = finde(texte, v); n++; if (e && id(e.karte) !== g.karte) falsch++;
        }
    });
    assert.ok(n > MINDEST_FAELSCHUNGEN && falsch / n < HOECHSTENS_FALSCH, `${falsch} von ${n}`);
});
test('Promos: die Nummer steht allein, das Kürzel klebt am Text', () => {
    assert.equal(id(finde(['Kingdra ex', 'HFSVPENP', '131'], v).karte), 'SVP 131');
});
