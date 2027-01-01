/**
 * Nenner, Rundung und Glaettung — die Gruppen 5, 6 und 7 der Pruefrunde
 * vom 20.08.2026.
 *
 * Der gemeinsame Nenner (das Wortspiel ist unvermeidlich) dieser drei
 * Gruppen: die Rechnungen der Seite stimmen, ihre Etiketten nicht. Eine
 * Prozentzahl wird gegen den Bildausschnitt gebildet und "Anteil am Feld"
 * genannt; ein halber gewichteter Antritt wird als ganzer gedruckt und die
 * Zeile widerspricht sich selbst; ein geglaetteter Wert steht neben einem
 * rohen, ohne dass es dransteht.
 *
 * Diese Datei prueft die Stellen, an denen das behoben wurde — und zwar
 * moeglichst durch AUSFUEHREN. Der Vorlaeufer dieser Pruefungen war eine
 * Regex auf totem Code: gruen, und trotzdem falsch.
 */

const { describe, it } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');

const ROOT = path.join(__dirname, '..', '..');
const lies = (p) => fs.readFileSync(path.join(ROOT, p), 'utf8');

const FEATURES = lies('js/app-features.js');
const TIER     = lies('js/app-tier-meta.js');
const PAST     = lies('js/app-past-meta.js');
const MCALL    = lies('js/app-meta-call.js');
const HUB      = lies('js/meta-analysis-hub.js');
// Die Texte in app-quellen.js sind ueber mehrere Quellzeilen
// zusammengesetzt ('… deck ' + 'with a recognised archetype'). Geprueft
// wird der Satz, den der Leser sieht, nicht wo der Umbruch steht — also
// werden die Nahtstellen vorher zusammengezogen.
const QUELLEN  = lies('js/app-quellen.js').replace(/'\s*\+\s*\n\s*'/g, '');
const CURRENT  = lies('js/app-current-meta-analysis.js');

function stueck(quelle, re, was) {
    const m = quelle.match(re);
    if (!m) throw new Error('konnte ' + was + ' nicht herausschneiden');
    return m[0];
}

// ---------------------------------------------------------------------------
// Gruppe 5 — der Nenner ist der, den die Ueberschrift nennt
// ---------------------------------------------------------------------------

