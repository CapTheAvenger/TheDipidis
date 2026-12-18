'use strict';
// FE-117 (Hausi 18.12.2026):
//  1) Sortierung „Entwicklung“: jede Reihe steht beisammen (Knapfel → Sirapfel → Hydrapfel),
//     auch wenn die Pokédex-Nummern weit auseinander liegen.
//  2) Eingepackte Karten fliegen von der Tauschliste: tauschbar ist hoechstens Sammlung minus Boxen.
const { describe, it } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const L = require('../../js/archetyp-box.js');
const VOR = JSON.parse(fs.readFileSync(path.join(__dirname, '../../data/pokemon_vorstufen.json'), 'utf8')).vorstufen;

const DEX = { Applin: 840, Flapple: 841, Dipplin: 1011, Hydrapple: 1019, Roselia: 315, Roserade: 407, Budew: 406,
    Rabsca: 1023, Rellor: 1022, 'Iron Leaves ex': 1010 };
const e = (name) => ({ k: { name, typ: 'Pokemon', set: 'X', number: String(DEX[name] || 1) }, box: { name: 'b' } });
const hilfen = (mitReihe) => ({
    dex: (k) => DEX[k.name], stufe: () => 0, name: (k) => k.name,
    familie: mitReihe ? (k) => L.familieVon(k.name, VOR) : null
});

describe('FE-117 Sortierung Entwicklung', () => {
    it('die Applin-Reihe steht beisammen, nach Tiefe', () => {
        const rein = ['Hydrapple', 'Rabsca', 'Applin', 'Iron Leaves ex', 'Dipplin', 'Rellor', 'Flapple'].map(e);
        const namen = L.sortieren(rein, 'entwicklung', true, hilfen(true)).map((x) => x.k.name);
        assert.deepEqual(namen, ['Applin', 'Flapple', 'Dipplin', 'Hydrapple', 'Iron Leaves ex', 'Rellor', 'Rabsca']);
    });
    it('Roselia → Roserade beisammen', () => {
        const namen = L.sortieren(['Roserade', 'Budew', 'Roselia'].map(e), 'entwicklung', true, hilfen(true)).map((x) => x.k.name);
        assert.ok(namen.indexOf('Roserade') === namen.indexOf('Roselia') + 1, namen.join(','));
    });
    it('ohne Vorstufen-Daten bleibt die Dex-Reihenfolge (Rueckfall)', () => {
        const namen = L.sortieren(['Hydrapple', 'Applin', 'Dipplin'].map(e), 'entwicklung', true, hilfen(false)).map((x) => x.k.name);
        assert.deepEqual(namen, ['Applin', 'Dipplin', 'Hydrapple']);
    });
    it('familieVon: Tiefe und gemeinsame Kennung', () => {
        const a = L.familieVon('Applin', VOR), h = L.familieVon('Hydrapple', VOR), d = L.familieVon('Dipplin', VOR);
        assert.equal(a.id, h.id);
        assert.equal(a.tiefe, 0); assert.equal(d.tiefe, 1); assert.equal(h.tiefe, 2);
    });
});

describe('FE-117 Tauschliste nach dem Packen', () => {
    const besitz = (m) => (id) => m[id] || 0;
    it('Forretress ex PAF 2: 1 besessen, 1 eingepackt → raus', () => {
        const aus = L.tauschKappen(new Map([['Forretress ex|PAF|2', 1]]), new Map([['Forretress ex|PAF|2', 1]]), besitz({ 'Forretress ex|PAF|2': 1 }));
        assert.deepEqual(aus, [{ id: 'Forretress ex|PAF|2', neu: 0 }]);
    });
    it('freie Exemplare bleiben tauschbar, gekuerzt auf das Freie', () => {
        const aus = L.tauschKappen(new Map([['A|S|1', 3]]), new Map([['A|S|1', 2]]), besitz({ 'A|S|1': 4 }));
        assert.deepEqual(aus, [{ id: 'A|S|1', neu: 2 }]);
        assert.deepEqual(L.tauschKappen(new Map([['A|S|1', 2]]), new Map([['A|S|1', 2]]), besitz({ 'A|S|1': 4 })), []);
    });
    it('nicht eingepackt = unangetastet, auch ohne Sammlungseintrag; je Fassung getrennt', () => {
        assert.deepEqual(L.tauschKappen(new Map([['A|S|1', 1]]), new Map(), besitz({})), []);
        const aus = L.tauschKappen(new Map([['A|S|1|reverse', 1], ['A|S|1', 1]]), new Map([['A|S|1', 1]]), besitz({ 'A|S|1': 1, 'A|S|1|reverse': 1 }));
        assert.deepEqual(aus, [{ id: 'A|S|1', neu: 0 }]);
    });
});
