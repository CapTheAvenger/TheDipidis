/**
 * Office-Bot (@DipidisRedaktionBot) — Sofort-Quittung für Freigaben.
 *
 * Das Content-Office von @thedipidis schickt Abnahme-Nachrichten mit den
 * Knöpfen ✅ Freigeben / ✏️ Korrigieren (callback_data "<teil>|ok|fix").
 * Ohne ständig laufenden Empfänger kamen die Knopfdrücke erst beim
 * nächsten stündlichen Lauf an. Dieser Teil des Render-Bots beantwortet
 * sie sofort:
 *   • ✅  → Knopf wird zu „✅ Freigegeben · HH:MM“, Toast „Freigabe angekommen“.
 *   • ✏️  → Knopf wird zu „✏️ Korrektur erbeten · HH:MM“, danach fragt der Bot
 *          sofort nach der Korrektur (Antwortfeld); Text, Sprache oder Foto
 *          wird diesem Teil zugeordnet und mit „📥 Angekommen“ quittiert.
 *   • A/B/C → Antwort auf eine Frage, „alle“ nimmt alle Empfehlungen einer Runde an; die Fragen
 *          verschwinden sofort. „👍 Gelesen“ nimmt eine reine Mitteilung weg (Hausi 25.12.:
 *          „der Telegram-Feed muss clean bleiben“).
 * Jedes Ereignis landet in einer Warteschlange (Firestore `office_events`,
 * sonst Speicher), die das Office über GET /office/abholen?key=… abholt.
 *
 * Sofort-Start (OF-17): Sind TEAMLEITER_FIRE_URL und TEAMLEITER_FIRE_TOKEN gesetzt (API-Ausloeser
 * der geplanten Aufgabe „Dipidis Office · Teamleiter“, claude.ai/code/routines), startet jede
 * Text-, Sprach- oder Foto-Rueckmeldung den Teamleiter nach 45 s Ruhe. Ohne die zwei Werte bleibt
 * es beim stuendlichen Abholen.
 *
 * Aktiv nur, wenn OFFICE_BOT_TOKEN, OFFICE_CHAT_ID und OFFICE_API_KEY gesetzt sind.
 */
import express from 'express';
import { Telegraf } from 'telegraf';
import { firestore } from './store.js';
import { anstosser, ausloeser, bremse, entscheidung, fehlerKurz, fehlerMeldung, holeEreignisse, loeschIds, nachrichtEreignis, rueckfrage, statusKnopf, uhrzeit, zerlege } from './office-logik.js';

const TOKEN = process.env.OFFICE_BOT_TOKEN || '';
const CHAT = String(process.env.OFFICE_CHAT_ID || '');
const KEY = process.env.OFFICE_API_KEY || '';

const FIRE = ausloeser(process.env.TEAMLEITER_FIRE_URL, process.env.TEAMLEITER_FIRE_TOKEN);
if (FIRE?.fehler) console.warn('[office]', FIRE.fehler, '— es bleibt beim stuendlichen Abholen.');

const anstoss = anstosser(async (text) => {
    if (!FIRE?.url) return;
    const r = await fetch(FIRE.url, {
        method: 'POST',
        headers: { Authorization: `Bearer ${FIRE.token}`, 'anthropic-version': '2023-06-01', 'Content-Type': 'application/json' },
        body: JSON.stringify({ text }),
        signal: AbortSignal.timeout(20000),
    });
    if (!r.ok) throw Object.assign(new Error('Teamleiter-Start'), { status: r.status });
    console.info('[office] Teamleiter gestartet.');
}, { melde: (err) => console.warn('[office] Teamleiter-Start fehlgeschlagen:', fehlerKurz(err)) });

const speicher = [];          // Rückfall ohne Firestore
let korrekturFuer = null;     // Teil, zu dem die nächste Nachricht gehört
let offen = null;             // { von, bis, frage } der offenen ✏️-Korrektur: verschwindet mit der Antwort

// Erledigtes sofort aus dem Chat nehmen (Hausi 22.12.: „das muss sofort passieren“).
// true, wenn Telegram das Löschen bestätigt hat.
async function loesche(telegram, bloecke) {
    let ok = true;
    for (const ids of bloecke) {
        if (!ids.length) continue;
        try { await telegram.callApi('deleteMessages', { chat_id: CHAT, message_ids: ids }); } catch (err) {
            ok = false;
            console.warn('[office] löschen fehlgeschlagen:', err?.description || err?.message || err);
        }
    }
    return ok;
}

async function merke(ereignis) {
    const e = { ...ereignis, zeit: new Date().toISOString(), abgeholt: false };
    const db = firestore();
    if (db) {
        try { await db.collection('office_events').add(e); return; } catch (err) {
            console.warn('[office] Firestore add fehlgeschlagen, nutze Speicher:', err?.message || err);
        }
    }
    speicher.push(e);
}

export async function abholen() {
    return holeEreignisse(speicher, firestore());
}

