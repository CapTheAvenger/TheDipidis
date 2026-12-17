/**
 * FE-107 (Hausi, 17.12.2026): Play!-Stempel heissen „Play! Pokémon Stempel“
 * (nie „Stempel Player Rewards“), jede Fassung bleibt sichtbar, die
 * Prize-Pack-Serie steht dabei, wo wir sie kennen. Funktionen ausgefuehrt.
 */
'use strict';
const { describe, it } = require('node:test');
const assert = require('node:assert/strict');
const L = require('../../js/archetyp-box.js');

describe('FE-107: Wording der Play!-Stempel', () => {
    it('TCGdex-player-rewards-program heisst Play! Pokémon Stempel', () => {
        assert.equal(L.variantenName('holo-cosmos-stempel-player-rewards-program', true), 'Holo Cosmos · Play! Pokémon Stempel');
        assert.equal(L.variantenName('normal-stempel-player-rewards-program', true), 'Normal · Play! Pokémon Stempel');
        assert.equal(L.variantenName('stempel-play-pokemon', true), 'Play! Pokémon Stempel');
        assert.doesNotMatch(L.variantenName('holo-stempel-player-rewards-program', true), /Player Rewards/);
    });
    it('andere Stempel bleiben „Stempel X“', () => {
        assert.equal(L.variantenName('holo-stempel-gamestop', true), 'Holo · Stempel Gamestop');
    });
});

describe('FE-107: Serie und Folie aus der dritten Spalte', () => {
    const daten = [['normal', 0.06], ['reverse', 0.12],
        ['stempel-play-pokemon', 0.04, { serie: '7', folie: 'holo-cosmos' }],
        ['normal-stempel-player-rewards-program', null]];
    it('die Serien-Zeile traegt Folie und Serie, die andere Fassung bleibt', () => {
        const z = L.variantenZeilen(daten, true, null, true);
        assert.deepEqual(z.map((x) => x.name), ['Normal', 'Reverse', 'Holo Cosmos · Play! Pokémon Stempel · Serie 7', 'Normal · Play! Pokémon Stempel']);
        assert.equal(z[2].key, 'stempel-play-pokemon');
        assert.equal(z[2].preis, 0.04);
    });
    it('Serie ohne Folie', () => {
        const z = L.variantenZeilen([['normal', 0.1], ['stempel-play-pokemon', 0.2, { serie: '9' }]], true, null, true);
        assert.equal(z[z.length - 1].name, 'Play! Pokémon Stempel · Serie 9');
    });
});
