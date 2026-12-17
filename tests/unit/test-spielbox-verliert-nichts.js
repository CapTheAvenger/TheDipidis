/**
 * Notfall 17.12.2026: in Hausis Spielbox waren gepackte Karten wieder „0 drin“.
 * Ursache: die Spielbox wurde abgeglichen, bevor das Turnier-Manifest geladen
 * war (keine Box „gespielt“, Liste zu kurz); Karten fielen heraus und kamen
 * spaeter leer zurueck. Zwei Sicherungen: kein Abgleich ohne Manifest, und
 * eine Karte mit Prints oder Status faellt beim Abgleich nie heraus.
 */
'use strict';
const { describe, it } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const L = require('../../js/archetyp-box.js');

const kk = (set, nr, n) => ({ id: set + '-' + nr, name: 'Karte ' + nr, set, number: nr, gefordert: n, typ: 'Item', refs: [] });
const ak = (l) => l.map((k) => ({ id: k.id, k, max: k.gefordert, boxen: 1 }));

describe('Spielbox: gepackte Karten fallen beim Abgleich nie heraus', () => {
    const erst = () => {
        const b = L.spielboxAbgleichen(ak([kk('TEF', '3', 4), kk('MEG', '12', 2), kk('OBF', '1', 2), kk('POR', '10', 1)]), null, null, '2026-12-17').box;
        b.karten[1].status = 'original';
        b.karten[1].drucke = [{ id: 'MEG-12', set: 'MEG', number: '12', n: 2 }];
        b.karten[3].status = 'proxy';
        return b;
    };
    it('Prints und Status bleiben, auch wenn die Liste einmal kuerzer ist', () => {
        const r = L.spielboxAbgleichen(ak([kk('TEF', '3', 4)]), erst(), null, '2026-12-17');
        const mega = r.box.karten.find((k) => k.id === 'MEG-12');
        assert.ok(mega, 'MEG 12 ist herausgefallen');
        assert.deepEqual(mega.drucke.map((d) => d.id + ':' + d.n), ['MEG-12:2']);
        assert.equal(mega.inDaten, false);
        assert.ok(r.box.karten.some((k) => k.id === 'POR-10'), 'Proxy-Karte ist herausgefallen');
        assert.deepEqual(r.raus.map((k) => k.id), ['OBF-1']);
    });
    it('kommt die Karte zurueck in die Liste, ist sie wieder normal', () => {
        const zwischen = L.spielboxAbgleichen(ak([kk('TEF', '3', 4)]), erst(), null, '2026-12-17').box;
        const r = L.spielboxAbgleichen(ak([kk('TEF', '3', 4), kk('MEG', '12', 2)]), zwischen, null, '2026-12-17');
        const mega = r.box.karten.find((k) => k.id === 'MEG-12');
        assert.equal(mega.inDaten, true);
        assert.equal(mega.drucke[0].n, 2);
    });
});

describe('Spielbox: kein Abgleich ohne Turnier-Manifest', () => {
    const ohneKommentare = (s) => s.replace(/\/\*[\s\S]*?\*\//g, '').replace(/(^|[^:])\/\/[^\n]*/g, '$1');
    const Q = fs.readFileSync(path.join(__dirname, '../../js/archetyp-box.js'), 'utf8');
    const q = ohneKommentare(Q);
    it('das Ausschneiden laesst genug stehen', () => assert.ok(q.length > Q.length * 0.3));
    it('beide Bereitsteller kehren ohne Manifest um', () => {
        for (const f of ['spielboxBereitstellen', 'rotiertBereitstellen']) {
            const i = q.indexOf('function ' + f + '(');
            const rumpf = q.slice(i, q.indexOf('spielboxAbgleichen(', i));
            assert.match(rumpf, /if \(!manifestDaten\) return null;/, f);
        }
    });
});
