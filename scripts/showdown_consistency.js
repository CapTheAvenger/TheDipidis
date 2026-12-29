#!/usr/bin/env node
/**
 * Consistency-Decks fuer TCG Showdown — data/showdown_consistency.json
 *
 * Bestellung Hausi, 29.12.2026 (TS-45): in Showdown ein Meta waehlen (aktuell oder Japan), einen Archetyp antippen und sofort
 * ein „Max Consistency“-Deck spielen, ohne es vorher zu speichern.
 *
 * Es gibt nur EINEN Generator: den der Seite (autoCompleteConsistency in js/app-deck-builder.js). Er haengt an der geladenen
 * Seite, darum oeffnet dieses Skript sie in einem leeren Browser gegen die Dateien dieses Klons und laesst ihn je Archetyp
 * laufen. Nachgebaut wird nichts; aendert sich der Generator, aendern sich diese Decks mit.
 *
 * Archetypen: alle aus der Auswahl der Seite mit mindestens MIN_LISTEN Listen, die groessten HOECHSTENS je Meta.
 * Ein Deck, das nicht auf 60 Karten kommt, steht mit Grund in _meta.ohne_deck statt in der Liste.
 *
 * Aufruf: node scripts/showdown_consistency.js        (braucht @playwright/test und Chromium)
 */
'use strict';
const fs = require('node:fs');
const http = require('node:http');
const path = require('node:path');

const ROOT = path.join(__dirname, '..');
const ZIEL = path.join(ROOT, 'data', 'showdown_consistency.json');
const MIN_LISTEN = 10, HOECHSTENS = 60, MIN_DECKS = 5;
const RAEUME = {
    aktuell: { hash: 'current-analysis', wahl: 'currentMetaDeckSelect', quelle: 'currentMeta', karten: 'currentCurrentMetaDeckCards', deck: 'currentMetaDeck' },
    japan: { hash: 'city-league-analysis', wahl: 'cityLeagueDeckSelect', quelle: 'cityLeague', karten: 'currentCityLeagueDeckCards', deck: 'cityLeagueDeck' },
};
const ART = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.csv': 'text/csv', '.svg': 'image/svg+xml', '.png': 'image/png', '.webp': 'image/webp' };

/** „Basic Box (195 Decks) · Mega Kangaskhan Ogerpon“ → { name, listen }; das aktuelle Meta nennt keine Zahl → listen null. */
function auswahlLesen(text) {
    const t = String(text || '').trim();
    const m = /^(.*?)\s*\((\d+)\s+Decks?\)/i.exec(t);
    return m && m[1] ? { name: m[1].trim(), listen: Number(m[2]) } : { name: t, listen: null };
}
/** Sammelgruppen sind kein Deck. */
const istArchetyp = (wert) => !!wert && !/GROUP:|__/.test(wert) && !/^(other|others|unknown)$/i.test(wert);
/** { "Name (SET NR)": 4 } → Karten; null, wenn eine Zeile keinen Druck nennt. */
function kartenLesen(deck) {
    const aus = [];
    for (const [k, n] of Object.entries(deck || {})) {
        const m = /^(.*) \(([A-Za-z0-9-]+) ([^) ]+)\)$/.exec(k);
        if (!m || !(n > 0)) return null;
        aus.push({ anzahl: n, name: m[1], set: m[2], nummer: m[3] });
    }
    return aus;
}
/** Grund, warum ein Ergebnis kein spielbares Deck ist, sonst null. */
function mangel(karten) {
    if (!karten) return 'Karte ohne Druckangabe';
    const summe = karten.reduce((s, k) => s + k.anzahl, 0);
    if (summe !== 60) return `${summe} statt 60 Karten`;
    // 59 Basis-Energien und eine Karte sind kein Deck: dann hat der Generator keine Daten gefunden (29.12.2026)
    return karten.length < 10 ? `nur ${karten.length} verschiedene Karten` : null;
}

/** Darf dieser Eintrag in die Datei? Grund als Text, sonst null. */
function deckFehler(x) {
    if (!x || !x.archetyp || !x.name) return 'ohne Namen';
    if (!(x.listen >= MIN_LISTEN)) return `nur ${x.listen} Listen`;
    if (!(x.karten || []).every((k) => k.set && k.nummer && k.name && k.anzahl > 0)) return 'Karte ohne Druckangabe';
    return mangel(x.karten);
}

function server() {
    const s = http.createServer((q, a) => {
        const datei = path.normalize(path.join(ROOT, decodeURIComponent(new URL(q.url, 'http://x').pathname)));
        if (!datei.startsWith(ROOT + path.sep) || !fs.existsSync(datei) || !fs.statSync(datei).isFile()) { a.statusCode = 404; a.end(); return; }
        a.setHeader('content-type', ART[path.extname(datei)] || 'application/octet-stream');
        fs.createReadStream(datei).pipe(a);
    });
    return new Promise((ok) => { s.listen(0, '127.0.0.1', () => ok(s)); });
}

