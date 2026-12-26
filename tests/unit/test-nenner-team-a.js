/**
 * JEDE QUOTE TRÄGT IHREN NENNER — auch auf den Kacheln der Startseite.
 *
 * BEFUND (Team A, 06.09.2026). Beim Durchgang durch alle fünfzehn Ansichten
 * habe ich die sichtbaren Prozentzahlen maschinell danach abgesucht, ob ihr
 * Umfeld eine Bezugsmenge nennt. Zwei Stellen fielen durch, beide prominent:
 *
 *  1. Die fünf Kacheln unter "Die meistgespielten Decks" zeigten
 *     "WR 52,4 %" — ohne jede Angabe, worauf die Zahl beruht. Der Tooltip
 *     sagte "Gewichtete durchschnittliche Win Rate", also WAS gerechnet
 *     wurde, aber nicht WORÜBER. Das ist das Erste, was ein Besucher der
 *     Seite sieht.
 *
 *  2. Die Majors-Zeile im Meta Call las sich "D2-Conv. 40,0 % · D2-WR
 *     41,7 %". Nachgemessen an labs_tournament_decks.csv war das bei
 *     Crustle die Bilanz EINES Turniers: 8 von 20 Spielern bei Worlds SF,
 *     95-%-Intervall rund 19 bis 64 %. "40,0 %" allein liest sich wie eine
 *     Eigenschaft; "40,0 % aus 1 Major" liest sich als Beobachtung.
 *
 * Die Hausregel steht seit Monaten in der Heatmap, in den Tier-Kacheln und
 * in den Matchup-Zeilen. An diesen beiden Stellen fehlte sie — und keine
 * Zusicherung hat es gemerkt, weil keine die gerenderte Zahl ansieht.
 *
 * Diese Zusicherungen GREIFEN die Rechenstellen aus dem Quelltext und lassen
 * sie laufen, statt nach Stichworten zu suchen.
 */

const fs = require('fs');
const path = require('path');
const assert = require('assert');
const { describe, it } = require('node:test');

const WURZEL = path.join(__dirname, '..', '..');
const lies = (...p) => fs.readFileSync(path.join(WURZEL, ...p), 'utf8');
const TIER = lies('js', 'app-tier-meta.js');
const MC   = lies('js', 'app-meta-call.js');
const I18N = lies('js', 'i18n.js');
const CSS  = lies('css', 'styles.css');

