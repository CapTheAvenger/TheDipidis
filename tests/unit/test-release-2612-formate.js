'use strict';
/* Release 26.12.2026 — DA-97: ein vergangenes Format baut und zeigt aus SEINEN
   Listen. FE-137: Japan baut nie aus internationalen Einzellisten. DA-93: der
   Umzug alter intl:-Kennungen zaehlt dazu, statt den Bestand zu ueberschreiben.
   Ausgefuehrt wird der echte Code, die Quelle ist nachgestellt. */
const assert = require('node:assert/strict');
const { describe, it } = require('node:test');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const W = path.join(__dirname, '..', '..');
const K = require('../../js/decklisten-kompakt.js');
const lies = (f) => fs.readFileSync(path.join(W, 'js', f), 'utf8');

function auszug(meta, tid, lim, datum, spieler) {
    return [K.KENNUNG,
        'S\ttournament_id\tlimitless_tournament_id\ttournament_date\tmeta\tplace\tplayer_name\tdeck_archetype\tcard_name\tset_code\tset_number\tcount\ttype\tquelle',
        'K\tcard_name\tset_code\tset_number\ttype',
        'D\ttournament_id\tlimitless_tournament_id\ttournament_date\tmeta\tplace\tplayer_name\tdeck_archetype\tquelle',
        'k\tDreepy\tTWM\t128\tBasic',
        `d\t${tid}\t${lim}\t${datum}\t${meta}\t1\t${spieler}\tDragapult\tpapier\t0:4`, 'E\t1', ''].join('\n');
}
const DATEIEN = {
    'neu.txt': auszug('TEF-DLR', '0083', '587', '2026-12-04', 'Neu'),
    'alt.txt': auszug('TEF-PBL', '0071', '576', '2026-08-28', 'Alt'),
};
const VERZEICHNIS = { auszuege: [
    { schluessel: 'TEF-DLR_2026-12', meta: 'TEF-DLR', monat: '2026-12', datei: 'neu.txt' },
    { schluessel: 'TEF-PBL_2026-08', meta: 'TEF-PBL', monat: '2026-08', datei: 'alt.txt' }] };

