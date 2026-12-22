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

describe('FE-127: alte Pokemon-Typen landen unter Pokemon', () => {
    it('VMAX, VSTAR, V-UNION und Level Up sind Pokemon, nicht Trainer', () => {
        for (const typ of ['VMAX', 'VSTAR', 'V-UNION', 'Level Up', 'Basic', 'Stage 2']) {
            assert.equal(HOF._logik.gruppe(typ, 'Irgendwas'), 'pokemon', typ);
        }
        assert.equal(HOF._logik.gruppe('Supporter', 'Iono'), 'trainer');
        assert.equal(HOF._logik.gruppe('Basic Energy', 'Darkness Energy'), 'energie');
    });
});

describe('FE-127: Sprites alter Archetypen kommen aus den Pokemon ihrer Listen', () => {
    const k = (typ, name) => [typ, name, 'XXX', '1', 1];
    it('ein Name aus mehreren Woertern wird EIN Bild, wenn eine Karte so heisst', () => {
        assert.deepEqual(B.iconsAusListen('Roaring Moon Dudunsparce',
            [k('Basic', 'Roaring Moon ex'), k('Basic', 'Dunsparce'), k('Stage 1', 'Dudunsparce'), k('Supporter', 'Penny')]),
            ['roaring-moon', 'dudunsparce']);
    });
    it('Woerter ohne Karte fallen weg, ohne Treffer bleibt die Liste leer', () => {
        assert.deepEqual(B.iconsAusListen('Raging Bolt LZ Box', [k('Basic', 'Raging Bolt ex'), k('Basic', 'Comfey')]), ['raging-bolt']);
        assert.deepEqual(B.iconsAusListen('Lost Zone Box', [k('Basic', 'Comfey'), k('Basic', 'Sableye')]), []);
    });
    it('kein Bild fuer eine halbe Art: "Iron Thorns" ergibt nicht "thorns"', () => {
        assert.deepEqual(B.iconsAusListen('Future Thorns', [k('Basic', 'Iron Thorns ex')]), []);
        assert.deepEqual(B.iconsAusListen('Palkia Noctowl', [k('Basic', 'Origin Forme Palkia VSTAR'), k('Stage 1', 'Noctowl')]), ['palkia', 'noctowl']);
    });
    it('ein Archetyp MIT Eintrag in archetype_icons.json bekommt keine eigenen Bilder', () => {
        const t = [{ archetypen: [
            { name: 'Dragapult', top: [{ karten: [k('Stage 2', 'Dragapult ex')] }] },
            { name: 'Roaring Moon Dudunsparce', top: [{ karten: [k('Basic', 'Roaring Moon ex')] }] }] }];
        const r = B.iconsFuerUnbekannte(t, { archetypes: { Dragapult: ['dragapult'] } }, null);
        assert.deepEqual(Object.keys(r), ['Roaring Moon Dudunsparce']);
    });
    it('die Seite zeigt die mitgelieferten Bilder statt zu raten', () => {
        global.ArchetypeIcons = {
            slugIconHtml: (s) => '<img data-s="' + s + '">',
            getIconHtml: () => '<img data-s="geraten">'
        };
        HOF._logik._setDaten({ icons: { 'Roaring Moon Dudunsparce': ['roaring-moon', 'dudunsparce'], 'Lost Zone Box': [] } });
        const h = HOF._logik.icon('Roaring Moon Dudunsparce');
        assert.ok(h.includes('data-s="roaring-moon"') && h.includes('data-s="dudunsparce"') && !h.includes('geraten'), h);
        assert.ok(HOF._logik.icon('Lost Zone Box').includes('hof-icon-leer'));
        assert.ok(HOF._logik.icon('Dragapult').includes('geraten'), 'bekannte Archetypen laufen weiter ueber archetype_icons.json');
        delete global.ArchetypeIcons;
        HOF._logik._setDaten(null);
    });
    it('der Bestand: kein Archetyp einer Hall-of-Fame-Datei hat ein Bild aus zwei Wortstuecken', () => {
        const dir = path.join(__dirname, '..', '..', 'data', 'hall_of_fame');
        let n = 0;
        for (const f of fs.readdirSync(dir)) {
            if (f === B.ICON_DATEI) continue;   // FE-130: die Bildliste, kein Meta
            if (f === 'index.json') continue;
            const d = JSON.parse(fs.readFileSync(path.join(dir, f), 'utf8'));
            assert.ok(d.icons && typeof d.icons === 'object', f + ' ohne icons');
            for (const [name, s] of Object.entries(d.icons)) {
                n++;
                assert.ok(s.length <= 2, name);
                for (const x of s) assert.match(x, /^[a-z0-9-]+$/, name + ': ' + x);
            }
        }
        assert.ok(n > 0, 'keine einzige mitgelieferte Bildliste — die Probe prueft nichts');
    });
});

