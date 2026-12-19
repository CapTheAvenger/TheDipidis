#!/usr/bin/env node
'use strict';
/*
 * FE-125 Hall of Fame (Hausi 19.12.2026): je Meta die Majors vom neuesten zum
 * aeltesten, je Turnier die Archetypen nach bester Platzierung mit den drei
 * besten Listen, dazu je Archetyp eine Konsens-Liste des Metas.
 *
 * Quelle: data/tournament_decklists_per_player_<META>_<MONAT>.csv, NUR
 * Zeilen mit quelle=papier (Majors). Online-Listen gehoeren nicht hinein.
 * Die Konsens-Liste rechnet der echte Deckbau-Motor (js/deck-builder-
 * consistency.js, „Most consistent“) — in einem vm-Kontext, gefuettert mit
 * genau den Major-Listen dieses Metas. Keine zweite Rechnung daneben.
 *
 * Ausgabe: data/hall_of_fame/index.json und data/hall_of_fame/<META>.json.
 * Aufruf: node scripts/build_hall_of_fame.js [--daten data]
 */
const fs = require('fs');
const path = require('path');
const vm = require('vm');

const ROOT = path.join(__dirname, '..');
const argDaten = process.argv.indexOf('--daten');
const DATEN = argDaten > 0 ? path.resolve(process.argv[argDaten + 1]) : path.join(ROOT, 'data');
const ZIEL = path.join(DATEN, 'hall_of_fame');
const TOP_N = 3;

/** RFC-4180-CSV in Objekte (Kopfzeile = Schluessel). */
function csvLesen(text) {
    if (text.charCodeAt(0) === 0xFEFF) text = text.slice(1);
    const zeilen = [];
    let feld = '', zeile = [], inQ = false;
    for (let i = 0; i < text.length; i++) {
        const c = text[i];
        if (inQ) {
            if (c === '"') {
                if (text[i + 1] === '"') { feld += '"'; i++; } else inQ = false;
            } else feld += c;
        } else if (c === '"') inQ = true;
        else if (c === ',') { zeile.push(feld); feld = ''; }
        else if (c === '\n') { zeile.push(feld.replace(/\r$/, '')); zeilen.push(zeile); zeile = []; feld = ''; }
        else feld += c;
    }
    if (feld.length || zeile.length) { zeile.push(feld); zeilen.push(zeile); }
    const kopf = zeilen.shift() || [];
    return zeilen.filter((z) => z.length > 1).map((z) => {
        const o = {};
        kopf.forEach((k, i) => { o[k] = z[i] == null ? '' : z[i]; });
        return o;
    });
}

function platzZahl(p) {
    const n = parseInt(String(p || '').trim(), 10);
    return Number.isFinite(n) && n > 0 ? n : 9999;
}

