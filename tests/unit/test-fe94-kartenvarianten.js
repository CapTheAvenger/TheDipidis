/**
 * FE-94 (16.12.2026, Hausi): alle Varianten eines Prints einzeln — Holo,
 * Reverse-Muster (Energie, Team Rocket, Pokéball …), Stempel, Play! Pokémon.
 * Daten: data/kartenvarianten/<SET>.json (scripts/build_kartenvarianten.py).
 * Die Regeln werden AUSGEFUEHRT; die Verdrahtung wird ohne Kommentare gelesen.
 */
const { describe, it } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');

const ROOT = path.join(__dirname, '..', '..');
const L = require(path.join(ROOT, 'js', 'archetyp-box.js'));
const ohneKommentare = (s) => s.replace(/\/\*[\s\S]*?\*\//g, '').replace(/(^|[^:])\/\/[^\n]*/g, '$1');
const Q = ohneKommentare(fs.readFileSync(path.join(ROOT, 'js', 'archetyp-box.js'), 'utf8'));
const FC = ohneKommentare(fs.readFileSync(path.join(ROOT, 'js', 'firebase-collection.js'), 'utf8'));
const FG = ohneKommentare(fs.readFileSync(path.join(ROOT, 'js', 'firebase-globals.js'), 'utf8'));
const ORDNER = path.join(ROOT, 'data', 'kartenvarianten');

describe('FE-94: Zeilen je Print', () => {
    const daten = [['holo', 0.07], ['reverse-energy', 0.22], ['reverse-team-rocket', 0.15]];
    it('Grundfassung heisst Holo, wenn der Print holo ist; Muster stehen einzeln', () => {
        const z = L.variantenZeilen(daten, true, { r: 0 }, true);
        assert.deepEqual(z.map((x) => x.key), ['n', 'reverse-energy', 'reverse-team-rocket']);
        assert.deepEqual(z.map((x) => x.name), ['Holo', 'Reverse Energie', 'Reverse Team Rocket']);
        assert.equal(z[1].preis, 0.22);
    });
    it('alter Reverse-Bestand ohne Muster bleibt als eigene Zeile sichtbar', () => {
        const z = L.variantenZeilen(daten, true, { r: 2 }, true);
        assert.equal(z[z.length - 1].key, 'r');
        assert.equal(z[z.length - 1].ohneMuster, true);
    });
    it('Bestand auf einer Reverse, die es gar nicht gibt (Radiant Collection, Shiny Vault): umbuchen statt Muster suchen', () => {
        const rc = L.variantenZeilen([['holo', 1.94]], true, { r: 1 }, true).find((x) => x.key === 'r');
        assert.deepEqual([rc.ohneMuster, rc.ersatz], [false, true]);
        const muster = L.variantenZeilen([['normal', 0.1], ['reverse-pokeball', 1]], true, { r: 1 }, true).find((x) => x.key === 'r');
        assert.deepEqual([muster.ohneMuster, muster.ersatz], [true, false]);
        const ex = L.variantenZeilen([['holo', 9], ['holo-stempel-set-logo', null]], true, { r: 1 }, true).find((x) => x.key === 'r');
        assert.deepEqual([ex.ohneMuster, ex.ersatz], [true, false], 'EX-Sets: die Reverse mit Set-Logo gibt es');
        assert.ok(!L.variantenZeilen([['holo', 1.94]], true, { r: 0 }, true).some((x) => x.key === 'r'));
    });
    it('ein schlichter Reverse ist der bisherige Reverse-Zaehler', () => {
        const z = L.variantenZeilen([['normal', 0.03], ['reverse', 0.12]], true, { r: 3 }, true);
        assert.deepEqual(z.map((x) => x.key), ['n', 'r']);
        assert.ok(!z.some((x) => x.ohneMuster));
    });
    it('ohne Daten bleibt Normal/Reverse, keine Reverse-Zeile, wenn es keinen gibt (DA-105)', () => {
        assert.deepEqual(L.variantenZeilen(null, true, {}, true).map((x) => [x.key, x.gesperrt]), [['n', false], ['r', false]]);
        assert.deepEqual(L.variantenZeilen(null, false, {}, true).map((x) => x.key), ['n']);
        assert.deepEqual(L.variantenZeilen(null, false, { r: 1 }, true).map((x) => x.key), ['n', 'r'], 'Bestand bleibt sichtbar');
    });
    it('Namen fuer Stempel und Play! Pokémon', () => {
        assert.equal(L.variantenName('stempel-play-pokemon', true), 'Play! Pokémon Stempel');
        assert.equal(L.variantenName('normal-stempel-set-logo', true), 'Normal · Stempel Set-Logo');
        assert.equal(L.variantenName('holo-cosmos', true), 'Holo Cosmos');
    });
});

describe('FE-94: Box zaehlt Varianten als Teil des Prints', () => {
    const liste = () => [{ id: 'ASC-19', set: 'ASC', number: '19', n: 0, r: 0 }];
    it('eine Variante erhoeht n und steht in v', () => {
        let l = L.druckVariante(liste(), 0, 'reverse-energy', 2);
        l = L.druckVariante(l, 0, 'n', 1);
        assert.deepEqual([l[0].n, l[0].r, l[0].v], [3, 0, { 'reverse-energy': 2 }]);
    });
    it('Normal −1 nimmt keine Variante weg, Variante auf 0 verschwindet', () => {
        let l = L.druckVariante(liste(), 0, 'reverse-energy', 1);
        l = L.druckVariante(l, 0, 'n', -1);
        assert.equal(l[0].n, 1);
        l = L.druckVariante(l, 0, 'reverse-energy', -1);
        assert.equal(l[0].n, 0);
        assert.equal(l[0].v, undefined);
    });
    it('wird der Print kleiner, schrumpfen erst die Varianten, dann der Reverse', () => {
        const d = L.teileKappen({ n: 2, r: 1, v: { 'reverse-energy': 2 } });
        assert.deepEqual([d.n, d.r, d.v], [2, 1, { 'reverse-energy': 1 }]);
    });
    it('gespeicherte Varianten ueberstehen das Normieren', () => {
        const box = { karten: [{ id: 'ASC-19', set: 'ASC', number: '19', gefordert: 4, drucke: [{ id: 'ASC-19', set: 'ASC', number: '19', n: 3, v: { 'reverse-energy': 1 } }] }] };
        assert.deepEqual(L.normiert(box.karten[0]).drucke[0].v, { 'reverse-energy': 1 });
    });
});

describe('FE-94: verdrahtet', () => {
    it('Sammlung: Varianten in collectionVariantCounts, per FieldPath', () => {
        assert.match(FC, /countFieldRef\('collectionVariantCounts', cardId, schluessel\)/);
        assert.match(FC, /collectionVariantCounts: \{\}/);
        assert.match(FG, /data\.collectionVariantCounts/);
    });
    it('das Fenster zeigt die Variantentabelle und laedt die Daten je Set', () => {
        assert.match(Q, /\+ variantenTabelle\(x, i, sk, revOk, p, rp\)/);
        assert.match(Q, /jsonHolen\('kartenvarianten\/' \+ s \+ '\.json'\)/);
        assert.match(Q, /window\.sammlungVarianteSetzen\(sk, key, ziel\)/);
    });
    it('die Daten haben die erwartete Form und ein Index nennt jede Setdatei', () => {
        const index = JSON.parse(fs.readFileSync(path.join(ORDNER, '_index.json'), 'utf8'));
        const dateien = fs.readdirSync(ORDNER).filter((f) => f !== '_index.json').map((f) => f.replace(/\.json$/, '')).sort();
        assert.deepEqual(Object.keys(index.sets).sort(), dateien);
        for (const s of dateien) {
            const d = JSON.parse(fs.readFileSync(path.join(ORDNER, s + '.json'), 'utf8'));
            assert.equal(Object.keys(d).length, index.sets[s], s);
            for (const [nr, zeilen] of Object.entries(d)) {
                assert.ok(Array.isArray(zeilen) && zeilen.length, s + ' ' + nr);
                for (const z of zeilen) {
                    assert.match(z[0], /^(normal|holo|reverse|stempel)[a-z0-9-]*$/, s + ' ' + nr);
                    assert.ok(z[1] === null || typeof z[1] === 'number', s + ' ' + nr);
                }
            }
        }
    });
});

describe('FE-94: Reihenfolge', () => {
    it('Grundfassung, dann Reverse, dann Muster — egal wie die Quelle sortiert', () => {
        const z = L.variantenZeilen([['reverse', 0.11], ['holo', 0.08], ['normal', 3.28], ['stempel-play-pokemon', 0.1]], true, {}, true);
        assert.deepEqual(z.map((x) => x.key), ['n', 'r', 'normal', 'stempel-play-pokemon']);
        assert.equal(z[0].name, 'Holo');
    });
});

describe('FE-95: Play! Pokémon Stempel zaehlt dort, wo die Kartendatenbank ihn fuehrt', () => {
    it('Schluessel wie die Prize-Pack-Kachel: Name|PPS<Serie><SET>|<Nr>', () => {
        assert.match(Q, /return \(\(r && r\.name\) \|\| \(k && k\.name\) \|\| ''\) \+ '\|PPS' \+ e\.series \+ s \+ '\|' \+ x\.number;/);
        const DB = ohneKommentare(fs.readFileSync(path.join(ROOT, 'js', 'app-cards-db.js'), 'utf8'));
        assert.match(DB, /set: `PPS\$\{e\.series\}\$\{String\(c\.set\)\.toUpperCase\(\)\}`/);
        assert.match(DB, /const cardId = `\$\{card\.name\}\|\$\{ppsSet\}\|\$\{ppsNumber\}`;/);
    });
    it('Fenster liest und schreibt den Play!-Stempel ueber diesen Schluessel', () => {
        assert.match(Q, /if \(key === PLAY_STEMPEL && x && x\.pk\) return besitzIn\(x\.pk\) \+ alterPlayStempel\(sk\);/);
        assert.match(Q, /window\.sammlungZahlSetzen\(x\.pk, ziel, 'normal'\);/);
        assert.match(Q, /x\.pk = prizePackSchluessel\(x, k\);/);
    });
    it('Bestand aus der FE-94-Ablage zieht an den richtigen Platz um', () => {
        assert.match(Q, /window\.sammlungZahlSetzen\(pk, besitzIn\(pk\) \+ alt, 'normal'\);\s*window\.sammlungVarianteSetzen\(sk, PLAY_STEMPEL, 0\);/);
    });
});

describe('FE-96: das Kartenfenster rechnet nicht je Klick die ganze Ansicht neu', () => {
    it('bei offenem Fenster zeichnet erst das Schliessen die Ansicht', () => {
        assert.match(Q, /schreiben\(neu\);\s*if \(fenster\) return;\s*zeichnen\(\);/);
        assert.match(Q, /fenster = null;\s*const d = el\('abxVertDialog'\);\s*if \(d\) d\.classList\.add\('d-none'\);\s*if \(warSammlung\) \{[\s\S]*?return;\s*\}\s*zeichnen\(\);\s*\}/);
    });
    it('Drucke je Karte werden gemerkt, die Spielbox nur bei geaenderten Boxen neu gerechnet', () => {
        assert.match(Q, /if \(bestandsDruckeCache\.has\(id\)\) return bestandsDruckeCache\.get\(id\);/);
        assert.match(Q, /spielboxMerker\.stand === boxenStand/);
        assert.match(Q, /if \(i >= 0\) boxen\[i\] = box; else boxen\.push\(box\);\s*boxenStand\+\+;/);
    });
});

