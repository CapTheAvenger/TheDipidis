'use strict';
/* Vollpruefung Runde 2, S1-Punkte (22.12.2026) — die echten Funktionen
   ausgefuehrt: VP-33 (BO3 verliert Eingaben), VP-34 (Binder schreibt
   Familienschluessel), VP-38 (Set-Kuerzel mit Ziffer). VP-39 steht in
   test-deckbau-leeren.js. */
const { describe, it } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const lies = (n) => fs.readFileSync(path.join(__dirname, '..', '..', 'js', n), 'utf8');
/** Schneidet eine Funktion ueber die Klammertiefe aus (Zeichenketten ohne Klammern). */
function schneide(quelle, name) {
    const i = quelle.indexOf(`function ${name}(`);
    assert.ok(i >= 0, `${name} nicht gefunden`);
    let k = quelle.indexOf(') {', i) + 2;
    let tiefe = 0;
    for (let p = k; p < quelle.length; p++) {
        if (quelle[p] === '{') tiefe++;
        else if (quelle[p] === '}' && --tiefe === 0) return quelle.slice(i, p + 1);
    }
    throw new Error(`${name} nicht geschlossen`);
}

describe('VP-33: BO3 verliert keine Eingabe', () => {
    const BJ = lies('battle-journal.js');
    function eintrag(werte) {
        const ctx = { NO_SHOW: 'noshow', activeTab: 'x', sourceArchetype: '', Date, Math,
            getBattleJournalActiveTab: () => 'x', getBattleJournalCurrentOwnDeck: () => '', deriveOverallResult: () => ({ turnOrder: 'first', result: 'win' }), window: {} };
        vm.createContext(ctx);
        // Der Block am Ende haengt an gespeicherten Decks; hier zaehlen nur die Felder.
        const q = schneide(BJ, 'buildBattleJournalEntry').replace(/\.\.\.\(function \(\) \{[\s\S]*?\}\)\(\)/g, '...{}');
        vm.runInContext(q + '\nthis.f = buildBattleJournalEntry;', ctx);
        return ctx.f(werte);
    }
    const games = [{ result: 'win', notes: 'gut' }, { result: 'loss', brick: true }, { result: 'win' }];
    it('Angaben je Game rollen zusammen', () => {
        const e = eintrag({ bestOf: 'bo3', games });
        assert.equal(e.brick, true);
        assert.equal(e.mulligan, false);
        assert.equal(e.notes, 'G1: gut');
    });
    it('was schon im Match-Feld stand, geht mit', () => {
        const e = eintrag({ bestOf: 'bo3', games, mulligan: true, notes: 'vorher getippt' });
        assert.equal(e.mulligan, true);
        assert.equal(e.notes, 'G1: gut | vorher getippt');
    });
    it('BO1 bleibt, wie es war', () => {
        const e = eintrag({ bestOf: 'bo1', games: [{ result: 'win' }], brick: true, notes: 'n' });
        assert.equal(e.brick, true);
        assert.equal(e.notes, 'n');
    });
    it('die Match-Felder verschwinden nur bei BO3 ohne No-Show', () => {
        const felder = { hidden: null };
        const ctx = { document: { querySelector: (s) => (s === '.bj-extra-fields' ? felder : null) }, anzahl: 3, nichtDa: false };
        ctx.getGameCount = () => ctx.anzahl;
        ctx.noShowAn = () => ctx.nichtDa;
        vm.createContext(ctx);
        vm.runInContext(schneide(BJ, 'matchFelderSetzen') + '\nthis.f = matchFelderSetzen;', ctx);
        ctx.f(); assert.equal(felder.hidden, true);
        ctx.nichtDa = true; ctx.f(); assert.equal(felder.hidden, false);
        ctx.nichtDa = false; ctx.anzahl = 1; ctx.f(); assert.equal(felder.hidden, false);
        const css = fs.readFileSync(path.join(__dirname, '..', '..', 'css', 'styles.css'), 'utf8');
        assert.match(css, /\.bj-extra-fields\[hidden\]\s*\{\s*display:\s*none/, 'display:flex schlaegt sonst das hidden-Attribut');
    });
});

describe('VP-34: der eigene Binder schreibt dieselbe Kennung wie die Kartendatenbank', () => {
    const ohneKommentare = (t) => t.replace(/\/\*[\s\S]*?\*\//g, '').replace(/(^|[^:])\/\/[^\n]*/g, '$1');
    for (const datei of ['custom-binder.js', 'meta-binder.js']) {
        it(`${datei}: keine Schreibstelle nimmt card.cardId`, () => {
            const roh = lies(datei);
            const q = ohneKommentare(roh);
            assert.ok(q.length > roh.length * 0.3, 'das Ausschneiden hat zu viel entfernt');
            assert.match(q, /buildCardId\(card\.name, card\.set, card\.number\)/);
            assert.doesNotMatch(q, /(userWishlist\.has|userCollection\.has|addToWishlist\w*|addToCollection)\(card\.cardId/);
            assert.doesNotMatch(q, /safeCardId = escapeHtml\(card\.cardId\)/);
        });
    }
});

describe('VP-38: Listen mit Set-Kuerzeln, die mit einer Ziffer beginnen', () => {
    const TEXT = 'Pokémon: 2\n4 Dreepy TWM 128\n1 Meowth ex M2a 61\n1 Pikachu PRE 146a\nTrainer: 2\n4 Poké Pad 30C 126\n4 Ultra Ball 30C 128\n';
    it('Deck-Vergleich', () => {
        const q = lies('app-features.js');
        const ctx = { normalizeDeckCardName: (n) => n, console };
        vm.createContext(ctx);
        vm.runInContext(schneide(q, 'parseDeckList') + '\nthis.f = parseDeckList;', ctx);
        const roh = ctx.f(TEXT);
        const deck = Array.isArray(roh) ? roh : roh.deck || roh.cards || roh.entries;
        assert.deepEqual([...deck].map((k) => k.key), ['TWM-128', 'M2a-61', 'PRE-146', '30C-126', '30C-128']);
    });
    it('Profil-Deck-Builder', () => {
        const ctx = {};
        vm.createContext(ctx);
        vm.runInContext(schneide(lies('app-profile-deck-builder.js'), 'parseDeckList') + '\nthis.f = parseDeckList;', ctx);
        const r = ctx.f('4 Poké Pad 30C 126\n4 Dreepy TWM 128\n2 Pikachu 25\n1 N');
        assert.deepEqual([...r.entries].map((e) => [e.name, e.set, e.number]), [
            ['Poké Pad', '30C', '126'], ['Dreepy', 'TWM', '128'], ['Pikachu 25', '', ''], ['N', '', '']]);
    });
});

describe('VP-34: „Gedruckt" laesst sich bei Bestandskarten abwaehlen', () => {
    const q = lies('custom-binder.js');
    function baue(attr, bestand) {
        const set = new Set(bestand);
        const ctx = {
            _cbPrintedSet: set, String, mb: () => ({ buildCardId: (n, s, nr) => `${n}|${s}|${nr}` }),
            cbPersistPrintedSet() {}, cbApplyFilter() {}, cbRenderPrintStats() {}, cbUpdatePrintChipCounts() {},
        };
        vm.createContext(ctx);
        vm.runInContext(['cbPrintedIdsForCard', 'cbIsPrinted', 'cbTogglePrintedBtn'].map((n) => schneide(q, n)).join('\n')
            + '\nthis.f = cbTogglePrintedBtn;', ctx);
        const kachel = { getAttribute: (a) => (a in attr ? attr[a] : null) };
        return { set, klick: () => ctx.f({ closest: () => kachel }) };
    }
    // Die Attribute kommen aus der Vorlage der Kachel, nicht aus diesem Test.
    const vorlage = q.match(/<div class="meta-binder-card \$\{statusClass\}"[^\n]*/)[0];
    it('die Kachel traegt den Binder-Schluessel neben der Kartenkennung', () => {
        assert.match(vorlage, /data-druck-id="\$\{escapeHtml\(card\.cardId/);
    });
    it('zweimal klicken fuehrt zum Ausgangsstand zurueck', () => {
        const druckId = 'intl:ASC-247|ASC-158|TWM-128';
        const b = baue({ 'data-card-id': 'Dreepy|ASC|158', 'data-druck-id': druckId, 'data-name': 'Dreepy',
            'data-family-refs': 'ASC-247,ASC-158,TWM-128' }, [druckId]);
        b.klick(); assert.deepEqual([...b.set], []);
        b.klick(); assert.deepEqual([...b.set], [druckId]);
    });
});