async function motor(stoerung = {}) {
    const geholt = [];
    const antwort = (ok, t) => ({ ok, status: ok ? 200 : 404, text: async () => t, json: async () => JSON.parse(t) });
    const ctx = {
        console: { log() {}, warn() {}, error() {} }, setTimeout, Promise, DecklistenKompakt: K,
        Papa: { parse: (u, o) => o.complete({ data: [] }) },
        fetch: async (u) => {
            const r = u.replace(/\?.*$/, '').replace(/^data\//, '');
            geholt.push(r);
            if (r.endsWith('_verzeichnis.json')) return antwort(true, JSON.stringify(VERZEICHNIS));
            if (DATEIEN[r] && !(stoerung.aus || []).includes(r)) return antwort(true, DATEIEN[r]);
            return antwort(false, '');
        },
        _formatWindow: { oldest_legal_set: 'TEF', current_set: 'DLR' },
    };
    ctx.window = ctx;
    vm.createContext(ctx);
    vm.runInContext(lies('deck-builder-consistency.js'), ctx);
    return { B: ctx.MostConsistencyBuilder, geholt, stoerung };
}
const wer = (l) => Array.from(l, (x) => x.player_name + '/' + x.meta).join(',');

describe('DA-97: vergangene Formate aus den eigenen Listen', () => {
    it('ladeFormat holt den Auszug des alten Formats und nur den', async () => {
        const { B, geholt } = await motor();
        assert.equal(wer(B.listsForArchetypeMitBruecke('Dragapult', await B.ladeFormat('TEF-PBL'))), 'Alt/TEF-PBL');
        // DA-104: ein altes Format laedt den Bestand des laufenden nicht mit
        assert.ok(geholt.includes('alt.txt') && !geholt.includes('neu.txt'), geholt.join(' '));
        await B.loadData();
        // der Bestand des laufenden Formats bleibt dabei, wie er ist
        assert.equal(wer(B.listsForArchetypeMitBruecke('Dragapult')), 'Neu/TEF-DLR');
    });
    it('das laufende Format kommt aus dem geladenen Bestand, ohne zweiten Abruf', async () => {
        const { B, geholt } = await motor();
        assert.equal(wer(B.listsForArchetypeMitBruecke('Dragapult', await B.ladeFormat('tef-dlr'))), 'Neu/TEF-DLR');
        assert.equal(geholt.filter((x) => x === 'neu.txt').length, 1);
    });
    it('ein Format ohne Auszug ist leer — nie die Listen eines anderen', async () => {
        const { B } = await motor();
        const leer = await B.ladeFormat('SVI-ASC');
        assert.equal(leer.size, 0);
        assert.equal(B.listsForArchetypeMitBruecke('Dragapult', leer).length, 0);
        const erg = await B.build('Dragapult', { format: 'SVI-ASC' });
        assert.equal(erg.deck.length, 0);
        assert.equal(erg.trace[0].decision, 'no_lists_for_archetype');
    });
    it('faellt der Abruf aus, versucht es der naechste Aufruf noch einmal', async () => {
        const { B, stoerung } = await motor({ aus: ['alt.txt'] });
        await assert.rejects(B.ladeFormat('TEF-PBL'), /HTTP 404/);
        stoerung.aus = [];
        assert.equal((await B.ladeFormat('TEF-PBL')).size, 1);
    });
    it('die Liste kennt beide Turniernummern, auch die des Filters', async () => {
        const { B } = await motor();
        const [l] = B.listsForArchetypeMitBruecke('Dragapult', await B.ladeFormat('TEF-PBL'));
        assert.equal(l.tournament_id + '/' + l.limitless_id, '0071/576');
    });
    it('jedes Format mit Einzellisten steht mit seinem Schluessel im Verzeichnis', () => {
        const v = JSON.parse(fs.readFileSync(path.join(W, 'data', 'tournament_decklists_per_player_verzeichnis.json'), 'utf8'));
        assert.ok(v.auszuege.length > 1);
        v.auszuege.forEach((a) => assert.ok(a.meta && a.datei.includes(a.meta), a.datei));
    });
});

function schneide(quelle, name) {
    const start = quelle.search(new RegExp('^ *(async )?function ' + name + '\\(', 'm'));
    assert.ok(start >= 0, name + ' nicht gefunden');
    let tiefe = 0;
    for (let i = quelle.indexOf('{', quelle.indexOf(')', start)); i < quelle.length; i++) {
        if (quelle[i] === '{') tiefe++;
        if (quelle[i] === '}' && --tiefe === 0) return quelle.slice(start, i + 1);
    }
    throw new Error(name);
}

describe('FE-137 / DA-97: woraus „Max Consistency" bauen darf', () => {
    async function lauf(source, format) {
        const rufe = [];
        const ctx = {
            console: { log() {}, warn() {}, error() {} }, devLog() {},
            document: { getElementById: (id) => (id === 'pastMetaFormatFilter' ? { value: format } : null) },
            _loadFormatWindowForBuilder: async () => ({ in_person_legal_date: '2026-11-20' }),
            _builderVariante: () => null,
            MostConsistencyBuilder: { build: async (a, o) => { rufe.push(o); throw new Error('stopp'); } },
        };
        ctx.window = ctx;
        vm.createContext(ctx);
        vm.runInContext(schneide(lies('app-deck-builder.js'), '_runMostConsistencyBuilderPath') + '\nthis.F = _runMostConsistencyBuilderPath;', ctx);
        return { erg: await ctx.F(source, 'Dragapult'), rufe };
    }
    it('Japan baut nicht aus internationalen Listen', async () => {
        const { erg, rufe } = await lauf('cityLeague');
        assert.equal(erg.applied, false);
        assert.equal(erg.reason, 'japan-ohne-einzellisten');
        assert.equal(rufe.length, 0);
    });
    it('Vergangenes Meta baut aus dem gewaehlten Format, nie aus dem heutigen', async () => {
        const { rufe } = await lauf('pastMeta', 'TEF-PBL');
        assert.equal(rufe.length, 1);
        assert.equal(rufe[0].format, 'TEF-PBL');
        assert.equal(rufe[0].minDate, null);
        const alle = await lauf('pastMeta', 'all');
        assert.equal(alle.rufe.length, 0);
        assert.equal(alle.erg.reason, 'mehrere-formate');
    });
    it('das Aktuelle Meta bleibt beim laufenden Format mit seiner Datumsgrenze', async () => {
        const { rufe } = await lauf('currentMeta');
        assert.equal(rufe[0].format, null);
        assert.equal(rufe[0].minDate, '2026-11-20');
    });
});

describe('DA-93/DA-104: der Umzug alter intl:-Kennungen zaehlt dazu, auch bei zwei Geraeten', () => {
    class FieldPath { constructor(...t) { this.t = t; } }
    /* Firestore im Kleinen: runTransaction liest, schreibt und wiederholt, wenn das Dokument sich dazwischen geaendert hat. */
    function server(doc) {
        const S = { doc: JSON.parse(JSON.stringify(doc)), v: 0, schreiben: 0 };
        const ref = {};
        S.db = { collection: () => ({ doc: () => ref }), runTransaction: async (f) => {
            for (;;) {
                const v = S.v; let upd = null;
                const erg = await f({ get: async () => { const d = JSON.parse(JSON.stringify(S.doc)); await new Promise((r) => setTimeout(r, 2)); return { exists: true, data: () => d }; }, update: (_r, ...a) => { upd = a; } });
                if (v !== S.v) continue;
                if (upd) { S.v++; S.schreiben++; for (let i = 0; i < upd.length; i += 2) { const [k, w] = [upd[i], upd[i + 1]]; if (!(k instanceof FieldPath)) S.doc[k] = w; else if (w === 'WEG') delete S.doc[k.t[0]][k.t[1]]; else S.doc[k.t[0]][k.t[1]] = w; } }
                return erg;
            }
        } };
        return S;
    }
    const KARTEN = [{ name: 'Abra', set: 'MEG', number: '54', type: 'Basic' }, { name: 'Mr. Mime', set: 'PRE', number: '9', type: 'Basic' }, { name: 'Dreepy', set: 'TWM', number: '128', type: 'Basic' },
        { name: 'Munkidori', set: 'TWM', number: '95', type: 'Basic' }, { name: 'Munkidori', set: 'ASC', number: '99', type: 'Basic' }, { name: 'Max Rod', set: 'PRE', number: '116', type: 'Item' }, { name: 'Max Rod', set: 'DRI', number: '1', type: 'Item' }];
    function geraet(S) {
        const ctx = { console: { log() {}, warn() {}, error() {} }, firebase: { firestore: { FieldPath, FieldValue: { delete: () => 'WEG' } } }, allCardsDatabase: KARTEN, db: S.db,
            userCollection: new Set(S.doc.collection), userCollectionCounts: new Map(Object.entries(S.doc.collectionCounts)) };
        ctx.window = ctx; vm.createContext(ctx);
        const q = lies('firebase-globals.js');
        vm.runInContext(schneide(q, '_intlKarte') + '\n' + schneide(q, '_runIntlIdMigration') + '\nthis.F = _runIntlIdMigration;', ctx);
        return ctx;
    }
    it('vorhandener Bestand bleibt, Unaufloesbares bleibt stehen, eine Karte ohne Zaehler zaehlt als eine', async () => {
        const S = server({ collection: ['intl:MEG-54', 'intl:mr. mime', 'Mr. Mime|PRE|9', 'intl:gibtsnicht', 'Abra|MEG|54'], collectionCounts: { 'intl:MEG-54': 2, 'intl:mr. mime': 1, 'Mr. Mime|PRE|9': 3, 'intl:gibtsnicht': 1 } });
        const g = geraet(S); await g.F('u');
        assert.deepEqual(S.doc.collectionCounts, { 'Mr. Mime|PRE|9': 4, 'intl:gibtsnicht': 1, 'Abra|MEG|54': 3 });
        assert.deepEqual([...S.doc.collection].sort(), ['Abra|MEG|54', 'Mr. Mime|PRE|9', 'intl:gibtsnicht']);
        assert.equal(S.schreiben, 1, 'Umzug und Loeschen gehoeren in EINEN Schreibvorgang');
        assert.equal(g.userCollectionCounts.get('Abra|MEG|54'), 3); assert.ok(g.userCollection.has('intl:gibtsnicht'));
    });
    it('zwei Geraete gleichzeitig: aus drei Karten werden drei', async () => {
        const S = server({ collection: ['intl:MEG-54'], collectionCounts: { 'intl:MEG-54': 3 } });
        const a = geraet(S), b = geraet(S);
        await Promise.all([a.F('u'), b.F('u'), a.F('u')]);
        assert.deepEqual(S.doc.collectionCounts, { 'Abra|MEG|54': 3 });
    });
    it('Drucke in jeder Schreibweise; ein Pokémon-Name mit mehreren Karten wird nicht geraten', async () => {
        const S = server({ collection: ['intl:Dreepy|TWM|128', 'intl:XXX-1|MEG-54', 'intl:munkidori', 'intl:max rod'], collectionCounts: {} });
        await geraet(S).F('u');
        assert.deepEqual([...S.doc.collection].sort(), ['Abra|MEG|54', 'Dreepy|TWM|128', 'Max Rod|PRE|116', 'intl:munkidori']);
    });
    it('verschachtelte Zaehler: nichts anfassen, bis sie zusammengefaltet sind', async () => {
        const doc = { collection: ['intl:PRE-9'], collectionCounts: { 'Mr': { ' Mime|PRE|9': 5 }, 'intl:PRE-9': 2 } };
        const S = server(doc); await geraet(S).F('u');
        assert.deepEqual(S.doc, doc);
        const q = lies('firebase-globals.js');
        assert.ok(q.indexOf("window._zaehlerGefaltet = collapseNestedCounts('collectionCounts'") < q.lastIndexOf('_scheduleIntlIdMigration(userId);'));
    });
});

describe('DA-104: Umzug, der auch ankommt', () => {
    it('der Lader laesst alte intl:-Kennungen durch', () => {
        const m = /const rawCollection = Array\.isArray\(data\.collection\) \? data\.collection\.filter\((v => [^\n]*?)\) : \[\];/.exec(lies('firebase-globals.js'));
        assert.ok(m, 'der Filter des Laders ist umgebaut');
        const f = new Function('return ' + m[1])();
        assert.deepEqual(['Abra|MEG|54', 'intl:MEG-54', 'kaputt', 7].filter(f), ['Abra|MEG|54', 'intl:MEG-54']);
    });
});

describe('DA-104: erfolgreichste Liste in vergangenen Formaten', () => {
    const el = () => ({ innerHTML: '', classList: { add() {}, remove() {} } });
    const liste = (place, datum, name, deck) => ({ place, tournament_date: datum, player_name: name, deck_archetype: deck, wins: 5, losses: 1, ties: 0, cards: [] });
    async function zeig(archetyp, format, bestand) {
        const knoten = { pastMetaMostSuccessfulSection: el(), pastMetaMostSuccessfulBody: el() };
        const ctx = { console, document: { getElementById: (id) => knoten[id] || null }, pastMetaEinFormat: () => true, t: (k) => k, zahlKomma: String,
            _formatWindow: { oldest_legal_set: 'TEF', current_set: 'DLR' }, _pmConsolidateCards: () => [], _pmListWinRate: () => 0, _pmCleanTournamentName: String, sortCardsByType: (x) => x,
            MostConsistencyBuilder: { loadData() {}, ladeFormat: async () => new Map(Object.entries(bestand)), listsForArchetypeMitBruecke: (a, b) => b.get(a) || [] } };
        ctx.window = ctx; vm.createContext(ctx);
        vm.runInContext(schneide(lies('app-past-meta.js'), 'renderPastMetaMostSuccessfulList') + '\nthis.F = renderPastMetaMostSuccessfulList;', ctx);
        await ctx.F(archetyp, format, 'all').catch(() => {});
        return { beste: ctx.pastMetaMostSuccessfulList, html: knoten.pastMetaMostSuccessfulBody.innerHTML };
    }
    const LISTEN = { 'Ancient Box': [liste(1, '2024-01-10', 'Sieger', 'Ancient Box'), liste(71, '2024-03-10', 'Letzter', 'Ancient Box')], 'Ancient Box Koraidon': [liste(3, '2024-02-10', 'Dritter', 'Ancient Box Koraidon')] };
    it('abgeschlossenes Format: beste Platzierung ueber alle Turniere; laufendes: das juengste Turnier', async () => {
        assert.equal((await zeig('Ancient Box', 'BRS-TEF', LISTEN)).beste.player_name, 'Sieger');
        assert.equal((await zeig('Ancient Box', 'TEF-DLR', LISTEN)).beste.player_name, 'Letzter');
    });
    it('eine Familie zeigt die beste Liste ihrer Varianten', async () => {
        assert.equal((await zeig(['Ancient Box Koraidon', 'Gibt es nicht'], 'BRS-TEF', LISTEN)).beste.player_name, 'Dritter');
    });
    it('ohne Listen sagt der Satz, ob das Format oder nur das Deck keine hat', async () => {
        assert.match((await zeig('X', 'BRS-TEF', {})).html, /mostSuccessfulNoFormat/);
        assert.match((await zeig('X', 'BRS-TEF', LISTEN)).html, /mostSuccessfulNoLists/);
    });
});

describe('Abnahme 26.12.: späte Antwort und Enter ohne Eingabe', () => {
    const feld = () => ({ innerHTML: '', hidden: false, dataset: {}, classList: { add() {}, remove() {} }, setAttribute() {},
        querySelector() { return this.innerHTML ? { dataset: { name: 'Dragapult' } } : null; } });
    it('eine späte Antwort überschreibt die neue Auswahl nicht', async () => {
        const knoten = { pastMetaMostSuccessfulSection: feld(), pastMetaMostSuccessfulBody: feld() };
        const warten = {};
        const gezeigt = [];
        const ctx = {
            console, document: { getElementById: (id) => knoten[id] || null }, pastMetaEinFormat: () => true,
            MostConsistencyBuilder: {
                loadData() {}, ladeFormat: (f) => new Promise((r) => { warten[f] = () => r(f); }),
                listsForArchetypeMitBruecke: (a, b) => { gezeigt.push(b); return []; },
            },
        };
        ctx.window = ctx; vm.createContext(ctx);
        vm.runInContext(schneide(lies('app-past-meta.js'), 'renderPastMetaMostSuccessfulList') + '\nthis.F = renderPastMetaMostSuccessfulList;', ctx);
        ctx.pastMetaMostSuccessfulList = { alt: true };
        const erst = ctx.F('Dragapult', 'TEF-PBL', 'all');
        assert.equal(ctx.pastMetaMostSuccessfulList, null, 'während des Ladens gilt die alte Liste nicht mehr');
        const dann = ctx.F('Dragapult', 'TEF-CRI', 'all');
        warten['TEF-CRI'](); await dann;
        warten['TEF-PBL'](); await erst;
        assert.deepEqual(gezeigt, ['TEF-CRI']);
    });
    it('Enter wählt nur aus, wenn getippt wurde', () => {
        const knoten = { 'mc-my-deck-vorschlaege': feld(), 'mc-my-deck': feld() };
        const gewaehlt = [];
        const ctx = { document: { getElementById: (id) => knoten[id] }, esc: String, setTimeout() {},
            _shareList: [{ name: 'Dragapult' }, { name: 'Mega Excadrill' }], _waehleMyDeckAus: (li) => gewaehlt.push(li.dataset.name) };
        vm.createContext(ctx);
        vm.runInContext(['_trefferListe', '_myDeckVorschlaege', '_versteckeMyDeckVorschlaege', '_zeigeMyDeckVorschlaege', '_myDeckTaste']
            .map((n) => schneide(lies('app-meta-call.js'), n)).join('\n') + '\nthis.Z = _zeigeMyDeckVorschlaege; this.T = _myDeckTaste;', ctx);
        const enter = { key: 'Enter', preventDefault() {} };
        ctx.Z('Mega Excadrill', true); ctx.T(enter);
        assert.deepEqual(gewaehlt, []);
        ctx.Z('Drag'); ctx.T(enter);
        assert.deepEqual(gewaehlt, ['Dragapult']);
    });
});

describe('DA-101, Abnahme 26.12.: ein Name, eine Rechnung im Meta Call', () => {
    const q = lies('app-meta-call.js').replace(/\/\*[\s\S]*?\*\//g, '');
    it('Day-2-Win-Rate: gezeigt wird die Rechnung von Limitless Labs, der Multiplikator bleibt', () => {
        assert.ok(/zahlKomma\(r\.d2WrAnzeige\)/.test(q) && !/zahlKomma\(r\.d2WrPct\)/.test(q));
        assert.ok(/sumMp \+= _labsDeckWrMp\(r, 'day2_'\)/.test(q) && /_d2WrMultiplier\(d2WrPct, /.test(q));
    });
    it('Siegchance (Schätzung): überall ohne Ties, auch in der Begründung', () => {
        assert.ok(/anzeige: _anzeigeQuote\(m\)/.test(q) && /mu\.anzeige\.toFixed/.test(q));
        assert.ok(!/Siegchance \(Schätzung\)[^'`]*Ties zählen/.test(q) && !/gegen dieses Deck \(Ties zählen mit\)/.test(q));
    });
});
