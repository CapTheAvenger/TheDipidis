'use strict';
/* VP-36: von Hand gewaehlte Drucke (★) ueberleben Generieren, „+" und Leeren. */
const { describe, it } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const lies = (n) => fs.readFileSync(path.join(__dirname, '..', '..', 'js', n), 'utf8');
function schneide(q, name) {
    const i = q.indexOf(`function ${name}(`);
    assert.ok(i >= 0, name);
    let t = 0;
    for (let p = q.indexOf(') {', i) + 2; p < q.length; p++) {
        if (q[p] === '{') t++; else if (q[p] === '}' && --t === 0) return q.slice(i, p + 1);
    }
    throw new Error(name);
}
function welt(prefs) {
    const ctx = { rarityPreferences: prefs, saveRarityPreferences() {}, _deckLeerenBasisname: (k) => k.replace(/ \(.*/, ''),
        window: { cityLeagueDeck: {}, currentMetaDeck: {}, pastMetaDeck: {} } };
    vm.createContext(ctx);
    const kern = lies('app-core.js');
    vm.runInContext(['setRarityPreference', 'merkeDruckAutomatisch', 'getRarityPreference'].map((n) => schneide(kern, n)).join('\n')
        + '\n' + schneide(lies('app-deck-builder.js'), '_deckLeerenSeltenheitAufraeumen')
        + '\nthis.merke = merkeDruckAutomatisch; this.leeren = _deckLeerenSeltenheitAufraeumen;', ctx);
    return ctx;
}
const STERN = { mode: 'specific', set: 'PRE', number: '116', vonHand: true };

describe('VP-36: Druckvorlieben', () => {
    it('Hinzufuegen ueberschreibt nur automatisch gemerkte Drucke', () => {
        const w = welt({ Iono: { ...STERN }, Nest: { mode: 'specific', set: 'A', number: '1' } });
        w.merke('Iono', 'PAL', '185');
        w.merke('Nest', 'SVI', '181');
        w.merke('Neu', 'DLR', '1');
        assert.deepEqual({ ...w.rarityPreferences.Iono }, STERN);
        assert.equal(w.rarityPreferences.Nest.set, 'SVI');
        assert.equal(w.rarityPreferences.Neu.set, 'DLR');
    });
    it('Leeren nimmt nur automatisch gemerkte Drucke mit', () => {
        const w = welt({ Iono: { ...STERN }, Nest: { mode: 'specific', set: 'A', number: '1' } });
        assert.deepEqual([...w.leeren('currentMeta', { 'Iono (PRE 116)': 4, 'Nest (A 1)': 4 })], ['Nest']);
        assert.ok(w.rarityPreferences.Iono);
    });
    it('der Rarity Switcher merkt jede Wahl als „von Hand"', () => {
        const q = lies('app-cards-db.js');
        const alle = q.match(/setRarityPreference\(\w[^)]*\)/g) || [];
        assert.ok(alle.length >= 3);
        for (const a of alle) assert.match(a, /vonHand: true/, a);
    });
});

describe('VP-37: „Teilen" legt je Deck hoechstens ein oeffentliches Dokument an', () => {
    it('zweimal dasselbe Deck: ein Schreibzugriff, derselbe Link; geaendertes Deck: neuer Link', async () => {
        const q = lies('app-features.js');
        const geschrieben = []; const links = []; const toasts = [];
        const ctx = {
            URL, Map, JSON, Object, console, Math, Date,
            t: (k) => k, showDeckShareToast: (x) => toasts.push(x), showInputModal() {},
            navigator: { clipboard: { writeText: async (u) => { links.push(u); } } },
            window: { location: { href: 'https://x/' }, currentMetaDeck: { A: 4 }, currentMetaDeckOrder: ['A'], currentMetaArchetype: 'D',
                db: { collection: () => ({ doc: (id) => ({ set: async () => { geschrieben.push(id); } }) }) } },
        };
        vm.createContext(ctx);
        vm.runInContext('const geteilteDecks = new Map();\nasync ' + schneide(q, 'shareDeck') + '\n' + schneide(q, 'generateShortId')
            + '\nthis.f = shareDeck;', ctx);
        await ctx.f('currentMeta'); await ctx.f('currentMeta');
        assert.equal(geschrieben.length, 1);
        assert.equal(links[0], links[1]);
        ctx.window.currentMetaDeck = { A: 3, B: 1 };
        await ctx.f('currentMeta');
        assert.equal(geschrieben.length, 2);
        await new Promise((r) => setTimeout(r, 0));
        assert.deepEqual([...new Set(toasts)], ['deck.shareCopied']);
    });
});
