/**
 * FE-88 (15.12.2026, Hausi): Archetyp-Boxen — Suche in der Box, weitere
 * Sortierungen (Name, Entwicklung, Set, Regulation Mark) und deutsche
 * Kartennamen auf der deutschen Seite.
 *
 * Die Logik wird AUSGEFUEHRT (vm), nicht gelesen. Die Wortregel der Suche
 * ist die der Kartendatenbank: kartenSucheTokenPasst wird aus
 * js/app-cards-db.js geschnitten und mitgegeben.
 */
const { describe, it } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const vm = require('vm');

const ROOT = path.join(__dirname, '..', '..');
const R = (p) => fs.readFileSync(path.join(ROOT, p), 'utf8');
const QUELLE = R('js/archetyp-box.js');
const ohneKommentare = (s) => s.replace(/\/\*[\s\S]*?\*\//g, '').replace(/(^|[^:])\/\/[^\n]*/g, '$1');

function logik() {
    const ctx = { module: { exports: {} }, console };
    vm.runInNewContext(QUELLE, ctx);
    return ctx.module.exports;
}

function tokenPasst() {
    const db = R('js/app-cards-db.js');
    const start = db.indexOf('function kartenSucheTokenPasst(');
    assert.ok(start > 0, 'kartenSucheTokenPasst nicht gefunden');
    let tiefe = 0, i = db.indexOf('{', start);
    for (; i < db.length; i++) {
        if (db[i] === '{') tiefe++;
        else if (db[i] === '}' && --tiefe === 0) break;
    }
    const ctx = {};
    vm.runInNewContext(db.slice(start, i + 1) + ';this.f = kartenSucheTokenPasst;', ctx);
    return ctx.f;
}

// Echte Karten (Set, Nummer, Name, deutscher Name, Pokédex, Stufe, Marke)
// aus data/cards_chunk_standard.json und regulation_marks.json, 15.12.2026.
const KARTEN = [
    ['Bibarel', 'BRS', '121', 'Bidifas', 400, 1, []],
    ['Buneary', 'PFL', '83', 'Haspiror', 427, 0, ['I']],
    ['Minccino', 'CRI', '72', 'Picochilla', 572, 0, ['J']],
    ['Bidoof', 'CRZ', '111', 'Bidiza', 399, 0, []],
    ['Mega Lopunny ex', 'PFL', '84', 'Mega-Schlapor-ex', 428, 1, ['I']],
    ['Buneary', 'MEG', '107', 'Haspiror', 427, 0, ['I']],
    ['Boss\'s Orders', 'MEG', '114', 'Befehl vom Boss', null, 0, ['I']],
    ['Cinccino ex', 'CRI', '73', 'Chillabell-ex', 573, 1, ['J']],
];
const SETORD = { BRS: 124, CRZ: 129, MEG: 152, PFL: 153, CRI: 156 };
const eintraege = () => KARTEN.map((r, i) => ({
    box: { id: 'b', name: 'Box' },
    k: { id: r[1] + '-' + r[2], name: r[0], set: r[1], number: r[2], typ: r[4] ? 'Pokemon' : 'Trainer', anteil: 100 - i, reihe: i },
    element: '', meta: r,
}));
const hilfen = () => {
    const nach = new Map(KARTEN.map(r => [r[1] + '-' + r[2], r]));
    return {
        lang: 'de',
        name: k => nach.get(k.id)[3],
        setOrd: s => SETORD[s] || 0,
        marke: k => nach.get(k.id)[6],
        dex: k => nach.get(k.id)[4],
        stufe: k => nach.get(k.id)[5],
    };
};
const ids = (l) => l.map(e => e.k.id);

describe('FE-88: Sortierungen', () => {
    const L = logik();

    it('Name: deutscher Name, gleiche Karte nebeneinander, neuestes Set zuerst', () => {
        const r = ids(L.sortieren(eintraege(), 'name', false, hilfen()));
        assert.deepEqual(r, ['MEG-114', 'BRS-121', 'CRZ-111', 'CRI-73', 'PFL-83', 'MEG-107', 'PFL-84', 'CRI-72']);
    });

    it('Entwicklung: Pokédex-Nummer, Basis vor Phase 1, Trainer ans Ende', () => {
        const r = ids(L.sortieren(eintraege(), 'entwicklung', false, hilfen()));
        assert.deepEqual(r, ['CRZ-111', 'BRS-121', 'PFL-83', 'MEG-107', 'PFL-84', 'CRI-72', 'CRI-73', 'MEG-114']);
    });

    it('Set: neuestes Set zuerst, darin nach Nummer', () => {
        const r = ids(L.sortieren(eintraege(), 'set', false, hilfen()));
        assert.deepEqual(r, ['CRI-72', 'CRI-73', 'PFL-83', 'PFL-84', 'MEG-107', 'MEG-114', 'CRZ-111', 'BRS-121']);
    });

    it('Regulation Mark: neueste Marke zuerst, ohne Marke zuletzt', () => {
        const r = ids(L.sortieren(eintraege(), 'marke', false, hilfen()));
        assert.deepEqual(r.slice(0, 2), ['CRI-73', 'CRI-72']);
        assert.deepEqual(r.slice(-2), ['BRS-121', 'CRZ-111']);
    });

    it('Share bleibt wie vorher (ohne Hilfen aufrufbar)', () => {
        const r = ids(L.sortieren(eintraege(), 'anteil', false));
        assert.equal(r[0], 'BRS-121');
    });
});

describe('FE-88: Suche in der Box', () => {
    const L = logik();
    const h = { tokenPasst: tokenPasst(), setKuerzel: new Set(['meg', 'pfl', 'cri', 'brs', 'crz']), deName: k => k.de };
    const k = (name, de, set, number, drucke) => ({ name, set, number, de, drucke: drucke || [] });
    const buneMeg = k('Buneary', 'Haspiror', 'MEG', '107');
    const bunePfl = k('Buneary', 'Haspiror', 'PFL', '83');
    const bidoof = k('Bidoof', 'Bidiza', 'CRZ', '111', [{ set: 'BRS', number: '120', n: 1 }]);

    it('deutscher und englischer Name finden die Karte', () => {
        assert.ok(L.suchePasst(buneMeg, 'haspiror', h));
        assert.ok(L.suchePasst(buneMeg, 'Buneary', h));
        assert.ok(!L.suchePasst(bidoof, 'haspiror', h));
    });

    it('Set + Nummer trifft genau den Druck', () => {
        assert.ok(L.suchePasst(buneMeg, 'meg 107', h));
        assert.ok(!L.suchePasst(bunePfl, 'meg 107', h));
        assert.ok(L.suchePasst(bunePfl, 'PFL83', h));
    });

    it('mehrere Woerter muessen alle passen; eine Zahl ist die Kartennummer', () => {
        assert.ok(L.suchePasst(buneMeg, 'haspiror 107', h));
        assert.ok(!L.suchePasst(bunePfl, 'haspiror 107', h));
        assert.ok(!L.suchePasst(bidoof, '11', h), '11 ist nicht 111');
    });

    it('ein anderer Druck der Karte zaehlt mit', () => {
        assert.ok(L.suchePasst(bidoof, 'brs 120', h));
    });

    it('leere Suche laesst alles durch', () => {
        assert.ok(L.suchePasst(bidoof, '   ', h));
    });
});

describe('FE-88: eingebaut', () => {
    const q = ohneKommentare(QUELLE);
    it('das Ausschneiden laesst den Code stehen', () => {
        assert.ok(q.length > QUELLE.length * 0.3);
    });
    it('die Ansicht filtert mit der Suche und sortiert mit den Hilfen', () => {
        assert.match(q, /suchePasst\(e\.k, boxSuchText, suchH\)/);
        assert.match(q, /sortieren\(eintraege, ansicht\.sort, !!eine, sortHilfen\(\)\)/);
    });
    it('Suchfeld und sechs Sortierknoepfe stehen im Filterblock', () => {
        assert.match(q, /id="abxBoxSuche"/);
        ['anteil', 'name', 'entwicklung', 'art', 'set', 'marke'].forEach(s =>
            assert.match(q, new RegExp("knopf\\('sort', '" + s + "'")));
    });
    it('alle vier Kacheln zeigen den Namen ueber nameHtml (FE-100: Print-Kachel)', () => {
        assert.equal((q.match(/\+ nameHtml\(k\)/g) || []).length, 4);
        assert.doesNotMatch(q, /esc\(k\.name\) \+ '<\/div>'/);
    });
    it('Texte in beiden Sprachen', () => {
        const i18n = R('js/i18n.js');
        ['abx.sortName', 'abx.sortEntwicklung', 'abx.sortSet', 'abx.sortMarke', 'abx.fSuche', 'abx.fSuchePlatzhalter'].forEach(key =>
            assert.equal((i18n.match(new RegExp("'" + key.replace('.', '\\.') + "':", 'g')) || []).length, 2, key));
    });
});
