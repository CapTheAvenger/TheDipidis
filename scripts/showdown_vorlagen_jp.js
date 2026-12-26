#!/usr/bin/env node
/**
 * Japan-Vorlagen fuer TCG Showdown — data/showdown_vorlagen_jp.json
 *
 * Bestellung Hausi, 05.11.2026: „Das Japan-Meta ist uns ja immer ein Set
 * voraus … darunter Vorlagen Japan, aus dem aktuellen Japan-Meta von Tier 1
 * bis Tier 3 von jedem Deck eine Vorlage.“ Laeuft im Wochenlauf nach
 * scripts/showdown_vorlagen.js.
 *
 * WOHER JEDE ZAHL KOMMT
 *   Tier 1–3   genau die Einteilung der Seite „City League“ (js/app-tier-meta.js,
 *              renderCityLeagueTierList): Archetypen aus
 *              city_league_archetypes_comparison.csv, Schreibwege zusammengelegt
 *              mit legeSchreibwegeZusammen (js/app-utils.js, ausgefuehrt, nicht
 *              abgeschrieben), absteigend nach new_count; Rang 1–3 Tier 1,
 *              4–10 Tier 2, 11–20 Tier 3.
 *   Liste      eine vollstaendige Einzelliste: city_league_analysis.csv, Zeilen
 *              eines Turniers und Archetyps mit total_decks_in_archetype = 1
 *              (genau ein Deck dieses Archetyps im Turnier) und 60 Karten.
 *              Platz und Datum aus city_league_archetypes.csv. Gewaehlt wird der
 *              beste Platz, bei Gleichstand das juengste Turnier.
 *   Karten     (Set, Nummer) wie in der Quelle. Drucke ohne internationalen
 *              Druck holt scripts/showdown_jp_karten.py (inoffizielle
 *              Uebersetzung) — nie ueber den Namen.
 *   Name       Limitless benennt die Japan-Decks nicht, die Namen dort sind zwei
 *              Pokemon aus der Liste („Mega Kangaskhan Ogerpon“). Gezeigt wird das
 *              aehnlichste Deck unseres Metas (Feld name, siehe benenne).
 *   Fehlt eine Liste, steht der Archetyp in _meta.ohne_liste — mit Grund.
 *
 * Aufruf: node scripts/showdown_vorlagen_jp.js [--pruefen]
 */
'use strict';
const fs = require('node:fs');
const path = require('node:path');
const V = require('./showdown_vorlagen.js');

const ROOT = path.join(__dirname, '..');
const DATA = path.join(ROOT, 'data');
const ZIEL = path.join(DATA, 'showdown_vorlagen_jp.json');
const lies = (d) => fs.readFileSync(path.join(DATA, d), 'utf8').replace(/^﻿/, '');
const zahl = (v) => { const n = parseFloat(String(v ?? '').replace(',', '.')); return Number.isFinite(n) ? n : 0; };

function schneideFunktion(quelle, name) {
    const start = quelle.indexOf('function ' + name + '(');
    if (start === -1) throw new Error(`${name} ist in der Quelle nicht mehr auffindbar`);
    let tiefe = 0;
    for (let j = quelle.indexOf('{', start); j < quelle.length; j++) {
        if (quelle[j] === '{') tiefe++;
        else if (quelle[j] === '}') { tiefe--; if (tiefe === 0) return quelle.slice(start, j + 1); }
    }
    throw new Error(`${name} hat keine schliessende Klammer`);
}

/** Die beiden Helfer der Seite, ausgefuehrt aus js/app-utils.js. */
function schreibwegHelfer() {
    const UT = fs.readFileSync(path.join(ROOT, 'js', 'app-utils.js'), 'utf8');
    const liste = /const LEGENDARY_STADIEN_NUMMERN = [^;]+;/.exec(UT);
    if (!liste) throw new Error('LEGENDARY_STADIEN_NUMMERN ist in js/app-utils.js nicht mehr auffindbar');
    return new Function([
        liste[0],
        schneideFunktion(UT, 'istLegendaryStadion'),
        schneideFunktion(UT, 'legendaryPartnerNummer'),
        schneideFunktion(UT, 'archetypSchreibwegSchluessel'),
        schneideFunktion(UT, 'legeSchreibwegeZusammen'),
        'return { archetypSchreibwegSchluessel, legeSchreibwegeZusammen, istLegendaryStadion, legendaryPartnerNummer };',
    ].join('\n'))();
}

