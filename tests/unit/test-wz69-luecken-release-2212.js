'use strict';
// WZ-69 (26.12.2026): vier Verhaltensweisen aus dem Release vom 22.12., die
// stimmten, aber von keiner Zusicherung gehalten wurden. Ausgefuehrt, nicht gelesen.
const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const wurzel = path.join(__dirname, '..', '..');
const lies = (f) => fs.readFileSync(path.join(wurzel, f), 'utf8');
const ohneKommentare = (s) => s.replace(/\/\*[\s\S]*?\*\//g, '').replace(/(^|[^:])\/\/[^\n]*/g, '$1');

/** Ausschnitt ab `kopf` bis zur schliessenden Klammer des Rumpfs. */
function schneide(text, kopf) {
    const a = text.indexOf(kopf);
    assert.ok(a >= 0, `${kopf} fehlt`);
    let rund = 0, i = text.indexOf('(', a);
    for (; i < text.length; i++) { if (text[i] === '(') rund++; if (text[i] === ')' && --rund === 0) break; }
    let t = 0;
    for (i = text.indexOf('{', i); i < text.length; i++) {
        if (text[i] === '{') t++;
        if (text[i] === '}' && --t === 0) return text.slice(a, i + 1);
    }
    throw new Error('Ende nicht gefunden');
}

function buehne() {
    const horcher = [];
    const knoten = () => ({
        style: {}, classList: { add() {} }, kinder: [], ohren: {},
        setAttribute() {}, appendChild(k) { this.kinder.push(k); }, focus() {}, select() {},
        addEventListener(a, f) { (this.ohren[a] = this.ohren[a] || []).push(f); },
        remove() { this.weg = true; }, querySelectorAll() { return []; },
    });
    const body = knoten();
    const document = {
        body, activeElement: null, createElement: knoten,
        addEventListener: (a, f) => { if (a === 'keydown') horcher.push(f); },
        removeEventListener: (a, f) => { const i = horcher.indexOf(f); if (i >= 0) horcher.splice(i, 1); },
    };
    const druecke = (key) => {
        const e = { key, verhindert: false, preventDefault() { this.verhindert = true; } };
        horcher.slice().forEach((f) => f(e));
        return e;
    };
    return { document, body, druecke };
}

test('Escape schliesst das Eingabefenster und nur dieses', async () => {
    const b = buehne();
    const k = { document: b.document, window: {}, t: (s) => s, Date, Math, Promise, setTimeout: () => 0, navigator: {} };
    vm.createContext(k);
    vm.runInContext(schneide(lies('js/app-core.js'), 'function showInputModal(') + ';this.auf=showInputModal;', k);
    const antwort = k.auf({ title: 'x', defaultValue: 'y' });
    const e = b.druecke('Escape');
    assert.equal(await Promise.race([antwort, new Promise((r) => setImmediate(() => r('OFFEN')))]), null);
    assert.ok(b.body.kinder[0].weg, 'das Fenster ist noch da');
    assert.ok(e.verhindert, 'ohne preventDefault schliesst dieselbe Taste das Fenster darunter mit');
    assert.equal(b.druecke('Escape').verhindert, false, 'nach dem Schliessen horcht niemand mehr');
});

test('„Leeren“ behaelt den gewaehlten Archetyp in allen drei Ansichten', () => {
    const js = lies('js/app-deck-builder.js');
    const arten = { cityLeague: 'currentCityLeagueArchetype', currentMeta: 'currentMetaArchetype', pastMeta: 'pastMetaCurrentArchetype' };
    const alle = lies('js/app-deck-builder.js') + lies('js/app-core.js') + lies('js/app-past-meta.js') + lies('js/app-current-meta-analysis.js') + lies('js/app-city-league.js');
    for (const [quelle, feld] of Object.entries(arten)) {
        assert.ok(alle.includes('window.' + feld), `window.${feld} gibt es nicht mehr — Zusicherung nachziehen`);
        const w = { [quelle + 'Deck']: { 'A (X 1)': 4 }, [quelle + 'DeckOrder']: ['A (X 1)'], [feld]: 'Dragapult' };
        const vorher = Object.assign({}, w);
        const k = {
            window: w, Date, Object, localStorage: { removeItem() {} }, devLog() {}, updateDeckDisplay() {},
            _deckLeerenScharf: { source: quelle, ab: 0, bis: Infinity }, _deckLeerenLetzterKlick: null,
            _deckLeerenEntschaerfen() {}, _deckLeerenSeltenheitAufraeumen: () => [], _deckLeerenUebersichtNeu() {},
        };
        vm.createContext(k);
        vm.runInContext(schneide(js, 'function clearDeck(') + `;clearDeck('${quelle}');`, k);
        assert.equal(Object.keys(w[quelle + 'Deck']).length, 0, quelle + ': Deck nicht geleert');
        for (const f of Object.keys(vorher)) if (!f.endsWith('Deck') && !f.endsWith('DeckOrder')) assert.equal(w[f], vorher[f], `${quelle}: ${f} verloren`);
    }
});

test('am Handy schneidet .tabs-container mit clip, sonst klebt nichts', () => {
    const css = lies('css/mobile-responsive.css').replace(/\/\*[\s\S]*?\*\//g, '');
    const regeln = [...css.matchAll(/\.tabs-container\s*\{([^}]*)\}/g)].map((m) => m[1]).filter((r) => /overflow\s*:/.test(r));
    assert.ok(regeln.length, 'keine overflow-Regel fuer .tabs-container');
    for (const r of regeln) {
        const letzte = [...r.matchAll(/overflow\s*:\s*([a-z]+)/g)].pop()[1];
        assert.equal(letzte, 'clip', 'die letzte overflow-Angabe gewinnt');
    }
});

test('day2Gemessen ist wahr genau dann, wenn die Schrumpfung eine Zahl ueber 0 kennt', () => {
    const js = ohneKommentare(lies('js/app-meta-call.js'));
    const m = js.match(/day2Gemessen:\s*([^,\n]+),/);
    assert.ok(m, 'Zuweisung day2Gemessen fehlt');
    const f = (wert) => vm.runInNewContext(m[1], { _schrumpf: wert });
    assert.equal(f(0.21), true);
    for (const w of [0, undefined, null, '0.2']) assert.equal(f(w), false, String(w));
});

test('jede Nachricht stoesst den Teamleiter an, mit dem Teil, zu dem sie gehoert', async () => {
    const js = lies('bot/src/office.js').replace(/^import .*$/gm, '').replace(/^export /gm, '');
    const angestossen = [];
    const ohren = {};
    class Telegraf {
        use() {} on(a, f) { ohren[a] = f; } secretPathComponent() { return 'x'; } webhookCallback() {}
        get telegram() { return { setWebhook: async () => {}, callApi: async () => {} }; }
    }
    const k = {
        process: { env: { OFFICE_BOT_TOKEN: 't', OFFICE_CHAT_ID: '1', OFFICE_API_KEY: 'k' } }, console: { info() {}, warn() {} },
        Telegraf, firestore: () => null, setTimeout: () => 0, Date, String, Set, fetch() {}, AbortSignal,
        anstosser: () => (teil) => angestossen.push(teil), ausloeser: () => null,
        nachrichtEreignis: (msg) => ({ fuer: msg.teil, message_id: 5 }), loeschIds: () => [],
        express: { json: () => () => {} }, bremse: () => () => true, fehlerMeldung() {},
        entscheidung() {}, fehlerKurz: String, holeEreignisse() {}, rueckfrage() {}, statusKnopf() {}, uhrzeit() {}, zerlege() {},
    };
    vm.createContext(k);
    vm.runInContext(js + ';mountOffice({ use() {}, get() {}, post() {} }, "https://x");', k);
    await ohren.message({ message: { teil: 'mega-lucario' }, telegram: {}, reply: async () => null });
    assert.deepEqual(angestossen, ['mega-lucario']);
});
