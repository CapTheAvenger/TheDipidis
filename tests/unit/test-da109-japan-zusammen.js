/**
 * DA-109 (Hausi 01.01.2027): japanische Decks mit demselben internationalen Namen zaehlen zusammen, die Fassungen
 * klappen darunter mit eigener Zahl auf. Belegt werden muss: Summe der Fassungen = neue Zahl, Gesamtzahl und Anteile
 * unveraendert, Platzierung nach Listen gewichtet, Decks vom neuen Set bleiben fuer sich.
 */
'use strict';
const { describe, it } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs'), path = require('node:path'), vm = require('node:vm');
const lies = (...t) => fs.readFileSync(path.join(__dirname, '..', '..', ...t), 'utf8').replace(/^\uFEFF/, '');
const CITY = lies('js', 'app-city-league.js'), UTILS = lies('js', 'app-utils.js'), CORE = lies('js', 'app-core.js');

function schneide(quelle, name) {
    const start = quelle.search(new RegExp('^ *(async )?function ' + name + '\\(', 'm'));
    assert.ok(start >= 0, name + ' nicht gefunden');
    let p = quelle.indexOf('(', start), t = 0;
    for (;; p++) { if (quelle[p] === '(') t++; else if (quelle[p] === ')' && --t === 0) break; }
    for (let i = quelle.indexOf('{', p), n = 0; i < quelle.length; i++) {
        if (quelle[i] === '{') n++;
        if (quelle[i] === '}' && --n === 0) return quelle.slice(start, i + 1);
    }
    throw new Error(name + ' hat kein Ende');
}
const a = CITY.indexOf('let _jpDecknamen = null'), ende = 'window.cityLeagueFassungenZeigen = cityLeagueFassungenZeigen;';
assert.ok(a > 0 && CITY.indexOf(ende) > a);
const BLOCK = CITY.slice(a, CITY.indexOf(ende) + ende.length);

const DATEI = { gleichnamig: ['Lucario Hariyama'], namen: { 'Kang Oger': { name: 'Kiste' }, 'Kang Meo': { name: 'Kiste' }, 'Meo Oger': { name: 'Kiste' }, 'Mega Lucario Solrock': { name: 'Lucario Hariyama' }, 'Nur Eins': { name: 'Allein' } } };
async function welt({ datei = DATEI, format = 'current', breite = 1400, sprache = 'de' } = {}) {
    const knoten = {}, el = (id) => (knoten[id] = knoten[id] || { id, innerHTML: '', textContent: '', value: '', kinder: [], classList: { add() {}, remove() {} }, appendChild(k) { this.kinder.push(k); }, get options() { return this.kinder.flatMap(g => g.kinder || [g]); } });
    const k = { console, BASE_PATH: './', window: { currentCityLeagueFormat: format, innerWidth: breite }, devLog() {}, t: x => x, getLang: () => sprache,
        escapeHtml: s => String(s), escapeHtmlAttr: s => String(s), escapeJsStr: s => String(s), _rang: x => x, _komma: x => x, _grossJedesWort: x => x,
        parseLocaleNumber: v => parseFloat(String(v).replace(',', '.')) || 0, fetch: async () => ({ ok: !!datei, json: async () => datei }),
        initSearchableSelect() {}, applyPendingCombinedArchetypeSelection() {}, clearCityLeagueDeckView() {}, geladen: [], loadCityLeagueDeckData(w) { k.geladen.push(w); },
        document: { getElementById: el, createElement: () => ({ kinder: [], appendChild(x) { this.kinder.push(x); } }) } };
    vm.createContext(k);
    vm.runInContext([...['archetypSchreibwegSchluessel', 'legeSchreibwegeZusammen'].map(n => schneide(UTILS, n)), schneide(CORE, 'parseArchetypeSelection'),
        'window.archetypSchreibwegSchluessel = archetypSchreibwegSchluessel; window.legeSchreibwegeZusammen = legeSchreibwegeZusammen;', BLOCK,
        ...['renderFullComparisonTable', 'filterCityLeagueTable', 'populateCityLeagueDeckSelect'].map(n => schneide(CITY, n)),
        'this.f = { zusammen: cityLeagueNamenZusammen, text: cityLeagueDeckText, html: cityLeagueDeckHtml, tabelle: renderFullComparisonTable, suche: filterCityLeagueTable, auswahl: populateCityLeagueDeckSelect, name: cityLeagueArchetypName, laden: cityLeagueNamenLaden, wieder: cityLeagueWiederfinden };'].join('\n'), k);
    await k.f.laden();
    return { k, f: k.f, el };
}
const z = (archetype, neu, alt, platz, platzAlt, mehr) => ({ archetype, new_count: String(neu), old_count: String(alt), count_change: String(neu - alt), new_avg_placement: platz, old_avg_placement: platzAlt, new_best: '2', old_best: '3', status: 'BESTEHEND', ...mehr });
const ZEILEN = () => [z('Anderes', 50, 40, '8,00', '8,00'), z('Kang Oger', 30, 10, '8,00', '9,00', { new_best: '4' }), z('Lucario Hariyama', 12, 12, '5,00', '5,00'), z('Mega Lucario Solrock', 9, 0, '7,00', ''),
    z('Kang Meo', 10, 10, '4,00', '5,00', { new_best: '1' }), z('Mega Lucario Mega Lucario-Z', 7, 0, '6,00', ''), z('Nur Eins', 3, 3, '9,00', '9,00')];

