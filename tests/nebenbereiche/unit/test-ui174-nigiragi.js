'use strict';
/* UI-174 (Hausi 04.12.2026, Vergleichsseite „passt“): Heerashai-Detail mit
   Kasten „Mit Nigiragi“. Kommandant +2 Stufen auf Ang/Vert/SpAng/SpVert/Init,
   Auftischen danach +1 je Form (Gebogen Ang, Hängend Vert, Gestreckt Init).
   Die Funktion wird ausgeführt. */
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
const formen = Q.match(/const NIGIRAGI_FORMEN = \[[\s\S]*?\];/)[0];
const order = "const _FINAL_ORDER = [['hp','KP','HP'],['atk','Ang','Atk'],['def','Vert','Def'],['spa','SpAng','SpA'],['spd','SpVert','SpD'],['spe','Init','Spe']];";
const bau = lang => new Function(order + formen + schneide('stufenWert') + schneide('nigiragiKasten')
    + `\nconst uiLang = () => '${lang}'; const escapeHtml = s => String(s);\nreturn nigiragiKasten;`)();
const final = { hp: 227, atk: 167, def: 135, spa: 76, spd: 85, spe: 87 };
const zahlen = html => (html.match(/<b>(\d+)<\/b>/g) || []).map(x => Number(x.replace(/\D/g, '')));

describe('UI-174 — Kasten „Mit Nigiragi“', () => {
    it('Kommandant ×2 auf fünf Werte, Auftischen ×2,5 je Form', () => {
        const html = bau('de')({ en: 'Dondozo' }, final);
        assert.deepEqual(zahlen(html), [334, 270, 152, 170, 174, 417, 337, 217]);
        assert.match(html, /Gebogene Form[\s\S]*Hängende Form[\s\S]*Gestreckte Form/);
        assert.match(html, /nicht mehr ausgewechselt/);
        assert.doesNotMatch(html, /KP/);
    });
    it('nur bei Heerashai, nur mit Build', () => {
        assert.equal(bau('de')({ en: 'Tatsugiri' }, final), '');
        assert.equal(bau('de')({ en: 'Dondozo' }, null), '');
    });
    it('englisch ohne deutsche Formnamen', () => {
        const html = bau('en')({ en: 'Dondozo' }, final);
        assert.match(html, /Curly Form[\s\S]*Droopy Form[\s\S]*Stretchy Form/);
        assert.doesNotMatch(html, /Gebogene|Heerashai/);
    });
    it('steht im Detail unter den Speed-Tiers', () => {
        assert.match(Q, /\$\{speedTierRow\(e, topBuildFinal\(e, block\)\)\}\s*\$\{nigiragiKasten\(e, topBuildFinal\(e, block\)\)\}/);
    });
});
