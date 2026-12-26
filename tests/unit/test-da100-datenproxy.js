'use strict';
/* DA-100, Abnahme 26.12.2026. Gesetzte Zeilen, keine Dateien aus data/. */
const { describe, it } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const WURZEL = path.join(__dirname, '..', '..');
const gleich = (ist, soll) => assert.deepEqual([...ist].sort(), [...soll].sort());

describe('DA-100: der Daten-Proxy kennt beide Schreibwege', () => {
    // Abnahme 26.12.: auf der Seite liest der Aufloeser durch den Daten-Proxy, und der
    // gab nach der Auswahl nur die Zeilen mit GENAU diesem Namen her (52 statt 198 Listen).
    it('auch durch den Daten-Proxy kommen beide Schreibwege an', () => {
        const zeilen = [];
        for (let i = 0; i < 12000; i++) zeilen.push({ archetype: ['Slowking Mega Kangaskhan', 'Mega Kangaskhan Slowking', 'Dragapult'][i % 3] });
        const spaeter = [];
        const ctx = {
            console: { log() {}, warn() {} }, performance, Promise, Map, Set, URL, setTimeout: (f) => { spaeter.push(f); return 0; },
            fetch: async () => { throw new Error('kein Netz'); }, location: { href: 'http://x/' },
            document: { readyState: 'complete', addEventListener() {} }, addEventListener() {}, cityLeagueAnalysisData: zeilen,
        };
        ctx.window = ctx;
        vm.createContext(ctx);
        vm.runInContext(fs.readFileSync(path.join(WURZEL, 'js', 'csv-cache-interceptor.js'), 'utf8'), ctx);
        spaeter.splice(0).forEach(f => f());
        ctx.currentCityLeagueArchetype = 'Mega Kangaskhan Slowking';
        const gesehen = new Set();
        ctx.cityLeagueAnalysisData.forEach(r => gesehen.add(r.archetype));
        gleich(gesehen, ['Slowking Mega Kangaskhan', 'Mega Kangaskhan Slowking']);
        assert.equal(ctx.cityLeagueAnalysisData.filter(() => true).length, 8000, 'der Proxy grenzt weiter auf das Deck ein');
    });
});