describe('DA-109: gleichnamige Japan-Decks zusammengezaehlt', () => {
    it('Summe, Anteil, gewichtete Platzierung, beste Platzierung und Veraenderung', async () => {
        const { f } = await welt(), e = f.zusammen(ZEILEN(), [], {}), kiste = e.find(r => r._name === 'Kiste');
        assert.deepEqual([kiste.new_count, kiste.old_count, kiste.count_change, kiste.new_best, kiste.status], ['40', '20', '20', '1', 'BESTEHEND']);
        assert.equal(kiste.new_meta_share, (40 / 121 * 100).toFixed(2).replace('.', ','));
        assert.deepEqual([kiste.new_avg_placement, kiste.old_avg_placement, kiste.avg_placement_change], ['7,00', '7,00', '0,00'], '(30·8 + 10·4)/40 und (10·9 + 10·5)/20');
        assert.deepEqual(Array.from(kiste._fassungen, x => [x.archetype, x.new_count]), [['Kang Oger', '30'], ['Kang Meo', '10']]);
        assert.equal(kiste._ziel, 'GROUP:Kang Oger|Kang Meo');
        assert.equal(kiste.archetype, 'Kang Oger', 'das Bild kommt von der groessten Fassung');
    });

    it('keine Liste geht verloren oder zaehlt doppelt, die Reihenfolge folgt der Summe', async () => {
        const { f } = await welt(), vor = ZEILEN(), e = f.zusammen(vor, [], {}), summe = (l, k) => l.reduce((s, r) => s + +r[k], 0);
        assert.equal(summe(e, 'new_count'), summe(vor, 'new_count')); assert.equal(summe(e, 'old_count'), summe(vor, 'old_count'));
        assert.deepEqual(Array.from(e, r => +r.new_count), [50, 40, 21, 7, 3]);
        assert.deepEqual(vor, ZEILEN(), 'die Zeilen je Fassung bleiben, wie sie sind');
    });

    it('die Platzierung kommt aus den einzelnen Listen, wenn sie da sind — in jeder Wortreihenfolge', async () => {
        const { f } = await welt(), listen = [['Kang Oger', '1'], ['Oger Kang', '2'], ['Kang Meo', '6'], ['Kang Meo', ''], ['Anderes', '16']].map(([archetype, placement]) => ({ archetype, placement }));
        assert.equal(f.zusammen(ZEILEN(), listen, {}).find(r => r._name === 'Kiste').new_avg_placement, '3,00');
    });

    it('ein Deck vom neuen Set bleibt fuer sich, ein gleichnamiges zaehlt mit', async () => {
        const e = (await welt()).f.zusammen(ZEILEN(), [], {});
        assert.ok(!e.find(r => r.archetype === 'Mega Lucario Mega Lucario-Z')._fassungen);
        assert.deepEqual(Array.from(e.find(r => r._name === 'Lucario Hariyama')._fassungen, x => x.archetype), ['Lucario Hariyama', 'Mega Lucario Solrock']);
        // Steht es nicht unter „gleichnamig“ (lebt selbst vom neuen Set), zaehlt es nicht mit
        const ohne = (await welt({ datei: { ...DATEI, gleichnamig: [] } })).f.zusammen(ZEILEN(), [], {});
        assert.ok(!ohne.some(r => r._name === 'Lucario Hariyama'));
    });

    it('im vergangenen Format und ohne Namensdatei bleibt alles einzeln', async () => {
        for (const w of [{ format: 'past' }, { datei: null }]) { const vor = ZEILEN(); assert.equal((await welt(w)).f.zusammen(vor, [], {}), vor); }
    });

    it('der Vergleich mit dem vergangenen Format nimmt dieselben Fassungen', async () => {
        const { f } = await welt(), vorher = { 'Kang Oger': { new_count: '30', share: '4.7', average_placement: '8' }, 'Kang Meo': { new_count: '10', share: '1.1', average_placement: '4' } };
        const v = f.zusammen(ZEILEN(), [], vorher).find(r => r._name === 'Kiste')._vorher;
        assert.equal(v.new_count, '40'); assert.ok(Math.abs(v.share - 5.8) < 1e-9); assert.equal(+v.average_placement, 7);
        const tier = lies('js', 'app-tier-meta.js').replace(/\/\*[\s\S]*?\*\//g, '').replace(/(^|[^:])\/\/[^\n]*/g, '$1');
        assert.match(tier, /m3Deck = deck\._fassungen \? deck\._vorher :/);
        assert.match(tier, /escapeJsStr\(deck\._ziel \|\| archetypeName\)/);
    });

    it('Tabelle: eine Zeile mit Knopf, darunter zugeklappt die Fassungen mit eigener Zahl', async () => {
        for (const breite of [390, 1400]) {
            const { f, el } = await welt({ breite }); f.tabelle(f.zusammen(ZEILEN(), [], {}));
            const tr = el('cityLeagueFullTable').innerHTML.split('<tr').slice(2), i = tr.findIndex(x => x.includes('>Kiste<'));
            assert.ok(i >= 0 && tr[i].includes("jumpToCardAnalysis('GROUP:Kang Oger|Kang Meo', 'cityLeague')"));
            assert.match(tr[i], /aria-expanded="false"[^>]*>2 japanische Fassungen</); assert.match(tr[i], />40 /);
            assert.ok(tr[i + 1].includes('cl-fassung" hidden') && tr[i + 1].includes("jumpToCardAnalysis('Kang Oger'") && tr[i + 1].includes('>30 '));
            assert.ok(tr[i + 2].includes('cl-fassung" hidden') && tr[i + 2].includes('>10 ')); assert.ok(!tr[i + 3]?.includes('cl-fassung"'));
        }
    });

    it('Suche findet beide Namen; wer eine Fassung sucht, sieht sie offen', async () => {
        const { k, f, el } = await welt(); k.window.cityLeagueSortedData = f.zusammen(ZEILEN(), [], {});
        const suche = (q) => { el('cityLeagueSearchFilter').value = q; f.suche(); return el('cityLeagueFullTable').innerHTML; };
        assert.ok(suche('kiste').includes('cl-fassung" hidden'));
        const h = suche('kang meo'); assert.ok(h.includes('>Kiste<') && !h.includes('cl-fassung" hidden') && !h.includes('>Anderes<'));
    });

    it('Auswahl: das Deck einmal mit der Summe, jede Fassung bleibt waehlbar, keine doppelte Sammelgruppe', async () => {
        const { k, f, el } = await welt();
        k.window.cityLeagueArchetypesData = [...Array(3)].map(() => ({ archetype: 'Kang Oger' })).concat([{ archetype: 'Kang Meo' }, { archetype: 'Anderes' }]);
        k.window.pendingCityLeagueDeckSelection = 'GROUP:Kang Meo|Oger Kang';
        f.auswahl([], []);
        const o = el('cityLeagueDeckSelect').options.map(x => [x.value, x.textContent]);
        assert.deepEqual(o.filter(x => /Kang/.test(x[0])), [['GROUP:Kang Oger|Kang Meo', 'Kiste (4 cl.decks) \u00b7 2 japanische Fassungen'], ['Kang Meo', 'Kiste (1 cl.deckSingular) \u00b7 Kang Meo'], ['Kang Oger', 'Kiste (3 cl.decks) \u00b7 Kang Oger']]);
        assert.deepEqual(k.geladen, ['GROUP:Kang Oger|Kang Meo'], 'ein Link in anderer Reihenfolge trifft dieselbe Auswahl');
    });

    it('Formatwechsel: fehlt die Gruppe im anderen Format, traegt die erste vorhandene Fassung die Auswahl', async () => {
        const { f } = await welt(), sel = (...w) => ({ options: ['', ...w].map(value => ({ value })) });
        assert.equal(f.wieder(sel('Anderes', 'Kang Meo'), 'GROUP:Kang Oger|Kang Meo'), 'Kang Meo');
        assert.equal(f.wieder(sel('Kang Oger', 'GROUP:Kang Oger|Kang Meo|Meo Oger'), 'GROUP:Kang Oger|Kang Meo'), 'GROUP:Kang Oger|Kang Meo|Meo Oger');
        assert.equal(f.wieder(sel('GROUP:Kang Oger|Kang Meo', 'Kang Meo'), 'Kang Meo'), 'Kang Meo', 'eine einzeln gewaehlte Fassung bleibt einzeln');
        assert.equal(f.wieder(sel('Anderes'), 'GROUP:Kang Oger|Kang Meo'), '');
        assert.equal(f.wieder(sel('GROUP:Kang Oger|Kang Meo|Fremd', 'Kang Oger'), 'GROUP:Kang Oger|Kang Meo'), 'Kang Oger', '„Alle Varianten“ ist ein anderes Deck');
        assert.equal(f.wieder(sel('GROUP:Kang Oger|Kang Meo', 'Kang Oger'), 'Kang Oger'), 'GROUP:Kang Oger|Kang Meo', 'zurueck im alten Format gilt wieder die Gruppe');
        assert.equal(f.wieder(sel('GROUP:Kang Oger|Kang Meo', 'Kang Oger'), 'Kang Oger'), 'Kang Oger', 'danach bleibt eine selbst gewaehlte Fassung stehen');
    });

    it('„Warum dieses Deck?“ nennt den lesbaren Namen', () => {
        const ohne = lies('js', 'app-deck-builder.js').replace(/^\s*\/\/.*$/gm, ''), stellen = ohne.match(/.*(archLabel = |archetyp: ).*report\.archetype.*/g);
        assert.equal(stellen.length, 2);
        for (const s of stellen) assert.match(s, /cityLeagueArchetypName\(report\.archetype\)/);
        for (const s of ohne.match(/\$\{[^}]*report\.archetype[^}]*\}/g)) assert.match(s, /cityLeagueArchetypName/);
    });

    it('nirgends steht „GROUP:“ als Name: Bildkopf, gespeichertes Deck, Journal, Build-vs', async () => {
        const { f } = await welt();
        assert.equal(f.name('GROUP:Kang Oger|Kang Meo'), 'Kiste'); assert.equal(f.name('Kang Oger'), 'Kang Oger'); assert.equal(f.name(null), null);
        assert.ok(!/GROUP/.test(f.name('GROUP:Kang Oger|Anderes')));
        for (const d of ['app-deck-builder.js', 'firebase-collection.js', 'battle-journal.js', 'app-anti-tech.js']) assert.match(lies('js', d), /window\.cityLeagueArchetypName\(window\.currentCityLeagueArchetype\)/, d);
    });
});
