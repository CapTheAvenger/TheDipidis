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
 * Aktiv nur, wenn OFFICE_BOT_TOKEN, OFFICE_CHAT_ID und OFFICE_API_KEY gesetzt sind.
 */
import { Telegraf } from 'telegraf';
import { firestore } from './store.js';
import { nachrichtEreignis, statusKnopf, uhrzeit, zerlege } from './office-logik.js';

const TOKEN = process.env.OFFICE_BOT_TOKEN || '';
const CHAT = String(process.env.OFFICE_CHAT_ID || '');
const KEY = process.env.OFFICE_API_KEY || '';

const speicher = [];          // Rückfall ohne Firestore
let korrekturFuer = null;     // Teil, zu dem die nächste Nachricht gehört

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
        const snap = await db.collection('office_events').where('abgeholt', '==', false).get();
        const batch = db.batch();
        snap.forEach((d) => { aus.push(d.data()); batch.update(d.ref, { abgeholt: true }); });
        if (!snap.empty) await batch.commit();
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
        await merke({ art: 'entscheidung', teil: z.teil, status: z.wahl === 'ok' ? 'ok' : 'korrektur', message_id: ctx.callbackQuery.message?.message_id || null });
        await ctx.answerCbQuery(z.wahl === 'ok' ? 'Freigabe angekommen ✅' : 'Korrektur notiert ✏️').catch(() => {});
        await ctx.editMessageReplyMarkup(statusKnopf(z.wahl, zeit)).catch(() => {});
        if (z.wahl === 'fix') {
            await ctx.reply(`✏️ Was soll an „${z.teil}“ anders sein? Schreib oder sprich es einfach hier – es geht direkt ans Team.`, {
                reply_markup: { force_reply: true, input_field_placeholder: 'Deine Korrektur …' },
            }).catch(() => {});
        }
    });

    bot.on('message', async (ctx) => {
        const e = nachrichtEreignis(ctx.message || {}, korrekturFuer);
        if (!e) return;
        korrekturFuer = null;
        await merke(e);
        await ctx.reply(e.fuer ? `📥 Angekommen – Korrektur zu „${e.fuer}“ ist beim Team.` : '📥 Angekommen – ist beim Team.').catch(() => {});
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