/**
 * Legendary-Stadien (UI-161, Hausi 06.11.2026): Die Japan-Daten buchen die ganze Menge (bis 4) auf EINE
 * Nummer, die Partnerhälfte fehlt. Gespielt wird nur das Paar (je Nummer höchstens 2), also wird wie auf der
 * Seite geteilt: die Hälfte auf die eigene Nummer, die andere auf die Partnernummer (gleicher Name).
 * Bei ungerader Menge wird auf ein volles Paar aufgerundet; die zusätzliche Karte geht von der größten
 * Basis-Energie-Zeile ab, damit es bei 60 Karten bleibt. Steht die Partnerhälfte schon in der Liste, bleibt alles.
 */
function legendaryTeilen(karten, helfer) {
    const hat = new Set(karten.map((k) => `${k.set} ${k.nummer}`));
    const aus = [];
    let mehr = 0;
    for (const k of karten) {
        if (!helfer.istLegendaryStadion(k.set, k.nummer)) { aus.push(k); continue; }
        const partner = helfer.legendaryPartnerNummer(k.nummer, k.set);
        if (!partner || hat.has(`${k.set} ${partner}`)) { aus.push(k); continue; }
        const je = Math.min(2, Math.ceil(k.anzahl / 2));
        mehr += 2 * je - k.anzahl;
        aus.push({ ...k, anzahl: je }, { ...k, nummer: partner, anzahl: je });
    }
    while (mehr > 0) {
        const e = aus.filter((k) => /^(Basic )?\w+ Energy$/.test(k.name) && k.anzahl > 1).sort((a, b) => b.anzahl - a.anzahl)[0];
        if (!e) break;
        e.anzahl--; mehr--;
    }
    return aus;
}

const MONAT = { Jan: '01', Feb: '02', Mar: '03', Apr: '04', May: '05', Jun: '06', Jul: '07', Aug: '08', Sep: '09', Oct: '10', Nov: '11', Dec: '12' };
/** „02 Nov 26“ → „2026-11-02“ */
function isoDatum(t) {
    const m = /^(\d{1,2}) (\w{3}) (\d{2})$/.exec(String(t || '').trim());
    return m && MONAT[m[2]] ? `20${m[3]}-${MONAT[m[2]]}-${m[1].padStart(2, '0')}` : '';
}

/** Tier 1–3 wie auf der Seite „City League“: Rangliste nach Listenzahl. */
function tierEinteilung(comparison, helfer) {
    const zahlVon = (r) => parseInt(String(r.new_count || r.count || r.old_count || 0).replace(',', '.'), 10) || 0;
    const kopie = comparison.map((r) => ({ ...r }));
    const { zeilen } = helfer.legeSchreibwegeZusammen(kopie, zahlVon, (ziel, quelle) => {
        ziel.new_count = String(zahlVon(ziel) + zahlVon(quelle));
    });
    return zeilen
        .sort((a, b) => zahlVon(b) - zahlVon(a))
        .slice(0, 20)
        .map((r, i) => ({ archetyp: String(r.archetype).trim(), tier: i <= 2 ? 1 : i <= 9 ? 2 : 3, listen: zahlVon(r), rang: i + 1 }));
}

/**
 * Zweiter Schluessel ohne das Wort „Mega“: die Platzierungsdatei schreibt
 * „Lucario Hariyama“, die Kartendatei „Mega Lucario Hariyama“ (gemessen
 * 05.11.2026). Er gilt nur als Rueckfall und nur, wenn er im selben Turnier
 * genau EINEN Treffer hat — sonst bleibt die Liste ohne Platz (und faellt weg).
 */
const ohneMega = (k) => k.split(' ').filter((w) => w !== 'mega').join(' ');

