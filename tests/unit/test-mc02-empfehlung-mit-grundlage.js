'use strict';
// MC-02 (22.12.2026): jede Empfehlung hat mindestens DAY2_MIN_ANKER Ankerspieler.
const { test } = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const path = require('path');
const vm = require('vm');

const wurzel = path.join(__dirname, '..', '..');
const js = fs.readFileSync(path.join(wurzel, 'js/app-meta-call.js'), 'utf8');

function schneide(name) {
    const a = js.indexOf(`function ${name}(`);
    assert.ok(a >= 0, `${name} fehlt`);
    let t = 0;
    for (let i = js.indexOf('{', js.indexOf(')', a)); i < js.length; i++) {
        if (js[i] === '{') t++;
        if (js[i] === '}' && --t === 0) return js.slice(a, i + 1);
    }
    throw new Error('Ende nicht gefunden');
}
const konst = (n) => Number(js.match(new RegExp(`const ${n} = (\\d+);`))[1]);

function baue(anteile, quoten) {
    const k = { _majorSharesByDeck: anteile, _labsDay2ConvByDeck: quoten, Map, Object };
    vm.createContext(k);
    vm.runInContext(`const DAY2_SCHRUMPFUNG_K=${konst('DAY2_SCHRUMPFUNG_K')};`
        + `const DAY2_MIN_ANKER=${konst('DAY2_MIN_ANKER')};`
        + schneide('_day2Schrumpfung') + schneide('_empfehlbar')
        + ';this.s=_day2Schrumpfung;this.e=_empfehlbar;', k);
    return k;
}

test('ein Deck mit drei Ankerspielern wird nicht empfohlen, eins an der Schwelle schon', () => {
    const min = konst('DAY2_MIN_ANKER');
    const m = (n) => [{ tid: 't1', day1Players: n }];
    const q = (c) => ({ samples: [{ tid: 't1', conv: c }] });
    const k = baue({ gross: m(400), rand: m(min), duenn: m(3) },
        { gross: q(0.2), rand: q(0.2), duenn: q(1) });
    const cache = k.s();
    const liste = ['duenn', 'gross', 'rand'].map((name) => ({ name, day2Gemessen: cache.has(name) }));
    assert.deepStrictEqual([...k.e(liste, cache)].map((e) => e.name), ['gross', 'rand']);
});

test('ohne jeden Anker bleibt die Simulation die Grundlage', () => {
    const k = baue({}, {});
    const cache = k.s();
    assert.strictEqual(cache.size, 0);
    assert.strictEqual(k.e([{ name: 'a', day2Gemessen: false }], cache).length, 1);
});

test('die Empfehlungsliste laeuft durch den Filter, BEVOR sie aufgefuellt wird', () => {
    const code = js.replace(/\/\*[\s\S]*?\*\//g, '').replace(/(^|[^:])\/\/[^\n]*/g, '$1');
    assert.ok(code.length > js.length * 0.3);
    assert.match(code, /const day2Eval = _empfehlbar\(/);
});

test('data/deckempfehlung.json: jede Zeile der Anzeigeliste ist belegt', () => {
    const d = JSON.parse(fs.readFileSync(path.join(wurzel, 'data/deckempfehlung.json'), 'utf8'));
    const py = fs.readFileSync(path.join(wurzel, 'scripts/build_deckempfehlung.py'), 'utf8');
    const min = Number(py.match(/^MIN_ANZEIGE\s*=\s*(\d+)/m)[1]);
    assert.strictEqual(min, konst('DAY2_MIN_ANKER'));
    const duenn = (d.rangliste || []).filter((e) => e.ankerspieler < min).map((e) => e.deck);
    assert.deepStrictEqual(duenn, []);
});
