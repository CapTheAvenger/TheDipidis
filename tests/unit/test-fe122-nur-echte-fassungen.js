'use strict';
// FE-122 (Hausi 18.12.2026, SVP 181 zeigte „Normal · kein Preis“): eine Karte zeigt nur
// die Fassungen, die es laut data/kartenvarianten gibt. Die Ersatzzeile „Normal“ einer
// Karte ohne Grundfassung erscheint nur, solange Bestand darauf liegt (dann „(alt)“).
// Ausgefuehrt mit den echten Funktionen und den echten Variantendaten.
const assert = require('assert');
const fs = require('fs');
const path = require('path');
const vm = require('vm');
const { describe, it } = require('node:test');
const SRC = fs.readFileSync(path.join(__dirname, '../../js/archetyp-box.js'), 'utf8');
const SVP = JSON.parse(fs.readFileSync(path.join(__dirname, '../../data/kartenvarianten/SVP.json'), 'utf8'));
const TWM = JSON.parse(fs.readFileSync(path.join(__dirname, '../../data/kartenvarianten/TWM.json'), 'utf8'));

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

function zeilenFuer(daten, besitzN, boxN) {
    const ctx = {
        window: {}, Map, Set,
        nullBis: (v) => Math.max(0, Number(v) || 0),
        variantenName: (k) => k,
        sammlungWert: (sk, key) => (key === 'n' ? besitzN : 0),
        boxWert: (x, key) => (key === 'n' ? boxN : 0)
    };
    vm.createContext(ctx);
    vm.runInContext([schneide('variantenZeilen'), schneide('ersatzAusblenden'),
        'this.f = function (d) { return ersatzAusblenden(variantenZeilen(d, true, { r: 0 }, true), {}, "K|S|1", true); };'].join('\n'), ctx);
    return ctx.f(daten);
}

describe('FE-122: nur verfuegbare Fassungen', () => {
    it('SVP 181 zeigt nur die beiden Stempelfassungen, kein „Normal“', () => {
        const z = zeilenFuer(SVP['181'], 0, 0);
        assert.ok(z.length >= 1);
        assert.ok(!z.some((r) => r.key === 'n'), 'Ersatzzeile Normal steht noch da: ' + z.map((r) => r.name).join(', '));
        assert.deepStrictEqual(z.map((r) => r.key).join(','), SVP['181'].map((e) => e[0]).join(','));
    });
    it('eine Karte nur in Gold (TWM 221) zeigt nur Gold', () => {
        assert.deepStrictEqual(zeilenFuer(TWM['221'], 0, 0).map((r) => r.key).join(','), 'holo-gold');
    });
    it('liegt schon Bestand auf „Normal“, bleibt die Zeile als (alt) zum Umbuchen', () => {
        for (const [s, b] of [[1, 0], [0, 2]]) {
            const z = zeilenFuer(TWM['221'], s, b);
            const n = z.find((r) => r.key === 'n');
            assert.ok(n && n.ersatz && /\(alt\)$/.test(n.name), 'Bestand ' + s + '/' + b + ' unsichtbar');
        }
    });
    it('Karten mit echter Grundfassung behalten ihre Normal-Zeile', () => {
        const z = zeilenFuer([['normal', 0.03], ['reverse', 0.12]], 0, 0);
        assert.deepStrictEqual(z.map((r) => r.key).join(','), 'n,r');
        assert.ok(!z[0].ersatz);
    });
    it('variantenTabelle ruft das Ausblenden auf', () => {
        const t = schneide('variantenTabelle').replace(/\/\*[\s\S]*?\*\//g, '').replace(/(^|[^:])\/\/[^\n]*/g, '$1');
        assert.ok(/ersatzAusblenden\(zeilen, x, sk, deutsch\);/.test(t));
    });
    it('nur eine Fassung ohne eigenen Preis: der Trendpreis der Karte ist ihr Preis; bei mehreren bleibt es „kein Preis“', () => {
        const ctx = { nullBis: (v) => Math.max(0, Number(v) || 0), variantenName: (k) => k };
        vm.createContext(ctx);
        vm.runInContext([schneide('variantenZeilen'), schneide('einzigerPreis'),
            'this.f = function (d, p) { const z = variantenZeilen(d, true, { r: 0 }, true); einzigerPreis(z, d, p); return z.map(function (x) { return x.preis; }).join(); };'].join('\n'), ctx);
        assert.equal(ctx.f([['holo', null]], { trend: 6.91 }), '6.91');
        assert.equal(ctx.f([['holo', 2.5]], { trend: 6.91 }), '2.5', 'der eigene Preis geht vor');
        assert.equal(ctx.f([['normal', null], ['reverse', null]], { trend: 6.91 }), ',');
        assert.ok(!ctx.f([['holo-gold', null]], { trend: 6.91 }).includes('6.91'), 'nicht auf die Ersatzzeile');
        assert.equal(ctx.f([['holo', null]], null), '');
        assert.match(schneide('variantenTabelle'), /einzigerPreis\(zeilen, daten, p\)/);
    });
});
