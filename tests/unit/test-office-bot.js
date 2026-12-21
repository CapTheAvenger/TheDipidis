/**
 * Office-Bot (bot/src/office-logik.js): Knopfdaten, Statusknopf, Nachrichten.
 * Haelt fest, dass ein Knopfdruck eindeutig einem Teil zugeordnet wird und die
 * zwei Knoepfe durch genau EINEN Statusknopf ersetzt werden (Hausi 21.12.2026:
 * „direktes Feedback, dass es angekommen ist“).
 */
const { describe, it, before } = require('node:test');
const assert = require('node:assert/strict');
const path = require('path');
const { pathToFileURL } = require('url');

let L;
before(async () => {
    L = await import(pathToFileURL(path.join(__dirname, '..', '..', 'bot', 'src', 'office-logik.js')).href);
});

describe('Office-Bot: Knopfdaten', () => {
    it('ok und fix werden erkannt, der Teil bleibt vollstaendig', () => {
        assert.deepEqual(L.zerlege('2026-12-21-dragapult-reel|ok'), { teil: '2026-12-21-dragapult-reel', wahl: 'ok' });
        assert.deepEqual(L.zerlege('plan-2026-KW52c|fix'), { teil: 'plan-2026-KW52c', wahl: 'fix' });
        assert.deepEqual(L.zerlege('a|b|ok'), { teil: 'a|b', wahl: 'ok' });
    });
    it('fremde oder leere Daten fuehren zu keiner Entscheidung', () => {
        for (const d of ['erledigt', '', null, '|ok', 'teil|ja', 'teil|']) assert.equal(L.zerlege(d), null, String(d));
    });
});

describe('Office-Bot: Statusknopf ersetzt die zwei Knoepfe', () => {
    it('genau ein Knopf mit Ergebnis und Uhrzeit, der nichts mehr entscheidet', () => {
        const ok = L.statusKnopf('ok', '11:42');
        assert.equal(ok.inline_keyboard.length, 1);
        assert.equal(ok.inline_keyboard[0].length, 1);
        assert.equal(ok.inline_keyboard[0][0].text, '✅ Freigegeben · 11:42');
        assert.equal(L.zerlege(ok.inline_keyboard[0][0].callback_data), null);
        assert.equal(L.statusKnopf('fix', '11:43').inline_keyboard[0][0].text, '✏️ Korrektur erbeten · 11:43');
    });
    it('Uhrzeit steht in deutscher Zeit', () => {
        assert.equal(L.uhrzeit(new Date('2026-12-21T10:42:00Z')), '11:42');
    });
});

describe('Office-Bot: Nachrichten an das Team', () => {
    it('Text, Sprache und Foto werden der offenen Korrektur zugeordnet', () => {
        assert.deepEqual(L.nachrichtEreignis({ text: 'heute starten' }, 'plan-x'), { art: 'nachricht', fuer: 'plan-x', text: 'heute starten' });
        assert.equal(L.nachrichtEreignis({ voice: { file_id: 'V1' } }, 'teil').voice_file_id, 'V1');
        const f = L.nachrichtEreignis({ photo: [{ file_id: 'klein' }, { file_id: 'gross' }], caption: 'so' }, null);
        assert.equal(f.photo_file_id, 'gross');
        assert.equal(f.fuer, null);
    });
    it('eine leere Nachricht erzeugt kein Ereignis', () => {
        assert.equal(L.nachrichtEreignis({ sticker: {} }, 'teil'), null);
    });
});
