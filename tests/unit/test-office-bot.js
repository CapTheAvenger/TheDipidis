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

describe('Office-Bot: Erledigtes verschwindet sofort (Hausi 22.12.)', () => {
    it('Knopfdaten tragen die erste Bild-ID mit, ohne den Teil zu verfaelschen', () => {
        assert.deepEqual(L.zerlege('skizze-2026-12-22-megarayquaza|ok|371'), { teil: 'skizze-2026-12-22-megarayquaza', wahl: 'ok', von: 371 });
        assert.deepEqual(L.zerlege('a|b|fix|9'), { teil: 'a|b', wahl: 'fix', von: 9 });
        assert.deepEqual(L.zerlege('teil|ok'), { teil: 'teil', wahl: 'ok' });
        assert.equal(L.zerlege('teil|ja|5'), null);
    });
    it('geloescht wird von den Bildern bis zur Knopf-Nachricht, dazu Frage und Antwort', () => {
        assert.deepEqual(L.loeschIds(371, 375), [[371, 372, 373, 374, 375]]);
        assert.deepEqual(L.loeschIds(371, 373, [380, 381, 372]), [[371, 372, 373, 380, 381]]);
    });
    it('ohne Bild-ID nur die Knopf-Nachricht; nie mehr als 60 zurueck, nie nach vorne', () => {
        assert.deepEqual(L.loeschIds(null, 50), [[50]]);
        assert.deepEqual(L.loeschIds(1, 500), [[500]]);
        assert.deepEqual(L.loeschIds(600, 500), [[500]]);
        assert.deepEqual(L.loeschIds(null, null, [7]), [[7]]);
    });
    it('mehr als 100 IDs gehen in Bloecken zu 100', () => {
        const x = Array.from({ length: 150 }, (_, i) => i + 1);
        const b = L.loeschIds(null, null, x);
        assert.equal(b.length, 2);
        assert.equal(b[0].length, 100);
    });
    it('Antworten tragen ihre Nachrichten-ID fuer das Loeschen mit', () => {
        assert.equal(L.nachrichtEreignis({ message_id: 42, text: 'so' }, 't').message_id, 42);
    });
});

