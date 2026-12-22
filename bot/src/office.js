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
import { Telegraf } from 'telegraf';
import { firestore } from './store.js';
import { anstosser, loeschIds, nachrichtEreignis, statusKnopf, uhrzeit, zerlege } from './office-logik.js';

const TOKEN = process.env.OFFICE_BOT_TOKEN || '';
const CHAT = String(process.env.OFFICE_CHAT_ID || '');
const KEY = process.env.OFFICE_API_KEY || '';

const FIRE_URL = process.env.TEAMLEITER_FIRE_URL || '';
const FIRE_TOKEN = process.env.TEAMLEITER_FIRE_TOKEN || '';

const anstoss = anstosser(async (text) => {
    if (!FIRE_URL || !FIRE_TOKEN) return;
    const r = await fetch(FIRE_URL, {
        method: 'POST',
        headers: { Authorization: `Bearer ${FIRE_TOKEN}`, 'anthropic-version': '2023-06-01', 'Content-Type': 'application/json' },
        body: JSON.stringify({ text }),
        signal: AbortSignal.timeout(20000),
    });
    if (!r.ok) throw new Error(`HTTP ${r.status}`);
    console.info('[office] Teamleiter gestartet.');
}, { melde: (err) => console.warn('[office] Teamleiter-Start fehlgeschlagen:', err?.message || err) });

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
    const aus = speicher.splice(0, speicher.length);
    const db = firestore();
    if (db) {
        // Faellt Firestore aus, gehen die Ereignisse aus dem Speicher trotzdem raus:
        // sie sind oben schon entnommen und waeren sonst verloren.
        try {
            const snap = await db.collection('office_events').where('abgeholt', '==', false).get();
            const batch = db.batch();
            const neu = [];
            snap.forEach((d) => { neu.push(d.data()); batch.update(d.ref, { abgeholt: true }); });
            if (!snap.empty) await batch.commit();
            aus.push(...neu);
        } catch (err) {
            console.warn('[office] Firestore lesen fehlgeschlagen:', err?.message || err);
            if (!aus.length) throw err;
        }
    }
    return aus.sort((a, b) => String(a.zeit).localeCompare(String(b.zeit)));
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
        const z = zerlege(data);
        if (!z) return ctx.answerCbQuery().catch(() => {});
        const zeit = uhrzeit();
        // Zuordnung VOR dem ersten await: die naechste Nachricht kann eintreffen,
        // waehrend die Telegram-Aufrufe unten noch laufen.
        korrekturFuer = z.wahl === 'fix' ? z.teil : null;
        const knopf = ctx.callbackQuery.message?.message_id || null;
        offen = z.wahl === 'fix' ? { von: z.von || knopf, bis: knopf, frage: null } : null;
        await merke({ art: 'entscheidung', teil: z.teil, status: z.wahl === 'ok' ? 'ok' : 'korrektur', message_id: knopf, von: z.von || null });
        await ctx.answerCbQuery(z.wahl === 'ok' ? 'Freigabe angekommen ✅' : 'Korrektur notiert ✏️').catch(() => {});
        if (z.wahl === 'ok') {
            // ✅: Bilder und Knopf-Nachricht verschwinden sofort; klappt das nicht, bleibt der Statusknopf.
            if (!(await loesche(ctx.telegram, loeschIds(z.von, knopf)))) await ctx.editMessageReplyMarkup(statusKnopf('ok', zeit)).catch(() => {});
            return;
        }
        await ctx.editMessageReplyMarkup(statusKnopf(z.wahl, zeit)).catch(() => {});
        const frage = await ctx.reply(`✏️ Was soll an „${z.teil}“ anders sein? Schreib oder sprich es einfach hier – es geht direkt ans Team.`, {
            reply_markup: { force_reply: true, input_field_placeholder: 'Deine Korrektur …' },
        }).catch(() => null);
        if (offen && frage) offen.frage = frage.message_id;
    });

    bot.on('message', async (ctx) => {
        const e = nachrichtEreignis(ctx.message || {}, korrekturFuer);
        if (!e) return;
        const zuLoeschen = e.fuer && offen ? offen : null;
        korrekturFuer = null;
        offen = null;
        await merke(e);
        anstoss(e.fuer);
        const q = await ctx.reply(e.fuer ? `📥 Angekommen – Korrektur zu „${e.fuer}“ ist beim Team.` : '📥 Angekommen – ist beim Team.').catch(() => null);
        if (zuLoeschen) {
            // ✏️ erledigt: Bilder, Knopf, Frage und Hausis Antwort sofort weg; die Quittung nach 4 s.
            await loesche(ctx.telegram, loeschIds(zuLoeschen.von, zuLoeschen.bis, [zuLoeschen.frage, e.message_id]));
            if (q) setTimeout(() => { loesche(ctx.telegram, loeschIds(null, null, [q.message_id])); }, 4000);
        }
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
