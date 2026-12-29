/**
 * DA-110 (29.12.2026, Hausi): „Warum ist die Feuer-Energie dabei?“ — Japan, Basic Box.
 * Eine Basis-Energie bleibt im Consistency-Deck nur, wenn eine Karte im fertigen Deck sie laut
 * Kartentext braucht. Dazu: Iron Leaves ex hiess im Deck „Iron“, eine zweite ACE SPEC und halbe
 * Legendary-Stadien liessen Decks unter 60 Karten.
 * Die Funktionen werden geschnitten und AUSGEFUEHRT.
 */
const { describe, it } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const vm = require('vm');

const lies = (f) => fs.readFileSync(path.join(__dirname, '..', '..', 'js', f), 'utf8');
const DB = lies('app-deck-builder.js');
const UT = lies('app-utils.js');
const CB = lies('deck-builder-consistency.js');

function schneide(quelle, name) {
    const start = quelle.indexOf('function ' + name + '(');
    assert.ok(start > 0, name + ' nicht gefunden');
    let ende = quelle.indexOf('\n        }\n', start);
    if (quelle === CB) ende = quelle.indexOf('\n  }\n', start);
    assert.ok(ende > start, name + ': Ende nicht gefunden');
    return quelle.slice(start, ende) + '\n}\n';
}
const grenze = DB.match(/const ENERGY_OHNE_BEDARF_BLEIBT_AB = \d+;/)[0];
const zeichen = DB.match(/const _ENERGIE_ZEICHEN = \{[^}]*\};/)[0];
const ctx = {};
vm.runInNewContext([grenze, zeichen,
    ...['_energieZeichen', '_energieBedarfAusText', '_basisEnergienOhneBedarf', '_energienOhneBedarfErsetzen'].map(n => schneide(DB, n)),
    'this.ersetzen = _energienOhneBedarfErsetzen; this.bedarf = _energieBedarfAusText;'].join('\n'), ctx);

const K = (name, art, count, share, avg, text, mehr) => ({ card: { card_name: name, art, sharePercent: share, avgCountWhenUsed: avg, text, ...mehr }, count });
const H = (mehr) => ({
    istBasisEnergie: c => c.art === 'E', istPokemon: c => c.art === 'P',
    textVon: c => c.text || '', hoechstens: () => 4, ...mehr,
});
const KANGA = 'CCC Rapid-Fire Combo 200+ || Weakness: Fighting';
const OGERPON = 'Ability Teal Dance: attach a Basic [G] Energy card || CCC Myriad Leaf Shower 30+ || Weakness: Fire';
const deck = (feuer = {}) => [
    K('Mega Kangaskhan ex', 'P', 4, 100, 4, KANGA),
    K('Teal Mask Ogerpon ex', 'P', 2, 100, 2, OGERPON),
    K("Boss's Orders", 'T', 2, 100, 2.4, 'Switch in 1 of your opponent’s Benched Pokémon.'),
    K('Night Stretcher', 'T', 1, 95, 1.1, 'Put a Pokémon or a Basic Energy card into your hand.'),
    K('Grass Energy', 'E', 6, 97, 6),
    { ...K('Fire Energy', 'E', 1, 16.9, 1.15), ...feuer },
];
const zahl = d => Object.fromEntries(d.map(e => [e.card.card_name, e.count]));
const summe = d => d.reduce((s, e) => s + e.count, 0);

