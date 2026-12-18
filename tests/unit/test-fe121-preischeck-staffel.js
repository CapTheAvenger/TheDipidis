'use strict';
// FE-121 (Hausi 18.12.2026): Preis Check in der Tauschliste staffelt nach dem eigenen Preis —
// unter 3 € nie, 3 bis unter 10 € ab 20 % Abstand zum Markt, ab 10 € ab 10 %.
// Der Test fuehrt die echte Pille aus (Funktionen aus der Datei geschnitten).
const assert = require('assert');
const fs = require('fs');
const path = require('path');
const vm = require('vm');
const { describe, it } = require('node:test');
const FC = fs.readFileSync(path.join(__dirname, '../../js/firebase-collection.js'), 'utf8');
const UT = fs.readFileSync(path.join(__dirname, '../../js/app-utils.js'), 'utf8');

function schneide(src, name) {
    const start = src.indexOf('function ' + name + '(');
    assert.ok(start >= 0, name + ' fehlt');
    let i = src.indexOf('{', start), tiefe = 0;
    for (; i < src.length; i++) {
        if (src[i] === '{') tiefe++;
        else if (src[i] === '}' && --tiefe === 0) break;
    }
    return src.slice(start, i + 1);
}

const ctx = { window: {}, t: (k) => k, escapeHtml: (s) => String(s), TRADELIST_NOTIFY_THRESHOLD_PCT: 10 };
vm.createContext(ctx);
vm.runInContext([schneide(UT, 'parseLocaleNumber'), 'window.parseLocaleNumber = parseLocaleNumber;',
    schneide(FC, '_parsePriceNum'), schneide(FC, 'preisCheckSchwelle'), schneide(FC, 'preisCheckNoetig'), schneide(FC, 'buildTradelistUnderpricedPill')].join('\n'), ctx);
const pille = (markt, eigen) => ctx.buildTradelistUnderpricedPill(markt, eigen) !== '';

describe('FE-121: Preis Check staffelt nach dem eigenen Preis', () => {
    it('unter 3 €: nur ab 5 € Markt UND mindestens doppelt so viel (FE-122)', () => {
        assert.strictEqual(pille('3,34', '2,00'), false);   // Chespin: unter 5 €
        assert.strictEqual(pille('0,55', '0,30'), false);
        assert.strictEqual(pille('4,99', '0,50'), false);   // knapp unter 5 €
        assert.strictEqual(pille('5,00', '0,50'), true);
        assert.strictEqual(pille('5,50', '2,90'), false);   // ab 5 €, aber nicht doppelt
        assert.strictEqual(pille('5,80', '2,90'), true);    // genau doppelt
        assert.strictEqual(pille('20,00', '2,00'), true);
    });
    it('3 bis unter 10 €: ab 20 %', () => {
        assert.strictEqual(pille('3,59', '3,00'), false);   // 19,7 %
        assert.strictEqual(pille('3,60', '3,00'), true);    // 20 %
        assert.strictEqual(pille('8,30', '7,00'), false);   // Sprigatito-Fall, 18,6 %
        assert.strictEqual(pille('11,99', '9,99'), true);
    });
    it('ab 10 €: ab 10 %', () => {
        assert.strictEqual(pille('10,99', '10,00'), false);
        assert.strictEqual(pille('11,00', '10,00'), true);
        assert.strictEqual(pille('9,87', '10,00'), false);  // Markt unter dem eigenen Preis
    });
    it('ohne Marktpreis keine Pille', () => {
        assert.strictEqual(pille(null, '5,00'), false);
    });
});