describe('FE-97: Sammlung in der Kartendatenbank ueber dasselbe Fenster', () => {
    const DB2 = ohneKommentare(fs.readFileSync(path.join(ROOT, 'js', 'app-deck-builder.js'), 'utf8'));
    const CDB = ohneKommentare(fs.readFileSync(path.join(ROOT, 'js', 'app-cards-db.js'), 'utf8'));
    it('Bildansicht und Bestandspille oeffnen das Sammlungsfenster', () => {
        assert.match(DB2, /onclick="ArchetypBox\.sammlungOeffnen\(/);
        assert.match(DB2, /t\('action\.sammlungBearbeiten'\)\.replace\('\{n\}', _sammelN\)/);
        assert.match(CDB, /event\.stopPropagation\(\);ArchetypBox\.sammlungOeffnen\(/);
    });
    it('ohne Box-Spalte, mit Wunschliste, Limitless, Proxy und Cardmarket je Print', () => {
        assert.match(Q, /if \(fenster\.modus === 'sammlung'\) \{ sammlungFensterZeichnen\(d\); return; \}/);
        assert.match(Q, /\+ variantenTabelle\(x, i, sk, revOk, p, rp, true\)/);
        assert.match(Q, /\(nurSammlung \? tauschZeile\(tauschId\(sk, z\.key\)[^\n]*\n\s*: zaehlerHtml\('b', i, bw,/); // FE-103: im Sammlungsmodus Tausch statt Box
        for (const k of ['wunschKnopf\\(sk, 1, i, true\\)', 'abx-knopf-limitless', "_fAktion\\(\\\\'proxy\\\\',", "_fAktion\\(\\\\'cardmarket\\\\',"]) {
            assert.match(Q, new RegExp(k), k);
        }
    });
    it('Sammlungszaehler schreiben ueber den Schluessel des Prints, nicht ueber eine Box', () => {
        assert.match(Q, /if \(art === 's'\) \{\s*const sk = x\.sk;/);
    });
});

describe('DA-91: eine Fassung aus einem Fertigdeck sagt, woher sie kommt', () => {
    it('DRI 20 ohne Folie traegt „League Battle Deck“, die uebrigen Zeilen nicht', () => {
        const dri = JSON.parse(fs.readFileSync(path.join(ORDNER, 'DRI.json'), 'utf8'));
        const z = L.variantenZeilen(dri['20'], true, {}, true);
        assert.equal(z.find((x) => x.key === 'normal').name, 'Normal · League Battle Deck');
        assert.equal(z.filter((x) => /League Battle Deck/.test(x.name)).length, 1);
        // der Schluessel, unter dem die Sammlung zaehlt, bleibt derselbe
        assert.equal(z.find((x) => x.key === 'normal').schluessel, 'normal');
    });
});
