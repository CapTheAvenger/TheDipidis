'use strict';
/**
 * Die Decklisten je Spieler liegen im Repo als Auszuege je Format und Monat
 * (SC-45, 04.11.2026): data/tournament_decklists_per_player_<META>_<JJJJ-MM>.txt
 * plus data/tournament_decklists_per_player_verzeichnis.json. Der Monolith
 * (99,5 MiB, mit Puebla/Danzig 106,5 MiB) lag ueber GitHubs 100-MiB-Grenze.
 *
 * SC-78 (24.12.2026): kompakt statt CSV, Aufbau in js/decklisten-kompakt.js. Ein
 * Auszug, der noch als .csv daliegt (Pruefungen), wird weiter gelesen.
 *
 * Node-Gegenstueck zu scripts/per_player_auszuege.py fuer Skripte und Tests.
 * Das Frontend (js/deck-builder-consistency.js) liest das Verzeichnis selbst.
 *
 *   const ppa = require('./per-player-auszuege');
 *   ppa.pfade(DATA)             // alle Auszuege, Schluessel sortiert
 *   ppa.pfade(DATA, 'TEF-30C')  // nur dieses Format
 *   ppa.text(DATA, 'TEF-30C')   // EIN CSV-Text mit einer Kopfzeile
 *   for (const z of ppa.zeilen(DATA, ['quelle', 'place'])) …
 *                               // Zeile fuer Zeile, nur diese Felder
 */
const fs = require('fs');
const path = require('path');
const kompakt = require('../js/decklisten-kompakt.js');

const PRAEFIX = 'tournament_decklists_per_player';
const MONOLITH = PRAEFIX + '.csv';
const VERZEICHNIS = PRAEFIX + '_verzeichnis.json';
const UNSORTIERT = '_unsorted';
const ENDUNGEN = ['.txt', '.csv'];

function metaAusSchluessel(key) {
    if (key === UNSORTIERT) return '';
    const m = /^(.+)_(\d{4}-\d{2}|unbekannt)$/.exec(key);
    return m ? m[1] : key;
}

function dateiname(key) { return `${PRAEFIX}_${key}${ENDUNGEN[0]}`; }

const schluesselVon = (name) => name.replace(/\.(txt|csv)$/, '').slice(PRAEFIX.length + 1);

function istAuszug(name) {
    return name.startsWith(PRAEFIX + '_') && ENDUNGEN.some((e) => name.endsWith(e));
}

function verzeichnis(dataDir) {
    const p = path.join(dataDir, VERZEICHNIS);
    if (!fs.existsSync(p)) return null;
    return JSON.parse(fs.readFileSync(p, 'utf8').replace(/^\uFEFF/, ''));
}

/** Die Auszuege in fester Reihenfolge; massgeblich ist das Verzeichnis. */
function pfade(dataDir, meta) {
    const vz = verzeichnis(dataDir);
    let keys;
    if (vz && Array.isArray(vz.auszuege)) {
        keys = vz.auszuege.map((a) => a.schluessel).filter(Boolean);
    } else {
        keys = fs.readdirSync(dataDir).filter(istAuszug)
            .map(schluesselVon);
    }
    keys = Array.from(new Set(keys)).sort();
    if (meta !== undefined && meta !== null) keys = keys.filter((k) => metaAusSchluessel(k) === meta);
    return keys.map((k) => ENDUNGEN.map((e) => path.join(dataDir, `${PRAEFIX}_${k}${e}`))
        .find((p) => fs.existsSync(p))).filter(Boolean);
}

function metas(dataDir) {
    return Array.from(new Set(pfade(dataDir).map((p) =>
        metaAusSchluessel(schluesselVon(path.basename(p)))))).filter(Boolean).sort();
}

