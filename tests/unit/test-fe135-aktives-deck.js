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

test('herausgenommene Proxys fehlen im Aktiven Deck genauso wie Originale', () => {
    let { box } = L.aktivesDeckSetzen(leer(), [{ eintrag: A, n: 3 }], 'proxy', null, TAG);
    box = L.statusSetzen(box, A.id, 'fehlt');
    assert.deepEqual([L.aktivStand(box).proxy, L.aktivStand(box).fehlt], [0, 3]);
    assert.equal(L.aktivStand(Object.assign({}, box, { karten: [] })).fehlt, 3, 'auch, wenn die Karte ganz weg ist');
});

/* Die Oberflaeche mit Ersatzkonto: die Wege, an denen Karten doppelt oder verloren gehen koennen. */
function seite(opt) {
    const vm = require('node:vm');
    const o = Object.assign({ sammlung: {}, tausch: {}, box: null, schreiben: [] }, opt);
    const db = { A, A2, B };
    const el = {};
    const knoten = () => ({ classList: { add() {}, remove() {}, contains: () => false }, style: {}, setAttribute() {}, addEventListener() {}, appendChild() {},
        querySelector: () => inhalt, querySelectorAll: () => [], innerHTML: '', textContent: '' });
    const inhalt = knoten();
    if (o.liste != null) el.abxListe = { value: o.liste };
    Object.assign(el, o.felder || {});
    const geschrieben = [];
    const ctx = { console: { log() {}, warn() {}, error() {} }, Map, Set, Promise, Date, JSON, setTimeout, clearTimeout, URL,
        localStorage: { getItem: () => null, setItem() {} },
        getCanonicalCardRecord: (s, n) => { const k = Object.values(db).find((x) => x.set === s && x.number === n); return k ? { name: k.name, name_en: k.name, set: s, number: n, rarity: 'Uncommon' } : null; },
        getInternationalPrintsForCard: (s, n) => (s === 'ASC' || s === 'SFA' ? [A, A2] : [B]).map((k) => ({ set: k.set, number: k.number })),
        document: { getElementById: (id) => (id === 'abxVertDialog' ? (el[id] = el[id] || null) : el[id] || null), createElement: () => (el.abxVertDialog = knoten()), body: knoten(),
            addEventListener() {}, querySelector: () => null, querySelectorAll: () => [] },
        fetch: async () => ({ ok: false }), t: (k) => k };
    ctx.window = ctx;
    ctx.allCardsDatabase = [1];
    ctx.auth = { currentUser: { uid: 'U' } };
    const box = Object.assign({ id: 'b1', name: 'ZZ-TEST', eigen: true, archetyp: 'eigen', karten: [] }, o.box || {});
    ctx.db = { collection: () => ({ doc: () => ({ collection: () => ({ get: async () => ({ docs: [{ id: 'b1', data: () => JSON.parse(JSON.stringify(box)) }] }),
        doc: () => ({ set: async (d) => { const f = o.schreiben.shift(); if (f) await f(); geschrieben.push(d); } }) }) }) }) };
    ctx.userCollectionCounts = new Map(Object.entries(o.sammlung));
    ctx.userCollectionReverseCounts = new Map(); ctx.userCollectionVariantCounts = new Map();
    ctx.userTradelist = new Set(Object.keys(o.tausch)); ctx.userTradelistCounts = new Map(Object.entries(o.tausch));
    ctx.sammlungZahlSetzen = (k, n) => { ctx.userCollectionCounts.set(k, n); return true; };
    ctx.tauschlisteSetzen = async (id, n) => { ctx.userTradelistCounts.set(id, n); return true; };
    vm.createContext(ctx);
    vm.runInContext(fs.readFileSync(path.join(__dirname, '../../js/archetyp-box.js'), 'utf8'), ctx);
    return { ctx, AB: ctx.ArchetypBox, geschrieben, inhalt };
}
const NS = 'Night Stretcher|ASC|196';
const mitOriginal = (n) => ({ karten: [Object.assign({}, A, { status: 'original', gefordert: n, manuell: true, drucke: [{ id: A.id, set: 'ASC', number: '196', n }] })] });

