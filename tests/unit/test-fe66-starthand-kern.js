'use strict';
/*
 * FE-66 (Hausi 22.12.2026, Entwurf C): Chance je Zug — nur gezogen, First, Second.
 * Geprueft wird der Kern durch Ausfuehren; jede Suchkarte einzeln mit einem Deck,
 * in dem die richtige Antwort feststeht oder von Hand nachrechenbar ist.
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const K = require('../../js/starthand-kern.js');

const mk = (name, extra) => Object.assign({ name, basis: false, pokemon: false, energie: false, hp: null, regelbox: false, such: '' }, extra);
const BASIS = { basis: true, pokemon: true, hp: 70 };
/** Ein Deck aus [Name, Anzahl, Merkmale]; aufgefuellt auf 60 mit Fuellkarten. */
function deck(teile) {
    const d = [];
    teile.forEach(([name, n, extra]) => { for (let i = 0; i < n; i++) d.push(mk(name, extra)); });
    while (d.length < 60) d.push(mk('Fuell' + d.length));
    return d;
}
const lauf = (d, ziele, extra) => K.simuliere(Object.assign({ deck: d, ziele, iterationen: 6000 }, extra)).quote;
const c = (n, k) => { let r = 1; for (let i = 1; i <= k; i++) r = r * (n - k + i) / i; return r; };

test('nur gezogen: die Zahl je Zug ist die hypergeometrische', () => {
    // Ohne Basis-Pokemon laeuft es ohne Mulligan-Regel — dann ist die Formel exakt.
    const q = lauf(deck([['Ziel', 4]]), ['Ziel'], { iterationen: 60000 });
    [7, 8, 9, 10].forEach((gesehen, i) => {
        const soll = (1 - c(56, gesehen) / c(60, gesehen)) * 100;
        assert.ok(Math.abs(q[i] - soll) < 1, `nach ${gesehen} Karten: ${q[i]} statt ${soll}`);
    });
});

test('die Chance sinkt von Zug zu Zug nie, auch nicht mit Suchkarten', () => {
    const d = deck([['A', 4, BASIS], ['B', 3, { pokemon: true }], ['E', 3, { energie: true }], ['Poffin', 4, { such: 'poffin' }],
        ['Ball', 4, { such: 'ultraball' }], ['Lillie', 4, { such: 'lillie' }], ['Crispin', 3, { such: 'crispin' }]]);
    ['first', 'second'].forEach((beginnt) => {
        const q = lauf(d, ['A', 'B', 'E'], { suchkarten: true, beginnt });
        for (let i = 1; i < q.length; i++) assert.ok(q[i] >= q[i - 1], beginnt + ': ' + q.join(' / '));
    });
});

test('Buddy-Buddy Poffin holt nur Basis-Pokemon bis 70 KP', () => {
    const mit = (hp) => lauf(deck([['Start', 20, BASIS], ['Ziel', 2, { basis: true, pokemon: true, hp }], ['Poffin', 25, { such: 'poffin' }]]), ['Ziel'], { suchkarten: true })[1];
    assert.ok(mit(70) > 90, 'mit 70 KP: ' + mit(70));
    assert.ok(mit(80) < 45, 'mit 80 KP: ' + mit(80));
    assert.ok(mit(null) < 45, 'unbekannte KP zaehlen nicht als passend');
});

test('Poke Pad holt keine Karte mit Regelbox, Ultra Ball schon', () => {
    const mit = (such, regelbox) => lauf(deck([['Start', 20, BASIS], ['Ziel', 2, { pokemon: true, hp: 300, regelbox }], ['Suche', 15, { such }]]), ['Ziel'], { suchkarten: true })[1];
    assert.ok(mit('pokepad', false) > 80);
    assert.ok(mit('pokepad', true) < 45);
    assert.ok(mit('ultraball', true) > 70);
});

