/**
 * FE-109 (Hausi, 17.12.2026): Share-Filter in der Spielbox filterte auf nichts —
 * die Spielbox-Karten hatten keinen Share. Share = Anteil der Decklisten des
 * Archetyps mit der Karte; die Spielbox fuehrt den hoechsten Wert ueber alle
 * Boxen (und je Format). Funktionen werden ausgefuehrt.
 */
'use strict';
const { describe, it } = require('node:test');
const assert = require('node:assert/strict');
const L = require('../../js/archetyp-box.js');

const kk = (set, nr, n, extra) => Object.assign({ id: set + '-' + nr, name: 'Karte ' + nr, set, number: nr, gefordert: n, typ: 'Pokemon', refs: [] }, extra || {});
const E = (id, k) => ({ box: { id }, k });

describe('FE-109: hoechster Share ueber die Boxen', () => {
    it('groessteAnzahl traegt den hoechsten Share und je Format den hoechsten Wert', () => {
        const g = L.groessteAnzahl([
            E('a', kk('MEG', '1', 2, { anteil: 35, formate: { 'TEF-DLR': 20, 'TEF-30C': 60 } })),
            E('b', kk('MEG', '1', 4, { anteil: 92, formate: { 'TEF-DLR': 90 } })),
            E('c', kk('MEG', '1', 1))
        ]);
        assert.equal(g.length, 1);
        assert.equal(g[0].k.anteil, 92);
        assert.deepEqual(g[0].k.formate, { 'TEF-DLR': 90, 'TEF-30C': 60 });
        assert.equal(g[0].k.gefordert, 4);
    });
    it('ohne Share bleibt das Feld weg', () => {
        const g = L.groessteAnzahl([E('e', kk('SFA', '3', 2))]);
        assert.equal('anteil' in g[0].k, false);
    });
    it('der Abgleich schreibt Share in neue und bestehende Spielbox-Karten', () => {
        const ak = (l) => l.map((k) => ({ id: k.id, k, max: k.gefordert, boxen: 1 }));
        const erst = L.spielboxAbgleichen(ak([kk('MEG', '1', 2, { anteil: 40 })]), null, null, '2026-12-17').box;
        assert.equal(erst.karten[0].anteil, 40);
        const r = L.spielboxAbgleichen(ak([kk('MEG', '1', 2, { anteil: 75, formate: { 'TEF-DLR': 75 } })]), erst, null, '2026-12-18');
        assert.equal(r.box.karten[0].anteil, 75);
        assert.deepEqual(r.box.karten[0].formate, { 'TEF-DLR': 75 });
        assert.equal(r.geaendert, true);
    });
    it('der Share-Filter greift dann in der Spielbox', () => {
        assert.equal(L.filterPasst({ anteil: 75 }, { anteil: '70' }), true);
        assert.equal(L.filterPasst({ anteil: 40 }, { anteil: '70' }), false);
    });
});

describe('FE-110: Umzugshinweis mit Bild', () => {
    const fs = require('node:fs');
    const path = require('node:path');
    const Q = fs.readFileSync(path.join(__dirname, '../../js/archetyp-box.js'), 'utf8');
    const q = Q.replace(/\/\*[\s\S]*?\*\//g, '').replace(/(^|[^:])\/\/[^\n]*/g, '$1');
    it('das Ausschneiden laesst genug stehen', () => assert.ok(q.length > Q.length * 0.3));
    it('jede Karte im Hinweis mit Bild, Name, Druck und Ziel', () => {
        const i = q.indexOf('function umzugsBand(');
        const rumpf = q.slice(i, q.indexOf('function umziehen(', i));
        assert.match(rumpf, /class="abx-umzug-karte">' \+ \(bild \? '<img src="' \+ esc\(bild\)/);
        assert.match(rumpf, /esc\(tx\(ZIEL_CHIP\[u\.ziel\]/);
    });
});
