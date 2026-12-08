/*
 * FE-82 (Hausi 08.12.2026): Ordner-Analyse → alle Karten in den Proxy,
 * je Karte die höchste Anzahl EINER Deck-Version (4 Ogerpon, nicht 8).
 * _gatherFolderCardsForProxy wird AUSGEFÜHRT (Kommentare entfernt).
 */
'use strict';
const { describe, it } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const Q0 = fs.readFileSync(path.join(__dirname, '..', '..', 'js', 'firebase-collection.js'), 'utf8');
const ohne = (q) => q.replace(/\/\*[\s\S]*?\*\//g, '').replace(/(^|[^:])\/\/[^\n]*/g, '$1');

function laden() {
  const q = ohne(Q0);
  assert.ok(q.length > Q0.length * 0.3, 'Ausschneiden entfernte zu viel');
  const a = q.indexOf('const _ORDNER_SVE_BASIS');
  const b = q.indexOf('function printFolderProxies(', a);
  assert.ok(a > 0 && b > a, 'Funktion nicht gefunden');
  return Function(q.slice(a, b) + '\nreturn _gatherFolderCardsForProxy;')();
}

const DECKS = [
  { folder: 'Johnny', cards: { 'Teal Mask Ogerpon ex (TWM 25)': 4, 'Ultra Ball (MEG 131)': 3, 'Grass Energy (MEE 9)': 12, 'Night Stretcher (SFA 61)': 2 } },
  { folder: 'Johnny', cards: { 'Teal Mask Ogerpon ex (TWM 25)': 4, 'Ultra Ball (MEG 131)': 2, 'Ultra Ball (SVI 196)': 2, 'Grass Energy (SVE 17)': 16, 'Night Stretcher (SFA 61)': 3 } },
  { folder: 'Johnny', cards: { 'Ultra Ball (MEG 131)': 3, 'Night Stretcher (SFA 61)': 2, 'Fezandipiti ex (SFA 38)': 1 } },
];

describe('FE-82: Ordner in den Proxy, Maximum je Karte', () => {
  const sammeln = laden();
  const items = sammeln(DECKS);
  const je = Object.fromEntries(items.map(i => [i.name, i]));

  it('Maximum statt Summe: 4 Ogerpon, nicht 8', () => {
    assert.equal(je['Teal Mask Ogerpon ex'].copies, 4);
    assert.equal(je['Night Stretcher'].copies, 3);
    assert.equal(je['Fezandipiti ex'].copies, 1);
  });

  it('Drucke derselben Karte zählen zusammen (2 + 2 Ultra Ball = 4)', () => {
    assert.equal(je['Ultra Ball'].copies, 4);
    assert.equal(items.filter(i => i.name === 'Ultra Ball').length, 1);
  });

  it('Basis-Energie als SVE 17–24, Maximum 16', () => {
    assert.deepEqual(je['Grass Energy'], { name: 'Grass Energy', setCode: 'SVE', number: '17', copies: 16 });
  });

  it('Summe = Summe der Maxima', () => {
    assert.equal(items.reduce((s, i) => s + i.copies, 0), 4 + 4 + 16 + 3 + 1);
  });

  it('der Knopf steht in der Ordner-Analyse und ruft printFolderProxies', () => {
    const q = ohne(Q0);
    const a = q.indexOf('function renderFolderSummary(');
    const teil = q.slice(a, q.indexOf('function lookupCardData(', a));
    assert.match(teil, /onclick="printFolderProxies\(this\.dataset\.ordner\)"/);
    assert.match(teil, /Proxy \(max\. je Karte\)/);
  });
});
