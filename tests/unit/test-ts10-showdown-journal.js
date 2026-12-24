'use strict';
/*
 * TS-10 (24.12.2026): Match aus TCG Showdown ins Battle Journal.
 * Gehalten wird: nur gueltige, frische Uebergaben kommen durch; das
 * Match-Ergebnis von Showdown gilt, solange die Games unveraendert sind;
 * gelesen wird genau einmal und nie von selbst gespeichert.
 * Alles wird AUSGEFUEHRT, nicht im Text gesucht.
 */
const { describe, it } = require('node:test');
const assert = require('node:assert/strict');
const vm = require('node:vm');
const { lies, ausschnitt } = require('./lib-dom-sandkasten.js');

const QUELLE = lies('js', 'battle-journal.js');
const KOPF = ['battleJournalSafeJsonParse', 'showdownUebergabePruefen', 'spieleKennung', 'matchErgebnis', 'deriveOverallResult', 'istNoShow', 'showdownHinweisSetzen', 'showdownUebergabeEinlesen'];
const gut = (mehr) => Object.assign({
    v: 1, ts: 1000, ownDeck: 'Dragapult', opponentDeck: 'Crustle', bestOf: 'bo3', result: 'loss',
    games: [{ turnOrder: 'first', result: 'win' }, { turnOrder: 'second', result: 'loss' }],
}, mehr);

function lade(src, verlangt = true) {
    const speicher = {};
    const rufe = [];
    const els = { ownDeckValue: { value: '' }, opponentValue: { value: '' } };
    const ctx = vm.createContext({
        localStorage: { getItem: (k) => (k in speicher ? speicher[k] : null), removeItem: (k) => { delete speicher[k]; }, setItem: (k, v) => { speicher[k] = v; } },
        openBattleJournalSheet: () => rufe.push('auf'),
        battleJournalElements: () => els,
        selectJournalType: (x) => rufe.push('typ:' + x),
        setBattleJournalChoice: (f, v) => rufe.push(f + ':' + v),
        applyGameDetails: (g) => { speicher.formular = JSON.stringify(g); rufe.push('games:' + g.length); },
        getGameDetails: () => JSON.parse(speicher.formular),
        persistBattleJournalDraftFromForm: () => ctx.showdownHinweisSetzen(),
        journalHinweis: (x) => rufe.push('hinweis:' + x),
        battleJournalText: (_k, f) => f,
        submitBattleJournalEntry: () => rufe.push('GESPEICHERT'),
    });
    vm.runInContext(`var NO_SHOW='noshow'; let showdownWertung=null; const JOURNAL_VERLANGT=${verlangt};
        const SHOWDOWN_UEBERGABE_KEY='k'; const SHOWDOWN_UEBERGABE_MAX_MS=600000;`
        + KOPF.map((n) => ausschnitt(src, 'function ' + n + '(')).join(';\n')
        + `;Object.assign(globalThis,{${KOPF.join(',')},setzeWertung:(w)=>{showdownWertung=w;}});`, ctx);
    return { ctx, speicher, rufe, els };
}
const pruefe = (src, d, jetzt = 2000) => lade(src).ctx.showdownUebergabePruefen(typeof d === 'string' ? d : JSON.stringify(d), jetzt);

describe('TS-10: Uebergabe pruefen', () => {
    it('gueltig: Decks, Games und Ergebnis bleiben', () => {
        const u = pruefe(QUELLE, gut());
        assert.equal(u.ownDeck, 'Dragapult');
        assert.equal(u.opponentDeck, 'Crustle');
        assert.equal(u.result, 'loss');
        assert.equal(u.games.length, 3, 'BO3 hat im Formular immer drei Zeilen');
    });
    it('kaputt, zu alt oder fremd: nichts', () => {
        for (const d of ['{', 'null', '[]', gut({ v: 2 }), gut({ ts: 'x' }), gut({ bestOf: 'bo5' }), gut({ result: 'noshow' }), gut({ games: [] }), gut({ games: 'x' })]) {
            assert.equal(pruefe(QUELLE, d), null, JSON.stringify(d));
        }
        assert.equal(pruefe(QUELLE, gut(), 1000 + 600001), null);
        assert.ok(pruefe(QUELLE, gut(), 1000 + 600000));
    });
    it('unbekannte Werte in Games werden leer, Decknamen begrenzt', () => {
        const u = pruefe(QUELLE, gut({ ownDeck: 'x'.repeat(500), opponentDeck: { a: 1 }, games: [{ turnOrder: 'x', result: 'win' }, null, { result: 'noshow' }, { result: 'win' }] }));
        assert.equal(u.ownDeck.length, 60);
        assert.equal(u.opponentDeck, '');
        assert.deepEqual(JSON.parse(JSON.stringify(u.games)), [{ turnOrder: '', result: 'win' }, { turnOrder: '', result: '' }, { turnOrder: '', result: '' }]);
    });
});

