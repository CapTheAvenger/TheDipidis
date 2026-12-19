'use strict';
// FE-118 (Hausi 18.12.2026: „in allen Charizard-Boxen nur das eine Glumanda“):
// die Boxen zaehlen je KARTE — Pokemon ueber (Set, Nummer) samt Nachdrucken,
// Trainer/Energie ueber den Namen. Die Deck-Analyse bleibt bei Namen.
const assert = require('assert');
const fs = require('fs');
const path = require('path');
const vm = require('vm');
const { describe, it } = require('node:test');
const PM = fs.readFileSync(path.join(__dirname, '../../js/app-past-meta.js'), 'utf8');
const UT = fs.readFileSync(path.join(__dirname, '../../js/app-utils.js'), 'utf8');
const CL = fs.readFileSync(path.join(__dirname, '../../js/app-city-league.js'), 'utf8');
const AB = fs.readFileSync(path.join(__dirname, '../../js/archetyp-box.js'), 'utf8');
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
// Nachdrucke wie in der Kartendatenbank: PAF 7 = MEW 4 = MEW 168 = PAF 109; PFL 11 eigene Karte
const GRUPPEN = [['PAF-7', 'MEW-4', 'MEW-168', 'PAF-109'], ['PFL-11'], ['OBF-26']];
function schluesselFn() {
    const TYP = (set, nr) => (set === 'MEG' && nr === '114') || (set === 'PAL' && nr === '172') ? 'Supporter' : 'Basic';
    const ctx = {
        window: {}, Map,
        cardsBySetNumberMap: { x: 1 },
        normalizeCardName: (n) => String(n).toLowerCase().trim(),
        normalizeSetCode: (s) => String(s || '').toUpperCase().trim(),
        normalizeCardNumber: (n) => String(n || '').trim().replace(/^0+(?=\d)/, ''),
        getCanonicalCardRecord: (set, nr) => ({ type: TYP(set, nr) }),
        getInternationalPrintsForCard: (set, nr) => {
            const g = GRUPPEN.find((x) => x.includes(set + '-' + nr)) || [];
            return g.map((id) => ({ set: id.split('-')[0], number: id.split('-')[1] }));
        }
    };
    vm.createContext(ctx);
    vm.runInContext('const _kartenSchluesselMerker = new Map();\nlet _kartenIndexGeprueft = null;\n' + schneide(UT, 'kartenIndexGeladen') + '\n' + schneide(UT, '_istPokemonTyp') + '\n'
        + schneide(UT, 'kartenSchluesselJeKarte') + '\n' + schneide(UT, 'kartenZeilenSchluessel')
        + '; this.f = kartenZeilenSchluessel;', ctx);
    return ctx.f;
}
const zeile = (name, set, nr) => ({ card_name: name, set_code: set, set_number: nr });

describe('FE-118 Boxen zaehlen je Karte', () => {
    it('Glumanda PAF 7 und PFL 11 sind zwei Karten, PAF 7 und MEW 4 eine', () => {
        const f = schluesselFn();
        assert.notStrictEqual(f(zeile('Charmander', 'PAF', '7')), f(zeile('Charmander', 'PFL', '11')));
        assert.notStrictEqual(f(zeile('Charmander', 'PAF', '7')), f(zeile('Charmander', 'OBF', '26')));
        assert.strictEqual(f(zeile('Charmander', 'PAF', '7')), f(zeile('Charmander', 'MEW', '004')));
    });
    it('Trainer mit gleichem Namen bleiben eine Karte', () => {
        const f = schluesselFn();
        assert.strictEqual(f(zeile("Boss's Orders", 'MEG', '114')), f(zeile("Boss's Orders", 'PAL', '172')));
    });
    it('aggregateCardStatsByDate nimmt den Schluessel, sonst den Namen', () => {
        const t = ohneKommentare(CL);
        assert.ok(t.length > CL.length * 0.3, 'das Ausschneiden hat zu viel entfernt');
        assert.ok(/typeof options\.schluessel === 'function'\s*\?\s*options\.schluessel\(row\)\s*:\s*normalizeCardAggregationKey\(cardNameRaw\)/.test(t));
    });
    it('Boxen und Rotationen-Uebersicht zaehlen je Karte', () => {
        const p = ohneKommentare(PM), a = ohneKommentare(AB);
        assert.ok(/aggregateCardStatsByDate\(selectedRows,\s*\{ schluessel: _pmKarteSchluessel \}\)/.test(p));
        assert.ok(/return \(typeof kartenZeilenSchluessel === 'function'\) \? kartenZeilenSchluessel\(row\)/.test(p));
        assert.ok(/opts\.jeKarte \? aggregatedCardsRaw : deduplicateCards\(aggregatedCardsRaw\)/.test(p));
        assert.ok(/_pmAggregiereDecks\(auswahl\.matchingDecks, \{ jeKarte: true \}\)/.test(a), 'Aktualisieren zaehlt nicht je Karte');
        assert.ok(/_pmAggregiereDecks\(gruppen\[fmt\], \{ jeKarte: true \}\)/.test(a), 'Share je Format zaehlt nicht je Karte');
        assert.ok(/frischeFuerArchetyp\(z\.archetyp, schwelle\)/.test(a), 'Box anlegen aus der Uebersicht nimmt die Namensliste');
    });
});
