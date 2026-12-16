/**
 * FE-99 (Hausi, 16.12.2026): zweite automatische Spielbox „Spielbox Rotiert“.
 * Quelle: ALLE Boxen ausser den Spielboxen; aufgenommen wird nur, was im
 * aktuellen Standard ausdruecklich NICHT legal ist (legal === false).
 * Die Funktionen werden ausgefuehrt, nicht ihr Quelltext gelesen.
 */
'use strict';
const { describe, it } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const L = require('../../js/archetyp-box.js');

const QUELLE = fs.readFileSync(path.join(__dirname, '../../js/archetyp-box.js'), 'utf8');
const ohneKommentare = (s) => s.replace(/\/\*[\s\S]*?\*\//g, '').replace(/(^|[^:])\/\/[^\n]*/g, '$1');

const kk = (set, nr, n) => ({ id: set + '-' + nr, name: 'Karte ' + nr, set: set, number: nr, gefordert: n, typ: 'Item', refs: [] });
const box = (id, extra) => Object.assign({ id: id, name: id, karten: [] }, extra || {});
const E = (b, k) => ({ box: b, k: k });
const legalTabelle = { 'TEF-1': true, 'SVI-25': false, 'PAL-7': false, 'XXX-1': null };
const kontext = { legalBekannt: true, legal: (k) => legalTabelle[k.id] };

describe('FE-99: rotierteEintraege', () => {
    const archA = box('a', { stufe: 'gespielt' });
    const archB = box('b', { stufe: 'rotiert' });
    const spiel = box(L.SPIELBOX_AUTO_ID || 'spielbox-auto', { spielbox: true, spielboxAuto: true });
    const eintraege = [
        E(archA, kk('TEF', '1', 4)),   // legal -> nicht drin
        E(archA, kk('SVI', '25', 2)),  // rotiert -> drin
        E(archB, kk('PAL', '7', 3)),   // rotiert, aus rotierter Box -> drin
        E(archB, kk('XXX', '1', 1)),   // unbekannt -> nicht drin
        E(spiel, kk('SVI', '25', 2)),  // aus einer Spielbox -> nicht drin
    ];

    it('nimmt nur legal === false, aus allen Boxen, ohne Spielboxen', () => {
        const r = L.rotierteEintraege(eintraege, kontext);
        assert.deepEqual(r.eintraege.map((e) => e.box.id + ':' + e.k.id), ['a:SVI-25', 'b:PAL-7']);
        assert.equal(r.boxen, 2);
    });
    it('ohne bekannte Legalitaet bleibt die Liste leer (kein Raten)', () => {
        assert.equal(L.rotierteEintraege(eintraege, { legalBekannt: false, legal: kontext.legal }).eintraege.length, 0);
        assert.equal(L.rotierteEintraege(eintraege, null).eintraege.length, 0);
    });
});

describe('FE-99: Abgleich legt die Rot-Box mit eigener Id an', () => {
    const ak = (liste) => liste.map((k) => ({ id: k.id, k: k, max: k.gefordert, boxen: 1 }));
    it('Id und Name kommen aus opt, die Box ist eine Auto-Spielbox', () => {
        const r = L.spielboxAbgleichen(ak([kk('SVI', '25', 2)]), null, null, '2026-12-16',
            { id: L.SPIELBOX_ROT_ID, name: 'Spielbox Rotiert' });
        assert.equal(L.SPIELBOX_ROT_ID, 'spielbox-rotiert');
        assert.equal(r.box.id, 'spielbox-rotiert');
        assert.equal(r.box.name, 'Spielbox Rotiert');
        assert.equal(L.istAutoSpielbox(r.box), true);
        assert.equal(L.istRotSpielbox(r.box), true);
        assert.deepEqual(r.box.karten.map((k) => k.id), ['SVI-25']);
    });
    it('die normale Spielbox ist keine Rot-Box', () => {
        const r = L.spielboxAbgleichen(ak([kk('TEF', '1', 4)]), null, null, '2026-12-16');
        assert.equal(r.box.id, L.SPIELBOX_AUTO_ID);
        assert.equal(L.istRotSpielbox(r.box), false);
    });
});

describe('FE-99: Oberflaeche', () => {
    const q = ohneKommentare(QUELLE);
    it('das Ausschneiden laesst genug stehen', () => {
        assert.ok(q.length > QUELLE.length * 0.3);
    });
    it('der Rot-Chip steht nur da, wenn rotierte Karten da sind', () => {
        assert.match(q, /rotChip/);
        assert.match(q, /if \(ru\.karten\) rotChip = chip\(ALLE_ROTIERT/);
    });
    it('beide Texte in DE und EN', () => {
        const i18n = fs.readFileSync(path.join(__dirname, '../../js/i18n.js'), 'utf8');
        for (const s of ['abx.rotChip', 'abx.rotTitel', 'abx.rotMeta']) {
            assert.ok(i18n.split("'" + s + "'").length - 1 >= 2, s + ' fehlt in einer Sprache');
        }
    });
});