/** Beste Einzelliste je Schreibweg-Schluessel. */
function besteListen(analyse, archetypen, helfer) {
    const platz = new Map();
    const lose = new Map(); // tid|ohneMega → Eintraege
    for (const a of archetypen) {
        const schl = helfer.archetypSchreibwegSchluessel(a.archetype);
        const k = `${a.tournament_id}|${schl}`;
        const p = parseInt(a.placement, 10) || 999;
        const eintrag = { platz: p, datum: isoDatum(a.date), spieler: a.player || null, name: a.archetype };
        const alt = platz.get(k);
        if (!alt || p < alt.platz) platz.set(k, eintrag);
        const kl = `${a.tournament_id}|${ohneMega(schl)}`;
        if (!lose.has(kl)) lose.set(kl, new Map());
        lose.get(kl).set(schl, eintrag);
    }
    const platzFuer = (tid, schl) => {
        const genau = platz.get(`${tid}|${schl}`);
        if (genau) return genau;
        const kand = lose.get(`${tid}|${ohneMega(schl)}`);
        return kand && kand.size === 1 ? [...kand.values()][0] : null;
    };
    const gruppen = new Map();
    for (const z of analyse) {
        if (String(z.total_decks_in_archetype).trim() !== '1') continue;
        const k = `${z.tournament_id}|${helfer.archetypSchreibwegSchluessel(z.archetype)}`;
        if (!gruppen.has(k)) gruppen.set(k, { turnier: z.tournament_id, archetypRoh: z.archetype, karten: [] });
        gruppen.get(k).karten.push({ anzahl: parseInt(z.total_count, 10) || 0, name: z.card_name, set: z.set_code, nummer: String(z.set_number), typ: z.type || '' });
    }
    const beste = new Map();
    for (const [k, g] of gruppen) {
        if (g.karten.reduce((s, c) => s + c.anzahl, 0) !== 60) continue;
        const schl = k.slice(k.indexOf('|') + 1);
        const p = platzFuer(g.turnier, schl);
        if (!p) continue;
        const alt = beste.get(schl);
        const besser = !alt || p.platz < alt.platz || (p.platz === alt.platz && p.datum > alt.datum);
        if (besser) beste.set(schl, { ...p, turnier: g.turnier, archetypRoh: g.archetypRoh, karten: g.karten });
    }
    // Rueckfall-Index ohne „Mega“, nur eindeutige
    const ohne = new Map();
    for (const [schl, m] of beste) { const k = ohneMega(schl); ohne.set(k, ohne.has(k) ? null : m); }
    beste.ohneMega = ohne;
    return beste;
}

/** Karten je internationalem Deck: { Deck: [ {Karte: Ø Anzahl} je Quelle ] }, nur die Decks aus `erlaubt`. */
function profile(zeilen, erlaubt) {
    const raus = new Map(), pokemon = new Set();
    for (const r of zeilen) {
        if (/^(basic|stage|mega|vstar|vmax)/i.test(r.type || '') && !/energy/i.test(r.card_name + r.type)) pokemon.add(r.card_name);
        if (!erlaubt.has(r.archetype)) continue;
        if (!raus.has(r.archetype)) raus.set(r.archetype, new Map());
        const q = raus.get(r.archetype);
        if (!q.has(r.meta)) q.set(r.meta, {});
        const p = q.get(r.meta);
        p[r.card_name] = (p[r.card_name] || 0) + zahl(r.average_count_overall);
    }
    return { decks: raus, pokemon };
}

/** Uebereinstimmung 0–1: gemeinsame Karten durch alle Karten, Pokemon zaehlen vierfach. */
function aehnlich(karten, profil, pokemon) {
    const l = {};
    for (const k of karten) l[k.name] = (l[k.name] || 0) + k.anzahl;
    let gemeinsam = 0, alle = 0;
    for (const n of new Set([...Object.keys(l), ...Object.keys(profil)])) {
        const g = pokemon.has(n) || / ex$/.test(n) ? 1 : 0.25;
        gemeinsam += g * Math.min(l[n] || 0, profil[n] || 0);
        alle += g * Math.max(l[n] || 0, profil[n] || 0);
    }
    return alle ? gemeinsam / alle : 0;
}