describe('TS-10: Match-Ergebnis', () => {
    const probe = (src) => {
        const { ctx } = lade(src);
        const g = ctx.showdownUebergabePruefen(JSON.stringify(gut()), 1000).games;
        ctx.setzeWertung({ kennung: ctx.spieleKennung(g), result: 'loss' });
        // Zuletzt: auf BO1 umgestellt, nur Game 1 bleibt -> das Journal rechnet selbst.
        const formular = g;
        const geaendert = [g[0], g[1], { turnOrder: 'first', result: 'win' }];
        // Nur die Reihenfolge korrigiert: das Ergebnis bleibt.
        const gedreht = [{ turnOrder: 'second', result: g[0].result }, g[1], g[2]];
        return [ctx.matchErgebnis(formular).result, ctx.matchErgebnis(geaendert).result, ctx.matchErgebnis(gedreht).result, ctx.matchErgebnis([g[0]]).result];
    };
    it('aufgegeben bei 1:0: Loss, obwohl die Games 1:1 stehen; nach einer Aenderung rechnet das Journal selbst', () => {
        assert.deepEqual(probe(QUELLE), ['loss', 'win', 'loss', 'win']);
    });
    it('ohne Uebergabe rechnet das Journal wie bisher', () => {
        const { ctx } = lade(QUELLE);
        assert.equal(ctx.matchErgebnis(gut().games).result, 'tie');
    });
    it('VERFAELSCHUNG: ohne den Vergleich der Games faellt es auf', () => {
        const kaputt = QUELLE.replace('showdownWertung.kennung === spieleKennung(games)', 'true');
        assert.notEqual(kaputt, QUELLE);
        assert.notDeepEqual(probe(kaputt), ['loss', 'win', 'loss', 'win']);
    });
});

describe('TS-10: Einlesen', () => {
    it('oeffnet das Formular vorausgefuellt, liest einmal, speichert nie von selbst', () => {
        const { ctx, speicher, rufe, els } = lade(QUELLE);
        speicher.k = JSON.stringify(gut({ ts: Date.now() }));
        assert.equal(ctx.showdownUebergabeEinlesen(), true);
        assert.deepEqual([els.ownDeckValue.value, els.opponentValue.value], ['Dragapult', 'Crustle']);
        assert.deepEqual(rufe.slice(0, 4), ['auf', 'typ:Testing', 'bestOf:bo3', 'games:3']);
        assert.match(rufe[4], /Loss/);
        assert.ok(!rufe.includes('GESPEICHERT'));
        speicher.formular = JSON.stringify([{ result: 'win' }, { result: 'win' }, { result: '' }]);
        ctx.showdownHinweisSetzen();
        assert.equal(rufe.at(-1), 'hinweis:', 'weicht das Formular ab, behauptet der Hinweis nichts mehr');
        assert.equal('k' in speicher, false);
        assert.equal(ctx.showdownUebergabeEinlesen(), false, 'beim zweiten Mal ist nichts mehr da');
    });
    it('ohne #journal bleibt die Uebergabe liegen und nichts geht auf', () => {
        const { ctx, speicher, rufe } = lade(QUELLE, false);
        speicher.k = JSON.stringify(gut({ ts: Date.now() }));
        assert.equal(ctx.showdownUebergabeEinlesen(), false);
        assert.deepEqual(rufe, []);
        assert.ok('k' in speicher);
    });
});
