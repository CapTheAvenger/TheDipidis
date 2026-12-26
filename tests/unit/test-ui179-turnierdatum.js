'use strict';
/* UI-179: Datum eines Turniers aendern. Tag 2 bleibt der Tag nach Tag 1. */
const { describe, it } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const BJ = fs.readFileSync(path.join(__dirname, '..', '..', 'js', 'battle-journal.js'), 'utf8');
const von = BJ.indexOf('    function bjTagVon('), bis = BJ.indexOf('    function openEditTournamentModal(');
const ctx = {}; vm.runInNewContext(BJ.slice(von, bis) + ';this.f = { bjTagVon, bjErsterTag, bjTageZwischen, bjVerschiebe };', ctx);
const f = ctx.f;
const am = (j, m, t, h) => new Date(j, m - 1, t, h, 15).getTime();

describe('UI-179: Turnierdatum', () => {
    it('zeigt den ersten Tag und verschiebt alles um dieselben Tage', () => {
        const e = [am(2026, 9, 27, 10), am(2026, 9, 26, 18), am(2026, 9, 26, 9)].map(createdAtMs => ({ createdAtMs }));
        assert.equal(f.bjErsterTag(e), '2026-09-26');
        const tage = f.bjTageZwischen('2026-09-26', '2026-10-31');
        const neu = e.map(x => f.bjVerschiebe(x.createdAtMs, tage));
        assert.deepEqual(neu, [am(2026, 11, 1, 10), am(2026, 10, 31, 18), am(2026, 10, 31, 9)], 'Uhrzeit bleibt, auch ueber die Zeitumstellung');
    });
    it('ohne Aenderung oder ohne Zeitstempel bleibt alles', () => {
        assert.equal(f.bjTageZwischen('2026-09-26', '2026-09-26'), 0);
        assert.equal(f.bjVerschiebe(undefined, 3), undefined);
        assert.equal(f.bjTageZwischen('2026-09-26', 'quatsch'), 0);
    });
    it('Speichern schreibt den Zeitstempel nur bei geaendertem Datum', () => {
        assert.match(BJ, /const ms = tage \? Number\(/);
        assert.equal(BJ.split('if (tage) e.createdAtMs = bjVerschiebe(e.createdAtMs, tage);').length, 3, 'Ausgang und Anzeige');
    });
});