test('Aus Sammlung: Kopien, die schon in dieser Box liegen, werden nicht noch einmal angeboten', async () => {
    const s = seite({ liste: '4 Night Stretcher ASC 196', sammlung: { [NS]: 2 }, box: mitOriginal(2) });
    await s.AB.boxenLaden();
    await s.AB.deckEinlegen('sammlung');
    await s.AB.deckFertig();
    const k = s.geschrieben[0].karten[0];
    assert.equal(k.drucke.reduce((a, d) => a + d.n, 0), 2, 'nicht mehr Originale als Besitz');
    assert.equal(s.geschrieben[0].aktiv.karten[0].proxy, 2);
});

test('scheitert das Speichern, legt der zweite Versuch nichts doppelt hinein', async () => {
    const s = seite({ liste: '2 Night Stretcher ASC 196', schreiben: [async () => { throw new Error('offline'); }] });
    await s.AB.boxenLaden();
    await s.AB.deckEinlegen('aufnehmen');
    await s.AB.deckFertig();
    assert.equal(s.ctx.userCollectionCounts.size, 0, 'ohne Box auch keine Sammlung');
    await s.AB.deckFertig();
    assert.equal(s.geschrieben[0].karten[0].drucke[0].n, 2);
    assert.equal(s.ctx.userCollectionCounts.get(NS), 2);
});

test('langsames Speichern leert die Tauschliste nicht', async () => {
    const s = seite({ liste: '2 Night Stretcher ASC 196', sammlung: { [NS]: 2 }, tausch: { [NS]: 2 }, schreiben: [() => new Promise((r) => setTimeout(r, 1900))] });
    await s.AB.boxenLaden();
    await s.AB.deckEinlegen('aufnehmen');
    await s.AB.deckFertig();
    await new Promise((r) => setTimeout(r, 1700));
    assert.equal(s.ctx.userCollectionCounts.get(NS), 4);
    assert.equal(s.ctx.userTradelistCounts.get(NS), 2);
});

test('UI-180: gedruckt wird das festgelegte Artwork, sonst der Print der Liste', () => {
    const karte = { id: 'ASC-196', name: 'Night Stretcher', set: 'ASC', number: '196', status: 'fehlt', drucke: [] };
    const box = { karten: [karte], aktiv: { karten: [{ id: 'ASC-196', name: 'Night Stretcher', set: 'ASC', number: '196', n: 2, proxy: 2 }] } };
    assert.deepEqual(L.aktivStand(box).zeilen[0].druck, { set: 'ASC', number: '196' });
    karte.artwork = { id: 'SSP-251', set: 'SSP', number: '251' };
    const z = L.aktivStand(box).zeilen[0];
    assert.deepEqual(z.druck, { set: 'SSP', number: '251' });
    assert.equal(z.karte.number, '196', 'die Liste selbst bleibt, wie sie ist');
    assert.match(fs.readFileSync(path.join(__dirname, '..', '..', 'js', 'archetyp-box.js'), 'utf8'),
        /addCardToProxy\(z\.karte\.name, z\.druck\.set, z\.druck\.number, z\.proxy, true\)/);
});

test('FE-143: „Karten in die Box“ legt die Liste als fehlend hinein, ohne Aktives Deck', async () => {
    const s = seite({ liste: '3 Night Stretcher ASC 196' });
    await s.AB.boxenLaden();
    await s.AB.listeEinfuegen();
    assert.equal(s.geschrieben.length, 1);
    assert.deepEqual([s.geschrieben[0].karten[0].status, s.geschrieben[0].karten[0].gefordert], ['fehlt', 3]);
    assert.equal(s.geschrieben[0].aktiv, undefined);
});

test('FE-143: „Box anlegen“ nimmt Name und Liste in einem Schritt', async () => {
    const s = seite({ felder: { abxEigenName: { value: 'ZZ-TEST Wailord' }, abxEigenListe: { value: '3 Night Stretcher ASC 196\n9 Quatsch XYZ 1' } } });
    await s.AB.eigeneAnlegen();
    const letzte = s.geschrieben[s.geschrieben.length - 1];
    assert.equal(letzte.name, 'ZZ-TEST Wailord');
    assert.deepEqual(letzte.karten.map((k) => [k.id, k.gefordert, k.status]), [[A.id, 3, 'fehlt']]);
    assert.equal(letzte.aktiv, undefined);
});

test('FE-143: ohne Liste entsteht wie bisher eine leere Box', async () => {
    const s = seite({ felder: { abxEigenName: { value: 'ZZ-TEST leer' }, abxEigenListe: { value: '  ' } } });
    await s.AB.eigeneAnlegen();
    assert.equal(s.geschrieben.length, 1);
    assert.equal(s.geschrieben[0].karten.length, 0);
});