describe('Donut: der Share steht auf dem ganzen Feld', () => {
    // Gemessen am 20.08.2026: der Tooltip teilte durch die Summe der
    // gezeigten zwoelf Segmente. Mega Excadrill las sich als 12,4 %,
    // die Tabelle daneben zeigte 7,75 % — Faktor 1,54. In der City
    // League war es Faktor 1,98 (Dragapult Meowth 25,4 statt 12,81 %).
    it('teilt nicht mehr durch die Summe der zwoelf Segmente', () => {
        assert.doesNotMatch(FEATURES, /const total = counts\.reduce/,
            'der alte Nenner ist zurueck');
        assert.match(FEATURES, /const gesamtRoh = alle\.reduce/);
        assert.match(FEATURES, /ctx\.parsed \/ gesamt/);
    });

    it('weist den Rest als eigenes Segment aus, damit der Kreis aufgeht', () => {
        assert.match(FEATURES, /const rest = gesamt - counts\.reduce/);
        assert.match(FEATURES, /donutLabels = rest > 0/);
        assert.match(FEATURES, /chart\.otherShare/);
    });

    it('nennt den Nenner im Tooltip, statt ihn dem Leser zu ueberlassen', () => {
        const cb = stueck(FEATURES, /tooltip: \{ callbacks: \{ label: \(ctx\) => \{[\s\S]*?\}\}\}/, 'Tooltip');
        assert.match(cb, /gesamt\.toLocaleString/);
    });

    it('das globale Meta reicht die echte Feldgroesse durch', () => {
        // Der Scraper wirft die "Other"-Zeile weg; die gelisteten Anteile
        // summieren sich deshalb auf 96,19 %. Ohne den echten Nenner zeigte
        // der Donut 8,1 %, die Tabelle 7,75 %.
        // 05.10.2026: der Donut des globalen Metas ist weg (Hausi); die
        // Feldgroesse bleibt Thema der Funktion unten.
        assert.doesNotMatch(CURRENT, /renderMetaChart\(\s*'currentMeta'/,
            '„Top-Archetypen nach Share" wird wieder gezeichnet — Hausi hat es entfernt');
    });

    it('feldGroesseAusAnteilen trifft den echten Nenner der Livedaten', () => {
        const UTILS = lies('js/app-utils.js');
        const quelle = stueck(UTILS,
            /function feldGroesseAusAnteilen\(zeilen\) \{[\s\S]*?\n\}/, 'feldGroesse');
        // eslint-disable-next-line no-new-func
        const fn = new Function(quelle + '\nreturn feldGroesseAusAnteilen;')();

        const csv = fs.readFileSync(path.join(ROOT, 'data', 'limitless_online_decks.csv'), 'utf8')
            .replace(/^\uFEFF/, '').trim().split('\n');
        const kopf = csv[0].split(';');
        const zeilen = csv.slice(1).map(l => {
            const f = l.split(';');
            const o = {};
            kopf.forEach((k, i) => { o[k] = f[i]; });
            return { anteil: parseFloat(String(o.share_numeric).replace(',', '.')),
                     anzahl: parseInt(o.count, 10) };
        }).filter(z => z.anzahl > 0);

        const gelistet = zeilen.reduce((a, z) => a + z.anzahl, 0);
        const n = fn(zeilen);

        // Frueher stand hier die feste Eingrenzung N ∈ [27356; 27359] und
        // gelistet === 26319 aus der Pruefung vom 20.08.2026. Der Wochenlauf
        // vom 21.08.2026 machte daraus N = 29.437 und gelistet = 28.324 — der
        // Test wurde rot, obwohl die Rechnung stimmte. Da der Deploy an gruenen
        // Tests haengt, blockierte das den Lauf, der die frischen Daten
        // ausliefern sollte.
        //
        // Der bessere Beleg ist ohnehin kein fester Wert, sondern ein Quercheck
        // gegen eine UNABHAENGIGE Quelle: limitless_meta_stats.json zaehlt die
        // Spieler direkt, statt sie aus gerundeten Anteilen zu rekonstruieren.
        // Gemessen 21.08.2026: rekonstruiert 29.437, gemeldet 29.436 — eine
        // Person Unterschied auf 29.000, also rund 0,003 %.
        const stats = JSON.parse(fs.readFileSync(
            path.join(ROOT, 'data', 'limitless_meta_stats.json'), 'utf8'));

        // Die Schranke war fest: <= 5. Am 06.09.2026 fiel sie um — rekonstruiert
        // 41.200 gegen gemeldete 41.193, also 7 Personen auf 41.000 (0,017 %).
        // Der Deploy haengt an gruenen Tests; die Zahl blockierte damit den Lauf,
        // der die frischen Daten ausliefern sollte. Zum ZWEITEN Mal derselbe
        // Mechanismus wie am 21.08.2026, nur eine Ebene tiefer: damals ein fester
        // Wert, jetzt eine feste Toleranz.
        //
        // Die 5 waren nie herleitbar, sondern der Abstand, der 2026-08-21 zufaellig
        // herauskam (1 auf 29.436). Nachgerechnet an den Daten selbst: die Quelle
        // rundet die Anteile auf ZWEI Nachkommastellen, jeder Anteil traegt also
        // +-0,005 Prozentpunkte Unschaerfe. Fuer das groesste Deck (7,62 %,
        // n = 3.138) sind das schon +-27 Personen im rekonstruierten Nenner, fuer
        // kleinere Decks ein Vielfaches davon. Eine Schranke von 5 ist bei dieser
        // Feldgroesse rechnerisch nicht einhaltbar — sie stimmte nur, solange das
        // Feld klein genug war.
        //
        // Deshalb wird die Schranke jetzt AUS DEN DATEN abgeleitet statt gesetzt:
        // aus dem groessten Anteil, dessen Rundungsband die beste erreichbare
        // Genauigkeit vorgibt. So waechst sie mit dem Feld und bleibt trotzdem
        // scharf — ein echter Drift (ein halbiertes oder verdoppeltes Feld) faellt
        // weiterhin um.
        const staerkste = zeilen.reduce((a, z) => (z.anteil > a.anteil ? z : a));
        const bandOben = staerkste.anzahl / ((staerkste.anteil - 0.005) / 100);
        const bandUnten = staerkste.anzahl / ((staerkste.anteil + 0.005) / 100);
        const schranke = Math.max(5, Math.ceil((bandOben - bandUnten) / 2));
        assert.ok(Math.abs(n - stats.players) <= schranke,
            `rekonstruiert ${n}, limitless_meta_stats.json meldet ${stats.players} `
            + `— Abweichung ${Math.abs(n - stats.players)} ueberschreitet das `
            + `Rundungsband von ${schranke} (staerkstes Deck: ${staerkste.anteil} %, `
            + `n = ${staerkste.anzahl})`);

        // Und die Schranke darf nicht beliebig weit werden: bleibt sie unter
        // einem Prozent der Feldgroesse, ist der Quercheck noch ein Beleg und
        // nicht nur eine Formalie.
        assert.ok(schranke < stats.players * 0.01,
            `das Rundungsband ${schranke} ist auf ${stats.players} Spieler zu `
            + 'weit geworden — der Quercheck belegt dann nichts mehr');

        // Der Nenner muss groesser sein als die gelisteten Decks — die Differenz
        // ist die weggeworfene "Other"-Zeile. Gemessen 21.08.2026: 1.113 von
        // 29.437, also 3,8 %.
        assert.ok(n > gelistet, `Feldgroesse ${n} <= gelistet ${gelistet}`);
        const other = n - gelistet;
        assert.ok(other > 0 && other < n * 0.15, 'Other: ' + Math.round(other));

        // Und die Probe, um derentwillen das Ganze existiert — datengetrieben
        // statt auf ein bestimmtes Deck verdrahtet: fuer das groesste Deck muss
        // count/N genau den Anteil ergeben, den die Tabelle nennt.
        const groesstes = zeilen.reduce((a, z) => (z.anzahl > a.anzahl ? z : a));
        assert.ok(Math.abs(groesstes.anzahl / n * 100 - groesstes.anteil) < 0.01,
            `der Donut muss dieselben ${groesstes.anteil} % zeigen wie die Tabelle, `
            + `rechnet aber ${(groesstes.anzahl / n * 100).toFixed(2)} %`);
    });

    it('ohne brauchbare Eingrenzung wird nichts behauptet', () => {
        const UTILS = lies('js/app-utils.js');
        const quelle = stueck(UTILS,
            /function feldGroesseAusAnteilen\(zeilen\) \{[\s\S]*?\n\}/, 'feldGroesse');
        // eslint-disable-next-line no-new-func
        const fn = new Function(quelle + '\nreturn feldGroesseAusAnteilen;')();
        assert.equal(fn([]), 0);
        assert.equal(fn(null), 0);
        // Anteile, die schon auf 100 gehen: es fehlt nichts.
        assert.equal(fn([{ anteil: 50, anzahl: 50 }, { anteil: 50, anzahl: 50 }]), 0);
        // Widerspruechliche Zeilen: kein Schnitt, keine Zahl.
        assert.equal(fn([{ anteil: 90, anzahl: 90 }, { anteil: 5, anzahl: 500 }]), 0);

        /* Und der duenne Auszug: drei Zeilen, die sich einig sind, aber
           zusammen nur 30 % des Feldes abdecken. Rechnerisch ergaebe das
           saubere 1.000 — als Aussage ueber die Feldgroesse ist es
           trotzdem wertlos, denn ueber 70 % weiss die Datei nichts. Genau
           dafuer steht `anteilSumme > 50` in der Quelle; ohne diese Probe
           liesse sich die Zeile streichen, ohne dass ein Test es merkt
           (Mutationsprobe 04.09.2026). Der Fall ist nicht erfunden: faellt
           ein Scraper-Lauf halb aus, sieht die Datei genau so aus. */
        assert.equal(fn([{ anteil: 15, anzahl: 150 },
                         { anteil: 10, anzahl: 100 },
                         { anteil: 5, anzahl: 50 }]), 0);
    });

    it('bei bekanntem Feld kommt genau dieses Feld heraus', () => {
        /* Die Proben daneben messen an Livedaten und koennen deshalb nur
           sagen, dass die Zahl plausibel ist. Diese hier kennt die
           Wahrheit: aus einem gesetzten N werden die Anteile so gerundet,
           wie Limitless sie ausweist (zwei Nachkommastellen) — und aus
           genau diesen gerundeten Anteilen muss wieder N herauskommen.

           WARUM SIE NOETIG IST. Der Nenner ist die MITTE des
           Ueberlappungsbereichs. Ersetzt man sie durch dessen untere
           Kante, bleibt alles gruen: an den Livedaten sind es 39.837
           statt 39.841, und der Quercheck gegen
           limitless_meta_stats.json (39.842) laesft eine Abweichung von
           5 zu — die Mutation kommt auf genau 5 durch. Sie ist trotzdem
           falsch, denn die untere Kante ist das kleinste mit den
           Anteilen vertraegliche N und damit systematisch zu klein.
           Hier faellt sie auf: 39.987 statt 40.000. Gefunden durch die
           Mutationsprobe, nicht durch Nachdenken. */
        const UTILS = lies('js/app-utils.js');
        const quelle = stueck(UTILS,
            /function feldGroesseAusAnteilen\(zeilen\) \{[\s\S]*?\n\}/, 'feldGroesse');
        // eslint-disable-next-line no-new-func
        const fn = new Function(quelle + '\nreturn feldGroesseAusAnteilen;')();

        // Eine Verteilung in der Groessenordnung des echten Feldes: gut
        // 20 genannte Decks, zusammen 73 % — der Rest ist "Other".
        const ANTEILE = [15.0, 9.4, 7.2, 6.1, 5.3, 4.8, 4.1, 3.7, 3.2, 2.9,
                         2.4, 2.0, 1.7, 1.3, 1.1, 0.9, 0.7, 0.5, 0.4, 0.3];
        for (const N of [40000, 12345]) {
            const zeilen = ANTEILE.map((p) => {
                const anzahl = Math.round(N * p / 100);
                return { anzahl, anteil: Math.round(anzahl / N * 10000) / 100 };
            });
            assert.strictEqual(fn(zeilen), N,
                `aus einem Feld von ${N} und dessen eigenen gerundeten Shares `
                + `rechnet die Quelle ${fn(zeilen)} zurueck`);
        }
    });

    it('eine driftende Zeile kippt den Nenner nicht mehr', () => {
        /* ANLASS (03.09.2026, roter Deploy). Der Wochenlauf lieferte
           Wailord mit 112 Listen bei 0,28 % — daraus folgt N >= 39.298,
           waehrend Alakazam Dudunsparce (2.259 bei 5,77 %) N <= 39.185
           verlangt. Der harte Schnitt ueber alle Zeilen fand kein
           gemeinsames N und gab 0 zurueck; der Donut verlor seinen
           Nenner, obwohl 134 von 135 Zeilen sich einig waren.

           Ursache in der Quelle: 112/39.181 = 0,2859 % haette 0,29
           ergeben, 111/39.181 = 0,2833 % ergibt die angezeigten 0,28.
           Zwischen dem Lesen der Anteilsspalte und dem der Zahl kam eine
           Liste dazu. Das wird wieder passieren, also muss die Rechnung
           es aushalten — und genau das wird hier gemessen, an den
           echten Livedaten plus einer kuenstlich driftenden Zeile. */
        const UTILS = lies('js/app-utils.js');
        const quelle = stueck(UTILS,
            /function feldGroesseAusAnteilen\(zeilen\) \{[\s\S]*?\n\}/, 'feldGroesse');
        // eslint-disable-next-line no-new-func
        const fn = new Function(quelle + '\nreturn feldGroesseAusAnteilen;')();

        const csv = fs.readFileSync(path.join(ROOT, 'data', 'limitless_online_decks.csv'), 'utf8')
            .replace(/^\uFEFF/, '').trim().split('\n');
        const kopf = csv[0].split(';');
        const zeilen = csv.slice(1).map(l => {
            const f = l.split(';'); const o = {};
            kopf.forEach((k, i) => { o[k] = f[i]; });
            return { anteil: parseFloat(String(o.share_numeric).replace(',', '.')),
                     anzahl: parseInt(o.count, 10) };
        }).filter(z => z.anzahl > 0);
        const echt = fn(zeilen);
        assert.ok(echt > 0, 'schon die Livedaten liefern keinen Nenner');

        /* Fuenf Zeilen driften um je eine Liste — der Nenner bleibt stehen.

           WARUM "stehen" UND NICHT "identisch" (04.09.2026, roter Deploy).
           Hier stand `strictEqual`. Der Wochenlauf vom 04.09. lieferte ein
           Feld, in dem die fuenf driftenden Zeilen den Nenner von 39.841
           auf 39.842 schoben — eine Person auf vierzigtausend, 0,0025 %.
           Der Test wurde rot, die Rechnung stimmte, und der Deploy hing.
           Dasselbe Muster wie am 21.08., nur eine Ebene hoeher: damals war
           der feste Wert das Problem, jetzt die feste Gleichheit.

           Der Nenner ist die MITTE eines Ueberlappungsbereichs. Verschiebt
           sich der Bereich um weniger als eine ganze Liste, kippt die
           Rundung — das ist Arithmetik, kein Fehler. Der Fehler, um den es
           geht, sah anders aus: der Nenner fiel auf 0 und der Donut verlor
           seinen Massstab.

           WARUM KEIN PROZENTBAND MEHR (01.01.2027, Tor-Befund im Data
           Guardian). Hier stand eine Nachsicht von 0,02 % mit der
           Begruendung, sie "folge aus der Rechnung, nicht aus dem Feld".
           Das stimmte nicht: wie weit die Mitte wandern darf, haengt an der
           BREITE des Ueberlappungsbereichs, und die setzt das Feld der
           Woche (je groesser der groesste Anteil, desto enger). Der
           Wochenlauf vom 01.01.2027 lieferte einen Bereich von rund 35
           Listen (40.000 bis 40.034); die fuenf driftenden Zeilen schoben
           die Mitte von 40.017 auf 40.027 — 0,025 %, voellig innerhalb des
           Bereichs, und trotzdem rot.

           Die Bedingung, die eigentlich gemeint ist, laesst sich direkt
           hinschreiben: JEDE nicht driftende Zeile, die den alten Nenner
           traegt, traegt auch den neuen. Die ruhige Mehrheit bestimmt den
           Nenner, die unruhigen Zeilen duerfen ihn nicht aus ihrem Bereich
           ziehen. Ein Nenner von 0 oder ein verdoppelter liegt in keinem
           Intervall und faellt damit weiterhin auf. Die halbe Liste
           Spielraum ist die Rundung auf eine ganze Zahl in der Funktion. */
        const gedriftet = zeilen.map((z, i) => ([3, 10, 20, 40, 60].indexOf(i) >= 0
            ? { anteil: z.anteil, anzahl: z.anzahl + 1 } : z));
        const drift = fn(gedriftet);
        const traegt = (z, n) => z.anteil > 0.005
            && z.anzahl / ((z.anteil + 0.005) / 100) - 0.5 <= n
            && n <= z.anzahl / ((z.anteil - 0.005) / 100) + 0.5;
        const abtruennig = zeilen.filter((z, i) => [3, 10, 20, 40, 60].indexOf(i) < 0
            && traegt(z, echt) && !traegt(z, drift));
        assert.ok(abtruennig.length === 0,
            `fuenf um eine Liste driftende Zeilen bewegen den Nenner von ${echt} `
            + `auf ${drift}, und ${abtruennig.length} ruhige Zeile(n), die ${echt} `
            + 'tragen, tragen ihn nicht mehr — eine unruhige Quelle darf den Nenner '
            + 'nicht aus dem Bereich der ruhigen Mehrheit ziehen. '
            + 'Steht dort 0, ist es der Befund vom 03.09.: der Donut hat seinen '
            + 'Massstab verloren. Eine EINZELNE Zusicherung deckt beides ab; '
            + 'eine zweite `drift > 0` waere nur Zierrat und wuerde die '
            + 'Obergrenze in test-testdaten-wachhund.js unnoetig heben.');

        /* Aber die Nachsicht hat eine Grenze. Die Probe dafuer muss ein
           GESPALTENES Feld sein, nicht ein kaputtes: 45 % der Zeilen
           nennen den halben Anteil und einigen sich damit sauber auf das
           doppelte N, 55 % bleiben beim echten. Es gibt dann zwei
           Lager und eine knappe Mehrheit — und eine knappe Mehrheit ist
           kein Beleg. Erwartet wird 0.

           Die erste Fassung dieser Probe verdoppelte stattdessen die
           Listenzahlen. Sie kam auch auf 0, aber aus dem falschen Grund:
           die Summe der gelisteten Decks wuchs ueber den Nenner, und die
           Schlusspruefung `n > gelistet` griff. Eine zu nachsichtige
           Schwelle waere durchgerutscht — gefunden durch die
           Mutationsprobe, nicht durch Nachdenken. */
        const gespalten = zeilen.map((z, i) => (i % 20 < 9
            ? { anteil: z.anteil / 2, anzahl: z.anzahl } : z));
        assert.strictEqual(fn(gespalten), 0,
            'bei 55 zu 45 gespaltenen Zeilen kommt noch eine Zahl heraus — '
            + 'dann folgt der Nenner einer knappen Mehrheit statt einem Beleg');
    });

    it('die City League zeichnet keinen Donut mehr (UI-45, 28.09.2026)', () => {
        // Bis 28.09.2026: renderMetaChart('cityLeague', sorted) ohne
        // Feldgroesse, weil dort die Summe das Feld ist. Der Bereich
        // „Top-Archetypen nach Share“ ist in Japan auf Wunsch entfallen.
        const code = lies('js/app-city-league.js').replace(/\/\*[\s\S]*?\*\//g, '')
            .replace(/(^|[^:'"\\])\/\/[^\n]*/g, '$1');
        assert.doesNotMatch(code, /renderMetaChart\(/);
    });
});

describe('Der "Other"-Eimer wird ausgewiesen', () => {
    /* Die gelisteten Anteile summieren sich auf 96,19 %, nicht auf 100.
       Limitless fuehrt alles unterhalb seiner Namensschwelle als "Other"
       und meldet es nicht einzeln. Keine angezeigte Zahl ist dadurch
       falsch — nur passte der Nenner der Prozentzahl zu keiner
       sichtbaren Groesse, solange er nirgends stand.

       Er stand ab dem 20.08.2026 in der Kachel "Gemeldete Listen" und
       steht seit dem 01.09.2026 unter Quellen & Methodik (die Kachel
       ist entfernt, siehe docs/geparkte-features.md). Gerechnet wird er
       unveraendert in app-tier-meta.js; formuliert wird der Satz in
       js/ds-datenumfang.js. Beide Haelften werden hier geprueft —
       einzeln waere jede von ihnen wertlos. */
    const UMFANG = lies('js/ds-datenumfang.js');

    it('der Nenner wird weiter gerechnet und weitergereicht', () => {
        assert.match(TIER, /window\.feldGroesseAusAnteilen/);
        assert.match(TIER, /feldGesamt: feldGesamt \|\| 0/);
        assert.match(TIER, /restAnteil: \(typeof restAnteil|restAnteil: restAnteil \|\| 0/);
    });

    it('nur wenn wirklich etwas fehlt', () => {
        assert.match(TIER, /const restAnteil = feldGesamt > totalEntries/);
        // Ohne Rest keine Zeile: "0 Listen fuehrt Limitless als Other"
        // waere eine Aussage ueber nichts.
        assert.match(UMFANG, /if \(u\.feldGesamt && u\.restAnteil\)/);
        assert.match(UMFANG, /d\.restAnteil > 0\) \? d\.restAnteil : null/);
    });

    it('und der Satz sagt es in beiden Sprachen, mit Umlauten', () => {
        // NACHTRAG (Abnahmerunde 30.08.2026): hier stand die Zeichenkette
        // mit ASCII-Ersatzschreibung ("uebrigen", "fuehrt"). Der Satz wird
        // dem Nutzer ANGEZEIGT — in einem deutschen Satz stehen Umlaute.
        assert.match(UMFANG, /„Other“ und meldet sie nicht einzeln/);
        assert.match(UMFANG, /filed as "Other" by Limitless/);
        assert.ok(!/uebrigen/.test(UMFANG), 'die ASCII-Ersatzschreibung ist zurueck');
    });
});

/* ═══════════════════════════════════════════════════════════════════
 * UMGEZOGEN AM 11.09.2026
 * ═══════════════════════════════════════════════════════════════════
 * Die Darstellung des EV-Rechners liegt seit dem 11.09.2026 im Meta
 * Call (renderDeckGegenMetaPanel in js/app-meta-call.js) und rechnet
 * dort gegen das ERWARTETE Meta statt gegen das gemessene Online-Feld.
 * js/ds-ev-rechner.js ist am selben Abend ganz entfallen: der Verweis,
 * der dort uebrig blieb, war ein Abschnitt ohne Inhalt. Der Weg in den
 * Meta Call fuehrt jetzt ueber den Knopf an der Deck-Karte.
 *
 * Die Zusagen unten sind deshalb nicht weggefallen, sondern
 * mitgezogen: dieselben Fragen, gestellt an die Datei, in der die
 * Spalten jetzt entstehen. Was NICHT mehr geprueft wird, ist die
 * Ereignis-Delegation am Dokument — sie war noetig, weil
 * js/app-meta-cards.js currentMetaContent.innerHTML ersetzt und dabei
 * jeden am Block haengenden Handler mitnahm. Der Meta Call zeichnet
 * seinen Wirt selbst und baut die Knoepfe bei jedem Durchgang neu; ein
 * Verweis ohne Bedienelemente hat nichts zu delegieren. */
describe('EV-Rechner: die Spalte heisst, was sie zeigt', () => {
    it('nicht "Share am Feld" und nicht "Gewicht hier", sondern "wie oft"', () => {
        /* "Anteil am Feld" war falsch (gerendert wird das normierte
           Gewicht). "Gewicht hier" war richtig, aber niemand wusste, was
           es heisst — Betreiber am 11.09.2026: "Was heisst 'n das Gewicht
           hier? Geht's darum, wie oft man erwartet es zu treffen?" Ja,
           innerhalb dieses Meta-Bildes. Genau das steht jetzt da. */
        assert.doesNotMatch(MCALL, /'Share am Feld'/);
        assert.doesNotMatch(MCALL, /'Gewicht hier'/);
        /* UI-62 (02.10.2026): die Tabelle „Alle Paarungen einzeln" ist
           entfernt (Hausi: ohne Mehrwert); die Spalte „wie oft" gibt es
           nicht mehr. Die Sperre gegen die alten Namen bleibt. */
        assert.doesNotMatch(MCALL, /_evL\('wie oft', 'how often'\)/);
    });
    it('der Tooltip nennt die Normierung', () => {
        /* Ohne diesen Satz liest sich "wie oft" als Meta-Anteil des
           Decks. Er ist es nicht: die Spalte ist auf die Gegner
           normiert, zu denen ueberhaupt eine Quote vorliegt. */
        // UI-62: der Tooltip hing an der entfernten Spalte wie oft.
    });
    it('die Abdeckungs-Kachel nennt den wirklich gerechneten Ausschnitt', () => {
        /* Die Abdeckung wird gegen das GANZE erwartete Feld gebildet,
           „Sonstige" eingeschlossen — sonst behauptet sie eine
           Vollstaendigkeit, die nur aus der eigenen Auswahl stammt. */
        assert.match(MCALL, /abdeckung: feldSumme > 0/);
        // UI-65 (02.10.2026): die Kachel ist entfernt (Hausi: unverstaendlich);
        // die Abdeckung wird weiter gerechnet (r.abdeckung) und steht im Rechenweg-Satz.
        assert.doesNotMatch(MCALL, /_evL\('Abdeckung', 'Coverage'\)/);
    });
    it('"nur die 8 groessten" heisst, was es ist, und sagt es, wenn es weniger sind', () => {
        assert.doesNotMatch(MCALL, /'Nur Top 8 Archetypes'/);
        assert.match(MCALL, /Nur die ' \+ EV_TOP_N \+ ' größten/);
        assert.match(MCALL, /r\.gegner < EV_TOP_N/,
            'die Zeile sagt nicht mehr, wenn es weniger als acht Gegner mit Daten sind');
    });
});

describe('Meta-Performance: die Spalte "Share" nennt beide Herkuenfte', () => {
    it('der Glossartext beschreibt nicht mehr nur den Nenner von 7 der 138 Zeilen', () => {
        assert.doesNotMatch(TIER, /gemessen an allen gewichteten Listen des Zeitraums/);
        assert.match(TIER, /Share an den gemeldeten Listen der Limitless-Online-Turniere/);
    });
    it('die Turnier-Shares sind in der Zelle markiert', () => {
        assert.match(TIER, /anteilAusTurnier: !l && !!t/);
        assert.match(TIER, /r\.anteilAusTurnier/);
    });
});

describe('Der Meta-Durchschnitt sagt, worauf er steht', () => {
    it('nennt die Bedingung "mit erkanntem Archetyp"', () => {
        // Der Vergleichswert ("…-mal so oft wie der Schnitt") steht NICHT
        // ueber allen Decks, sondern nur ueber denen mit erkanntem
        // Archetyp. Ohne diese Bedingung ist die Zahl eine andere Zahl.
        //
        // Bis zum 30.08.2026 stand die Bedingung in der Fussnote unter
        // der Kachel — zusammen mit fuenf weiteren Erklaerungszeilen,
        // direkt unter der ersten Zahl der Startseite. Der Text ist nach
        // Quellen & Methodik umgezogen. Die Zusage folgt ihm: sie darf
        // nicht dadurch erfuellt sein, dass die Bedingung nirgends mehr
        // steht.
        assert.match(QUELLEN, /mit erkanntem Archetyp/,
            'die Bedingung fehlt auf der Methodikseite — dann steht sie nirgends');
        assert.match(QUELLEN, /with a recognised archetype/,
            'die englische Fassung fehlt');
    });

    it('und die Kachel fuehrt dorthin', () => {
        // Eine Erklaerung, die niemand findet, ist keine. Der Weg von
        // der Zahl zur Bedingung muss ein Klick sein.
        assert.match(HUB, /href="#quellen"/,
            'die Kachel verweist nicht mehr auf die Methodikseite — ' +
            'dann ist die Bedingung von der Zahl aus unerreichbar');
        // Der Nenner selbst bleibt an der Zahl: er ist die Bezugsgroesse,
        // keine Methodik.
        assert.match(HUB, /gewichteten Listen/);
        assert.match(HUB, /weighted entries/);
    });
    it('der Kommentar behauptet nicht mehr, roh und geglaettet fielen zusammen', () => {
        assert.doesNotMatch(HUB, /roher und geglaetteter Wert hier zusammen/);
        assert.match(HUB, /GENAU EIN Deck/);
    });
});

// ---------------------------------------------------------------------------
// Gruppe 6 — Rundung und Boeden erfinden keine Zaehlungen mehr
// ---------------------------------------------------------------------------

describe('Karten im Deck: 60, nicht 124', () => {
    // Gemessen an data/tournament_cards_data_cards_TEF-CRI.csv, Dragapult:
    // 89 verschiedene Karten, 323 Listen. 65 der 89 haben einen echten
    // Mittelwert unter 0,5 Kopien; mit dem Anzeigeboden max(1, …) summierte
    // die Kachel auf 124 Karten fuer ein 60-Karten-Deck.
    const laden = () => {
        const quelle =
            stueck(PAST, /function getPastMetaRepresentativeCardCopies\(card\) \{[\s\S]*?\n        \}/, 'repraesentativ')
            + '\n'
            + stueck(PAST, /function getPastMetaDisplayCount\(card\) \{[\s\S]*?\n        \}/, 'anzeige')
            + '\n'
            + stueck(PAST, /function getPastMetaSummaryTotalCount\(cards\) \{[\s\S]*?\n        \}/, 'summe');
        // eslint-disable-next-line no-new-func
        return new Function('parsePastMetaNumber', 'pastMetaCurrentScope',
            quelle + '\nreturn { getPastMetaSummaryTotalCount, getPastMetaDisplayCount };')(
            (v, f) => { const n = parseFloat(String(v == null ? '' : v).replace(',', '.')); return isFinite(n) ? n : f; },
            { totalDecklists: 323 });
    };

    it('die Summe nimmt die ungerundeten Mittelwerte', () => {
        const { getPastMetaSummaryTotalCount } = laden();
        const karten = [
            { card_count: 4, max_count: 4 }, { card_count: 4, max_count: 4 },
            { card_count: 3.2, max_count: 4 }, { card_count: 2.9, max_count: 3 },
            { card_count: 0.4, max_count: 1 }, { card_count: 0.2, max_count: 1 },
            { card_count: 0.05, max_count: 1 }, { card_count: 0.01, max_count: 1 },
        ];
        const summe = getPastMetaSummaryTotalCount(karten);
        assert.ok(Math.abs(summe - 14.76) < 1e-9, 'Summe: ' + summe);
    });

    it('Karten ohne Mittelwert zaehlen als 0, nicht als 1', () => {
        // 16 der 89 Karten des Chunks TEF-CRI haben einen Mittelwert von
        // exakt 0 (total_count fehlt). Der Anzeigeboden gibt fuer sie "1"
        // zurueck — in der Summe waeren das 16 erfundene Karten, und die
        // Kachel meldete 76 statt 60.
        const { getPastMetaSummaryTotalCount, getPastMetaDisplayCount } = laden();
        const karten = [{ card_count: 4, max_count: 4, deck_count: 300 },
                        { card_count: 0, max_count: 1, deck_count: 300 }];
        assert.equal(getPastMetaSummaryTotalCount(karten), 4);
        // Auf dem Kaertchen bleibt der Boden trotzdem stehen.
        assert.equal(getPastMetaDisplayCount(karten[1]), 1);
    });

    it('die einzelne Karte behaelt ihren Boden von 1', () => {
        const { getPastMetaDisplayCount } = laden();
        assert.equal(getPastMetaDisplayCount({ card_count: 0.01, max_count: 1 }), 1);
        assert.equal(getPastMetaDisplayCount({ card_count: 3.6, max_count: 4 }), 4);
    });

    it('die Kachel heisst nicht mehr "Total"', () => {
        assert.match(lies('index.html'), /data-i18n="pm\.cardsInDeck"/);
        // UI-117 (05.10.2026, N3-07): neue Beschriftung, „Gesamt“/„Total“ bleibt weg.
        assert.match(lies('js/i18n.js'), /'pm\.cardsInDeck':\s+'Verschiedene Karten gespielt \/ Karten je Liste'/);
    });
});

describe('Halbe gewichtete Listen werden als halbe gedruckt', () => {
    it('fmtHalb existiert und wird fuer Listen UND Cuts benutzt', () => {
        assert.match(TIER, /const fmtHalb = \(n\) => \{/);
        assert.match(TIER, /k === 'antritte'\) return r\.antritte == null \? '–' : fmtHalb/);
        assert.match(TIER, /k === 'cuts'\)\s+return r\.cuts\s+== null \? '–' : fmtHalb/);
    });
    it('eine halbe Zahl steht nie unter einer Ueberschrift, die sie verschweigt', () => {
        /* ZWEI BEFUNDE AM 02.09.2026.

           Erstens: der Hinweis behauptete, gewichtet werde "nach
           Turniergröße". Falsch — gewichtet wird nach AKTUALITAET
           (backend/scrapers/online_tournament_scraper.py:361: Turniere der
           letzten sieben Tage 1,0, aeltere 0,5). Das Wort "Turniergröße"
           darf hier nicht zurueckkommen.

           Zweitens, gemeldet: "wie kann es hier ,5 Antritte geben? entweder
           man hat teilgenommen oder nicht aber halb teilnehmen geht nicht."
           Also zeigt die Spalte die ROHE Zahl, sobald die Datei sie fuehrt.
           Nur solange nicht, traegt die Ueberschrift das Wort "gewichtet". */
        assert.ok(!/nach Turniergröße gewichtet/.test(TIER),
            'der Hinweis behauptet wieder, nach Turniergröße zu gewichten — '
            + 'gewichtet wird nach Aktualität');
        assert.match(TIER, /nach Aktualität gewichtet/,
            'der Hinweis nennt die Gewichtung nicht mehr beim Namen');
        /* NACHTRAG 2, gleicher Tag. Der erste Versuch schrieb "(gewichtet)"
           in die Ueberschrift und zeigte die gewichtete Summe weiter an.
           Antwort des Betreibers: "das ist keine reelle Zahl sondern eine
           Annahme? eine Annahme wofuer? wenn das keine verlaessliche Zahl
           ist, dann weg damit."

           Recht hat er. Die Gewichtung ist ein Abschlag zugunsten der
           QUOTE — fuer eine Anzahl ist sie sinnlos. Es steht jetzt ein
           Strich, bis die gezaehlte Zahl da ist. */
        assert.ok(!/Turnier-Listen \(gewichtet\)/.test(TIER),
            'die gewichtete Summe steht wieder als Anzahl auf dem Schirm, '
            + 'nur mit einem Wort in Klammern davor');
        assert.match(TIER, /broughtAnzeige: hatRoh \? broughtRoh : null/,
            'ohne gezaehlte Zahl faellt die Anzeige wieder auf den gewichteten '
            + 'Wert zurueck — dann stehen dort wieder 532,5 Listen');
        assert.match(TIER, /top8Anzeige:\s+hatRoh \? top8Roh\s+: null/,
            'dasselbe fuer die Top-8-Spalte');
        assert.match(TIER, /_antritteRoh = hatRoh/,
            'die Merkvariable wird nicht mehr gesetzt — dann steht dauerhaft '
            + '"(gewichtet)" da, auch wenn die rohen Zahlen laengst da sind');
        // Und die Anzeige greift wirklich auf die rohe Zahl zu.
        assert.match(TIER, /const antritte = t \? t\.broughtAnzeige : null/,
            'die Spalte zeigt wieder den gewichteten Wert statt der Anzeigezahl');
        assert.match(TIER, /cuts:\s+t \? t\.top8Anzeige : null/,
            'die Top-8-Spalte zeigt wieder den gewichteten Wert');
        /* NACHTRAG 3 (02.09.2026, Abnahme). Hier stand, die QUOTE rechne
           weiter gewichtet — "dafuer ist die Gewichtung da".

           Das ging nicht mehr auf. Seit die Spalten daneben die
           GEZAEHLTEN Zahlen zeigen, stand in einer Zeile 120, 1.172 und
           10,5 % — und 120/1172 sind 10,2 %. Der Eingangsblock sagte
           fuer dasselbe Deck 10,2 %. Zwei Reiter, zwei Zahlen, und keine
           der beiden liess sich aus den Zahlen daneben nachrechnen.

           Die gedruckte Quote folgt jetzt den gedruckten Zahlen. Die
           Gewichtung ist damit NICHT weg: sie steuert weiter die
           Rangfolge und den Faktor "ggue. Schnitt"
           (computeConversionPerformance auf den gewichteten Spalten,
           Zeile 1621 / 1669) — und genau dort gehoert sie hin, denn dort
           geht es um Guete, nicht um eine Anzahl. Der Faktor sagt in
           seinem eigenen Tooltip ohnehin, dass er geglaettet und damit
           nicht direkt nachrechenbar ist. */
        assert.match(TIER, /v\.top8ConvPct = vB > 0 \? \(vC \/ vB\) \* 100 : 0/,
            'die gedruckte Quote folgt nicht mehr den gedruckten Zahlen');
        assert.match(TIER, /const conv = computeConversionPerformance\(t8rows\);/,
            'die Rangfolge rechnet nicht mehr gewichtet — DANN waere die '
            + 'Aktualitaetsgewichtung ersatzlos weg');
        assert.match(TIER, /perfVon = new Map\(\(conv\.decks \|\| \[\]\)\.map\(d => \[d\.name, d\.perfPct\]\)\)/,
            'der Faktor kommt nicht mehr aus der gewichteten Rechnung');
    });
});

// ---------------------------------------------------------------------------
// Gruppe 7 — geglaettet steht nicht mehr unbeschriftet neben roh
// ---------------------------------------------------------------------------

describe('Glaettung wird benannt', () => {
    it('der Meta-Durchschnitt steht im Kopf der Top-8-Conversion (UI-26, 27.09.2026)', () => {
        // Bis zum 27.09.2026 stand er an der Spalte „ggü. Schnitt". Hausi:
        // „Online Top 8-Quote (Ø 6,6 %)" statt eines separaten Vergleichswerts.
        // Er darf umziehen, aber nicht gehen.
        assert.match(TIER, /' \(Ø ' \+ fmtPct\(_convSchnitt\.expected \* 100, 1\) \+ '\)'/);
        // Derselbe Schnitt wie auf der Kachel: gezaehlte Zeilen (27.09.2026).
        assert.match(TIER, /computeConversionPerformance\(window\.gezaehlteZeilen\(t8rows\)\.zeilen\)/);
        assert.match(TIER, /de: 'Online Top-8-Conversion' \+ schnittKopf/);
        assert.match(TIER, /en: 'Online top-8 rate' \+ schnittKopf/);
        assert.doesNotMatch(TIER, /k: 'faktor'/);
    });
    it('die Tier-Banner zeigen die Zahl von Limitless und nennen den geglaetteten Wert im Hinweis', () => {
        assert.match(TIER, /const zeigWR = Number\.isFinite\(deck\.winrateMitU\) \? deck\.winrateMitU : winRate;/);
        assert.match(TIER, /zum Mittel gezogene Wert \$\{fmtPct\(sc\.adjWR\)\} \(\$\{listenN\} Listen\)/);
    });
});

describe('Vergangenes Meta: die Grundgesamtheit ist benannt', () => {
    it('"total decklists" heisst jetzt "Day-2-Decklisten"', () => {
        assert.doesNotMatch(PAST, /\$\{totalDecklists\} total decklists\)`;/);
        assert.match(PAST, /Day-2-Decklisten/);
        assert.match(PAST, /Day 2 decklists/);
    });
    it('und die Verzerrung steht im Titel der Kachel', () => {
        assert.match(PAST, /Limitless veroeffentlicht Decklisten erst ab Day 2/);
    });
});
