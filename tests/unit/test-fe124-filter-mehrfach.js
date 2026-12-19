'use strict';
// FE-124 (Hausi 19.12.2026): Filter der Archetyp-Boxen einklappbar; Kartenart, Regulation Mark
// und Typ als Mehrfachauswahl („alles mit G und ohne Marke“). Ausgefuehrt mit der echten Logik.
const assert = require('assert');
const fs = require('fs');
const path = require('path');
const { describe, it } = require('node:test');
const L = require('../../js/archetyp-box.js');
const SRC = fs.readFileSync(path.join(__dirname, '../../js/archetyp-box.js'), 'utf8');
const ohneKommentare = (s) => s.replace(/\/\*[\s\S]*?\*\//g, '').replace(/(^|[^:])\/\/[^\n]*/g, '$1');

const KARTEN = [
    { k: { id: 'P-G', typ: 'Pokemon' }, element: 'Fire', marken: ['G'] },
    { k: { id: 'P-H', typ: 'Pokemon' }, element: 'Water', marken: ['H'] },
    { k: { id: 'P-0', typ: 'Pokemon' }, element: 'Fire', marken: [] },
    { k: { id: 'S-G', typ: 'Supporter' }, element: '', marken: ['G'] },
    { k: { id: 'I-I', typ: 'Item' }, element: '', marken: ['I'] }
];
const ids = (f) => KARTEN.filter((e) => L.filterPasst(e.k, f, e.element, () => e.marken)).map((e) => e.k.id).join(',');

describe('FE-124: Mehrfachauswahl', () => {
    it('Regulation Mark G und Ohne Marke zusammen', () => {
        assert.strictEqual(ids({ marke: 'G,keine' }), 'P-G,P-0,S-G');
        assert.strictEqual(ids({ marke: 'G' }), 'P-G,S-G');
        assert.strictEqual(ids({ marke: 'alle' }), 'P-G,P-H,P-0,S-G,I-I');
    });
    it('Kartenart Pokémon und Supporter zusammen', () => {
        assert.strictEqual(ids({ art: 'Pokemon,Supporter' }), 'P-G,P-H,P-0,S-G');
    });
    it('Typ gilt nur fuer Pokémon, auch neben Supporter', () => {
        assert.strictEqual(ids({ art: 'Pokemon,Supporter', element: 'Fire' }), 'P-G,P-0,S-G');
        assert.strictEqual(ids({ art: 'Pokemon', element: 'Fire,Water' }), 'P-G,P-H,P-0');
        assert.strictEqual(ids({ art: 'Item', element: 'Fire' }), 'I-I');
    });
    it('alte Einzelwerte aus dem Speicher gelten weiter', () => {
        assert.strictEqual(ids({ art: 'Pokemon', element: 'Water', marke: 'H' }), 'P-H');
    });
    it('Umschalten: zweiter Klick nimmt heraus, leer und „Alle“ heissen alle', () => {
        assert.strictEqual(L.mehrfachUmschalten('alle', 'G'), 'G');
        assert.strictEqual(L.mehrfachUmschalten('G', 'keine'), 'G,keine');
        assert.strictEqual(L.mehrfachUmschalten('G,keine', 'G'), 'keine');
        assert.strictEqual(L.mehrfachUmschalten('keine', 'keine'), 'alle');
        assert.strictEqual(L.mehrfachUmschalten('G,keine', 'alle'), 'alle');
    });
});

describe('FE-124: Einklappen', () => {
    const t = ohneKommentare(SRC);
    it('das Ausschneiden laesst genug stehen', () => assert.ok(t.length > SRC.length * 0.3));
    it('eingeklappt nur Suche und Zusammenfassung, sonst alle Reihen', () => {
        assert.ok(/const inhalt = zu \? sucheMitKnopf \+ zusammenfassung : sucheMitKnopf \+ rest;/.test(t));
        assert.ok(/ansicht\.zu = !ansicht\.zu;\s*try \{ localStorage\.setItem\(ANSICHT_SCHLUESSEL/.test(t), 'Zustand wird gemerkt');
        assert.ok(/filterKlappen: filterKlappen/.test(t));
    });
    it('der Klappknopf steht in der Suchzeile, genau einmal', () => {
        assert.strictEqual((t.match(/\+ '__KLAPPKNOPF__'/g) || []).length, 1);
        assert.strictEqual((t.match(/abx-klapp-knopf/g) || []).length, 1);
    });
});
