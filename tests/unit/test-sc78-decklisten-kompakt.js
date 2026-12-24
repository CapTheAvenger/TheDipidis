'use strict';
/* SC-78 (24.12.2026): der Deckbau laedt die kompakten Auszuege. Ausgefuehrt wird
   der echte Motor aus js/deck-builder-consistency.js gegen eine nachgestellte
   Quelle, einmal als .csv und einmal als .txt — beide muessen dasselbe ergeben. */
const assert = require('node:assert/strict');
const { describe, it } = require('node:test');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const Papa = require('papaparse');
const W = path.join(__dirname, '..', '..');
const K = require('../../js/decklisten-kompakt.js');

const KOMPAKT = [K.KENNUNG,
    'S\ttournament_id\ttournament_date\tplace\tplayer_name\tdeck_archetype\tcard_name\tset_code\tset_number\tcount\ttype\tquelle',
    'K\tcard_name\tset_code\tset_number\ttype',
    'D\ttournament_id\ttournament_date\tplace\tplayer_name\tdeck_archetype\tquelle',
    'k\tDreepy\tTWM\t128\tBasic', 'k\tIono\\\\x\tPAL\t185\tSupporter',
    'd\t0083\t2026-12-03\t1\tEva\tDragapult\tpapier\t0:4 1:2',
    'd\t0083\t2026-12-03\t2\tTim\\tB\tDragapult\tpapier\t0:3', 'E\t3', ''].join('\n');

const CSV = 'tournament_id,tournament_date,place,player_name,deck_archetype,card_name,set_code,set_number,count,type,quelle\n'
    + '0083,2026-12-03,1,Eva,Dragapult,Dreepy,TWM,128,4,Basic,papier\n'
    + '0083,2026-12-03,1,Eva,Dragapult,Iono\\x,PAL,185,2,Supporter,papier\n'
    + '0083,2026-12-03,2,Tim\tB,Dragapult,Dreepy,TWM,128,3,Basic,papier\n';

async function listen(datei, inhalt, mitKern = true, da = true) {
    const antwort = (ok, t) => ({ ok, status: ok ? 200 : 404, text: async () => t, json: async () => JSON.parse(t) });
    const ctx = {
        console: { log() {}, warn() {}, error() {} }, setTimeout, Promise,
        Papa: { parse: (u, o) => o.complete({ data: u.startsWith('data/' + datei) ? Papa.parse(inhalt, { header: true, skipEmptyLines: true, delimiter: ',' }).data : [] }) },
        fetch: async (u) => {
            const r = u.replace(/\?.*$/, '');
            if (r.endsWith('_verzeichnis.json')) return antwort(true, JSON.stringify({ auszuege: [{ schluessel: 'TEF-DLR_2026-12', meta: 'TEF-DLR', monat: '2026-12', datei }] }));
            if (r === 'data/' + datei) return antwort(da, inhalt);
            return antwort(false, '');
        },
        _formatWindow: { oldest_legal_set: 'TEF', current_set: 'DLR' },
    };
    ctx.window = ctx;
    if (mitKern) ctx.DecklistenKompakt = K;
    vm.createContext(ctx);
    vm.runInContext(fs.readFileSync(path.join(W, 'js', 'deck-builder-consistency.js'), 'utf8'), ctx);
    await ctx.MostConsistencyBuilder.loadData();
    return JSON.parse(JSON.stringify(ctx.MostConsistencyBuilder.listsForArchetype('Dragapult')));
}

describe('SC-78: kompakte Decklisten', () => {
    it('der Deckbau sieht aus .txt genau dieselben Listen wie aus .csv', async () => {
        const txt = await listen('a.txt', KOMPAKT);
        assert.equal(txt.length, 2);
        assert.deepEqual(txt[0].cards.map((c) => [c.name, c.count]), [['Dreepy', 4], ['Iono\\x', 2]]);
        assert.equal(txt[1].player_name, 'Tim\tB');
        assert.deepEqual(txt, await listen('a.csv', CSV));
    });
    it('ohne den Leser ist es ein Fehler und kein leeres Ergebnis', async () => {
        await assert.rejects(listen('a.txt', KOMPAKT, false), /decklisten-kompakt/);
    });
    it('ein HTTP-Fehler ist ein Fehler und kein leerer Bestand', async () => {
        await assert.rejects(listen('a.txt', KOMPAKT, true, false), /HTTP 404/);
    });
    it('eine abgeschnittene Datei faellt auf, egal wo der Schnitt sitzt', () => {
        const zeilen = KOMPAKT.split('\n');
        for (let i = 1; i < zeilen.length - 1; i++) assert.throws(() => K.zeilen(zeilen.slice(0, i).join('\n') + '\n'), 'Schnitt nach Zeile ' + i);
        assert.throws(() => K.zeilen(KOMPAKT.replace(/^K\t.*\n/m, '')), /Kopfzeilen fehlen/);
    });
    it('eine andere Datei (Fehlerseite, CSV) wird nicht als leer durchgewinkt', () => {
        assert.throws(() => K.zeilen('<!doctype html>'), /kein kompakter/);
        assert.throws(() => K.zeilen(''), /leerer/);
        assert.throws(() => K.zeilen(KOMPAKT.replace('0:3', '9:3')), /fehlt im Auszug/);
        assert.throws(() => K.zeilen(KOMPAKT, ['gibtsnicht']), /Spalte gibtsnicht fehlt/);
    });
    it('Seite und Service Worker laden den Leser vor dem Deckbau', () => {
        const html = fs.readFileSync(path.join(W, 'index.html'), 'utf8');
        const a = html.indexOf('js/decklisten-kompakt.js?v=');
        assert.ok(a > 0 && a < html.indexOf('js/deck-builder-consistency.js?v='));
        assert.ok(fs.readFileSync(path.join(W, 'service-worker.js'), 'utf8').includes("'./js/decklisten-kompakt.js'"));
    });
});
