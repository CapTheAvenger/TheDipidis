'use strict';
/* UI-176 (Hausi 05.12.2026, Vergleichsseite: „Mix aus A und B … wenn ein
   Band/Schal, was die Geschwindigkeit verändert, unter den Top 3 used items
   ist"): die Pokémon-Kachel zeigt den Wert, nach dem sortiert ist — Basis und
   gespielt; bei Initiative zusätzlich „mit Wahlschal", wenn der Schal unter
   den drei meistgenutzten Items des gewählten Formats ist.
   Die Funktionen werden ausgeführt. */
const { describe, it } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const SRC = fs.readFileSync(path.join(__dirname, '..', '..', '..', 'js', 'app-side-quest-pokedex.js'), 'utf8');
const ohneKomm = s => s.replace(/\/\*[\s\S]*?\*\//g, '').replace(/(^|[^:])\/\/[^\n]*/g, '$1');
const Q = ohneKomm(SRC);
assert.ok(Q.length > SRC.length * 0.3);
function schneide(name) {
    const m = new RegExp(`function\\s+${name}\\s*\\(`).exec(Q); assert.ok(m, name);
    let t = 0;
    for (let i = Q.indexOf('{', m.index); i < Q.length; i++) {
        if (Q[i] === '{') t++; else if (Q[i] === '}' && --t === 0) return Q.slice(m.index, i + 1);
    }
}
const kw = Q.match(/const KW_STATS = \[[^\]]*\];/)[0] + Q.match(/const INIT_ITEMS = \[[^\]]*\];/)[0];
const L = { kwBasis: 'Basis', kwGespielt: 'gespielt', kwSumme: 'Summe', kwWert: 'Wert', kwSchal: 'mit Wahlschal' };

function bau(sortKey, rec, final) {
    return new Function('L', 'REC', 'FINAL', kw + schneide('istMegaForm') + schneide('schalUnterTop3') + schneide('kachelWertHtml')
        + `\nconst t = () => L; const escapeHtml = s => String(s);
           const _sortKey = ${JSON.stringify(sortKey)}; const _tableFormat = 'doubles';
           const usageRecFor = () => REC; const usedFinalFor = () => FINAL;
           return kachelWertHtml;`)(L, rec, final);
}
const zahlen = html => (html.match(/<b>(\d+)<\/b>/g) || []).map(x => Number(x.replace(/\D/g, '')));
const mon = { spe: { base: 200 }, atk: { base: 100 }, total: 580, bulkPhys: 123.4 };
const items = (...n) => ({ doubles: { held_item: n.map(name => ({ name, pct: 10 })) } });

describe('UI-176 — Werte in der Pokémon-Kachel', () => {
    it('Initiative: Basis und gespielt, ohne Schal in den Top 3 keine dritte Zeile', () => {
        const html = bau('spe', items('Life Orb', 'Focus Sash', 'Sitrus Berry', 'Choice Scarf'), { spe: 277 })(mon);
        assert.deepEqual(zahlen(html), [200, 277]);
        assert.doesNotMatch(html, /Wahlschal/);
    });
    it('Initiative: Schal unter den Top 3 → „mit Wahlschal" = floor(gespielt × 1,5)', () => {
        const html = bau('spe', items('Life Orb', 'Choice Scarf'), { spe: 277 })(mon);
        assert.deepEqual(zahlen(html), [200, 277, 415]);
        assert.match(html, /mit Wahlschal/);
    });
    it('Mega-Formen tragen ihren Stein — nie eine Schal-Zeile', () => {
        const rec = items('Choice Scarf');
        assert.deepEqual(zahlen(bau('spe', rec, { spe: 223 })({ ...mon, en: 'Garchomp (Mega-Z)', form: 'Base' })), [200, 223]);
        assert.deepEqual(zahlen(bau('spe', rec, { spe: 223 })({ ...mon, en: 'Mega Garchomp', form: 'Mega' })), [200, 223]);
        assert.deepEqual(zahlen(bau('spe', rec, { spe: 223 })({ ...mon, en: 'Garchomp', form: 'Base' })), [200, 223, 334]);
    });
    it('andere Werte zeigen nie die Schal-Zeile', () => {
        const html = bau('atk', items('Choice Scarf'), { atk: 150, spe: 277 })(mon);
        assert.deepEqual(zahlen(html), [100, 150]);
    });
    it('ohne gespielten Build nur der Basiswert, nichts geschätzt', () => {
        const html = bau('spe', items('Choice Scarf'), null)(mon);
        assert.deepEqual(zahlen(html), [200]);
    });
    it('Summe und Tank-Wert, Name/Nummer ohne Zeile', () => {
        assert.deepEqual(zahlen(bau('total', null, null)(mon)), [580]);
        assert.deepEqual(zahlen(bau('bulkPhys', null, null)(mon)), [123]);
        assert.equal(bau('name', null, null)(mon), '');
        assert.equal(bau('dex', null, null)(mon), '');
    });
    it('die Kachel ruft die Werte-Zeile auf', () => {
        assert.match(Q, /\$\{rang\}\$\{kachelWertHtml\(e\)\}/);
    });
});
