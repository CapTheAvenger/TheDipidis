/**
 * FE-84 (Hausi 09.12.2026) — Sammelbox: Archetypen aus allen Formaten in eine
 * Box legen (Cinccino + Doublade in eine eigene Box; Poison Archaludon in die
 * Box „Archaludon-Decks"). Die Logik wird AUSGEFÜHRT.
 *  1. Je Karte zählt die HÖCHSTE Anzahl über die Archetypen, nicht die Summe.
 *  2. Zuordnung über Set + Nummer / Drucke, nie über den Namen.
 *  3. Hauptarchetyp + Zusatz; eigene Box nur Zusatz; keine Dubletten.
 *  4. Entfernen: nur leere Karten, die bis eben aus den Daten kamen, gehen raus.
 */
'use strict';
const { describe, it } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const L = require('../../js/archetyp-box.js');
const QUELLE = fs.readFileSync(path.join(__dirname, '..', '..', 'js', 'archetyp-box.js'), 'utf8');
const ohne = (q) => q.replace(/\/\*[\s\S]*?\*\//g, '').replace(/(^|[^:'"])\/\/[^\n]*/g, '$1');

const f = (set, number, name, max, refs, formate) => ({ id: L.kartenId(set, number), name, set, number, typ: 'Pokemon',
  anzahl: max, maxAnzahl: max, anteil: 100, refs: refs || [], formate: formate || {} });

describe('FE-84: Sammelbox', () => {
  /* Auszug Cinccino / Doublade (alle Formate, gezählt 09.12.2026) */
  const cinccino = [f('MEE', '8', 'Metal Energy', 21), f('MEG', '131', 'Ultra Ball', 2, [], { 'TEF-DLR': 50 }), f('SFA', '72', 'Cinccino ex', 3)];
  const doublade = [f('SVE', '24', 'Metal Energy', 4, ['MEE-8']), f('MEG', '131', 'Ultra Ball', 4, [], { 'TEF-DLR': 100 }), f('POR', '57', 'Doublade', 4), f('POR', '58', 'Aegislash', 4)];

  it('höchste Anzahl je Karte, nicht die Summe; Drucke derselben Karte zusammen', () => {
    const r = L.frischeZusammenlegen([cinccino, doublade]);
    const je = Object.fromEntries(r.map((k) => [k.name, k.maxAnzahl]));
    assert.equal(r.length, 5);
    assert.equal(je['Metal Energy'], 21);
    assert.equal(je['Ultra Ball'], 4);
    const ub = r.find((k) => k.name === 'Ultra Ball');
    assert.equal(ub.formate['TEF-DLR'], 100);
  });

  it('gleicher Name, anderer Druck ohne gemeinsamen Druck: zwei Karten', () => {
    const r = L.frischeZusammenlegen([[f('AAA', '1', 'Boss', 2)], [f('BBB', '2', 'Boss', 3)]]);
    assert.equal(r.length, 2);
  });

  it('Archetypen der Box: Haupt + Zusatz, eigene Box nur Zusatz, ohne Dubletten', () => {
    const fam = { archetyp: '__familie__|Archaludon', zusatz: ['Poison Archaludon', 'poison archaludon', ''] };
    assert.equal(JSON.stringify(L.boxArchetypen(fam)), JSON.stringify(['__familie__|Archaludon', 'Poison Archaludon']));
    const eigen = Object.assign(L.neueEigeneBox('Metal-Engine', '2026-12-09'), { zusatz: ['Cinccino', 'Doublade'] });
    assert.equal(JSON.stringify(L.boxArchetypen(eigen)), JSON.stringify(['Cinccino', 'Doublade']));
    assert.equal(L.boxArchetypen(L.neueEigeneBox('x', '2026-12-09')).length, 0);
    const b2 = L.zusatzSetzen(L.zusatzSetzen(eigen, 'Doublade', false), 'Cinccino', true);
    assert.equal(JSON.stringify(L.zusatzVon(b2)), JSON.stringify(['Cinccino']));
  });

  it('Abgleich mit zusammengelegten Archetypen legt alle Karten an', () => {
    const box = Object.assign(L.neueEigeneBox('Metal-Engine', '2026-12-09'), { zusatz: ['Cinccino', 'Doublade'] });
    const erg = L.abgleichen(box, L.frischeZusammenlegen([cinccino, doublade]), { datenStand: '2026-12-06' }, '2026-12-09');
    assert.equal(erg.box.karten.length, 5);
    assert.equal(erg.box.karten.find((k) => k.name === 'Ultra Ball').gefordert, 4);
  });

  it('Entfernen: leere Karten aus Daten gehen raus, „drin“, Handarbeit und Altbenanntes bleiben', () => {
    const box = Object.assign(L.neueEigeneBox('Metal-Engine', '2026-12-09'), { zusatz: ['Cinccino', 'Doublade'] });
    let b = L.abgleichen(box, L.frischeZusammenlegen([cinccino, doublade]), {}, '2026-12-09').box;
    // Doublade als drin markiert
    b = L.drinSetzen(b, L.kartenId('POR', '57'), 2);
    b.karten.push({ id: 'XYZ-1', name: 'Alt', set: 'XYZ', number: '1', inDaten: false, manuell: false, drucke: [] });
    const vorher = b;
    const ohneDoublade = L.abgleichen(L.zusatzSetzen(b, 'Doublade', false), L.frischeZusammenlegen([cinccino]), {}, '2026-12-09').box;
    const r = L.verwaisteWeg(ohneDoublade, vorher).karten.map((k) => k.name).sort();
    assert.equal(JSON.stringify(r), JSON.stringify(['Alt', 'Cinccino ex', 'Doublade', 'Metal Energy', 'Ultra Ball']));
  });

  it('Verdrahtung: Abgleich über alle Archetypen, Aktualisieren nimmt eigene Boxen mit Zusatz mit', () => {
    const q = ohne(QUELLE);
    assert.ok(q.length > QUELLE.length * 0.3);
    assert.match(q, /const namen = boxArchetypen\(box\);/);
    assert.match(q, /\.filter\(function \(b\) \{ return boxArchetypen\(b\)\.length > 0; \}\)/);
    assert.match(q, /zusatzBlock\(eine\) \+ listeBlock\(eine\)/);
  });
});

describe('FE-85: Auswahlliste aller Archetypen, Suchfeld grenzt ein', () => {
  const namen = [{ name: 'Archaludon', turniere: 29 }, { name: 'Poison Archaludon', turniere: 9 }, { name: 'Doublade', turniere: 1 }];
  const box = { archetyp: 'Archaludon', zusatz: [] };
  it('ohne Suche alle, die noch nicht in der Box sind', () => {
    assert.equal(L.zusatzTreffer(namen, box, '').map((z) => z.name).join('|'), 'Poison Archaludon|Doublade');
  });
  it('Suche grenzt ein (Teilwort, Groß/klein egal)', () => {
    assert.equal(L.zusatzTreffer(namen, box, 'ARCHAL').map((z) => z.name).join('|'), 'Poison Archaludon');
    assert.equal(L.zusatzTreffer(namen, { archetyp: 'Archaludon', zusatz: ['Poison Archaludon'] }, 'archal').length, 0);
  });
  it('Verdrahtung: kein Datalist mehr, ein Tipp auf eine Zeile fügt hinzu', () => {
    const q = ohne(QUELLE);
    assert.ok(!/<datalist id="abxZusatzListe"/.test(q));
    assert.match(q, /onclick="ArchetypBox\.zusatzHinzufuegen\(this\.dataset\.box, this\.dataset\.name\)"/);
    assert.match(q, /oninput="ArchetypBox\.zusatzListe\(this\.dataset\.box, this\.value\)"/);
  });
});