describe('FE-130: Bilder alter Archetypen in allen Ansichten', () => {
    const vm = require('node:vm');
    async function iconsMit(dateien) {
        const ctx = { console: { warn() {} }, document: undefined,
            fetch: async (u) => {
                const n = u.split('?')[0];
                return n in dateien ? { ok: true, json: async () => dateien[n] } : { ok: false, status: 404 };
            } };
        ctx.window = ctx; ctx.globalThis = ctx;
        vm.createContext(ctx);
        vm.runInContext(fs.readFileSync(path.join(ROOT, 'js', 'archetype-icons.js'), 'utf8'), ctx);
        await ctx.ArchetypeIcons.preload();
        return (n) => [...ctx.ArchetypeIcons.getIconUrls(n)];
    }
    const KURATIERT = { _meta: { urlPrefix: 'p/', urlSuffix: '.png' }, archetypes: { Dragapult: ['dragapult'] } };
    const ALT = { 'Roaring Moon Dudunsparce': ['roaring-moon', 'dudunsparce'], 'Lost Zone Box': [], Dragapult: ['falsch'] };

    it('kuratiert schlaegt Altliste, Altliste schlaegt Raten', async () => {
        const u = await iconsMit({ 'data/archetype_icons.json': KURATIERT, 'data/hall_of_fame/icons.json': ALT });
        assert.deepStrictEqual(u('Roaring Moon Dudunsparce'), ['p/roaring-moon.png', 'p/dudunsparce.png']);
        assert.deepStrictEqual(u('Dragapult'), ['p/dragapult.png']);
        assert.deepStrictEqual(u('Lost Zone Box'), [], 'leere Liste heisst: kein Bild, nicht raten');
        assert.deepStrictEqual(u('Tinkaton Mew'), ['p/tinkaton.png', 'p/mew.png'], 'unbekannt: weiter raten');
    });
    it('fehlt die Altliste, laufen die Bilder wie bisher', async () => {
        const u = await iconsMit({ 'data/archetype_icons.json': KURATIERT });
        assert.deepStrictEqual(u('Dragapult'), ['p/dragapult.png']);
        assert.deepStrictEqual(u('Tinkaton Mew'), ['p/tinkaton.png', 'p/mew.png']);
    });
    it('„Mega Golisopod ex" gibt golisopod-mega, auch fuer den Namen ohne Mega', () => {
        const k = [['Pokemon', 'Mega Golisopod ex'], ['Pokemon', 'Arboliva'], ['Pokemon', 'Mega Charizard X ex']];
        assert.deepStrictEqual(B.iconsAusListen('Golisopod Arboliva', k), ['golisopod-mega', 'arboliva']);
        assert.deepStrictEqual(B.iconsAusListen('Mega Charizard', k), ['charizard-mega-x']);
    });
    it('die ausgelieferte Altliste deckt jede Bildliste der Hall of Fame', () => {
        const dir = path.join(ROOT, 'data', 'hall_of_fame');
        const alt = JSON.parse(fs.readFileSync(path.join(dir, B.ICON_DATEI), 'utf8'));
        const index = JSON.parse(fs.readFileSync(path.join(dir, 'index.json'), 'utf8'));
        for (const m of index.metas) {
            const d = JSON.parse(fs.readFileSync(path.join(dir, m.datei), 'utf8'));
            for (const n of Object.keys(d.icons)) assert.ok(Array.isArray(alt[n]), `${m.meta}: ${n} fehlt in ${B.ICON_DATEI}`);
        }
    });
});
