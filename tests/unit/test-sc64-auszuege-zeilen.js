'use strict';
/* SC-64 (22.12.2026): ppa.zeilen() liest die Decklisten je Spieler Auszug fuer
   Auszug. Geprueft wird das Verhalten an einem Wegwerf-Ordner. */
const assert = require('node:assert/strict');
const { describe, it } = require('node:test');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const ppa = require('../../scripts/per-player-auszuege.js');

function ordner(dateien) {
    const d = fs.mkdtempSync(path.join(os.tmpdir(), 'sc64-'));
    for (const [n, t] of Object.entries(dateien)) {
        fs.writeFileSync(path.join(d, `tournament_decklists_per_player_${n}.csv`), t);
    }
    return d;
}

describe('SC-64: Auszuege zeilenweise', () => {
    it('findet die Spalten je Datei ueber die Kopfzeile und beachtet Anfuehrungszeichen', () => {
        const d = ordner({
            'TEF-A_2026-01': '\uFEFFplace,player_name,quelle\n1,"Muster, ""Max""",papier\n2,Eva,online\n',
            'TEF-B_2026-02': 'quelle,extra,player_name,place\r\nonline,x,Tim,3\r\n',
        });
        assert.deepEqual([...ppa.zeilen(d, ['player_name', 'place', 'quelle'])], [
            { player_name: 'Muster, "Max"', place: '1', quelle: 'papier' },
            { player_name: 'Eva', place: '2', quelle: 'online' },
            { player_name: 'Tim', place: '3', quelle: 'online' },
        ]);
        assert.equal([...ppa.zeilen(d, ['place'], 'TEF-B')].length, 1);
    });
    it('eine fehlende Spalte ist ein Fehler, kein stilles undefined', () => {
        const d = ordner({ 'TEF-A_2026-01': 'place\n1\n' });
        assert.throws(() => [...ppa.zeilen(d, ['quelle'])], /Spalte quelle fehlt/);
    });
    it('kein Test baut den ganzen Bestand als einen Text', () => {
        const ohneKommentare = (s) => s.replace(/\/\*[\s\S]*?\*\//g, '')
            .replace(/(^|[^:])\/\/[^\n]*/g, '$1');
        const treffer = fs.readdirSync(__dirname).filter((n) => n.endsWith('.js') && n !== path.basename(__filename))
            .filter((n) => /per-player-auszuege(\.js)?'\)\)?\.text\(|\bppa\.text\([^,()]*(\([^()]*\))?[^,()]*\)/
                .test(ohneKommentare(fs.readFileSync(path.join(__dirname, n), 'utf8'))));
        assert.deepEqual(treffer, []);
    });
});
