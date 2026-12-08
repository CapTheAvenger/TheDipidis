/*
 * FE-83 (Hausi 08.12.2026): Vergangenes Meta, Doublade (Las Vegas) — Metal
 * und Psychic Energy standen zwischen den Pokémon und den Unterstützern.
 * Die Turnierdateien führen die Basis-Energie-Drucke MEE 9–16 ohne
 * Kartenart; leer hieß „Pokemon“. sortCardsByType wird AUSGEFÜHRT
 * (Kommentare entfernt), mit Stummeln für die Datenbank-Helfer.
 */
'use strict';
const { describe, it } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const Q0 = fs.readFileSync(path.join(__dirname, '..', '..', 'js', 'app-deck-builder.js'), 'utf8');
const ohne = (q) => q.replace(/\/\*[\s\S]*?\*\//g, '').replace(/(^|[^:'"])\/\/[^\n]*/g, '$1');

function schneide(q, kopf) {
  const a = q.indexOf(kopf);
  assert.ok(a >= 0, 'fehlt: ' + kopf);
  const auf = q.indexOf('{', a);
  let t = 0;
  for (let i = auf; i < q.length; i++) {
    if (q[i] === '{') t++;
    else if (q[i] === '}') { t--; if (t === 0) return q.slice(a, i + 1); }
  }
  throw new Error('offen: ' + kopf);
}

function laden() {
  const q = ohne(Q0);
  assert.ok(q.length > Q0.length * 0.3, 'Ausschneiden entfernte zu viel');
  const rx = null;
  const code = [rx ? rx[0] : '',

    schneide(q, 'function getCardTypeCategory('),
    schneide(q, 'function sortCardsByType(')].join('\n')
    + '\nthis.sortiere = sortCardsByType;';
  const ctx = {
    parseLocaleNumber: (v) => parseFloat(String(v).replace(',', '.')) || 0,
    stripTrainerOwnerPrefix: (s) => s,
    window: {}, console,
  };
  vm.createContext(ctx);
  vm.runInContext(code, ctx);
  return ctx.sortiere;
}

describe('FE-83: Basis-Energie ohne Kartenart sortiert hinter die Trainer', () => {
  const sortiere = laden();
  const karten = [
    { card_name: 'Metal Energy', set_code: 'MEE', set_number: '16', type: '', percentage_in_archetype: '100,0' },
    { card_name: 'Doublade', set_code: 'POR', set_number: '57', type: 'MStage1', percentage_in_archetype: '100,0' },
    { card_name: 'Psychic Energy', set_code: 'MEE', set_number: '13', type: '', percentage_in_archetype: '100,0' },
    { card_name: "Boss's Orders", set_code: 'ASC', set_number: '183', type: 'Supporter', percentage_in_archetype: '100,0' },
    { card_name: 'Ultra Ball', set_code: 'MEG', set_number: '131', type: 'Item', percentage_in_archetype: '100,0' },
  ];

  it('Reihenfolge: Pokémon, Unterstützer, Item, dann Energie', () => {
    const r = JSON.parse(JSON.stringify(sortiere(karten.map(k => Object.assign({}, k))).map(k => k.card_name)));
    assert.equal(r[0], 'Doublade');
    assert.deepEqual(r.slice(1, 3), ["Boss's Orders", 'Ultra Ball']);
    assert.deepEqual(r.slice(3).sort(), ['Metal Energy', 'Psychic Energy']);
  });

  it('eine Karte ohne Art, die keine Basis-Energie ist, bleibt bei den Pokémon', () => {
    const r = sortiere([
      { card_name: 'Unbekannt', type: '', percentage_in_archetype: '50' },
      { card_name: 'Ultra Ball', type: 'Item', percentage_in_archetype: '100' }]).map(k => k.card_name).join('|');
    assert.equal(r, 'Unbekannt|Ultra Ball');
  });
});
