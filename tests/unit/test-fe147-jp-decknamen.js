/* FE-147 (Hausi 28.12.2026): die Japan-Seite zeigt den internationalen Decknamen, der japanische steht klein darunter.
   Die Funktionen werden ausgefuehrt, nicht nur gelesen. */
'use strict';
const fs = require('fs'), path = require('path'), vm = require('vm'), assert = require('assert');
const lies = f => fs.readFileSync(path.join(__dirname, '..', '..', f), 'utf8');
const text = lies('js/app-city-league.js');
const a = text.indexOf('let _jpDecknamen = null;'), e = text.indexOf('window.cityLeagueDeckHtml = cityLeagueDeckHtml;');
assert.ok(a > 0 && e > a, 'Abschnitt FE-147 nicht gefunden');
let ok = 0;
const pruefe = (was, f) => f().then(() => { ok++; console.log('ok - ' + was); });
const welt = (format, antwort) => {
    const k = { window: { currentCityLeagueFormat: format }, BASE_PATH: './', Date, Object, String,
        escapeHtml: s => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;'),
        fetch: async () => antwort };
    vm.createContext(k);
    vm.runInContext(text.slice(a, e) + '\nthis.f={laden:cityLeagueNamenLaden,name:cityLeagueDeckName,html:cityLeagueDeckHtml,zeile:cityLeagueDeckText};', k);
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
    await pruefe('Links und Werte laufen weiter ueber den japanischen Namen', async () => {
        assert.ok(/option\.value = archetype\.name;/.test(text));
        assert.ok(/archetypeEscaped = escapeHtmlAttr\(escapeJsStr\(d\.archetype\)\)/.test(text));
    });
    console.log(ok + ' passed, 0 failed');
})().catch(x => { console.error(x); process.exit(1); });