describe('Bot-Speicher: Firestore startet unter der festgeschriebenen firebase-admin-Fassung (OF-12)', () => {
    const fs = require('fs');
    const BOT = path.join(__dirname, '..', '..', 'bot');
    it('store.js nimmt die Einzelpakete, nicht den Sammelnamen', () => {
        const code = fs.readFileSync(path.join(BOT, 'src', 'store.js'), 'utf8')
            .replace(/\/\*[\s\S]*?\*\//g, '').replace(/(^|[^:])\/\/[^\n]*/g, '$1');
        assert.match(code, /from 'firebase-admin\/app'/);
        assert.match(code, /from 'firebase-admin\/firestore'/);
        assert.doesNotMatch(code, /from 'firebase-admin'|\badmin\./);
    });
    it('ausgefuehrt: mit einem Wegwerf-Schluessel ist die Persistenz an', (t) => {
        if (!fs.existsSync(path.join(BOT, 'node_modules', 'firebase-admin'))) return t.skip('bot/node_modules fehlt (npm ci in bot/)');
        const { generateKeyPairSync } = require('crypto');
        const { execFileSync } = require('child_process');
        const { privateKey } = generateKeyPairSync('rsa', {
            modulusLength: 2048,
            privateKeyEncoding: { type: 'pkcs8', format: 'pem' },
            publicKeyEncoding: { type: 'spki', format: 'pem' },
        });
        const aus = execFileSync(process.execPath, ['--input-type=module', '-e',
            "const s = await import('./src/store.js'); console.log('AN=' + s.persistenceEnabled()); process.exit(0);"], {
            cwd: BOT, encoding: 'utf8',
            env: { ...process.env, FIREBASE_SERVICE_ACCOUNT: JSON.stringify({ type: 'service_account',
                project_id: 'zz-test', client_email: 'zz@zz-test.iam.gserviceaccount.com', private_key: privateKey }) },
        });
        assert.match(aus, /AN=true/);
    });
});

describe('Office-Bot: Rueckmeldung startet den Teamleiter sofort (OF-17)', () => {
    it('mehrere Nachrichten kurz nacheinander ergeben einen Start mit allen Teilen', async () => {
        const gesendet = []; const uhr = []; const gestoppt = [];
        const a = L.anstosser(async (t) => { gesendet.push(t); }, {
            timer: (f, ms) => { uhr.push({ f, ms }); return uhr.length; }, stopp: (id) => gestoppt.push(id),
        });
        a('teil-a'); a('teil-b'); a(null);
        assert.deepEqual(gestoppt, [1, 2]);
        assert.equal(gesendet.length, 0, 'nicht vor Ablauf der Ruhezeit');
        await uhr[2].f();
        assert.equal(gesendet.length, 1);
        assert.match(gesendet[0], /teil-a, teil-b, allgemein/);
        a('teil-c'); await uhr[3].f();
        assert.doesNotMatch(gesendet[1], /teil-a/);
    });
    it('ein fehlgeschlagener Start wird gemeldet und reisst den Bot nicht mit', async () => {
        const fehler = []; let f;
        const a = L.anstosser(async () => { throw new Error('HTTP 429'); }, { timer: (g) => { f = g; return 1; }, stopp: () => {}, melde: (e) => fehler.push(e.message) });
        a('x'); await f();
        assert.deepEqual(fehler, ['HTTP 429']);
    });
});

describe('Office-Bot: Ausloeser nur zu Anthropic, Token nie im Log (Abnahme 22.12.2026)', () => {
    const gut = 'https://api.anthropic.com/v1/claude_code/routines/trig_01Abc/fire';
    it('fremde Adresse, http oder Token mit Umbruch werden abgelehnt', () => {
        assert.equal(L.ausloeser('', ''), null);
        assert.deepEqual(L.ausloeser(gut, ' sk-ant-oat01-x_Y\n'), { url: gut, token: 'sk-ant-oat01-x_Y' });
        for (const [u, t] of [['http://boese.example/x', 'a'], [gut.replace('https', 'http'), 'a'],
            [gut + '?x', 'a'], [gut, 'sk\nzwei'], [gut, '']]) assert.ok(L.ausloeser(u, t).fehler, u);
        assert.doesNotMatch(L.ausloeser(gut, 'GEHEIM\nzwei').fehler, /GEHEIM/);
    });
    it('das Log nennt Status oder Art, nie die Meldung', () => {
        assert.equal(L.fehlerKurz(Object.assign(new Error('Bearer GEHEIM'), { status: 401 })), 'HTTP 401');
        assert.equal(L.fehlerKurz(new TypeError('Bearer GEHEIM')), 'TypeError');
    });
});

describe('Office-Bot: jedes Ereignis genau einmal, keins verloren', () => {
    const datenbank = (docs, kaputt) => ({
        collection: () => ({ where: () => 'offen' }),
        runTransaction: async (f) => {
            if (kaputt) throw new Error('weg');
            const t = { get: async () => ({ forEach: (g) => docs.filter((d) => !d.abgeholt).forEach((d) => g({ data: () => ({ ...d }), ref: d })) }),
                update: (ref, x) => Object.assign(ref, x) };
            return f(t);
        },
    });
    it('Speicher und Firestore zusammen, zeitlich sortiert, beim zweiten Mal leer', async () => {
        const db = datenbank([{ zeit: '2', a: 'db', abgeholt: false }]);
        const speicher = [{ zeit: '3', a: 'sp' }];
        assert.deepEqual((await L.holeEreignisse(speicher, db)).map((e) => e.a), ['db', 'sp']);
        assert.deepEqual(await L.holeEreignisse(speicher, db), []);
    });
    it('faellt Firestore aus, kommt der Speicher trotzdem an', async () => {
        const warn = [];
        assert.equal((await L.holeEreignisse([{ zeit: '1' }], datenbank([], true), (m) => warn.push(m))).length, 1);
        assert.deepEqual(warn, ['weg']);
        await assert.rejects(L.holeEreignisse([], datenbank([], true), () => {}));
    });
});

describe('Office-Bot: Fragen mit einem Knopfdruck beantworten (Hausi 25.12.2026)', () => {
    it('A bis D und „alle Empfehlungen“ sind Antworten, mit Beginn der Fragerunde', () => {
        assert.deepEqual(L.zerlege('f-since-lv|b'), { teil: 'f-since-lv', wahl: 'b' });
        assert.deepEqual(L.zerlege('f-runde-2512|alle|951'), { teil: 'f-runde-2512', wahl: 'alle', von: 951 });
        for (const d of ['f-x|e', 'f-x|A', 'f-x|', 'gelesen']) assert.equal(L.zerlege(d), null, d);
    });
    it('eine Antwort ist nie eine Freigabe und keine Korrektur', () => {
        assert.deepEqual(L.entscheidung({ teil: 'f-x', wahl: 'a' }, 7), { art: 'entscheidung', teil: 'f-x', message_id: 7, von: null, status: 'antwort', wahl: 'a' });
        assert.equal(L.entscheidung({ teil: 't', wahl: 'ok' }, 7).status, 'ok');
        assert.equal(L.entscheidung({ teil: 't', wahl: 'fix' }, 7).status, 'korrektur');
        assert.equal('wahl' in L.entscheidung({ teil: 't', wahl: 'ok' }, 7), false);
    });
    it('Statusknopf nennt die Antwort, ✏️ fragt bei Fragen nach der Antwort statt nach einer Korrektur', () => {
        assert.equal(L.statusKnopf('b', '10:00').inline_keyboard[0][0].text, '✅ Antwort B · 10:00');
        assert.equal(L.statusKnopf('alle', '10:00').inline_keyboard[0][0].text, '✅ Empfehlungen angenommen · 10:00');
        assert.match(L.rueckfrage('f-since-lv'), /deine Antwort/);
        assert.match(L.rueckfrage('skizze-x'), /skizze-x/);
    });
});

describe('Fehlerberichte aus TCG Showdown (TS-42)', () => {
    it('ist fremder Text, nie eine Nachricht von Hausi: eigene Art, keine Felder, die etwas entscheiden', () => {
        const e = L.fehlerMeldung({ text: ' Ablage weg ', bericht: 'TCG Showdown · Fehlerbericht', art: 'nachricht', fuer: 'plan', teil: 'x', status: 'ok', message_id: 7 });
        assert.deepEqual(e, { art: 'showdown_fehler', text: 'Ablage weg', bericht: 'TCG Showdown · Fehlerbericht', version: '' });
    });
    it('begrenzt die Groesse und nimmt Leeres oder Unsinn nicht an', () => {
        const e = L.fehlerMeldung({ text: 'a'.repeat(9999), bericht: 'b'.repeat(999999) });
        assert.equal(e.text.length, L.FEHLER_TEXT_MAX);
        assert.equal(e.bericht.length, L.FEHLER_BERICHT_MAX);
        for (const k of [null, 'x', {}, { text: '  ' }, { text: 5, bericht: 'irgendwas' }]) assert.equal(L.fehlerMeldung(k), null);
    });
    it('Bremse: je Absender und insgesamt, nach dem Fenster wieder frei', () => {
        let t = 0;
        const b = L.bremse({ je: 2, gesamt: 3, fensterMs: 1000, jetzt: () => t });
        assert.deepEqual([b('a'), b('a'), b('a'), b('b'), b('c')], [true, true, false, true, false]);
        t = 1001;
        assert.equal(b('a'), true);
    });
    it('der Weg legt nur ab: er startet weder den Teamleiter noch schreibt er in den Chat', () => {
        const q = require('fs').readFileSync(path.join(__dirname, '..', '..', 'bot', 'src', 'office.js'), 'utf8');
        const i = q.indexOf("app.post('/showdown/fehler'");
        const weg = q.slice(i, q.indexOf('});', q.indexOf('merke(e)', i)));
        assert.ok(i > 0 && weg.includes('merke(e)'));
        assert.doesNotMatch(weg, /anstoss|telegram|sendMessage|ctx\./);
    });
});
