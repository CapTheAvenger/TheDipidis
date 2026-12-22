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
        vm.runInContext('const geteilteDecks = new Map();\nasync ' + schneide(q, 'shareDeck') + '\nasync ' + schneide(q, 'geteiltenLinkAnlegen') + '\n' + schneide(q, 'generateShortId')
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

describe('VP-37: wer angemeldet teilt, kann den Link wieder loeschen', () => {
    function umgebung(commitFehler) {
        const q = lies('app-features.js');
        const einzeln = []; const batch = [];
        const doc = (pfad) => ({ pfad, collection: (n) => col(pfad + '/' + n), set: async (d) => { einzeln.push([pfad, d]); } });
        const col = (pfad) => ({ doc: (id) => doc(pfad + '/' + id) });
        const ctx = { console, Map, window: { auth: { currentUser: { uid: 'U1' } },
            db: { collection: col, batch: () => { const w = []; return { set: (r, d) => w.push(['set', r.pfad, d]), delete: (r) => w.push(['delete', r.pfad]),
                commit: async () => { if (commitFehler) throw commitFehler; batch.push(...w); } }; } },
            zeigeBestaetigung: async () => ctx.ja }, ja: true, t: (k) => k, showDeckShareToast() {}, showToast() {}, geteilteLinksZeigen() {}, geteilteDecks: new Map([['x', 'abc']]) };
        vm.createContext(ctx);
        vm.runInContext('async ' + schneide(q, 'geteiltenLinkAnlegen') + '\nasync ' + schneide(q, 'geteiltenLinkLoeschen')
            + '\nthis.an = geteiltenLinkAnlegen; this.weg = geteiltenLinkLoeschen;', ctx);
        return { ctx, einzeln, batch };
    }
    const payload = { deck: { A: 60 }, order: ['A'], archetype: 'D', source: 'currentMeta', timestamp: 5 };
    it('Link, Besitzer und eigene Liste entstehen in einem Batch; das oeffentliche Dokument nennt kein Konto', async () => {
        const u = umgebung();
        await u.ctx.an('abc', payload, 60);
        assert.deepEqual(u.batch.map((w) => w[1]), ['shared_decks/abc', 'shared_decks/abc/besitz/konto', 'users/U1/geteilteDecks/abc']);
        assert.ok(!JSON.stringify(u.batch[0][2]).includes('U1'), 'Konto-Kennung im oeffentlichen Dokument');
        assert.equal(u.einzeln.length, 0);
    });
    it('lehnen alte Regeln den Batch ab, wird geteilt wie bisher; ein anderer Fehler geht weiter', async () => {
        const u = umgebung(Object.assign(new Error('nein'), { code: 'permission-denied' }));
        await u.ctx.an('abc', payload, 60);
        assert.deepEqual(u.einzeln.map((w) => w[0]), ['shared_decks/abc']);
        const v = umgebung(Object.assign(new Error('weg'), { code: 'unavailable' }));
        await assert.rejects(v.ctx.an('abc', payload, 60));
        assert.equal(v.einzeln.length, 0);
    });
    it('Loeschen fragt erst und nimmt Link und Eintrag zusammen weg', async () => {
        const u = umgebung();
        u.ctx.ja = false; await u.ctx.weg('abc');
        assert.equal(u.batch.length, 0);
        u.ctx.ja = true; await u.ctx.weg('abc');
        assert.deepEqual(u.batch, [['delete', 'shared_decks/abc'], ['delete', 'users/U1/geteilteDecks/abc']], 'besitz/konto bleibt als Sperre stehen');
        assert.equal(u.ctx.geteilteDecks.size, 0, 'derselbe Klick auf Teilen legt danach einen neuen Link an');
    });
    it('Regel: loeschen nur mit Besitzer-Eintrag, der nie lesbar und nie nachtraeglich anlegbar ist', () => {
        const r = require('node:fs').readFileSync(require('node:path').join(__dirname, '../../firestore.rules'), 'utf8').replace(/^\s*\/\/.*$/gm, '');
        const block = r.slice(r.indexOf('match /shared_decks/'), r.indexOf('match /publicProfiles/'));
        const [aussen, innen] = block.split('match /besitz/');
        assert.match(aussen, /allow delete: if request\.auth != null\s*&& exists\([^)]*\$\(database\)[^;]*besitz\/konto\)\.data\.uid == request\.auth\.uid;/);
        assert.match(aussen, /allow update: if false;/);
        assert.match(aussen, /allow create: if shareId\.size\(\) <= 24\s*&& !exists\([^;]*besitz\/konto\)/, 'geloeschte Adressen bleiben gesperrt');
        assert.match(innen, /allow get, list, update, delete: if false;/);
        assert.match(innen, /request\.resource\.data\.uid == request\.auth\.uid/);
        assert.match(innen, /&& !exists\([^;]*shared_decks\/\$\(shareId\)\)\s*&& existsAfter\(/);
    });
});