const MIN_AEHNLICH = 0.6;
const wortliste = (s) => String(s).toLowerCase().replace(/['’]s\b/g, '').split(/[\s-]+/).filter((w) => w && w !== 'mega');

/**
 * Hausi 26.12.2026: „Kangama Slowking ist zum Beispiel Slowking und Kangama Ogerpon ist Basic Box“.
 * Je Vorlage das aehnlichste internationale Deck ab MIN_AEHNLICH. Nennt dessen Name ein Pokemon, das im
 * Japan-Deck gar nicht steckt (Hariyama), kommt das naechste an die Reihe. Ist der Name schon vergeben,
 * bleibt das Deck unterscheidbar: der eigene Name, bei „Mega Kangaskhan X“ der neue Name plus X.
 */
function benenne(vorlagen, prof) {
    const alleNamen = new Set([...prof.pokemon].flatMap(wortliste));
    const vergeben = new Set(vorlagen.filter((v) => prof.decks.has(v.archetyp)).map((v) => v.archetyp));
    const wahl = vorlagen.filter((v) => !prof.decks.has(v.archetyp)).map((v) => {
        const drin = new Set(v.karten.flatMap((k) => wortliste(k.name)));
        const beste = [...prof.decks].map(([name, quellen]) => ({ name, wert: Math.max(...[...quellen.values()].map((p) => aehnlich(v.karten, p, prof.pokemon))) }))
            .filter((x) => x.wert >= MIN_AEHNLICH && wortliste(x.name).every((w) => !alleNamen.has(w) || drin.has(w)))
            .sort((a, b) => b.wert - a.wert)[0];
        return { v, beste };
    }).filter((x) => x.beste).sort((a, b) => (a.v.tier - b.v.tier) || (b.beste.wert - a.beste.wert));
    for (const { v, beste } of wahl) {
        if (!vergeben.has(beste.name)) { vergeben.add(beste.name); v.name = beste.name; }
        else if (/^mega kangaskhan /i.test(v.archetyp)) v.name = `${beste.name} ${v.archetyp.replace(/^mega kangaskhan /i, '')}`;
        else continue;
        v.name_aehnlich = Math.round(beste.wert * 100) / 100;
    }
}

function erzeuge() {
    const helfer = schreibwegHelfer();
    const fw = JSON.parse(lies('format_window.json'));
    const tiers = tierEinteilung(V.csv(lies('city_league_archetypes_comparison.csv'), ';'), helfer);
    const beste = besteListen(V.csv(lies('city_league_analysis.csv'), ';'), V.csv(lies('city_league_archetypes.csv'), ';'), helfer);
    const vorlagen = [], ohneListe = [], mitTyp = new Map();
    for (const t of tiers) {
        const schl = helfer.archetypSchreibwegSchluessel(t.archetyp);
        const m = beste.get(schl) || beste.ohneMega.get(ohneMega(schl)) || null;
        if (!m) { ohneListe.push({ archetyp: t.archetyp, tier: t.tier, grund: 'keine vollstaendige Einzelliste (60 Karten, ein Deck im Turnier) mit Platzierung' }); continue; }
        vorlagen.push({
            archetyp: t.archetyp, tier: t.tier, quelle: 'city-league', turnier: 'City League (JP)', turnier_id: m.turnier,
            datum: m.datum, platz: m.platz, spieler: m.spieler, archetyp_liste: m.archetypRoh,
            karten: legendaryTeilen(m.karten.map(({ anzahl, name, set, nummer }) => ({ anzahl, name, set, nummer })), helfer),
        });
        mitTyp.set(vorlagen[vorlagen.length - 1], m.karten);
    }
    const unsere = new Set(JSON.parse(lies('showdown_vorlagen.json')).vorlagen.map((v) => v.archetyp));
    benenne(vorlagen, profile(V.csv(lies('current_meta_card_data.csv'), ';'), unsere));
    for (const v of vorlagen) v.titel = V.titelkarte(v.name || v.archetyp, mitTyp.get(v));
    return {
        _meta: {
            beschreibung: 'Deckvorlagen fuer TCG Showdown aus dem Japan-Meta: Tier 1–3 wie die Seite „City League“, je Archetyp die bestplatzierte (bei Gleichstand juengste) vollstaendige Einzelliste. Erzeugt von scripts/showdown_vorlagen_jp.js.',
            format_jp: fw.current_set_jp || null,
            tier_quelle: 'js/app-tier-meta.js renderCityLeagueTierList (Rang 1–3 / 4–10 / 11–20 nach Listenzahl, Schreibwege zusammengelegt)',
            ohne_liste: ohneListe,
            anzahl: vorlagen.length,
        },
        vorlagen,
    };
}

if (require.main === module) {
    const neu = erzeuge();
    const text = JSON.stringify(neu, null, 1) + '\n';
    if (process.argv.includes('--pruefen')) {
        const alt = fs.existsSync(ZIEL) ? fs.readFileSync(ZIEL, 'utf8') : '';
        if (alt !== text) { console.error('data/showdown_vorlagen_jp.json ist nicht aktuell — node scripts/showdown_vorlagen_jp.js'); process.exit(1); }
        console.log('data/showdown_vorlagen_jp.json ist aktuell');
    } else {
        fs.writeFileSync(ZIEL, text);
        console.log(`Japan-Vorlagen: ${neu._meta.anzahl} (JP-Format ${neu._meta.format_jp})`);
        for (const o of neu._meta.ohne_liste) console.log(`::warning::keine Japan-Vorlage fuer ${o.archetyp} (Tier ${o.tier}): ${o.grund}`);
    }
}

module.exports = { erzeuge, tierEinteilung, besteListen, isoDatum, schreibwegHelfer, ohneMega, legendaryTeilen, benenne, profile, aehnlich };
