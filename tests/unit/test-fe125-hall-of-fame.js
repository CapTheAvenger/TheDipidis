'use strict';
// FE-125 Hall of Fame (Hausi 19.12.2026): je Meta die Majors vom neuesten zum aeltesten,
// Archetypen nach bester Platzierung, je Archetyp die drei besten Listen; Text im
// PTCGL-Format. Ausgefuehrt mit dem echten Erzeuger und dem echten Seitenmodul.
const assert = require('assert');
const fs = require('fs');
const path = require('path');
const { describe, it } = require('node:test');
const ROOT = path.join(__dirname, '..', '..');
const B = require('../../scripts/build_hall_of_fame.js');
const HOF = require('../../js/hall-of-fame.js');

const Z = (tid, datum, platz, spieler, arch, karte, n) => ({
    tournament_id: tid, tournament_name: 'Regional ' + tid + ' – Limitless', tournament_date: datum, place: String(platz),
    player_name: spieler, deck_archetype: arch, deck_slug: '', wins: '5', losses: '1', ties: '0',
    card_name: karte, set_code: 'SCR', set_number: '57', count: String(n), type: 'Basic', spielerzahl: '', quelle: 'papier'
});

describe('FE-125: Erzeuger', () => {
    const zeilen = [
        Z('0081', '2026-11-20', 5, 'A', 'Slowking', 'Slowpoke', 4),
        Z('0082', '2026-11-28', 9, 'B', 'Dragapult', 'Dreepy', 4),
        Z('0082', '2026-11-28', 2, 'C', 'Slowking', 'Slowpoke', 4),
        Z('0082', '2026-11-28', 1, 'D', 'Dragapult', 'Dreepy', 4),
        Z('0082', '2026-11-28', 30, 'E', 'Dragapult', 'Dreepy', 3),
        Z('0082', '2026-11-28', 12, 'F', 'Dragapult', 'Dreepy', 2),
        Z('0082', '2026-11-28', 1, 'D', 'Dragapult', 'Drakloak', 4),
        Z('0082', '2026-11-28', 3, 'G3', 'Crustle', 'Dwebble', 4),
        Z('0082', '2026-11-28', 40, 'G40', 'Crustle', 'Dwebble', 4),
        Z('0082', '2026-11-28', 41, 'G41', 'Crustle', 'Dwebble', 4),
        Z('0082', '2026-11-28', 42, 'G42', 'Crustle', 'Dwebble', 4),
        Z('0082', '2026-11-28', 43, 'G43', 'Crustle', 'Dwebble', 4),
        Z('0082', '2026-11-28', 44, 'G44', 'Crustle', 'Dwebble', 4)
    ];
    const t = B.turniereBauen(zeilen, new Map([['0082', 2692]]));
    it('Turniere vom neuesten zum aeltesten', () => {
        assert.strictEqual(t.map((x) => x.id).join(','), '0082,0081');
        assert.strictEqual(t[0].name, 'Regional 0082');
        assert.strictEqual(t[0].spieler, 2692);
    });
    it('Archetypen nach bester Platzierung, Top 3 je Archetyp nach Platz', () => {
        assert.strictEqual(t[0].archetypen.map((a) => a.name + ':' + a.bester + ':' + a.listen).join(','), 'Dragapult:1:4,Slowking:2:1,Crustle:3:6');
        const top = t[0].archetypen[0].top;
        assert.strictEqual(top.map((l) => l.platz).join(','), '1,9,12');
        assert.strictEqual(top[0].karten.length, 2, 'eine Liste sammelt alle ihre Karten');
    });
    it('CSV mit Komma und Anfuehrungszeichen im Namen', () => {
        const r = B.csvLesen('a,b\n"N\'s Zoroark, ""Test""",2\n');
        assert.strictEqual(r[0].a, 'N\'s Zoroark, "Test"');
        assert.strictEqual(r[0].b, '2');
    });
});

describe('FE-125: Text im PTCGL-Format', () => {
    it('Pokémon, Trainer, Energy mit Summen; Basis-Energie zaehlt als Energie', () => {
        const txt = HOF._logik.listeAlsText([
            ['Basic', 'Slowpoke', 'SCR', '57', 4], ['Stage 1', 'Slowking', 'SCR', '58', 3],
            ['Item', 'Ultra Ball', 'MEG', '131', 4], ['Supporter', "Lillie's Determination", 'MEG', '119', 4],
            ['', 'Psychic Energy', 'MEE', '13', 4], ['Special Energy', 'Telepathic Psychic Energy', 'POR', '88', 2]
        ]);
        assert.strictEqual(txt, 'Pokémon: 7\n4 Slowpoke SCR 57\n3 Slowking SCR 58\n\nTrainer: 8\n4 Ultra Ball MEG 131\n4 Lillie\'s Determination MEG 119\n\nEnergy: 6\n4 Psychic Energy MEE 13\n2 Telepathic Psychic Energy POR 88');
    });
});

describe('FE-125: ausgelieferte Daten', () => {
    const dir = path.join(ROOT, 'data', 'hall_of_fame');
    const index = JSON.parse(fs.readFileSync(path.join(dir, 'index.json'), 'utf8'));
    it('jedes Meta im Index hat seine Datei, mindestens eines ist da', () => {
        assert.ok(index.metas.length >= 1);
        for (const m of index.metas) assert.ok(fs.existsSync(path.join(dir, m.datei)), m.datei);
    });
    it('in jeder Datei: Turniere absteigend, Archetypen nach bestem Platz, hoechstens 3 Listen, Konsens hoechstens 60', () => {
        for (const m of index.metas) {
            const d = JSON.parse(fs.readFileSync(path.join(dir, m.datei), 'utf8'));
            for (let i = 1; i < d.turniere.length; i++) assert.ok(d.turniere[i - 1].datum >= d.turniere[i].datum, m.meta + ' Reihenfolge');
            for (const t of d.turniere) {
                for (let i = 1; i < t.archetypen.length; i++) assert.ok(t.archetypen[i - 1].bester <= t.archetypen[i].bester, t.name);
                for (const a of t.archetypen) {
                    assert.ok(a.top.length >= 1 && a.top.length <= 3, a.name);
                    assert.strictEqual(a.top[0].platz, a.bester);
                }
            }
            for (const [a, k] of Object.entries(d.konsens || {})) {
                const n = k.karten.reduce((s, c) => s + c[4], 0);
                assert.ok(n > 0 && n <= 60, m.meta + ' / ' + a + ': ' + n);
            }
        }
    });
});
