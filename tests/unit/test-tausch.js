/* FE-161, FE-162 (02.01.2027): markierte Karten eines Tauschs in einem Zug buchen und zurückbuchen. Gerechnet wird mit js/tausch.js, alle Bestände sind gesetzt. */
'use strict';
const { test } = require('node:test'), assert = require('node:assert/strict'), path = require('path');
const T = require(path.join(__dirname, '../../js/tausch.js'));
const ort = (id, art = 'normal', key = '') => ({ art, id, key });
const bestand = (o) => (feld, id, key) => o[[feld, id, key || ''].join('/')] || 0;
const kurz = (p) => Object.fromEntries(p.felder.map((f) => [[f.feld, f.id, f.key].join('/'), [f.von, f.nach]]));

test('abgezogen wird genau die markierte Anzahl genau dieser Fassung', () => {
    const ist = bestand({ 'tausch/A|S|1|reverse/': 3, 'reverse/A|S|1/': 4, 'normal/A|S|1/': 2, 'tausch/A|S|1/': 1 });
    const p = T.plane([{ id: 'A|S|1|reverse', n: 2, ort: ort('A|S|1', 'reverse') }], [], ist, () => 0);
    assert.deepEqual(kurz(p), { 'tausch/A|S|1|reverse/': [3, 1], 'reverse/A|S|1/': [4, 2] });
    assert.deepEqual(p.boxen, []); assert.deepEqual(p.binder, [{ id: 'A|S|1|reverse', n: 2 }]);
});
test('aus einer Box kommt nur, was lose nicht mehr da ist', () => {
    const p = (besitz, packt, n) => T.plane([{ id: 'a', n, ort: ort('a') }], [], bestand({ 'tausch/a/': 9, 'normal/a/': besitz }), () => packt).boxen;
    assert.deepEqual(p(4, 2, 2), []); assert.deepEqual(p(4, 3, 2), [{ id: 'a', n: 1 }]); assert.deepEqual(p(2, 2, 2), [{ id: 'a', n: 2 }]);
});
test('nie unter null, auch wenn die Karte nicht in der Sammlung steht', () => {
    assert.deepEqual(kurz(T.plane([{ id: 'a', n: 2, ort: ort('a') }], [], bestand({ 'tausch/a/': 2 }), () => 0)), { 'tausch/a/': [2, 0] });
});
test('was dazukommt, geht in die gewählte Fassung der Sammlung und von der Wunschliste', () => {
    const p = T.plane([], [{ id: 'a', n: 2, ort: ort('a', 'variante', 'reverse-pokeball') }], bestand({ 'wunsch/a/': 3 }), () => 0);
    assert.deepEqual(kurz(p), { 'wunsch/a/': [3, 1], 'variante/a/reverse-pokeball': [0, 2] });
});
test('dieselbe Karte weg und dazu wird in einem Feld verrechnet', () => {
    const p = T.plane([{ id: 'a', n: 2, ort: ort('a') }], [{ id: 'a', n: 1, ort: ort('a') }], bestand({ 'tausch/a/': 2, 'normal/a/': 5, 'wunsch/a/': 1 }), () => 0);
    assert.deepEqual(kurz(p)['normal/a/'], [5, 4]);
});
test('rückgängig rechnet zurück und lässt spätere Änderungen stehen', () => {
    const felder = T.plane([{ id: 'a', n: 2, ort: ort('a') }], [], bestand({ 'tausch/a/': 2, 'normal/a/': 4 }), () => 0).felder;
    assert.deepEqual(kurz({ felder: T.zurueck(felder, bestand({ 'normal/a/': 2 })) }), { 'tausch/a/': [0, 2], 'normal/a/': [2, 4] });
    assert.deepEqual(kurz({ felder: T.zurueck(felder, bestand({ 'normal/a/': 7 })) })['normal/a/'], [7, 9]);
});
test('der Wert zählt nur Markiertes, höchstens die Anzahl der Liste, Karten ohne Preis werden genannt', () => {
    const s = T.summe(new Map([['a', 5], ['b', 1], ['weg', 1]]), (id) => ({ a: 2, b: 1 }[id] || 0), (id) => (id === 'a' ? 1.5 : 0));
    assert.deepEqual(s, { karten: 3, wert: 3, ohne: 1 });
});
test('die Aufträge ans Konto: je Liste ein Zusammenfassen, weg heißt entfernen, da heißt eintragen', () => {
    const f = (feld, id, nach, key = '') => ({ feld, id, key, von: 1, nach });
    const a = T.auftraege([f('tausch', 'a', 0), f('tausch', 'b', 2), f('normal', 'a', 0), f('normal', 'c', 1), f('reverse', 'a', 3), f('variante', 'a', 0, 'holo-cosmos')]);
    assert.deepEqual(a.raus, { tradelist: ['a'], collection: ['a'] }); assert.deepEqual(a.rein, { tradelist: ['b'], collection: ['c'] });
    assert.deepEqual(a.zahlen.map((z) => [z.pfad.join('/'), z.wert]), [['tradelistCounts/a', null], ['tradelistCounts/b', 2], ['collectionCounts/a', null], ['collectionCounts/c', 1], ['collectionReverseCounts/a', 3], ['collectionVariantCounts/a/holo-cosmos', null]]);
});
test('mehr als 99 steht nirgends', () => {
    assert.deepEqual(kurz(T.plane([], [{ id: 'a', n: 4, ort: ort('a') }], bestand({ 'normal/a/': 97, 'wunsch/a/': 4 }), () => 0))['normal/a/'], [97, 99]);
});
test('der Sammelbinder gibt die Karte her, egal unter welcher Kennung sie dort liegt, und bekommt sie zurück', () => {
    const D = require(path.join(__dirname, '../../js/binder.js')), binder = [{ id: 'x', name: 'X', karten: [{ id: "N's Zorua|PPS9JTG|97", n: 2 }, { id: 'A|S|1', n: 1 }] }, { id: 'y', name: 'Y', karten: [] }];
    const st = D.stellenIn(binder, [{ id: "N's Zorua|JTG|97|stempel-play-pokemon", n: 1 }, { id: 'A|S|1', n: 3 }, { id: 'A|S|1|reverse', n: 1 }]);
    assert.deepEqual(st.map((s) => [s.binder, s.id, s.n]), [['x', "N's Zorua|PPS9JTG|97", 1], ['x', 'A|S|1', 1]]);
    const weg = D.gebucht(binder, st, -1); assert.deepEqual(weg.map((b) => b.karten), [[{ id: "N's Zorua|PPS9JTG|97", n: 1 }]]);
    assert.equal(binder[0].karten[0].n, 2, 'der alte Stand bleibt unberührt, bis das Konto zugesagt hat');
    assert.deepEqual(D.gebucht(weg, st, 1)[0].karten.map((k) => k.n).sort(), [1, 2]);
});
test('steht dieselbe Karte unter zwei Kennungen auf der Tauschliste, geht aus dem Binder nie mehr weg, als drin ist', () => {
    const D = require(path.join(__dirname, '../../js/binder.js')), b = [{ id: 'x', name: 'X', karten: [{ id: 'Z|JTG|97|stempel-play-pokemon', n: 2 }] }];
    const st = D.stellenIn(b, [{ id: 'Z|PPS9JTG|97', n: 2 }, { id: 'Z|JTG|97|stempel-play-pokemon', n: 2 }]);
    assert.equal(st.reduce((s, x) => s + x.n, 0), 2);
    assert.deepEqual(D.gebucht(D.gebucht(b, st, -1), st, 1)[0].karten, b[0].karten);
});
