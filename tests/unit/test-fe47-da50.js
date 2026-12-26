'use strict';
/* FE-47 (Rotations-Check je Deck, Marke H rotiert im April) und DA-50 (eine
   Grenze fuer kleine Stichproben: 20 Matches) — Entscheidungen Hausi 06.10.2026. */
const { describe, it } = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const path = require('path');
const R = p => fs.readFileSync(path.join(__dirname, '..', '..', p), 'utf8');

describe('FE-47 Rotations-Check je Deck', () => {
    const src = R('js/firebase-collection.js');
    const block = src.match(/const DS_ROTIERT_MARKE = '([A-Z])';[\s\S]*?\nfunction dsRotationsZeile/);
    it('Marke H, Zaehlung ueber (Set, Nummer) — ausgefuehrt', () => {
        assert.ok(block, 'Zaehler fehlt');
        assert.strictEqual(block[1], 'H');
        const code = block[0].replace(/\nfunction dsRotationsZeile$/, '')
            + '\nreturn { dsMarkenIndexBauen, dsRotiertZaehlen, dsRotierteKarten };';
        const f = new Function(code)();
        const ix = f.dsMarkenIndexBauen({ marks: { H: { TWM: '128-130', PAL: '1' }, I: { MEG: '131' }, G: { PAL: '185' } } });
        const deck = { 'Dreepy (TWM 128)': 4, 'Drakloak (TWM 129)': 4, 'Ultra Ball (MEG 131)': 4,
                       'Iono (PAL 185)': 2, 'Dreepy': 3, 'Leer (TWM 130)': 0 };
        assert.strictEqual(f.dsRotiertZaehlen(deck, ix), 8);
        assert.strictEqual(f.dsRotiertZaehlen({ 'X (pal 001)': 2 }, ix), 0, 'Kleinschreibung im Set zaehlt nicht');
        assert.strictEqual(f.dsRotiertZaehlen({ 'X (PAL 001)': 2 }, ix), 2, 'fuehrende Nullen');
        assert.strictEqual(f.dsRotiertZaehlen(deck, null), 0);
        // DA-41: Nachdruck mit spaeterer Marke -> bleibt legal (Drucke ueber Set-Nummer)
        const drucke = (set, nr) => (set === 'TWM' && nr === '129') ? ['TWM-129', 'MEG-131'] : [set + '-' + nr];
        assert.strictEqual(f.dsRotiertZaehlen(deck, ix, drucke), 4);
        const nurAlt = (set, nr) => (set === 'TWM' && nr === '129') ? ['TWM-129', 'PAL-185'] : [];
        assert.strictEqual(f.dsRotiertZaehlen(deck, ix, nurAlt), 8, 'Nachdruck mit aelterer Marke rettet nicht');
    });
    const SRC = R('js/firebase-collection.js');
    describe('FE-140: wer geht, wenn der Namensgeber geht', () => {
        const quelle = SRC.slice(SRC.indexOf('function dsNamensgeber('), SRC.indexOf('window.', SRC.indexOf('function dsRotationsWarnung(')));
        const g = new Function('window', quelle + '\nreturn dsNamensgeber;')({});
        const pk = (...n) => n.map((x, i) => ({ name: x, anzahl: 4 - i % 3 }));
        it('die Pokémon des Namens, ueber Woerter, in Reihenfolge', () => {
            assert.deepStrictEqual(g({ archetype: 'Dragapult Dusknoir', name: 'Johnny pult' }, pk('Dusknoir', 'Dreepy', 'Dragapult ex')), ['Dragapult ex', 'Dusknoir']);
            assert.deepStrictEqual(g({ archetype: 'Custom', name: 'Mega Excadrill - Frankfurt' }, pk('Drilbur', 'Mega Excadrill ex')), ['Mega Excadrill ex']);
            assert.deepStrictEqual(g({ archetype: 'Ogerpon Meganium Hydrapple' }, pk('Meganium', 'Teal Mask Ogerpon ex', 'Hydrapple ex')), ['Teal Mask Ogerpon ex', 'Meganium', 'Hydrapple ex']);
            assert.deepStrictEqual(g({ archetype: 'Zoroark Pecharunt' }, pk("N's Zorua", 'Pecharunt ex', "N's Zoroark ex")), ["N's Zoroark ex", 'Pecharunt ex']);
            assert.deepStrictEqual(g({ archetype: 'Iron Thorns' }, pk('Iron Leaves ex', 'Iron Thorns ex')), ['Iron Thorns ex']);
        });
        it('Mega Kangaskhan ist nur Namensgeber, wenn sonst keins genannt ist; ohne Treffer wird nicht geraten', () => {
            assert.deepStrictEqual(g({ archetype: 'Mega Kangaskhan Slowking' }, pk('Mega Kangaskhan ex', 'Slowking')), ['Slowking']);
            assert.deepStrictEqual(g({ archetype: 'Mega Kangaskhan' }, pk('Mega Kangaskhan ex', 'Slowking')), ['Mega Kangaskhan ex']);
            assert.deepStrictEqual(g({ archetype: 'Basic Box', name: 'Festival Lead' }, pk('Meowth ex', 'Dipplin')), []);
        });
        const zeile = (deck, geht, bleibt) => {
            const cards = {}; let nr = 1; const raus = {};
            geht.forEach(([n, a]) => { raus['AAA ' + nr] = 1; cards[`${n} (AAA ${nr++})`] = a; });
            bleibt.forEach(([n, a]) => { cards[`${n} (BBB ${nr++})`] = a; });
            const code = SRC.slice(SRC.indexOf('const DS_ROTIERT_MARKE'), SRC.indexOf('window.', SRC.indexOf('function dsRotationsWarnung(')))
                .replace(/^function dsMarkeVon[\s\S]*?\n}\n/m, "function dsMarkeVon(i, set) { return set === 'AAA' ? 'H' : 'J'; }\n");
            return new Function('_lookupCardBySetNumber', 'escapeHtml', 'getLang', 'fetch', 'window', code + "\n_dsMarkenIndex = {}; return dsRotationsZeile;")(
                () => ({ type: 'Basic', image_url: 'b' }), (x) => String(x).replace(/</g, '&lt;'), () => 'de', () => Promise.reject(), { cardIndexBySetNumber: new Map([[1, 1]]) })(cards, { archetype: deck });
        };
        it('Zeile: Namensgeber geht = rot mit Namen; viele Karten gehen = Warnung ohne falsches „bleibt“; sonst „bleibt“', () => {
            const a = zeile('Dragapult', [['Dragapult ex', 3], ['Dreepy', 4]], [['Budew', 1]]);
            assert.ok(a.includes('Dragapult ex geht im April · 7 Karten') && a.includes('Hauptkarte fehlt'), a);
            const b = zeile('Zoroark Pecharunt', [['Pecharunt ex', 2], ['Yveltal', 1]], [["N's Zoroark ex", 4]]);
            assert.ok(b.includes("N's Zoroark ex bleibt im Format") && !b.includes('Hauptkarte fehlt'), b);
            const c = zeile('Meganium', [['Tangela', 21]], [['Meganium', 3]]);
            assert.ok(c.includes('21 Karten gehen im April') && c.includes('kaum noch spielbar') && !c.includes('bleibt im Format'), c);
        });
    });
    it('steht in der Deckzeile unter Archetyp und Kartenzahl', () => {
        const i = src.indexOf('${dsRotationsZeile(deck.cards, deck)}');
        assert.ok(i > 0);
        assert.ok(src.lastIndexOf('deck-name-col', i) > src.lastIndexOf('deck-action-buttons', i));
    });
});

describe('DA-50 eine Grenze: 20 Matches', () => {
    it('CONV_MIN_N ist 20', () => {
        assert.match(R('js/app-utils.js'), /const CONV_MIN_N = 20;/);
    });
    it('Heatmap-Major grau unter der Grenze', () => {
        assert.match(R('js/app-current-meta.js'), /mj\.anzahl < \(\(typeof window\.CONV_MIN_N === 'number'\) \? window\.CONV_MIN_N : 20\)/);
        assert.match(R('css/styles.css').replace(/\/\*[\s\S]*?\*\//g, ''), /\.heatmap-zelle-duenn \{ font-style: italic; color: var\(--ink-3\); \}/);
    });
});

describe('V2-10 Deck-Analyse vor der Wahl', () => {
    it('der leere Steuerblock hat keine Flaeche', () => {
        const css = R('css/city-league.css').replace(/\/\*[\s\S]*?\*\//g, '');
        assert.match(css, /#current-analysis:not\(\[data-cm-gewaehlt\]\) \.controls:not\(\.cm-deckwahl\) \{ padding: 0; border: 0; background: none; \}/);
    });
});
