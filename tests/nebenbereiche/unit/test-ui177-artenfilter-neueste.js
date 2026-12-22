'use strict';
/* UI-177 (22.12.2026): der Artenfilter unter „Neueste" (js/app-side-quest.js)
   nimmt denselben Artschluessel wie „Erfolg" (js/champions-teamerfolg.js).
   Beide Dateien werden AUSGEFUEHRT; geschnitten wird nur der Filterblock. */
const { describe, it } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const ROOT = path.resolve(__dirname, '..', '..', '..');
const lies = (n) => fs.readFileSync(path.join(ROOT, 'js', n), 'utf8');

function filter() {
    const ctx = { window: {}, console, fetch: () => Promise.reject(new Error('kein Netz')) };
    vm.createContext(ctx);
    vm.runInContext(lies('champions-teamerfolg.js'), ctx);
    const q = lies('app-side-quest.js');
    const von = q.indexOf('    function normSpecies(s)');
    const bis = q.indexOf('    function addSpecies(sp)');
    assert.ok(von > 0 && bis > von, 'Filterblock nicht gefunden');
    vm.runInContext(q.slice(von, bis) + '\nthis.f = { normSpecies, allSpeciesFrom, teamHasSpecies };', ctx);
    return ctx.f;
}
const team = (...n) => ({ pokemon: n.map((name) => ({ name })) });

describe('UI-177: Arten finden, auch als Mega', () => {
    it('„Charizard" findet das Team mit Charizard-Mega-Y und umgekehrt', () => {
        const f = filter();
        assert.equal(f.teamHasSpecies(team('Charizard-Mega-Y', 'Froslass'), 'Charizard'), true);
        assert.equal(f.teamHasSpecies(team('Charizard'), 'Charizard-Mega-X'), true);
        assert.equal(f.teamHasSpecies(team('Yanmega', 'Meganium'), 'Yanma'), false);
        assert.equal(f.teamHasSpecies(team('Indeedee-F'), 'Indeedee'), false);
    });
    it('die Auswahl fuehrt jede Art einmal, unter dem Namen der Grundart', () => {
        const f = filter();
        assert.deepEqual([...f.allSpeciesFrom([team('Charizard-Mega-Y', 'Yanmega'), team('Charizard', 'Tatsugiri-Curly-Mega')])],
            ['Charizard', 'Tatsugiri-Curly', 'Yanmega']);
    });
});
