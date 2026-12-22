'use strict';
/* FE-134 (Festlegung Hausi 22.12.2026): Online-Listen zaehlen fuer die
   Kartenwahl nur mit mehr Siegen als Niederlagen. Das Modul wird mit einem
   kleinen Bestand AUSGEFUEHRT — geprueft wird, welche Listen ankommen. */
const { describe, it, before } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const QUELLE = fs.readFileSync(path.join(__dirname, '..', '..', 'js', 'deck-builder-consistency.js'), 'utf8');

function zeile(spieler, place, quelle, w, l, t) {
    return { tournament_id: quelle === 'papier' ? '0083' : '', limitless_tournament_id: quelle === 'papier' ? '600' : 'on1',
        tournament_name: 'T', tournament_date: '2026-12-10', meta: 'TEF-DLR', place: String(place), player_name: spieler,
        deck_archetype: 'Probe', deck_slug: 'probe', wins: String(w), losses: String(l), ties: String(t),
        card_name: 'Karte', set_code: 'DLR', set_number: '1', count: '4', type: 'Item', is_ace_spec: 'No',
        quelle, spielerzahl: '100' };
}
const ZEILEN = [
    zeile('gut', 3, 'online', 6, 2, 0),
    zeile('gleich', 40, 'online', 3, 3, 2),
    zeile('schlecht', 95, 'online', 0, 7, 0),
    zeile('schlecht', 95, 'online', 0, 7, 0),      // zweite Karte derselben Liste
    zeile('ohneBilanz', 99, 'online', '', '', ''),
    zeile('papierSchlecht', 90, 'papier', 6, 7, 1),
];

describe('FE-134: nur Online-Listen mit positiver Bilanz', () => {
    let M;
    before(async () => {
        const dateien = {
            verzeichnis: JSON.stringify({ auszuege: [{ schluessel: 'TEF-DLR_2026-12', meta: 'TEF-DLR',
                datei: 'tournament_decklists_per_player_TEF-DLR_2026-12.csv' }] }),
        };
        const ctx = {
            console: { warn() {}, log() {}, info() {}, error() {} }, setTimeout,
            fetch: async (u) => {
                const t = /per_player_verzeichnis\.json/.test(u) ? dateien.verzeichnis
                    : /\.json/.test(u) ? '{}' : '';
                return { ok: true, status: 200, text: async () => t, json: async () => JSON.parse(t || '{}') };
            },
            Papa: { parse: (u, o) => { o.complete({ data: /per_player_TEF/.test(u) ? ZEILEN : [], errors: [], meta: {} }); } },
        };
        ctx.window = ctx;
        vm.createContext(ctx);
        vm.runInContext(QUELLE, ctx);
        M = ctx.MostConsistencyBuilder;
        await M.loadData();
    });
    it('W > L bleibt, W = L, W < L und ohne Bilanz fallen weg; Papier bleibt ganz', () => {
        assert.deepEqual([...M.listsForArchetype('Probe')].map((l) => l.player_name).sort(), ['gut', 'papierSchlecht']);
    });
    it('das Weggelassene ist gezaehlt — Listen, nicht Zeilen', () => {
        assert.equal(M._internals.onlineOhnePositiveBilanz(), 3);
        assert.equal(M._internals.ausgelasseneOnlineZeilen(), 0, 'das ist die Zahl ohne Feldgroesse, ein anderer Grund');
    });
    it('der Hinweis neben der Datenbasis sagt es', () => {
        assert.match(M.datenbasisHinweis({ n_lists: 5, n_online: 3 }, 'de'), /mehr Siegen als Niederlagen/);
        assert.doesNotMatch(M.datenbasisHinweis({ n_lists: 5, n_online: 0 }, 'de'), /mehr Siegen/);
    });
});