/** Turniere und Listen eines Metas aus den Major-Zeilen. */
function turniereBauen(zeilen, feldgroessen) {
    const turniere = new Map();
    for (const r of zeilen) {
        const tid = (r.tournament_id || r.limitless_tournament_id || '').trim();
        const arch = (r.deck_archetype || '').trim();
        if (!tid || !arch) continue;
        if (!turniere.has(tid)) {
            turniere.set(tid, {
                id: tid,
                limitless: (r.limitless_tournament_id || '').trim(),
                name: String(r.tournament_name || '').replace(/\s+–\s+Limitless$/, '').trim(),
                datum: String(r.tournament_date || '').slice(0, 10),
                spieler: feldgroessen.get(tid) || parseInt(r.spielerzahl, 10) || null,
                listen: new Map()
            });
        }
        const t = turniere.get(tid);
        const key = (r.player_name || '') + '|' + (r.place || '');
        if (!t.listen.has(key)) {
            t.listen.set(key, {
                platz: platzZahl(r.place), spieler: (r.player_name || '').trim(), archetyp: arch,
                slug: (r.deck_slug || '').trim(),
                bilanz: [r.wins, r.losses, r.ties].map((x) => parseInt(x, 10) || 0), karten: []
            });
        }
        const n = parseInt(r.count, 10) || 0;
        if (n > 0) t.listen.get(key).karten.push([r.type || '', r.card_name || '', r.set_code || '', r.set_number || '', n]);
    }
    return Array.from(turniere.values()).map((t) => {
        const jeArch = new Map();
        for (const l of t.listen.values()) {
            if (!jeArch.has(l.archetyp)) jeArch.set(l.archetyp, []);
            jeArch.get(l.archetyp).push(l);
        }
        const archetypen = Array.from(jeArch.entries()).map(([name, ls]) => {
            ls.sort((a, b) => a.platz - b.platz || a.spieler.localeCompare(b.spieler));
            return {
                name, slug: ls[0].slug, bester: ls[0].platz, listen: ls.length,
                top: ls.slice(0, TOP_N).map((l) => ({ platz: l.platz, spieler: l.spieler, bilanz: l.bilanz, karten: l.karten }))
            };
        }).sort((a, b) => a.bester - b.bester || b.listen - a.listen || a.name.localeCompare(b.name));
        return { id: t.id, limitless: t.limitless, name: t.name, datum: t.datum, spieler: t.spieler, listen: t.listen.size, archetypen };
    }).sort((a, b) => b.datum.localeCompare(a.datum) || b.id.localeCompare(a.id));
}

