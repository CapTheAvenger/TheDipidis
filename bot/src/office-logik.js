/**
 * Reine Logik des Office-Bots (ohne Abhaengigkeiten, damit die Kern-Suite sie
 * ohne bot/node_modules pruefen kann): tests/unit/test-office-bot.js.
 */

/**
 * "teil|ok" / "teil|fix" → { teil, wahl }; mit Bildern davor "teil|ok|<von>" → { teil, wahl, von }
 * (von = erste Nachrichten-ID der Bilder, damit der Bot sie mit loeschen kann, Hausi 22.12.).
 * Alles andere → null. Teil darf "|" enthalten.
 */
export function zerlege(data) {
    let s = String(data || '');
    let von = null;
    const m = s.match(/\|(ok|fix)\|(\d{1,12})$/);
    if (m) { von = Number(m[2]); s = s.slice(0, s.length - m[2].length - 1); }
    const i = s.lastIndexOf('|');
    if (i <= 0) return null;
    const teil = s.slice(0, i);
    const wahl = s.slice(i + 1);
    if (wahl !== 'ok' && wahl !== 'fix') return null;
    return von ? { teil, wahl, von } : { teil, wahl };
}

/**
 * Welche Nachrichten verschwinden, wenn ein Teil erledigt ist (Hausi 22.12.: „von unten nach oben
 * abarbeiten“): die Bilder von `von` bis zur Knopf-Nachricht `bis` und einzelne weitere IDs
 * (Frage, Hausis Antwort). Hoechstens 60 Nachrichten zurueck, nie eine ID nach `bis` aus dem Bereich.
 * Ergebnis: sortierte, eindeutige IDs in Bloecken zu hoechstens 100 (deleteMessages).
 */
export function loeschIds(von, bis, extra = []) {
    const ids = new Set();
    const b = Number(bis);
    if (Number.isInteger(b) && b > 0) {
        let a = Number.isInteger(Number(von)) && Number(von) > 0 && Number(von) <= b ? Number(von) : b;
        if (b - a > 60) a = b;
        for (let i = a; i <= b; i += 1) ids.add(i);
    }
    for (const x of extra) if (Number.isInteger(Number(x)) && Number(x) > 0) ids.add(Number(x));
    const alle = [...ids].sort((x, y) => x - y);
    const bloecke = [];
    for (let i = 0; i < alle.length; i += 100) bloecke.push(alle.slice(i, i + 100));
    return bloecke;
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
    if (m.message_id) e.message_id = m.message_id;  // fuers sofortige Loeschen (Hausi 22.12.)
    if (m.voice || m.audio) e.voice_file_id = (m.voice || m.audio).file_id;
    else if (m.photo && m.photo.length) { e.photo_file_id = m.photo[m.photo.length - 1].file_id; e.text = m.caption || ''; }
    else e.text = m.text || '';
    if (!e.text && !e.voice_file_id && !e.photo_file_id) return null;
    return e;
}

/**
 * Teamleiter sofort anstossen (OF-17, Hausi 22.12. 07:36 „ja umbau“). Nachrichten, die kurz
 * nacheinander kommen (Text + Foto + Sprache), loesen EINEN Lauf aus: gestartet wird erst
 * `ruheMs` nach der letzten. `sende(text)` macht den eigentlichen Aufruf; seine Fehler werden
 * gemeldet, nie geworfen — der stuendliche Takt holt die Rueckmeldung ohnehin ab.
 */
export function anstosser(sende, { ruheMs = 45000, timer = setTimeout, stopp = clearTimeout, melde = () => {} } = {}) {
    let lauf = null;
    let teile = new Set();
    return function anstoss(teil) {
        teile.add(teil || 'allgemein');
        if (lauf) stopp(lauf);
        lauf = timer(async () => {
            const liste = [...teile];
            teile = new Set();
            lauf = null;
            try { await sende(`Neue Rueckmeldung von Hausi in Telegram zu: ${liste.join(', ')}. Zuerst telegram.py abholen.`); } catch (err) { melde(err); }
        }, ruheMs);
    };
}
