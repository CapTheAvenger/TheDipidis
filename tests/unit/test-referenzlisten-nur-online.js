/* Hausi 06.12.2026, 18:17 („Was hier los?“): in der Deck-Analyse blieben
 * „Aktuelles Major“ und „Aktuelles Online“ bei „Lade Referenz-Listen…“
 * stehen — für jedes Deck ohne Major-Liste (gemessen live an Ogerpon
 * Meganium Hydrapple). Ursache: findBestMajorList liefert dann
 * {nurOnline: true}; der Zweig „Liste zeichnen“ nahm das als Liste,
 * las undefined.cards und warf — mitten im Zeichnen, also für BEIDE Kacheln.
 *
 * renderCurrentMetaQuickRef wird in einem vm-Kontext AUSGEFÜHRT, die beiden
 * Quellen werden über _currentMetaQuickRefInternals._quellen ersetzt.
 */
const fs = require('fs');
const path = require('path');
const vm = require('vm');
const assert = require('assert');

const ROOT = path.join(__dirname, '..', '..');
let ok = 0;
function pruefe(name, fn) { return Promise.resolve(fn()).then(() => { ok++; console.log('  ✓ ' + name); }); }

function kontext() {
    const els = {};
    const el = (id) => (els[id] = els[id] || { id, innerHTML: '', classList: { add() {}, remove() {} } });
    const g = {
        console: { log() {}, warn() {}, error() {} },
        document: { getElementById: el, addEventListener() {}, querySelectorAll: () => [], querySelector: () => null },
        addEventListener() {},
        t: (k) => ({ 'cm.quickRefLoading': 'Lade Referenz-Listen…', 'cm.quickRefLoadError': 'Referenzdaten konnten nicht geladen werden.' }[k] || ''),
        getLang: () => 'de',
        zahlKomma: (x) => String(x).replace('.', ','),
        setTimeout, clearTimeout, Promise,
    };
    g.window = g; g.globalThis = g;
    vm.createContext(g);
    vm.runInContext(fs.readFileSync(path.join(ROOT, 'js', 'current-meta-quickref.js'), 'utf8'), g,
        { filename: 'current-meta-quickref.js' });
    return { g, els, I: g._currentMetaQuickRefInternals };
}

const ONLINE = {
    isReal: true, tournament_id: 'x', tournament_name: 'LastPrize Series S4 #10', tournament_date: '2026-12-02',
    place: '1st of 147', player: 'Test', wins: 7, losses: 0, ties: 0, total_players: 147,
    cards: [{ name: 'Teal Mask Ogerpon ex', set_code: 'TWM', set_number: '25', count: 4, type: '' }],
};

(async () => {
    await pruefe('_majorArt: {nurOnline} ist keine Liste', () => {
        const { I } = kontext();
        assert.strictEqual(I._majorArt({ status: 'fulfilled', value: { nurOnline: true } }), 'nurOnline');
        assert.strictEqual(I._majorArt({ status: 'fulfilled', value: { cards: [] } }), 'liste');
        assert.strictEqual(I._majorArt({ status: 'fulfilled', value: { previousFormat: true } }), 'vorformat');
        assert.strictEqual(I._majorArt({ status: 'fulfilled', value: {} }), 'leer');
        assert.strictEqual(I._majorArt({ status: 'rejected' }), 'fehler');
    });

    await pruefe('nur Online-Listen: Major sagt es, Online zeigt die Liste, nichts bleibt auf „Lade…“', async () => {
        const { g, els, I } = kontext();
        I._quellen.major = () => Promise.resolve({ nurOnline: true });
        I._quellen.online = () => Promise.resolve(ONLINE);
        await g.renderCurrentMetaQuickRef('Ogerpon Meganium Hydrapple');
        const major = els.currentMetaQuickRefMajorBody.innerHTML;
        const online = els.currentMetaQuickRefOnlineBody.innerHTML;
        assert.ok(!/Lade Referenz/.test(major) && !/Lade Referenz/.test(online), 'eine Kachel hängt');
        assert.ok(/keine Liste von einem Major/.test(major), major);
        assert.ok(/LastPrize Series S4 #10/.test(online), online.slice(0, 200));
    });

    await pruefe('eine kaputte Kachel reißt die andere nicht mit', async () => {
        const { g, els, I } = kontext();
        // eine Liste mit einer leeren Karte wirft beim Zeichnen
        I._quellen.major = () => Promise.resolve({ cards: [null] });
        I._quellen.online = () => Promise.resolve(ONLINE);
        await g.renderCurrentMetaQuickRef('Testdeck');
        assert.ok(!/Lade Referenz/.test(els.currentMetaQuickRefMajorBody.innerHTML), 'Major hängt');
        assert.ok(/LastPrize Series S4 #10/.test(els.currentMetaQuickRefOnlineBody.innerHTML), 'Online fehlt');
    });

    await pruefe('Liste kopieren: Basis-Energie ohne Kartenart steht unter Energy (Hausi 08.12.2026)', () => {
        const { g, I } = kontext();
        // getCardTypeCategory wie in der App: 'Basic Energy' -> 'Basic Energy'
        g.getCardTypeCategory = (t) => ({ 'Pokemon': 'Pokemon', 'Basic Energy': 'Basic Energy', 'Item': 'Item' }[t] || 'Pokemon');
        const text = I._refAlsPtcgl([
            { name: 'Teal Mask Ogerpon ex', set_code: 'TWM', set_number: '25', count: 4, type: 'Pokemon' },
            { name: 'Ultra Ball', set_code: 'MEG', set_number: '131', count: 4, type: 'Item' },
            { name: 'Grass Energy', set_code: 'MEE', set_number: '9', count: 7, type: '' },
        ]);
        assert.ok(/Pokémon: 4\n/.test(text), text);
        assert.ok(/Energy: 7\n7 Grass Energy SVE 17/.test(text), text);  /* FE-81: Basis-Energie immer SVE 17–24 */
        assert.ok(/Total Cards: 15/.test(text), text);
    });

    console.log(`test-referenzlisten-nur-online: ${ok} Zusicherungen grün`);
})().catch((e) => { console.error(e); process.exit(1); });
