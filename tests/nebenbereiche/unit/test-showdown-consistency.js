/**
 * TS-45 (Hausi, 29.12.2026): Consistency-Decks fuer TCG Showdown (data/showdown_consistency.json).
 * Gebaut mit dem Generator der Seite; hier wird gehalten, dass nur fertige Decks mit Druckangabe hineinkommen.
 */
const { describe, it } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const ROOT = path.join(__dirname, '..', '..', '..');
const { auswahlLesen, istArchetyp, kartenLesen, mangel } = require('../../../scripts/showdown_consistency.js');

describe('Consistency-Decks: Lesen und Pruefen', () => {
    it('Auswahltexte beider Metas', () => {
        assert.deepEqual(auswahlLesen('Basic Box (195 Decks) · Mega Kangaskhan Ogerpon'), { name: 'Basic Box', listen: 195 });
        assert.deepEqual(auswahlLesen('Absol Audino (1 deck)'), { name: 'Absol Audino', listen: 1 });
        assert.deepEqual(auswahlLesen('Dragapult'), { name: 'Dragapult', listen: null });
    });
    it('Sammelgruppen sind kein Deck', () => {
        assert.deepEqual(['', 'GROUP:a|b', 'Other', 'Dragapult'].map(istArchetyp), [false, false, false, true]);
    });
    it('nur 60 Karten mit Set und Nummer', () => {
        const deck = { 'Iron Leaves ex (TEF 25)': 1, 'Grass Energy (SVE 17)': 51 };
        for (let i = 1; i <= 8; i++) deck[`Karte ${i} (TEF ${100 + i})`] = 1;
        const k = kartenLesen(deck);
        assert.deepEqual(k[0], { anzahl: 1, name: 'Iron Leaves ex', set: 'TEF', nummer: '25' });
        assert.equal(mangel(k), null);
        assert.equal(mangel(k.slice(1)), '59 statt 60 Karten');
        assert.equal(mangel(kartenLesen({ "Hero's Cape (TEF 152)": 1, 'Fire Energy (SVE 18)': 59 })), 'nur 2 verschiedene Karten');
        assert.equal(kartenLesen({ 'Ohne Druck': 60 }), null);
        assert.equal(mangel(null), 'Karte ohne Druckangabe');
    });
});

describe('data/showdown_consistency.json', () => {
    const d = JSON.parse(fs.readFileSync(path.join(ROOT, 'data', 'showdown_consistency.json'), 'utf8'));
    for (const meta of ['aktuell', 'japan']) {
        it(`${meta}: jedes Deck hat 60 Karten, einen Namen und genug Listen; kein Archetyp doppelt`, () => {
            assert.ok(d[meta].length >= 5);
            for (const x of d[meta]) {
                assert.equal(mangel(x.karten), null, x.archetyp);
                assert.ok(x.name && x.listen >= d._meta.mindest_listen, x.archetyp);
                for (const k of x.karten) assert.ok(k.set && k.nummer && k.anzahl > 0, `${x.archetyp}: ${k.name}`);
            }
            assert.equal(new Set(d[meta].map((x) => x.archetyp)).size, d[meta].length);
        });
    }
    it('der Wochenlauf erzeugt sie neu, vor dem Tor', () => {
        const y = fs.readFileSync(path.join(ROOT, '.github', 'workflows', 'weekly-full-update.yml'), 'utf8').replace(/^\s*#.*$/gm, '');
        const i = y.indexOf('node scripts/showdown_consistency.js');
        assert.ok(i > 0 && i < y.indexOf('- name: Zusicherungen gegen die frischen Daten'));
    });
});
