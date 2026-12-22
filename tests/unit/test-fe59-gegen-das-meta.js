/**
 * FE-59 (N3-03, UI/UX-Ueberpruefung v2, 05.10.2026)
 *
 * BEFUND: „Gegen das Meta →“ an jeder Tier-Karte setzte still und dauerhaft
 * „Mein Deck“ im Meta Call (oeffneMitDeck -> _wunschEinloesen -> _onMyDeck
 * -> _meinDeckMerken). Wer nur schauen wollte, verlor sein gemerktes Deck.
 *
 * ZUSICHERUNG: _onMyDeck wird AUSGEFUEHRT — mit {vorschau:true} wird nichts
 * gemerkt, ohne wird gemerkt; _wunschEinloesen ruft mit {vorschau:true}.
 */
const { describe, it } = require('node:test');
const assert = require('node:assert/strict');
const L = require('./lib-dom-sandkasten.js');

const ohne = (q) => q.replace(/\/\*[\s\S]*?\*\//g, ' ').split('\n').map(z => z.replace(/(^|[^:'"])\/\/.*$/, '$1')).join('\n');

function umgebung() {
    const gemerkt = [];
    const ctx = L.baue('js/app-meta-call.js', ['function _onMyDeck(val, opts)'], {
        _settings: {}, _meinDeckMerken: (v) => gemerkt.push(v), _winRateOverrides: {},
        _ladeJournal() {}, renderAll() {}, requestAnimationFrame: (f) => f(), window: { scrollY: 0, scrollTo() {} },
    });
    return { ctx, gemerkt };
}

describe('FE-59: „Gegen das Meta“ ueberschreibt Mein Deck nicht', () => {
    it('Vorschau merkt nichts', () => {
        const u = umgebung();
        u.ctx._onMyDeck('Dragapult', { vorschau: true });
        assert.deepEqual(u.gemerkt, []);
        assert.equal(u.ctx._settings.myDeck, 'Dragapult');
    });
    it('echte Wahl merkt', () => {
        const u = umgebung();
        u.ctx._onMyDeck('Mega Excadrill');
        assert.deepEqual(u.gemerkt, ['Mega Excadrill']);
    });
    it('_wunschEinloesen waehlt als Vorschau', () => {
        const rumpf = ohne(L.ausschnitt(L.lies('js', 'app-meta-call.js'), 'function _wunschEinloesen(versuch)'));
        assert.match(rumpf, /_onMyDeck\(treffer\.name,\s*\{\s*vorschau:\s*true\s*\}\)/);
    });
});

/* VP-47 (Hausi 22.12.2026): solange nur ein fremdes Deck angesehen wird, steht das
   unter dem Feld — und nichts, was die Ansicht neu zeichnet, merkt es heimlich. */
describe('VP-47: der Blick auf ein fremdes Deck ist kenntlich', () => {
    function mit(gemerktesDeck) {
        let speicher = gemerktesDeck;
        const ctx = L.baue('js/app-meta-call.js', ['function _onMyDeck(val, opts)', 'function _deckVorschauHtml()', 'function _zurueckZuMeinDeck()',
            'function _onBrickFilter(val)', 'function _onJournalAn(an)', 'function _onJournalZuordnen(name, ziel)'], {
            _settings: { myDeck: gemerktesDeck }, _deckVorschau: false, _meinDeckMerken: (v) => { speicher = v; }, _gemerktesDeck: () => speicher,
            _winRateOverrides: {}, _ladeJournal() {}, renderAll() {}, requestAnimationFrame: (f) => f(), _journalSpeichern() {}, _journalAn: true, _journalManuell: {},
            normalize: (x) => String(x).toLowerCase(), esc: (x) => String(x).replace(/</g, '&lt;'),
            t: (k, v) => k + (v ? ':' + v.deck : ''), window: { scrollY: 0, scrollTo() {}, JournalZuordnung: { norm: (x) => x } },
        });
        return { ctx, gemerkt: () => speicher };
    }
    it('Zeile nur in der Vorschau eines anderen Decks', () => {
        const u = mit('Dhelmise');
        assert.equal(u.ctx._deckVorschauHtml(), '');
        u.ctx._onMyDeck('Crustle', { vorschau: true });
        assert.match(u.ctx._deckVorschauHtml(), /mc\.gemerktBleibt:Dhelmise/);
        u.ctx._onMyDeck('Dhelmise', { vorschau: true });
        assert.equal(u.ctx._deckVorschauHtml(), '', 'das eigene Deck ist keine Vorschau');
        u.ctx._onMyDeck('Crustle');
        assert.equal(u.ctx._deckVorschauHtml(), '', 'selbst gewaehlt heisst gemerkt');
    });
    it('ohne gemerktes Deck steht dort nichts', () => {
        const u = mit('');
        u.ctx._onMyDeck('Crustle', { vorschau: true });
        assert.equal(u.ctx._deckVorschauHtml(), '');
    });
    it('Zurueck waehlt das gemerkte Deck', () => {
        const u = mit('Dhelmise');
        u.ctx._onMyDeck('Crustle', { vorschau: true });
        u.ctx._zurueckZuMeinDeck();
        assert.equal(u.ctx._settings.myDeck, 'Dhelmise');
        assert.equal(u.ctx._deckVorschauHtml(), '');
    });
    it('Journal-Schalter und Brick-Filter merken das angesehene Deck nicht', () => {
        for (const f of [(c) => c._onBrickFilter('exclude'), (c) => c._onJournalAn(false), (c) => c._onJournalZuordnen('x', 'y')]) {
            const u = mit('Dhelmise');
            u.ctx._onMyDeck('Crustle', { vorschau: true });
            f(u.ctx);
            assert.equal(u.gemerkt(), 'Dhelmise');
            assert.notEqual(u.ctx._deckVorschauHtml(), '');
        }
    });
    it('das angesehene Deck laesst sich ueber das Feld als Mein Deck uebernehmen', () => {
        const q = ohne(L.lies('js', 'app-meta-call.js'));
        assert.match(q, /name !== _settings\.myDeck \|\| _deckVorschau\) _onMyDeck\(name\)/);
        assert.match(q, /match\.name !== _settings\.myDeck \|\| _deckVorschau\)\) \{\s*_onMyDeck\(match\.name\)/);
    });
});
