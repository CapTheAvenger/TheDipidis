/* Quellen & Methodik — der Ort, an dem die Erklaerungen stehen.
 *
 * WARUM ES DIESE SEITE GIBT
 *
 * Bis zum 30.08.2026 stand die Methodik dort, wo sie erklaerte: ein
 * Trennungshinweis unter jedem Datenausweis, eine sechszeilige Fussnote
 * unter der Tier-Liste, ein aufklappbares "Wie zuverlaessig ist das?"
 * unter der Deckempfehlung, ein Absatz ueber neue Online-Decks daneben.
 * Jeder Text fuer sich war richtig. Zusammen standen auf der
 * Einstiegsseite mehr erklaerende als aussagende Zeilen — und wer eine
 * Seite zum ersten Mal oeffnet, liest keine Fussnote, sondern geht.
 *
 * Die Texte sind deshalb nicht geloescht, sondern umgezogen. Auf der
 * Seite steht die Aussage, hier steht der Beleg. Wer nachrechnen will,
 * findet alles an einem Ort; wer nur wissen will, was gerade stark ist,
 * wird nicht mehr damit aufgehalten.
 *
 * Regel fuer diese Datei: keine Zahl ohne Quelle, keine Behauptung ohne
 * Nachweis. Wo eine Angabe fehlt, steht das da — nicht eine Naeherung.
 */
