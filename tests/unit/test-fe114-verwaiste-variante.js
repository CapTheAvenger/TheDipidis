'use strict';
// FE-114 (Hausi 18.12.2026, Skarabaks TEF 24 „6 in der Box, obwohl ich nur 4
// drin habe“): Bestand unter einem Variantenschluessel ohne Datenzeile bekommt
// eine eigene Zeile (nur „−“), statt unsichtbar mitzuzaehlen.
const assert = require('assert');
const fs = require('fs');
const path = require('path');
const vm = require('vm');
const { describe, it } = require('node:test');
const SRC = fs.readFileSync(path.join(__dirname, '../../js/archetyp-box.js'), 'utf8');
const ohneKommentare = (s) => s.replace(/\/\*[\s\S]*?\*\//g, '').replace(/(^|[^:])\/\/[^\n]*/g, '$1');

function schneide(name) {
    const start = SRC.indexOf('function ' + name + '(');
    assert.ok(start >= 0, name + ' fehlt');
    let i = SRC.indexOf('{', start), tiefe = 0;
    for (; i < SRC.length; i++) {
        if (SRC[i] === '{') tiefe++;
        else if (SRC[i] === '}' && --tiefe === 0) break;
    }
    return SRC.slice(start, i + 1);
}
function lauf(sammlung) {
    const ctx = { window: { userCollectionVariantCounts: new Map(sammlung || []) }, Map, Set,
        PLAY_STEMPEL: 'stempel-play-pokemon',
        nullBis: (v) => Math.max(0, Number(v) || 0),
        variantenName: (k) => 'Name:' + k };
    vm.createContext(ctx);
    vm.runInContext(schneide('verwaisteZeilen') + '; this.f = verwaisteZeilen;', ctx);
    return ctx.f;
}
const ZEILEN = () => [{ key: 'n' }, { key: 'r' }, { key: 'stempel-play-pokemon' }, { key: 'normal-stempel-player-rewards-program' }];

describe('FE-114 verwaiste Varianten', () => {
    it('der alte Box-Schluessel bekommt eine Zeile, die bekannten nicht', () => {
        const f = lauf();
        const x = { v: { 'holo-cosmos-stempel-player-rewards-program': 2, 'stempel-play-pokemon': 2 } };
        const z = f(ZEILEN(), x, 'Rabsca|TEF|24', true);
        const alt = z.filter((r) => r.verwaist);
        assert.deepStrictEqual(alt.map((r) => r.key), ['holo-cosmos-stempel-player-rewards-program']);
        assert.ok(/\(alt\)$/.test(alt[0].name));
        assert.strictEqual(z.length, 5);
    });
    it('auch ein alter Sammlungs-Schluessel, ohne Doppel', () => {
        const f = lauf([['Rabsca|TEF|24', { 'holo-cosmos-stempel-player-rewards-program': 2, 'stempel-play-pokemon': 1 }]]);
        const z = f(ZEILEN(), { v: { 'holo-cosmos-stempel-player-rewards-program': 1 } }, 'Rabsca|TEF|24', true);
        assert.deepStrictEqual(z.filter((r) => r.verwaist).map((r) => r.key), ['holo-cosmos-stempel-player-rewards-program']);
    });
    it('null zaehlt nicht als verwaist', () => {
        const f = lauf();
        const z = f(ZEILEN(), { v: { 'alt-schluessel': 0 } }, 'X|A|1', true);
        assert.strictEqual(z.filter((r) => r.verwaist).length, 0);
    });
    it('die Tabelle ruft sie auf und erlaubt dort kein „+“', () => {
        const t = ohneKommentare(SRC);
        assert.ok(t.length > SRC.length * 0.3, 'das Ausschneiden hat zu viel entfernt');
        assert.ok(/verwaisteZeilen\(zeilen, x, sk, deutsch\);/.test(t), 'variantenTabelle ruft verwaisteZeilen nicht');
        assert.ok(/const alt = z\.ohneMuster \|\| z\.verwaist/.test(t), 'verwaiste Zeile hat ein „+“');
    });
});

// FE-115 (Hausi 18.12.2026): unklare Play!-Zeile (Folie unbekannt) nur mit Bestand
function laufUnklar(werte) {
    const ctx = { sammlungWert: (sk, key) => (werte.s[key] || 0), boxWert: (x, key) => (werte.b[key] || 0) };
    vm.createContext(ctx);
    vm.runInContext(schneide('unklareAusblenden') + '; this.f = unklareAusblenden;', ctx);
    return ctx.f;
}
describe('FE-115 unklare Play!-Zeile', () => {
    const zeilen = () => [{ key: 'n' }, { key: 'stempel-play-pokemon', unklar: true }, { key: 'normal-stempel-player-rewards-program' }];
    it('ohne Bestand verschwindet sie', () => {
        const z = laufUnklar({ s: {}, b: {} })(zeilen(), {}, 'X');
        assert.deepStrictEqual(z.map((r) => r.key), ['n', 'normal-stempel-player-rewards-program']);
    });
    it('mit Bestand in Sammlung oder Box bleibt sie', () => {
        assert.strictEqual(laufUnklar({ s: { 'stempel-play-pokemon': 2 }, b: {} })(zeilen(), {}, 'X').length, 3);
        assert.strictEqual(laufUnklar({ s: {}, b: { 'stempel-play-pokemon': 1 } })(zeilen(), {}, 'X').length, 3);
    });
    it('die Tabelle ruft sie auf, die Zeile hat kein „+“', () => {
        const t = ohneKommentare(SRC);
        assert.ok(/unklareAusblenden\(zeilen, x, sk\);/.test(t));
        assert.ok(/const alt = z\.ohneMuster \|\| z\.verwaist \|\| z\.unklar( \|\| z\.ersatz)?;/.test(t));
        assert.ok(/unklar: !!meta\.unklar/.test(t), 'variantenZeilen liest unklar nicht');
    });
});