export function mountOffice(app, webhookBase) {
    if (!TOKEN || !CHAT || !KEY) {
        console.info('[office] OFFICE_BOT_TOKEN/OFFICE_CHAT_ID/OFFICE_API_KEY fehlen — Office-Bot aus.');
        return null;
    }
    const bot = new Telegraf(TOKEN);

    // Nur Hausis Chat zählt.
    bot.use((ctx, next) => (String(ctx.chat?.id || ctx.from?.id || '') === CHAT ? next() : undefined));

    bot.on('callback_query', async (ctx) => {
        const data = ctx.callbackQuery?.data || '';
        if (data === 'erledigt') return ctx.answerCbQuery('Schon angekommen 👍').catch(() => {});
        if (data === 'gelesen') {
            await ctx.answerCbQuery('Weg damit 👍').catch(() => {});
            await loesche(ctx.telegram, loeschIds(null, ctx.callbackQuery.message?.message_id));
            return;
        }
        const z = zerlege(data);
        if (!z) return ctx.answerCbQuery().catch(() => {});
        const zeit = uhrzeit();
        // Zuordnung VOR dem ersten await: die naechste Nachricht kann eintreffen,
        // waehrend die Telegram-Aufrufe unten noch laufen.
        korrekturFuer = z.wahl === 'fix' ? z.teil : null;
        const knopf = ctx.callbackQuery.message?.message_id || null;
        offen = z.wahl === 'fix' ? { von: z.von || knopf, bis: knopf, frage: null } : null;
        await merke(entscheidung(z, knopf));
        await ctx.answerCbQuery(z.wahl === 'ok' ? 'Freigabe angekommen ✅' : z.wahl === 'fix' ? 'Notiert ✏️' : 'Antwort angekommen ✅').catch(() => {});
        if (z.wahl !== 'fix') {
            // ✅ oder Antwort: Bilder und Knopf-Nachricht verschwinden sofort; klappt das nicht, bleibt der Statusknopf.
            if (!(await loesche(ctx.telegram, loeschIds(z.von, knopf)))) await ctx.editMessageReplyMarkup(statusKnopf(z.wahl, zeit)).catch(() => {});
            return;
        }
        await ctx.editMessageReplyMarkup(statusKnopf(z.wahl, zeit)).catch(() => {});
        const frage = await ctx.reply(rueckfrage(z.teil), {
            reply_markup: { force_reply: true, input_field_placeholder: 'Deine Antwort …' },
        }).catch(() => null);
        if (offen && frage) offen.frage = frage.message_id;
    });

    bot.on('message', async (ctx) => {
        const e = nachrichtEreignis(ctx.message || {}, korrekturFuer);
        if (!e) return;
        const zuLoeschen = e.fuer && offen ? offen : { von: null, bis: null, frage: null };
        korrekturFuer = null;
        offen = null;
        await merke(e);
        anstoss(e.fuer);
        const q = await ctx.reply(e.fuer ? `📥 Angekommen – Korrektur zu „${e.fuer}“ ist beim Team.` : '📥 Angekommen – ist beim Team.').catch(() => null);
        // Erledigt: Bilder, Knopf, Frage und Hausis Nachricht sofort weg, die Quittung nach 4 s —
        // auch bei Nachrichten ohne Zuordnung, sie liegen da schon in der Warteschlange (Hausi 25.12.).
        await loesche(ctx.telegram, loeschIds(zuLoeschen.von, zuLoeschen.bis, [zuLoeschen.frage, e.message_id]));
        if (q) setTimeout(() => { loesche(ctx.telegram, loeschIds(null, null, [q.message_id])); }, 4000);
    });

    const pfad = '/office/hook/' + bot.secretPathComponent();
    app.use(bot.webhookCallback(pfad));

    app.get('/office/abholen', async (req, res) => {
        if (!KEY || req.query.key !== KEY) return res.status(403).json({ ok: false });
        try { res.json({ ok: true, ereignisse: await abholen() }); } catch (err) {
            console.warn('[office] abholen fehlgeschlagen:', err?.message || err);
            res.status(500).json({ ok: false });
        }
    });

    // Fehlerberichte aus TCG Showdown: offen fuer alle, deshalb klein, gebremst und nur in die Warteschlange —
    // sie starten den Teamleiter nicht und stehen nicht in Hausis Chat.
    const platz = bremse();
    const HERKUNFT = 'https://thedipidis.app';
    app.use('/showdown/fehler', (req, res, next) => {
        res.set({ 'Access-Control-Allow-Origin': HERKUNFT, 'Access-Control-Allow-Headers': 'content-type', 'Access-Control-Allow-Methods': 'POST', Vary: 'Origin' });
        if (req.method === 'OPTIONS') return res.sendStatus(204);
        return next();
    });
    app.post('/showdown/fehler', express.json({ limit: '300kb' }), async (req, res) => {
        const e = fehlerMeldung(req.body);
        if (!e) return res.status(400).json({ ok: false, fehler: 'leer' });
        const wer = String(req.headers['cf-connecting-ip'] || req.headers['x-forwarded-for'] || req.ip || '').split(',')[0].trim();
        if (!platz(wer)) return res.status(429).json({ ok: false, fehler: 'zu-viele' });
        await merke(e);
        return res.json({ ok: true });
    });

    return {
        bot,
        async start() {
            if (!webhookBase) { console.warn('[office] keine öffentliche URL — Webhook nicht gesetzt.'); return; }
            const url = webhookBase.replace(/\/+$/, '') + pfad;
            await bot.telegram.setWebhook(url, { allowed_updates: ['message', 'callback_query'] });
            console.info('[office] Webhook gesetzt.');
        },
    };
}
