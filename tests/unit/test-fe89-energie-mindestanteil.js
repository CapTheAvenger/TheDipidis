/**
 * FE-89 (15.12.2026, Hausi): Das Energie-Budget des Consistency-Generators
 * nimmt nur Energien, die in mindestens ENERGY_MIN_SHARE_PERCENT der Listen
 * stehen. Vorher kam eine Energie aus wenigen Listen mit ihrer vollen
 * „Anzahl wenn gespielt“ ins Deck: Japan, Metagross Mega Lucario-Z,
 * 113 Listen — Psycho-Energie in 5 Listen (4,4 %, Durchschnitt 4,6) → 5 Stück.
 *
 * Die Funktion wird aus js/app-deck-builder.js geschnitten und AUSGEFUEHRT.
 */
const { describe, it } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const vm = require('vm');

const QUELLE = fs.readFileSync(path.join(__dirname, '..', '..', 'js', 'app-deck-builder.js'), 'utf8');

function schneide(name) {
    const start = QUELLE.indexOf('function ' + name + '(');
    assert.ok(start > 0, name + ' nicht gefunden');
    let tiefe = 0, i = QUELLE.indexOf('{', start);
    for (; i < QUELLE.length; i++) {
        if (QUELLE[i] === '{') tiefe++;
        else if (QUELLE[i] === '}' && --tiefe === 0) break;
    }
    return QUELLE.slice(start, i + 1);
}
function konstante(name) {
    const m = QUELLE.match(new RegExp('const ' + name + ' = ([0-9.]+);'));
    assert.ok(m, name + ' nicht gefunden');
    return m[0];
}

function budget() {
    const code = ['ENERGY_CORRIDOR_MIN', 'ENERGY_CORRIDOR_MAX', 'ENERGY_DATA_FLOOR', 'ENERGY_MIN_SHARE_PERCENT']
        .map(konstante).join('\n') + '\n' + schneide('_allocateEnergyBudget') + '\nthis.f = _allocateEnergyBudget;';
    const ctx = {};
    vm.runInNewContext(code, ctx);
    return ctx.f;
}

// Echte Werte, data/city_league_analysis.csv, 15.12.2026 (W48+W49, 113 Listen).
const KARTEN = [
    { card_name: 'Metal Energy', sharePercent: 100, avg: 14.55, presence: 113 },
    { card_name: 'Psychic Energy', sharePercent: 4.4, avg: 4.6, presence: 5 },
    { card_name: 'Magnetic Metal Energy', sharePercent: 4.4, avg: 1.0, presence: 5 },
];
const lauf = (karten) => {
    const f = budget();
    const avgs = new Map(karten.map(k => [k.card_name.toLowerCase(), { avg: k.avg, presence: k.presence }]));
    const deck = karten.map(k => ({ card_name: k.card_name, sharePercent: k.sharePercent, consistencyScore: k.sharePercent }));
    const r = f(deck, avgs, () => true, { useCorridor: false });
    return Object.fromEntries((r ? r.placements : []).filter(p => p.count > 0).map(p => [p.card.card_name, p.count]));
};

describe('FE-89: Energie-Budget mit Mindestanteil', () => {
    it('Metagross Mega Lucario-Z: nur Metall, keine Psycho-Energie', () => {
        assert.deepEqual(lauf(KARTEN), { 'Metal Energy': 15 });
    });

    it('eine Energie ab der Grenze bleibt drin', () => {
        const k = KARTEN.map(x => x.card_name === 'Psychic Energy' ? Object.assign({}, x, { sharePercent: 15 }) : x);
        assert.equal(lauf(k)['Psychic Energy'], 5);
    });

    it('ohne Anteilsangabe bleibt das alte Verhalten', () => {
        const k = KARTEN.map(x => Object.assign({}, x, { sharePercent: undefined }));
        assert.equal(lauf(k)['Psychic Energy'], 5);
    });

    it('die Grenze steht bei 15 %', () => {
        assert.match(konstante('ENERGY_MIN_SHARE_PERCENT'), /= 15;$/);
    });
});
