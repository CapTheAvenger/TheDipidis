'use strict';
/*
 * FE-135 (Hausi 22.12.2026): das Aktive Deck einer Archetyp-Box.
 * Gehalten werden die Regeln, nicht Stueckzahlen einer bestimmten Liste:
 *  - Proxy-Weg macht jede Liste sofort vollstaendig spielbar;
 *  - „Aus Sammlung“ legt Originale in die Box, der Rest ist im Deck Proxy und
 *    bleibt in der Box offen (Wunschliste);
 *  - nimmt jemand ein Original heraus, sagt das Aktive Deck es sofort.
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const L = require('../../js/archetyp-box.js');
const QUELLE = fs.readFileSync(path.join(__dirname, '../../js/archetyp-box.js'), 'utf8')
    .replace(/\/\*[\s\S]*?\*\//g, '').replace(/(^|[^:])\/\/[^\n]*/g, '$1');

const karte = (set, number, name, refs) => ({ id: L.kartenId(set, number), set, number, name, bild: '', typ: '', refs: refs || [], anzahl: 1 });
const A = karte('ASC', '196', 'Night Stretcher', [L.kartenId('SFA', '61')]);
const A2 = karte('SFA', '61', 'Night Stretcher', [L.kartenId('ASC', '196')]);
const B = karte('TWM', '25', 'Teal Mask Ogerpon ex');
const TAG = '2026-01-01';
const leer = () => ({ id: 'x', name: 'Test', karten: [] });
const finde = (box, id) => box.karten.find((k) => k.id === id);

test('Proxy-Weg: jede Liste liegt danach vollstaendig als Proxy in der Box', () => {
    const { box } = L.aktivesDeckSetzen(leer(), [{ eintrag: A, n: 3 }, { eintrag: B, n: 2 }], 'proxy', null, TAG);
    const s = L.aktivStand(box);
    assert.deepEqual([s.gesamt, s.original, s.proxy, s.fehlt], [5, 0, 5, 0]);
    assert.equal(finde(box, A.id).status, 'proxy');
    assert.equal(L.drin(finde(box, A.id)), 3);
});

test('zwei Drucke derselben Karte zaehlen als eine Karte', () => {
    const { box } = L.aktivesDeckSetzen(leer(), [{ eintrag: A, n: 1 }, { eintrag: A2, n: 2 }], 'proxy', null, TAG);
    assert.equal(box.karten.length, 1);
    assert.equal(box.aktiv.karten.length, 1);
    assert.equal(L.aktivStand(box).gesamt, 3);
});

test('Proxy-Weg laesst Originale in der Box, wie sie sind', () => {
    let box = L.listeEinlegen(leer(), [{ eintrag: A, n: 4 }], TAG).box;
    box = L.druckeSetzen(box, A.id, [{ id: A2.id, set: 'SFA', number: '61', n: 2 }]);
    box = L.statusSetzen(box, A.id, 'original');
    const vorher = JSON.stringify(L.normiert(finde(box, A.id)).drucke);
    const neu = L.aktivesDeckSetzen(box, [{ eintrag: A, n: 4 }], 'proxy', null, TAG).box;
    assert.equal(JSON.stringify(finde(neu, A.id).drucke), vorher);
    const s = L.aktivStand(neu);
    assert.deepEqual([s.original, s.proxy, s.fehlt], [2, 2, 0]);
});

test('Aus Sammlung: Fassung landet als Original, Fehlendes ist Proxy und bleibt offen', () => {
    const wahl = { [A.id]: [{ id: A2.id, set: 'SFA', number: '61', key: 'r', n: 1 }, { id: A.id, set: 'ASC', number: '196', key: 'n', n: 1 }] };
    const { box } = L.aktivesDeckSetzen(leer(), [{ eintrag: A, n: 3 }, { eintrag: B, n: 2 }], 'sammlung', wahl, TAG);
    const k = finde(box, A.id);
    assert.equal(k.status, 'original');
    assert.equal(k.drucke.find((d) => d.id === A2.id).r, 1);
    assert.equal(finde(box, B.id).status, 'fehlt', 'nicht besessene Karte bleibt offen');
    assert.equal(L.drin(finde(box, B.id)), 0);
    const s = L.aktivStand(box);
    assert.deepEqual([s.gesamt, s.original, s.proxy, s.fehlt], [5, 2, 3, 0]);
});

