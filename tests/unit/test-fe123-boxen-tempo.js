'use strict';
// FE-123 (Hausi 19.12.2026: „alle Boxen aktualisieren“ nach 5 Minuten erst bei 11 von 87):
// seit FE-118 fragt jede Turnierzeile, ob die Kartendatenbank geladen ist. Object.keys() ueber
// ~35.000 Karten kostete je Frage ~0,5 ms. Die Antwort wird je Objekt gemerkt — dieser Test
// zaehlt, wie oft die Schluessel wirklich gelesen werden.
const assert = require('assert');
const fs = require('fs');
const path = require('path');
const vm = require('vm');
const { describe, it } = require('node:test');
const UT = fs.readFileSync(path.join(__dirname, '../../js/app-utils.js'), 'utf8');

function schneideMitMerker() {
    const start = UT.indexOf('let _kartenIndexGeprueft');
    assert.ok(start >= 0, 'Merker fehlt');
    const f = UT.indexOf('function kartenIndexGeladen(', start);
    let i = UT.indexOf('{', f), tiefe = 0;
    for (; i < UT.length; i++) {
        if (UT[i] === '{') tiefe++;
        else if (UT[i] === '}' && --tiefe === 0) break;
    }
    return UT.slice(start, i + 1);
}

describe('FE-123: Kartenindex-Pruefung kostet nicht je Zeile', () => {
    it('10.000 Fragen lesen die Schluessel hoechstens einmal', () => {
        let gelesen = 0;
        const karten = new Proxy({ 'PAF-7': {}, 'OBF-26': {} }, { ownKeys(t) { gelesen++; return Reflect.ownKeys(t); } });
        const ctx = { cardsBySetNumberMap: karten, window: {} };
        vm.createContext(ctx);
        vm.runInContext(schneideMitMerker() + '; this.f = kartenIndexGeladen;', ctx);
        for (let i = 0; i < 10000; i++) assert.strictEqual(ctx.f(), true);
        assert.ok(gelesen <= 1, 'Schluessel ' + gelesen + '-mal gelesen');
    });
    it('leer heisst nicht geladen, ein neues gefuelltes Objekt wird erkannt', () => {
        const ctx = { cardsBySetNumberMap: {}, window: {} };
        vm.createContext(ctx);
        vm.runInContext(schneideMitMerker() + '; this.f = kartenIndexGeladen; this.setze = (m) => { cardsBySetNumberMap = m; };', ctx);
        vm.runInContext('var cardsBySetNumberMap = cardsBySetNumberMap;', ctx);
        assert.strictEqual(ctx.f(), false);
        ctx.cardsBySetNumberMap = { 'SVP-1': {} };
        assert.strictEqual(ctx.f(), true);
        ctx.cardsBySetNumberMap = null;
        assert.strictEqual(ctx.f(), false);
    });
    it('beide Aufrufer nutzen die Pruefung', () => {
        const ohne = UT.replace(/\/\*[\s\S]*?\*\//g, '').replace(/(^|[^:])\/\/[^\n]*/g, '$1');
        assert.ok(ohne.length > UT.length * 0.3);
        assert.ok(/const dbDa = kartenIndexGeladen\(\);/.test(ohne));
        assert.ok(/function getInternationalPrintsForCard\(set, number\) \{\s*if \(!kartenIndexGeladen\(\)\)/.test(ohne));
    });
});
