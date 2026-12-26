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
        const { B } = await motor();
        assert.equal(wer(B.listsForArchetypeMitBruecke('Dragapult', await B.ladeFormat('TEF-PBL'))), 'Alt/TEF-PBL');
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

describe('DA-93: der Umzug alter intl:-Kennungen zaehlt dazu', () => {
    it('vorhandener Bestand unter der richtigen Kennung bleibt erhalten', async () => {
        const args = [];
        class FieldPath { constructor(...t) { this.t = t; } }
        const ctx = {
            console: { log() {}, warn() {}, error() {} },
            firebase: { firestore: { FieldPath, FieldValue: { delete: () => 'WEG', increment: (n) => '+' + n } } },
            userCollection: new Set(['intl:MEG-54', 'intl:mr. mime', 'Mr. Mime|PRE|9', 'intl:gibtsnicht']),
            userCollectionCounts: new Map([['intl:MEG-54', 2], ['intl:mr. mime', 1], ['Mr. Mime|PRE|9', 3], ['intl:gibtsnicht', 1]]),
            allCardsDatabase: [{ name: 'Abra', set: 'MEG', number: '54' }, { name: 'Mr. Mime', set: 'PRE', number: '9' }],
            db: { collection: () => ({ doc: () => ({ update: async (...a) => { args.push(a); } }) }) },
        };
        ctx.window = ctx;
        vm.createContext(ctx);
        vm.runInContext(schneide(lies('firebase-globals.js'), '_runIntlIdMigration') + '\n_runIntlIdMigration("u");', ctx);
        await new Promise((r) => setTimeout(r, 5));
        assert.equal(ctx.userCollectionCounts.get('Mr. Mime|PRE|9'), 4);
        assert.equal(ctx.userCollectionCounts.get('Abra|MEG|54'), 2);
        assert.equal(args.length, 1, 'Umzug und Loeschen gehoeren in EINEN Schreibvorgang');
        const wert = {};
        for (let i = 0; i < args[0].length; i += 2) wert[args[0][i] instanceof FieldPath ? args[0][i].t.join('/') : args[0][i]] = args[0][i + 1];
        assert.equal(wert['collectionCounts/Mr. Mime|PRE|9'], '+1');
        assert.equal(wert['collectionCounts/intl:mr. mime'], 'WEG');
        assert.ok(!('collectionCounts/intl:gibtsnicht' in wert), 'Unaufloesbares bleibt stehen');
        assert.ok(ctx.userCollection.has('intl:gibtsnicht'));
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
        vm.runInContext('let _pmListenAnfrage = 0;\n' + schneide(lies('app-past-meta.js'), 'renderPastMetaMostSuccessfulList') + '\nthis.F = renderPastMetaMostSuccessfulList;', ctx);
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
