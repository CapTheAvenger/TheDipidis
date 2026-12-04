/* UI-175 (Hausi 04.12.2026): Attacken, Items und Faehigkeiten sind in jeder
 * Champions-Ansicht antippbar und oeffnen eine Kurzinfo aus
 * data/champions_resources.json. Hausi: „Gerne überall“ — Pokémon-Detail,
 * Teams, Usage, Rechner, Team-Builder.
 *
 * Verhalten wird ausgefuehrt (attr, inhaltHtml, baueIndex im vm-Kontext);
 * dass jede Ansicht die Markierung setzt, ist ein vorhandener Aufruf und wird
 * am Quelltext OHNE Kommentare geprueft.
 */
const fs = require('fs');
const path = require('path');
const vm = require('vm');
const assert = require('assert');

const ROOT = path.join(__dirname, '..', '..', '..');
const lies = (p) => fs.readFileSync(path.join(ROOT, p), 'utf8');
const ohneKommentare = (s) => s
    .replace(/\/\*[\s\S]*?\*\//g, '')
    .replace(/(^|[^:])\/\/[^\n]*/g, '$1');

let ok = 0;
function pruefe(name, fn) { fn(); ok++; console.log('  ✓ ' + name); }

// ── champions-info.js in einem Kontext ohne echtes DOM ausfuehren ──
const ctx = {
    window: {},
    document: { addEventListener() {}, getElementById() { return null } },
    fetch: () => Promise.resolve({ ok: false }),
    console,
};
ctx.window = ctx;
vm.createContext(ctx);
vm.runInContext(lies('js/champions-info.js'), ctx);
const CI = ctx.ChampionsInfo;

pruefe('attr markiert Attacke, Item und Fähigkeit mit eigener Art', () => {
    assert.strictEqual(CI.attr('moves', 'Fake Out'), ' data-sq-info="move|Fake Out" role="button" tabindex="0"');
    assert.ok(CI.attr('items', 'Choice Scarf').includes('data-sq-info="item|Choice Scarf"'));
    assert.ok(CI.attr('abilities', 'Intimidate').includes('data-sq-info="ability|Intimidate"'));
});

pruefe('attr lässt Leeres, Unbekanntes und Pseudonamen unmarkiert', () => {
    assert.strictEqual(CI.attr('moves', ''), '');
    assert.strictEqual(CI.attr('nature', 'Modest'), '');
    assert.strictEqual(CI.attr('items', 'Unknown Item 542'), '');
});

pruefe('attr maskiert Anführungszeichen im Namen', () => {
    assert.ok(!/data-sq-info="[^"]*"[^ >]/.test(CI.attr('moves', 'A"B')));
    assert.ok(CI.attr('moves', 'A"B').includes('&quot;'));
});

const res = JSON.parse(lies('data/champions_resources.json'));
const nachtrag = JSON.parse(lies('data/champions_ability_overrides.json'));
const idx = CI.baueIndex(res, nachtrag);

pruefe('der Index findet Einträge aus der echten Datei (alle drei Arten)', () => {
    const arten = new Set();
    (res.entries || []).forEach(e => arten.add(e.cat));
    ['move', 'item', 'ability'].forEach(a => assert.ok(arten.has(a), 'Art fehlt in den Daten: ' + a));
    assert.ok(idx.size >= 1000, 'Index zu klein: ' + idx.size);
});

pruefe('inhaltHtml zeigt deutschen Namen, englischen Zweitnamen und Effekt', () => {
    const e = (res.entries || []).find(x => x.cat === 'move' && x.de && x.de !== x.en && x.de_effect);
    assert.ok(e, 'keine Attacke mit deutschem Namen und Effekt in den Daten');
    const html = CI.inhaltHtml(e, 'move', e.en, 'de', null);
    assert.ok(html.includes(e.de.replace(/&/g, '&amp;')), 'deutscher Name fehlt');
    assert.ok(html.includes('sq-info-alt'), 'englischer Zweitname fehlt');
    assert.ok(html.includes('Attacke'), 'Art fehlt');
});

pruefe('Fähigkeiten aus dem geprüften Nachtrag sind nachschlagbar', () => {
    const fehlend = Object.keys(nachtrag.abilities || {})
        .filter(en => !(res.entries || []).some(e => e.cat === 'ability' && e.en === en));
    assert.ok(fehlend.length >= 1, 'Probe braucht eine Fähigkeit, die nur im Nachtrag steht');
    fehlend.forEach(en => {
        const e = idx.get('ability|' + en);
        assert.ok(e && (e.de_effect || e.en_effect), 'ohne Text: ' + en);
    });
    assert.strictEqual(CI.baueIndex(res, null).get('ability|' + fehlend[0]), undefined);
});

pruefe('inhaltHtml sagt ehrlich, wenn es keinen Eintrag gibt', () => {
    const html = CI.inhaltHtml(null, 'ability', 'Gibtsnicht', 'de', null);
    assert.ok(html.includes('keine Beschreibung'));
});

// ── jede Ansicht setzt die Markierung ──
const ANSICHTEN = [
    ['js/app-side-quest.js', [/side-quest-move"\$\{infoAttr\('moves'/, /side-quest-ability"\$\{infoAttr\('abilities'/, /side-quest-item"\$\{infoAttr\('items'/]],
    ['js/app-side-quest-usage.js', [/barRow\(`<span\$\{infoAttr\(art, m\.name\)\}>/]],
    ['js/app-side-quest-matchups.js', [/sq-calc-mv"\$\{infoAttr\('moves', r\.name\)\}/]],
    ['js/app-side-quest-builder.js', [/sqb-set-item"\$\{st\.item \? infoAttr\('items'/, /infoAttr\('abilities', st\.ability\)/, /infoAttr\('moves', m\)/]],
    ['js/app-side-quest-pokedex.js', [/infoAttr\('ability\|' \+ a\.name\)/, /'move\|' \+/, /'item\|' \+/]],
];
pruefe('Teams, Usage, Rechner, Team-Builder und Pokémon-Detail setzen die Markierung', () => {
    ANSICHTEN.forEach(([datei, muster]) => {
        const roh = lies(datei);
        const code = ohneKommentare(roh);
        assert.ok(code.length > roh.length * 0.3, 'das Ausschneiden hat zu viel entfernt: ' + datei);
        muster.forEach(m => assert.ok(m.test(code), datei + ': ' + m));
    });
});

pruefe('das Skript ist in index.html eingebunden', () => {
    assert.ok(/<script src="js\/champions-info\.js\?v=\d+" defer><\/script>/.test(lies('index.html')));
});

console.log(`test-ui175-champions-info: ${ok} Zusicherungen grün`);