/** Konsens je Archetyp mit dem echten Deckbau-Motor, nur aus diesen Listen. */
async function konsensRechnen(meta, zeilen, archetypen, kartenDb) {
    const src = fs.readFileSync(path.join(ROOT, 'js', 'deck-builder-consistency.js'), 'utf8');
    const lies = (rel) => fs.readFileSync(path.join(DATEN, rel.replace(/^data\//, '').replace(/\?.*$/, '')), 'utf8');
    const [alt, neu] = meta.split('-');
    const ctx = {
        console: { log() {}, warn() {}, info() {}, error: console.error },
        setTimeout, Promise, Map, Set, Math, JSON, Date, Array, Object, String, Number, RegExp, Error, parseInt, parseFloat, isNaN, isFinite,
        Papa: {
            parse(url, opts) {
                const rel = url.replace(/\?.*$/, '');
                let rows;
                if (/tournament_decklists_per_player_/.test(rel)) rows = zeilen;   // nur Majors dieses Metas
                else { try { rows = csvLesen(lies(rel)); } catch (e) { rows = []; } }
                setTimeout(() => opts.complete({ data: rows }), 0);
            }
        },
        fetch: async (url) => {
            const rel = String(url).replace(/\?.*$/, '');
            if (/tournament_decklists_per_player_verzeichnis\.json$/.test(rel)) {
                return { ok: true, json: async () => ({ auszuege: [{ schluessel: meta, meta, datei: 'tournament_decklists_per_player_' + meta + '.csv' }] }) };
            }
            try { const t = lies(rel); return { ok: true, json: async () => JSON.parse(t), text: async () => t }; }
            catch (e) { return { ok: false, json: async () => ({}) }; }
        },
        allCardsDatabase: kartenDb
    };
    ctx.window = ctx;
    ctx.window._formatWindow = { oldest_legal_set: alt, current_set: neu };
    vm.createContext(ctx);
    vm.runInContext(src, ctx);
    const motor = ctx.MostConsistencyBuilder;
    // Der Motor rechnet je Kartenname. Fuer Bild und Text braucht die Zeile
    // einen Druck: der in den Listen dieses Archetyps meistgespielte.
    const druckJe = new Map();
    for (const r of zeilen) {
        const k = (r.deck_archetype || '').trim() + '|' + (r.card_name || '');
        if (!druckJe.has(k)) druckJe.set(k, new Map());
        const d = (r.set_code || '') + '|' + (r.set_number || '') + '|' + (r.type || '');
        druckJe.get(k).set(d, (druckJe.get(k).get(d) || 0) + (parseInt(r.count, 10) || 0));
    }
    const haeufigsterDruck = (arch, name) => {
        const m = druckJe.get(arch + '|' + name);
        if (!m) return ['', '', ''];
        const best = Array.from(m.entries()).sort((x, y) => y[1] - x[1])[0][0];
        return best.split('|');
    };
    const aus = {};
    for (const a of archetypen) {
        try {
            const r = await motor.build(a);
            if (r && Array.isArray(r.deck) && r.deck.length) {
                aus[a] = {
                    listen: (r.dataQuality && r.dataQuality.n_lists) || null,
                    karten: r.deck.map((e) => {
                        const [set, nr, typ] = haeufigsterDruck(a, e.card.name || '');
                        return [e.card.type || typ || '', e.card.name || '', e.card.set_code || set, e.card.set_number || nr, e.count];
                    })
                };
            }
        } catch (e) {
            console.error('Konsens ' + meta + ' / ' + a + ': ' + e.message);
        }
    }
    return aus;
}

async function main() {
    const verz = JSON.parse(fs.readFileSync(path.join(DATEN, 'tournament_decklists_per_player_verzeichnis.json'), 'utf8'));
    const jeMeta = new Map();
    for (const a of verz.auszuege || []) {
        if (!a || !a.datei || !a.meta) continue;
        const datei = path.join(DATEN, a.datei);
        if (!fs.existsSync(datei)) continue;
        const major = csvLesen(fs.readFileSync(datei, 'utf8')).filter((r) => (r.quelle || '').trim() === 'papier');
        if (!major.length) continue;
        if (!jeMeta.has(a.meta)) jeMeta.set(a.meta, []);
        jeMeta.get(a.meta).push(...major);
    }
    const feldgroessen = new Map();
    try {
        for (const r of csvLesen(fs.readFileSync(path.join(DATEN, 'labs_tournament_decks.csv'), 'utf8'))) {
            const n = parseInt(r.total_players, 10);
            if (r.tournament_id && n > 0) feldgroessen.set(String(r.tournament_id).trim(), n);
        }
    } catch (e) { /* ohne Feldgroesse bleibt das Feld leer */ }
    let kartenDb = [];
    try {
        kartenDb = (JSON.parse(fs.readFileSync(path.join(DATEN, 'all_cards_database.json'), 'utf8')).cards || [])
            .map((c) => ({ set_code: c.set, set_number: c.number, type: c.type }));
    } catch (e) { /* Motor faellt auf die Typspalte der Listen zurueck */ }

    fs.mkdirSync(ZIEL, { recursive: true });
    const index = { erzeugt_am: new Date().toISOString(), quelle: 'tournament_decklists_per_player_* (quelle=papier)', metas: [] };
    for (const [meta, zeilen] of jeMeta) {
        const turniere = turniereBauen(zeilen, feldgroessen);
        const archetypen = Array.from(new Set(turniere.flatMap((t) => t.archetypen.map((a) => a.name)))).sort();
        const konsens = await konsensRechnen(meta, zeilen, archetypen, kartenDb);
        const datei = meta + '.json';
        fs.writeFileSync(path.join(ZIEL, datei), JSON.stringify({ meta, turniere, konsens }));
        index.metas.push({
            meta, datei, turniere: turniere.length,
            von: turniere.length ? turniere[turniere.length - 1].datum : '', bis: turniere.length ? turniere[0].datum : '',
            listen: turniere.reduce((s, t) => s + t.listen, 0)
        });
        console.log(meta + ': ' + turniere.length + ' Majors, ' + archetypen.length + ' Archetypen, Konsens ' + Object.keys(konsens).length);
    }
    index.metas.sort((a, b) => String(b.bis).localeCompare(String(a.bis)));
    fs.writeFileSync(path.join(ZIEL, 'index.json'), JSON.stringify(index, null, 1));
}

if (require.main === module) {
    main().catch((e) => { console.error(e); process.exit(1); });
}
module.exports = { csvLesen, turniereBauen, platzZahl };
