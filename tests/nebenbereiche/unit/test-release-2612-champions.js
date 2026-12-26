'use strict';
/* Release 26.12.2026 — DA-94: die laufende Regulation kommt aus den Daten.
   DA-96: Regionalformen rechnen mit den eigenen Typen. */
const { describe, it } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const ROOT = path.join(__dirname, '..', '..', '..');
const js = (f) => fs.readFileSync(path.join(ROOT, 'js', f), 'utf8');
const daten = (f) => JSON.parse(fs.readFileSync(path.join(ROOT, 'data', f), 'utf8'));
const ohneKommentare = (s) => s.replace(/\/\*[\s\S]*?\*\//g, '').replace(/(^|[^:])\/\/[^\n]*/g, '$1');

function schneide(quelle, name) {
    const start = quelle.search(new RegExp('^ *function ' + name + '\\(', 'm'));
    assert.ok(start >= 0, name + ' nicht gefunden');
    let tiefe = 0;
    for (let i = quelle.indexOf('{', quelle.indexOf(')', start)); i < quelle.length; i++) {
        if (quelle[i] === '{') tiefe++;
        if (quelle[i] === '}' && --tiefe === 0) return quelle.slice(start, i + 1);
    }
    throw new Error(name);
}

describe('DA-94: laufende Regulation', () => {
    const Q = js('app-side-quest.js');
    function regeln(_data) {
        const ctx = { _data, REG_TIMELINE: [{ id: 'M-B' }, { id: 'M-A' }], LABELS: { de: { regCurrent: 'aktuell' } }, uiLang: () => 'de' };
        vm.createContext(ctx);
        vm.runInContext(['aktuelleReg', 'regOrder', 'regBlockLabel'].map((n) => schneide(Q, n)).join('\n')
            + '\nthis.A = aktuelleReg; this.O = regOrder; this.L = regBlockLabel;', ctx);
        return ctx;
    }
    it('steht in den Daten und fuehrt die Bloecke an', () => {
        const d = daten('champions_replica_teams.json');
        const r = regeln(d);
        assert.equal(r.A(), d._meta.current_regulation);
        assert.equal(r.O()[0], d._meta.current_regulation);
        assert.equal(new Set(r.O()).size, r.O().length);
        assert.match(r.L(d._meta.current_regulation), /aktuell$/);
    });
    it('eine neue Regulation braucht keinen Handgriff', () => {
        const r = regeln({ _meta: { current_regulation: 'M-Z', regulations: ['M-B', 'M-Z'] } });
        assert.equal(r.A(), 'M-Z');
        assert.equal(Array.from(r.O()).join(), 'M-Z,M-B,M-A');
        assert.equal(r.L('M-B'), 'Regulation M-B');
    });
    it('ohne Angabe gilt die juengste der Teams, vor dem Laden die der Zeittafel', () => {
        assert.equal(regeln({ teams: [{ regulation: 'M-A' }, { regulation: 'M-C' }] }).A(), 'M-C');
        assert.equal(regeln(null).A(), 'M-B');
    });
    it('importierte Teams tragen die laufende Regulation', () => {
        const q = ohneKommentare(Q);
        assert.ok(q.length > Q.length * 0.3);
        assert.match(q, /regulation: aktuelleReg\(\),/);
        assert.doesNotMatch(q, /CURRENT_REG/);
    });
});

describe('DA-96: Regionalformen im Schwaechen-Block', () => {
    function kader() {
        const s = { console };
        s.window = s;
        vm.createContext(s);
        vm.runInContext(js('champions-damage.js'), s);
        vm.runInContext(js('champions-schwaechen.js'), s);
        const moves = {};
        daten('champions_resources.json').entries.filter((e) => e.cat === 'move').forEach((e) => { moves[e.en] = e; });
        return s.ChampionsSchwaechen.baueKader(daten('champions_usage.json').pokemon,
            daten('champions_pokedex.json').entries, moves, s.ChampionsDamage.makeChart(daten('champions_type_chart.json')));
    }
    it('jede Form im Kader traegt die Typen ihres eigenen Pokedex-Eintrags', () => {
        const k = kader();
        const dex = daten('champions_pokedex.json').entries;
        const falsch = [];
        let formen = 0;
        dex.filter((e) => e.form !== 'Mega' && e.meta && e.meta.slug && k.bySlug[e.meta.slug]).forEach((e) => {
            const eigene = [e.t1, e.t2].filter(Boolean).join('/');
            if (e.form === 'Regional') formen++;
            const ist = Array.from(k.bySlug[e.meta.slug].types).join('/');
            if (ist !== eigene) falsch.push(e.meta.slug + ': ' + ist + ' statt ' + eigene);
        });
        assert.deepEqual(falsch, []);
        assert.ok(formen > 0, 'keine einzige Regionalform geprueft — die Pruefung greift ins Leere');
    });
});
