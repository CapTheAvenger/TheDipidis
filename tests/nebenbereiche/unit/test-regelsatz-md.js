'use strict';
/* Regelsatz M-D (02.12.2026; Hausi 04.12.: „alle Änderungen von M-D …
   vernünftig auf meiner Seite wiedergespiegelt?“). Gehalten wird:
   (1) die Korrekturdatei ist in den Ressourcen angekommen — gegen die
       Datei, nicht gegen abgeschriebene Werte;
   (2) der Schadensrechner kennt die neuen Items und Fähigkeiten — die
       Funktion wird ausgeführt, verglichen wird mit und ohne. */
const { describe, it } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const vm = require('vm');
const ROOT = path.join(__dirname, '..', '..', '..');
const lies = f => JSON.parse(fs.readFileSync(path.join(ROOT, f), 'utf8'));
const KORR = lies('data/champions_regelsatz_korrekturen.json');
const RES = lies('data/champions_resources.json');
const DEX = lies('data/champions_pokedex.json');
const CHART = lies('data/champions_type_chart.json');
const sb = { console }; sb.window = sb; vm.createContext(sb);
vm.runInContext(fs.readFileSync(path.join(ROOT, 'js', 'champions-damage.js'), 'utf8'), sb);
const D = sb.ChampionsDamage; const eff = D.makeChart(CHART);
const finde = (cat, en) => RES.entries.find(e => e.cat === cat && e.en === en);

describe('M-D — Korrekturen stehen in den Ressourcen', () => {
    it('jede Attacken-Korrektur gilt', () => {
        const a = Object.entries(KORR.attacken || {});
        assert.ok(a.length >= 5);
        for (const [en, k] of a) {
            const e = finde('move', en);
            assert.ok(e, 'Attacke fehlt: ' + en);
            for (const f of ['accuracy', 'power', 'pp', 'en_effect', 'de_effect']) if (f in k) assert.equal(e[f], k[f], `${en}.${f}`);
        }
    });
    it('jede Fähigkeit des Regelsatzes ist nachschlagbar, mit deutschem Text', () => {
        for (const [en, k] of Object.entries(KORR.faehigkeiten || {})) {
            const e = finde('ability', en);
            assert.ok(e, 'Fähigkeit fehlt: ' + en);
            assert.ok((e.de_effect || '').trim(), 'ohne deutschen Text: ' + en);
            if (k.de_effect) assert.equal(e.de_effect, k.de_effect, en);
        }
    });
    it('die Zähler im Kopf stimmen mit den Einträgen', () => {
        const n = RES.entries.filter(e => e.cat === 'ability').length;
        assert.equal(RES._meta.counts.ability, n);
    });
});

describe('M-D — Schadensrechner kennt die neuen Items und Fähigkeiten', () => {
    const mon = n => DEX.entries.find(e => e.en === n);
    function schaden(angreifer, attacke, verteidiger, a = {}, d = {}) {
        const am = mon(angreifer), dm = mon(verteidiger), mv = finde('move', attacke);
        return D.damageRange({
            move: mv,
            attackerStats: D.buildStats(am, { atk: 32, spa: 32 }, 'Hardy'),
            defenderStats: D.buildStats(dm, { hp: 32 }, 'Hardy'),
            attackerTypes: [am.t1, am.t2].filter(Boolean),
            effectiveness: eff(mv.type, [dm.t1, dm.t2].filter(Boolean)),
            attacker: Object.assign({ boosts: {} }, a), defender: Object.assign({ boosts: {} }, d),
        }).max;
    }
    const verh = (x, y) => Math.round(x / y * 100) / 100;
    it('Wahlband ×1,5 physisch, Wahlglas ×1,5 speziell', () => {
        const ohne = schaden('Dondozo', 'Wave Crash', 'Kingambit');
        assert.ok(Math.abs(verh(schaden('Dondozo', 'Wave Crash', 'Kingambit', { item: 'Choice Band' }), ohne) - 1.5) < 0.05);
        const sOhne = schaden('Heatran', 'Flamethrower', 'Kingambit');
        assert.ok(Math.abs(verh(schaden('Heatran', 'Flamethrower', 'Kingambit', { item: 'Choice Specs' }), sOhne) - 1.5) < 0.05);
        assert.equal(schaden('Heatran', 'Flamethrower', 'Kingambit', { item: 'Choice Band' }), sOhne);
    });
    it('Offensivweste senkt nur speziellen Schaden', () => {
        const s = schaden('Heatran', 'Flamethrower', 'Kingambit');
        assert.ok(schaden('Heatran', 'Flamethrower', 'Kingambit', {}, { item: 'Assault Vest' }) < s * 0.72);
        const p = schaden('Dondozo', 'Wave Crash', 'Kingambit');
        assert.equal(schaden('Dondozo', 'Wave Crash', 'Kingambit', {}, { item: 'Assault Vest' }), p);
    });
    it('Giftwahn verdoppelt physisch nur bei Vergiftung (Champions ×2)', () => {
        const ohne = schaden('Zangoose', 'Close Combat', 'Kingambit', { ability: 'Toxic Boost' });
        const mit = schaden('Zangoose', 'Close Combat', 'Kingambit', { ability: 'Toxic Boost', status: 'psn' });
        assert.ok(Math.abs(verh(mit, ohne) - 2) < 0.06, `${mit}/${ohne}`);
    });
    it('Transistor ×1,3, Drachenkiefer ×1,5', () => {
        const t0 = schaden('Regieleki', 'Thunderbolt', 'Kingambit');
        assert.ok(Math.abs(verh(schaden('Regieleki', 'Thunderbolt', 'Kingambit', { ability: 'Transistor' }), t0) - 1.3) < 0.05);
        const d0 = schaden('Regidrago', 'Dragon Energy', 'Dondozo');
        assert.ok(Math.abs(verh(schaden('Regidrago', 'Dragon Energy', 'Dondozo', { ability: "Dragon's Maw" }), d0) - 1.5) < 0.05);
    });
});
