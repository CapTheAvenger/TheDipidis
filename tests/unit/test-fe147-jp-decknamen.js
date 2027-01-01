/* FE-147 (Hausi 28.12.2026): die Japan-Seite zeigt den internationalen Decknamen, der japanische steht klein darunter.
   Die Funktionen werden ausgefuehrt, nicht nur gelesen. */
'use strict';
const fs = require('fs'), path = require('path'), vm = require('vm'), assert = require('assert');
const lies = f => fs.readFileSync(path.join(__dirname, '..', '..', f), 'utf8');
const text = lies('js/app-city-league.js');
const a = text.indexOf('let _jpDecknamen = null'), e = text.indexOf('window.cityLeagueFassungenZeigen = cityLeagueFassungenZeigen;');
assert.ok(a > 0 && e > a, 'Abschnitt FE-147 nicht gefunden');
const utils = lies('js/app-utils.js'), SCHLUESSEL = utils.slice(utils.indexOf('function archetypSchreibwegSchluessel('), utils.indexOf('/**', utils.indexOf('function archetypSchreibwegSchluessel('))) + '\n';
let ok = 0;
const pruefe = (was, f) => f().then(() => { ok++; console.log('ok - ' + was); });
const welt = (format, antwort) => {
    const k = { window: { currentCityLeagueFormat: format }, BASE_PATH: './', Date, Object, String,
        escapeHtml: s => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;'),
        fetch: async () => antwort };
    vm.createContext(k);
    vm.runInContext(SCHLUESSEL + text.slice(a, e) + '\nthis.f={laden:cityLeagueNamenLaden,name:cityLeagueDeckName,html:cityLeagueDeckHtml,zeile:cityLeagueDeckText};', k);
    return k.f;
};
const DATEI = { ok: true, json: async () => ({ namen: { 'Kang Oger': { name: 'Kiste', aehnlich: 0.95 } } }) };
(async () => {
    await pruefe('umbenannt: internationaler Name vorn, japanischer klein', async () => {
        const f = welt('current', DATEI); await f.laden();
        assert.strictEqual(f.html('Kang Oger'), '<span class="cl-deckname">Kiste<small>Kang Oger</small></span>');
        assert.strictEqual(f.zeile('Kang Oger'), 'Kiste \u00b7 Kang Oger');
        assert.strictEqual(f.html('Kang & <Rest>'), 'Kang &amp; &lt;Rest>');
        assert.strictEqual(f.name('constructor'), 'constructor');
    });
    await pruefe('im vergangenen Fenster und ohne Datei bleibt der japanische Name', async () => {
        for (const f of [welt('past', DATEI), welt('current', { ok: false })]) {
            await f.laden(); assert.strictEqual(f.html('Kang Oger'), 'Kang Oger');
        }
    });
    /* Tabelle, Suche und Auswahl ausgefuehrt: gezeigt wird der internationale Name,
       weitergegeben (onclick, value) der japanische. */
    const funktion = (quelle, n) => {
        const i = quelle.search(new RegExp('(async )?function ' + n + '\\s*\\('));
        assert.ok(i >= 0, 'fehlt: ' + n);
        /* Klammern hinter der Parameterliste zaehlen */
        let p = quelle.indexOf('(', i), t = 0;
        for (;; p++) { if (quelle[p] === '(') t++; else if (quelle[p] === ')' && --t === 0) break; }
        for (let k = quelle.indexOf('{', p), n2 = 0; k < quelle.length; k++) {
            if (quelle[k] === '{') n2++; else if (quelle[k] === '}' && --n2 === 0) return quelle.slice(i, k + 1);
        }
        throw new Error(n);
    };
    const seite = async (breite) => {
        const knoten = {}, el = (id) => (knoten[id] = knoten[id] || { id, innerHTML: '', textContent: '', value: '', kinder: [], options: [], classList: { add() {}, remove() {} }, appendChild(k) { this.kinder.push(k); } });
        const k = { window: { currentCityLeagueFormat: 'current', innerWidth: breite }, BASE_PATH: './', Date, Object, String, Number, Math, Map, Set, Array, parseInt, parseFloat, console,
            escapeHtml: s => String(s), escapeHtmlAttr: s => String(s), escapeJsStr: s => String(s), t: x => x, devLog() {}, fetch: async () => DATEI,
            parseLocaleNumber: v => parseFloat(String(v).replace(',', '.')) || 0, _rang: x => x, _komma: x => x, _grossJedesWort: x => x,
            initSearchableSelect() {}, applyPendingCombinedArchetypeSelection() {}, loadCityLeagueDeckData() {}, clearCityLeagueDeckView() {},
            document: { getElementById: el, createElement: () => ({ kinder: [], appendChild(x) { this.kinder.push(x); } }) } };
        vm.createContext(k);
        vm.runInContext(SCHLUESSEL + text.slice(a, e) + ['renderFullComparisonTable', 'filterCityLeagueTable', 'populateCityLeagueDeckSelect'].map(n => funktion(text, n)).join('\n')
            + '\nthis.f={laden:cityLeagueNamenLaden,tabelle:renderFullComparisonTable,suche:filterCityLeagueTable,auswahl:populateCityLeagueDeckSelect};', k);
        await k.f.laden();
        return { k, el };
    };
    const ZEILEN = [{ archetype: 'Kang Oger', new_count: '9', new_avg_placement: '8,0' }, { archetype: 'Rest', new_count: '5', new_avg_placement: '7,0' }];
    await pruefe('Tabelle: Klick und Suche mit beiden Namen, Handy und Desktop', async () => {
        for (const breite of [390, 1400]) {
            const { k, el } = await seite(breite);
            k.f.tabelle(ZEILEN);
            const html = el('cityLeagueFullTable').innerHTML;
            assert.ok(html.includes("jumpToCardAnalysis('Kang Oger', 'cityLeague')"), 'der Klick traegt den japanischen Namen');
            assert.ok(html.includes('Kiste<small>Kang Oger</small>'));
            k.window.cityLeagueSortedData = ZEILEN;
            for (const q of ['kiste', 'kang oger']) {
                el('cityLeagueSearchFilter').value = q; k.f.suche();
                const treffer = el('cityLeagueFullTable').innerHTML;
                assert.ok(treffer.includes('Kiste<small>') && !treffer.includes('>Rest<'), q);
            }
        }
    });
    await pruefe('Auswahl: value japanisch, die Listenzahl steht vor dem japanischen Namen', async () => {
        const { k, el } = await seite(1400);
        /* zehn groessere Decks davor, damit „Kang Oger“ auch in der Restgruppe geprueft ist */
        for (const davor of [0, 10]) {
            el('cityLeagueDeckSelect').kinder = [];
            k.window.cityLeagueArchetypesData = [];
            k.f.auswahl([...Array(davor)].map((_, i) => ({ archetype: 'Gross ' + i, total_decks_in_archetype: '50' })).concat([{ archetype: 'Kang Oger', total_decks_in_archetype: '9' }]), []);
            const alle = el('cityLeagueDeckSelect').kinder.flatMap(g => g.kinder);
            const o = alle.find(x => x.value === 'Kang Oger');
            assert.ok(o, 'value ist der japanische Name');
            assert.strictEqual(o.textContent, 'Kiste (9 cl.decks) \u00b7 Kang Oger');
        }
    });
    await pruefe('Tier-Liste nimmt denselben Helfer, die Namen sind vor dem Zeichnen geladen', async () => {
        const tier = lies('js/app-tier-meta.js'), i = tier.indexOf('async function renderCityLeagueTierList');
        const banner = /<div class="deck-banner-name">([^<]*)<\/div>/.exec(tier.slice(i))[1];
        assert.ok(/window\.cityLeagueDeckHtml\(deck\)/.test(banner), banner);
        const laden = funktion(text, 'loadCityLeagueData').replace(/\/\/[^\n]*/g, '');
        assert.ok(laden.indexOf('await namenBereit') > 0 && laden.indexOf('await namenBereit') < laden.indexOf('results[0]'));
    });
    console.log(ok + ' passed, 0 failed');
})().catch(x => { console.error(x); process.exit(1); });
