/*
 * FE-80 (Hausi 08.12.2026): „16 Grass Energy MEE 9" aus „Liste kopieren"
 * kam beim PTCGL-Import als „Set und Nummer nicht in der Kartendatenbank"
 * zurück. MEE 9 hat keine eigene Zeile, steht aber in international_prints
 * derselben Karte. Die drei Funktionen werden AUSGEFÜHRT (Kommentare
 * entfernt), gegen die echte data/all_cards_merged.json.
 */
'use strict';
const { describe, it } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const Q0 = fs.readFileSync(path.join(__dirname, '..', '..', 'js', 'app-features.js'), 'utf8');
const ohne = (q) => q.replace(/\/\*[\s\S]*?\*\//g, '').replace(/^\s*\/\/.*$/gm, '');

function laden() {
  const q = ohne(Q0);
  assert.ok(q.length > Q0.length * 0.3, 'Ausschneiden entfernte zu viel');
  const a = q.indexOf('function ptcglNachdruckIndex(');
  const b = q.indexOf('window.ptcglZeilenLesen = ptcglZeilenLesen;', a);
  assert.ok(a > 0 && b > a, 'Funktionen nicht gefunden');
  return Function(q.slice(a, b) + '\nreturn { ptcglNachdruckIndex, ptcglNachdruckFinden, ptcglZeilenLesen };')();
}

/* Auszug aus data/all_cards_merged.json, Stand 08.12.2026: MEE 9 hat keine
   eigene Zeile, steht aber in der Druckliste der Grass Energy. */
const DRUCKE = 'MEE-1,MEE-9,PAL-278,SVE-1,SVE-17,SVE-9';
const DB = [['MEE', '1'], ['PAL', '278'], ['SVE', '1'], ['SVE', '9'], ['SVE', '17']].map(([set, number]) =>
  ({ set, number, name: 'Grass Energy', name_en: 'Grass Energy', type: 'Basic Energy', international_prints: DRUCKE }));

describe('FE-80: Import über die Druckliste', () => {
  const f = laden();
  const bySet = {};
  DB.forEach(c => { bySet[`${c.set}_${c.number}`] = c; });
  const index = f.ptcglNachdruckIndex(DB);

  it('MEE 9 hat keine eigene Zeile (sonst prüft der Test nichts)', () => {
    assert.equal(bySet.MEE_9, undefined);
  });

  it('16 Grass Energy MEE 9 kommt ins Deck, als SVE 17 (FE-81)', () => {
    const r = f.ptcglZeilenLesen('Energy: 16\n16 Grass Energy MEE 9\n\nTotal Cards: 16', bySet, index);
    assert.deepEqual(r.nichtGefunden, []);
    assert.deepEqual(r.deck, { 'Grass Energy (SVE 17)': 16 });
    assert.deepEqual(r.ueberVier, [], 'Basis-Energie darf mehr als 4 haben');
  });

  it('ohne SVE 17 in der Datenbank bleibt der gefundene Druck', () => {
    const ohneSve = Object.assign({}, bySet); delete ohneSve.SVE_17;
    const r = f.ptcglZeilenLesen('16 Grass Energy MEE 9', ohneSve, index);
    assert.deepEqual(Object.keys(r.deck), ['Grass Energy (MEE 1)']);
  });

  it('auch ein vorhandener Druck (PAL 278) wird SVE 17', () => {
    const r = f.ptcglZeilenLesen('4 Grass Energy PAL 278', bySet, index);
    assert.deepEqual(r.deck, { 'Grass Energy (SVE 17)': 4 });
  });

  it('unbekannter Druck bleibt gemeldet', () => {
    const r = f.ptcglZeilenLesen('2 Irgendwas XYZ 999', bySet, index);
    assert.deepEqual(r.nichtGefunden, ['2 Irgendwas XYZ 999']);
  });

  it('mehrdeutige Druckliste (verschiedene Karten) ergibt keinen Ersatz', () => {
    const fake = { 'AAA-1': [{ set: 'B', number: '1', name_en: 'X' }, { set: 'C', number: '2', name_en: 'Y' }] };
    assert.equal(f.ptcglNachdruckFinden(fake, 'AAA', '1'), null);
  });

  it('der Import übergibt den Index', () => {
    const a = Q0.indexOf('async function importFromPTCGL(');
    const teil = ohne(Q0.slice(a, Q0.indexOf('function ptcglNachdruckIndex(', a)));
    assert.match(teil, /ptcglZeilenLesen\(ptcglText, cardsBySetNumber, nachdrucke\)/);
  });
});
