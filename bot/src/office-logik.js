/**
 * Reine Logik des Office-Bots (ohne Abhaengigkeiten, damit die Kern-Suite sie
 * ohne bot/node_modules pruefen kann): tests/unit/test-office-bot.js.
 */

/** "teil|ok" / "teil|fix" → { teil, wahl }; alles andere → null. Teil darf "|" enthalten. */
export function zerlege(data) {
    const s = String(data || '');
    const i = s.lastIndexOf('|');
    if (i <= 0) return null;
    const teil = s.slice(0, i);
    const wahl = s.slice(i + 1);
    if (wahl !== 'ok' && wahl !== 'fix') return null;
    return { teil, wahl };
}

/** Ersetzt die zwei Knoepfe durch EINEN Statusknopf mit Uhrzeit. */
export function statusKnopf(wahl, zeit) {
    const text = wahl === 'ok' ? `✅ Freigegeben · ${zeit}` : `✏️ Korrektur erbeten · ${zeit}`;
    return { inline_keyboard: [[{ text, callback_data: 'erledigt' }]] };
}

/** Uhrzeit in deutscher Zeit, HH:MM. */
export function uhrzeit(d = new Date()) {
    return d.toLocaleTimeString('de-DE', { hour: '2-digit', minute: '2-digit', timeZone: 'Europe/Berlin' });
}

/** Ereignis aus einer Telegram-Nachricht; null, wenn nichts Verwertbares drin ist. */
export function nachrichtEreignis(m, fuer) {
    const e = { art: 'nachricht', fuer: fuer || null };
    if (m.voice || m.audio) e.voice_file_id = (m.voice || m.audio).file_id;
    else if (m.photo && m.photo.length) { e.photo_file_id = m.photo[m.photo.length - 1].file_id; e.text = m.caption || ''; }
    else e.text = m.text || '';
    if (!e.text && !e.voice_file_id && !e.photo_file_id) return null;
    return e;
}
