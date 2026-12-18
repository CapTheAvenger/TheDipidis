'use strict';
// FE-119 (Hausi 18.12.2026): „wenn verschiedene Glumanda gespielt werden, muessen auch die
// verschiedenen Glumanda im Deck auftauchen“ — die erzeugten Decks verteilen eine Namensgruppe
// nach ihrem Gewicht auf die einzelnen Karten.
const assert = require('assert');
const fs = require('fs');
const path = require('path');
const vm = require('vm');
const { describe, it } = require('node:test');
const DB = fs.readFileSync(path.join(__dirname, '../../js/app-deck-builder.js'), 'utf8');
const KO = fs.readFileSync(path.join(__dirname, '../../js/deck-builder-consistency.js'), 'utf8');
const ohneKommentare = (s) => s.replace(/\/\*[\s\S]*?\*\//g, '').replace(/(^|[^:])\/\/[^\n]*/g, '$1');

function schneide(src, name) {
    const start = src.indexOf('function ' + name + '(');
    assert.ok(start >= 0, name + ' fehlt');
    let i = src.indexOf('{', start), tiefe = 0;
    for (; i < src.length; i++) {
        if (src[i] === '{') tiefe++;
        else if (src[i] === '}' && --tiefe === 0) break;
    }
    return src.slice(start, i + 1);
}
function aufteilen() {
    const GRUPPE = { 'PAF-7': 'G1', 'MEW-4': 'G1', 'OBF-26': 'G2', 'PFL-11': 'G3', 'SVP-47': 'G4' };
    const ctx = {
        window: {}, Map,
        parseLocaleNumber: (v) => Number(String(v).replace(',', '.')) || 0,
        kartenZeilenSchluessel: (c) => 'charmander|' + (GRUPPE[c.set_code + '-' + c.set_number] || c.set_code)
    };
    vm.createContext(ctx);
    vm.runInContext(schneide(DB, 'druckeAufteilen') + '; this.f = druckeAufteilen;', ctx);
    return ctx.f;
}
const k = (set, nr, tc) => ({ card_name: 'Charmander', set_code: set, set_number: nr, total_count: tc });

describe('FE-119 druckeAufteilen', () => {
    it('Glumanda Charizard (echte Gewichte 2,43 / 0,91 / 0,22 / 0,19) → 3× PAF 7 + 1× OBF 26', () => {
        const f = aufteilen();
        const g = { card_name: 'Charmander', _drucke: [k('PAF', '7', 2.43), k('OBF', '26', 0.91), k('PFL', '11', 0.22), k('SVP', '47', 0.19)] };
        const r = f(g, 4).map((x) => x.card.set_code + ' ' + x.n).sort();
        assert.strictEqual(r.join(','), 'OBF 1,PAF 3');
    });
    it('der Rest geht an den groessten Bruchteil, nicht an den ersten Eintrag', () => {
        const f = aufteilen();
        const r = f({ _drucke: [k('PAF', '7', 0.6), k('OBF', '26', 1.4)] }, 1);
        assert.strictEqual(r.map((x) => x.card.set_code + ' ' + x.n).join(','), 'OBF 1');
    });
    it('die Summe bleibt die bestellte Anzahl', () => {
        const f = aufteilen();
        const g = { _drucke: [k('PAF', '7', 1), k('OBF', '26', 1), k('PFL', '11', 1)] };
        for (const n of [1, 2, 3, 4]) assert.strictEqual(f(g, n).reduce((a, x) => a + x.n, 0), n);
    });
    it('Nachdrucke derselben Karte zaehlen als eine; eine einzige Karte bleibt unveraendert', () => {
        const f = aufteilen();
        const g = { _drucke: [k('PAF', '7', 2), k('MEW', '4', 2)] };
        assert.strictEqual(f(g, 4).length, 1);
        assert.strictEqual(f({ card_name: 'X' }, 3)[0].n, 3);
    });
    it('Verdrahtung: alle drei Bauwege verteilen, der Konsistenz-Bau zaehlt je Druck', () => {
        const t = ohneKommentare(DB), c = ohneKommentare(KO);
        assert.ok(t.length > DB.length * 0.3 && c.length > KO.length * 0.3, 'das Ausschneiden hat zu viel entfernt');
        assert.ok(/cardsToAdd = cardsToAdd\.flatMap\(card => druckeAufteilen\(card, card\.addCount\)/.test(t), 'autoComplete verteilt nicht');
        assert.ok(/const _teile = druckeAufteilen\(card, card\.addCount\);/.test(t), 'Konsistenz-Rueckfall verteilt nicht');
        assert.ok(/druckeAufteilen\(\{ _drucke: _dr\.map/.test(t), 'Konsistenz-Bau verteilt nicht');
        assert.ok(/drucke:\s+Array\.from\(a\.drucke\.values\(\)\)/.test(c), 'der Konsistenz-Bau liefert keine Drucke');
        assert.ok((t.match(/_drucke: group/g) || []).length >= 2, 'die Namensgruppen tragen ihre Karten nicht');
    });
});