const inCsv = (w) => (/[",\n\r]/.test(w) ? '"' + w.replace(/"/g, '""') + '"' : w);

/** EIN Auszug als CSV-Text — fuer Leser, die einen CSV-Leser fuettern. */
function csvText(pfad) {
    const inhalt = fs.readFileSync(pfad, 'utf8').replace(/^\uFEFF/, '');
    if (!pfad.endsWith('.txt')) return inhalt;
    const teile = [];
    let plan = null;
    const kopf = kompakt.decks(inhalt, (d, liste, k) => {
        if (!plan) {
            plan = k.spalten.map((s) => (s === 'count' ? -1
                : k.karte.includes(s) ? [k.karte.indexOf(s)] : k.deck.indexOf(s)));
        }
        const deck = d.map(inCsv);
        for (const [karte, anzahl] of liste) {
            teile.push(plan.map((x) => (x === -1 ? anzahl : Array.isArray(x) ? inCsv(karte[x[0]]) : deck[x])).join(','));
        }
    });
    return [kopf.spalten.join(','), ...teile].join('\n') + '\n';
}

/** Alle Auszuege als EIN CSV-Text mit einer Kopfzeile. */
function text(dataDir, meta) {
    const teile = [];
    let kopf = null;
    for (const p of pfade(dataDir, meta)) {
        const inhalt = csvText(p);
        if (!inhalt) continue;
        const nl = inhalt.indexOf('\n');
        const erste = nl < 0 ? inhalt : inhalt.slice(0, nl);
        const rest = nl < 0 ? '' : inhalt.slice(nl + 1);
        if (kopf === null) { kopf = erste; teile.push(kopf + '\n'); }
        if (rest) teile.push(rest.endsWith('\n') ? rest : rest + '\n');
    }
    return teile.join('');
}

/** Eine CSV-Zeile in Felder zerlegen; Anfuehrungszeichen werden beachtet. */
function felderDerZeile(zeile) {
    if (zeile.indexOf('"') < 0) return zeile.split(',');
    const aus = [];
    let feld = '';
    let innen = false;
    for (let i = 0; i < zeile.length; i++) {
        const c = zeile[i];
        if (innen) {
            if (c !== '"') feld += c;
            else if (zeile[i + 1] === '"') { feld += '"'; i++; } else innen = false;
        } else if (c === '"') innen = true;
        else if (c === ',') { aus.push(feld); feld = ''; } else feld += c;
    }
    aus.push(feld);
    return aus;
}

/** SC-64 (22.12.2026): alle Datenzeilen nacheinander, EIN Auszug zugleich im
 *  Speicher. `text()` baut den ganzen Bestand (ueber 280 MB) als einen String —
 *  wer nur ein paar Spalten zaehlt, nimmt diese Funktion. Die Spalten werden
 *  je Datei ueber die Kopfzeile gesucht; fehlt eine, ist das ein Fehler und
 *  kein stilles undefined. */
function* zeilen(dataDir, felder, meta) {
    for (const p of pfade(dataDir, meta)) {
        if (p.endsWith('.txt')) {
            try {
                yield* kompakt.zeilen(fs.readFileSync(p, 'utf8'), felder);
            } catch (e) { throw new Error(`${path.basename(p)}: ${e.message}`); }
            continue;
        }
        const inhalt = fs.readFileSync(p, 'utf8').replace(/^\uFEFF/, '');
        let von = inhalt.indexOf('\n');
        if (von < 0) continue;
        const kopf = felderDerZeile(inhalt.slice(0, von).replace(/\r$/, ''));
        const stellen = felder.map((f) => {
            const i = kopf.indexOf(f);
            if (i < 0) throw new Error(`${path.basename(p)}: Spalte ${f} fehlt`);
            return i;
        });
        while (von >= 0 && von + 1 < inhalt.length) {
            const bis = inhalt.indexOf('\n', von + 1);
            const zeile = inhalt.slice(von + 1, bis < 0 ? inhalt.length : bis).replace(/\r$/, '');
            von = bis;
            if (!zeile) continue;
            const teile = felderDerZeile(zeile);
            const o = {};
            for (let i = 0; i < felder.length; i++) o[felder[i]] = teile[stellen[i]] || '';
            yield o;
        }
    }
}

function anzahlZeilen(dataDir, meta) {
    let n = 0;
    for (const p of pfade(dataDir, meta)) {
        const inhalt = fs.readFileSync(p, 'utf8');
        if (p.endsWith('.txt')) {
            kompakt.decks(inhalt, (_, liste) => { n += liste.length; });
            continue;
        }
        let z = 0;
        for (let i = 0; i < inhalt.length; i++) if (inhalt.charCodeAt(i) === 10) z++;
        if (!inhalt.endsWith('\n') && inhalt.length) z++;
        n += Math.max(0, z - 1);
    }
    return n;
}

module.exports = { PRAEFIX, MONOLITH, VERZEICHNIS, UNSORTIERT, metaAusSchluessel, dateiname,
    istAuszug, verzeichnis, pfade, metas, csvText, text, zeilen, felderDerZeile, anzahlZeilen };
