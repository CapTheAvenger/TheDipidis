/**
 * DIE GRUNDGESAMTHEIT IST DER TAG-2-CUT — UND DAS MUSS AN DER ZAHL STEHEN.
 *
 * BEFUND (nachgezaehlt am 07.09.2026, siehe die Tabelle unten, die
 * dieser Test selbst aus den Dateien rechnet):
 * data/tournament_decklists_per_player.csv fuehrt je Turnier
 * AUSSCHLIESSLICH die Spieler mit day2=1 aus data/player_continuity.csv,
 * lueckenlos von Platz 1 bis zum letzten. Nicht weil der Scraper
 * filtert, sondern weil limitlesstcg.com Decklisten erst ab Tag 2
 * veroeffentlicht.
 *
 * Fuer Mega Excadrill heisst das: 8 veroeffentlichte Listen von 32
 * Piloten bei 797 Spielern im Feld. Vor dieser Runde stand an vier
 * Stellen im Deckbauer "8 Listen ausgewertet" — der Nutzer liest das
 * als "acht Leute spielen das Deck".
 *
 * WARUM DIESE DATEI AUS data/ LIEST UND TROTZDEM KEINE WOCHENWERTE
 * BEHAUPTET (Register in test-testdaten-wachhund.js):
 *
 *   1. Die Zaehlungen sind GLEICHUNGEN ZWISCHEN DREI DATEIEN. Geprueft
 *      wird nicht "Worlds hat 797 Spieler", sondern "die Zahl der
 *      day2=1-Zeilen ist die Zahl der Listen ist die Summe der Spalte
 *      day2_players". Welche Zahlen dort stehen, ist jeder Zusicherung
 *      egal — sie muessen nur zueinander passen.
 *   2. Die EINE Ausnahme ist BELEGTE_FELDER in
 *      js/deck-builder-consistency.js. Die ist ABSICHTLICH eine harte
 *      Gleichheit gegen die Datei: der Kommentarblock im Motor nennt
 *      Feldgroessen, und genau der ist am 06.09.2026 still veraltet
 *      (774 statt 797, nachdem der Wochenlauf das Feld nachzog). Diese
 *      Zusicherung SOLL rot werden, wenn Kommentar und Datei
 *      auseinanderlaufen — dann ist der Kommentar nachzuziehen, nicht
 *      der Test zu entschaerfen. Sie hat einen erklaerten Ausweg: ein
 *      Turnier, das aus BELEGTE_FELDER faellt, wird uebersprungen, ein
 *      Turnier, das neu dazukommt, ist kein Fehler.
 *   3. Alles, was Text prueft, laeuft auf GESETZTEN dataQuality-Objekten
 *      und ruft die echten Funktionen auf.
 *
 * Kein jsdom: die drei Module laufen unter einem Minimal-global.
 */

const assert = require('node:assert/strict');
const { describe, it, before } = require('node:test');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const Papa = require('papaparse');
const { ZAHL_KOMMA_SRC, zahlKommaEinsetzen } = require('./lib-zahlkomma-sandkasten.js');
/* zahlKomma() aus js/app-utils.js — im Browser laedt index.html sie vor
   jedem Aufrufer, der Sandkasten muss sie deshalb ebenfalls kennen. */
const zahlKomma = new Function(ZAHL_KOMMA_SRC + '\nreturn zahlKomma;')();

const WURZEL = path.join(__dirname, '..', '..');
const D = (n) => path.join(WURZEL, 'data', n);
// SC-45 (04.11.2026): die Decklisten je Spieler liegen als Auszuege je Format
// und Monat; der Monolith ist weg. Der Motor liest das Verzeichnis und laedt
// die Auszuege des laufenden Formats; hier wird der ganze Bestand gelesen —
// je Auszug, nicht als ein Text (WZ-56, s. liesPerPlayer).
const ppa = require(path.join(WURZEL, 'scripts', 'per-player-auszuege.js'));

// ── CSV-Leser fuer die Nachzaehlung ─────────────────────────────────
/* WZ-56 (04.12.2026): die Decklisten je Spieler NICHT als ein Text und
   nicht als volle Zeilenobjekte. Der Bestand hatte 199 MB und 894.000
   Kartenzeilen; als ein String plus Papa-Objekte mit 23 Feldern lief die
   Setwechsel-Probe (der Motor laedt dort ALLE Auszuege dazu) bei 4096 MB
   aus dem Speicher (PR #1062, beide Durchlaeufe). Die Nachzaehlung braucht
   je Spieler genau drei Felder — eine Zeile je (Turnier, Platz, Archetyp). */
const PER_FELDER = ['tournament_id', 'place', 'deck_archetype'];
/* FE-127: das Turnierdatum wird je Turnier EINMAL gemerkt (fuer die
   Abdeckungsgrenze), nicht je Zeile — der Speicher bleibt wie oben. */
const PER_DATUM = new Map();
function liesPerPlayer() {
    const aus = [];
    const gesehen = new Set();
    for (const p of ppa.pfade(path.join(WURZEL, 'data'))) {
        Papa.parse(ppa.csvText(p), {
            header: true, skipEmptyLines: true,
            step: (r) => {
                const z = r.data;
                const tz = String(z.tournament_id || '').trim();
                if (tz && !PER_DATUM.has(tz)) PER_DATUM.set(tz, String(z.tournament_date || '').slice(0, 10));
                const k = PER_FELDER.map((f) => z[f]).join('\u0001');
                if (gesehen.has(k)) return;
                gesehen.add(k);
                const o = {};
                for (const f of PER_FELDER) o[f] = z[f];
                aus.push(o);
            },
        });
    }
    return aus;
}

function liesCsv(datei, trenner) {
    if (datei === 'tournament_decklists_per_player.csv') return liesPerPlayer();
    const txt = fs.readFileSync(D(datei), 'utf8').replace(/^﻿/, '');
    const res = Papa.parse(txt, {
        header: true, skipEmptyLines: true,
        delimiter: trenner || ',',
    });
    return res.data;
}

const PER   = liesCsv('tournament_decklists_per_player.csv');
const CONT  = liesCsv('player_continuity.csv');
const LABS  = liesCsv('labs_tournament_decks.csv');
/* Namensbruecke Decklisten -> labs (data/archetype_aliases.json),
   dieselbe, die der Motor liest. */
const BRUECKE = new Map(Object.entries(
    (JSON.parse(fs.readFileSync(D('archetype_aliases.json'), 'utf8'))
        .decklisten_zu_labs) || {})
    .filter(([k, v]) => !k.startsWith('_') && v && v.labs)
    .map(([k, v]) => [String(k).trim().toLowerCase(), String(v.labs).trim().toLowerCase()]));
const PBL   = liesCsv('labs_tournament_decks_TEF-PBL.csv');

const norm = (s) => String(s || '').trim().toLowerCase();
const zahl = (x) => parseInt(String(x || '0').trim(), 10) || 0;

/** Die Turniere, die die Listen-CSV ueberhaupt fuehrt. */
/* FE-127 (20.12.2026): nur Turniere, die player_continuity.csv KENNT.
   Die nachgeholten Day-2-Listen alter Formate (ab 0001, Baltimore
   14.09.2024) tragen eine Labs-Kennung, aber player_continuity.csv
   beginnt erst bei 0060 — fuer sie gibt es keine Day-2-Zeilen, gegen die
   man zaehlen koennte. Dass dabei kein AKTUELLES Turnier herausfaellt,
   haelt die Zusicherung "nur alte Turniere fehlen in player_continuity"
   unten fest. */
const CONT_TIDS = new Set(CONT.map(r => String(r.tournament_id || '').trim()).filter(Boolean));
const CONT_BEGINN = CONT.map(r => String(r.tournament_date || '').trim()).filter(Boolean).sort()[0] || '';
const TURNIERE_ALLE = [...new Set(PER.map(r => String(r.tournament_id || '').trim()))]
    .filter(Boolean).sort();
const TURNIERE = TURNIERE_ALLE.filter(t => CONT_TIDS.has(t));

