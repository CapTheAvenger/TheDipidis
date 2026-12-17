'use strict';
// FE-111 (Hausi 17.12.2026): Wunschlisten-Zaehler „+ Sammlung n/4“ zaehlt
// Normal, Reverse und jede Variante (Olini DRI 21 mit einer Reverse zeigte 0/4).
const assert = require('assert');
const fs = require('fs');
const path = require('path');
const vm = require('vm');
const { describe, it } = require('node:test');
const SRC = fs.readFileSync(path.join(__dirname, '../../js/firebase-collection.js'), 'utf8');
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

describe('FE-111 sammlungGesamt', () => {
    it('zaehlt Normal, Reverse und Varianten zusammen', () => {
        const id = 'Smoliv|DRI|21';
        const ctx = { window: {
            userCollectionCounts: new Map([['X|A|1', 2]]),
            userCollectionReverseCounts: new Map([[id, 1]]),
            userCollectionVariantCounts: new Map([[id, { 'reverse-pokeball': 2, 'stempel-play-pokemon': 1 }]])
        }, Map };
        vm.createContext(ctx);
        vm.runInContext(schneide('sammlungGesamt') + '; this.f = sammlungGesamt;', ctx);
        assert.strictEqual(ctx.f(id), 4);
        assert.strictEqual(ctx.f('X|A|1'), 2);
        assert.strictEqual(ctx.f('fehlt|A|9'), 0);
    });
    it('die Wunschliste liest den Gesamtbestand', () => {
        const t = ohneKommentare(SRC);
        assert.ok(t.length > SRC.length * 0.3, 'das Ausschneiden hat zu viel entfernt');
        assert.ok(/const ownedCount = sammlungGesamt\(cardId\);[\s\S]{0,600}const maxCopies/.test(t),
            'Wunschliste zaehlt nicht den Gesamtbestand');
    });
});