describe('DA-110: Basis-Energie nur mit Bedarf im Deck', () => {
    it('Feuer ohne Abnehmer geht raus, der Platz geht an die Karte, die am weitesten unter dem Schnitt liegt', () => {
        const d = deck(), vorher = summe(d);
        ctx.ersetzen(d, H());
        assert.equal(zahl(d)['Fire Energy'], undefined);
        assert.equal(zahl(d)["Boss's Orders"], 3);
        assert.equal(zahl(d)['Grass Energy'], 6, 'Pflanze braucht Ogerpon');
        assert.equal(summe(d), vorher);
    });
    it('Schwaeche und Resistenz sind kein Bedarf, Angriffskosten schon', () => {
        const d = deck();
        d.push(K('Paldean Tauros', 'P', 1, 22, 1, 'RC Blaze 60 || Weakness: Psychic'));
        ctx.ersetzen(d, H());
        assert.equal(zahl(d)['Fire Energy'], 1);
        assert.deepEqual([...ctx.bedarf(OGERPON)], ['G']);
    });
    it('was die grosse Mehrheit der Listen spielt, bleibt auch ohne erkannten Bedarf', () => {
        const d = deck(); d[5].card.sharePercent = 90;
        ctx.ersetzen(d, H());
        assert.equal(zahl(d)['Fire Energy'], 1);
    });
    it('fehlt der Text eines Pokémon, wird nichts behauptet und nichts geaendert', () => {
        const d = deck(); d[0].card.text = '';
        ctx.ersetzen(d, H());
        assert.equal(zahl(d)['Fire Energy'], 1);
    });
    it('angeheftete Energie bleibt', () => {
        const d = deck(); d[5].card._isPinned = true;
        ctx.ersetzen(d, H());
        assert.equal(zahl(d)['Fire Energy'], 1);
    });
    it('nie alle Energien; mit Crispin bleiben zwei Typen', () => {
        const nur = [K('Mega Kangaskhan ex', 'P', 4, 100, 4, KANGA), K('Fire Energy', 'E', 5, 40, 5), K('Water Energy', 'E', 2, 30, 2)];
        const a = JSON.parse(JSON.stringify(nur));
        ctx.ersetzen(a, H());
        assert.equal(zahl(a)['Fire Energy'], 5);
        assert.equal(zahl(a)['Water Energy'], undefined);
        const b = JSON.parse(JSON.stringify(nur));
        b.push(K('Crispin', 'T', 4, 100, 4, 'Search your deck for up to 2 Basic Energy cards of different types'));
        ctx.ersetzen(b, H());
        assert.equal(zahl(b)['Water Energy'], 2);
    });
    it('eine Karte der Mehrheit, die leer ausging, darf neu ins Deck', () => {
        const d = deck();
        ctx.ersetzen(d, H({ ausPool: [{ card_name: 'Judge', art: 'T', sharePercent: 73, avgCountWhenUsed: 1 }, { card_name: 'Selten', art: 'T', sharePercent: 20, avgCountWhenUsed: 4 }] }));
        assert.equal(zahl(d).Judge, 1);
        assert.equal(zahl(d).Selten, undefined);
    });
    it('der Generator ruft die Pruefung auf', () => {
        assert.match(DB.replace(/\/\*[\s\S]*?\*\//g, ''), /const _ohneBedarf = _energienOhneBedarfErsetzen\(consistencyDeck,/);
    });
});

describe('Kartennamen: nur ein echter Druckzusatz wird abgeschnitten', () => {
    // Beide Stellen tragen dieselbe Regel.
    const regeln = [...UT.matchAll(/replace\((\/\\s\+\[A-Z0-9\]\{2,6\}\\s\+.*?\\s\*\$\/[a-z]*),/g)].map(m => vm.runInNewContext(m[1]));
    it('beide Funktionen nutzen die Regel', () => assert.equal(regeln.length, 2));
    for (const n of ['Iron Leaves ex', 'Iron Crown ex', 'Black Kyurem ex', 'Raging Bolt ex', 'Alolan Vulpix V', 'Academy at Night']) {
        it(n + ' bleibt', () => regeln.forEach(r => assert.equal(n.replace(r, ''), n)));
    }
    for (const n of ['Fire Energy SVE 18', 'Fire Energy BRS R']) {
        it(n + ' wird gekuerzt', () => regeln.forEach(r => assert.equal(n.replace(r, ''), 'Fire Energy')));
    }
});

describe('Consistency-Deck kommt mit 60 Karten an', () => {
    it('eine zweite ACE SPEC wird gar nicht erst als Tech gewaehlt', () => {
        const c = { global: {} };
        vm.runInNewContext('const _isAceSpec = c => !!c.ace; const _computeAlternativeSuggestion = () => null;\n'
            + schneide(CB, '_selectTechCards') + '\nthis.f = _selectTechCards;', c);
        const karten = [{ key: 'us', name: 'Unfair Stamp', ace: true, weightedShare: 0.6, weightedAvgCount: 1 },
            { key: 'j', name: 'Judge', weightedShare: 0.5, weightedAvgCount: 1 }];
        const r = c.f(karten, new Set(), 'sb', new Map(), [], 1, []);
        const tech = Array.isArray(r) ? r : r.tech;
        assert.deepEqual([...tech].map(t => t.card.name), ['Judge']);
    });
    it('vier Legendary Pyroduct werden zwei volle Paare', () => {
        const c = {};
        const a = UT.indexOf('LEGENDARY_STADIEN_NUMMERN =');
        vm.runInNewContext('var ' + UT.slice(a, UT.indexOf('};', a) + 2) + '\n'
            + ['istLegendaryStadion', 'legendaryPartnerNummer', 'legendaryHaelftenImDeck'].map(n => schneide(UT, n)).join('\n')
            + '\nthis.f = legendaryHaelftenImDeck;', c);
        const r = c.f([{ card_name: 'Legendary Pyroduct', set_code: 'DLR', set_number: '94', addCount: 4, consistencyScore: 1 }]);
        assert.deepEqual([...r].map(e => [e.set_number, e.addCount]), [['94', 2], ['95', 2]]);
        assert.match(DB, /_einzulegen = legendaryHaelftenImDeck\(result\.deck\.map/);
        assert.match(DB, /for \(const entry of _einzulegen\)/);
    });
});