test('Originale ersetzen Proxys derselben Karte, statt sich dazuzuzaehlen', () => {
    const p = L.aktivesDeckSetzen(leer(), [{ eintrag: A, n: 2 }], 'proxy', null, TAG).box;
    const neu = L.aktivesDeckSetzen(p, [{ eintrag: A, n: 2 }], 'aufnehmen', { [A.id]: [{ id: A.id, set: 'ASC', number: '196', key: 'n', n: 2 }] }, TAG).box;
    assert.equal(L.drin(finde(neu, A.id)), 2);
    assert.deepEqual([L.aktivStand(neu).original, L.aktivStand(neu).proxy], [2, 0]);
});

test('ein herausgenommenes Original fehlt im Aktiven Deck sofort', () => {
    const wahl = { [A.id]: [{ id: A.id, set: 'ASC', number: '196', key: 'n', n: 2 }] };
    let { box } = L.aktivesDeckSetzen(leer(), [{ eintrag: A, n: 2 }], 'sammlung', wahl, TAG);
    box = L.statusSetzen(box, A.id, 'fehlt');
    assert.deepEqual([L.aktivStand(box).original, L.aktivStand(box).proxy, L.aktivStand(box).fehlt], [0, 0, 2]);
});

test('die eingegebene Box wird nicht veraendert und eine Box ohne Deck hat keinen Stand', () => {
    const box = leer();
    const vorher = JSON.stringify(box);
    L.aktivesDeckSetzen(box, [{ eintrag: A, n: 2 }], 'proxy', null, TAG);
    assert.equal(JSON.stringify(box), vorher);
    assert.equal(L.aktivStand(box), null);
});

test('Vorschlag aus der Sammlung: erst freie Kopien, nie mehr als Besitz oder Bedarf', () => {
    const f = [{ besitz: 3, frei: 0 }, { besitz: 2, frei: 2 }];
    assert.deepEqual(L.sammlungVorschlag(2, f), [0, 2]);
    assert.deepEqual(L.sammlungVorschlag(4, f), [2, 2]);
    assert.deepEqual(L.sammlungVorschlag(9, f), [3, 2]);
    assert.deepEqual(L.sammlungVorschlag(0, f), [0, 0]);
});

test('Tauschliste: Proxys gelten nicht als eingepackte Karten', () => {
    const i = QUELLE.indexOf('function gepacktJeTausch');
    const auf = QUELLE.indexOf('{', i);
    let tief = 0; let ende = auf;
    for (; ende < QUELLE.length; ende++) { if (QUELLE[ende] === '{') tief++; else if (QUELLE[ende] === '}' && --tief === 0) break; }
    const bau = new Function('normiert', 'sammlungsSchluessel', 'nullBis', 'variantenSumme', 'tauschId',
        QUELLE.slice(i, ende + 1) + '; return gepacktJeTausch;');
    const f = bau(L.normiert, (d) => 'K|' + d.set + '|' + d.number, (n) => Number(n) || 0, () => 0, (sk, key) => sk + (key === 'r' ? '|reverse' : ''));
    const k = (status) => ({ karten: [Object.assign({}, A, { status, drucke: [{ id: A.id, set: 'ASC', number: '196', n: 2 }] })] });
    assert.equal(f([k('original')]).get('K|ASC|196'), 2);
    assert.equal(f([k('proxy')]).get('K|ASC|196'), undefined);
});

test('die Sammlung wird erst nach erfolgreich geschriebener Box erhoeht', () => {
    const i = QUELLE.indexOf('async function deckFertig');
    const fn = QUELLE.slice(i, QUELLE.indexOf('function sammlungDazu', i));
    assert.ok(fn.indexOf('if (!ok)') > fn.indexOf('await deckSchreiben('), 'Fehlschlag wird geprueft');
    assert.ok(fn.indexOf('sammlungDazu(') > fn.indexOf('if (!ok)'), 'erst danach zaehlt die Sammlung hoch');
});
