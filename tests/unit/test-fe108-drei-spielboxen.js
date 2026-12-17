/**
 * FE-108 (Hausi, 17.12.2026): drei Spielboxen — Spielbox (legal, im aktuellen
 * Meta gespielt), „Legal · nicht im Meta“, Spielbox Rotiert. Quelle alle Boxen.
 * Nicht eingepackte Karten ziehen automatisch um, eingepackte nie (Hinweis +
 * „Umziehen“). Die Funktionen werden ausgefuehrt.
 */
'use strict';
const { describe, it } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const L = require('../../js/archetyp-box.js');

const kk = (set, nr, n, extra) => Object.assign({ id: set + '-' + nr, name: 'Karte ' + set + nr, set, number: nr, gefordert: n, typ: 'Item', refs: [] }, extra || {});
const E = (b, k) => ({ box: b, k });
const grau = { id: 'g', archetyp: 'United Wings', karten: [] };
const eigen = { id: 'e', eigen: true, karten: [] };
const META = new Set(['MEG-12', 'SFA-4']);
const kontext = {
    legalBekannt: true, metaBekannt: true,
    legal: (k) => (k.set === 'SVI' ? false : true),
    imMeta: (k) => META.has(k.id)
};
const alle = [E(grau, kk('MEG', '12', 2)), E(grau, kk('SFA', '3', 2)), E(eigen, kk('SFA', '4', 1)), E(eigen, kk('SVI', '25', 3))];

describe('FE-108: Aufteilung', () => {
    it('Spielbox = legal UND im Meta, aus allen Boxen', () => {
        assert.deepEqual(L.standardEintraege(alle, kontext).eintraege.map((e) => e.k.id), ['MEG-12', 'SFA-4']);
    });
    it('Legal · nicht im Meta = legal, nicht gespielt', () => {
        assert.deepEqual(L.legalEintraege(alle, kontext).eintraege.map((e) => e.k.id), ['SFA-3']);
    });
    it('Rotiert = nicht legal', () => {
        assert.deepEqual(L.rotierteEintraege(alle, kontext).eintraege.map((e) => e.k.id), ['SVI-25']);
    });
    it('jede Karte in genau einer Box', () => {
        const ids = [].concat(L.standardEintraege(alle, kontext).eintraege, L.legalEintraege(alle, kontext).eintraege,
            L.rotierteEintraege(alle, kontext).eintraege).map((e) => e.k.id).sort();
        assert.deepEqual(ids, ['MEG-12', 'SFA-3', 'SFA-4', 'SVI-25']);
    });
    it('ohne Meta-Daten bleibt die Legal-Box leer statt zu raten', () => {
        const k = Object.assign({}, kontext, { metaBekannt: false, imMeta: () => null });
        assert.equal(L.legalEintraege(alle, k).eintraege.length, 0);
    });
});

describe('FE-108: Meta-Kennungen aus der CSV, ueber Set und Nummer', () => {
    it('liest set_code und set_number, fuehrende Nullen weg', () => {
        const csv = '\uFEFFarchetype;card_name;card_identifier;set_code;set_number\nA;Dreepy;TWM 128;TWM;128\nB;Knapfel;PRE 009;PRE;009\n';
        assert.deepEqual([...L.metaIdsAusCsv(csv)].sort(), ['PRE-9', 'TWM-128']);
    });
    it('ohne die Spalten keine Kennungen', () => {
        assert.equal(L.metaIdsAusCsv('a;b\n1;2').size, 0);
    });
});

describe('FE-108: Umzug', () => {
    const ak = (liste) => liste.map((k) => ({ id: k.id, k, max: k.gefordert, boxen: 1 }));
    it('nicht eingepackt: faellt beim Abgleich heraus und wird gezaehlt', () => {
        const b = L.spielboxAbgleichen(ak([kk('MEG', '12', 2), kk('SFA', '3', 2)]), null, null, '2026-12-17').box;
        const r = L.spielboxAbgleichen(ak([kk('MEG', '12', 2)]), b, null, '2026-12-18');
        assert.deepEqual(r.box.karten.map((k) => k.id), ['MEG-12']);
        assert.deepEqual(r.box.umgezogen, { am: '2026-12-18', n: 1 });
    });
    it('eingepackt: bleibt und ist Umzugskandidat mit Ziel', () => {
        const b = L.spielboxAbgleichen(ak([kk('MEG', '12', 2), kk('SFA', '3', 2)]), null, null, '2026-12-17').box;
        b.karten[1].status = 'original';
        b.karten[1].drucke = [{ id: 'SFA-3', set: 'SFA', number: '3', n: 2 }];
        const r = L.spielboxAbgleichen(ak([kk('MEG', '12', 2)]), b, null, '2026-12-18');
        assert.deepEqual(r.box.karten.map((k) => k.id), ['MEG-12', 'SFA-3']);
        const u = L.umzugsKandidaten(r.box, kontext);
        assert.deepEqual(u.map((x) => x.k.id + '→' + x.ziel), ['SFA-3→legal']);
    });
});

describe('FE-108: Oberflaeche', () => {
    const ohneKommentare = (t) => t.replace(/\/\*[\s\S]*?\*\//g, '').replace(/(^|[^:])\/\/[^\n]*/g, '$1');
    const Q = fs.readFileSync(path.join(__dirname, '../../js/archetyp-box.js'), 'utf8');
    const q = ohneKommentare(Q);
    it('das Ausschneiden laesst genug stehen', () => assert.ok(q.length > Q.length * 0.3));
    it('drei Chips in der Reihenfolge Spielbox · Legal · Rotiert', () => {
        assert.match(q, /\+ alleKartenChip \+ legalChip \+ rotChip \+/);
    });
    it('kein Abgleich ohne Meta-Daten', () => {
        for (const f of ['spielboxBereitstellen', 'legalBereitstellen']) {
            const i = q.indexOf('function ' + f + '(');
            assert.match(q.slice(i, q.indexOf('spielboxAbgleichen(', i)), /!kontext\.metaBekannt\) return null;/, f);
        }
    });
    it('Texte in DE und EN', () => {
        const i18n = fs.readFileSync(path.join(__dirname, '../../js/i18n.js'), 'utf8');
        for (const s of ['abx.legalChip', 'abx.legalTitel', 'abx.legalMeta', 'abx.legalChipZeile', 'abx.umzugSatz', 'abx.umzugKnopf', 'abx.umgezogen']) {
            assert.ok(i18n.split("'" + s + "'").length - 1 >= 2, s);
        }
    });
});