/** Je Turnier: Plaetze mit Liste, day2-Zeilen, Feldgroesse. */
function erhebe(tid) {
    const zeilen = PER.filter(r => String(r.tournament_id || '').trim() === tid);
    const plaetze = [...new Set(zeilen.map(r => Number(r.place)))]
        .filter(p => Number.isFinite(p) && p > 0).sort((a, b) => a - b);
    const cont = CONT.filter(r => String(r.tournament_id || '').trim() === tid);
    const day2 = cont.filter(r => String(r.day2 || '').trim() === '1');
    const labs = LABS.filter(r => String(r.tournament_id || '').trim() === tid);
    const day2Plaetze = [...new Set(day2.map(r => zahl(r.place)))]
        .filter(p => p > 0).sort((a, b) => a - b);
    /* WZ-50 (18.11.2026, Special Event Buenos Aires 0080 = Limitless 585):
       Platz 17 (Matias Fung) steht im Day-2-Feld, aber die Quelle zeigt fuer
       ihn KEINEN Listen-Link (in Chrome gemessen 18.11.: 96 Zeilen, 95 mit
       Liste, die eine ohne ist Rang 17) — und labs fuehrt fuer ihn kein
       deck_slug. Eine day2-Zeile ohne deck_slug ist darum ein Loch der
       Quelle, kein Datenverlust: haette die Quelle eine Liste, haette labs
       sie einem Deck zugeordnet. Verloren bleibt rot. */
    const quelleOhne = [...new Set(day2
        .filter(r => zahl(r.place) > 0 && !String(r.deck_slug || '').trim())
        .map(r => zahl(r.place)))].sort((a, b) => a - b);
    /* WZ-59 (08.12.2026, Wochenlauf #212/#213, Regional Las Vegas 0083):
       Platz 500 (Joeycosmo Lee, 6-2-0, 18 Punkte, drop_round 8) hat sich
       fuer Day 2 qualifiziert, ist dort aber nicht angetreten: day2=0 in
       player_continuity.csv, die Quelle veroeffentlicht seine Liste
       trotzdem (Listen gehen an alle Day-2-Qualifikanten). Er steht
       zwischen den Day-2-Plaetzen 499 und 501. Eine Liste auf einem Platz
       INNERHALB des Day-2-Bereichs, dessen Zeile day2=0 traegt, ist darum
       ein Nichtantritt, kein Geisterspieler. Hoechstens zwei je Turnier
       (siehe plaetzeGegenDay2) — mehr waere ein Bruch der day2-Spalte. */
    const letzterDay2 = day2Plaetze.length ? day2Plaetze[day2Plaetze.length - 1] : 0;
    const plaetzeSet = new Set(plaetze);
    const nichtAngetreten = [...new Set(cont
        .filter(r => String(r.day2 || '').trim() !== '1')
        .map(r => zahl(r.place))
        .filter(p => p > 0 && p < letzterDay2 && plaetzeSet.has(p)))]
        .sort((a, b) => a - b);
    return {
        tid,
        plaetze,
        day2Plaetze,
        quelleOhne,
        nichtAngetreten,
        listen: plaetze.length,
        contZeilen: cont.length,
        day2: day2.length,
        // Nur day2-Zeilen MIT gueltigem Platz sind vergleichbar: eine
        // disqualifizierte Zeile ohne Platz kann keine Liste haben.
        day2MitPlatz: day2.filter(r => zahl(r.place) > 0).length,
        // Listen auf Plaetzen, fuer die die Quelle keine Liste fuehrt,
        // zaehlen nicht mit (die Gleichung gilt fuer den Rest).
        listenMitQuelle: plaetze.filter(p => !quelleOhne.includes(p)).length,
        feld: labs.reduce((m, r) => Math.max(m, zahl(r.total_players)), 0),
        summeDay2Spalte: labs.reduce((s, r) => s + zahl(r.day2_players), 0),
        summePlayerCount: labs.reduce((s, r) => s + zahl(r.player_count), 0),
    };
}

const ERHEBUNG = TURNIERE.map(erhebe);

/* Feldgroessen der Online-Turniere, aus derselben Datei, die auch der
   Motor liest. Semikolon-getrennt und ohne BOM. */
/* Die Feldgroesse, die der Motor fuer ein ONLINE-Turnier kennt — in
   DERSELBEN Reihenfolge, in der er sie sucht.

   NACHGETRAGEN AM 10.09.2026, ABENDS. Vormittags kannte der Motor nur
   data/online_api_tournaments.csv, und diese Karte hier reichte. Seit
   dem Wochenlauf um 18:13 UTC fuellt der Online-Scraper die Spalte
   `spielerzahl` in der Zeile selbst — sie ist die ERSTE Quelle des
   Motors, und fuer Turniere, die die Turnierdatei noch nicht kennt,
   die einzige. Gemessen: 1.427 Online-Listen, davon 0 ohne
   Feldgroesse (vormittags waren es 305 von 1.319).

   Ohne diesen Nachtrag rechnet der Test den Sollwert aus einer
   aermeren Quelle als der Motor und meldet eine Abweichung, wo keine
   ist — genau das ist hier passiert. */
const ONLINE_FELD_AUS_ZEILE = (() => {
    const m = new Map();
    try {
        // WZ-56: je Auszug, nicht als ein Text (Speicher, s. liesPerPlayer)
        for (const p of ppa.pfade(path.join(WURZEL, 'data'))) {
            const zeilen = ppa.csvText(p).split('\n');
            const kopf = zeilen[0].replace(/^﻿/, '').split(',');
            const iQ = kopf.indexOf('quelle');
            const iL = kopf.indexOf('limitless_tournament_id');
            const iS = kopf.indexOf('spielerzahl');
            if (iQ < 0 || iL < 0 || iS < 0) continue;
            for (const z of zeilen.slice(1)) {
                if (!z) continue;
                const f = z.split(',');
                if (f[iQ] !== 'online') continue;
                const n = parseInt((f[iS] || '').trim(), 10);
                const tid = (f[iL] || '').trim();
                if (tid && Number.isFinite(n) && n > 0 && !m.has(tid)) m.set(tid, n);
            }
        }
    } catch (_) { /* Datei fehlt: dann bleibt die Karte leer */ }
    return m;
})();

const ONLINE_FELD = (() => {
    const m = new Map();
    try {
        const txt = fs.readFileSync(D('online_api_tournaments.csv'), 'utf8');
        const zeilen = txt.split('\n');
        const kopf = zeilen[0].replace(/^﻿/, '').split(';');
        const iId = kopf.indexOf('tournament_id');
        const iPl = kopf.indexOf('players');
        if (iId < 0 || iPl < 0) return m;
        for (const z of zeilen.slice(1)) {
            if (!z.trim()) continue;
            const f = z.split(';');
            const n = parseInt(f[iPl], 10);
            if (f[iId] && Number.isFinite(n) && n > 0) m.set(f[iId].trim(), n);
        }
    } catch (_) { /* Datei fehlt: dann bleibt die Karte leer */ }
    return m;
})();