describe('Die Kacheln der Startseite nennen ihren Nenner', () => {

    it('die Antrittszahl wird aus derselben Menge gebildet wie die Win Rate', () => {
        /* Der Nenner muss die Menge sein, über die gewichtet wurde — sonst
           steht neben der Zahl eine andere Zahl, und das ist schlimmer als
           gar keine. Gewichtet wird mit `deckCount`, aufsummiert in
           `totalCount`; also ist `totalCount` der Nenner. */
        assert.match(TIER, /group\.weightedWinrateSum \+= winrate \* Math\.max\(1, deckCount\)/,
            'die Win Rate wird nicht mehr mit der Antrittszahl gewichtet');
        assert.match(TIER, /group\.totalCount \+= deckCount/,
            'totalCount summiert nicht mehr dieselbe Menge');
        /* DA-47 (05.10.2026): liegen fuer alle Varianten Bilanzen vor, ist
           die Familien-Win-Rate S/(S+N+U) ueber die summierten Bilanzen;
           nur ohne Bilanz bleibt der gewichtete Mittelwert — mit totalCount
           als Nenner wie bisher. */
        assert.match(TIER, /item\.siege \/ \(item\.siege \+ item\.niederlagen \+ item\.unentschieden\) \* 100/,
            'die Familien-Win-Rate summiert nicht die Bilanzen');
        assert.match(TIER, /\(item\.totalCount > 0 \? \(item\.weightedWinrateSum \/ item\.totalCount\) : 0\)/,
            'die Win Rate teilt nicht mehr durch totalCount');
        assert.match(TIER, /const antritte = Number\(item\.totalCount\) \|\| 0;/,
            'der angezeigte Nenner kommt nicht aus totalCount');
    });

    it('die Nennerzeile entsteht wirklich — und bleibt bei 0 weg', () => {
        /* Ausgeführt, nicht gegrept: der Ausschnitt aus dem Quelltext wird
           mit echten Werten durchgerechnet. */
        const anfang = TIER.indexOf('const antritte = Number(item.totalCount) || 0;');
        const ende   = TIER.indexOf('heroHtml +=', anfang);
        assert.ok(anfang >= 0 && ende > anfang, 'die Stelle wurde nicht gefunden');
        const stueck = TIER.slice(anfang, ende);

        /* Seit dem 08.09.2026 traegt der Tooltip den vollen Namen der
           Konvention, geholt ueber tierQuotenHinweis() aus
           js/win-rate-konvention.js. Die drei Helfer kommen aus DERSELBEN
           Datei; ohne Modul im Sandkasten faellt der Name auf die Formel
           zurueck — so ist der Rueckfall gebaut. */
        const helferAusTier = (kopf) => {
            const i = TIER.indexOf(kopf);
            assert.ok(i >= 0, 'nicht gefunden: ' + kopf);
            let tiefe = 0;
            for (let j = TIER.indexOf('{', i); j < TIER.length; j++) {
                if (TIER[j] === '{') tiefe++;
                else if (TIER[j] === '}') { tiefe--; if (tiefe === 0) return TIER.slice(i, j + 1); }
            }
            assert.fail('Klammern gehen nicht auf: ' + kopf);
        };
        const helfer = ['function tierQuotenFormel(id)', 'function tierQuotenName(id)',
                        'function tierQuotenHinweis(id)'].map(helferAusTier).join('\n');

        const bauen = new Function('item', 'fmtHalb', 'getLang',
            helfer + '\n' + stueck + ' return { wrTitel };');
        const fmtHalb = (n) => Number.isInteger(n) ? String(n) : n.toFixed(1).replace('.', ',');

        const de = () => 'de';
        const viele = bauen({ totalCount: 2948 }, fmtHalb, de);
        assert.match(viele.wrTitel, /über 2948 Listen/,
            `der Tooltip nennt die Menge nicht: ${viele.wrTitel}`);

        /* Halbe Antritte sind in dieser Datei echt — der Kommentar bei
           fmtHalb erklärt, was das Runden hier schon einmal angerichtet
           hat (Terapagos Noctowl las sich als "2 / 1 / 33,3 %"). */
        const halb = bauen({ totalCount: 35.5 }, fmtHalb, de);
        assert.match(halb.wrTitel, /über 35,5 Listen/,
            `halbe Listen werden gerundet: ${halb.wrTitel}`);

        /* Ohne Antritte lieber gar nichts als eine behauptete Null. */
        for (const leer of [{ totalCount: 0 }, { totalCount: null }, {}]) {
            const r = bauen(leer, fmtHalb, de);
            assert.ok(!/\d/.test(r.wrTitel),
                `der Tooltip behauptet eine Menge, die es nicht gibt: ${r.wrTitel}`);
        }

        /* Und auf Englisch ebenso. */
        const en = bauen({ totalCount: 774 }, fmtHalb, () => 'en');
        assert.match(en.wrTitel, /across 774 entries/,
            `der englische Tooltip nennt die Menge nicht: ${en.wrTitel}`);
    });

    it('die Zahl steht im Hinweis, nicht mehr auf der Kachel (UI-17, 27.09.2026)', () => {
        // Hausi: die Zahl neben der Quote ist „fuer Enduser ohne Erklaerung
        // verwirrend". Die Hausregel „jede Quote traegt ihren Nenner" gilt
        // weiter — im Hinweis der Plakette (wrTitel, oben ausgefuehrt).
        assert.match(TIER, /WR \$\{fmtPct\(parseFloat\(winrateText\)\)\}<\/span>/,
            'neben der Win Rate steht wieder etwas');
        const ohne = (x) => x.replace(/\/\*[\s\S]*?\*\//g, '').replace(/(^|[^:])\/\/[^\n]*/g, '$1');
        assert.ok(!/stat-badge-nenner/.test(ohne(TIER)) && !/\.stat-badge-nenner/.test(ohne(CSS)),
            'der Nenner steht wieder auf der Kachel oder im Stylesheet');

        /* EIGENE KLASSE MIT ABSICHT. `.stat-badge-suffix` ist verbrannt:
           er trug einmal die Variantenzahl ein zweites Mal, und der
           Betreiber hat das am 01.09.2026 abgeräumt ("einmal das in Groß
           reicht auf jeden Fall aus"). test-design-depth.js bewacht das
           bis heute mit einem `doesNotMatch` auf den Klassennamen. Hätte
           der Nenner dieselbe Klasse benutzt, wäre entweder meine
           Änderung rot geworden oder die alte Anordnung stillschweigend
           aufgeweicht. */
        assert.ok(!/stat-badge-suffix/.test(TIER),
            'die abgeräumte Klasse ist auf der Kachel zurück');
    });
});

describe('Die Majors-Zeile im Meta Call nennt ihren Nenner', () => {

    it('gezählt werden Turniere, nicht Recency-Gewichte', () => {
        /* `q.n` ist die Summe der Gewichte und im laufenden Fenster
           konstant 0,5 je Turnier — zwei Majors ergäben n = 1,0. Genau
           diese Verwechslung hat an anderer Stelle schon einmal 24 Decks
           falsch gewichtet; der Kommentar dort beschreibt es. */
        const anfang = MC.indexOf('const _majors = (() => {');
        const ende   = MC.indexOf('})();', anfang);
        assert.ok(anfang >= 0 && ende > anfang, 'die Stelle wurde nicht gefunden');
        const stueck = MC.slice(anfang, ende + 5);

        /* HEREINGEREICHT WIRD DIE ZEILE `r`, KEIN `name`-PARAMETER.
           Die erste Fassung dieser Zusicherung gab `name` als Argument
           herein — und deckte damit genau den Fehler zu, den sie fangen
           sollte: im Quelltext stand `normalize(name)`, in der echten
           Funktion gibt es diese Variable nicht, also griff dort
           `window.name` (meist der leere String). Die Suite war gruen,
           die Live-Seite zeigte nichts.

           Mit `r` als einzigem Bezug faellt jeder Griff auf eine
           Variable auf, die es in der echten Umgebung nicht gibt. */
        const bauen = new Function('r', '_labsDay2ConvByDeck', 'normalize', 't',
            stueck + ' return _majors;');
        const norm = (x) => String(x == null ? '' : x).toLowerCase();
        const wort = {
            'mc.histAusMajor':  'aus 1 Major',
            'mc.histAusMajors': 'aus {n} Majors',
        };
        const t = (k) => (k in wort ? wort[k] : k);

        const einer = bauen({ name: 'Crustle' }, { crustle: { n: 0.5, samples: [{ date: '2026-08-28', conv: 0.4 }] } }, norm, t);
        assert.strictEqual(einer, ' aus 1 Major',
            `bei einem Turnier steht "${einer}" — die Einzahl fehlt oder der Text stimmt nicht`);

        const drei = bauen({ name: 'Dragapult' }, { dragapult: { n: 1.5, samples: [{}, {}, {}] } }, norm, t);
        assert.strictEqual(drei, ' aus 3 Majors',
            `bei drei Turnieren steht "${drei}"`);

        /* Ohne Beobachtungen bleibt der Zusatz weg statt "aus 0 Majors". */
        for (const leer of [undefined, { n: 0 }, { n: 1, samples: [] }, { n: 1, samples: null }]) {
            const r = bauen({ name: 'X' }, leer === undefined ? {} : { x: leer }, norm, t);
            assert.strictEqual(r, '',
                `bei ${JSON.stringify(leer)} entsteht "${r}" statt nichts`);
        }

        /* Und die Zahl darf NICHT aus q.n kommen — das würde bei zwei
           Majors "aus 1 Major" schreiben. */
        const falle = bauen({ name: 'Y' }, { y: { n: 1.0, samples: [{}, {}] } }, norm, t);
        assert.strictEqual(falle, ' aus 2 Majors',
            'die Zahl kommt aus dem Gewicht statt aus der Zahl der Turniere');
    });

    it('der Nenner steht an beiden Ausgabestellen', () => {
        /* Die Quote erscheint zweimal: in der immer sichtbaren Zeile unter
           dem Decknamen und im aufgeklappten Feld. Eine ohne Nenner wäre
           genauso irreführend wie beide. */
        /* 10.09.2026: die Zahl geht seither durch zahlKomma() aus
           js/app-utils.js statt durch den 29-fach kopierten Ausdruck
           `.toFixed(1)` + `.replace('.', ',')`. Die Zusicherung ist
           dieselbe geblieben — unmittelbar HINTER der Prozentzahl muss
           der Nenner stehen —, nur der Weg zur Zahl hat sich geaendert.
           Der Ausdruck steht hier bewusst nicht mehr woertlich drin:
           was die Zahl formatiert, prueft
           tests/unit/test-zahlkomma-zeichengleich.js. */
        assert.match(MC, /t\('mc\.histD2Conv'\)\} \$\{zahlKomma\(\(r\.empConv \* 100\)\)\} %\$\{_majors\}/,
            'die immer sichtbare Zeile nennt die Zahl der Majors nicht');
        assert.match(MC, /mc-rec-d2wr-value">\$\{zahlKomma\(pct\)\} %\$\{esc\(_majors\)\}/,
            'das aufgeklappte Feld nennt die Zahl der Majors nicht');
    });

    it('der Deckname kommt aus der Zeile, nicht aus window.name', () => {
        /* DER FEHLER, DEN DIESE DATEI IHREN NAMEN VERDANKT. Die erste
           Fassung schrieb `normalize(name)`. In `renderRow(r, i)` gibt
           es kein `name` — also griff `window.name`, der leere String.
           Kein Fehler, keine Ausnahme, nur ein Zusatz, der immer leer
           blieb. Aufgefallen erst beim Nachsehen auf der Live-Seite. */
        const anfang = MC.indexOf('const _majors = (() => {');
        const ende   = MC.indexOf('})();', anfang);
        const stueck = MC.slice(anfang, ende);
        assert.match(stueck, /normalize\(r\.name\)/,
            'der Deckname kommt nicht aus der Zeile');
        assert.ok(!/normalize\(name\)/.test(stueck),
            'der Griff auf window.name ist zurueck — er scheitert still');

        /* Und die Zeile, in der der Block steht, muss `r` wirklich
           fuehren. Sonst waere die Pruefung oben wertlos. */
        const fn = MC.lastIndexOf('const renderRow = (r, i) => {', anfang);
        assert.ok(fn >= 0 && fn < anfang,
            'der Block steht nicht mehr in renderRow(r, i) — der Bezug r ist unklar');
    });

    it('_majors steht vor seiner Verwendung', () => {
        /* Beim Bauen stand es zuerst DAHINTER — mit `const` ist das ein
           Laufzeitfehler, der die ganze Empfehlungsliste leer gelassen
           hätte. Aufgefallen ist es nur beim Nachsehen der Reihenfolge. */
        const deklaration = MC.indexOf('const _majors = (() => {');
        const nutzung     = MC.indexOf('const d2ConvHtml =');
        assert.ok(deklaration >= 0 && nutzung >= 0, 'eine der beiden Stellen fehlt');
        assert.ok(deklaration < nutzung,
            'const _majors steht hinter seiner ersten Verwendung — das wirft zur Laufzeit');
    });

    it('beide Wortschätze führen Einzahl und Mehrzahl', () => {
        for (const key of ['mc.histAusMajor', 'mc.histAusMajors']) {
            const n = (I18N.match(new RegExp("'" + key.replace(/\./g, '\\.') + "'", 'g')) || []).length;
            assert.strictEqual(n, 2, `${key} fehlt in einer der beiden Sprachen`);
        }
        assert.match(I18N, /'mc\.histAusMajors':\s*'aus \{n\} Majors'/,
            'die deutsche Mehrzahl fehlt oder hat keinen Platzhalter');
        assert.match(I18N, /'mc\.histAusMajors':\s*'from \{n\} majors'/,
            'die englische Mehrzahl fehlt oder hat keinen Platzhalter');
    });
});