(function () {
    'use strict';

    function de() {
        return (typeof window.getLang === 'function' && window.getLang() === 'de');
    }

    function esc(s) {
        return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) {
            return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
        });
    }

    /* ── DER GLOSSAREINTRAG HIESS „WIN RATE" UND BESCHRIEB S/(S+N+U) ──
     *
     * ANORDNUNG DES BETREIBERS: „Win-Raten ueberall in der
     * Limitless-Bezeichnung ‚Win %‘ — keine eigenen Begriffe." Das ist
     * KEINE pauschale Umbenennung: js/win-rate-konvention.js haelt
     * „Win %" der Konvention MATCHPUNKTE (3S+U)/(3·Partien) vor, weil
     * Limitless genau diese Spalte so nennt.
     *
     * DER EINTRAG BESCHREIBT EINE ANDERE GROESSE — und tut das seit dem
     * 01.09.2026 richtig: „Gewonnene Matches geteilt durch alle
     * gespielten. Unentschieden zaehlen im Nenner mit." Das ist
     * MIT_UNENTSCHIEDEN = S/(S+N+U). Der Beleg steht im Eintrag selbst
     * (6.430 / 13.206 = 48,69 %) und deckt sich mit
     * data/limitless_online_decks.csv, Spalte win_rate_numeric: ueber
     * alle 136 Zeilen gegen wins/losses/ties nachgerechnet trifft
     * S/(S+N+U) 135 Zeilen auf 0,01 pp genau (mittlere Abweichung
     * 0,0032), waehrend S/(S+N) bis zu 3,33 pp und die Matchpunkte bis
     * zu 5,55 pp danebenliegen (Ausnahme Wailord — ein Datenfehler der
     * Quelle, siehe js/win-rate-konvention.js).
     *
     * Nur die UEBERSCHRIFT des Eintrags war ein Hausname. Sie steht
     * jetzt als Platzhalter im Inhalt und wird ERST BEIM ZEICHNEN
     * gefuellt: `INHALT` ist ein Literal, das beim Laden der Datei
     * entsteht — da ist js/win-rate-konvention.js unter Umstaenden
     * noch nicht da, und die Sprache kann sich spaeter noch aendern.
     * Faellt das Modul aus, steht die FORMEL da; die ist kein vierter
     * Name und nie falsch. */
    // DA-101 (26.12.2026): wie Limitless; Majors stehen im selben Eintrag.
    var QU_GLOSSAR_KONVENTION = 'mitUnentschieden';

    function quotenFormel(id) {
        var K = window.WinRateKonvention;
        var k = (K && typeof K.hol === 'function') ? K.hol(id || QU_GLOSSAR_KONVENTION) : null;
        return (k && k.formel) ? k.formel : '';
    }

    function quotenName(id) {
        var K = window.WinRateKonvention;
        var kurz = (K && typeof K.kurz === 'function') ? K.kurz(id || QU_GLOSSAR_KONVENTION) : '';
        return kurz || quotenFormel(id) || String(id || QU_GLOSSAR_KONVENTION);
    }

    /** {quote} und {formel} in einem Inhaltstext fuellen. */
    function mitQuote(text, id) {
        return String(text == null ? '' : text)
            .replace(/\{quote\}/g, quotenName(id))
            .replace(/\{formel\}/g, quotenFormel(id));
    }

    /* ── Inhalt ───────────────────────────────────────────────────────
     *
     * Aufbau: jeder Abschnitt hat eine kurze Ueberschrift und darunter
     * entweder Absaetze (`p`), eine Definitionsliste (`dl`) oder eine
     * Quellenzeile (`src`). Der erste Abschnitt steht offen, alle
     * anderen zugeklappt — die Seite soll beim Oeffnen kurz aussehen.
     */
    var INHALT = {
        de: {
            titel: 'Quellen & Methodik',
            unter: 'Woher jede Zahl auf dieser Seite kommt, und wie sie gerechnet ist.',
            zurueck: '← Startseite',
            abschnitte: [
                {
                    id: 'quellen', auf: true,
                    h: 'Woher die Zahlen kommen',
                    p: ['Die TCG-Ansichten nennen ihre Quelle im Ausweis über der Tabelle, Champions und ' +
                        'Pocket nur hier. Hier stehen alle vollständig.'],
                    src: [
                        ['🌐 Global · Online + Majors',
                         'Limitless Online (limitlesstcg.com) — gemeldete Online-Turniere und ' +
                         'Turniere vor Ort ab Regional-Größe.'],
                        ['🇯🇵 Japan · City League',
                         'limitlesstcg.com/jp — gemeldete City-League-Ergebnisse.'],
                        ['📦 Vergangene Formate',
                         'Limitless Labs — abgeschlossene Formate, Stand eingefroren.'],
                        ['Preise',
                         'Cardmarket. Verknüpft wird über Set und Kartennummer oder die ' +
                         'Cardmarket-Produkt-ID, nie über den Namen — Namen sind innerhalb ' +
                         'eines Sets nicht eindeutig.'],
                        ['Kartenbilder',
                         'Pokémon Company (play.pokemon.com) und Cardmarket.'],
                        ['Pokémon Champions',
                         'Roster und Basiswerte: otterlyclueless/pokemon-champions-data ' +
                         '(CC BY 4.0). Nutzungsdaten aus dem Spiel: championsbattledata.com. ' +
                         'Deutsche Namen: PokéAPI. Ergänzungen: Serebii, Smogon, op.gg, pokebase.app. ' +
                         'Icons und Statusregeln: PokéWiki, Statuswerte: Bisafans. Teams: VGCPastes, Victory Road und op.gg. ' +
                         'Teamerfolg und Beliebtheit: Pikalytics Team-Usage. Einzelne Korrekturen zum Regelsatz: gamewith.ai.'],
                        /* UI-173 (Hausi 04.12.2026): diese Hinweise standen im
                           Pokémon-Detail und gehoeren hierher. */
                        ['Champions · Nutzungsdaten',
                         'championsbattledata.com, Saison „Current“. Die Quelle nennt kein ' +
                         'Datum für ihre Zahlen — wann wir sie geholt haben, steht im Nutzung-Reiter.'],
                        ['Champions · Initiative-Stufen',
                         'Gerechnet auf dem meistgenutzten Build: ohne Item, mit Wahlschal ×1,5 ' +
                         'und mit Rückenwind ×2. Wahlschal und Rückenwind zusammen fehlen bewusst — ' +
                         'die Rundung dafür ist für Champions nicht belegt.'],
                        ['Champions · Pokémon GO',
                         'Verfügbarkeit: PokéWiki, pogoapi.net und LeekDuck zusammen, täglich abgeholt — ' +
                         'eine Art gilt als „in GO“, sobald eine der drei sie führt. Führt sie keine, ist ' +
                         'das kein Beleg, dass es sie in GO nicht gibt. Shinys: leekduck.com/shiny/pms.json, ' +
                         'Stand der letzten Abholung.'],
                        ['Pocket · Tier-Liste',
                         'play.limitlesstcg.com, Standardturniere für Pokémon TCG Pocket ab 16 Spielern ' +
                         'in den letzten 14 Tagen, täglich abgeholt. Anteil und Quote je Deck (W / (W + L + T)) ' +
                         'sind gezählt; die Stufe S–C ist unsere Regel über diese beiden Zahlen, keine ' +
                         'Einschätzung von Limitless. Der Scan-Code stammt aus der gespielten Liste mit ' +
                         'der besten Bilanz. Kartenkennungen und Set-Namen: flibustier/pokemon-tcg-pocket-database.'],
                        ['Masterclasses · aktuelle Daten',
                         'Die Zahlen im Block „Aktuelle Daten“ kommen aus unseren Turnierdaten (Online ' +
                         'und Majors), nachgezogen im Wochenlauf und im täglichen Limitless-Lauf. ' +
                         '„Mittel“ ist der Durchschnitt der Quoten mit mindestens 20 Matches. Der ' +
                         'Masterclass-Text selbst stammt vom jeweiligen Autor.'],
                    ],
                },
                /* ── 10.09.2026: die langen Erklaerungen sind umgezogen ──
                 *
                 * Sie standen bis dahin als Textwaende mitten in der
                 * Meta-Ansicht (Tier-Grundlage 9 Zeilen, Heatmap-Legende
                 * 6 + 5 Zeilen, Meta-Performance 7 Zeilen) und schoben
                 * die Zahlen nach unten. Jetzt stehen sie hinter dem
                 * Professor-Eich-Knopf neben der jeweiligen
                 * Ueberschrift (js/ds-abschnitt-info.js).
                 *
                 * WARUM SIE NICHT AUCH HIER STEHEN: sie enthalten
                 * Zahlen aus dem laufenden Datenstand. Eine Abschrift
                 * hier waere beim naechsten Scraperlauf falsch — und
                 * zwar unbemerkt, weil niemand zwei Stellen
                 * nachrechnet. Diese Seite sagt deshalb, WO sie stehen,
                 * und nicht, WAS dort steht. */
                {
                    id: 'erklaerungen', auf: false,
                    h: 'Wo die ausführlichen Erklärungen stehen',
                    p: ['Jede Auswertung der Meta-Ansicht trägt neben ihrer Überschrift ' +
                        'den Professor-Eich-Knopf. Dahinter stehen Beschreibung, Zahlen ' +
                        'und Legende genau dieser Auswertung. Die Ansicht selbst bleibt ' +
                        'dadurch kurz und zeigt die Zahlen, nicht den Beipackzettel.',
                        'Fünf Auswertungen sind das: Die meistgespielten Archetypen, ' +
                        'Matchups, Tier-Liste, Meta-Performance und Meistgespielte ' +
                        'Karten. Wo eine Auswertung nichts gemeldet hat, ' +
                        'steht auch kein Knopf — einer, der einen leeren Kasten öffnet, ' +
                        'wäre schlimmer als keiner.',
                        'Diese Texte stehen mit Absicht nicht hier abgeschrieben. Sie ' +
                        'nennen Zahlen aus dem laufenden Datenstand — Sätze der Bauart ' +
                        '„hier 365 von 3.644 Listen“. Eine Kopie an dieser Stelle wäre ' +
                        'beim nächsten Datenlauf falsch, und die falsche Fassung stünde ' +
                        'ausgerechnet dort, wo niemand sie nachrechnet. Der Text bleibt ' +
                        'deshalb da, wo die Zahlen entstehen; nur angezeigt wird er ' +
                        'woanders.'],
                },
                {
                    id: 'umfang', auf: false,
                    h: 'Worauf die Zahlen beruhen',
                    /* BEFUND DER ABNAHME (02.09.2026): der Satz endete auf
                       "Beide Nenner stehen hier." — und direkt darunter
                       stand der Leerzustand "Der Umfang steht erst zur
                       Verfuegung, wenn die Meta-Ansicht in dieser
                       Sitzung einmal geladen wurde." Wer diese Seite
                       oeffnet, ohne vorher auf der Meta-Ansicht gewesen
                       zu sein — also der Regelfall — las beides
                       nacheinander. Der Leerzustand selbst ist gut; der
                       Satz davor machte ihn zum Widerspruch. Jetzt
                       verspricht der Satz nichts, was der Abschnitt
                       vielleicht nicht halten kann. */
                    p: ['Die Meta-Ansicht zählt zweimal unabhängig voneinander — beide Male ' +
                        'aus den Limitless-Online-Turnieren: einmal die gemeldeten Decklisten, ' +
                        'wie Limitless sie auf seiner Deck-Übersicht ausweist, einmal die ' +
                        'gewichteten Listen, die wir selbst aus den Endständen der einzelnen ' +
                        'Turniere zählen.'],
                    umfang: true,
                    leer: 'Der Umfang steht erst zur Verfügung, wenn die Meta-Ansicht in ' +
                          'dieser Sitzung einmal geladen wurde. Geschätzt wird hier nichts.',
                },
                {
                    id: 'begriffe', auf: false,
                    h: 'Was die Begriffe heißen',
                    dl: [
                        ['Share',
                         'Wie oft ein Deck gespielt wurde, gemessen an allen gewichteten ' +
                         'Listen im Zeitfenster.'],
                        ['Gewichtete Liste',
                         'Ein Turnierstart, gewichtet nach Größe des Turniers. Ein Regional ' +
                         'zählt mehr als ein Online-Cup mit 20 Leuten.'],
                        ['Top-8-Conversion',
                         'Wie oft ein Deck aus diesen Listen in die Top 8 kam.'],
                        ['„…-mal so oft wie der Schnitt“',
                         'Die Top-8-Conversion des Decks im Vergleich zu der eines ' +
                         'durchschnittlichen Decks mit erkanntem Archetyp. Der ' +
                         'Vergleichswert ist geglättet, die Quote daneben ist roh — bei ' +
                         'kleinen Stichproben gehen beide Zahlen deshalb auseinander.'],
                        // FALSCH BIS ZUM 01.09.2026. Hier stand: "Unentschieden
                        // halb gezählt", also (S + 0,5·U) / Partien. Das ist
                        // genau die vierte, erfundene Konvention, die
                        // js/win-rate-konvention.js am 20.08. entfernt hat und
                        // ausdrücklich NICHT aufführt ("wer sie braucht, soll
                        // erklären, warum").
                        //
                        // Die Stelle, die den bekanntesten Widerspruch der Seite
                        // auflösen soll, beschrieb ihn also selbst — mit einer
                        // Formel, die keine einzige angezeigte Zahl benutzt.
                        // Nachgemessen über limitless_online_decks.csv (134
                        // Zeilen): die angezeigte Quote weicht von S/(S+N+U) um
                        // 0,003 pp ab, von der Glossarformel um 0,49 pp im
                        // Median und 8,33 pp im Maximum.
                        //
                        // Der Beleg, den der Betreiber am 01.09. geschickt hat,
                        // steht jetzt als Rechnung dabei: Limitless zeigt für
                        // Mega Excadrill die Bilanz 6430-6666-110 und daneben
                        // 48,69 %. 6430 / 13.206 = 48,69. Unentschieden stehen
                        // im Nenner, nicht als halber Sieg im Zähler.
                        ['{quote} ({formel})',
                         'Dieselbe Zahl wie bei Limitless. Online: gewonnene Matches ' +
                         'durch alle gespielten, Ties zählen als Match mit. Beispiel: ' +
                         '6.430 Wins, 6.666 Losses und 110 Ties ergeben ' +
                         '6.430 / 13.206 = 48,7 %. Majors (Limitless Labs): ein Win zählt ' +
                         '3 Punkte, ein Tie 1, geteilt durch 3 Punkte je Match. Weil auf ' +
                         'Majors viel mehr Ties gespielt werden, liegt eine ausgeglichene ' +
                         'Bilanz dort unter 50 %.'],
                        ['Siegchance (Schätzung)',
                         'Nur im Meta Call: Major- und Online-Ergebnisse eines Matchups ' +
                         'gemischt (80 zu 20), ohne Ties. Damit rechnet die Simulation; ' +
                         'bei Limitless steht diese Zahl nirgends.'],
                        ['Tier',
                         'Gruppierung nach Share und Erfolg. Die Schwellen stehen in der ' +
                         'Tier-Liste selbst.'],
                        // Am 31.08.2026 von der Startseite hierher gezogen:
                        // dort standen sie als Erklaersaetze mitten zwischen
                        // den Zahlen, an der Stelle, an der jemand gerade
                        // eine Entscheidung trifft.
                        ['Unser Pick',
                         'Das Deck, das die Empfehlung für das nächste Turnier ausgibt. ' +
                         'Es ist der Vorschlag mit der besten Day-2-Aussicht im aktuellen ' +
                         'Meta — keine Zusage, sondern die beste Wette, die die Daten hergeben.'],
                        ['„schafft Day 2“',
                         'Wie oft ein Spieler mit diesem Deck über den ersten Tag hinauskommt, ' +
                         'gerechnet über die ausgewerteten Majors. Daneben steht ' +
                         'derselbe Wert für ein beliebiges Deck — ohne diesen Vergleich sagt ' +
                         'die Zahl nichts.'],
                        ['„Day-2-Conversion bisher“',
                         'Der tatsächlich beobachtete Wert dieses Decks, geschrumpft: Decks mit ' +
                         'wenigen Spielern werden Richtung Durchschnitt korrigiert. Deshalb ' +
                         'weicht er von der Aussicht daneben ab.'],
                        ['„min. 30 pro Deck“',
                         'Ein Deck taucht in der Auswertung erst auf, wenn mindestens so viele ' +
                         'Spieler es gespielt haben. Darunter ist die Quote Rauschen. Die ' +
                         'Schwelle hängt am Format und steht deshalb bei der Empfehlung selbst.'],
                        ['„% vom Meta sind neu“',
                         'Der Anteil des Metas, für den es noch keine Daten vor Ort gibt — ' +
                         'meist frisch gebaute Decks aus dem Online-Fenster. Gegen sie ist der ' +
                         'Pick ungetestet, weil sie in keinem ausgewerteten Turnier vorkamen.'],
                    ],
                },
                {
                    id: 'zuverlaessig', auf: false,
                    h: 'Wie zuverlässig das ist',
                    p: ['Decks mit wenigen Spielern werden Richtung Durchschnitt korrigiert. ' +
                        'Ohne das stünde ein Deck mit sechs Spielern und einem Glückstreffer ' +
                        'auf Rang 1.',
                        'Unterhalb einer Mindestzahl ausgewerteter Spieler taucht ein Deck ' +
                        'gar nicht erst auf. Wie hoch die Grenze im laufenden Format ' +
                        'liegt, steht bei der Empfehlung selbst — sie hängt am Format.',
                        'Eine Empfehlung ist keine Zusage. Auch das jeweils stärkste Deck ' +
                        'verfehlt in vielen Turnieren Day 2 — das liegt am Format, nicht an ' +
                        'der Rechnung.',
                        'Neue Decks, die es zum Zeitpunkt der ausgewerteten Turniere noch ' +
                        'nicht gab, stecken in keiner dieser Zahlen. Wie sich eine Empfehlung ' +
                        'gegen sie schlägt, weiß die Rechnung nicht — dafür ist der Meta Call da.'],
                },
                {
                    id: 'trennung', auf: false,
                    h: 'Was getrennt bleibt',
                    p: ['Japan, Global und Past werden getrennt geführt und nie miteinander ' +
                        'gemischt. Es sind verschiedene Kartenpools, verschiedene Metas ' +
                        'und verschiedene Zeiträume; eine gemeinsame Zahl daraus wäre keine.',
                        'Jede Ansicht sagt im Ausweis, in welchem dieser drei Räume sie steht.'],
                },
                {
                    id: 'stand', auf: false,
                    h: 'Wie aktuell das ist',
                    p: ['Jede Ansicht trägt ihren eigenen Stand im Ausweis — das Datum der ' +
                        'jüngsten ausgewerteten Änderung, nicht das des Seitenaufrufs.',
                        'Fehlt eine Angabe, bleibt sie weg. Eine erfundene Zahl wäre schlimmer ' +
                        'als eine fehlende. Dasselbe gilt für Lücken in den Daten: sie werden ' +
                        'benannt, nicht geschätzt.'],
                },
                {
                    id: 'luecken', auf: false, abdeckung: true,
                    h: 'Was fehlt',
                    p: ['Nicht jedes vergangene Format hat dieselben Daten. Die Tabelle wird beim ' +
                        'Öffnen aus den Verzeichnissen der Daten gelesen, mit deren Stand — ' +
                        'nicht von Hand gepflegt.',
                        'Zwei Grundmengen bei Majors: Die Spielerzahl kommt von der Turnierseite und ' +
                        'zählt alle Spieler. Kartenanalysen und Deckanteile in „Vergangene Formate“ ' +
                        'rechnen nur mit den veröffentlichten Decklisten. Beide Zahlen stimmen, ' +
                        'beschreiben aber nicht dieselbe Menge — deshalb können Spielerzahl und ' +
                        'Listenzahl eines Turniers voneinander abweichen.'],
                    leer: 'Die Verzeichnisse ließen sich gerade nicht laden — ohne sie steht hier keine Tabelle.',
                },
                {
                    id: 'rechtliches', auf: false,
                    h: 'Rechtliches',
                    p: ['Diese Seite ist ein privates Projekt und steht in keiner Verbindung ' +
                        'zu The Pokémon Company, Nintendo, Creatures oder Game Freak. ' +
                        'Pokémon und alle zugehörigen Namen und Bilder sind Marken ihrer ' +
                        'jeweiligen Inhaber.',
                        'Kartenbilder und Preise gehören den oben genannten Quellen und werden ' +
                        'hier nur dargestellt, nicht angeboten.'],
                },
            ],
        },
        en: {
            titel: 'Sources & Method',
            unter: 'Where every number on this site comes from, and how it is calculated.',
            zurueck: '← Home',
            abschnitte: [
                {
                    id: 'quellen', auf: true,
                    h: 'Where the numbers come from',
                    p: ['The TCG views name their source in the badge above the table, Champions and ' +
                        'Pocket only here. Here they are all in full.'],
                    src: [
                        ['🌐 Global · Online + Majors',
                         'Limitless Online (limitlesstcg.com) — reported online tournaments ' +
                         'and in-person events from regional size upwards.'],
                        ['🇯🇵 Japan · City League',
                         'limitlesstcg.com/jp — reported City League results.'],
                        ['📦 Past formats',
                         'Limitless Labs — completed formats, frozen as they ended.'],
                        ['Prices',
                         'Cardmarket. Joined on set and card number or the Cardmarket product ' +
                         'ID, never on the name — names are not unique within a set.'],
                        ['Card images',
                         'The Pokémon Company (play.pokemon.com) and Cardmarket.'],
                        ['Pokémon Champions',
                         'Roster and base stats: otterlyclueless/pokemon-champions-data ' +
                         '(CC BY 4.0). In-game usage: championsbattledata.com. German names: ' +
                         'PokéAPI. Supplements: Serebii, Smogon, op.gg, pokebase.app. ' +
                         'Icons and status rules: PokéWiki, status values: Bisafans. Teams: VGCPastes, Victory Road and op.gg. ' +
                         'Team success and popularity: Pikalytics Team-Usage. Single rule-set corrections: gamewith.ai.'],
                        ['Champions · usage data',
                         'championsbattledata.com, season "Current". The source gives no date ' +
                         'for its numbers — when we fetched them is shown in the Usage tab.'],
                        ['Champions · speed tiers',
                         'Computed on the most-used build: no item, Choice Scarf ×1.5 and ' +
                         'Tailwind ×2. Scarf and Tailwind combined is left out on purpose — ' +
                         'the rounding for that is not established for Champions.'],
                        ['Champions · Pokémon GO',
                         'Availability: PokéWiki, pogoapi.net and LeekDuck combined, fetched daily — ' +
                         'a species counts as "in GO" as soon as one of the three lists it. If none does, ' +
                         'that is no proof that it is missing from GO. Shinies: leekduck.com/shiny/pms.json, ' +
                         'as of the last fetch.'],
                        ['Pocket · Tier list',
                         'play.limitlesstcg.com, Pokémon TCG Pocket standard tournaments with 16+ ' +
                         'players in the last 14 days, fetched daily. Share and rate per deck (W / (W + L + T)) ' +
                         'are counted; the tier S–C is our rule over those two numbers, not a Limitless ' +
                         'rating. The scan code comes from the played list with the best record. ' +
                         'Card IDs and set names: flibustier/pokemon-tcg-pocket-database.'],
                        ['Masterclasses · current data',
                         'The figures in the "Current data" block come from our tournament data (online ' +
                         'and Majors), refreshed in the weekly run and the daily Limitless run. "Average" ' +
                         'is the mean of the rates with at least 20 matches. The masterclass text ' +
                         'itself is by its author.'],
                    ],
                },
                {
                    id: 'erklaerungen', auf: false,
                    h: 'Where the detailed explanations live',
                    p: ['Every view in the meta section carries the Professor Oak button ' +
                        'next to its heading. Behind it stand the description, figures and ' +
                        'legend of exactly that view. That is what keeps the view itself ' +
                        'short — it shows the numbers, not the leaflet.',
                        'Five views have one: Most played archetypes, Matchups, ' +
                        'Tier list, Meta performance and Most played cards. ' +
                        'Where a view has reported nothing, there is no ' +
                        'button either — one that opens an empty box would be worse ' +
                        'than none.',
                        'These texts are deliberately not copied out here. They quote ' +
                        'figures from the running data — sentences of the kind “365 of ' +
                        '3,644 lists here”. A copy in this place would be ' +
                        'wrong after the next data run, and the wrong version would sit ' +
                        'precisely where ' +
                        'nobody checks it. The text therefore stays where the figures are ' +
                        'produced; only where it is shown has changed.'],
                },
                {
                    id: 'umfang', auf: false,
                    h: 'What the numbers rest on',
                    p: ['The meta view counts twice, independently — both times from the ' +
                        'Limitless online tournaments: once the reported decklists as Limitless ' +
                        'lists them on its deck breakdown, once the weighted entries we count ' +
                        'ourselves from the standings of each event.'],
                    umfang: true,
                    leer: 'The scope becomes available once the meta view has loaded in this ' +
                          'session. Nothing here is estimated.',
                },
                {
                    id: 'begriffe', auf: false,
                    h: 'What the terms mean',
                    dl: [
                        ['Share',
                         'How often a deck was played, measured against all weighted entries ' +
                         'in the window.'],
                        ['Weighted entry',
                         'One tournament entry, weighted by the size of the event. A regional ' +
                         'counts for more than a 20-player online cup.'],
                        ['Top-8 rate',
                         'How often a deck reached the top 8 out of those entries.'],
                        ['“…× as often as average”',
                         'The deck’s top-8 rate compared to that of an average deck with a ' +
                         'recognised archetype. The comparison value is smoothed, the rate ' +
                         'beside it is raw — on small samples the two diverge.'],
                        /* BEFUND DER ABNAHME (02.09.2026): hier stand "ties
                           counted as half" — genau die Variante, die
                           js/win-rate-konvention.js als die ERFUNDENE
                           vierte fuehrt und ausdruecklich nicht
                           auffuehrt ("wer sie braucht, soll erklaeren,
                           warum"; Medianabweichung 2,38 Punkte, maximal
                           12,5). Die deutsche Fassung daneben sagte das
                           Gegenteil und rechnete es vor. Zwei Sprachen,
                           zwei Definitionen derselben Groesse — und die
                           englische beschrieb eine Rechnung, die das
                           Haus verworfen hat. Jetzt woertlich dieselbe
                           Aussage samt Beleg. */
                        ['{quote} ({formel})',
                         'The same number Limitless shows. Online: matches won divided by all ' +
                         'matches played, ties count as a match. Example: 6,430 wins, 6,666 ' +
                         'losses and 110 ties give 6,430 / 13,206 = 48.7 %. Majors (Limitless ' +
                         'Labs): a win counts 3 points, a tie 1, divided by 3 points per match. ' +
                         'Majors draw far more often, so an even record sits below 50 % there.'],
                        ['Win chance (estimate)',
                         'Meta Call only: major and online results of a matchup blended (80 to ' +
                         '20), ties left out. The simulation runs on it; Limitless does not ' +
                         'show this number anywhere.'],
                        ['Tier',
                         'Grouping by share and success. The thresholds are stated in the ' +
                         'tier list itself.'],
                        ['Our pick',
                         'The deck the recommendation puts forward for the next event. It is ' +
                         'the best Day 2 prospect in the current field — not a promise, but the ' +
                         'best bet the data supports.'],
                        ['“makes Day 2”',
                         'How often a player with this deck gets past day one, across the ' +
                         'evaluated in-person tournaments. Next to it stands the same value for ' +
                         'an arbitrary deck — without that comparison the number says nothing.'],
                        ['“Day 2 rate so far”',
                         'The value actually observed for this deck, shrunk: decks with few ' +
                         'players are pulled towards the average. That is why it differs from ' +
                         'the prospect beside it.'],
                        ['“min. 30 per deck”',
                         'A deck only enters the evaluation once at least that many players ran ' +
                         'it. Below that the rate is noise. The threshold depends on the format ' +
                         'and therefore stands with the recommendation itself.'],
                        ['“% of the meta is new”',
                         'The share of the field with no in-person data yet — mostly freshly ' +
                         'built decks from the online window. The pick is untested against them ' +
                         'because they appeared in none of the evaluated tournaments.'],
                    ],
                },
                {
                    id: 'zuverlaessig', auf: false,
                    h: 'How reliable this is',
                    p: ['Decks with few players are pulled towards the average. Without that, ' +
                        'a deck with six players and one lucky run would rank first.',
                        'Below a minimum number of evaluated players a deck is not listed at ' +
                        'all. The threshold for the current format is stated at the ' +
                        'recommendation itself — it depends on the format.',
                        'A recommendation is not a promise. Even the strongest deck misses ' +
                        'Day 2 at many tournaments — that is the format, not the maths.',
                        'New decks that did not exist at the tournaments evaluated are in none ' +
                        'of these numbers. How a recommendation fares against them is not ' +
                        'something this calculation knows — that is what the Meta Call is for.'],
                },
                {
                    id: 'trennung', auf: false,
                    h: 'What is kept apart',
                    p: ['Japan, Global and Past are kept separate and never mixed. They are ' +
                        'different card pools, different player fields and different periods; ' +
                        'a shared number would not be one.',
                        'Every view states in its badge which of the three spaces it sits in.'],
                },
                {
                    id: 'stand', auf: false,
                    h: 'How current this is',
                    p: ['Every view carries its own timestamp in the badge — the date of the ' +
                        'most recent evaluated change, not of your page load.',
                        'If a figure is unknown it is left out. An invented number would be ' +
                        'worse than a missing one. The same goes for gaps in the data: they ' +
                        'are named, not estimated.'],
                },
                {
                    id: 'luecken', auf: false, abdeckung: true,
                    h: 'What is missing',
                    p: ['Not every past format has the same data. The table is read from the data ' +
                        'directories when opened, with their timestamp — not maintained by hand.',
                        'Two bases at Majors: the field size comes from the tournament page and ' +
                        'counts every player. Card analyses and deck shares in "Past formats" only ' +
                        'use the published decklists. Both numbers are right but describe ' +
                        'different sets — so a tournament\'s field size and list count can differ.'],
                    leer: 'The data directories could not be loaded just now — without them there is no table here.',
                },
                {
                    id: 'rechtliches', auf: false,
                    h: 'Legal',
                    p: ['This site is a private project and is not affiliated with The Pokémon ' +
                        'Company, Nintendo, Creatures or Game Freak. Pokémon and all related ' +
                        'names and images are trademarks of their respective owners.',
                        'Card images and prices belong to the sources named above and are ' +
                        'displayed here, not offered for sale.'],
                },
            ],
        },
    };

    function absatz(t) { return '<p class="qu-p">' + esc(t) + '</p>'; }

    function abschnittHtml(a) {
        var teile = [];
        (a.p || []).forEach(function (t) { teile.push(absatz(t)); });
        /* Der einzige Abschnitt mit lebenden Zahlen. Sie kommen aus
           js/ds-datenumfang.js, gerechnet von js/app-tier-meta.js —
           hier wird nichts nachgerechnet, damit es keine zweite
           Wahrheit fuer dieselbe Groesse gibt. Fehlt der Umfang, steht
           das da; eine Naeherung waere schlimmer als eine Luecke. */
        if (a.umfang) {
            var zeilen = (window.DsDatenumfang
                && typeof window.DsDatenumfang.saetze === 'function')
                ? window.DsDatenumfang.saetze(de()) : [];
            if (zeilen.length) {
                teile.push('<ul class="qu-umfang">' + zeilen.map(function (z) {
                    return '<li>' + esc(z) + '</li>';
                }).join('') + '</ul>');
            } else if (a.leer) {
                teile.push('<p class="qu-p qu-leer">' + esc(a.leer) + '</p>');
            }
        }
        if (a.abdeckung) {
            teile.push('<div class="qu-abdeckung" id="quAbdeckung" data-leer="' + esc(a.leer || '') + '">'
                + '<p class="qu-p qu-leer">' + esc(de() ? 'Wird geladen …' : 'Loading …') + '</p></div>');
        }
        if (a.src && a.src.length) {
            teile.push('<dl class="qu-src">' + a.src.map(function (z) {
                return '<dt>' + esc(z[0]) + '</dt><dd>' + esc(z[1]) + '</dd>';
            }).join('') + '</dl>');
        }
        if (a.dl && a.dl.length) {
            /* {quote}/{formel} werden ERST HIER gefuellt — siehe den Block
               bei QU_GLOSSAR_KONVENTION. Im Inhalt steht kein Name. */
            teile.push('<dl class="qu-dl">' + a.dl.map(function (z) {
                return '<dt>' + esc(mitQuote(z[0], QU_GLOSSAR_KONVENTION))
                     + '</dt><dd>' + esc(mitQuote(z[1], QU_GLOSSAR_KONVENTION)) + '</dd>';
            }).join('') + '</dl>');
        }
        return '<details class="qu-sec" id="qu-' + esc(a.id) + '"' + (a.auf ? ' open' : '') + '>' +
               '<summary class="qu-sum">' + esc(a.h) + '</summary>' +
               '<div class="qu-body">' + teile.join('') + '</div>' +
               '</details>';
    }

    /* DA-38 / DA-39 (Hausi 07.10.2026: Datenluecken nur hier, in
       „Quellen & Methodik"). Gelesen werden die drei Verzeichnisse, die
       auch die Ansichten selbst lesen — keine zweite, von Hand gefuehrte
       Liste. Zeilen = Formate aus tournament_cards_manifest.json;
       Spalten = gibt es Major-Decklisten / Matchups je Turnier.
       Fehlt ein Verzeichnis, steht der Leertext da: geraten wird nicht. */
    var ABDECKUNG_DATEIEN = {
        formate: 'data/tournament_cards_manifest.json',
        major: 'data/labs_tournament_decks_verzeichnis.json',
        matchups: 'data/labs_matchups_je_turnier_verzeichnis.json',
    };
    function abdeckungZeilen(formate, major, matchups) {
        var hatMajor = new Set((major && major.meta_keys) || []);
        var hatMu = new Set((matchups && matchups.meta_keys) || []);
        return ((formate && formate.meta_keys) || []).slice().sort().reverse().map(function (k) {
            return { format: k, major: hatMajor.has(k), matchups: hatMu.has(k) };
        });
    }
    function abdeckungHtml(zeilen, stand) {
        var d = de();
        var ja = d ? 'ja' : 'yes', nein = d ? 'fehlt' : 'missing';
        var zelle = function (b) {
            return '<td class="qu-abd-' + (b ? 'ja' : 'nein') + '">' + (b ? ja : nein) + '</td>';
        };
        var fehltMajor = zeilen.filter(function (z) { return !z.major; }).length;
        var fehltMu = zeilen.filter(function (z) { return !z.matchups; }).length;
        return '<p class="qu-p">' + esc(d
                ? ('Stand der Verzeichnisse: ' + stand + '. Von ' + zeilen.length + ' Formaten fehlen bei '
                   + fehltMajor + ' die Major-Decklisten und bei ' + fehltMu + ' die Matchups je Turnier.')
                : ('Directory timestamp: ' + stand + '. Of ' + zeilen.length + ' formats, '
                   + fehltMajor + ' have no Major decklists and ' + fehltMu + ' no per-tournament matchups.'))
            + '</p>'
            + '<div class="qu-abd-scroll"><table class="qu-abd">'
            + '<thead><tr><th scope="col">' + (d ? 'Format' : 'Format') + '</th>'
            + '<th scope="col">' + (d ? 'Major-Decklisten' : 'Major decklists') + '</th>'
            + '<th scope="col">' + (d ? 'Matchups je Turnier' : 'Matchups per tournament') + '</th></tr></thead><tbody>'
            + zeilen.map(function (z) {
                return '<tr><th scope="row">' + esc(z.format) + '</th>' + zelle(z.major) + zelle(z.matchups) + '</tr>';
            }).join('')
            + '</tbody></table></div>';
    }
    function standText(isoListe) {
        var t = isoListe.filter(Boolean).sort()[0];
        if (!t) return de() ? 'unbekannt' : 'unknown';
        var m = /^(\d{4})-(\d{2})-(\d{2})/.exec(String(t));
        return m ? (de() ? m[3] + '.' + m[2] + '.' + m[1] : m[1] + '-' + m[2] + '-' + m[3]) : String(t);
    }
    function abdeckungFuellen() {
        var ziel = document.getElementById('quAbdeckung');
        if (!ziel || typeof fetch !== 'function') return;
        var holen = function (pfad) {
            return fetch(pfad, { cache: 'no-store' }).then(function (r) {
                if (!r.ok) throw new Error(pfad + ' ' + r.status);
                return r.json();
            });
        };
        Promise.all([holen(ABDECKUNG_DATEIEN.formate), holen(ABDECKUNG_DATEIEN.major),
                     holen(ABDECKUNG_DATEIEN.matchups)]).then(function (a) {
            var el = document.getElementById('quAbdeckung');
            if (!el) return;
            var zeilen = abdeckungZeilen(a[0], a[1], a[2]);
            if (!zeilen.length) throw new Error('keine Formate');
            el.innerHTML = abdeckungHtml(zeilen, standText([a[0].generated, a[1].stand, a[2].stand]));
        }).catch(function () {
            var el = document.getElementById('quAbdeckung');
            if (el) el.innerHTML = '<p class="qu-p qu-leer">' + esc(el.getAttribute('data-leer') || '') + '</p>';
        });
    }

    function render() {
        var host = document.getElementById('quellenHost');
        if (!host) return false;
        var c = INHALT[de() ? 'de' : 'en'];
        host.innerHTML =
            '<p class="qu-lead">' + esc(c.unter) + '</p>' +
            c.abschnitte.map(abschnittHtml).join('');
        abdeckungFuellen();
        // Ueberschrift und Rueckweg liegen im HTML und werden hier
        // mitgezogen, damit ein Sprachwechsel nicht die halbe Seite
        // umstellt und die andere Haelfte stehen laesst.
        var h = document.getElementById('quellenTitel');
        if (h) h.textContent = c.titel;
        var b = document.getElementById('quellenZurueck');
        if (b) b.textContent = c.zurueck;
        return true;
    }

    // Ein Anker wie #quellen-begriffe soll den Abschnitt aufklappen und
    // anspringen — sonst zeigt ein Verweis von der Seite auf eine
    // zugeklappte Zeile.
    function oeffne(id) {
        render();
        if (!id) return;
        var el = document.getElementById('qu-' + id);
        if (!el) return;
        el.open = true;
        try { el.scrollIntoView({ block: 'start', behavior: (window.scrollVerhalten ? window.scrollVerhalten() : 'smooth') }); } catch (e) {
            el.scrollIntoView();
        }
    }

    document.addEventListener('languageChanged', function () {
        var host = document.getElementById('quellenHost');
        // Nur neu zeichnen, wenn die Seite ueberhaupt schon gezeichnet
        // wurde — sonst baut ein Sprachwechsel auf einer anderen Seite
        // still Inhalt in einen verborgenen Reiter.
        if (host && host.children.length) render();
    });

    /* 07.09.2026 — die Abschnittskennungen als einzige Quelle.
     *
     * BEFUND: `#quellen-umfang` bewirkte nichts. Der Abschnitt "Umfang"
     * bekam am 02.09.2026 die Kennung `umfang` und damit im Markup
     * `id="qu-umfang"`; die Weissliste der erlaubten Anker in
     * js/inline-init.js war aber eine von Hand gefuehrte Zweitschrift
     * dieser Liste und wurde nicht mitgezogen. Nachgemessen: die sechs
     * aelteren Anker klappten ihren Abschnitt auf, der siebte wechselte
     * nicht einmal den Reiter.
     *
     * Zwei Listen, die dasselbe behaupten, laufen auseinander. Deshalb
     * gibt es nur noch eine: diese hier, aus dem Inhalt gelesen. */
    function ids() {
        var c = INHALT[de() ? 'de' : 'en'];
        return (c && c.abschnitte ? c.abschnitte : []).map(function (a) { return a.id; });
    }

    window.Quellen = { render: render, open: oeffne, ids: ids,
        _abdeckungZeilen: abdeckungZeilen, _abdeckungHtml: abdeckungHtml };
})();
