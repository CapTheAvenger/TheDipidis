/**
 * FE-86 (Hausi 09.12.2026): „Warum wird bei den Boxen nicht die Regel für
 * die Energien eingehalten" — die Box zeigte Metal Energy MEE 16 und
 * Psychic Energy MEE 13. Festlegung: Basis-Energie immer SVE 17–24.
 * Ausgeführt: eintragAusUebersicht mit Stummeln der Kartendatenbank, und
 * abgleichen mit einer alten Box (Umzug auf SVE, „drin“ bleibt).
 */
'use strict';
const { describe, it } = require('node:test');
const assert = require('node:assert/strict');

/* Auszug Kartendatenbank: SVE 24 (Metal), SVE 21 (Psychic); MEE 16/13 fehlen. */
const DB = {
  'SVE-24': { set: 'SVE', number: '24', name_en: 'Metal Energy', image_url: 'sve24.png',
    prints: ['MEE-16', 'MEE-8', 'SVE-16', 'SVE-24', 'SVE-8'] },
  'SVE-21': { set: 'SVE', number: '21', name_en: 'Psychic Energy', image_url: 'sve21.png',
    prints: ['MEE-13', 'MEE-5', 'SVE-13', 'SVE-21', 'SVE-5'] },
};
global.getCanonicalCardRecord = (s, n) => DB[String(s).toUpperCase() + '-' + String(n)] || null;
global.getInternationalPrintsForCard = (s, n) => ((DB[s + '-' + n] || {}).prints || []).map((p) => ({ set: p.split('-')[0], number: p.split('-')[1] }));
global.getCardType = (name, s, n) => (DB[s + '-' + n] ? 'Energy' : '');
const L = require('../../js/archetyp-box.js');

describe('FE-86: Basis-Energie in der Box als SVE 17–24', () => {
  it('Karte aus der Übersicht (MEE 16) wird SVE 24, Typ Energie', () => {
    const e = L.eintragAusUebersicht({ card_name: 'Metal Energy', set_code: 'MEE', set_number: '16', max_count: '21' }, 1);
    assert.equal(e.id, 'SVE-24');
    assert.equal(e.typ, 'Energy');
    assert.ok(e.refs.indexOf('MEE-16') >= 0);
  });

  it('andere Karten bleiben auf ihrem Druck', () => {
    const e = L.eintragAusUebersicht({ card_name: 'Ultra Ball', set_code: 'MEG', set_number: '131', max_count: '4' }, 1);
    assert.equal(e.id, 'MEG-131');
  });

  it('alte Box mit MEE 13 zieht beim Abgleich auf SVE 21 um, „drin“ bleibt', () => {
    const alt = L.neueBox({ name: 'x', archetyp: 'Doublade' }, [{ id: 'MEE-13', name: 'Psychic Energy', set: 'MEE', number: '13', typ: '', maxAnzahl: 3, refs: [] }], '2026-12-08');
    alt.karten[0].drucke = [{ id: 'MEE-13', set: 'MEE', number: '13', n: 2 }];
    const f = L.eintragAusUebersicht({ card_name: 'Psychic Energy', set_code: 'MEE', set_number: '13', max_count: '3' }, 1);
    const k = L.abgleichen(alt, [f], {}, '2026-12-09').box.karten;
    assert.equal(k.length, 1);
    assert.equal(k[0].id, 'SVE-21');
    assert.equal(k[0].bild, 'sve21.png');
    assert.equal(L.drin(k[0]), 2);
  });
});
