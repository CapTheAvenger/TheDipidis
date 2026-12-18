'use strict';
// FE-116 (Hausi 18.12.2026): Filter „Bestand“ in „Alle Boxen“ und Export der
// fehlenden Karten (Cardmarket-Wants, Bild) mit der Menge „zu kaufen“ (Variante A).
const assert = require('assert');
const fs = require('fs');
const path = require('path');
const vm = require('vm');
const { describe, it } = require('node:test');
const SRC = fs.readFileSync(path.join(__dirname, '../../js/archetyp-box.js'), 'utf8');
const FC = fs.readFileSync(path.join(__dirname, '../../js/firebase-collection.js'), 'utf8');
const ohneKommentare = (s) => s.replace(/\/\*[\s\S]*?\*\//g, '').replace(/(^|[^:])\/\/[^\n]*/g, '$1');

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
function fns() {
    const ctx = {};
    vm.createContext(ctx);
    vm.runInContext(['bestandWerte', 'bestandPasst', 'zuKaufen'].map((n) => schneide(SRC, n)).join('\n')
        + '; this.r = { bestandWerte, bestandPasst, zuKaufen };', ctx);
    return ctx.r;
}
const SB = { id: 'spielbox-auto' };
const BOX = { id: 'alakazam' };
const istSb = (b) => b === SB;
// Alolan Exeggutor 30C 2 (Hausis Daten 18.12.): Box 0/1, Spielbox 1/1, Sammlung 1
const exeggutor = { offen: 1, teile: [{ box: BOX, k: { status: 'fehlt' }, soll: 1, drin: 0, offen: 1 },
    { box: SB, k: { status: 'original' }, soll: 1, drin: 1, offen: 0 }] };
// Exeggcute 30C 1: Box 0/1, Spielbox 0/1, Sammlung 0
const exeggcute = { offen: 2, teile: [{ box: BOX, k: { status: 'fehlt' }, soll: 1, drin: 0, offen: 1 },
    { box: SB, k: { status: 'fehlt' }, soll: 1, drin: 0, offen: 1 }] };
// Bisasam MEG 1: Box 0/3, Spielbox 4/3, Sammlung 36
const bisasam = { offen: 3, teile: [{ box: BOX, k: { status: 'fehlt' }, soll: 3, drin: 0, offen: 3 },
    { box: SB, k: { status: 'original' }, soll: 3, drin: 4, offen: 0 }] };

describe('FE-116 Bestand-Filter', () => {
    it('die vier Wahlen treffen die richtigen Karten', () => {
        const r = fns();
        const a = r.bestandWerte(exeggutor, 1, istSb), b = r.bestandWerte(exeggcute, 0, istSb), c = r.bestandWerte(bisasam, 36, istSb);
        assert.deepStrictEqual(['grau', 'sb', 'offen', 'fertig'].map((w) => r.bestandPasst(a, w)), [false, false, true, false]);
        assert.deepStrictEqual(['grau', 'sb', 'offen', 'fertig'].map((w) => r.bestandPasst(b, w)), [true, true, true, false]);
        assert.deepStrictEqual(['grau', 'sb', 'offen', 'fertig'].map((w) => r.bestandPasst(c, w)), [false, false, true, false]);
        assert.strictEqual(r.bestandPasst(a, 'alle'), true);
        const voll = r.bestandWerte({ offen: 0, teile: [] }, 2, istSb);
        assert.strictEqual(r.bestandPasst(voll, 'fertig'), true);
    });
    it('nicht angemeldet (Bestand null) ist nicht „grau“', () => {
        const r = fns();
        assert.strictEqual(r.bestandPasst(r.bestandWerte(exeggcute, null, istSb), 'grau'), false);
    });
    it('Menge „zu kaufen“ = fehlt minus lose Sammlung (Variante A)', () => {
        const r = fns();
        assert.strictEqual(r.zuKaufen(r.bestandWerte(exeggcute, 0, istSb), 'offen'), 2);
        assert.strictEqual(r.zuKaufen(r.bestandWerte(exeggcute, 0, istSb), 'sb'), 1);
        assert.strictEqual(r.zuKaufen(r.bestandWerte(bisasam, 36, istSb), 'offen'), 0);   // 32 lose
        assert.strictEqual(r.zuKaufen(r.bestandWerte(exeggutor, 1, istSb), 'offen'), 1);  // die eine liegt schon in der Spielbox
    });
    it('Proxys zaehlen nicht als besessen', () => {
        const r = fns();
        const g = { offen: 1, teile: [{ box: BOX, k: { status: 'proxy' }, soll: 2, drin: 1, offen: 1 }] };
        assert.strictEqual(r.zuKaufen(r.bestandWerte(g, 1, istSb), 'offen'), 0);   // 1 echte lose Karte deckt den Bedarf
        assert.strictEqual(r.zuKaufen(r.bestandWerte(g, 0, istSb), 'offen'), 1);
    });
    it('Verdrahtung: Filterreihe, Filter im Zeichnen, Export ueber das Wunschlisten-Fenster', () => {
        const t = ohneKommentare(SRC), f = ohneKommentare(FC);
        assert.ok(t.length > SRC.length * 0.3 && f.length > FC.length * 0.3, 'das Ausschneiden hat zu viel entfernt');
        assert.ok(/knopf\('bestand', w,/.test(t), 'keine Filterreihe Bestand');
        assert.ok(/bestandPasst\(x && x\.w, ansicht\.bestand\)/.test(t), 'der Filter wird nicht angewandt');
        assert.ok(/zuKaufen\(x\.w, ansicht\.bestand\)/.test(t), 'der Export nimmt nicht die Menge „zu kaufen“');
        assert.ok(/window\.cardmarketWantsOeffnen\(bestandListe\.map/.test(t), 'Cardmarket nutzt nicht das vorhandene Fenster');
        assert.ok(/return cardmarketWantsOeffnen\(eintraege\);/.test(f), 'die Wunschliste geht nicht mehr ueber dasselbe Fenster');
        assert.ok(/window\.DsBildvorschau\.zeige\(c,/.test(t), 'das Bild wird nicht erst gezeigt');
    });
});
