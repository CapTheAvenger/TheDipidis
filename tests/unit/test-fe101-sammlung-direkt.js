/**
 * FE-101 (Hausi, 17.12.2026): ein Klick auf eine Karte der Kartendatenbank
 * oeffnet gleich das Sammlungsfenster (so stand es im Vergleich FE-97),
 * nicht erst die Knopfleiste mit „Sammlung bearbeiten“. Dazu je Print ein
 * Tradeliste-Knopf im Fenster. Die Funktionen werden ausgefuehrt.
 */
'use strict';
const { describe, it } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const lies = (d) => fs.readFileSync(path.join(__dirname, '../..', d), 'utf8');

function schneideFunktion(quelle, name) {
    const treffer = new RegExp(`function\\s+${name}\\s*\\(`).exec(quelle);
    assert.ok(treffer, `Funktion nicht gefunden: ${name}`);
    const auf = quelle.indexOf('{', treffer.index);
    let tiefe = 0;
    for (let i = auf; i < quelle.length; i++) {
        if (quelle[i] === '{') tiefe++;
        else if (quelle[i] === '}') { tiefe--; if (tiefe === 0) return quelle.slice(treffer.index, i + 1); }
    }
    throw new Error('Klammer nicht geschlossen: ' + name);
}

function lauf(args, mitBox) {
    const aufrufe = [];
    const ctx = {
        window: {}, console,
        showSingleCard: (...a) => aufrufe.push(['einzel'].concat(a)),
        document: { getElementById: () => null },
    };
    if (mitBox) ctx.window.ArchetypBox = { sammlungOeffnen: (...a) => aufrufe.push(['sammlung'].concat(a)) };
    vm.createContext(ctx);
    vm.runInContext(schneideFunktion(lies('js/app-cards-db.js'), 'showImageView') + '; showImageView.apply(null, ' + JSON.stringify(args) + ');', ctx);
    return aufrufe;
}

describe('FE-101: Klick in der Kartendatenbank oeffnet das Sammlungsfenster', () => {
    it('mit Set und Nummer: gleich das Sammlungsfenster', () => {
        assert.deepEqual(lauf(['bild.png', 'Knapfel', '', 'PRE', '9'], true), [['sammlung', 'PRE', '9', 'Knapfel']]);
    });
    it('Prize-Pack-Druck oeffnet seine Grundkarte', () => {
        assert.deepEqual(lauf(['bild.png', 'Voltula', '', 'PPS9SFA', '2'], true), [['sammlung', 'SFA', '2', 'Voltula']]);
    });
    it('ohne Set/Nummer bleibt die Bildansicht', () => {
        assert.equal(lauf(['bild.png', 'X', '', '', ''], true)[0][0], 'einzel');
    });
    it('ohne Archetyp-Box bleibt die Bildansicht', () => {
        assert.equal(lauf(['bild.png', 'Knapfel', '', 'PRE', '9'], false)[0][0], 'einzel');
    });
});

describe('FE-103: Tauschliste je Variante im Sammlungsfenster', () => {
    const L = require('../../js/archetyp-box.js');
    const ohneKommentare = (t) => t.replace(/\/\*[\s\S]*?\*\//g, '').replace(/(^|[^:])\/\/[^\n]*/g, '$1');
    const Q = lies('js/archetyp-box.js');
    const q = ohneKommentare(Q);
    it('das Ausschneiden laesst genug stehen', () => assert.ok(q.length > Q.length * 0.3));
    it('Schluessel: Normal = Name|SET|Nr, sonst mit Variante', () => {
        const tauschId = vm.runInNewContext('(' + schneideFunktion(Q, 'tauschId') + ')');
        assert.equal(tauschId('Applin|PRE|9', 'n'), 'Applin|PRE|9');
        assert.equal(tauschId('Applin|PRE|9', 'r'), 'Applin|PRE|9|reverse');
        assert.equal(tauschId('Applin|PRE|9', 'reverse-masterball'), 'Applin|PRE|9|reverse-masterball');
        assert.equal(tauschId('', 'n'), '');
    });
    it('je Variantenzeile ein Tausch-Knopf, kein Knopf mehr je Print', () => {
        assert.match(q, /tauschZeile\(tauschId\(sk, z\.key\), i, z\.name, z\.gesperrt && !sw\)/);
        assert.doesNotMatch(q, /tauschKnopf\(sk, i\)/);
    });
    it('Texte in DE und EN', () => {
        const i18n = lies('js/i18n.js');
        for (const s of ['abx.tauschSpalte', 'abx.tauschAn', 'abx.tauschAus', 'abx.tauschMehr']) assert.ok(i18n.split("'" + s + "'").length - 1 >= 2, s);
    });
    it('die Tauschlisten-Seite nennt die Variante', () => {
        const fc = ohneKommentare(lies('js/firebase-collection.js'));
        assert.match(fc, /const variante = cardId\.split\('\|'\)\[3\] \|\| '';/);
        assert.match(fc, /tausch-variante/);
    });
});
