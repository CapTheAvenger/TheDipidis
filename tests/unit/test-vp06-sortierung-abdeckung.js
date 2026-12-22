'use strict';
/* VP-06: „Nach Meta-Share" rechnet den Anteil einmal je Name, nicht je Vergleich. */
const { it } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
it('sortiert nach Anteil und ruft die Rechnung hoechstens einmal je Name', () => {
    const q = fs.readFileSync(path.join(__dirname, '..', '..', 'js', 'app-cards-db.js'), 'utf8');
    const i = q.indexOf('function sortCardsDatabase(');
    let t = 0, bis = -1;
    for (let p = q.indexOf(') {', i) + 2; p < q.length; p++) {
        if (q[p] === '{') t++; else if (q[p] === '}' && --t === 0) { bis = p + 1; break; }
    }
    let rufe = 0;
    const ctx = { window: {}, devLog() {}, document: { getElementById: () => ({ value: 'coverage' }) },
        calculateDynamicCoverage: (n) => { rufe++; return { percentage: Number(n.split(' ')[1]) % 50 }; } };
    vm.createContext(ctx);
    vm.runInContext(q.slice(i, bis) + '\nthis.f = sortCardsDatabase;', ctx);
    const karten = [];
    for (let k = 0; k < 400; k++) for (let d = 0; d < 3; d++) karten.push({ name: `Karte ${k}`, set: 'S' + d });
    ctx.f(karten);
    assert.equal(rufe, 400);
    for (let k = 1; k < karten.length; k++) {
        assert.ok(Number(karten[k - 1].name.split(' ')[1]) % 50 >= Number(karten[k].name.split(' ')[1]) % 50);
    }
});