test('Ultra Ball braucht zwei Karten zum Ablegen', () => {
    // Alles ausser Ziel ist Suchkarte: nichts Ablegbares, also bleibt es beim Ziehen.
    const d = [];
    for (let i = 0; i < 4; i++) d.push(mk('Ziel', { pokemon: true }));
    while (d.length < 60) d.push(mk('Ball', { such: 'ultraball' }));
    const q = K.simuliere({ deck: d, ziele: ['Ziel'], suchkarten: true, iterationen: 20000 }).quote;
    const soll = (1 - c(56, 8) / c(60, 8)) * 100;
    assert.ok(Math.abs(q[1] - soll) < 2, q[1] + ' statt ' + soll);
});

test('wer beginnt, spielt in Zug 1 keinen Supporter — und danach hoechstens einen je Zug', () => {
    const d = deck([['Start', 12, BASIS], ['E1', 1, { energie: true }], ['E2', 1, { energie: true }], ['E3', 1, { energie: true }],
        ['Crispin', 30, { such: 'crispin' }]]);
    const first = lauf(d, ['E1', 'E2'], { suchkarten: true, beginnt: 'first' });
    const second = lauf(d, ['E1', 'E2'], { suchkarten: true, beginnt: 'second' });
    assert.ok(first[1] < 10, 'First Zug 1: ' + first[1]);
    assert.ok(second[1] > 60, 'Second Zug 1: ' + second[1]);
    // Drei Energien brauchen zwei Crispin, also zwei Zuege.
    const drei = lauf(d, ['E1', 'E2', 'E3'], { suchkarten: true, beginnt: 'second' });
    assert.ok(drei[1] < 40 && drei[2] > 45, drei.join(' / '));
});

test('sechs Preiskarten liegen beiseite: eine Einzelkarte ist nicht immer zu finden', () => {
    const d = deck([['Start', 20, BASIS], ['Ziel', 1, { pokemon: true }], ['Pad', 30, { such: 'pokepad' }]]);
    const q = lauf(d, ['Ziel'], { suchkarten: true, iterationen: 20000 });
    assert.ok(q[3] < 92 && q[3] > 86, 'rund 6 von 60 Karten sind Preise: ' + q[3]);
});

test('ohne Suchkarte im Deck sind die drei Spalten dieselbe Rechnung', () => {
    const r = K.tabelle(deck([['A', 4, BASIS]]), ['A'], 2000);
    assert.equal(r.suchkarten, false);
    assert.deepEqual(r.first, r.gezogen);
    assert.deepEqual(r.second, r.gezogen);
});

test('die Starthand steht in allen drei Spalten mit derselben Zahl', () => {
    const r = K.tabelle(deck([['A', 4, BASIS], ['B', 6, BASIS], ['Poffin', 4, { such: 'poffin' }]]), ['A'], 3001);
    assert.equal(r.first[0], r.gezogen[0]);
    assert.equal(r.second[0], r.gezogen[0]);
});

test('jede Suchkarte steht mit Set und Nummer in der Kartendatenbank und ist der gemeinte Druck', () => {
    const roh = JSON.parse(require('node:fs').readFileSync(require('node:path').join(__dirname, '../../data/all_cards_merged.json'), 'utf8'));
    const NAMEN = { poffin: 'Buddy-Buddy Poffin', ultraball: 'Ultra Ball', pokepad: 'Poké Pad', lillie: "Lillie's Determination", crispin: 'Crispin' };
    Object.keys(K.SUCHKARTEN).forEach((druck) => {
        const k = roh.cards.find((x) => x.set + '-' + x.number === druck);
        assert.ok(k, druck + ' fehlt in der Datenbank');
        assert.equal(k.name_en, NAMEN[K.SUCHKARTEN[druck]]);
    });
    assert.equal(Object.keys(NAMEN).length, Object.keys(K.SUCHKARTEN).length);
});

test('eine gesuchte Suchkarte wird nicht weggespielt: mit Suchkarten nie schlechter als nur gezogen', () => {
    const d = deck([['Start', 12, BASIS], ['Ball', 1, { such: 'ultraball' }], ['Drag', 4, { pokemon: true, regelbox: true, hp: 320 }]]);
    const ohne = lauf(d, ['Ball', 'Drag'], { iterationen: 40000 });
    const mit = lauf(d, ['Ball', 'Drag'], { iterationen: 40000, suchkarten: true });
    assert.ok(mit[3] > ohne[3] - 0.6, mit[3] + ' statt mindestens ' + ohne[3]);
});
