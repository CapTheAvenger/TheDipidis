'use strict';
/*
 * FE-133 (Hausi 22.12.2026): „19 von 20 Top-Pokémon triffst du sehr effektiv".
 * Gehalten wird die Regel (Typen und Attacken, sonst nichts), gegen die echten
 * Dateien gerechnet — nie die Zahl eines bestimmten Teams oder einer Woche.
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const ROOT = path.join(__dirname, '../../..');
const lies = (f) => fs.readFileSync(path.join(ROOT, f), 'utf8');
const daten = (f) => JSON.parse(lies('data/' + f));

function laden() {
    const s = { console, setTimeout, Promise, Date, Set, Map,
        document: { addEventListener() {}, getElementById: () => null, querySelector: () => null, querySelectorAll: () => [] } };
    s.window = s; s.getLang = () => 'de';
    vm.createContext(s);
    ['js/champions-damage.js', 'js/champions-schwaechen.js', 'js/champions-names.js', 'js/champions-namen.js', 'js/champions-set.js',
        'js/champions-teamerfolg.js', 'js/ds-abschnitt-info.js', 'js/app-side-quest-builder.js'].forEach((f) => vm.runInContext(lies(f), s));
    return s;
}
const S = laden();
const CHART_ROH = daten('champions_type_chart.json');
const chart = S.ChampionsDamage.makeChart(CHART_ROH);
const TYPEN = CHART_ROH._meta.types;
const mv = {};
daten('champions_resources.json').entries.forEach((e) => { if (e.cat === 'move') mv[e.en] = e; });
const abd = (attacken, gegner) => JSON.parse(JSON.stringify(S.ChampionsSchwaechen.abdeckung(attacken, gegner, chart, TYPEN)));

const VOGEL = { slug: 'staraptor', types: ['Normal', 'Flying'] };
test('sehr effektiv zaehlt, neutral nicht; die fehlenden Typen stehen dabei', () => {
    assert.equal(abd([mv['Rock Slide']], [VOGEL]).trifft, 1);
    const r = abd([mv['Close Combat']], [VOGEL]);   // Kampf gegen Normal/Flug ist neutral
    assert.deepEqual([r.von, r.trifft, r.offen[0].typen], [1, 0, ['Electric', 'Ice', 'Rock']]);
});
test('Status-Attacken und fester Schaden zaehlen nicht, Attacken mit wechselnder Staerke schon', () => {
    const geist = { slug: 'x', types: ['Psychic'] };
    assert.equal(mv['Night Shade'].type, 'Ghost');
    assert.equal(abd([mv['Night Shade']], [geist]).trifft, 0);
    assert.equal(abd([mv['Thunder Wave']], [VOGEL]).trifft, 0);
    assert.equal(abd([mv['Grass Knot']], [{ slug: 'x', types: ['Water'] }]).trifft, 1);
});
test('Gefriertrockner trifft Wasser sehr effektiv', () => {
    assert.equal(abd([mv['Freeze-Dry']], [{ slug: 'x', types: ['Water'] }]).trifft, 1);
    assert.equal(abd([mv['Ice Beam']], [{ slug: 'x', types: ['Water'] }]).trifft, 0);
});

const B = S._sqBuilderInternals;
const USAGE = daten('champions_usage.json').pokemon;
const DEX = daten('pokemon_battle_data.json');
const ERFOLG = daten('champions_team_erfolg.json');
B.setState(Object.keys(USAGE).slice(0, 6), USAGE, DEX, {});
B.setAbdeckung(chart, TYPEN, ERFOLG, mv);

test('die Top 20 sind die mit dem groessten Anteil, jedes mit Typen aus der Formen-Tabelle', () => {
    const g = B.topGegner();
    assert.equal(g.length, 20, 'jedes Top-Pokémon laesst sich zuordnen');
    const anteil = (slug) => ERFOLG.arten[slug.replace(/[^a-z0-9]/g, '')].anteil;
    const kleinster = Math.min(...g.map((x) => anteil(x.slug)));
    const drin = new Set(g.map((x) => x.slug.replace(/[^a-z0-9]/g, '')));
    Object.keys(ERFOLG.arten).forEach((k) => { if (!drin.has(k)) assert.ok(ERFOLG.arten[k].anteil <= kleinster, k + ' fehlt'); });
});
test('eine Regionalform bekommt ihre eigenen Typen, nicht die der Grundform', () => {
    B.setAbdeckung(chart, TYPEN, { arten: { ninetalesalola: { anteil: 1 } } }, mv);
    assert.deepEqual(JSON.parse(JSON.stringify(B.topGegner())), [{ slug: 'ninetales-alola', types: ['Ice', 'Fairy'] }]);
    B.setAbdeckung(chart, TYPEN, ERFOLG, mv);
});
test('Anzeige: die Zahl passt zu den genannten Luecken, die Erklaerung steckt hinter dem Knopf', () => {
    const html = B.abdeckungHtml('de');
    const n = Number(/<strong>(\d+)<\/strong>/.exec(html)[1]);
    const luecken = (html.match(/fehlt\)/g) || []).length;
    assert.equal(n + luecken, 20);
    assert.match(html, /data-abschnitt-info="sqb-abdeckung"/);
    const erkl = S.DsAbschnittInfo.hol('sqb-abdeckung').html;
    assert.match(erkl, /nicht Schaden, Tempo, Fähigkeiten oder Mega-Formen/);
    assert.ok(!html.includes('Es zählen nur Typen'), 'die Erklaerung steht nicht auf der Flaeche');
});
test('ohne Daten steht dort nichts statt einer Null', () => {
    B.setAbdeckung(chart, TYPEN, { arten: {} }, mv);
    assert.equal(B.abdeckungHtml('de'), '');
    B.setAbdeckung(chart, TYPEN, ERFOLG, mv);
});
