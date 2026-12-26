/**
 * DA-100 (26.12.2026): "Slowking Mega Kangaskhan" und "Mega Kangaskhan
 * Slowking" sind ein Deck. Die Auswahl der Japan-Ansicht nannte 152 Listen,
 * die Karten darunter stammten aus 38 — der Aufloeser gab nur den einen
 * Schreibweg zurueck. Betroffen waren 28 Decks.
 */
'use strict';
const { describe, it } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const WURZEL = path.join(__dirname, '..', '..');
const CITY = fs.readFileSync(path.join(WURZEL, 'js', 'app-city-league.js'), 'utf8');
const AUSWAHL = fs.readFileSync(path.join(WURZEL, 'js', 'app-core.js'), 'utf8');
const UTILS = fs.readFileSync(path.join(WURZEL, 'js', 'app-utils.js'), 'utf8');

function schneide(quelle, name) {
    const start = quelle.search(new RegExp('^ *function ' + name + '\\(', 'm'));
    assert.ok(start >= 0, name + ' nicht gefunden');
    let tiefe = 0;
    for (let i = quelle.indexOf('{', quelle.indexOf(')', start)); i < quelle.length; i++) {
        if (quelle[i] === '{') tiefe++;
        if (quelle[i] === '}' && --tiefe === 0) return quelle.slice(start, i + 1);
    }
    throw new Error(name + ' hat kein Ende');
}

function umgebung(zeilen = []) {
    const ctx = {
        window: { cityLeagueArchetypesData: zeilen, zahlLokal: (z, n) => z.toFixed(n).replace('.', ',') },
        devLog() {}, console,
    };
    vm.createContext(ctx);
    vm.runInContext([
        ...['_normalizeArchetypeForMatch', '_normalizeArchetypeNoMega', '_resolveArchetypeNames',
            'getFilteredCityLeagueArchetypesData', 'getCityLeagueArchetypeStats'].map(n => schneide(CITY, n)),
        schneide(AUSWAHL, 'parseArchetypeSelection'),
        ...['archetypSchreibwegSchluessel', 'legeSchreibwegeZusammen'].map(n => schneide(UTILS, n)),
        'this.R = _resolveArchetypeNames; this.S = getCityLeagueArchetypeStats;',
    ].join('\n'), ctx);
    return ctx;
}
const gleich = (ist, soll) => assert.deepEqual([...ist].sort(), [...soll].sort());

function namen(datei) {
    const zeilen = fs.readFileSync(path.join(WURZEL, 'data', datei), 'utf8').replace(/^\uFEFF/, '').split(/\r?\n/);
    const trenner = zeilen[0].includes(';') ? ';' : ',';
    const spalte = zeilen[0].split(trenner).findIndex(s => s.replace(/"/g, '') === 'archetype');
    return zeilen.slice(1).map(z => (z.split(trenner)[spalte] || '').replace(/"/g, '').trim()).filter(Boolean);
}

describe('DA-100: beide Wortreihenfolgen eines Decks zaehlen', () => {
    it('ein exakter Treffer laesst den zweiten Schreibweg nicht mehr weg', () => {
        const { R } = umgebung();
        const daten = new Set(['Slowking Mega Kangaskhan', 'Mega Kangaskhan Slowking', 'Slowking']);
        gleich(R(['Mega Kangaskhan Slowking'], daten), ['Slowking Mega Kangaskhan', 'Mega Kangaskhan Slowking']);
        gleich(R(['Slowking'], daten), ['Slowking']);
    });

    it('verschiedene Decks bleiben verschieden', () => {
        const { R } = umgebung();
        const daten = new Set(['Mega Greninja Dudunsparce', 'Greninja Dudunsparce', 'Greninja']);
        gleich(R(['Dudunsparce Mega Greninja'], daten), ['Mega Greninja Dudunsparce']);
        gleich(R(['Greninja'], daten), ['Greninja']);
    });

    it('ohne Treffer bleibt der Name, wie er ist', () => {
        gleich(umgebung().R(['Gibt Es Nicht'], new Set(['Slowking'])), ['Gibt Es Nicht']);
    });

    it('die Deckzahl der Ansicht zaehlt beide Schreibwege', () => {
        const { S } = umgebung([
            { archetype: 'Metagross Mega Lucario-Z', placement: '1' },
            { archetype: 'Metagross Mega Lucario-Z', placement: '3' },
            { archetype: 'Mega Lucario-Z Metagross', placement: '5' },
            { archetype: 'Mega Lucario-Z', placement: '9' },
        ]);
        const erg = S('Metagross Mega Lucario-Z');
        assert.equal(erg.decksCount, 3);
        assert.equal(erg.avgPlacement, '3,00');
    });

    it('in den echten Dateien geht kein Schreibweg der Kartendatei verloren', () => {
        const { R, archetypSchreibwegSchluessel: k } = umgebung();
        const karten = new Set(namen('city_league_analysis.csv'));
        assert.ok(karten.size > 20, 'die Kartendatei wurde nicht gelesen');
        const fehlt = [];
        for (const deck of new Set(namen('city_league_archetypes.csv'))) {
            const soll = [...karten].filter(n => k(n) === k(deck));
            const ist = new Set(R([deck], karten));
            soll.filter(n => !ist.has(n)).forEach(n => fehlt.push(deck + ' ohne ' + n));
        }
        assert.deepEqual(fehlt, []);
    });

    it('die Auswahl legt zwei Schreibwege zu einem Eintrag mit der Summe zusammen', () => {
        const f = schneide(CITY, 'populateCityLeagueDeckSelect');
        assert.match(f, /legeSchreibwegeZusammen\(Array\.from\(archetypeMap\.values\(\)\)/);
        const { legeSchreibwegeZusammen } = umgebung();
        const erg = legeSchreibwegeZusammen(
            [{ name: 'Metagross Mega Lucario-Z', deckCount: 267 }, { name: 'Mega Lucario-Z Metagross', deckCount: 34 }],
            d => d.deckCount, (z, q) => { z.deckCount += q.deckCount; });
        assert.equal(Array.from(erg.zeilen, z => z.name + ':' + z.deckCount).join('|'), 'Metagross Mega Lucario-Z:301');
    });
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
