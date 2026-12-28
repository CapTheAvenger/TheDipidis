/**
 * FE-142 (Hausi 28.12.2026): „wieso darf ich nicht mehr als 4 Stueck in die
 * Tauschbox packen?“ Die Tauschliste kennt keine 4er-Grenze. Ausgefuehrt,
 * nicht gelesen.
 */
const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const Q = fs.readFileSync(path.join(__dirname, '..', '..', 'js', 'firebase-collection.js'), 'utf8');

function schneide(name) {
    const i = Q.indexOf('async function ' + name + '(');
    let t = 0; let e = Q.indexOf('{', i);
    for (; e < Q.length; e++) { if (Q[e] === '{') t++; else if (Q[e] === '}' && --t === 0) break; }
    return Q.slice(i, e + 1);
}
function baue(name, vorher) {
    const max = Q.match(/const SAMMLUNG_MAX = (\d+);/)[1];
    const geschrieben = [];
    const window = { userTradelist: new Set(), userTradelistCounts: new Map([['K', vorher]]) };
    const f = new Function('window', 'auth', 'requireSignIn', 'db', 'firebase', 'countFieldRef', 'fcText', 'showNotification', 'updateTradelistUI', 'console',
        'const SAMMLUNG_MAX = ' + max + ';' + schneide(name) + '; return ' + name + ';')(
        window, { currentUser: { uid: 'U' } }, () => true,
        { collection: () => ({ doc: () => ({ update: async (...a) => { geschrieben.push(a[a.length - 1]); } }) }) },
        { firestore: { FieldValue: { arrayUnion: (x) => x } } }, (a, b) => a + b, (k, v) => v, () => {}, () => {}, { error() {} });
    return { f, window, geschrieben };
}
test('„+“ zaehlt ueber 4 hinaus', async () => {
    const s = baue('addToTradelist', 4);
    await s.f('K'); await s.f('K');
    assert.deepEqual(s.geschrieben, [5, 6]);
    assert.equal(s.window.userTradelistCounts.get('K'), 6);
});
test('eine feste Anzahl wird nicht auf 4 gekuerzt', async () => {
    const s = baue('addToTradelistWithCount', 0);
    await s.f('K', 11);
    assert.deepEqual(s.geschrieben, [11]);
});