// ── Module laden (ohne jsdom) ───────────────────────────────────────
function ladeMotor(ersatz) {
    // `ersatz` ist eine Zuordnung Dateiname -> CSV-Text. Damit laesst
    // sich EIN gesetzter Fall einspeisen (ein Turnier, das in keiner
    // Labs-Datei steht), ohne die echten Dateien anzufassen.
    const E = ersatz || {};
    const g = {
        console,
        setTimeout,
        Papa: {
            parse(url, opts) {
                // Der Motor ruft Papa.parse(url, {download:true}). Hier
                // liest dieselbe Datei vom Datentraeger — echte Daten,
                // kein Netz.
                const rein = String(url).split('?')[0].replace(/^data\//, '');
                try {
                    const txt = Object.prototype.hasOwnProperty.call(E, rein)
                        ? E[rein]
                        : fs.readFileSync(D(rein), 'utf8').replace(/^﻿/, '');
                    const res = Papa.parse(txt, { header: true, skipEmptyLines: true });
                    setTimeout(() => opts.complete(res), 0);
                } catch (e) {
                    setTimeout(() => opts.error ? opts.error(e) : opts.complete({ data: [] }), 0);
                }
            },
        },
        fetch(url) {
            const rein = String(url).split('?')[0].replace(/^data\//, '');
            // Ein Ersatz-Bestand kommt als EIN Auszug ohne Format herein:
            // auszuegeWaehlen findet nichts zum Format und nimmt alle.
            if (rein === 'tournament_decklists_per_player_verzeichnis.json'
                && Object.prototype.hasOwnProperty.call(E, 'tournament_decklists_per_player.csv')) {
                return Promise.resolve({ ok: true, json: () => Promise.resolve({ auszuege: [
                    { schluessel: 'ERSATZ', meta: '', datei: 'tournament_decklists_per_player.csv' }] }) });
            }
            return Promise.resolve({
                ok: true,
                json: () => Promise.resolve(JSON.parse(fs.readFileSync(D(rein), 'utf8'))),
                text: () => Promise.resolve(fs.readFileSync(D(rein), 'utf8')),
            });
        },
        getLang: () => 'de',
        DecklistenKompakt: require(path.join(WURZEL, 'js', 'decklisten-kompakt.js')),
    };
    g.window = g;
    g.globalThis = g;
    vm.createContext(g);
    vm.runInContext(
        fs.readFileSync(path.join(WURZEL, 'js', 'deck-builder-consistency.js'), 'utf8'),
        g, { filename: 'deck-builder-consistency.js' });
    return g;
}

let G, MCB;
before(async () => {
    G = ladeMotor();
    MCB = G.MostConsistencyBuilder;
    await MCB.loadData();
});

// ════════════════════════════════════════════════════════════════════
describe('Die Listen-CSV fuehrt genau das Day-2-Feld', () => {

    it('nur alte Turniere fehlen in player_continuity (FE-127)', () => {
        assert.ok(CONT_BEGINN, 'player_continuity.csv ohne Datum — die Grenze fehlt');
        const datum = PER_DATUM;
        assert.ok([...datum.values()].some(Boolean), 'kein Turnierdatum gelesen — die Grenze prueft nichts');
        const zuNeu = TURNIERE_ALLE.filter(t => !CONT_TIDS.has(t) && (datum.get(t) || '') >= CONT_BEGINN);
        assert.deepEqual(zuNeu, [], `Turniere ab ${CONT_BEGINN} ohne Eintrag in player_continuity.csv: ${zuNeu.join(', ')}`);
        assert.ok(TURNIERE.length > 0, 'kein einziges Turnier im Abgleich');
    });

    it('jedes Turnier: Zahl der Listen = Zahl der day2-Zeilen mit Platz', () => {
        assert.ok(ERHEBUNG.length > 0, 'Vorpruefung: die Listen-CSV fuehrt Turniere');
        for (const e of ERHEBUNG) {
            const soll = e.day2MitPlatz - e.quelleOhne.length + e.nichtAngetreten.length;
            assert.equal(e.listenMitQuelle, soll,
                `Turnier ${e.tid}: ${e.listenMitQuelle} Listen, aber ${soll} `
                + `day2-Spieler mit Platz. Weichen die ab, ist die Datei NICHT `
                + `mehr genau der Day-2-Cut — dann ist jede "Tag-2"-Beschriftung `
                + `im Deckbauer falsch und muss mit.`);
        }
    });

    /* WARUM HIER NICHT MEHR "LUECKENLOS VON 1 BIS n" STEHT (13.10.2026,
       Wochenlauf #182, Regional Louisville 0076).
       ===============================================================
       Die Quelle selbst hat das Loch: limitlesstcg.com/tournaments/581
       fuehrt 547 Day-2-Spieler mit Liste, Plaetze 1..548 — Platz 534
       fehlt dort (nachgemessen in Chrome, 13.10.2026), und labs fuehrt
       fuer denselben Spieler keine day2-Zeile mit Platz. Zwei Quellen,
       ein Loch: das ist ein Spieler, der nicht veroeffentlicht wird
       (Disqualifikation, Widerspruch) — kein Datenverlust.

       "Lueckenlos von 1 bis n" nagelte eine EIGENSCHAFT DER QUELLE fest,
       die sie nicht garantiert, und hielt den Wochenlauf an, ohne dass
       etwas fehlte. Die Aussage, die wirklich zaehlt, ist eine GLEICHUNG
       ZWISCHEN ZWEI DATEIEN: die Plaetze mit Liste sind GENAU die
       Day-2-Plaetze aus player_continuity.csv. Ein Day-2-Platz ohne
       Liste ist verloren (rot), eine Liste ohne Day-2-Zeile ist ein
       Geisterspieler (rot), ein Loch in beiden ist die Quelle (gruen).
       Dieselbe Regel wie beim Gleichheitszeichen darunter: verloren ist
       ein Fehler, ein Loch der Quelle nicht. */
    function plaetzeGegenDay2(e) {
        const fehler = [];
        if (e.plaetze[0] !== 1) fehler.push(`Turnier ${e.tid}: erster Platz ist nicht 1`);
        const day2 = new Set(e.day2Plaetze);
        const liste = new Set(e.plaetze);
        const nicht = new Set(e.nichtAngetreten || []);
        const nurListe = e.plaetze.filter(p => !day2.has(p) && !nicht.has(p));
        const HOECHSTENS_NICHTANTRITT = 2;
        if (nicht.size > HOECHSTENS_NICHTANTRITT) {
            fehler.push(`Turnier ${e.tid}: ${nicht.size} Listen von Day-2-Nichtantritten `
                + `(hoechstens ${HOECHSTENS_NICHTANTRITT}) — die day2-Spalte ist gebrochen`);
        }
        const quelle = new Set(e.quelleOhne || []);
        const nurDay2 = e.day2Plaetze.filter(p => !liste.has(p) && !quelle.has(p));
        // Wenige Quell-Loecher sind die Quelle; viele heissen, dass labs die
        // Decks nicht mehr zuordnet — das waere kein Loch, sondern ein Bruch.
        // Gemessen bisher hoechstens 1 je Turnier (0080); fest, nicht als
        // Anteil — 2 % waeren bei 548 Day-2-Spielern elf verdeckte Plaetze.
        const HOECHSTENS_QUELLE = 2;
        if (quelle.size > HOECHSTENS_QUELLE) {
            fehler.push(`Turnier ${e.tid}: ${quelle.size} Day-2-Plaetze ohne deck_slug `
                + `(hoechstens ${HOECHSTENS_QUELLE}) — das ist kein Loch der Quelle mehr`);
        }
        if (nurListe.length) {
            fehler.push(`Turnier ${e.tid}: Liste(n) auf Platz `
                + `${nurListe.slice(0, 5).join(', ')} ohne day2-Zeile mit Platz in `
                + `player_continuity.csv — Geisterspieler`);
        }
        if (nurDay2.length) {
            fehler.push(`Turnier ${e.tid}: Day-2-Platz `
                + `${nurDay2.slice(0, 5).join(', ')} ohne Liste — verloren`);
        }
        return fehler;
    }

    it('jedes Turnier: die Plaetze mit Liste sind genau die Day-2-Plaetze', (t) => {
        for (const e of ERHEBUNG) {
            if (e.quelleOhne.length) {
                t.diagnostic(`Turnier ${e.tid}: Day-2-Platz ${e.quelleOhne.join(', ')} `
                    + 'ohne Liste an der Quelle (kein deck_slug) — Loch der Quelle');
            }
            assert.deepEqual(plaetzeGegenDay2(e), []);
        }
    });

    it('Verfaelschungsprobe: verlorene Liste und Geisterspieler fallen auf, ein Loch der Quelle nicht', () => {
        // Das Loch der Quelle (13.10.2026): Platz 534 in KEINER Datei.
        assert.deepEqual(plaetzeGegenDay2({
            tid: 'quelle', plaetze: [1, 2, 3, 5], day2Plaetze: [1, 2, 3, 5] }), []);
        // Verloren: Day-2-Platz 4 hat keine Liste.
        assert.match(plaetzeGegenDay2({
            tid: 'verloren', plaetze: [1, 2, 3, 5], day2Plaetze: [1, 2, 3, 4, 5] }).join('\n'),
            /Day-2-Platz 4 ohne Liste — verloren/);
        // Geisterspieler: Liste auf Platz 6, den es im Day-2-Feld nicht gibt.
        assert.match(plaetzeGegenDay2({
            tid: 'geist', plaetze: [1, 2, 3, 6], day2Plaetze: [1, 2, 3] }).join('\n'),
            /Platz 6 ohne day2-Zeile/);
        // WZ-50: Day-2-Platz ohne deck_slug ist ein Loch der Quelle ...
        assert.deepEqual(plaetzeGegenDay2({
            tid: 'quelle2', plaetze: [1, 2, 3, 5], day2Plaetze: [1, 2, 3, 4, 5],
            quelleOhne: [4] }), []);
        // ... aber nur wenige: verliert labs alle Zuordnungen, ist das rot.
        const viele = Array.from({ length: 50 }, (_, i) => i + 1);
        assert.match(plaetzeGegenDay2({
            tid: 'bruch', plaetze: viele.slice(0, 40), day2Plaetze: viele,
            quelleOhne: viele.slice(40) }).join('\n'),
            /kein Loch der Quelle mehr/);
        // WZ-59: Day-2-Qualifikant ohne Antritt (Platz 4, day2=0, Liste da)
        assert.deepEqual(plaetzeGegenDay2({
            tid: 'nichtantritt', plaetze: [1, 2, 3, 4, 5], day2Plaetze: [1, 2, 3, 5],
            nichtAngetreten: [4] }), []);
        // ... aber nicht viele
        assert.match(plaetzeGegenDay2({
            tid: 'nichtviele', plaetze: [1, 2, 3, 4, 5, 6], day2Plaetze: [1, 2, 6],
            nichtAngetreten: [3, 4, 5] }).join('\n'),
            /day2-Spalte ist gebrochen/);
        // Und der erste Platz ist 1.
        assert.match(plaetzeGegenDay2({
            tid: 'start', plaetze: [2, 3], day2Plaetze: [2, 3] }).join('\n'),
            /erster Platz ist nicht 1/);
    });

    /* WARUM HIER KEIN GLEICHHEITSZEICHEN MEHR STEHT (22.09.2026).
       ===============================================================
       Bis heute verlangte diese Zusicherung, dass die Summe der Spalte
       `day2_players` in der Archetypen-Datei auf die Zahl der
       Decklisten passt. Fuer 0069, 0070 und 0071 tut sie das aufs
       Spiel genau. Fuer das Regional Baltimore (0072) nicht: labs
       summiert 558, es gibt 559 Listen.

       Nachgemessen — und es ist KEIN Datenverlust:

         data/player_continuity.csv, 0072:   559 Spieler mit day2=1
         Listen im Bestand:                  559, Plaetze 1..559 lueckenlos
         labs day2_players summiert:         558

       Zwei unabhaengige Quellen sagen 559. Die Differenz steckt in der
       ARCHETYPENZUORDNUNG: die beiden Dateien schneiden die Archetypen
       verschieden (`Hydrapple` gegen `Ogerpon Meganium Hydrapple`,
       `Lopunny Dusknoir` 6 gegen 8), und labs fuehrt zusaetzlich einen
       Sammeleintrag `Other` mit 2 Spielern. Ein Deck, das sich nicht
       einordnen laesst, faellt aus der Archetypensumme heraus — es
       verschwindet nicht aus dem Turnier.

       Die Richtung ist die Aussage: die Archetypensumme darf die Zahl
       der Listen NICHT UEBERSTEIGEN (das waeren Geisterspieler), und
       sie darf nur geringfuegig darunter liegen. Ein Gleichheitszeichen
       haette beim naechsten unzuordenbaren Deck wieder den Deploy
       angehalten, ohne dass etwas kaputt ist. */
    /* EIN EINZELNES UNZUORDENBARES DECK IST IMMER ERLAUBT.
       ---------------------------------------------------------------
       NACHTRAG 22.09.2026, erster Lauf des Tors im Wochenlauf: die
       reine Prozentgrenze war die falsche FORM, und zwar unabhaengig
       davon, welche Zahl dort steht.

       Die Luecke entsteht, weil die beiden Dateien die Archetypen
       verschieden schneiden und labs einen Sammeleintrag `Other`
       fuehrt. Sie ist damit eine Eigenschaft der ZUORDNUNG und faellt
       in ganzen Decks an, nicht in Prozent. Dasselbe eine Deck wiegt
       bei 559 Listen 0,18 % und bei 50 Listen 2 % — die Grenze haette
       also nicht die Datenlage bestraft, sondern die Turniergroesse.

       Deshalb: ein Deck geht immer durch, darueber hinaus ein Prozent.
       Ein systematischer Ausfall der Zuordnung faellt weiterhin auf. */
    const ZUORDNUNGS_LUECKE_MAX = 0.01;   // 1 % der Listen, gemessen: 1 von 559
    const ZUORDNUNGS_LUECKE_FREI = 1;     // ein Deck, immer

    it('Gegenprobe: die Summe der Spalte day2_players traegt die Listen', () => {
        for (const e of ERHEBUNG) {
            if (e.summeDay2Spalte === 0) continue;  // Turnier ohne Labs-Zeilen
            assert.ok(e.summeDay2Spalte <= e.listen,
                `Turnier ${e.tid}: labs day2_players summiert ${e.summeDay2Spalte}, `
                + `es gibt aber nur ${e.listen} Listen — mehr Spieler als Listen `
                + `heisst, dass jemand doppelt gezaehlt wird`);
            const fehlend = e.listen - e.summeDay2Spalte;
            const luecke = Math.max(0, fehlend - ZUORDNUNGS_LUECKE_FREI) / e.listen;
            assert.ok(luecke <= ZUORDNUNGS_LUECKE_MAX,
                `Turnier ${e.tid}: labs day2_players summiert ${e.summeDay2Spalte}, `
                + `die Listen-CSV fuehrt ${e.listen} — `
                + `${fehlend} Liste(n) finden keinen Archetypen-Eintrag — `
                + `nach Abzug der einen freien sind das `
                + `${(luecke * 100).toFixed(2)} % (erlaubt `
                + `${ZUORDNUNGS_LUECKE_MAX * 100} %). Eine einzelne `
                + `unzuordenbare Liste ist normal, ein systematischer Ausfall `
                + `der Zuordnung nicht`);
        }
    });

    it('Gegenprobe in der Formatdatei TEF-PBL: dieselbe Summe', () => {
        const proTurnier = new Map();
        for (const r of PBL) {
            const tid = String(r.tournament_id || '').trim();
            if (!tid) continue;
            proTurnier.set(tid, (proTurnier.get(tid) || 0) + zahl(r.day2_players));
        }
        assert.ok(proTurnier.size > 0,
            'Vorpruefung: labs_tournament_decks_TEF-PBL.csv fuehrt Turniere');
        let geprueft = 0;
        for (const e of ERHEBUNG) {
            if (!proTurnier.has(e.tid)) continue;
            /* Dieselbe Form wie oben, aus demselben Grund. */
            assert.ok(proTurnier.get(e.tid) <= e.listen,
                `Turnier ${e.tid} in TEF-PBL: ${proTurnier.get(e.tid)} Spieler `
                + `bei ${e.listen} Listen — mehr Spieler als Listen`);
            const fehlend2 = e.listen - proTurnier.get(e.tid);
            const luecke2 = Math.max(0, fehlend2 - ZUORDNUNGS_LUECKE_FREI) / e.listen;
            assert.ok(luecke2 <= ZUORDNUNGS_LUECKE_MAX,
                `Turnier ${e.tid} in TEF-PBL: ${proTurnier.get(e.tid)} statt ${e.listen} `
                + `(${fehlend2} ohne Archetypen-Eintrag, nach Abzug der einen `
                + `freien ${(luecke2 * 100).toFixed(2)} %)`);
            geprueft++;
        }
        assert.ok(geprueft > 0,
            'Vorpruefung: mindestens ein Turnier steht in beiden Dateien — '
            + 'sonst besteht diese Zusicherung leer');
    });

    it('das Feld ist GROESSER als der Cut — sonst gaebe es nichts zu beschriften', () => {
        for (const e of ERHEBUNG) {
            if (e.feld === 0) continue;
            assert.ok(e.feld > e.listen,
                `Turnier ${e.tid}: Feld ${e.feld} nicht groesser als ${e.listen} Listen`);
        }
    });
});

// ════════════════════════════════════════════════════════════════════
describe('BELEGTE_FELDER stimmt mit den Dateien ueberein', () => {
    /* Diese vier Zusicherungen sind der Wachhund gegen die stille
       Alterung von Kommentarzahlen — genau der Fehler, den die 774
       war. Sie sollen rot werden. */

    it('ist ueberhaupt exportiert', () => {
        assert.ok(MCB.BELEGTE_FELDER && typeof MCB.BELEGTE_FELDER === 'object',
            'MostConsistencyBuilder.BELEGTE_FELDER fehlt');
        assert.ok(Object.keys(MCB.BELEGTE_FELDER).length >= 3,
            'Vorpruefung: mindestens die drei erhobenen Turniere stehen drin');
    });

    it('jede genannte Feldgroesse ist die aus labs_tournament_decks.csv', () => {
        let geprueft = 0;
        for (const [tid, soll] of Object.entries(MCB.BELEGTE_FELDER)) {
            const e = ERHEBUNG.find(x => x.tid === tid);
            if (!e) continue;   // Turnier aus dem Bestand gefallen — kein Fehler
            assert.equal(soll.feld, e.feld,
                `${tid} (${soll.name}): der Code sagt Feld ${soll.feld}, die Datei `
                + `sagt ${e.feld}. Genau so ist die 774 entstanden — den KOMMENTAR `
                + `und diese Konstante nachziehen, nicht den Test.`);
            geprueft++;
        }
        assert.ok(geprueft > 0, 'Vorpruefung: mindestens ein Turnier vergleichbar');
    });

    it('jede genannte Listenzahl ist die aus der Listen-CSV', () => {
        for (const [tid, soll] of Object.entries(MCB.BELEGTE_FELDER)) {
            const e = ERHEBUNG.find(x => x.tid === tid);
            if (!e) continue;
            assert.equal(soll.listen, e.listen,
                `${tid} (${soll.name}): der Code sagt ${soll.listen} Listen, `
                + `die Datei fuehrt ${e.listen}`);
        }
    });

    it('die 774 kommt in der Datei nicht mehr als Feldgroesse vor', () => {
        /* Keine Wochenzahl: geprueft wird, dass KEINE der im Code
           genannten Feldgroessen von der Datei abweicht — die 774 ist
           nur das benannte Beispiel. Waere sie noch da, waere der
           Vergleich oben schon rot; diese Zeile macht den Grund
           lesbar. */
        const codeFelder = Object.values(MCB.BELEGTE_FELDER).map(v => v.feld);
        const dateiFelder = ERHEBUNG.map(e => e.feld).filter(Boolean);
        for (const f of codeFelder) {
            assert.ok(dateiFelder.includes(f),
                `Feldgroesse ${f} steht im Code, aber in keiner Datei — `
                + `veralteter Kommentarwert (so war es bei 774 gegen 797)`);
        }
    });
});

// ════════════════════════════════════════════════════════════════════
describe('dataQuality traegt Spieler und Feldgroesse aus den Labs-Dateien', () => {

    it('holt beide Zahlen — und zwar die aus der Datei, nicht abgeschrieben', async () => {
        // Ein Archetyp, den beide Dateien fuehren; welcher, ist egal.
        const kandidaten = [...new Set(PER.map(r => String(r.deck_archetype || '').trim()))]
            .filter(Boolean);
        assert.ok(kandidaten.length > 2, 'Vorpruefung: die CSV fuehrt Archetypen');

        let geprueft = 0;
        for (const arch of kandidaten) {
            const res = await MCB.build(arch);
            const dq = res && res.dataQuality;
            if (!dq || !dq.sufficient) continue;
            /* `nur_tag2` ist seit dem 10.09.2026 GEMESSEN, nicht fest.
               Der Wochenlauf #135 hat Online-Listen in dieselbe CSV
               geschrieben; dort ist jede Liste des Feldes
               veroeffentlicht, nicht nur der Cut. Ein Bau, der beide
               mischt, darf sich nicht "Tag 2" nennen — die Zusicherung
               prueft deshalb den ZUSAMMENHANG, nicht den festen Wert. */
            assert.equal(dq.nur_tag2, Number(dq.n_online || 0) === 0,
                `${arch}: nur_tag2=${dq.nur_tag2} passt nicht zu `
                + `n_online=${dq.n_online}`);
            /* Seit 07.12.2026 baut der Motor mit Namensbruecke
               (listsForArchetypeMitBruecke) — der Sollwert muss dieselben
               Listen sehen, sonst vergleicht er zwei Grundgesamtheiten. */
            const listen = MCB.listsForArchetypeMitBruecke(arch);
            const sollOnline = listen.filter(
                l => String(l.quelle || '') === 'online').length;
            assert.equal(Number(dq.n_online || 0), sollOnline,
                `${arch}: n_online weicht von den Listen ab`);

            // Sollwerte aus denselben Dateien rechnen.
            const tids = [...new Set(
                listen.map(l => String(l.tournament_id || '').trim()))]
                .filter(Boolean);
            /* Archetyp-Name je Turnier (erste Liste), Pilotenzahl erst
               unter dem eigenen Namen, dann ueber die Bruecke aus
               data/archetype_aliases.json — wie turnierFeld im Motor. */
            const nameJeTurnier = new Map();
            for (const l of listen) {
                const t = String(l.tournament_id || '').trim();
                if (t && !nameJeTurnier.has(t)) nameJeTurnier.set(t, norm(l.deck_archetype));
            }
            /* Die Feldgroesse eines ONLINE-Turniers steht nicht in den
               Labs-Dateien, sondern in data/online_api_tournaments.csv
               (Spalte `players`, Semikolon-getrennt) bzw. in der Spalte
               `spielerzahl` der Zeile selbst. Beides sind gemessene
               Zahlen; der Sollwert hier muss sie deshalb kennen, sonst
               prueft der Test die Papierwelt gegen eine gemischte. */
            let sollPiloten = 0, sollFeld = 0, pOk = true, fOk = tids.length > 0;
            const ohneFeld = [];
            for (const tid of tids) {
                const eigenName = nameJeTurnier.get(tid) || norm(arch);
                const zeile = LABS.find(r => String(r.tournament_id || '').trim() === tid
                    && norm(r.deck_name) === eigenName)
                    || (BRUECKE.has(eigenName) && LABS.find(r => String(r.tournament_id || '').trim() === tid
                    && norm(r.deck_name) === BRUECKE.get(eigenName)));
                if (zeile && zahl(zeile.player_count) > 0) sollPiloten += zahl(zeile.player_count);
                else pOk = false;
                const e = ERHEBUNG.find(x => x.tid === tid);
                if (e && e.feld > 0) { sollFeld += e.feld; continue; }
                // Dieselbe Reihenfolge wie im Motor: erst die Zeile,
                // dann die Turnierdatei.
                const onl = ONLINE_FELD_AUS_ZEILE.get(tid) || ONLINE_FELD.get(tid);
                if (onl > 0) sollFeld += onl; else { fOk = false; ohneFeld.push(tid); }
            }
            /* DIE MELDUNG NENNT DIE ZAHLEN (22.09.2026).
               Hier stand nur "weicht ab". Als das Tor im Wochenlauf
               anschlug, war das alles, was davon ankam — und die
               frischen Daten lagen als 41-MB-Artefakt daneben, an das
               ohne Anmeldung niemand herankommt. Eine Abweichung ohne
               ihre beiden Zahlen ist nicht nachpruefbar; genau das
               haelt dieses Repo sonst ueberall fest. */
            const woher = `Turniere ${tids.join(',') || '—'}`;
            assert.equal(dq.n_piloten, pOk ? sollPiloten : null,
                `${arch}: n_piloten ist ${dq.n_piloten}, aus labs player_count `
                + `gerechnet ${pOk ? sollPiloten : 'null (eine Zeile fehlt)'} `
                + `(${woher})`);

            /* WENN DIESE DATEI EIN TURNIER NICHT VERMESSEN KANN, IST DAS
               KEINE AUSSAGE UEBER DEN MOTOR.
               ===========================================================
               BEFUND (22.09.2026, Tor im Wochenlauf, Lauf #144):

                 Dragapult: feldgroesse ist 15887, hier gerechnet null
                 (fuer ein Turnier gibt keine Quelle eine Feldgroesse her)

               Hier stand `assert.equal(dq.feldgroesse, fOk ? sollFeld :
               null)` — also: kennt DIESE DATEI fuer ein beteiligtes
               Turnier keine Feldgroesse, muss der Motor `null` liefern.

               Das ist eine Aussage ueber die QUELLEN dieser Datei, nicht
               ueber die Rechnung des Motors. Der Motor kennt drei
               Quellen (labs-Groessen samt limitless→labs-Bruecke, die
               Spalte `spielerzahl` der Zeile, und
               online_api_tournaments.csv); diese Datei bildet zwei davon
               nach. Sobald ein Turnier nur ueber die dritte messbar ist,
               verlangt die Zusicherung `null` von einer Zahl, die der
               Motor voellig zu Recht kennt.

               Was wirklich geprueft gehoert, ist die Rechnung:

                 * vermisst diese Datei ALLE beteiligten Turniere, muss
                   die Summe aufs Spiel genau stimmen (unveraendert die
                   scharfe Form);
                 * vermisst sie nur einen Teil, kann sie keine Sollzahl
                   bilden — dann bleibt die Aussage, die trotzdem gilt:
                   eine Teilsumme kann die Gesamtsumme nicht
                   uebersteigen. Ein erfundener oder doppelt gezaehlter
                   Wert faellt damit weiterhin auf.

               Die unvermessenen Turniere stehen in der Meldung, damit
               niemand raten muss, welche es waren. */
            if (fOk) {
                assert.equal(dq.feldgroesse, sollFeld,
                    `${arch}: feldgroesse ist ${dq.feldgroesse}, aus labs `
                    + `total_players bzw. der Online-Turnierdatei gerechnet `
                    + `${sollFeld} (${woher})`);
            } else {
                assert.ok(Number.isFinite(dq.feldgroesse) ? dq.feldgroesse >= sollFeld : true,
                    `${arch}: feldgroesse ist ${dq.feldgroesse}, allein aus den `
                    + `hier vermessbaren Turnieren sind es schon ${sollFeld} — `
                    + `eine Teilsumme kann die Gesamtsumme nicht uebersteigen. `
                    + `Nicht vermessbar: ${ohneFeld.join(',')} (${woher})`);
            }
            geprueft++;
        }
        assert.ok(geprueft > 2,
            'Vorpruefung: mindestens drei Archetypen bauen ueberhaupt — '
            + 'sonst laeuft die Zusicherung leer');
    });

    it('Mega Excadrill: die Listenzahl ist kleiner als die Pilotenzahl', async () => {
        /* Keine Wochenzahl, sondern die EIGENSCHAFT, um die es geht:
           veroeffentlicht ist der Cut, gespielt hat ihn das Feld.
           Waeren beide gleich, waere die ganze Beschriftung ueberfluessig.
           Ist der Archetyp aus dem Bestand, wird uebersprungen. */
        const res = await MCB.build('Mega Excadrill');
        const dq = res && res.dataQuality;
        if (!dq || !dq.sufficient || dq.n_piloten === null) return;
        assert.ok(dq.n_lists < dq.n_piloten,
            `Mega Excadrill: ${dq.n_lists} Listen, ${dq.n_piloten} Spieler — `
            + 'die Listen koennen die Spieler nicht uebersteigen');
        assert.ok(dq.n_piloten < dq.feldgroesse,
            'Die Spieler eines Archetyps koennen das Feld nicht uebersteigen');
    });

    it('fehlt die Labs-Zeile, bleibt die Zahl LEER statt geraten', async () => {
        // Gesetzter Fall: ein Archetyp ohne Labs-Zeile darf keine
        // Pilotenzahl bekommen. Solche gibt es im Bestand wirklich
        // (labs fuehrt andere deck_name-Schreibweisen).
        const ohne = [...new Set(PER.map(r => String(r.deck_archetype || '').trim()))]
            .filter(Boolean)
            .filter(a => !LABS.some(r => norm(r.deck_name) === norm(a)))
            /* Seit 07.12.2026 nimmt der Motor die geprüfte Namensbrücke
               (data/archetype_aliases.json) auch für die Pilotenzahl je
               Turnier: 'Ogerpon Box' → 'Basic Box' ist dann eine GEMESSENE
               Zahl aus labs, nicht geraten. Ohne Labs-Zeile im Sinne
               dieser Zusicherung ist nur, wer auch über die Brücke keine
               hat. */
            .filter(a => !(BRUECKE.has(norm(a))
                && LABS.some(r => norm(r.deck_name) === BRUECKE.get(norm(a)))));
        if (ohne.length === 0) return;   // waere eine Verbesserung der Daten
        for (const arch of ohne) {
            const res = await MCB.build(arch);
            const dq = res && res.dataQuality;
            if (!dq || !dq.sufficient) continue;
            assert.equal(dq.n_piloten, null,
                `${arch}: hat keine Labs-Zeile, bekommt aber ${dq.n_piloten} Spieler`);
        }
    });
});

// ════════════════════════════════════════════════════════════════════
describe('Der Satz an der Zahl — ausgefuehrt auf gesetzten Werten', () => {

    const VOLL   = { n_lists: 8, n_piloten: 32, feldgroesse: 797 };
    const OHNE_P = { n_lists: 8, n_piloten: null, feldgroesse: 797 };
    const NACKT  = { n_lists: 8, n_piloten: null, feldgroesse: null };

    it('nennt Listen, Spieler und Feld — und das Wort Tag 2', () => {
        const s = MCB.datenbasisSatz(VOLL, 'de');
        // UI-85 (03.10.2026): nie „Feld" auf der Seite (Hausregel) — die Feldgroesse heisst jetzt „797 Spieler".
        assert.equal(s, '8 Day-2-Listen von 32 Spielern (797 Spieler im Turnier)');
    });

    it('englisch dieselbe Aussage', () => {
        assert.equal(MCB.datenbasisSatz(VOLL, 'en'),
            '8 Day 2 lists from 32 pilots (797 players)');
    });

    it('ohne Pilotenzahl faellt nur dieser Halbsatz weg', () => {
        const s = MCB.datenbasisSatz(OHNE_P, 'de');
        assert.equal(s, '8 Day-2-Listen (797 Spieler im Turnier)');
        assert.ok(!/ von \d+ Spielern/.test(s), 'erfundene Spielerzahl im Satz');
    });

    it('ohne beide Zahlen bleibt die Listenzahl mit dem Wort Tag 2 — und NICHTS sonst', () => {
        const s = MCB.datenbasisSatz(NACKT, 'de');
        assert.equal(s, '8 Day-2-Listen');
        assert.ok(!/Feld|\(/.test(s),
            'geratene Feldgroesse im Satz — genau das darf nicht passieren');
    });

    it('eine einzige Liste steht in der Einzahl', () => {
        assert.equal(MCB.datenbasisSatz({ n_lists: 1 }, 'de'), '1 Day-2-Liste');
        assert.equal(MCB.datenbasisSatz({ n_lists: 1 }, 'en'), '1 Day 2 list');
    });

    it('grosse Zahlen bekommen im Deutschen den Punkt', () => {
        assert.equal(MCB.datenbasisSatz({ n_lists: 675, feldgroesse: 3743 }, 'de'),
            '675 Day-2-Listen (3.743 Spieler im Turnier)');
    });

    it('der Hinweistext erklaert die Quelle und erfindet nichts', () => {
        const h = MCB.datenbasisHinweis(VOLL, 'de');
        assert.ok(/Day 2/.test(h), 'Hinweis nennt Tag 2 nicht');
        assert.ok(h.includes('32') && h.includes('797') && h.includes('8'),
            'Hinweis nennt die drei Zahlen nicht');
        const leer = MCB.datenbasisHinweis(NACKT, 'de');
        assert.ok(/Day 2/.test(leer), 'auch ohne Zahlen muss Tag 2 dastehen');
        assert.ok(!/\d{3}/.test(leer), 'Hinweis erfindet eine Feldgroesse');
    });

    it('turnierFeld() liefert die Zahlen der Datei — und null, wo sie fehlen', () => {
        const e = ERHEBUNG[0];
        const arch = (PER.find(r => String(r.tournament_id || '').trim() === e.tid
            && LABS.some(x => String(x.tournament_id || '').trim() === e.tid
                && norm(x.deck_name) === norm(r.deck_archetype))) || {}).deck_archetype;
        assert.ok(arch, 'Vorpruefung: ein Archetyp mit Labs-Zeile');
        const f = MCB.turnierFeld(e.tid, arch);
        assert.equal(f.feldgroesse, e.feld);
        const soll = LABS.find(r => String(r.tournament_id || '').trim() === e.tid
            && norm(r.deck_name) === norm(arch));
        assert.equal(f.n_piloten, zahl(soll.player_count));

        const leer = MCB.turnierFeld('gibt-es-nicht', 'gibt-es-auch-nicht');
        assert.equal(leer.feldgroesse, null);
        assert.equal(leer.n_piloten, null);
    });
});

// ════════════════════════════════════════════════════════════════════
describe('Der Deckbauer zeigt den Satz wirklich an', () => {
    /* Ausgefuehrt, nicht gegrept: der jeweilige Ausdruck wird aus
       js/app-deck-builder.js geschnitten und mit gesetzten Werten
       laufen gelassen. Ein Grep haette nicht gemerkt, ob der Satz auch
       ankommt. */
    const BAU = fs.readFileSync(path.join(WURZEL, 'js', 'app-deck-builder.js'), 'utf8');

    function schneide(von, bis) {
        const a = BAU.indexOf(von);
        assert.ok(a > -1, `Schnittanfang nicht gefunden: ${von}`);
        const b = BAU.indexOf(bis, a);
        assert.ok(b > a, `Schnittende nicht gefunden: ${bis}`);
        return BAU.slice(a, b);
    }

    const DQ = {
        n_lists: 8, n_piloten: 32, feldgroesse: 797, nur_tag2: true,
        n_turniere: 1, turniere: ['World Championships 2026 – Limitless'],
        juengstes_turnier: '2026-08-28', platz_von: 37, platz_bis: 122,
        total_weight: 0.4,
    };

    it('der Erfolgs-Hinweis nennt Tag 2, Spieler und Feld', () => {
        /* Geschnitten wird bis EINSCHLIESSLICH des echten
           showToast-Aufrufs. Endete der Schnitt davor und baute der
           Test den Aufruf selbst, koennte jemand die Zeile im
           Produktivcode auf "8 Listen ausgewertet" zurueckdrehen und
           dieser Test bliebe gruen — genau das ist im Mutationslauf
           passiert (Mutation 10). */
        const stueck = schneide(
            'const _mcb = window.MostConsistencyBuilder;',
            "                    'success', 4000\n                );");
        let gezeigt = '';
        const f = new Function('window', 'result', 'archetype', 'liveTotal', 'showToast',
            stueck + "\n'success', 4000);");
        f({ MostConsistencyBuilder: MCB }, { dataQuality: DQ, coreThreshold: 0.9 },
          'Mega Excadrill', 60, (t) => { gezeigt = t; });
        assert.equal(gezeigt,
            '✓ Mega Excadrill: 60/60 Karten · Kernkarten ab 90 % · 8 Day-2-Listen von 32 Spielern (797 Spieler im Turnier)');   // F2-12 (07.10.2026)
        assert.ok(!/\b8 Listen ausgewertet\b/.test(gezeigt),
            'die alte, nackte Formulierung steht wieder da');
    });

    it('faellt der Motor aus, steht immer noch Tag 2 da', () => {
        const stueck = schneide(
            'const _mcb = window.MostConsistencyBuilder;',
            "                showToast(");
        const f = new Function('window', 'result', stueck + '\nreturn _basis;');
        assert.equal(f({}, { dataQuality: DQ }), '8 Day-2-Listen');
    });

    it('die Qualitaetszeile traegt den Satz statt "8 Listen"', () => {
        /* Wieder bis EINSCHLIESSLICH des echten auditFindings.push:
           der Satz allein zu pruefen liess die Mutation "hint faellt
           weg" gruen durch (Mutation 12). Gepruft wird jetzt der
           Eintrag, der wirklich in der Liste landet. */
        const stueck = schneide(
            'const _dqq = result.dataQuality || {};',
            '                }\n\n                /* WO DER BAU UND DAS AGGREGAT');
        const f = new Function('window', '_dqEntry', '_coreEntry', 'result',
            'const auditFindings = [];\n' + stueck + '\nreturn auditFindings[0];');
        const r = f({ MostConsistencyBuilder: MCB },
                    { n_lists: 8, decision: 'data_ok' }, null,
                    { dataQuality: DQ, coreThreshold: 0.9 });
        assert.ok(r, 'die Qualitaetszeile entsteht gar nicht');
        assert.ok(r.message.startsWith('Datenbasis: 8 Day-2-Listen von 32 Spielern (797 Spieler im Turnier)'),
            'die Zeile nennt den Nenner nicht: ' + r.message);
        assert.ok(/Day 2/.test(r.hint) && /797/.test(r.hint),
            'der Hinweis erklaert die Quelle nicht: ' + r.hint);
    });

    it('der Berichtstext (englisch) nennt Day 2 lists', () => {
        const roh = schneide('algo_desc:    `MostConsistencyBuilder (Phase Y.2)',
                             'layers: {');
        const ausdruck = roh.replace(/^algo_desc:\s*/, '').replace(/,\s*$/, '');
        const f = new Function('window', 'result',
            'return ' + ausdruck.replace(/,\s*$/, '') + ';');
        const txt = f({ MostConsistencyBuilder: MCB },
                      { dataQuality: DQ, coreThreshold: 0.9 });
        assert.ok(/8 Day 2 lists from 32 pilots \(797 players\) analyzed\./.test(txt), txt);
        assert.ok(!/\b8 lists analyzed\b/.test(txt), 'die alte Formulierung steht wieder da');
    });
});

// ════════════════════════════════════════════════════════════════════
describe('Die Schnellreferenz ordnet ihre Zahlen ein', () => {
    let QR;
    before(() => {
        const g = {
            console, setTimeout,
            // Auch hier laedt der echte Modulcode mit download:true; der
            // Stub liest dieselbe Datei vom Datentraeger und beachtet das
            // Trennzeichen, das das Modul selbst mitgibt.
            Papa: {
                parse(url, opts) {
                    const rein = String(url).split('?')[0].replace(/^data\//, '');
                    try {
                        const txt = fs.readFileSync(D(rein), 'utf8').replace(/^﻿/, '');
                        const res = Papa.parse(txt, {
                            header: true, skipEmptyLines: true,
                            delimiter: opts.delimiter || ',',
                        });
                        setTimeout(() => opts.complete(res), 0);
                    } catch (e) {
                        setTimeout(() => opts.error ? opts.error(e) : opts.complete({ data: [] }), 0);
                    }
                },
            },
            getLang: () => 'de',
            MostConsistencyBuilder: MCB,
            // Die ECHTE Zahlenumrechnung aus js/app-utils.js, aus der
            // Datei geschnitten statt nachgebaut — ein Nachbau koennte
            // Dezimalkommas anders lesen als die Seite.
            parseLocaleNumber: (function () {
                const q = fs.readFileSync(path.join(WURZEL, 'js', 'app-utils.js'), 'utf8');
                const a = q.indexOf('function parseLocaleNumber(');
                assert.ok(a > -1, 'parseLocaleNumber nicht gefunden');
                let tiefe = 0, i = q.indexOf('{', a);
                const start = i;
                for (; i < q.length; i++) {
                    if (q[i] === '{') tiefe++;
                    else if (q[i] === '}') { tiefe--; if (tiefe === 0) break; }
                }
                assert.ok(i > start, 'Funktionsrumpf nicht abgegrenzt');
                return new Function('return ' + q.slice(a, i + 1) + '; return parseLocaleNumber;')();
            })(),
        };
        g.window = g; g.globalThis = g;
        vm.createContext(g);
        zahlKommaEinsetzen(g);
        vm.runInContext(
            fs.readFileSync(path.join(WURZEL, 'js', 'current-meta-quickref.js'), 'utf8'),
            g, { filename: 'current-meta-quickref.js' });
        QR = g._currentMetaQuickRefInternals;
    });

    it('die Major-Kachel sagt Tag 2 und nennt Spieler und Feld', () => {
        const e = ERHEBUNG.find(x => x.feld > 0);
        assert.ok(e, 'Vorpruefung: ein Turnier mit Feldgroesse');
        const zeile = PER.find(r => String(r.tournament_id || '').trim() === e.tid
            && LABS.some(x => String(x.tournament_id || '').trim() === e.tid
                && norm(x.deck_name) === norm(r.deck_archetype)));
        assert.ok(zeile, 'Vorpruefung: ein Archetyp mit Labs-Zeile');
        const soll = MCB.turnierFeld(e.tid, zeile.deck_archetype);

        const html = QR._renderRefHeader({
            tournament_id: e.tid,
            deck_archetype: zeile.deck_archetype,
            tournament_name: 'World Championships 2026 – Limitless',
            tournament_date: '2026-08-28',
            place: 37, player_name: 'Testspieler',
            wins: 0, losses: 0, ties: 0,
            cards: [{ name: 'Test', count: 4 }],
        }, 'major');
        assert.ok(/Day-2-Liste/.test(html), 'Major-Kachel nennt Tag 2 nicht:\n' + html);
        assert.ok(html.includes(String(soll.n_piloten)),
            `Major-Kachel nennt die Pilotenzahl ${soll.n_piloten} nicht`);
        assert.ok(/im Turnier/.test(html), 'Major-Kachel nennt das Turnier nicht');
        assert.ok(/title="[^"]*Day 2[^"]*"/.test(html),
            'Major-Kachel erklaert Tag 2 nicht im title');
    });

    it('ohne Labs-Zahlen steht nur das Wort Tag 2 — keine geratene Feldgroesse', () => {
        const html = QR._renderRefHeader({
            tournament_id: 'gibt-es-nicht',
            deck_archetype: 'gibt-es-auch-nicht',
            tournament_name: 'Testturnier', tournament_date: '2026-01-01',
            place: 3, player_name: 'X', wins: 0, losses: 0, ties: 0,
            cards: [{ name: 'Test', count: 4 }],
        }, 'major');
        assert.ok(/Day-2-Liste/.test(html), 'Tag 2 fehlt');
        const sub = html.match(/past-meta-best-sub[^>]*>([^<]*)</)[1];
        assert.ok(!/Feld|Piloten/.test(sub),
            'geratene Feldgroesse oder Pilotenzahl in der Kopfzeile: ' + sub);
    });

    it('die Online-Kachel nennt das Feld — und sagt NICHT Tag 2', async () => {
        /* Die Online-Quelle hat keinen Tag 2. Nachgezaehlt in
           data/online_tournament_dated_cards.csv: bei keinem Turnier
           decken die veroeffentlichten Listen das Feld. "Tag 2" hier
           waere eine falsche Quellenangabe — diese Zusicherung haelt
           sie draussen. */
        const html = QR._renderRefHeader({
            tournament_name: 'Testturnier Online',
            tournament_date: '2026-09-06',
            total_decks_in_archetype: 8,
            total_players: 214,
            cards: [{ name: 'Test', count: 4 }],
        }, 'online');
        const sub = html.match(/past-meta-best-sub[^>]*>([^<]*)</)[1];
        assert.ok(/214/.test(sub), 'Online-Kachel nennt die Feldgroesse nicht: ' + sub);
        assert.ok(/Spielern im Turnier/.test(sub), 'Einordnung fehlt: ' + sub);
        assert.ok(!/Tag.?2/.test(sub),
            'Online-Kachel behauptet Tag 2 — die Quelle kennt keinen: ' + sub);
    });

    it('ohne total_players steht keine geratene Feldgroesse', () => {
        const html = QR._renderRefHeader({
            tournament_name: 'Testturnier Online',
            tournament_date: '2026-09-06',
            total_decks_in_archetype: 8,
            cards: [{ name: 'Test', count: 4 }],
        }, 'online');
        const sub = html.match(/past-meta-best-sub[^>]*>([^<]*)</)[1];
        assert.ok(!/im Feld|in the field/.test(sub), 'erfundene Feldgroesse: ' + sub);
        assert.ok(/8 /.test(sub), 'Listenzahl fehlt: ' + sub);
    });

    it('der synthetisierte Online-Bau reicht total_players wirklich durch', async () => {
        const rows = Papa.parse(
            fs.readFileSync(D('online_tournament_dated_cards.csv'), 'utf8').replace(/^﻿/, ''),
            { header: true, skipEmptyLines: true, delimiter: ';' }).data;
        const mitFeld = rows.filter(r => zahl(r.total_players) > 0);
        assert.ok(mitFeld.length > 0,
            'Vorpruefung: die Online-Datei fuehrt total_players — '
            + 'ohne sie kann die Kachel den Nenner nicht nennen');
        const arch = mitFeld[0].archetype;
        const bau = await QR._findSynthesizedOnlineBuild(arch);
        if (!bau) return;   // Archetyp faellt durch die Rundung — kein Fehler
        const sollFeld = rows
            .filter(r => norm(r.archetype) === norm(arch)
                && String(r.tournament_id || '').trim() === String(bau.tournament_id || '').trim())
            .reduce((m, r) => Math.max(m, zahl(r.total_players)), 0);
        assert.equal(bau.total_players, sollFeld,
            'die Kachel bekaeme eine andere Feldgroesse als die Datei fuehrt');
    });
});

// ════════════════════════════════════════════════════════════════════
describe('Die Gewichtung gewichtet INNERHALB des Cuts', () => {
    /* Punkt 4 des Auftrags. Die Gewichtung selbst wurde NICHT geaendert
       — gemessen wurde kein Fehler an ihr. Geaendert wurde, was der
       Code ueber sie behauptet. Diese Zusicherungen halten die
       Richtigstellung fest, und zwar ausgefuehrt: sie rechnen die
       Gewichte und die Mehrheitsdiagnose auf GESETZTEN Eingaben nach,
       statt Woerter im Quelltext zu suchen. */

    it('das unterste Band ist NICHT "Day-1-only" — es gibt keine solche Liste', () => {
        /* Die Eigenschaft, nicht das Wort: gaebe es Day-1-only-Listen,
           haette mindestens ein Turnier mehr Listen als day2-Spieler.
           Das ist oben schon geprueft; hier die Folgerung fuer das
           Gewicht. Platz 122 bei Worlds bekommt das Band 0,1 (absolut)
           bzw. 0,2 (Perzentil) — beides sind Day-2-Gewichte. */
        const w = MCB._internals.placementWeight;
        const e = ERHEBUNG.find(x => x.feld > 0 && x.listen > 32);
        assert.ok(e, 'Vorpruefung: ein Turnier mit Listen jenseits von Platz 32');
        const letzter = e.plaetze[e.plaetze.length - 1];
        assert.ok(letzter <= e.listen,
            'der letzte Platz mit Liste liegt hinter dem Cut — dann waere '
            + '"Day-1-only" doch richtig und die Beschriftung muesste zurueck');
        assert.ok(w(letzter, e.feld) > 0,
            'die letzte Day-2-Liste bekaeme gar kein Gewicht');
    });

    it('das Perzentil misst am Feld, die Gewichtung laeuft ueber den Cut', () => {
        const w = MCB._internals.placementWeight;
        // Gesetzte Werte: Platz 37 in einem Feld von 797 ist das obere
        // 4,6 % des FELDES und liegt zugleich im oberen Viertel des
        // Cuts von 143. Beide Aussagen gelten; das Gewicht folgt dem
        // Feldperzentil.
        assert.strictEqual(w(37, 797), 0.6);
        // Derselbe Platz, aber als Perzentil des CUTS gerechnet (37/143
        // = 25,9 %) ergaebe 0,1 — die Rechnung nimmt also wirklich das
        // Feld als Nenner, nicht den Cut.
        assert.notStrictEqual(w(37, 143), 0.6);
        assert.strictEqual(w(37, 143), 0.1);
    });

    it('die Mehrheitsdiagnose zaehlt LISTEN, nie Spieler', async () => {
        /* Gesetzter Fall: acht Listen wie bei Mega Excadrill. Kaeme in
           plurality_n oder naive_n je eine Zahl heraus, die groesser
           als die Listenzahl ist, wuerde der Text "x/y lists" eine
           Feldmehrheit behaupten. */
        const res = await MCB.build('Mega Excadrill');
        if (!res || !res.dataQuality || !res.dataQuality.sufficient) return;
        const n = res.dataQuality.n_lists;
        const treffer = (res.trace || [])
            .filter(t => t.decision === 'alternative_count_suggestion');
        for (const t of treffer) {
            assert.ok(t.plurality_n + t.naive_n <= n,
                `Mehrheitsdiagnose zaehlt ${t.plurality_n + t.naive_n} von ${n} Listen`);
            assert.ok(/lists\)/.test(String(t.detail || '')),
                'der Text nennt keine Listen: ' + t.detail);
            assert.ok(!/Field plurality/i.test(String(t.detail || '')),
                'der Text behauptet wieder eine Feldmehrheit: ' + t.detail);
        }
    });

    it('die Schwelle von 3 haengt an der Stichprobe, nicht am Feld', async () => {
        /* Die Zusage: ein Archetyp mit weniger als drei Listen wird
           abgelehnt, und die Ablehnung sagt dazu, dass es Day-2-Listen
           sind.

           WZ-51 (20.11.2026, Wochenlauf 44686101979): hier wurde der Fall
           aus den echten Daten gesucht — irgendein Archetyp mit unter drei
           Listen ueber ALLE Formate. Diese Woche war das "Incineroar", den
           der Motor im laufenden Fenster gar nicht sieht; er lehnte mit
           "No per-decklist data" ab (0 Listen, eigener Weg), und der Test
           wurde rot, obwohl der Motor richtig rechnete. Der Fall wird jetzt
           gesetzt: genau zwei Listen, Gegenprobe mit drei. */
        const KOPF = 'tournament_id,limitless_tournament_id,tournament_name,tournament_date,'
                   + 'meta,place,player_name,deck_archetype,deck_slug,wins,losses,ties,'
                   + 'card_name,card_identifier,set_code,set_number,count,type,is_ace_spec,'
                   + 'quelle,druck_quelle,scraped_at';
        const zeile = (platz, spieler) =>
            `9998,,Schwellenprobe,2026-09-01,TEF-PBL,${platz},${spieler},Schwellendeck,1,3,1,0,`
            + 'Testkarte,Testkarte-x,TST,1,4,Pokemon,No,papier,,';
        const baue = async (n) => {
            const csv = [KOPF, ...Array.from({ length: n }, (_, i) => zeile(i + 1, 'S' + i))].join('\n');
            const m = ladeMotor({ 'tournament_decklists_per_player.csv': csv }).MostConsistencyBuilder;
            await m.loadData();
            return (await m.build('Schwellendeck')).dataQuality;
        };
        const zwei = await baue(2);
        assert.equal(zwei.n_lists, 2, 'Vorpruefung: der gesetzte Fall liefert zwei Listen');
        assert.equal(zwei.sufficient, false, 'zwei Listen, wird aber gebaut');
        assert.ok(/Day 2/.test(zwei.warning),
            'die Ablehnung sagt nicht, dass es Day-2-Listen sind: ' + zwei.warning);
        const drei = await baue(3);
        assert.notEqual(drei.sufficient, false,
            'Gegenprobe: drei Listen erreichen die Schwelle — ' + drei.warning);
    });
});

// ════════════════════════════════════════════════════════════════════
describe('Fehlt eine Zahl, wird sie NICHT geraten — gesetzter Fall', () => {
    /* Diese beiden Zusicherungen brauchen einen Fall, den die echten
       Daten gerade nicht hergeben: ein Turnier, das in KEINER Labs-Datei
       steht. Also wird genau eine Datei ersetzt — die Listen-CSV — und
       alle anderen bleiben echt. Ohne diesen Block rutschten im
       Mutationslauf zwei Aenderungen gruen durch, die im Ausfall eine
       Zahl erfinden (Notwert 1000 fuer das Feld, Notwert 797/32 in der
       Schnellreferenz). */

    const KOPF = 'tournament_id,limitless_tournament_id,tournament_name,tournament_date,'
               + 'meta,place,player_name,deck_archetype,deck_slug,wins,losses,ties,'
               + 'card_name,card_identifier,set_code,set_number,count,type,is_ace_spec,'
               + 'quelle,druck_quelle,scraped_at';
    function zeile(platz, spieler, karte, anzahl) {
        return `9999,,Testturnier ohne Labs-Zeile,2026-09-01,TEF-PBL,${platz},${spieler},`
             + `Testarchetyp,1,3,1,0,${karte},${karte}-x,TST,1,${anzahl},Pokemon,No,papier,,`;
    }
    const ERSATZ_CSV = [KOPF,
        zeile(1, 'A', 'Testkarte', 4), zeile(1, 'A', 'Zweitkarte', 2),
        zeile(2, 'B', 'Testkarte', 4), zeile(2, 'B', 'Zweitkarte', 2),
        zeile(3, 'C', 'Testkarte', 4), zeile(3, 'C', 'Zweitkarte', 2),
        zeile(4, 'D', 'Testkarte', 4), zeile(4, 'D', 'Zweitkarte', 2),
    ].join('\n');

    let dq;
    before(async () => {
        const g = ladeMotor({ 'tournament_decklists_per_player.csv': ERSATZ_CSV });
        const m = g.MostConsistencyBuilder;
        await m.loadData();
        const res = await m.build('Testarchetyp');
        dq = res.dataQuality;
        // Vorpruefung: der gesetzte Fall greift ueberhaupt.
        assert.equal(dq.n_lists, 4,
            'der Ersatzbestand liefert nicht die vier gesetzten Listen');
    });

    it('kennt das Turnier keine Labs-Zeile, bleiben BEIDE Zahlen leer', () => {
        assert.equal(dq.feldgroesse, null,
            `Feldgroesse ${dq.feldgroesse} fuer ein Turnier ohne Labs-Zeile — `
            + 'das ist eine erfundene Zahl');
        assert.equal(dq.n_piloten, null,
            `Pilotenzahl ${dq.n_piloten} fuer einen Archetyp ohne Labs-Zeile`);
    });

    it('der Satz nennt dann nur die Listenzahl und das Wort Tag 2', () => {
        assert.equal(MCB.datenbasisSatz(dq, 'de'), '4 Day-2-Listen');
        const h = MCB.datenbasisHinweis(dq, 'de');
        assert.ok(/Day 2/.test(h), 'Tag 2 fehlt im Hinweis');
        assert.ok(!/\d/.test(h.replace(/Day 2/g, '')),
            'im Hinweis steht eine Zahl, die es nicht gibt: ' + h);
    });

    it('ohne Motor rät die Major-Kachel keine Feldgroesse', () => {
        // Genau der Ausfall, den die Kachel abfangen muss: das
        // Builder-Modul ist nicht geladen. Dann darf dort das Wort
        // Tag 2 stehen — aber keine Zahl.
        const g = {
            console, setTimeout, Papa,
            getLang: () => 'de',
            parseLocaleNumber: (x) => Number(x) || 0,
        };
        g.window = g; g.globalThis = g;
        vm.createContext(g);
        zahlKommaEinsetzen(g);
        vm.runInContext(
            fs.readFileSync(path.join(WURZEL, 'js', 'current-meta-quickref.js'), 'utf8'),
            g, { filename: 'current-meta-quickref.js' });
        const html = g._currentMetaQuickRefInternals._renderRefHeader({
            tournament_id: '0071', deck_archetype: 'Mega Excadrill',
            tournament_name: 'Worlds', tournament_date: '2026-08-28',
            place: 37, player_name: 'X', wins: 0, losses: 0, ties: 0,
            cards: [{ name: 'Test', count: 4 }],
        }, 'major');
        const sub = html.match(/past-meta-best-sub[^>]*>([^<]*)</)[1];
        assert.ok(/Day-2-Liste/.test(sub), 'Tag 2 fehlt: ' + sub);
        assert.ok(!/Feld|Piloten/.test(sub),
            'ohne Motor steht dort eine erfundene Zahl: ' + sub);
    });
});

// ════════════════════════════════════════════════════════════════════
describe('Die Mehrheitsdiagnose nennt Listen, nicht das Feld', () => {
    /* Die Diagnose feuert bei den heutigen Daten nicht (Mutation 18 kam
       deshalb gruen durch: es entstand gar kein trace-Eintrag). Ihr
       Text ist trotzdem eine Aussage, die auf dem Schirm landen kann,
       sobald sie feuert. Also wird die Textvorlage AUS DER DATEI
       GESCHNITTEN und mit gesetzten Werten ausgefuehrt — beide
       Vorkommen, denn es gibt sie fuer Core- und fuer Tech-Karten. */
    const QUELLE = fs.readFileSync(
        path.join(WURZEL, 'js', 'deck-builder-consistency.js'), 'utf8');

    const GESETZT = {
        plurality_n: 5, naive_n: 3, suggested_count: 3,
        placement_gap: 60, plurality_median: 40, naive_median: 100,
        p_value: 0.0004, alpha: 0.001,
    };

    it('beide Textvorlagen sprechen von Day-2-Listen', () => {
        const vorlagen = [];
        const marke = 'detail: `';
        let i = QUELLE.indexOf(marke);
        while (i > -1) {
            const ende = QUELLE.indexOf('`,\n', i);
            if (ende > i && /plurality_n/.test(QUELLE.slice(i, ende))) {
                vorlagen.push(QUELLE.slice(i + marke.length - 1, ende + 1));
            }
            i = QUELLE.indexOf(marke, i + 1);
        }
        assert.equal(vorlagen.length, 2,
            `Vorpruefung: zwei Textvorlagen erwartet, ${vorlagen.length} gefunden — `
            + 'ohne sie prueft diese Zusicherung nichts');
        for (const v of vorlagen) {
            // Die zwei Vorlagen nennen die aktuell gebaute Kopienzahl
            // unterschiedlich (`copies` im Core-, `placed` im Tech-Zweig).
            const f = new Function('altSuggestion', 'copies', 'placed',
                'return ' + v + ';');
            const txt = f(GESETZT, 4, 4);
            assert.ok(/lists\)/.test(txt), 'der Text nennt keine Listen: ' + txt);
            assert.ok(!/[Ff]ield plurality/.test(txt),
                'der Text behauptet eine MEHRHEIT DES FELDES. Gerechnet wird sie '
                + 'ueber _perListCounts, also ueber die veroeffentlichten '
                + 'Day-2-Listen — bei Mega Excadrill 8 Listen von 32 Spieler. '
                + 'Text: ' + txt);
            assert.ok(/[Dd]ay-2/.test(txt),
                'der Text sagt nicht, dass es Day-2-Listen sind: ' + txt);
        }
    });

    it('der Quelltext behauptet nirgends mehr eine Feldmehrheit', () => {
        assert.equal((QUELLE.match(/[Ff]ield plurality/g) || []).length, 0,
            'irgendwo steht wieder "field plurality" — die Mehrheit ist die '
            + 'der ausgewerteten Listen, und die sind der Day-2-Cut');
    });
});
