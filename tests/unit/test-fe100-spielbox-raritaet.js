/**
 * FE-100 (Hausi, 17.12.2026): die Spielbox zeigt standardmaessig den Print
 * mit der hoechsten Raritaet; „Alle Prints“ zeigt jeden Print als eigene
 * Kachel (Entwurf A), −/+ aendert nur diesen Print.
 */
'use strict';
const { describe, it } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const L = require('../../js/archetyp-box.js');

const R = { 'TWM-130': 'Double Rare', 'TWM-200': 'Ultra Rare', 'PRE-165': 'Special Art Rare', 'MEG-131': 'Common', 'SVP-1': 'Promo' };
const von = (d) => R[d.id];
const dr = (id, n, extra) => Object.assign({ id, set: id.split('-')[0], number: id.split('-')[1], n }, extra || {});

describe('FE-100: Rangfolge der Raritaeten', () => {
    it('Secret > SIR > Illustration > Ultra > Double > Holo > Promo > Rare > Uncommon > Common', () => {
        const folge = ['Secret Rare', 'Special Art Rare', 'Art Rare', 'Ultra Rare', 'Double Rare', 'Holo Rare', 'Promo', 'Rare', 'Uncommon', 'Common'];
        for (let i = 1; i < folge.length; i++) assert.ok(L.raritaetRang(folge[i - 1]) > L.raritaetRang(folge[i]), folge[i - 1] + ' vor ' + folge[i]);
        assert.equal(L.raritaetRang('gibt es nicht'), 0);
    });
    it('hoechster Druck nur aus dem, was in der Box liegt (n > 0)', () => {
        const k = { drucke: [dr('TWM-130', 2), dr('TWM-200', 1), dr('PRE-165', 0)] };
        assert.equal(L.hoechsterDruck(k, von).id, 'TWM-200');
    });
    it('Alle Prints: absteigend nach Raritaet, Gleichstand behaelt die Reihenfolge', () => {
        const k = { drucke: [dr('MEG-131', 3), dr('SVP-1', 1), dr('TWM-130', 1), dr('X-1', 1), dr('Y-2', 1)] };
        assert.deepEqual(L.druckeNachRaritaet(k, von).map((d) => d.id), ['TWM-130', 'SVP-1', 'MEG-131', 'X-1', 'Y-2']);
    });
    it('ohne Drucke kein hoechster Druck', () => assert.equal(L.hoechsterDruck({ drucke: [] }, von), null));
});

describe('FE-100: Oberflaeche', () => {
    const ohneKommentare = (s) => s.replace(/\/\*[\s\S]*?\*\//g, '').replace(/(^|[^:])\/\/[^\n]*/g, '$1');
    const Q = fs.readFileSync(path.join(__dirname, '../../js/archetyp-box.js'), 'utf8');
    const q = ohneKommentare(Q);
    it('das Ausschneiden laesst genug stehen', () => assert.ok(q.length > Q.length * 0.3));
    it('ein festgelegtes Artwork geht dem hoechsten Druck vor', () => {
        assert.match(q, /const oben = !art && eintrag\.hoechste \? hoechsterDruck\(k\) : null;/);
    });
    it('der Umschalter steht nur in der Spielbox', () => {
        assert.match(q, /spielboxJetzt \? printsUmschalter\(\) : ''/);
        assert.match(q, /if \(spielboxRubrik\) eintraege = spielboxKacheln\(eintraege\);/);
    });
    it('Texte in DE und EN', () => {
        const i18n = fs.readFileSync(path.join(__dirname, '../../js/i18n.js'), 'utf8');
        for (const s of ['abx.printsHoechste', 'abx.printsAlle', 'abx.printsAria', 'abx.anzahlDruckTitel']) assert.ok(i18n.split("'" + s + "'").length - 1 >= 2, s);
    });
});
