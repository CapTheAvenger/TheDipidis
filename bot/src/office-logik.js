/**
 * Reine Logik des Office-Bots (ohne Abhaengigkeiten, damit die Kern-Suite sie
 * ohne bot/node_modules pruefen kann): tests/unit/test-office-bot.js.
 */

/**
 * "teil|ok" / "teil|fix" → { teil, wahl }; mit Bildern davor "teil|ok|<von>" → { teil, wahl, von }
 * (von = erste Nachrichten-ID der Bilder, damit der Bot sie mit loeschen kann, Hausi 22.12.).
 * Fragen mit Auswahl (Hausi 25.12.: „alle Fragen direkt mit einem Knopfdruck beantworten“):
 * "<frage>|a" bis "<frage>|d" ist eine Antwort, "<gruppe>|alle|<von>" nimmt alle Empfehlungen an.
 * Alles andere → null. Teil darf "|" enthalten.
 */
const WAHLEN = ['ok', 'fix', 'a', 'b', 'c', 'd', 'alle'];

export function zerlege(data) {
    let s = String(data || '');
    let von = null;
    const m = s.match(/\|(ok|fix|[a-d]|alle)\|(\d{1,12})$/);
    if (m) { von = Number(m[2]); s = s.slice(0, s.length - m[2].length - 1); }
    const i = s.lastIndexOf('|');
    if (i <= 0) return null;
    const teil = s.slice(0, i);
    const wahl = s.slice(i + 1);
    if (!WAHLEN.includes(wahl)) return null;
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

/** Was ein Knopf fuer das Office bedeutet: Freigabe, Korrektur oder Antwort auf eine Frage (mit `wahl`). */
export function entscheidung(z, knopf) {
    const e = { art: 'entscheidung', teil: z.teil, message_id: knopf || null, von: z.von || null };
    if (z.wahl === 'ok') return { ...e, status: 'ok' };
    if (z.wahl === 'fix') return { ...e, status: 'korrektur' };
    return { ...e, status: 'antwort', wahl: z.wahl };
}

/** Rueckfrage nach ✏️: bei einer Frage (ID beginnt mit „f-“) nach der Antwort, sonst nach der Korrektur. */
export function rueckfrage(teil) {
    return String(teil).startsWith('f-')
        ? '✏️ Was ist deine Antwort? Schreib oder sprich sie einfach hier – sie geht direkt ans Team.'
        : `✏️ Was soll an „${teil}“ anders sein? Schreib oder sprich es einfach hier – es geht direkt ans Team.`;
}

/** Ersetzt die zwei Knoepfe durch EINEN Statusknopf mit Uhrzeit. */
export function statusKnopf(wahl, zeit) {
    const text = wahl === 'ok' ? `✅ Freigegeben · ${zeit}` : wahl === 'fix' ? `✏️ Korrektur erbeten · ${zeit}`
        : `✅ ${wahl === 'alle' ? 'Empfehlungen angenommen' : `Antwort ${wahl.toUpperCase()}`} · ${zeit}`;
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
 * Adresse und Token des Ausloesers pruefen, bevor irgendetwas gesendet wird: nur der
 * Routinen-Endpunkt von Anthropic, nur ein Token ohne Leerraum. Ein Umbruch mitten im Token
 * (Einfuegefehler) stuende sonst im Klartext in der Fehlermeldung von fetch.
 * null = nicht gesetzt oder unbrauchbar.
 */
export function ausloeser(url, token) {
    const u = String(url || '').trim(), t = String(token || '').trim();
    if (!u && !t) return null;
    if (!/^https:\/\/api\.anthropic\.com\/v1\/claude_code\/routines\/trig_[A-Za-z0-9]+\/fire$/.test(u)
        || !/^[A-Za-z0-9._-]+$/.test(t)) return { fehler: 'TEAMLEITER_FIRE_URL oder TEAMLEITER_FIRE_TOKEN unbrauchbar' };
    return { url: u, token: t };
}

/** Fuer das Log: nur Art und Status, nie die Meldung (sie kann Kopfzeilen enthalten). */
export function fehlerKurz(err) {
    return err && err.status ? `HTTP ${err.status}` : String((err && err.name) || 'Fehler');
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

/**
 * Offene Ereignisse aus Speicher und Firestore, jedes genau einmal. Das Markieren laeuft in einer
 * Transaktion: holen Teamleiter (Sofort-Start) und Telegram-Takt gleichzeitig ab, bekommt nur einer
 * das Ereignis. Faellt Firestore aus, gehen die Ereignisse aus dem Speicher trotzdem raus — sie sind
 * schon entnommen und waeren sonst verloren.
 */
export async function holeEreignisse(speicher, db, warne = (m) => console.warn('[office] Firestore lesen fehlgeschlagen:', m)) {
    const aus = speicher.splice(0, speicher.length);
    if (db) {
        try {
            const neu = await db.runTransaction(async (t) => {
                const snap = await t.get(db.collection('office_events').where('abgeholt', '==', false));
                const liste = [];
                snap.forEach((d) => { liste.push(d.data()); t.update(d.ref, { abgeholt: true }); });
                return liste;
            });
            aus.push(...neu);
        } catch (err) {
            warne(err?.message || err);
            if (!aus.length) throw err;
        }
    }
    return aus.sort((a, b) => String(a.zeit).localeCompare(String(b.zeit)));
}

/**
 * Fehlerberichte aus TCG Showdown (TS-42, Hausi 29.12.2026: „direkt ans Office“). Jeder im Netz kann sie schicken: der Inhalt
 * ist fremder Text, nie ein Auftrag. Darum eine eigene Art (nie `nachricht`, das waere Hausi), feste Groessen und eine Bremse.
 * null = nichts Brauchbares.
 */
export const FEHLER_TEXT_MAX = 3000, FEHLER_BERICHT_MAX = 60000;
export function fehlerMeldung(koerper) {
    const k = koerper && typeof koerper === 'object' ? koerper : {};
    const sauber = (v, max) => (typeof v === 'string' ? v : '').replace(/[\u0000-\u0008\u000b-\u001f\u007f]/g, '').slice(0, max);
    const text = sauber(k.text, FEHLER_TEXT_MAX).trim(), bericht = sauber(k.bericht, FEHLER_BERICHT_MAX);
    if (!text && !bericht.startsWith('TCG Showdown')) return null;
    return { art: 'showdown_fehler', text, bericht, version: sauber(k.version, 40) };
}

/**
 * Hoechstens `je` Berichte je Absender und `gesamt` insgesamt in `fensterMs`. Liefert true, wenn noch Platz ist.
 * Die Grenze fuer alle ist die eigentliche: den Absender kann man vortaeuschen, und die Berichte liegen in derselben
 * Abfrage wie Hausis Freigaben. 30 am Tag mal 60 KB sind hoechstens 1,8 MB.
 */
export function bremse({ je = 5, gesamt = 30, fensterMs = 86400000, jetzt = Date.now } = {}) {
    let liste = [];
    return (wer) => {
        const t = jetzt();
        liste = liste.filter((e) => t - e.t < fensterMs);
        if (liste.length >= gesamt || liste.filter((e) => e.wer === wer).length >= je) return false;
        liste.push({ wer, t });
        return true;
    };
}