async function raum(browser, port, R) {
    const ctx = await browser.newContext({ viewport: { width: 1300, height: 900 }, locale: 'de-DE', serviceWorkers: 'block' });
    const seite = await ctx.newPage();
    await seite.route((u) => u.hostname !== '127.0.0.1', (r) => r.abort());
    await seite.goto(`http://127.0.0.1:${port}/index.html#${R.hash}`, { waitUntil: 'domcontentloaded' });
    await seite.waitForFunction((id) => { const s = document.getElementById(id); return s && s.options.length > 5 && typeof window.autoCompleteConsistency === 'function' && Object.keys(window.cardsBySetNumberMap || {}).length > 1000; }, R.wahl, { timeout: 120000 });
    await seite.waitForTimeout(3000);
    const optionen = await seite.evaluate((id) => [...document.getElementById(id).options].map((o) => [o.value, o.text]), R.wahl);
    const gesehen = new Set();
    const wahl = optionen.map(([wert, text]) => ({ wert, ...auswahlLesen(text) }))
        .filter((o) => istArchetyp(o.wert) && (o.listen === null || o.listen >= MIN_LISTEN) && !gesehen.has(o.wert) && gesehen.add(o.wert))
        .sort((a, b) => (b.listen || 0) - (a.listen || 0));
    const decks = [], ohne = [];
    for (const o of wahl) {
        if (decks.length + ohne.length >= HOECHSTENS && o.listen !== null) break;
        const roh = await seite.evaluate(async ([wert, R]) => {
            const w = (t) => new Promise((r) => setTimeout(r, t));
            const s = document.getElementById(R.wahl);
            window[R.karten] = null; window[R.deck] = {};
            s.value = wert; s.dispatchEvent(new Event('change', { bubbles: true }));
            for (let i = 0; i < 80 && !(window[R.karten] && window[R.karten].length); i++) await w(150);
            await w(300);
            await window.autoCompleteConsistency(R.quelle, 'min');
            await w(200);
            const zahl = window[R.karten] && window[R.karten][0];
            return { deck: { ...window[R.deck] }, listen: Number(zahl && zahl.total_decks_in_archetype) || null };
        }, [o.wert, R]);
        const karten = kartenLesen(roh.deck), listen = o.listen ?? roh.listen, grund = mangel(karten);
        if (listen === null || listen < MIN_LISTEN) continue;
        const eintrag = { archetyp: o.wert, name: o.name, listen, karten }, fehler = grund || deckFehler(eintrag);
        if (fehler) ohne.push({ archetyp: o.wert, grund: fehler }); else decks.push(eintrag);
    }
    decks.sort((a, b) => b.listen - a.listen);
    await ctx.close();
    return { decks: decks.slice(0, HOECHSTENS), ohne };
}

async function main() {
    const { chromium } = require(process.env.PLAYWRIGHT_MODUL || '@playwright/test');
    const s = await server(), browser = await chromium.launch();
    try {
        const metas = {}, ohne = {};
        for (const [name, R] of Object.entries(RAEUME)) {
            const e = await raum(browser, s.address().port, R);
            console.log(`[showdown-consistency] ${name}: ${e.decks.length} Decks, ohne: ${e.ohne.map((o) => `${o.archetyp} (${o.grund})`).join(', ') || '–'}`);
            if (e.decks.length < MIN_DECKS) throw new Error(`${name}: nur ${e.decks.length} Decks — nichts geschrieben`);
            metas[name] = e.decks; ohne[name] = e.ohne;
        }
        const fenster = JSON.parse(fs.readFileSync(path.join(ROOT, 'data', 'format_window.json'), 'utf8'));
        const aus = {
            _meta: { beschreibung: 'Max-Consistency-Decks je Archetyp fuer TCG Showdown, gebaut mit dem Generator der Seite. Erzeugt von scripts/showdown_consistency.js.', erzeugt_am: new Date().toISOString().slice(0, 10), format: `${fenster.oldest_legal_set}-${fenster.current_set}`, format_jp: fenster.current_set_jp || null, mindest_listen: MIN_LISTEN, ohne_deck: ohne },
            ...metas,
        };
        fs.writeFileSync(ZIEL, JSON.stringify(aus) + '\n');
    } finally { await browser.close(); s.close(); }
}
module.exports = { auswahlLesen, istArchetyp, kartenLesen, mangel, deckFehler };
if (require.main === module) main().catch((e) => { console.error('[showdown-consistency]', e); process.exit(1); });
