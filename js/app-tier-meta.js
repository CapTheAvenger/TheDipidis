// app-tier-meta.js — extracted from app.js
// Part of Hausi's Pokemon TCG Analysis

        // ============================================================================

        /**
         * Formula: (share * 2) + ((winRate - 50) * 3), normalized to 0-100
         * If winRate doesn't exist, use only share
         */
        /* Deutsche Zahlen tragen ein Komma.
         *
         * BEFUND (Schlussabnahme 30.08.2026): die Heldenkachel schrieb
         * "Ø Rang 14.0", waehrend die Tabelle darunter "14,83" setzte.
         * Zwei Zahlen derselben Ansicht, zwei Konventionen. */
        function _dezimal(wert) {
            const roh = String(wert == null ? '' : wert);
            if (typeof getLang === 'function' && getLang() === 'en') return roh;
            return /^-?\d+\.\d+$/.test(roh) ? roh.replace('.', ',') : roh;
        }

        /* ── WIE DIE QUOTEN DIESER ANSICHT HEISSEN (08.09.2026) ──────────
         *
         * ANORDNUNG DES BETREIBERS: „Win-Raten ueberall in der
         * Limitless-Bezeichnung ‚Win %‘ — keine eigenen Begriffe."
         * Der Name „Win %" gehoert dabei AUSSCHLIESSLICH der Konvention
         * MATCHPUNKTE (3S+U)/(3·Partien): so nennt Limitless diese eine
         * Spalte, und js/win-rate-konvention.js haelt ihn dafuer frei.
         *
         * KEINE ZAHL DIESER DATEI IST MATCHPUNKTE. Nachgemessen am
         * 08.09.2026 an den Dateien selbst:
         *
         *   Heldenkacheln, Tier-Kacheln und die Spalte der
         *   Meta-Performance lesen new_winrate aus
         *   data/limitless_online_decks_comparison.csv. Gegen die Bilanz
         *   derselben Decks in data/limitless_online_decks.csv gerechnet
         *   trifft S/(S+N+U) 135 der 136 Zeilen auf 0,011 Punkte genau
         *   (mittlere Abweichung 0,0032); S/(S+N) liegt im Mittel 0,43
         *   und die Matchpunkte 0,33 Punkte daneben und treffen je nur
         *   45 Zeilen. Die eine Ausnahme ist Wailord — ein bekannter
         *   Datenfehler der Quelle, in js/win-rate-konvention.js belegt.
         *   Also MIT_UNENTSCHIEDEN.
         *
         *   Die Labs-Plakette (🏆) zeigt ent.winPct, und das ist oben in
         *   dieser Datei als wins / (wins + losses + ties) gerechnet —
         *   ebenfalls MIT_UNENTSCHIEDEN. Die Matchpunktquote derselben
         *   Zeilen steht daneben im Hinweis und heisst dort „Win %".
         *
         * Der Name wird deshalb zur Laufzeit geholt und nirgends
         * abgeschrieben — auch weil in dieser Datei kein deutsches Wort
         * fuer die Quote stehen darf (tests/unit/test-sprache-win-rate.js). */
        function tierQuotenName(id) {
            const K = (typeof window !== 'undefined') ? window.WinRateKonvention : null;
            const kurz = (K && typeof K.kurz === 'function') ? K.kurz(id) : '';
            return kurz || tierQuotenFormel(id) || String(id);
        }

        function tierQuotenFormel(id) {
            const K = (typeof window !== 'undefined') ? window.WinRateKonvention : null;
            const k = (K && typeof K.hol === 'function') ? K.hol(id) : null;
            return k ? k.formel : '';
        }

        /** {quote} und {formel} in einem Uebersetzungswert fuellen. */
        function tierMitQuote(text, id) {
            return String(text == null ? '' : text)
                .replace(/\{quote\}/g, tierQuotenName(id))
                .replace(/\{formel\}/g, tierQuotenFormel(id));
        }

        /* Was eine Plakette mit der Kurzform „WR" tragen MUSS, damit die
           Kurzform keine zweite Bezeichnung ist: voller Name und Formel. */
        function tierQuotenHinweis(id) {
            const K = (typeof window !== 'undefined') ? window.WinRateKonvention : null;
            const lang = (K && typeof K.hinweis === 'function') ? K.hinweis(id) : '';
            const name = tierQuotenName(id);
            return lang ? (name + ' — ' + lang) : (name + ' ' + tierQuotenFormel(id));
        }

        function calculatePowerScore(share, winRate = null) {
            let score = 0;

            if (winRate !== null && !isNaN(winRate)) {
                // Full formula with winrate
                score = (share * 2) + ((winRate - 50) * 3);
            } else {
                score = share * 5; // Boost share influence when no winrate
            }

            // Normalize to 0-100 scale
            score = Math.max(0, Math.min(100, score));
            return Math.round(score);
        }

        /**
         * Composite tier score for the Current Meta tier list.
         *
         * Pre-fix the tier list sorted by online-play share alone — that
         * landed Mega Greninja (6 % share, 44 % WR) in Tier 1 just
         * because it was popular. This score blends three signals:
         *
         *   1. Online play share, capped                    — popularity
         *   2. Online winrate, Bayesian-shrunk to handle      — quality, with
         *      small samples                                    small-N protection
         *   3. Labs tournament performance, when the meta's   — strongest signal
         *      labs CSV is loaded: aggregate WR + Day-2 conv    when available
         *
         * JEDE Zahl dieser drei Bestandteile steht in TIER_SCORE unten und
         * NUR dort — dieser Kommentar nennt keine mehr. Bis zum 07.09.2026
         * stand hier "prior: 30 games at 50 % WR" neben einem Code, der mit
         * 50 rechnete; genau davor schuetzt eine einzige Quelle.
         *
         * Die Bayes-Glaettung zieht kleine Stichproben zum Vorwert: ein
         * Deck mit 5 Partien und 100 % Win % faellt auf gut 54 % statt auf
         * 100 zu bleiben — die andere Haelfte der Beschwerde ("ein Deck was
         * nur 5x zu nem Turnier geht und alle gewinnt … ist ja kein Tier
         * 1"). Das Mindestlisten-Tor weiter unten schliesst duenne Decks
         * ohnehin aus Tier 1-3 aus; die Glaettung verhindert nur, dass eine
         * Ausreisserquote die Reihenfolge verzerrt.
         *
         * Labs branch is opt-in: pass `labsByName = null` (or a deck not in
         * the dict / below TIER_SCORE.LABS_MIN_PARTIEN games) and the score
         * collapses to share + adjusted-WR. Same caller path for both.
         *
         * `new_count` ist die LISTENzahl des Archetyps (BEFUND B1), nicht
         * seine Partienzahl; `labsByName[].games` dagegen sind echte
         * Partien aus der Turnierdatei.
         *
         * @param {{share:number, winrate:number, new_count:number, archetype:string}} deck
         * @param {Object<string,{games:number,winPct:number,day2Conv:number,players:number}>|null} labsByName
         * @returns {{score:number, adjWR:number, labsHit:boolean,
         *            shareComp:number, wrComp:number, labsComp:number}}
         */
        /**
         * Die Stellschrauben von computeTierScore() an EINER Stelle.
         *
         * BEFUND B2 (07.09.2026): sie standen zweimal da — einmal als
         * Literal in der Rechnung, einmal als Literal im Aufruf von
         * cmTierGrundlageZeile(). 11 der 17 Zahlen im Erklaersatz waren
         * abgeschrieben statt durchgereicht; vier Mutationen
         * (PRIOR_LISTEN 50 -> 80, Anteilsdeckel 15 -> 25, Labs-Schwelle
         * 15 -> 40, die Literale an der Aufrufstelle) liefen gruen durch,
         * und die Seite haette danach Schwellen genannt, mit denen nicht
         * gerechnet wird. Jetzt gibt es die Zahl nur einmal: hier.
         *
         * Object.freeze ist kein Schmuck — es macht aus "bitte nicht
         * ueberschreiben" eine Zusicherung, die tests/unit/
         * test-cm-tier-grundlage.js ausfuehrt.
         */
        const TIER_SCORE = Object.freeze({
            /* Bayes-Vorwert: so viele LISTEN bei 50 % Win %.
             *
             * BEFUND B1 (07.09.2026): die Konstante hiess PRIOR_GAMES, der
             * Eingang der Rechnung hiess `games`, und der Satz ueber der
             * Tier-Liste sagte "Vorwert von 50 Partien". Hineingereicht
             * wird aber `new_count` aus
             * data/limitless_online_decks_comparison.csv — und das ist die
             * Zahl der LISTEN, nicht der Partien. Groessenordnung am
             * gemessenen Datenstand: Dragapult 3.138 Listen gegen 14.861
             * Partien (7943 + 6642 + 276 aus
             * data/limitless_online_decks.csv). Der Vorwert wog also rund
             * 4,7-mal schwerer, als sein Name behauptete.
             *
             * Bewusst NUR umbenannt, nicht umgestellt: die Zahl 50 und die
             * Rechenschritte bleiben Zeichen fuer Zeichen dieselben, damit
             * sich an keiner Tier-Einordnung etwas aendert. Die Alternative
             * — den Vorwert auf die Partienzahl zu stellen — waere eine
             * Verhaltensaenderung: gemessen an allen 136 Decks der
             * Vergleichsdatei verschieben sich 40 Rangpositionen, und in
             * den Top 8 tauscht Sinistcha Ogerpon gegen Dragapult Dusknoir.
             * Sie braucht ausserdem eine zweite Datei
             * (limitless_online_decks.csv) und einen Namensabgleich, den
             * dieses Modul heute nicht hat. Das ist eine eigene
             * Entscheidung, keine Namenskorrektur.
             *
             * Nebenbei: der Kommentar an CONV_PRIOR in js/app-utils.js
             * nennt diese Konstante noch beim alten Namen PRIOR_GAMES.
             * Die Datei gehoert nicht zu diesem Durchgang; der Wert 50
             * wird von tests/unit/test-conversion-performance.js weiter
             * gegen diesen hier gehalten. */
            PRIOR_LISTEN: 50,
            /** Anteil: Deckel in Prozentpunkten, dann Gewicht. 0..9 */
            ANTEIL_DECKEL: 15, ANTEIL_GEWICHT: 0.6,
            /** Win % ueber 50: Deckel in pp, dann Gewicht. 0..8 */
            WR_DECKEL: 10, WR_GEWICHT: 0.8,
            /** Ab so vielen Partien je Deck zaehlt die Turnierdatei mit. */
            LABS_MIN_PARTIEN: 15,
            /** Turnier-Win % ueber 50: Deckel in pp, dann Gewicht. */
            LABS_WR_DECKEL: 12, LABS_WR_GEWICHT: 1.5,
            /** Tag-2-Quote: Deckel als Anteil, dann Gewicht. */
            TAG2_DECKEL: 0.4, TAG2_GEWICHT: 8
        });

        function computeTierScore(deck, labsByName) {
            const share = Math.max(0, Number(deck.share) || 0);
            const rawWR = Math.max(0, Number(deck.winrate) || 0);
            // BEFUND B1: hiess `games`. deck.new_count ist die Zahl der
            // LISTEN des Archetyps im Fenster; Partien stehen in dieser
            // Datei gar nicht. `pseudoSiege` ist entsprechend keine
            // Siegzahl, sondern der mit der Win % gewichtete Listenanteil
            // — die Groesse, gegen die geglaettet wird.
            const listen = Math.max(0, Number(deck.new_count) || 0);

            const pseudoSiege = listen * (rawWR / 100);
            const adjWR = listen > 0
                ? (pseudoSiege + TIER_SCORE.PRIOR_LISTEN * 0.5) / (listen + TIER_SCORE.PRIOR_LISTEN) * 100
                : 50;

            const shareComp = Math.min(share, TIER_SCORE.ANTEIL_DECKEL) * TIER_SCORE.ANTEIL_GEWICHT;
            const wrComp = Math.max(0, Math.min(adjWR - 50, TIER_SCORE.WR_DECKEL)) * TIER_SCORE.WR_GEWICHT;

            let labsComp = 0;
            let labsHit = false;
            if (labsByName && deck.archetype) {
                const ent = labsByName[deck.archetype]
                         || labsByName[String(deck.archetype).trim()];
                if (ent && ent.games >= TIER_SCORE.LABS_MIN_PARTIEN) {
                    labsHit = true;
                    // Labs WR over 50, capped, weighted higher
                    // (tournament data is a stronger trust signal).
                    // DA-47 (D3-05): die Schwelle 50 gilt fuer S/(S+N) — die
                    // Zahl, die die Karte daneben zeigt. Vorher S/(S+N+U):
                    // Dragapult, Basic Box, Excadrill bekamen 0 Punkte.
                    const _labsWr = (ent.winPctOhneU != null) ? ent.winPctOhneU : (ent.winPct || 0);
                    const labsWRComp = Math.max(0,
                        Math.min(_labsWr - 50, TIER_SCORE.LABS_WR_DECKEL))
                        * TIER_SCORE.LABS_WR_GEWICHT;
                    // Day-2 conversion: "actually converts entries
                    // into a deep run". The cap covers the realistic
                    // range across TEF-CRI / TEF-POR data.
                    const day2Comp = Math.max(0,
                        Math.min(ent.day2Conv || 0, TIER_SCORE.TAG2_DECKEL))
                        * TIER_SCORE.TAG2_GEWICHT;
                    labsComp = labsWRComp + day2Comp;
                }
            }

            return {
                score: shareComp + wrComp + labsComp,
                adjWR, labsHit, shareComp, wrComp, labsComp,
            };
        }

        /**
         * Woraus die Tier-Einteilung des laufenden Metas entsteht — eine
         * Zeile, die es vorher nicht gab.
         *
         * BEFUND C6 / F15.19-F15.24 (07.09.2026): die Reihenfolge folgt
         * computeTierScore(), also einem zusammengesetzten Wert, und auf der
         * Seite stand dazu kein Wort. Sichtbar wurde das an Mega Excadrill
         * (7,3 % Anteil) UNTER Slowking (5,5 %) — fuer jemanden, der die
         * Liste fuer eine Rangfolge nach Anteil haelt, sieht das nach einem
         * Rechenfehler aus. Der japanische Reiter hat so eine Zeile seit
         * jeher ('tier.clBasis'), hier fehlte sie.
         *
         * Die Zahlen kommen NICHT aus diesem Text, sondern aus den
         * Konstanten der Einteilung: sie werden hineingereicht. Aendert
         * jemand T1_MIN_WR oder TIER_SCORE.PRIOR_LISTEN, aendert sich der
         * Satz mit. tests/unit/test-cm-tier-grundlage.js fuehrt beides aus
         * — die Rechnung UND diesen Satz — und vergleicht sie miteinander,
         * statt beide gegen dieselbe abgeschriebene Zahl zu halten.
         *
         * @param {{t1Max:number, t2Max:number, t3Max:number,
         *          minShare:number, minWR:number,
         *          mindestAnteilGroesster:number,
         *          mindestListen:number, groessteListenzahl:number,
         *          labsAktiv:boolean, labsMinPartien:number,
         *          vorListen:number, anteilDeckel:number, anteilGewicht:number,
         *          wrDeckel:number, wrGewicht:number,
         *          labsWrDeckel:number, labsWrGewicht:number,
         *          tag2Deckel:number, tag2Gewicht:number}} g
         * @returns {string} ein fertiger <p>-Absatz
         */
        function cmTierGrundlageZeile(g) {
            const de = (typeof getLang === 'function' ? getLang() : 'de') === 'de';
            /* DA-47 (05.10.2026): der Name der Quote kommt aus
               js/win-rate-konvention.js — S/(S+N+U), die Zahl der Tier-Karte. */
            const _WK = (typeof window !== 'undefined' && window.WinRateKonvention) || null;
            const wrN = _WK ? _WK.kurz('mitUnentschieden') : 'W / (W + L + T)';
            const z = (x, st) => {
                const n = Number(x);
                if (!Number.isFinite(n)) return '?';
                const s = n.toFixed(st == null ? 1 : st);
                return de ? s.replace('.', ',') : s;
            };
            const ganz = (x) => Number(x).toLocaleString(de ? 'de-DE' : 'en-US');

            /* Ohne Turnierdatei fehlt der staerkste der drei Anteile. Das
             * gehoert dazugesagt — sonst erklaert der Satz einen Wert, der
             * so gar nicht gerechnet wurde. */
            const labsDe = g.labsAktiv
                ? ('und, wo eine Turnierdatei vorliegt (ab ' + ganz(g.labsMinPartien)
                   + ' Matches je Deck), der Turnier-' + wrN + ' über 50 (bis +' + z(g.labsWrDeckel, 0)
                   + ' pp, Gewicht ' + z(g.labsWrGewicht, 1) + ') samt Day-2-Conversion (bis '
                   + z(g.tag2Deckel, 2) + ', Gewicht ' + z(g.tag2Gewicht, 0) + ')')
                : 'Für dieses Meta liegt KEINE Turnierdatei vor — der dritte Share (Turnier-' + wrN + ' und Day-2-Conversion) fehlt, gerechnet wurde nur aus Share und ' + wrN;
            const labsEn = g.labsAktiv
                ? ('and, where a tournament file exists (from ' + ganz(g.labsMinPartien)
                   + ' matches per deck), tournament ' + wrN + ' above 50 (up to +' + z(g.labsWrDeckel, 0)
                   + ' pp, weight ' + z(g.labsWrGewicht, 1) + ') plus Day 2 conversion (up to '
                   + z(g.tag2Deckel, 2) + ', weight ' + z(g.tag2Gewicht, 0) + ')')
                : 'No tournament file exists for this meta — the third component (tournament ' + wrN + ' and Day 2 conversion) is missing; the score used share and ' + wrN + ' only';

            /* BEFUND B6 (07.09.2026): hier stand "der Listenzahl des
               Rang-1-Decks". Gerechnet wird aber mit dem Maximum ueber alle
               new_count — dem groessten Archetyp des Felds, nicht dem nach
               Score erstplatzierten Deck. Heute ist das dasselbe Deck, bei
               anderen Daten nicht. Der Nachbartext in
               js/app-city-league.js sagt es seit jeher richtig. */
            const listenDe = g.groessteListenzahl > 0
                ? (' Alle drei Stufen verlangen mindestens ' + z(g.mindestAnteilGroesster, 0)
                   + ' % der Listenzahl des größten Archetyps, hier ' + ganz(Math.ceil(g.mindestListen))
                   + ' von ' + ganz(g.groessteListenzahl) + ' Listen.')
                : '';
            const listenEn = g.groessteListenzahl > 0
                ? (' All three tiers require at least ' + z(g.mindestAnteilGroesster, 0)
                   + ' % of the largest archetype\u2019s list count, here ' + ganz(Math.ceil(g.mindestListen))
                   + ' of ' + ganz(g.groessteListenzahl) + ' lists.')
                : '';

            const text = de
                ? ('Grundlage der Reihenfolge: nicht der Meta-Share allein, sondern ein '
                   + 'zusammengesetzter Wert aus Share (bis ' + z(g.anteilDeckel, 0) + ' %, Gewicht '
                   + z(g.anteilGewicht, 1) + '), ' + wrN + ' über 50 (bis +' + z(g.wrDeckel, 0) + ' pp, Gewicht '
                   + z(g.wrGewicht, 1) + '; geglättet gegen einen Vorwert von ' + ganz(g.vorListen)
                   + ' Listen bei 50 %)' + (g.labsAktiv ? ' ' : '. ') + labsDe + '. '
                   + 'Tier 1 fasst höchstens ' + ganz(g.t1Max) + ' Decks und verlangt zusätzlich mindestens '
                   + z(g.minShare, 1) + ' % Share und ' + z(g.minWR, 1) + ' % ' + wrN + '; Tier 2 höchstens '
                   + ganz(g.t2Max) + ', Tier 3 höchstens ' + ganz(g.t3Max) + '.' + listenDe
                   + ' Deshalb kann ein Deck mit höherem Share unter einem mit niedrigerem stehen.')
                : ('Basis of this order: not meta share alone, but a composite score of share (up to '
                   + z(g.anteilDeckel, 0) + ' %, weight ' + z(g.anteilGewicht, 1) + '), ' + wrN + ' above 50 (up to +'
                   + z(g.wrDeckel, 0) + ' pp, weight ' + z(g.wrGewicht, 1) + '; shrunk against a prior of '
                   + ganz(g.vorListen) + ' lists at 50 %)' + (g.labsAktiv ? ' ' : '. ') + labsEn + '. '
                   + 'Tier 1 holds at most ' + ganz(g.t1Max) + ' decks and additionally requires at least '
                   + z(g.minShare, 1) + ' % share and ' + z(g.minWR, 1) + ' % ' + wrN + '; Tier 2 at most '
                   + ganz(g.t2Max) + ', Tier 3 at most ' + ganz(g.t3Max) + '.' + listenEn
                   + ' That is why a deck with a higher share can sit below one with a lower share.');

            const sicher = (typeof escapeHtml === 'function') ? escapeHtml(text) : text;

            /* DER SATZ WANDERT HINTER DEN KNOPF (10.09.2026).
               -----------------------------------------------
               Er stand als neun Zeilen Fliesstext mitten in der
               Tier-Liste. Gemeldet mit Bildschirmfoto: "wird sonst zu
               viel Text auf der Seite … oder wie man das Professor eich
               Bild neben jedem Titel und geben darueber die
               Beschreibung, Infos und Legenden."

               GEMELDET, NICHT KOPIERT. Elf der siebzehn Zahlen in
               diesem Satz kommen aus den Konstanten der Einteilung und
               aus den Daten des Tages ("hier 365 von 3.644 Listen").
               Eine Abschrift in js/ds-abschnitt-info.js waere beim
               naechsten Datenlauf falsch — deshalb baut ihn diese
               Funktion weiter hier und reicht ihn nur weiter.

               Der Rueckgabewert bleibt ein leerer String statt null:
               die Aufrufer haengen ihn per `+` an ihr HTML. */
            if (typeof window !== 'undefined' && window.DsAbschnittInfo) {
                /* ANGEHAENGT, NICHT ERSETZT (11.09.2026).
                   js/app-archetype-card.js hatte seinen Erklaertext bis
                   dahin unter JEDE der 29 Deck-Karten gedruckt —
                   Zeitraum, Quelldateien, Kuerzel-Legende, wortgleich.
                   Er beschreibt das Format, nicht das Deck, und gehoert
                   deshalb hierher. melde() ERSETZT: beide Melder auf
                   derselben Kennung wuerden sich gegenseitig loeschen,
                   also holt diese Stelle den fremden Teil ab und haengt
                   ihn an. Fehlt das Modul, bleibt es bei diesem Satz. */
                const fremd = (typeof window.getArchetypeErklaerung === 'function')
                    ? (window.getArchetypeErklaerung() || '') : '';
                window.DsAbschnittInfo.melde('tiers', {
                    titel: de ? 'Tier-Liste' : 'Tier list',
                    html: '<p>' + sicher + '</p>' + fremd
                });
            }
            return '';
        }

        /**
         * Aggregate raw labs_tournament_decks_<META>.csv rows into a
         * per-deck-name dict for computeTierScore(). Mirrors the
         * weighting in _loadPastMetaLabsAggregate (ties = ½ win, day-2
         * conv = day2/day1) so the Current-Meta tier list and the past-
         * meta cumulative ranking speak the same language.
         *
         * @param {Array<Object>} rows
         * @returns {Object<string, {games:number,winPct:number,day2Conv:number,players:number,tournaments:number}>}
         */

        // Renders the "Top-8 vs. Erwartung" block. Deliberately NOT called
        // "Conversion Performance": that is jargon on a German-language
        // site, and the number answers a plain question — does this deck
        // make the cut more often than the field does.
        //
        // The raw (unsmoothed) value is not shown. Two percentages in one
        // narrow cell compete; the honest confidence signal is the sample
        // size, so that is what sits under the value.
        //
        // Colours come from the existing palette (accent blue #2563eb,
        // decline red #dc2626, neutral #6b7280). Green is avoided on
        // purpose: in the movers block right below it already means
        // "share went up", and a second meaning would collide. The sign is
        // always written out so colour never carries the message alone.
        const CONV_CAP = 100;       // bars beyond this are clipped and marked

        // Eine Nachkommastelle, deutsches Komma, ein Leerzeichen vor dem
        // Zeichen — über window.formatPercent, damit dieselbe Zahl auf
        // keiner zweiten Fläche anders aussieht.
        // Fachbegriffe erklären sich dort, wo die Zahl steht.
        // Heisst absichtlich hintTerm und nicht hint: der alte
        // Conversion-Block fuehrte eine lokale Variable `hint` (den
        // Hinweistext unter seiner Tabelle) und ueberdeckte damit den
        // Helfer — das hat den ganzen Block in den try/catch laufen lassen
        // und drei Tabellen verschwinden lassen. Der Block ist seit dem
        // 19.08.2026 weg, der Name bleibt als Warnung.
        const hintTerm = (label, text) => (typeof window.termHint === 'function')
            ? window.termHint(label, text) : label;
        const TERMS = {
            de: {
                // Der Text beschrieb bis zum 20.08.2026 den Nenner der
                // Turnier-Zaehlung (8.574 gewichtete Antritte) — der gilt aber
                // nur fuer 7 von 138 Zeilen. Die uebrigen 131 stehen auf den
                // gemeldeten Listen der Ladder. Jetzt nennt der Text beide
                // Nenner, und die sieben Ausnahmen sind in der Spalte markiert.
                share: 'Share an den gemeldeten Listen der Limitless-Online-Turniere. Decks ohne eigene Zeile dort zeigen stattdessen ihren Share an den gewichteten Turnier-Listen — diese Werte stehen kursiv.',
                top8: 'Wie oft dieses Deck aus seinen Listen die Top 8 erreicht hat. Nach Aktualität gewichtet: Turniere der letzten sieben Tage zählen voll, ältere halb — damit die Quote das heutige Meta abbildet und nicht die Turniere vom Frühjahr. Das ist eine grobe Stufe, kein Naturgesetz.',
                vsField: '1,6-mal heißt: erreicht die Top 8 anderthalbmal so oft wie ein durchschnittliches Deck. Kleine Stichproben werden zum Durchschnitt hin geglättet (k = 50) — der rohe Wert steht im Tooltip der Zelle.',
                prev: 'Share im vorherigen Vergleichszeitraum.',
                delta: 'Veränderung des Shares in Prozentpunkten. Gelistet ab 0,4 pp.',
            },
            en: {
                share: 'Share of reported lists from the Limitless online tournaments. Decks with no row of their own there show their share of weighted tournament entries instead — those values are italic.',
                top8: 'How often this deck reached top 8 out of its entries. Weighted by recency: events from the last seven days count fully, older ones half, so the rate tracks today\u2019s meta rather than the spring. That is a coarse step, not a law of nature.',
                vsField: '1.6× means: reaches top 8 one and a half times as often as an average deck. Small samples are smoothed toward the average (k = 50) — the raw value is in the cell tooltip.',
                prev: 'Share in the previous comparison window.',
                delta: 'Change in share, in percentage points. Listed from 0.4 pp.',
            },
        };
        const term = (key) => TERMS[getLang() === 'de' ? 'de' : 'en'][key];
        const fmtNumDS = (n) => Math.round(Number(n) || 0)
            .toLocaleString(getLang() === 'de' ? 'de-DE' : 'en-US');
        // Halbe Antritte sind echt, nicht Rauschen: online_tournament_top8_decks.csv
        // gewichtet Turniere nach Alter, ein Antritt aus der zweiten Woche zaehlt
        // 0,5. fmtNumDS rundete beides — Antritte UND Cuts — auf ganze Zahlen,
        // waehrend die Quote daneben ungerundet aus den echten Gewichten kam.
        // Terapagos Noctowl las sich dadurch als "2 / 1 / 33,3 %": aus den
        // gezeigten Zahlen waeren 50 %, echt sind es 0,5 von 1,5. 29 von 120
        // Decks widersprachen sich so, das Maximum lag bei 16,7 Prozentpunkten.
        // Mit einer Nachkommastelle, wo der Wert keine ganze Zahl ist, geht die
        // Zeile wieder auf, und die Halbgewichtung wird nebenbei sichtbar.
        // Traegt die Datei die rohen Antrittszahlen schon? Setzt der Ladevorgang.
        let _antritteRoh = false;
        const fmtHalb = (n) => {
            const v = Number(n) || 0;
            if (Number.isInteger(v)) return fmtNumDS(v);
            return v.toLocaleString(getLang() === 'de' ? 'de-DE' : 'en-US',
                { minimumFractionDigits: 1, maximumFractionDigits: 1 });
        };
        const fmtPct = (v, digits) => (typeof window.formatPercent === 'function')
            ? window.formatPercent(v, digits)
            : Number(v).toFixed(digits == null ? 1 : digits) + '%';


        function aggregateLabsRowsByDeck(rows) {
            const byName = new Map();
            for (const r of (rows || [])) {
                const name = String(r.deck_name || '').trim();
                if (!name) continue;
                const wins = parseFloat(r.wins || 0) || 0;
                const losses = parseFloat(r.losses || 0) || 0;
                const ties = parseFloat(r.ties || 0) || 0;
                const players = parseInt(r.player_count || 0, 10) || 0;
                const day1 = parseInt(r.day1_players || 0, 10) || 0;
                const day2 = parseInt(r.day2_players || 0, 10) || 0;
                const tid = String(r.tournament_id || '').trim();
                if (!byName.has(name)) {
                    byName.set(name, { wins:0, losses:0, ties:0, players:0,
                                       day1:0, day2:0, tournaments: new Set() });
                }
                const e = byName.get(name);
                e.wins += wins; e.losses += losses; e.ties += ties;
                e.players += players; e.day1 += day1; e.day2 += day2;
                if (tid) e.tournaments.add(tid);
            }
            const out = {};
            for (const [name, e] of byName) {
                const games = e.wins + e.losses + e.ties;

                // ZWEI Groessen, weil es zwei Fragen sind — und weil diese
                // Funktion vorher eine dritte Konvention erfunden hat.
                //
                // Bis zum 17.08.2026 stand hier (W + 0,5T)/G. Die Quelldatei
                // data/labs_tournament_decks.csv rechnet ihre eigene Spalte
                // win_pct aber als (3W + T)/3N — die Pokemon-Swiss-Punkte, also
                // das, was ueber die Platzierung entscheidet. Nachgerechnet
                // ueber alle 4.667 Zeilen: die Datei-Konvention passt exakt
                // (max. Abweichung 0,005), die hier verwendete lag im Median
                // 2,38 pp und maximal 12,5 pp daneben. Die App hat aus
                // korrekten Rohdaten eine vierte Zahl gemacht.
                //
                //   matchPointPct  Konvention der Quelle, vergleichbar mit
                //                  labs_tournament_decks.csv
                //   winPct         W/(W+L+T), Konvention der Ladder-Datei
                //                  limitless_online_decks.csv
                //
                // Beide werden mitgegeben, damit ein Vergleich nie stillschweigend
                // zwischen zwei Skalen laeuft (siehe die Tier-1-Schwelle unten).
                const matchPointPct = games > 0 ? (3 * e.wins + e.ties) / (3 * games) * 100 : 0;
                const winPct = games > 0 ? e.wins / games * 100 : 0;
                // DA-47 (05.10.2026, Entscheidung Hausi: Rechnung angleichen):
                // die Win-Rate der Seite ist S/(S+N). Auf Majors liegen ~15 %
                // Unentschieden; S/(S+N+U) liess jedes Deck dort 6-9 Punkte
                // schwaecher aussehen und unter jede 50-%-Schwelle fallen.
                const entschieden = e.wins + e.losses;
                const winPctOhneU = entschieden > 0 ? e.wins / entschieden * 100 : null;
                const day2Conv = e.day1 > 0 ? e.day2 / e.day1 : 0;
                out[name] = { games, winPct, winPctOhneU, matchPointPct, day2Conv,
                              players: e.players, tournaments: e.tournaments.size,
                              wins: e.wins, losses: e.losses, ties: e.ties };
            }
            return out;
        }

        /* HIER STAND getDeckTier() BIS ZUM 07.09.2026 — BEFUND B2.
         *
         * Eine zweite Tier-Regel im selben Modul: reine Anteilsschwellen
         * (Tier 1 ab 8 %, Tier 2 ab 4 %, Tier 3 ab 1,5 %, darunter
         * 'tier-trending' bzw. 'tier-rogue'). Repoweit gab es KEINE
         * Aufrufstelle — nur die Definition (`grep -rn getDeckTier`
         * ueber js/, index.html, prerender/, redesign/ und tools/ findet
         * ausser dieser Notiz nur noch die Audit-Notizen in audit/).
         *
         * Entfernt statt "als tot markiert", weil sie der wirklich
         * angewendeten Regel WIDERSPRICHT und nicht nur ueberfluessig
         * ist. Angewendet wird weiter unten der Punktwert aus
         * computeTierScore() mit Deckeln (T1_MAX/T2_MAX/T3_MAX), einer
         * Mindestlistenzahl (MINDEST_ANTEIL_GROESSTER) und dem
         * Win-%-Tor T1_MIN_WR. Beide Regeln auf dieselben Decks
         * losgelassen fallen auseinander — genau das fuehrt
         * tests/unit/test-b2-eine-tier-regel.js vor, statt es zu
         * behaupten: ein Deck mit hohem Anteil und schwacher Win % ist
         * nach den alten Schwellen Tier 1 und nach der gelebten Regel
         * nicht.
         *
         * Wer die Anteilsschwellen zurueckhaben will, muss sie an EINER
         * Stelle einbauen — nicht daneben. */

        /**
         * Get trend badge HTML based on share changes
         * @param {string} deckName - Name of the deck/archetype
         * @param {number} shareChange - Change in meta share (new - old)
         * @returns {string} - HTML for trend badge or empty string
         */
        function getDeckTrendBadge(deckName, shareChange) {
            if (!shareChange || Math.abs(shareChange) < 0.1) return '';
            
            // Dezimalkomma wie ueberall sonst auf dieser Karte.
            const betrag = fmtPct(Math.abs(shareChange));
            if (shareChange > 0) {
                return `<span class="stat-badge stat-trend-up">+${betrag}</span>`;
            } else {
                return `<span class="stat-badge stat-trend-down">−${betrag}</span>`;
            }
        }

        /**
         * Trend indicator based on last two history points.
         * Expects objects like: { share: number|string }
         * @param {Array} history
         * @returns {string}
         */
        function getTrendIndicator(history) {
            if (!Array.isArray(history) || history.length < 2) return '';

            const parseShare = (value) => {
                const parsed = parseLocaleNumber(value ?? 0, 0);
                return Number.isFinite(parsed) ? parsed : NaN;
            };

            // Compare strictly the last two available time points.
            const validPoints = history.filter(point => Number.isFinite(parseShare(point?.share)));
            if (validPoints.length < 2) return '';

            const recentPoints = validPoints.slice(-2);
            const previous = parseShare(recentPoints[0]?.share);
            const current = parseShare(recentPoints[1]?.share);
            if (!Number.isFinite(previous) || !Number.isFinite(current)) return '';

            const diff = current - previous;

            // STAPLE SCHUTZ: Keine roten Pfeile bei Staples (>95%),
            // es sei denn der Absturz ist massiv (>10%).
            if (current > 95 && diff > -10) return '';

            if (diff > 2) return `<span class="trend-up">▲ +${diff.toFixed(1)}%</span>`;
            if (diff < -2) return `<span class="trend-down">▼ ${diff.toFixed(1)}%</span>`;

            // Verstecke das Badge komplett, wenn stabil.
            return '';
        }

        function getCityLeagueCardShareHistory(cardName, targetArchetype = null) {
            const rows = window.cityLeagueAnalysisData || [];
            if (!cardName || rows.length === 0) return [];

            const normalizeName = (name) => {
                const raw = String(name || '');
                if (typeof fixCardNameEncoding === 'function') {
                    return fixCardNameEncoding(raw).trim().toLowerCase();
                }
                return raw.trim().toLowerCase();
            };

            const targetName = normalizeName(cardName);
            const targetArchNormalized = targetArchetype && targetArchetype !== 'all' ? targetArchetype.trim().toLowerCase() : null;
            const parseNum = (value) => parseLocaleNumber(value ?? 0, 0);

            const getIsoWeekFromDate = (isoDate) => {
                const match = String(isoDate).match(/^(\d{4})-(\d{2})-(\d{2})$/);
                if (!match) return '';

                const year = parseInt(match[1], 10);
                const month = parseInt(match[2], 10);
                const day = parseInt(match[3], 10);
                const dt = new Date(Date.UTC(year, month - 1, day));
                if (Number.isNaN(dt.getTime())) return '';

                const isoDay = dt.getUTCDay() || 7;
                dt.setUTCDate(dt.getUTCDate() + 4 - isoDay);
                const isoYear = dt.getUTCFullYear();
                const yearStart = new Date(Date.UTC(isoYear, 0, 1));
                const weekNo = Math.ceil((((dt - yearStart) / 86400000) + 1) / 7);
                return `${isoYear}-W${String(weekNo).padStart(2, '0')}`;
            };

            const getWeekPeriod = (row) => {
                const rawPeriod = String(row.period || '').trim();
                const periodMatch = rawPeriod.match(/^(\d{4})-W(\d{1,2})$/i);
                if (periodMatch) {
                    return `${periodMatch[1]}-W${String(periodMatch[2]).padStart(2, '0')}`;
                }

                const rawDate = String(row.tournament_date || row.date || '').trim();
                const normalizedDate = parseJapaneseDate(rawDate) || rawDate;
                return getIsoWeekFromDate(normalizedDate);
            };

            const getTournamentBucket = (row, weekPeriod) => {
                const tId = String(row.tournament_id || '').trim();
                if (tId && weekPeriod) return `${tId}|||${weekPeriod}`;
                if (tId) return `id:${tId}`;
                if (weekPeriod) return `week:${weekPeriod}`;
                return 'global';
            };

            const tournamentArchetypeDecks = new Map();
            rows.forEach(row => {
                const period = getWeekPeriod(row);
                const archetype = String(row.archetype || '').trim().toLowerCase();
                if (!period || !archetype) return;

                if (targetArchNormalized && archetype !== targetArchNormalized) return;

                const decks = parseNum(row.total_decks_in_archetype_in_period || row.total_decks_in_archetype || 0);
                const tournamentBucket = getTournamentBucket(row, period);
                const key = `${tournamentBucket}|||${archetype}`;
                const prev = tournamentArchetypeDecks.get(key) || 0;
                if (decks > prev) tournamentArchetypeDecks.set(key, decks);
            });

            const totalDecksByPeriod = new Map();
            tournamentArchetypeDecks.forEach((decks, key) => {
                const keyParts = key.split('|||');
                const period = keyParts.length >= 2 ? keyParts[1] : '';
                if (!period) return;
                totalDecksByPeriod.set(period, (totalDecksByPeriod.get(period) || 0) + decks);
            });

            const decksWithCardByPeriod = new Map();
            rows.forEach(row => {
                const rowName = normalizeName(row.card_name || row.full_card_name || '');
                if (!rowName || rowName !== targetName) return;

                const period = getWeekPeriod(row);
                const archetype = String(row.archetype || '').trim().toLowerCase();
                if (!period || !archetype) return;

                if (targetArchNormalized && archetype !== targetArchNormalized) return;

                const decksWithCard = parseNum(row.deck_inclusion_count || row.deck_count || 0);
                decksWithCardByPeriod.set(period, (decksWithCardByPeriod.get(period) || 0) + decksWithCard);
            });

            return Array.from(totalDecksByPeriod.keys())
                .sort((a, b) => String(a).localeCompare(String(b)))
                .map(period => {
                    const totalDecks = totalDecksByPeriod.get(period) || 0;
                    const decksWithCard = decksWithCardByPeriod.get(period) || 0;
                    const share = totalDecks > 0 ? (decksWithCard / totalDecks) * 100 : 0;
                    return { period, share };
                })
                .filter(entry => Number.isFinite(entry.share));
        }
        
        /**
         * Fuzzy lookup for cardDataByArchetype.
         * Handles apostrophe/possessive differences (Rocket's → Rocket), "ex" suffixes, partial matches.
         */
        // EINE ZEICHENKLASSE FUER ALLE APOSTROPH-SCHREIBWEISEN.
        //
        // BEFUND (07.09.2026): hier standen zwei Abschriften derselben
        // Idee, und sie waren verschieden. js/app-tier-meta.js trug
        // [U+0027 U+0027 U+0060] — den geraden Apostroph doppelt, den
        // typografischen gar nicht. js/app-meta-cards.js kannte U+2019
        // und U+2018, dafuer fehlte ihm U+00B4.
        //
        //   Eingabe  "N\u2019s Zoroark ex"   (typografisch, U+2019)
        //   gemessen  _normArchName            -> "n\u2019s zoroark ex"
        //             normalizeArchetypeForMatch -> "n zoroark"
        //
        // Wirkung: sobald eine Quelle Deck-Namen typografisch liefert,
        // findet die Bild- und Kartensuche im Reiter "Laufendes Meta"
        // nichts mehr. In data/limitless_online_decks.csv steht heute
        // kein U+2019 — das ist eine Eigenschaft der Daten, nicht des
        // Codes.
        //
        // DIE KLASSE STEHT IN BEIDEN MODULEN ZEICHENGLEICH.
        // tests/unit/test-f3-normalisierer.js liest beide Dateien und
        // vergleicht die Klassen Byte fuer Byte; weicht eine Abschrift
        // ab, wird die Suite rot.
        //
        // Ein gemeinsamer Bezeichner zur Laufzeit ist NICHT moeglich:
        // der Nachbartest zur Archetyp-Zuordnung (tests/unit/, Datei mit
        // "ArchetypeMatch" im Namen) schneidet beide Funktionen einzeln
        // aus der Datei und fuehrt sie in einem leeren
        // `new Function('window', ...)`-Sandkasten aus. Ein freier
        // Bezeichner darin wirft ReferenceError — nachgemessen am
        // 07.09.2026: 13 von 21 Zusicherungen fielen um.
        //
        // Beruecksichtigt: U+0027 '  U+2018 ‘  U+2019 ’  U+201B ‛
        //                  U+0060 `  U+00B4 ´  U+02BC ʼ
        function _normArchName(name) {
            return String(name || '').toLowerCase()
                .replace(/['\u2018\u2019\u201B\u0060\u00B4\u02BC]s\b/g, '')   // Genitiv streichen (Rocket's -> Rocket)
                .replace(/['\u2018\u2019\u201B\u0060\u00B4\u02BC]/g, '')       // uebrige Apostrophe streichen
                .replace(/-/g, ' ')           // hyphens → spaces (Raging-Bolt → Raging Bolt)
                .replace(/\s+/g, ' ').trim();
        }

        // Reused across many tile renders. Cache the per-imageMap
        // normalised-key lookup so we don't rebuild it on every card.
        let _imageMapNormCache = null;
        let _imageMapNormCacheRef = null;
        function _buildImageMapNormCache(imageMap) {
            if (_imageMapNormCacheRef === imageMap && _imageMapNormCache) {
                return _imageMapNormCache;
            }
            const cache = {};
            Object.keys(imageMap || {}).forEach(k => {
                const norm = _normArchName(k);
                if (norm && !cache[norm]) cache[norm] = imageMap[k];
            });
            _imageMapNormCache = cache;
            _imageMapNormCacheRef = imageMap;
            return cache;
        }

        /**
         * Resolve an image URL for an archetype tile, falling back through
         * progressively looser matches when the archetype name in the data
         * differs from the key the image map was generated under. This
         * happens when:
         *   - The crawl normalises punctuation differently (Raging-Bolt
         *     Ogerpon ↔ Raging Bolt Ogerpon).
         *   - A new family prefix appears (Rocket's Mewtwo) before the
         *     image map has been regenerated, so the map only has the
         *     prefix-less form.
         *   - The hero card aggregates several variants but the
         *     representative variant happens to lack an entry.
         *
         * Without this fallback, the affected tiles render as grey boxes
         * even though a perfectly-good image for a sibling variant or the
         * normalised form is available right next door in the map.
         *
         * fallbackVariants is optional and only relevant for hero cards
         * (a family-grouped tile can borrow any of its variants' images).
         */
        function getImageUrlFuzzy(name, imageMap, fallbackVariants) {
            if (!imageMap || !name) return '';
            if (imageMap[name]) return imageMap[name];

            const cache = _buildImageMapNormCache(imageMap);
            const normName = _normArchName(name);
            if (normName && cache[normName]) return cache[normName];

            // Last-word / last-two-words probe: lets "Rocket's Mewtwo"
            // resolve to "Spidops Mewtwo" (Mewtwo is the visual identity).
            const words = normName.split(' ').filter(Boolean);
            if (words.length >= 2) {
                const tail2 = words.slice(-2).join(' ');
                if (cache[tail2]) return cache[tail2];
                const tail1 = words.slice(-1).join(' ');
                if (cache[tail1]) return cache[tail1];

                // Word-overlap scan over the normalised keys. Threshold ≥1
                // means we only return a hit when the archetype shares at
                // least one Pokemon name with an existing key — never a
                // random card from the map.
                let bestKey = null;
                let bestOverlap = 0;
                Object.keys(cache).forEach(k => {
                    const kWords = k.split(' ').filter(Boolean);
                    const overlap = words.filter(w => kWords.includes(w)).length;
                    if (overlap > bestOverlap) {
                        bestOverlap = overlap;
                        bestKey = k;
                    }
                });
                if (bestKey && bestOverlap >= 1) return cache[bestKey];
            }

            if (Array.isArray(fallbackVariants)) {
                for (const v of fallbackVariants) {
                    if (!v || v === name) continue;
                    if (imageMap[v]) return imageMap[v];
                    const nv = _normArchName(v);
                    if (nv && cache[nv]) return cache[nv];
                }
            }

            return '';
        }

        function fuzzyArchetypeLookup(archetypeName, cardDataByArchetype) {
            if (!archetypeName || !cardDataByArchetype) return [];

            // 1) Exact match
            if (cardDataByArchetype[archetypeName]) return cardDataByArchetype[archetypeName];

            const norm = _normArchName(archetypeName);
            const normalizedMap = window._cardArchetypeNormalizedMap || {};

            // 2) Normalized exact match (handles apostrophe/possessive)
            if (normalizedMap[norm]) return cardDataByArchetype[normalizedMap[norm]] || [];

            // 3) Try with/without "ex" suffix
            const normEx = norm.endsWith(' ex') ? norm : norm + ' ex';
            const normNoEx = norm.endsWith(' ex') ? norm.slice(0, -3).trim() : norm;
            if (normalizedMap[normEx]) return cardDataByArchetype[normalizedMap[normEx]] || [];
            if (normalizedMap[normNoEx]) return cardDataByArchetype[normalizedMap[normNoEx]] || [];

            // 4) Partial match: archetype key starts with our query or vice versa
            const allNormKeys = Object.keys(normalizedMap);
            const startMatch = allNormKeys.find(k => k.startsWith(norm) || norm.startsWith(k));
            if (startMatch) return cardDataByArchetype[normalizedMap[startMatch]] || [];

            // 5) Word-overlap matching (for multi-word names like "Rocket's Mewtwo" → "Rocket Mewtwo Ex")
            const normWords = norm.split(' ');
            const ignoreWords = new Set(['ex', 'jtg', 'tef', 'scr', 'twm', 'dri', 'meg', 'box']);
            let bestKey = null;
            let bestOverlap = 0;
            allNormKeys.forEach(k => {
                const kWords = k.split(' ').filter(w => !ignoreWords.has(w));
                const overlap = normWords.filter(w => kWords.includes(w)).length;
                if (overlap > bestOverlap) {
                    bestOverlap = overlap;
                    bestKey = k;
                }
            });
            if (bestKey && bestOverlap >= 1) return cardDataByArchetype[normalizedMap[bestKey]] || [];

            return [];
        }

        /**
         * Find the best representative image for an archetype
         * Priority: 1) Pokemon ex/VSTAR/VMAX, 2) Stage 2, 3) First Pokemon
         * @param {string} archetypeName - Name of the archetype
         * @param {Array} archetypeCardsData - Array of card objects for this deck
         * @returns {string} - Image URL or fallback
         */
        function getArchetypeImage(archetypeName, archetypeCardsData) {
            if (!archetypeCardsData || archetypeCardsData.length === 0) {
                /* DA-14 (27.09.2026, Hausi): „Bild fehlt beim Deck Okidogi
                   Barbaracle". Gemessen: es ist das einzige der 20
                   Rogue-Decks ohne Zeilen in der Kartenauswertung des
                   laufenden Metas (8 Listen) — deshalb die graue Flaeche.
                   Statt ihrer das Pokémon-Bild aus data/archetype_icons.json,
                   dasselbe, das Heatmap und Kacheln zeigen. Erst wenn auch
                   das fehlt, bleibt die Flaeche grau. */
                const sprites = (typeof window !== 'undefined' && window.ArchetypeIcons
                    && typeof window.ArchetypeIcons.getIconUrls === 'function')
                    ? (window.ArchetypeIcons.getIconUrls(archetypeName) || []) : [];
                if (sprites.length) return sprites[0];
                return 'data:image/svg+xml,%3Csvg xmlns="http://www.w3.org/2000/svg" width="200" height="280"%3E%3Crect fill="%23ddd" width="200" height="280"/%3E%3C/svg%3E';
            }
            
            // Priority 0: If a non-Pokemon card matches the archetype name, use it
            // (e.g., "Festival Lead" → "Festival Grounds" stadium card)
            const archetypeBase = archetypeName.split(' ').slice(0, 2).join(' ').toLowerCase();
            const archetypeFirstWord = archetypeName.split(' ')[0].toLowerCase();
            const nameMatchAll = archetypeCardsData.filter(card => {
                const cardName = (card.card_name || '').toLowerCase();
                return cardName.includes(archetypeBase) || cardName.startsWith(archetypeFirstWord);
            });
            if (nameMatchAll.length > 0) {
                // Prefer Pokemon cards over Trainers, but still use Trainer if no Pokemon match
                const pokemonMatch = nameMatchAll.filter(c => {
                    const t = (c.type || '').toLowerCase();
                    return !t.includes('trainer') && !t.includes('energy') && !t.includes('item') && !t.includes('supporter') && !t.includes('stadium');
                });
                if (pokemonMatch.length > 0) {
                    pokemonMatch.sort((a, b) => parseFloat(b.percentage_in_archetype || 0) - parseFloat(a.percentage_in_archetype || 0));
                    return pokemonMatch[0].image_url || '';
                }
                // Use Trainer/Stadium match (e.g., Festival Grounds)
                nameMatchAll.sort((a, b) => parseFloat(b.percentage_in_archetype || 0) - parseFloat(a.percentage_in_archetype || 0));
                return nameMatchAll[0].image_url || '';
            }

            // Filter only Pokemon cards
            const pokemonCards = archetypeCardsData.filter(card => {
                const cardType = card.type || '';
                return !cardType.toLowerCase().includes('trainer') && 
                       !cardType.toLowerCase().includes('energy') &&
                       !cardType.toLowerCase().includes('item') &&
                       !cardType.toLowerCase().includes('supporter') &&
                       !cardType.toLowerCase().includes('stadium');
            });
            
            if (pokemonCards.length === 0) return '';
            
            // Priority 2: Pokemon ex, VSTAR, VMAX, V-UNION (sorted by usage)
            const specialPokemon = pokemonCards.filter(card => {
                const name = (card.card_name || '').toLowerCase();
                return name.includes(' ex') || name.includes('vstar') || 
                       name.includes('vmax') || name.includes('v-union');
            });
            
            if (specialPokemon.length > 0) {
                // Sort by percentage_in_archetype AND total_count (main attacker has higher usage)
                specialPokemon.sort((a, b) => {
                    const pctA = parseFloat(a.percentage_in_archetype || 0);
                    const pctB = parseFloat(b.percentage_in_archetype || 0);
                    const countA = parseInt(a.total_count || 0);
                    const countB = parseInt(b.total_count || 0);
                    
                    // Primary sort by percentage, secondary by count
                    if (pctB !== pctA) return pctB - pctA;
                    return countB - countA;
                });
                return specialPokemon[0].image_url || '';
            }
            
            // Priority 3: Stage 2 Pokemon (includes "Stage 2" in type)
            const stage2Pokemon = pokemonCards.filter(card => {
                const type = (card.type || '').toLowerCase();
                return type.includes('stage 2');
            });
            
            if (stage2Pokemon.length > 0) {
                stage2Pokemon.sort((a, b) => {
                    const pctA = parseFloat(a.percentage_in_archetype || 0);
                    const pctB = parseFloat(b.percentage_in_archetype || 0);
                    return pctB - pctA;
                });
                return stage2Pokemon[0].image_url || '';
            }
            
            // Priority 4: Most common Pokemon card
            pokemonCards.sort((a, b) => {
                const pctA = parseFloat(a.percentage_in_archetype || 0);
                const pctB = parseFloat(b.percentage_in_archetype || 0);
                return pctB - pctA;
            });
            
            return pokemonCards[0].image_url || '';
        }

        /* UI-53 (01.10.2026): "Meistgespielte Archetypen" gruppierten nach dem
           ersten Wort. Das macht aus "N's Zoroark" und "N's Reshiram" EINE
           Kachel "N's" und aus "Basic Box" eine Kachel "Basic". Jetzt:
           (1) Themen-Familien aus der benannten Liste (FE-20/21/22, dieselbe
           wie in der Archetyp-Auswahl), (2) ein erstes Wort auf "'s" nimmt
           den Namen des Pokemon dazu, (3) "Basic" ist kein Pokemon — der
           ganze Name bleibt die Kachel. */
        function getCombinedMainArchetypeLabel(archetypeName) {
            const raw = String(archetypeName || '').trim().toLowerCase();
            if (!raw) return '';

            if (typeof THEMEN_FAMILIEN !== 'undefined') {
                for (const fam of Object.keys(THEMEN_FAMILIEN)) {
                    if (THEMEN_FAMILIEN[fam].some(function (m) { return m.toLowerCase() === raw; })) {
                        return fam.toLowerCase();
                    }
                }
            }
            const erstes = raw.split(' ')[0];
            if (raw.includes(' ') && /['\u2019]s$/.test(erstes)) {
                return raw.split(' ').slice(0, 2).join(' ');
            }
            if (erstes === 'basic') return raw;

            if (raw.startsWith('mega ')) {
                const parts = raw.split(' ');
                return parts.slice(0, 2).join(' ');
            }
            if (raw.startsWith('alolan ') || raw.startsWith('galarian ') || raw.startsWith('hisuian ')) {
                const parts = raw.split(' ');
                return parts.slice(0, 2).join(' ');
            }
            return raw.split(' ')[0];
        }

        function toTitleCaseWords(value) {
            return String(value || '')
                .split(' ')
                .filter(Boolean)
                .map(word => word.charAt(0).toUpperCase() + word.slice(1))
                .join(' ');
        }
        
        /**
         * Render Tier List for City League
         * Generates banner-style deck cards grouped by tier
         */
        async function renderCityLeagueTierList(prefetchedAnalysisData = null, imageMap = null) {
            const content = document.getElementById('cityLeagueContent');
            if (!content || !cityLeagueData || cityLeagueData.length === 0) return;
            
            // Load card data for images
            const timestamp = new Date().getTime();
            let cardDataByArchetype = {};
            
            // Wenn imageMap vorhanden (vorberechnete Archetype→Image-URL-Map, ~30 KB),
            // koennen wir das Laden/Parsen der 35 MB Analysis-CSV komplett ueberspringen.
            if (!imageMap) {
                try {
                    const cardsData = prefetchedAnalysisData || await (async () => {
                        // 'past' loads city_league_analysis_past.csv (auto-
                        // generated by city_league_past_analysis_scraper).
                        // The old 'M3' identifier + city_league_analysis_M3.csv
                        // file are legacy — the past snapshot moved to the
                        // _past suffix on 2026-05-23.
                        const format = window.currentCityLeagueFormat === 'past' ? 'past' : 'current';
                        // Go through the shared format-keyed loader in
                        // app-city-league.js. This used to be its own fetch of
                        // the same file that loadCityLeagueData already had in
                        // flight — 41.4 MB downloaded twice in Past Meta, since
                        // prefetchedAnalysisData is null at the only call site.
                        if (typeof window.getCityLeagueAnalysisData === 'function') {
                            return await window.getCityLeagueAnalysisData(format);
                        }
                        const formatSuffix = format === 'past' ? '_past' : '';
                        const cardsResponse = await fetch(`${BASE_PATH}city_league_analysis${formatSuffix}.csv?t=${timestamp}`);
                        if (!cardsResponse.ok) return [];
                        const cardsText = await cardsResponse.text();
                        return parseCSV(cardsText);
                    })();

                    // Group cards by archetype
                    cardsData.forEach(card => {
                        const arch = card.archetype;
                        if (!cardDataByArchetype[arch]) cardDataByArchetype[arch] = [];
                        cardDataByArchetype[arch].push(card);
                    });

                    // Build normalized lookup for fuzzy matching (same as current meta)
                    window._cardArchetypeNormalizedMap = {};
                    Object.keys(cardDataByArchetype).forEach(key => {
                        window._cardArchetypeNormalizedMap[_normArchName(key)] = key;
                    });
                } catch (e) {
                    console.warn('Could not load card data for images:', e);
                }
            }
            
            const parseDeckCount = (deck) => {
                const countRaw = deck.count || deck.new_count || deck.deck_count || 0;
                const parsed = parseInt(String(countRaw).replace(',', '.'), 10);
                return Number.isFinite(parsed) && parsed > 0 ? parsed : 0;
            };

            const parseDeckRank = (deck) => {
                const isCurrentFormat = window.currentCityLeagueFormat === 'current';
                const rankRaw = isCurrentFormat
                    ? (deck.new_avg_placement || deck.avg_placement || deck.average_placement || '999')
                    : (deck.average_placement || deck.avg_placement || deck.new_avg_placement || '999');
                const parsed = parseLocaleNumber(rankRaw, 0);
                return Number.isFinite(parsed) && parsed > 0 ? parsed : 999;
            };

            // 1. Sort descending by count (= Meta-Share / deck-list count).
            const archetypeArray = [...cityLeagueData].sort((a, b) => parseDeckCount(b) - parseDeckCount(a));

            // Hero section: combine variants by main Pokemon using same grouping rules as Archetype Combined.
            // Je japanischem Deck (DA-109): die Kachel zaehlt das Haupt-Pokemon, nicht den Decknamen.
            const combinedHeroMap = new Map();
            [...(window.cityLeagueJeFassung || cityLeagueData)].sort((a, b) => parseDeckCount(b) - parseDeckCount(a)).forEach(deck => {
                const archetypeName = String(deck.archetype || '').trim();
                if (!archetypeName) return;

                const mainKey = getCombinedMainArchetypeLabel(archetypeName);
                if (!mainKey) return;

                const deckCount = parseDeckCount(deck);
                const avgRank = parseDeckRank(deck);

                if (!combinedHeroMap.has(mainKey)) {
                    combinedHeroMap.set(mainKey, {
                        key: mainKey,
                        label: toTitleCaseWords(mainKey),
                        totalCount: 0,
                        weightedRankSum: 0,
                        variants: [],
                        representativeVariant: archetypeName,
                        representativeDeckCount: 0
                    });
                }

                const group = combinedHeroMap.get(mainKey);
                group.totalCount += deckCount;
                group.weightedRankSum += avgRank * Math.max(1, deckCount);
                group.variants.push(archetypeName);

                if (deckCount > group.representativeDeckCount) {
                    group.representativeVariant = archetypeName;
                    group.representativeDeckCount = deckCount;
                }
            });

            const topHeroArchetypes = Array.from(combinedHeroMap.values())
                .sort((a, b) => b.totalCount - a.totalCount)
                .slice(0, 5)
                .map(item => ({
                    ...item,
                    weightedRank: item.totalCount > 0 ? (item.weightedRankSum / item.totalCount) : 999
                }));

            // ── Tier 1 heisst hier "Listenplatz 1 bis 3", nicht "gut" (20.08.2026) ──
            //
            // Diese Einteilung ist ein reiner Indexschnitt auf einer nach
            // Listenzahl absteigend sortierten Liste. Sie sagt nichts ueber
            // Spielstaerke, und sie kennt keine Mindeststichprobe: aus einem
            // einzigen Sonderturnier mit 26 Decks entstand eine vollstaendige
            // Tier-Liste, in der Tier 2 vier Archetypen mit je EINEM Deck
            // enthielt.
            //
            // Die Untertitel sagten dazu "Beherrschen das Meta" / "Starke
            // Herausforderer" / "Spielbare Optionen" — drei Qualitaetsaussagen
            // ueber eine Rangfolge nach Beliebtheit. Am letzten vollstaendigen
            // Datenstand (city_league_archetypes_comparison_M3.csv, 304
            // Archetypen) traegt das nicht:
            //
            //     Tier 1 (Raenge 1-3):  Oe-Platzierung 8,07 - 8,73
            //     Tier 2 (Raenge 4-10): Oe-Platzierung 7,74 - 8,60
            //
            // Das beste Tier-2-Deck steht besser da als JEDES Tier-1-Deck. Die
            // gesamte Spreizung ueber die 20 gelisteten Decks betraegt 1,72
            // Plaetze, und das 95-%-Intervall des groessten Decks allein liegt
            // bei +-0,37. Es wird also eine Rangfolge gezeigt, deren Abstaende
            // groesstenteils in ihrer eigenen Unsicherheit verschwinden.
            //
            // Die Einteilung selbst bleibt — sie ist eine brauchbare
            // Gliederung nach Verbreitung. Nur ihr Name sagt jetzt, was sie
            // misst, und die Grundlage steht darueber.
            const tierGroups = { 'tier-1': [], 'tier-2': [], 'tier-3': [], 'tier-trending': [] };
            archetypeArray.forEach((deck, idx) => {
                if (idx <= 2)       tierGroups['tier-1'].push(deck);
                else if (idx <= 9)  tierGroups['tier-2'].push(deck);
                else if (idx <= 19) tierGroups['tier-3'].push(deck);
                else                tierGroups['tier-trending'].push(deck);
            });

            const tierTitles = {
                'tier-1':        { title: 'Tier 1',           subtitle: t('tier.clSub1')     },
                'tier-2':        { title: 'Tier 2',           subtitle: t('tier.clSub2')     },
                'tier-3':        { title: 'Tier 3',           subtitle: t('tier.clSub3')     },
                'tier-trending': { title: 'Rogue / Trending',  subtitle: t('tier.clSubRogue') }
            };

            // Die Gesamtstichprobe, aus der das hier entsteht. Ohne sie sieht
            // eine Tier-Liste aus 26 Decks genauso aus wie eine aus 8.000.
            const clGesamtListen = archetypeArray.reduce((s, d) => s + parseDeckCount(d), 0);
            const clArchetypen   = archetypeArray.length;
            const clEinzelstueck = archetypeArray.filter(d => parseDeckCount(d) === 1).length;
            // Fuer den Pfeil-Schwellwert weiter unten: unter wie vielen Listen
            // ist eine Oe-Platzierung nicht mehr als eine Anekdote?
            const CL_MIN_LISTEN_PFEIL = 20;
            // Und wie gross muss der Unterschied mindestens sein? Gemessen am
            // letzten vollstaendigen Datenstand liegt das 95-%-Intervall des
            // groessten Archetyps bei +-0,37 Plaetzen; bei 100 Listen sind es
            // +-0,90. Ein halber Platz ist die untere Grenze dessen, was man
            // ueberhaupt behaupten kann — darunter gibt es keinen Pfeil.
            const CL_MIN_DIFF_PFEIL = 0.5;

            // 3. Within each tier sort by list count descending.
            //
            // Bis zum 07.09.2026 stand hier "sort by avg_placement ascending",
            // ausser im Rogue-Block. Der Grund fuer die Ausnahme galt in
            // Wahrheit ueberall: eine Sortierung nach Oe-Platzierung stellt
            // die Decks mit den duennsten Stichproben nach oben. Am
            // gemessenen Datenstand fuehrten im Rogue-Block drei Decks mit je
            // EINER Liste und Platzierung 1,00, und 170 von 284 Rogue-Decks
            // zeigten eine bessere Platzierung als das schlechteste
            // Tier-3-Deck (Dusknoir Mega Diancie, 9,46 aus 98 Listen). Nicht
            // weil sie besser waeren, sondern weil ein Einzelergebnis keinen
            // Mittelwert hat, gegen den es zurueckfaellt.
            //
            // BEFUND A-F2.7 (07.09.2026): genau das stand hier — und es
            // widersprach der Ueberschrift darueber. Die Stufen sind ein
            // Indexschnitt auf der nach Listenzahl absteigend sortierten
            // Liste, und die Untertitel sagen das auch ("Die 3
            // meistgespielten", "Raenge 4-10 nach Listenzahl", "Raenge
            // 11-20 nach Listenzahl"). Die AUSWAHL war also richtig; die
            // Sortierung INNERHALB der Stufe war es nicht: sie ordnete
            // nach Ø-Platzierung, und der Leser sah unter "Die 3
            // meistgespielten" die Kacheln mit 3, dann 5, dann 6 Listen.
            //
            // Die Untertitel stehen in js/i18n.js und sind sachlich
            // richtig. Also wandert die Sortierung zur Beschriftung, nicht
            // umgekehrt: eine einzige Rangfolge nach Listenzahl ueber alle
            // vier Stufen, absteigend — dieselbe, aus der der Schnitt
            // oben entstanden ist.
            //
            // Die Ø-Platzierung ist damit nicht verloren, sie ist der
            // Stichentscheid bei gleicher Listenzahl. Als HAUPTordnung
            // trug sie ohnehin nicht: gemessen am letzten vollstaendigen
            // Datenstand (city_league_archetypes_comparison_M3.csv, 304
            // Archetypen) betraegt die gesamte Spreizung ueber die 20
            // gelisteten Decks 1,72 Plaetze, waehrend allein das
            // 95-%-Intervall des groessten Decks bei ±0,37 liegt.
            Object.keys(tierGroups).forEach((tierKey) => {
                tierGroups[tierKey].sort((a, b) => {
                    const nachListen = parseDeckCount(b) - parseDeckCount(a);
                    if (nachListen !== 0) return nachListen;
                    return parseDeckRank(a) - parseDeckRank(b);
                });
            });

            let heroHtml = '';
            if (topHeroArchetypes.length > 0) {
                heroHtml = `
                    <section class="tier-hero-section" aria-label="${escapeHtml(t('cl.heroAria'))}">
                        <div class="tier-hero-header">
                            <h2>${t('cl.heroTitle')}</h2>
                            <p>${t(window.currentCityLeagueFormat === 'past' ? 'cl.heroSubtitlePast' : 'cl.heroSubtitle')}</p>
                        </div>
                        <div class="tier-hero-grid">`;

                topHeroArchetypes.forEach((item, index) => {
                    const representativeCards = cardDataByArchetype[item.representativeVariant] || [];
                    const imageUrl = imageMap
                        ? getImageUrlFuzzy(item.representativeVariant, imageMap, item.variants)
                        : getArchetypeImage(item.representativeVariant, representativeCards);
                    const combinedMainEscaped = escapeHtmlAttr(escapeJsStr(item.key || item.label || item.representativeVariant || ''));
                    const combinedVariantsJsonEscaped = escapeHtmlAttr(escapeJsStr(encodeURIComponent(JSON.stringify(item.variants || []))));
                    /* BEFUND (Schlussabnahme 30.08.2026): die Heldenkachel
                       schrieb "Ø Rang 14,0", die Tabelle direkt darunter
                       "14,00" und "14,20" — dieselbe Groesse auf einem
                       Bildschirm in zwei Genauigkeiten. Zwei Stellen,
                       wie ueberall sonst bei Ø-Platzierungen. */
                    const avgRankText = Number.isFinite(item.weightedRank) && item.weightedRank < 999
                        ? item.weightedRank.toFixed(2)
                        : '0.00';
                    const variantCount = item.variants.length;
                    const variantLabel = variantCount === 1 ? t('cl.heroVariantSingular') : t('cl.heroVariantPlural');

                    heroHtml += `
                        <!-- BEFUND (Schlussabnahme 30.08.2026): die fuenf Kacheln
                             trugen onclick, aber weder tabindex noch role. Ueber
                             40 Tabulatorschritte gemessen: die Kette sprang vom
                             Zeitraum-Knopf direkt in Tier 1 — die Kacheln
                             dazwischen kamen nie vor. WCAG 2.1.1. -->
                        <div class="tier-hero-card" role="button" tabindex="0"
                             onclick="analyzeCombinedArchetype('${combinedMainEscaped}', '${combinedVariantsJsonEscaped}')"
                             onkeydown="if(event.key==='Enter'||event.key===' '){event.preventDefault();this.click();}">
                            ${imageUrl ? `<div class="tier-hero-bg" style="background-image: url('${imageUrl}')"></div>` : ''}
                            <div class="tier-hero-content">
                                <div class="archetype-card-header">
                                    <span class="archetype-rank-badge">#${index + 1}</span>
                                    <h3 class="archetype-card-title">${item.label}</h3>
                                </div>
                                <div class="tier-hero-meta">${variantCount} ${variantLabel}</div>
                                <div class="tier-hero-stats">
                                    <span class="stat-badge">${item.totalCount} ${t(item.totalCount === 1 ? 'cl.deckSingular' : 'cl.decks')}${/* F-23 (07.10.2026): Anteil wie bei Global, Nenner = alle Listen des Zeitraums */ (clGesamtListen > 0) ? ' · ' + _dezimal((item.totalCount / clGesamtListen * 100).toFixed(1)) + ' %' : ''}</span>
                                    <span class="stat-badge rank-performance-hint" title="${escapeHtml(t('cl.heroRankHint'))}">${t('cl.heroAvgRank')} ${_dezimal(avgRankText)}</span>
                                </div>
                            </div>
                        </div>`;
                });

                heroHtml += `
                        </div>
                    </section>`;
            }

            // Woraus das hier entsteht — eine Zeile, die es vorher nicht gab.
            const clGrundlage = `
                <p class="tier-grundlage">${escapeHtml(
                    t('tier.clBasis')
                        .replace('{listen}', clGesamtListen.toLocaleString(getLang() === 'de' ? 'de-DE' : 'en-US'))
                        .replace('{archetypen}', String(clArchetypen))
                        .replace('{einzel}', String(clEinzelstueck)))}</p>`;

            let html = heroHtml + clGrundlage + '<div class="tier-listen-huelle">';
            
            // Render each tier
            ['tier-1', 'tier-2', 'tier-3', 'tier-trending'].forEach(tierKey => {
                const decks = tierGroups[tierKey];
                if (decks.length === 0) return;
                const tierMeta = tierTitles[tierKey];
                const isTrending = tierKey === 'tier-trending';

                if (isTrending) {
                    html += `
                    <div class="tier-section ${tierKey}" id="${tierKey}">
                        <details>
                            <summary class="tier-trending-summary">
                                <h3 style="display:inline;">${tierMeta.title} <small>${tierMeta.subtitle}</small></h3>
                                <span class="tier-trending-count">${decks.length} ${t('cl.decks')}</span>
                            </summary>
                            <div class="deck-grid tier-deck-grid">`;
                } else {
                    html += `
                    <div class="tier-section ${tierKey}" id="${tierKey}">
                        <h3>${tierMeta.title} <small>${tierMeta.subtitle}</small></h3>
                        <div class="deck-grid tier-deck-grid">`;
                }

                decks.forEach(deck => {
                    const archetypeName = deck.archetype;
                    const deckName = archetypeName;
                    const isCurrentFormat = window.currentCityLeagueFormat === 'current';

                    // parseLocaleNumber, nicht parseFloat.
                    //
                    // Diese Felder kommen aus data/city_league_archetypes_comparison.csv
                    // und tragen ein deutsches Dezimalkomma — js/app-city-league.js:303
                    // schreibt sie ausdruecklich mit .replace('.', ','). parseFloat('23,08')
                    // ergibt 23: die Nachkommastellen fielen ab. Gemessen am 20.08.2026 am
                    // letzten vollstaendigen Datenstand: 143 falsche Oe-Platzierungen und
                    // 114 falsche Anteile, dazu 146 Aufwaertspfeile ohne echte Veraenderung.
                    //
                    // Heute unsichtbar, weil die City-League-Dateien seit der Rotation am
                    // 31.07.2026 leer sind — es schlaegt in der Sekunde durch, in der
                    // wieder Daten kommen. js/app-city-league.js:169 liest dieselben
                    // Felder seit jeher richtig; hier fehlte es.
                    const zahlAus = (typeof window.parseLocaleNumber === 'function')
                        ? window.parseLocaleNumber : parseFloat;
                    const currentRankValue = zahlAus(
                        isCurrentFormat
                            ? (deck.new_avg_placement || deck.avg_placement || deck.average_placement || 0)
                            : (deck.average_placement || deck.avg_placement || deck.new_avg_placement || 0)
                    , 0);
                    const currentShareValue = zahlAus(
                        isCurrentFormat
                            ? (deck.new_meta_share || deck.new_share || deck.share || deck.percentage_in_archetype || 0)
                            : (deck.share || deck.percentage_in_archetype || deck.new_meta_share || deck.new_share || 0)
                    , 0);
                    
                    // Get archetype image
                    const archetypeCards = fuzzyArchetypeLookup(archetypeName, cardDataByArchetype);
                    const imageUrl = imageMap
                        ? getImageUrlFuzzy(archetypeName, imageMap)
                        : getArchetypeImage(archetypeName, archetypeCards);
                    
                    // Deutsches Dezimalkomma. Die Werte kommen aus einer
                    // Datei mit Komma, werden zum Rechnen auf Punkt gedreht
                    // und standen danach als "8.1" auf einer deutschen Seite —
                    // waehrend die Karte daneben "54,0 %" schreibt.
                    const kommaAus = (x, n) => (getLang() === 'de'
                        ? x.toFixed(n).replace('.', ',') : x.toFixed(n));
                    /* NACHTRAG (Schlussabnahme 30.08.2026): eine
                       Nachkommastelle, waehrend die Tabellen derselben
                       Ansicht zwei zeigen ("13,7" ueber "13,67"). Eine
                       Ø-Platzierung hat auf dieser Seite zwei. */
                    const currentRank = currentRankValue > 0 ? kommaAus(currentRankValue, 2) : kommaAus(0, 2);
                    const currentShare = kommaAus(currentShareValue, 1);
                    const m3Deck = deck._fassungen ? deck._vorher : (window.m3BaselineData ? window.m3BaselineData[deckName] : null);

                    // Wie viele Listen stehen hinter dieser Zeile? Ohne diese
                    // Zahl sieht "Rank: 1.0" aus einer einzigen Liste genauso
                    // aus wie "Rank: 8.5" aus 608.
                    const listenN = parseDeckCount(deck);

                    let rankTrendClass = 'trend-neutral';
                    let shareTrendClass = 'trend-neutral';
                    let rankIcon = '';
                    let shareIcon = '';
                    let m3RankDisplay = '';
                    let m3ShareDisplay = '';
                    const isM4WithComparison = window.currentCityLeagueFormat === 'current' && !!m3Deck;

                    if (isM4WithComparison) {
                        // 1. Werte sicher als Zahlen extrahieren
                        const currentR = parseLocaleNumber(currentRankValue || 0, 0);
                        const previousR = m3Deck
                            ? parseLocaleNumber(m3Deck.average_placement || m3Deck.avg_placement || 0, 0)
                            : null;

                        const normalizedCurrentS = parseFloat(currentShareValue || 0);
                        const normalizedPreviousS = m3Deck
                            ? parseLocaleNumber(m3Deck.share || m3Deck.percentage_in_archetype || 0, 0)
                            : null;

                        let rankClass = "trend-neutral";
                        rankIcon = "\u2013";

                        // Ein Pfeil braucht einen Unterschied, den man
                        // behaupten kann (20.08.2026).
                        //
                        // Bis hierher genuegte `currentR !== previousR`: 8,46
                        // gegen 8,47 ergab einen roten Abwaertspfeil. Die
                        // gesamte Spreizung ueber alle gelisteten Archetypen
                        // betraegt 1,72 Plaetze, das 95-%-Intervall des
                        // groessten Decks +-0,37 — bei einem Hundertstel Platz
                        // ist ein Farbpfeil eine Behauptung ueber Rauschen.
                        //
                        // Jetzt braucht er beides: genug Listen auf beiden
                        // Seiten und mindestens einen halben Platz Unterschied.
                        // Sonst bleibt der neutrale Strich stehen, den es
                        // ohnehin schon gibt.
                        const vorherN = m3Deck ? parseDeckCount(m3Deck) : 0;
                        const genugListen = listenN >= CL_MIN_LISTEN_PFEIL
                                         && vorherN >= CL_MIN_LISTEN_PFEIL;
                        if (Number.isFinite(currentR) && Number.isFinite(previousR) && previousR > 0
                            && genugListen && Math.abs(currentR - previousR) >= CL_MIN_DIFF_PFEIL) {
                            // TCG LOGIK: Kleinerer Rang = Besser (Aufstieg)
                            if (currentR < previousR) {
                                // Beispiel: 7.0 (M4) < 8.5 (M3) -> Verbesserung!
                                rankIcon = "▲";
                                rankClass = "trend-positive"; // Grün
                            } else if (currentR > previousR) {
                                // Beispiel: 9.0 (M4) > 8.5 (M3) -> Verschlechterung!
                                rankIcon = "▼";
                                rankClass = "trend-negative"; // Rot
                            }
                        }
                        rankTrendClass = rankClass;

                        // 3. SHARE-TREND (Höher ist besser!)
                        let shareClass = "trend-neutral";
                        shareIcon = "\u2013";
                        // Dieselbe Schwelle fuer den Anteil: 0,1 Prozentpunkte.
                        // Darunter bewegt sich ein Archetyp mit 20 Listen schon
                        // durch eine einzige Liste mehr oder weniger.
                        const CL_MIN_DIFF_ANTEIL = 0.1;
                        if (normalizedPreviousS !== null
                            && Math.abs(normalizedCurrentS - normalizedPreviousS) >= CL_MIN_DIFF_ANTEIL) {
                            if (normalizedCurrentS > normalizedPreviousS) {
                                // Mehr Marktanteil
                                shareIcon = "▲";
                                shareClass = "trend-positive";
                            } else if (normalizedCurrentS < normalizedPreviousS) {
                                // Weniger Marktanteil
                                shareIcon = "▼";
                                shareClass = "trend-negative";
                            }
                        }
                        shareTrendClass = shareClass;

                        const _komma = (x, n) => (getLang() === 'de'
                            ? x.toFixed(n).replace('.', ',') : x.toFixed(n));
                        // V2-17 (DA-40): „M3“ war ein alter interner Name fuer das
                        // vergangene Format der City League. Jetzt steht da, was es ist.
                        const _vorLbl = getLang() === 'de' ? 'vorher' : 'prev.';
                        const _vorTitel = escapeHtml(getLang() === 'de'
                            ? 'Wert im vergangenen Format der City League (Vergangene Formate)'
                            : 'Value in the previous City League format (Past formats)');
                        m3RankDisplay = Number.isFinite(previousR)
                            ? `<span class="stat-compare-value" title="${_vorTitel}">(${_vorLbl} ${_komma(previousR, 1)})</span>`
                            : '';
                        m3ShareDisplay = Number.isFinite(normalizedPreviousS)
                            ? `<span class="stat-compare-value" title="${_vorTitel}">(${_vorLbl} ${_komma(normalizedPreviousS, 1)}%)</span>`
                            : '';
                    }

                    // Die Zahl, die alles andere traegt, stand nicht auf der
                    // Karte: aus wie vielen Listen kommen Platzierung und
                    // Anteil? Am gemessenen Datenstand haben 128 von 304
                    // Archetypen genau EINE, der Median liegt bei zwei. Eine
                    // Platzierung aus einer Liste ist keine Ø-Platzierung, sie
                    // ist ein Ergebnis. Sie steht jetzt daneben, und unter der
                    // Schwelle traegt sie den Zusatz.
                    const listenText = (getLang() === 'de'
                        ? `${listenN.toLocaleString('de-DE')} ${listenN === 1 ? 'Liste' : 'Listen'}`
                        : `${listenN.toLocaleString('en-US')} ${listenN === 1 ? 'list' : 'lists'}`);
                    const duenn = listenN > 0 && listenN < CL_MIN_LISTEN_PFEIL;
                    const duennTitel = escapeHtml(t('tier.clThinSampleTip')
                        .replace('{n}', String(CL_MIN_LISTEN_PFEIL)));

                    const statsHtml = `
                        <div class="deck-banner-stats" style="display: flex; flex-direction: column; align-items: flex-start;">
                            <span class="stat-badge rank-performance-hint" style="background: var(--tint-warn); color: var(--tint-warn-ink);" title="${escapeHtml(t('cl.heroRankHint'))}">
                                ${escapeHtml(t('tier.clRank'))}: ${currentRank} ${m3RankDisplay} ${isM4WithComparison ? `<span class="trend-icon ${rankTrendClass}">${rankIcon}</span>` : ''}
                            </span>
                            <span class="stat-badge">
                                ${escapeHtml(t('tier.clShare'))}: ${currentShare}% ${m3ShareDisplay} ${isM4WithComparison ? `<span class="trend-icon ${shareTrendClass}">${shareIcon}</span>` : ''}
                            </span>
                            ${listenN > 0 ? `<span class="stat-badge tier-listen-n${duenn ? ' tier-listen-duenn' : ''}"${duenn ? ` title="${duennTitel}"` : ''}>${escapeHtml(listenText)}${duenn ? ` · ${escapeHtml(t('tier.clThinSample'))}` : ''}</span>` : ''}
                        </div>
                    `;
                    
                    const archetypeEscaped = escapeHtmlAttr(escapeJsStr(deck._ziel || archetypeName));
                    
                    html += `
                        <div class="deck-banner-card" role="button" tabindex="0"
                             onclick="navigateToAnalysisWithDeck('${archetypeEscaped}')"
                             onkeydown="if(event.key==='Enter'||event.key===' '){event.preventDefault();navigateToAnalysisWithDeck('${archetypeEscaped}');}"
                             title="Click to open Deck Analysis">
                            ${imageUrl ? `<div class="deck-banner-bg" style="background-image: url('${imageUrl}')"></div>` : ''}
                            <div class="deck-banner-content">
                                <div class="deck-banner-name">${typeof window.cityLeagueDeckHtml === 'function' ? window.cityLeagueDeckHtml(deck) : escapeHtml(archetypeName)}</div>
                                ${statsHtml}
                            </div>
                        </div>`;
                });
                
                if (isTrending) {
                    html += `
                            </div>
                        </details>
                    </div>`;
                } else {
                    html += `
                        </div>
                    </div>`;
                }
            });
            
            html += '</div>';
            
            // Inject into dedicated mount when available, fallback to prepend.
            const tierMount = document.getElementById('cityLeagueTierSections');
            if (tierMount) {
                tierMount.innerHTML = html;
            } else {
                content.innerHTML = html + content.innerHTML;
            }
        }
        
        /* Gibt es fuer diesen Meta ueberhaupt einen Labs-Auszug?
         *
         * BEFUND (30.08.2026): hier stand ein HEAD auf
         * data/labs_tournament_decks_<laufender Meta>.csv. Der Auszug
         * entsteht erst, wenn Labs-Daten mit diesem Meta-Wert ankommen —
         * fuer den laufenden Meta gibt es ihn also noch nicht, und jeder
         * Seitenaufruf hinterliess `404 labs_tournament_decks_TEF-PBL.csv`
         * in der Konsole. Abgefangen war das sauber; die Meldung stand
         * trotzdem da, und wer echte Fehler sucht, sucht sie zwischen
         * solchen Zeilen.
         *
         * Das Verzeichnis wird bei jedem Scraper-Lauf aus den tatsaechlich
         * geschriebenen Dateien neu erzeugt (labs_tournament_scraper.py,
         * _schreibe_labs_verzeichnis) und kann deshalb nicht veralten,
         * ohne dass die Dateien danebenliegen. Fehlt es, wird nichts
         * behauptet: dann gibt es auch keinen Auszug. */
        let _labsVerzeichnis = null;
        async function labsAuszugVorhanden(metaKey) {
            if (_labsVerzeichnis === null) {
                try {
                    const r = await fetch(`${BASE_PATH}labs_tournament_decks_verzeichnis.json?t=${Date.now()}`);
                    _labsVerzeichnis = r.ok ? ((await r.json()).meta_keys || []) : [];
                } catch (_e) { _labsVerzeichnis = []; }
            }
            return _labsVerzeichnis.indexOf(String(metaKey).toUpperCase()) !== -1;
        }

        /**
         * Render Tier List for Current Meta (Global)
         * Includes Top Archetypes hero section + Tier 1-3 + Rogue banners.
         * Clicking navigates to Deck Analysis (global) tab.
         */
        async function renderCurrentMetaTierList() {
            const container = document.getElementById('currentMetaContent');
            if (!container) return;
            
            // Load CSV data
            let metaData = [];
            let cardDataByArchetype = {};
            const timestamp = Date.now();
            
            try {
                metaData = await fetchAndParseCSV(`${BASE_PATH}limitless_online_decks_comparison.csv?t=${timestamp}`);
                
                // Load card data for images
                const cardsData = await loadCurrentMetaRowsWithFallback({ forceRefresh: true });

                // Group cards by archetype
                cardsData.forEach(card => {
                    const arch = card.archetype;
                    if (!cardDataByArchetype[arch]) cardDataByArchetype[arch] = [];
                    cardDataByArchetype[arch].push(card);
                });

                // Build normalized lookup for fuzzy archetype matching
                // Handles apostrophe differences (N's vs Ns), "ex" suffix, etc.
                window._cardArchetypeNormalizedMap = {};
                const allArchKeys = Object.keys(cardDataByArchetype);
                allArchKeys.forEach(key => {
                    const norm = _normArchName(key);
                    window._cardArchetypeNormalizedMap[norm] = key;
                });
            } catch (e) {
                console.warn('Could not load meta data for tier list:', e);
                return;
            }
            
            if (metaData.length === 0) return;

            /* DA-47 (D3-01, 05.10.2026): die Vergleichsdatei fuehrt nur
               new_winrate = S/(S+N+U). Die Bilanzen stehen in
               limitless_online_decks.csv (derselbe Lauf); daraus wird die
               Win-Rate der Seite S/(S+N). Fehlt die Bilanz, bleibt die
               Zahl der Vergleichsdatei stehen und traegt ihre Konvention. */
            const _onlineBilanz = {};
            try {
                const _rows = await fetchAndParseCSV(`${BASE_PATH}limitless_online_decks.csv`);
                (_rows || []).forEach(r => {
                    const k = String(r.deck_name || '').trim();
                    if (k) _onlineBilanz[k] = { s: parseInt(r.wins, 10) || 0, n: parseInt(r.losses, 10) || 0, u: parseInt(r.ties, 10) || 0 };
                });
            } catch (_e) { /* ohne Bilanzen bleibt die alte Zahl */ }
            const _wrOhneU = (name) => {
                const b = _onlineBilanz[String(name || '').trim()];
                return (b && (b.s + b.n) > 0) ? b.s / (b.s + b.n) * 100 : null;
            };
            
            // Normalisiere alle Decks und sortiere nach Share (absteigend)
            // parseLocaleNumber, nicht parseFloat: die Vergleichsdatei
            // schreibt deutsche Dezimalkommas ("7,76"), und parseFloat
            // schneidet dort ab — aus 7,76 wurde 7, aus 6,04 wurde 6.
            // Sichtbar war das als "Dragapult 6,0 %" neben 5,88 % in den
            // Rohdaten und als die ±1,0-Sprünge in Improvers/Decliners,
            // die aus der Differenz zweier abgeschnittener Ganzzahlen
            // entstanden.
            const normalizedDecks = metaData.map(deck => {
                const _name = deck.deck_name || deck.archetype;
                const _ohne = _wrOhneU(_name);
                const _mit = parseLocaleNumber(deck.new_winrate, 0);
                const _b = _onlineBilanz[String(_name || '').trim()] || null;
                return {
                archetype: _name,
                share: parseLocaleNumber(deck.new_share, 0),
                new_share: parseLocaleNumber(deck.new_share, 0),
                old_share: parseLocaleNumber(deck.old_share, 0),
                winrate: _ohne != null ? _ohne : _mit,
                /* DA-101: `winrate` (S/(S+N)) sortiert nur in Tiers, gezeigt wird winrateMitU wie bei Limitless. */
                winrateMitU: (_b && (_b.s + _b.n + _b.u) > 0) ? _b.s / (_b.s + _b.n + _b.u) * 100 : _mit,
                bilanz: _b,
                new_winrate: _ohne != null ? _ohne : _mit,
                count_change: parseInt(deck.count_change || 0),
                new_count: parseInt(deck.new_count || 0)
            };
            });
            normalizedDecks.sort((a, b) => b.share - a.share);

            // ===================== HERO SECTION =====================
            const combinedHeroMap = new Map();
            normalizedDecks.forEach(deck => {
                const archetypeName = String(deck.archetype || '').trim();
                if (!archetypeName) return;

                const mainKey = getCombinedMainArchetypeLabel(archetypeName);
                if (!mainKey) return;

                const deckCount = deck.new_count || 0;
                const winrate = deck.winrate || 0;
                const share = deck.share || 0;

                if (!combinedHeroMap.has(mainKey)) {
                    combinedHeroMap.set(mainKey, {
                        key: mainKey,
                        label: toTitleCaseWords(mainKey),
                        totalCount: 0,
                        totalShare: 0,
                        weightedWinrateSum: 0,
                        siege: 0, niederlagen: 0, unentschieden: 0, mitBilanz: true,
                        variants: [],
                        representativeVariant: archetypeName,
                        representativeDeckCount: 0
                    });
                }

                const group = combinedHeroMap.get(mainKey);
                group.totalCount += deckCount;
                group.totalShare += share;
                group.weightedWinrateSum += winrate * Math.max(1, deckCount);
                if (deck.bilanz) { group.siege += deck.bilanz.s; group.niederlagen += deck.bilanz.n; group.unentschieden += deck.bilanz.u || 0; }
                else group.mitBilanz = false;
                group.variants.push(archetypeName);

                if (deckCount > group.representativeDeckCount) {
                    group.representativeVariant = archetypeName;
                    group.representativeDeckCount = deckCount;
                }
            });

            const topHeroArchetypes = Array.from(combinedHeroMap.values())
                .sort((a, b) => b.totalShare - a.totalShare)
                .slice(0, 5)
                .map(item => ({
                    ...item,
                    // DA-47/DA-101: Familie = Summe der Bilanzen, S/(S+N+U) wie bei
                    // Limitless — nicht der Mittelwert der Varianten-Quoten.
                    weightedWinrate: (item.mitBilanz && (item.siege + item.niederlagen) > 0)
                        ? item.siege / (item.siege + item.niederlagen + item.unentschieden) * 100
                        : (item.totalCount > 0 ? (item.weightedWinrateSum / item.totalCount) : 0)
                }));

            let heroHtml = '';
            if (topHeroArchetypes.length > 0) {
                /* DER EIGENE KOPF DIESES BLOCKS IST AM 01.09.2026 WEGGEFALLEN.
                 *
                 * Er trug zwei Zeilen: "Top-Archetypen" und darunter
                 * "Meistgespielte Deck-Varianten (Global)". Beide standen
                 * direkt unter der Abschnittsueberschrift von
                 * js/ds-sections.js, die seither "Die meistgespielten Decks"
                 * heisst — drei Ueberschriften uebereinander fuer eine
                 * Kachelreihe. Gemeldet: "den Zusatz 'meistgespielte
                 * Deckvarianten global' kann meiner Meinung nach weg."
                 *
                 * Der Name bleibt am Abschnitt selbst haengen (aria-label),
                 * damit ein Vorlesegeraet den Block weiter benennen kann. */
                const heroTitle = typeof t === 'function' ? t('currentMeta.topArchetypes') : 'Top Archetypes';

                heroHtml = `
                    <section class="tier-hero-section" aria-label="${heroTitle}">
                        <div class="tier-hero-grid">`;

                topHeroArchetypes.forEach((item, index) => {
                    const representativeCards = fuzzyArchetypeLookup(item.representativeVariant, cardDataByArchetype);
                    const imageUrl = getArchetypeImage(item.representativeVariant, representativeCards);
                    const combinedMainEscaped = escapeHtmlAttr(escapeJsStr(item.key || item.label || item.representativeVariant || ''));
                    const combinedVariantsJsonEscaped = escapeHtmlAttr(escapeJsStr(encodeURIComponent(JSON.stringify(item.variants || []))));
                    const winrateText = Number.isFinite(item.weightedWinrate) && item.weightedWinrate > 0
                        ? item.weightedWinrate.toFixed(1)
                        : '0.0';
                    const shareText = item.totalShare > 0 ? item.totalShare.toFixed(1) : '0.0';
                    const variantCount = item.variants.length;
                    const variantLabel = variantCount === 1
                        ? (getLang() === 'de' ? 'Variante' : 'Variant')
                        : (getLang() === 'de' ? 'Varianten' : 'Variants');

                    /* ── JEDE QUOTE TRAEGT IHREN NENNER ──────────────────
                     *
                     * BEFUND (Team A, 06.09.2026, beim Durchgang durch alle
                     * fuenfzehn Ansichten): die fuenf Kacheln der Startseite
                     * zeigten "WR 52,4 %" ohne jede Angabe, worauf die Zahl
                     * beruht. Der Tooltip sagte "Gewichtete durchschnittliche
                     * Win Rate" — also WAS gerechnet wurde, aber nicht
                     * WORUEBER.
                     *
                     * Das sind die prominentesten Zahlen der ganzen Seite:
                     * das Erste, was ein Besucher sieht. Und die Hausregel
                     * dieses Projekts lautet "jede Quote traegt ihren
                     * Nenner" — sie steht seit Monaten in der Heatmap, in
                     * den Tier-Kacheln und in den Matchup-Zeilen. Hier
                     * fehlte sie.
                     *
                     * Der Nenner ist `totalCount`: die Zahl der Antritte,
                     * mit der die Win Rate oben auch gewichtet wird
                     * (`weightedWinrateSum += winrate * deckCount`). Damit
                     * steht neben der Zahl genau die Menge, aus der sie
                     * gebildet ist — nicht irgendeine andere.
                     *
                     * Ohne Antritte (0) bleibt der Zusatz weg statt eine
                     * Null zu behaupten: "WR 52,4 % · 0" waere schlimmer
                     * als gar nichts. */
                    const antritte = Number(item.totalCount) || 0;
                    /* `fmtHalb`, nicht gerundet: halbe Antritte sind in dieser
                       Datei echt (Turniere der zweiten Woche zaehlen 0,5) —
                       der Kommentar bei der Funktion oben erklaert, was das
                       Runden hier schon einmal angerichtet hat. */
                    const nZahl = antritte > 0 ? fmtHalb(antritte) : '';
                    /* UI-17 (27.09.2026, Hausi): die Zahl hinter der WR
                       steht nicht mehr auf der Kachel, nur noch im Hinweis. */
                    /* Die Plakette schreibt „WR" — eine Kurzform. Zulaessig
                       ist sie nur mit einem Hinweis, der den vollen Namen UND
                       die Formel nennt; den liefert tierQuotenHinweis(). Die
                       Zahl ist der mit den Antritten gewichtete Mittelwert der
                       Spalte new_winrate, also MIT_UNENTSCHIEDEN. */
                    const wrTitel = tierQuotenHinweis('mitUnentschieden') + '  ' + (getLang() === 'de'
                        ? (item.mitBilanz
                            ? `Bilanz aller Varianten zusammen (W-L-T): ${item.siege.toLocaleString('de-DE')}–${item.niederlagen.toLocaleString('de-DE')}–${item.unentschieden.toLocaleString('de-DE')}${antritte > 0 ? `, über ${nZahl} Listen` : ''}.`
                            : (antritte > 0 ? `Gewichteter Durchschnitt über ${nZahl} Listen.` : 'Gewichteter Durchschnitt.'))
                        : (item.mitBilanz
                            ? `Record of all variants combined (W-L-T): ${item.siege.toLocaleString('en-US')}–${item.niederlagen.toLocaleString('en-US')}–${item.unentschieden.toLocaleString('en-US')}${antritte > 0 ? `, across ${nZahl} entries` : ''}.`
                            : (antritte > 0 ? `Weighted average across ${nZahl} entries.` : 'Weighted average.')));

                    heroHtml += `
                        <div class="tier-hero-card" role="button" tabindex="0"
                             onclick="navigateToCMAnalysisWithCombinedDeck('${combinedMainEscaped}', '${combinedVariantsJsonEscaped}')"
                             onkeydown="if(event.key==='Enter'||event.key===' '){event.preventDefault();this.click();}">
                            ${imageUrl ? `<div class="tier-hero-bg" style="background-image: url('${imageUrl}')"></div>` : ''}
                            <div class="tier-hero-content">
                                <div class="archetype-card-header">
                                    <span class="archetype-rank-badge">#${index + 1}</span>
                                    <h3 class="archetype-card-title">${item.label}</h3>
                                </div>
                                <div class="tier-hero-meta">${variantCount} ${variantLabel}</div>
                                <div class="tier-hero-stats">
                                    <span class="stat-badge" title="${variantCount > 1
                                        ? (getLang() === 'de'
                                            ? `Summe über ${variantCount} Varianten. Die einzelne Variante steht weiter unten in der Tabelle und ist entsprechend kleiner.`
                                            : `Sum across ${variantCount} variants — the individual variant is smaller and listed in the table below.`)
                                        : (getLang() === 'de' ? 'Eine einzelne Variante' : 'Single variant')}">${
                                        fmtPct(parseFloat(shareText))}</span>
                                    <span class="stat-badge" title="${escapeHtmlAttr(wrTitel)}" data-quote-konvention="mitUnentschieden">WR ${fmtPct(parseFloat(winrateText))}</span>
                                </div>
                            </div>
                        </div>`;
                });

                heroHtml += `
                        </div>
                    </section>`;
            }

            // ===================== TIER SECTIONS =====================
            const tierGroups = { 'tier-1': [], 'tier-2': [], 'tier-3': [], 'tier-trending': [] };

            // Best-effort labs tournament data for the current meta. If
            // the per-meta CSV exists, computeTierScore weights it as the
            // strongest signal (user explicit ask: "Sobald wir Labs Daten
            // … haben sollten die natürlich den meisten impact auf die
            // Tier Einordnung haben"). Missing file is fine — score
            // collapses to share + Bayesian-shrunk WR.
            let labsByName = null;
            try {
                const fw = (typeof window !== 'undefined') ? window._formatWindow : null;
                const metaKey = (fw && fw.oldest_legal_set && fw.current_set)
                    ? `${String(fw.oldest_legal_set).toUpperCase()}-${String(fw.current_set).toUpperCase()}`
                    : null;
                if (metaKey && await labsAuszugVorhanden(metaKey)) {
                    const labsUrl = `${BASE_PATH}labs_tournament_decks_${metaKey}.csv?t=${timestamp}`;
                    // KOMMA, nicht Semikolon. fetchAndParseCSV trennt per
                    // Vorgabe an ';' — das ist die Schreibweise der eigenen
                    // Exporte (limitless_online_decks_comparison.csv &Co.).
                    // Die Labs-Auszuege kommen aus einer anderen Quelle und
                    // trennen an ','; app-past-meta.js gibt das an seiner
                    // Ladestelle ausdruecklich mit (_pmLoadLabsCsv, :1523),
                    // hier fehlte es.
                    //
                    // BEFUND 01.09.2026: mit ';' geparst wird die Datei zu 44
                    // Zeilen mit EINEM Feld, dessen Schluessel die ganze
                    // Kopfzeile ist. `deck_name` ist damit undefined,
                    // aggregateLabsRowsByDeck ueberspringt jede Zeile, und
                    // labsByName ist ein leeres Objekt. Kein Fehler, keine
                    // Meldung — computeTierScore bekommt schlicht nie einen
                    // Treffer und faellt auf Anteil + Winrate zurueck.
                    //
                    // Wirkung, gemessen an TEF-PBL (Worlds, 44 Decks, 33
                    // davon ueber der 15-Partien-Schwelle):
                    //   Tier 1  Grimmsnarl Froslass raus, Dragapult Dusknoir rein
                    //   Tier 2  vier von neun Plaetzen anders (Crustle,
                    //           Lucario Hariyama, Mega Chandelure,
                    //           Rocket's Mewtwo steigen aus Tier 3 auf)
                    // Das ist genau das, was der Kommentar unten verspricht:
                    // "computeTierScore weights it as the strongest signal".
                    const labsRows = await fetchAndParseCSV(labsUrl, ',');
                    labsByName = aggregateLabsRowsByDeck(labsRows);
                }
            } catch (_e) { /* labs missing — share + WR only */ }

            // Composite tier score per deck (replaces pure share-DESC
            // sort that landed 44 %-WR Mega Greninja in Tier 1).
            normalizedDecks.forEach(d => { d._tierScore = computeTierScore(d, labsByName); });
            normalizedDecks.sort((a, b) => b._tierScore.score - a._tierScore.score);

            // Tier-Einteilung mit festen Limits und Mindestspielanzahl.
            // Alle Tier 1-3 Decks muessen einen Mindestanteil an der GROESSTEN
            // Listenzahl des Felds erreichen.
            //
            // BEFUND B6 (07.09.2026): der alte Kommentar sagte "der
            // Spielanzahl des Rang-1-Decks", und derselbe Wortlaut stand im
            // Erklaersatz auf der Seite. _maxCount ist aber das Maximum ueber
            // ALLE new_count, nicht die Listenzahl des nach Score
            // erstplatzierten Decks. Heute faellt beides auf dasselbe Deck
            // (Dragapult), bei anderen Daten nicht. Der Nachbartext in
            // js/app-city-league.js:1093 hatte es von Anfang an richtig:
            // "10 % des groessten Archetyps".
            const MINDEST_ANTEIL_GROESSTER = 0.10;
            const _maxCount = normalizedDecks.reduce((m, d) => Math.max(m, d.new_count || 0), 0);
            const minCountThreshold = _maxCount * MINDEST_ANTEIL_GROESSTER;

            const T1_MAX = 6;
            const T2_MAX = 9;
            const T3_MAX = 12;
            const T1_MIN_SHARE = 4.0;   // still must be played
            const T1_MIN_WR    = 49.0;  // shrunk-WR (or labs WR) floor — no "Tier 1 with 44 %"

            let t1 = 0, t2 = 0, t3 = 0;
            normalizedDecks.forEach((deck) => {
                const meetsMinCount = (deck.new_count || 0) >= minCountThreshold;
                const sc = deck._tierScore;
                const labsWR = (sc.labsHit && labsByName && labsByName[deck.archetype])
                    ? (labsByName[deck.archetype].winPct || 0) : 0;
                // Quality gate for Tier 1: either the Bayesian-shrunk
                // online WR or the labs tournament WR has to clear 49 %.
                // Without this floor, popular-but-losing decks
                // (Mega Greninja 6 %/44 % case) stay in Tier 1 just
                // for being played a lot.
                //
                // BEIDE Werte muessen auf derselben Skala liegen, bevor sie
                // gegen dieselbe Schwelle geprueft werden. sc.adjWR beruht auf
                // deck.winrate, also der Ladder-Konvention W/(W+L+T);
                // labsWR kam bis zum 17.08.2026 aus einer dritten Formel und
                // lag dadurch systematisch hoeher — die Huerde war auf der
                // Labs-Seite rund 2,4 pp weicher, und welcher Pfad griff, hing
                // allein davon ab, ob eine Labs-Datei existierte. labsByName
                // liefert jetzt winPct in derselben Konvention wie die Ladder.
                const wrFloorOK = sc.adjWR >= T1_MIN_WR || labsWR >= T1_MIN_WR;
                const tier1Eligible = meetsMinCount
                                   && deck.share >= T1_MIN_SHARE
                                   && wrFloorOK;

                if (t1 < T1_MAX && tier1Eligible) {
                    tierGroups['tier-1'].push(deck);
                    t1++;
                } else if (t2 < T2_MAX && meetsMinCount) {
                    tierGroups['tier-2'].push(deck);
                    t2++;
                } else if (t3 < T3_MAX && meetsMinCount) {
                    tierGroups['tier-3'].push(deck);
                    t3++;
                } else {
                    tierGroups['tier-trending'].push(deck);
                }
            });
            
            // UI-15/20/21/22 (27.09.2026, Hausi): keine Zusatztexte mehr.
            // „Tier 1" sagt schon, was „Beherrschen das Meta" sagen
            // wollte; der Rogue-Block heisst nur noch „Rogue". Die
            // Einteilung selbst (Schwellen oben) bleibt unveraendert.
            const tierTitles = {
                'tier-1':        { title: 'Tier 1' },
                'tier-2':        { title: 'Tier 2' },
                'tier-3':        { title: 'Tier 3' },
                'tier-trending': { title: 'Rogue' }
            };
            
            // Limit trending decks to top 20
            if (tierGroups['tier-trending'].length > 20) {
                tierGroups['tier-trending'] = tierGroups['tier-trending'].slice(0, 20);
            }

            /* UI-153 (Hausi 27.10.2026): die Deck-Analyse zeigt die Decks der
               Tier 1 bis 3 als Sprite-Knoepfe zur Schnellwahl. Die Einteilung
               entsteht nur hier — sie wird nicht ein zweites Mal gerechnet,
               sondern hier abgelegt und per Ereignis gemeldet. */
            window._cmTierGruppen = ['tier-1', 'tier-2', 'tier-3'].map(function (k) {
                return { tier: k, namen: (tierGroups[k] || []).map(function (d) { return d.archetype; }) };
            });
            document.dispatchEvent(new CustomEvent('cm:tierGruppen'));

            // DIE DECK-SUCHE STAND HIER BIS ZUM 01.09.2026.
            //
            // Gemeldet: "darunter ist auch noch eine Suchleiste, die
            // ueberhaupt gar keine Funktion hat". Das stimmte, und der
            // Grund war der Umbau in Abschnitte: das Feld filterte
            // .deck-banner-card, und die stehen seit dem 18.08.2026
            // allesamt im Abschnitt "Tier-Liste" — der faengt
            // zugeklappt an. Wer im obersten Abschnitt tippte, filterte
            // also etwas, das er nicht sehen konnte.
            //
            // Das Feld ist deshalb weg und nicht repariert: eine Suche
            // ueber 138 Decks gehoert in den Abschnitt, in dem die 138
            // Decks stehen, nicht ueber die drei Kacheln ganz oben. Der
            // Gedanke ist in docs/geparkte-features.md notiert.

            // ============================================================
            // Side-by-side Overall vs Top-8 panel — pulls from the new
            // online_tournament_top8_decks.csv (Predictor 2.0 source).
            // Graceful fallback to empty string when the CSV isn't
            // available yet (older deploys / fresh clones). Stacks
            // vertically on mobile via CSS.
            // ============================================================
            let overallTop8Html = '';
            let fieldConv = null;   // Feld-Durchschnitt für die Kennzahl-Kachel
            try {
                const t8resp = await fetch(`${BASE_PATH}online_tournament_top8_decks.csv?t=${timestamp}`);
                if (t8resp.ok) {
                    const t8rows = await fetchAndParseCSV(`${BASE_PATH}online_tournament_top8_decks.csv?t=${timestamp}`);
                    const totalBrought = t8rows.reduce((s, r) => s + parseLocaleNumber(r.total_brought_weighted || '0', 0), 0) || 1;
                    /* ZWEI ZAEHLUNGEN, ZWEI AUFGABEN (02.09.2026).
                       Die Datei fuehrt die Antritte doppelt: einmal roh
                       (`total_brought`) und einmal nach Aktualitaet
                       gewichtet (`total_brought_weighted`, Turniere der
                       letzten sieben Tage zaehlen 1,0, aeltere 0,5).

                       Gemeldet: "wie kann es hier ,5 Antritte geben?
                       entweder man hat teilgenommen oder nicht aber halb
                       teilnehmen geht nicht." Zu Recht — 532,5 ist keine
                       Teilnehmerzahl. Die Gewichtung hat ihren Sinn in der
                       QUOTE (frische Turniere sollen schwerer wiegen), aber
                       nichts in einer Zahl, ueber der "Antritte" steht.

                       Also: angezeigt wird die rohe Zahl, gerechnet wird
                       weiter mit der gewichteten. Solange eine Datei die
                       rohen Spalten noch nicht hat (sie kommen mit dem
                       naechsten Wochenlauf), faellt die Anzeige auf den
                       gewichteten Wert zurueck und die Ueberschrift sagt
                       das — eine halbe Zahl unter einer Ueberschrift, die
                       sie nicht erklaert, kommt nicht zurueck. */
                    /* ALLES ODER NICHTS, und nur brauchbare Zahlen.

                       Stand bis zum 02.09.2026 auf `.some(... !== '')`:
                       eine einzige gefuellte Zeile schaltete die gezaehlte
                       Anzeige fuer ALLE ein, und "abc" oder "0" galten als
                       Zaehlung. Die Pruefung selbst steht seit derselben
                       Runde in app-utils.js — eine ganze Zahl in JEDER
                       Zeile, Antritte ueber null, Cuts nicht darueber. */

                    /* Die Quote aus DEN Zahlen, die daneben stehen.

                       Nicht aus einer dritten Quelle: eine Zeile, deren
                       Prozentwert sich aus ihren eigenen zwei Zahlen
                       nicht ergibt, kann niemand nachrechnen — und genau
                       das ist an dieser Ansicht schon zweimal
                       beanstandet worden. */
                    const quoteAus = (d) => {
                        const b = (d.broughtAnzeige != null) ? d.broughtAnzeige : d.brought;
                        const c = (d.top8Anzeige != null) ? d.top8Anzeige : d.top8;
                        return b > 0 ? (c / b) * 100 : 0;
                    };
                    /* BEFUND DER ABNAHME (02.09.2026): hier stand ein
                       DRITTES, lockereres Tor. Es prueft nur, ob die
                       SUMME der Antritte ueber null liegt — nicht, ob
                       jede Zeile Antritte hat und ob die Cuts nicht
                       ueber den Antritten liegen. Eine einzige kaputte
                       Scraper-Zeile hatte damit gereicht, um die
                       Tabelle als einzige Ansicht auf gezaehlten Zahlen
                       stehenzulassen, waehrend die drei anderen
                       zurueckfallen. Derselbe Fehler, nur eine Ansicht
                       weiter. Jetzt dasselbe Tor wie ueberall sonst. */
                    const hatRoh = (typeof window.gezaehlteZeilen === 'function')
                        && window.gezaehlteZeilen(t8rows).hatRoh;
                    const enriched = t8rows.map(r => {
                        const brought = parseLocaleNumber(r.total_brought_weighted || '0', 0);
                        const top8 = parseLocaleNumber(r.top8_count_weighted || '0', 0);
                        const broughtRoh = parseLocaleNumber(r.total_brought || '0', 0);
                        const top8Roh = parseLocaleNumber(r.top8_count || '0', 0);
                        return {
                            name: r.deck_name,
                            broughtPct: (brought / totalBrought) * 100,
                            brought: brought,
                            top8: top8,
                            // Was auf den Schirm geht. Ohne rohe Spalte der
                            // gewichtete Wert — dann traegt die Ueberschrift
                            // das Wort "gewichtet".
                            // Kein Ersatzwert, wenn die gezaehlte Zahl fehlt.
                            // Der gewichtete Wert IST keine Antrittszahl —
                            // "wenn das keine verlässliche Zahl ist, dann weg
                            // damit". Dann steht dort ein Strich und der
                            // Hinweis sagt, warum.
                            broughtAnzeige: hatRoh ? broughtRoh : null,
                            top8Anzeige:    hatRoh ? top8Roh    : null,
                            /* BEFUND DER ABNAHME (02.09.2026): hier stand
                               die Spalte `top8_conv_rate` aus der Datei —
                               die GEWICHTETE Quote. Daneben stehen seit
                               dem 01.09. die GEZAEHLTEN Antritte und
                               Top-8-Zahlen. In einer Zeile standen damit
                               120, 1.172 und 10,5 % — und 120/1172 sind
                               10,2 %. Der Eingangsblock zeigte fuer
                               dasselbe Deck 10,2 %; zwei Reiter, zwei
                               Zahlen.

                               Die Quote kommt jetzt aus genau den beiden
                               Zahlen, die die Zeile zeigt. Fehlen die
                               Zaehlungen, sind es die gewichteten — dann
                               stehen daneben auch die gewichteten. */
                            top8ConvPct: quoteAus({
                                brought, top8,
                                broughtAnzeige: hatRoh ? broughtRoh : null,
                                top8Anzeige:    hatRoh ? top8Roh    : null,
                            }),
                        };
                    });
                    _antritteRoh = hatRoh;
                    // Hier standen bis zum 20.08.2026 drei Ranglisten
                    // (overallTop, top8Top, convTop) und ein renderRow. Die
                    // drei Tabellen sind am 19.08. in der Meta-Performance
                    // aufgegangen; die Variablen blieben stehen und wurden von
                    // niemandem mehr gelesen. Gefaehrlich war daran nicht der
                    // tote Code, sondern der gruene Test darauf: er suchte den
                    // Mindeststichproben-Filter per Regex im Quelltext und
                    // bezeugte damit eine Schranke, die in keiner gerenderten
                    // Zeile mehr wirkte. Die Schranke gilt jetzt dort, wo sie
                    // gebraucht wird — in der Faktor-Spalte, und der Test ruft
                    // die Zellenfunktion auf, statt nach ihr zu greppen.

                    // Top-8 vs. expected — its own full-width block, not a
                    // third column: .cm-vs-top8-row is a 1fr 1fr grid and the
                    // tables are table-layout:fixed with !important column
                    // widths (css/styles.css:9451+), so a third column would
                    // get no width at all. It also wants a different ranking
                    // — the point is the decks that do NOT lead on count.
                    const conv = computeConversionPerformance(t8rows);
                    fieldConv = conv;
                    // Ranked among decks with a usable sample. Shrinkage
                    // stops a 2-entry deck from topping the list, but it
                    // cannot make one INFORMATIVE: unfiltered, six of the
                    // top twelve had between 3 and 17 appearances, and
                    // "Lopunny Dusknoir, 40 % top-8 rate, n=3" answers
                    // nothing. Below the floor a deck is left out of the
                    // list, not out of the field average.

                    // escapeHtml (not escapeJsStr) — these names go straight
                    // into innerHTML, so apostrophes in "N's Zoroark" or
                    // "Cynthia's Garchomp" must turn into &#39; and not
                    // a backslash-escaped \' the way escapeJsStr emits.
                    // Datentabelle aus components.css: eine Klasse, keine
                    // Spaltenbreiten, keine !important. Die Elternregel
                    // #currentMetaContent .section table nimmt .ds-table
                    // per :not() aus, statt dass hier dagegen
                    // angeschrieben wird.
                    // n gehört in die Zeile, nicht in die Fußnote. Diese beiden
                    // Tabellen zeigten bisher nur Rang, Name und Wert — und
                    // werden als Rangliste gelesen. Platz 1 war zeitweise ein
                    // Deck mit 8 gewichteten Cuts, dessen 95-%-Wilson-Intervall
                    // von 7,9 % bis 27,1 % reicht. Die Nachbartabelle
                    // "Top-8 vs. Erwartung" macht es seit jeher richtig; hier
                    // fehlte es.
                    // Unter CONV_THIN_N wird die Zeile ausgegraut — dieselbe
                    // Konvention wie dort, damit "dünn" überall gleich aussieht.
                    // EINE Rangliste statt drei Auswertungen.
                    //
                    // Bis zum 19.08.2026 standen hier nebeneinander:
                    //   "Wie oft gespielt"        Rang, Deck, Anteil, n
                    //   "Wie oft Top-8 erreicht"  Rang, Deck, Top-8-Quote, n
                    //   "Top 8 gegen Erwartung"   Rang, Deck, Top-8-Quote, vs. Feld
                    //
                    // Dreimal dieselben Decks, dreimal dieselben Spalten in
                    // anderer Reihenfolge, ueber drei Bildschirmhoehen verteilt.
                    // Beanstandet mit: "wir brauchen jetzt nicht drei
                    // verschiedene Felder fuer das Gleiche — mach lieber eine
                    // draus, und dann so, dass man sortieren kann."
                    //
                    // Dazu kam ein echter Fehler: die Spalte n der mittleren
                    // Tabelle zeigte d.brought, also ALLE Antritte des Decks.
                    // Neben einer Top-8-Quote gelesen sah das aus, als haetten
                    // 772 Decks die Top 8 erreicht. Gemeint waren 78. Die neue
                    // Tabelle hat beide Zahlen als eigene Spalten, damit die
                    // Verwechslung gar nicht erst moeglich ist.
                    const deR = getLang() === 'de';
                    const perfVon = new Map((conv.decks || []).map(d => [d.name, d.perfPct]));
                    // Der ROHE Faktor derselben Zeile. Die Spalte "Top 8 ggue. Oe"
                    // zeigt den geglaetteten Wert (k = 50 Pseudo-Antritte am
                    // Feld-Durchschnitt), die Top-8-Quote unmittelbar daneben ist
                    // roh — in 108 von 120 Zeilen weichen beide auf eine
                    // Nachkommastelle ab. Mega Greninja: roh 0,12-mal, angezeigt
                    // 0,4-mal. Wer die Quote durch den Feld-Durchschnitt teilt,
                    // bekommt etwas anderes als die Nachbarspalte und haelt sich
                    // fuer zu dumm zum Rechnen. Beide Zahlen stehen jetzt an der
                    // Zelle, und die Spalte erklaert die Glaettung im Kopf.
                    const rohVon = new Map((conv.decks || []).map(d => [d.name, d.rawPct]));

                    // ZWEI Zaehlungen desselben Feldes, und beide gehoeren hierher.
                    //
                    // Gemeldet am 19.08.2026: "Du hast hier Mega Excadrill 7,8 %
                    // Anteil mit 673 Antritten. Unten in der Liste steht aber ein
                    // Deckcount von 2121 und eine Winrate von 49 %. Irgendwie
                    // gehen da die Daten auseinander."
                    //
                    // Sie gehen nicht auseinander — es sind zwei verschiedene
                    // Groessen, die bis heute in zwei getrennten Tabellen standen
                    // und deshalb wie ein Widerspruch aussahen:
                    //
                    //   data/online_tournament_top8_decks.csv
                    //       672,5 gewichtete TURNIER-Antritte, 31 davon Top 8
                    //       Summe ueber alle Decks: 8.574
                    //   data/limitless_online_decks.csv  (via normalizedDecks)
                    //       2.121 DECKLISTEN auf der Online-Ladder, 49,46 % WR
                    //       Summe ueber alle Decks: 26.319
                    //
                    // Der Anteil ist in beiden fast gleich (7,8 gegen 7,75 %) —
                    // dasselbe Feld, anders gezaehlt. 113 der 131 Decks stehen in
                    // beiden Dateien; wo eine fehlt, steht ein Strich statt einer
                    // erfundenen Zahl.
                    //
                    // Damit faellt die "Vollstaendige Tabelle" als eigener
                    // Abschnitt weg: sie zeigte genau die Ladder-Spalten, die
                    // jetzt hier stehen.
                    // ── Zwei Namen, ein Deck (20.08.2026) ──
                    //
                    // Der Verbund lief ueber die Zeichenkette. 113 von 131
                    // Ladder-Namen trafen einen Turniernamen, 7 Turniernamen
                    // trafen keinen — und dann entstand nicht eine Luecke,
                    // sondern eine ZWEITE ZEILE fuer dasselbe Deck.
                    //
                    // Der teuerste Fall: Dhelmise stand mit 1.123 Listen auf
                    // Platz 10, und "Dhelmise Banette" mit 326,5 gewichteten
                    // Antritten auf Platz 132 von 138 — also hinter der
                    // Sichtgrenze. Nach Antritten ist das das ZEHNTGROESSTE
                    // Turnierdeck des Feldes, und es war im Grundzustand der
                    // Tabelle unsichtbar. Wer auf die Dhelmise-Zeile sah, sah
                    // vier Striche und schloss daraus, das Deck spiele keine
                    // Turniere.
                    //
                    // Die Bruecke ist GEPFLEGT, nicht geraten:
                    // data/archetype_aliases.json enthaelt genau die Paare,
                    // die einzeln nachgerechnet wurden. Was nicht drinsteht,
                    // bleibt unverbunden und wird unter der Tabelle als "nicht
                    // zugeordnet" ausgewiesen. Die Hausregel gilt hier
                    // besonders: ueber Namensaehnlichkeit zu automatisieren
                    // wuerde Mega Greninja mit Greninja verschmelzen.
                    let _alias = new Map();
                    let _aliasOffen = [];
                    try {
                        const aResp = await fetch(`${BASE_PATH}archetype_aliases.json?t=${timestamp}`);
                        if (aResp.ok) {
                            const aJson = await aResp.json();
                            (aJson.turnier_zu_ladder || []).forEach(e => {
                                if (e && e.turnier && e.ladder) _alias.set(e.turnier, e.ladder);
                            });
                            _aliasOffen = (aJson.bewusst_nicht_verbunden || [])
                                .map(e => e && e.turnier).filter(Boolean);
                        }
                    } catch (_e) { /* ohne Bruecke bleibt es beim alten Verhalten */ }
                    const kanon = (n) => _alias.get(n) || n;

                    // Die beiden Faktor-Karten sind mit dem TURNIERNAMEN
                    // gefuellt (computeConversionPerformance sieht nur die
                    // Turnierdatei). Ohne dieses Umschluesseln stand bei
                    // Dhelmise nach dem Zusammenfuehren ein Strich in der
                    // Faktor-Spalte, obwohl 326,5 Antritte dahinterstehen —
                    // die Bruecke haette den Befund halb behoben und einen
                    // neuen aufgemacht. Live nachgesehen, nicht vermutet.
                    [perfVon, rohVon].forEach(karte => {
                        for (const [n, v] of [...karte]) {
                            const k = kanon(n);
                            if (k !== n && !karte.has(k)) karte.set(k, v);
                        }
                    });

                    const ladderVon = new Map((normalizedDecks || []).map(d => [d.archetype, d]));
                    // Turnierzeilen unter ihrem kanonischen Namen zusammenfassen.
                    // Zwei Turnierzeilen koennten theoretisch auf denselben
                    // Ladder-Namen zeigen; dann werden sie addiert statt dass
                    // die letzte gewinnt.
                    const turnierVon = new Map();
                    enriched.forEach(d => {
                        const k = kanon(d.name);
                        const v = turnierVon.get(k);
                        if (!v) { turnierVon.set(k, Object.assign({}, d, { name: k })); return; }
                        v.brought += d.brought;
                        v.top8    += d.top8;
                        // Auch die Anzeigezahlen addieren — sonst zeigt die
                        // Zeile die Antritte nur EINES der zusammengefassten
                        // Namen, waehrend die Quote daneben aus beiden kommt.
                        // null bleibt null: aus "unbekannt" plus "unbekannt"
                        // wird keine 0, sonst stuende da eine erfundene Zahl.
                        v.broughtAnzeige = (v.broughtAnzeige == null || d.broughtAnzeige == null)
                            ? null : v.broughtAnzeige + d.broughtAnzeige;
                        v.top8Anzeige = (v.top8Anzeige == null || d.top8Anzeige == null)
                            ? null : v.top8Anzeige + d.top8Anzeige;
                        v.broughtPct += d.broughtPct;
                        /* Bewusst INLINE statt ueber den Helfer quoteAus:
                           tests/unit/test-namensbruecke.js schneidet
                           diesen Block heraus und fuehrt ihn per
                           new Function() ohne aeusseren
                           Gueltigkeitsbereich aus. Ein Aufruf nach
                           draussen bricht dort mit "quoteAus is not
                           defined" — gemessen am 02.09.2026. Dieselbe
                           Rechnung wie in quoteAus, drei Zeilen. */
                        const vB = (v.broughtAnzeige != null) ? v.broughtAnzeige : v.brought;
                        const vC = (v.top8Anzeige != null) ? v.top8Anzeige : v.top8;
                        v.top8ConvPct = vB > 0 ? (vC / vB) * 100 : 0;
                    });
                    const alleNamen = new Set([
                        ...[...turnierVon.keys()],
                        ...(normalizedDecks || []).map(d => d.archetype),
                    ]);
                    // Was die Bruecke NICHT aufloest — gezaehlt, nicht geschaetzt.
                    const nichtZugeordnet = enriched
                        .filter(d => !ladderVon.has(kanon(d.name)))
                        .map(d => d.name)
                        .sort();
                    if (nichtZugeordnet.length) {
                        console.info('[Meta-Performance] %d Turniernamen ohne Ladder-Entsprechung: %s',
                            nichtZugeordnet.length, nichtZugeordnet.join(', '));
                    }

                    /* FE-6 (27.09.2026, Hausi): „sobald Major-Daten fuers
                       aktuelle Format vorliegen, zusaetzlich zu den Online-
                       Werten auch Major-Werte zeigen". Quelle ist derselbe
                       Auszug, den der Tier-Score liest (labsByName, NUR das
                       laufende Format — kein Rueckfall auf ein altes). Gibt
                       es ihn nicht, bleibt jede Zelle leer und die Spalten
                       verschwinden ueber hatWert() unten von selbst.
                       Anteil = Antritte des Decks / Antritte aller Decks im
                       Auszug; Win % = Siege / alle Matches, dieselbe
                       Konvention wie die Online-Spalte. */
                    const _majorSumme = labsByName
                        ? Object.values(labsByName).reduce((a, e) => a + (e.players || 0), 0) : 0;
                    const majorVon = (name) => {
                        if (!labsByName || !(_majorSumme > 0)) return null;
                        const e = labsByName[name] || labsByName[kanon(name)] || null;
                        if (!e || !(e.games > 0)) return null;
                        return { anteil: (e.players / _majorSumme) * 100, wr: e.matchPointPct };
                    };
                    const reihen = [...alleNamen].map(name => {
                        const t = turnierVon.get(name) || null;
                        const l = ladderVon.get(name) || null;
                        // Angezeigt wird die rohe Zahl, sobald die Datei sie
                        // fuehrt — halbe Antritte gibt es nicht. Gerechnet
                        // wird oben weiter mit der gewichteten.
                        const antritte = t ? t.broughtAnzeige : null;
                        /* BEFUND (02.09.2026, vom Betreiber angestrichen): drei
                           Spalten standen komplett auf Strich — "Turnier-Antritte",
                           "Top 8" UND "ggue. Schnitt". Die ersten beiden zu Recht:
                           die gezaehlten Starts kommen erst mit dem Wochenlauf.
                           Die dritte war mein Fehler. Am 01.09. habe ich
                           broughtAnzeige auf null gesetzt, wenn die rohe Spalte
                           fehlt — und dieselbe Variable trug danach auch die
                           STATISTISCHEN SCHWELLEN. `null >= 20` ist false, also
                           schwieg der Faktor bei jedem Deck, und `duenn` war
                           ueberall wahr.

                           Anzeige und Schwelle sind zwei verschiedene Fragen.
                           Was auf dem Schirm steht, muss eine gezaehlte Zahl
                           sein; ob die Stichprobe traegt, entscheidet der
                           gewichtete Wert — der ist immer da und war nie
                           strittig. Deshalb ab hier zwei Felder. */
                        const antritteGew = t ? t.brought : null;
                        return {
                            name,
                            listen:  l ? l.new_count : null,
                            anteil:  l ? l.share : (t ? t.broughtPct : null),
                            anteilAusTurnier: !l && !!t,
                            wr:      l && l.winrateMitU > 0 ? l.winrateMitU : null,
                            antritte,
                            antritteGew,
                            quote:   t ? t.top8ConvPct : null,
                            cuts:    t ? t.top8Anzeige : null,
                            faktor:  perfVon.has(name) ? 1 + perfVon.get(name) / 100 : null,
                            faktorRoh: rohVon.has(name) ? 1 + rohVon.get(name) / 100 : null,
                            // Duenn heisst hier: zu wenig TURNIER-Antritte, um die
                            // Top-8-Quote zu glauben. Die Ladder-Spalten sind davon
                            // unberuehrt, die stehen auf 2.121 Listen.
                            duenn: !(antritteGew >= CONV_THIN_N),
                            rang: l ? (l.new_count || 0) : 0,
                            majorAnteil: majorVon(name) ? majorVon(name).anteil : null,
                            majorWr:     majorVon(name) ? majorVon(name).wr : null,
                        };
                    });

                    /* Der Schnitt im Kopf rechnet mit DENSELBEN Zahlen wie die
                       Spalte darunter: gezaehlt, wo die Datei Zaehlungen fuehrt
                       (window.gezaehlteZeilen, dasselbe Tor wie die Karte).
                       Gemessen 27.09.2026: vorher 6,7 % im Kopf, 6,6 % auf der
                       Kachel — derselbe Schnitt, zwei Zahlen. */
                    const _convSchnitt = (typeof window !== 'undefined'
                        && typeof window.gezaehlteZeilen === 'function' && t8rows && t8rows.length)
                        ? computeConversionPerformance(window.gezaehlteZeilen(t8rows).zeilen)
                        : conv;
                    const schnittKopf = (_convSchnitt && Number.isFinite(_convSchnitt.expected))
                        ? ' (Ø ' + fmtPct(_convSchnitt.expected * 100, 1) + ')' : '';
                    const SPALTEN = [
                        { k: 'name',     de: 'Deck',          en: 'Deck',        num: false, sortName: 'A–Z' },
                        { k: 'listen',   de: 'Listen',        en: 'Lists',       num: true,
                          tip: { de: 'gemeldete Decklisten aus den Limitless-Online-Turnieren', en: 'reported decklists from the Limitless online tournaments' } },
                        /* V2-16 (07.10.2026, Hausi): „nach Listen und nach Anteil ist das
                           gleiche … reicht ja nur Share". Listen bleibt als Spalte, sortiert
                           wird ueber Share. */
                        { k: 'anteil',   de: 'Share',         en: 'Share',       num: true, hilf: 'share' },
                        /* Der Kopf traegt den vollen Namen der Konvention,
                           nicht den Hausnamen: die Spalte liest new_winrate
                           aus limitless_online_decks_comparison.csv, und das
                           ist S/(S+N+U) — nicht die Matchpunkte, die
                           Limitless „Win %" nennt. */
                        { k: 'wr',       de: tierQuotenName('mitUnentschieden'),
                                         en: tierQuotenName('mitUnentschieden'),    num: true,
                          tip: { de: tierQuotenHinweis('mitUnentschieden'),
                                 en: tierQuotenHinweis('mitUnentschieden') } },
                        /* FE-6: die Major-Werte daneben — nur sichtbar, wenn der
                           Auszug des laufenden Formats Zeilen traegt. */
                        { k: 'majorAnteil', de: 'Major-Share', en: 'Major share', num: true,
                          tip: { de: 'Share an den Listen der Majors im laufenden Format.',
                                 en: 'Share of entries at in-person events (majors) in the current format.' } },
                        { k: 'majorWr', de: 'Major ' + tierQuotenName('matchpunkte'),
                                        en: 'Major ' + tierQuotenName('matchpunkte'), num: true,
                          tip: { de: tierQuotenHinweis('matchpunkte') + ' Gemessen auf den Majors des laufenden Formats.',
                                 en: tierQuotenHinweis('matchpunkte') + ' Measured at the in-person events of the current format.' } },
                        /* DREI UEBERSCHRIFTEN NEU BENANNT AM 01.09.2026.
                           Gemeldet: "was sind denn bitte 618,5 Antritte?
                           Was ist das fuer eine Kennzahl? … 'davon Top 8,
                           21'. Heisst es jetzt, dass nur 21 Listen von 2715
                           Listen Top 8 gekommen sind? Aber das kann ja nicht
                           sein … 'den Top 8 gegenueber Durchschnitt', den
                           Part verstehe ich auch noch nicht."
                           Der Fehler war nicht die Zahl, sondern dass zwei
                           Zaehlungen nebeneinanderstanden, ohne dass die
                           Ueberschriften sie auseinanderhielten: Listen und
                           Anteil kommen von der Ladder, Antritte und Top 8
                           von den Turnieren. Deshalb steht die Herkunft
                           jetzt in der Ueberschrift und nicht nur im
                           Fliesstext darunter. */
                        /* DIE UEBERSCHRIFT SAGT, WELCHE ZAEHLUNG DARUNTER STEHT.
                           Bis zum 02.09.2026 stand hier "Turnier-Antritte" und
                           darunter 532,5 — und der Hinweis behauptete obendrein,
                           gewichtet werde "nach Turniergröße". Beides falsch:
                           gewichtet wird nach AKTUALITAET (Turniere der letzten
                           sieben Tage 1,0, aeltere 0,5, siehe
                           backend/scrapers/online_tournament_scraper.py:361),
                           und eine Teilnehmerzahl mit Komma ist keine.
                           Jetzt steht dort die rohe Zahl; nur solange die Datei
                           die noch nicht fuehrt, traegt die Ueberschrift das
                           Wort "gewichtet" — dann erklaert sie wenigstens, was
                           man sieht. */
                        /* UI-24 (27.09.2026, Hausi): „Online Tournaments" statt
                           „Turnier-Antritte" — die Quelle steht im Namen. */
                        { k: 'antritte', de: 'Online Tournaments', en: 'Online tournaments',
                          num: true,
                          tip: { de: _antritteRoh
                                    ? 'Wie oft dieses Deck auf einem Turnier angetreten ist — gezählte Starts. Eine andere Zählung als die Listen links.'
                                    : 'Die gezählten Starts kommen mit dem nächsten Datenlauf. Bis dahin steht hier ein Strich: die Datei führt bisher nur eine nach Aktualität gewichtete Summe, und die ist keine Spielerzahl — halb teilnehmen geht nicht.',
                                 en: _antritteRoh
                                    ? 'How often this deck entered a tournament — counted starts. A different count from the lists on the left.'
                                    : 'Counted starts arrive with the next data run. Until then a dash: the file so far carries only a recency-weighted sum, and that is not a number of entries — you cannot half-attend.' } },
                        /* UI-25: „Online Top 8", damit die Quelle klar ist. */
                        { k: 'cuts', de: 'Online Top 8', en: 'Online top 8',
                          num: true,
                          tip: { de: 'davon in die Top 8 — bezogen auf die Online Tournaments links, nicht auf die Listen.',
                                 en: 'of those, made top 8 — out of the online tournaments on the left, not the lists.' } },
                        /* UI-26 (27.09.2026, Hausi): der Vergleich mit dem
                           Schnitt stand dreifach da (Quote, eigene Spalte
                           „ggü. Schnitt" mit Balken, Durchschnitt im Hinweis).
                           Jetzt EINE Spalte, der Schnitt steht im Kopf:
                           „Online Top 8-Quote (Ø 6,6 %)". */
                        { k: 'quote',
                          de: 'Online Top-8-Conversion' + schnittKopf,
                          en: 'Online top-8 rate' + schnittKopf,
                          num: true, hilf: 'top8' },
                    ];

                    /* BEFUND (02.09.2026, vom Betreiber angestrichen):
                       "Wenn die Zahlen da leer sind brauchen wir die Spalten
                       denn ueberhaupt?" — Nein. Solange die Datei die
                       gezaehlten Starts nicht fuehrt, stehen unter
                       "Turnier-Antritte" und "Top 8" 138 Striche und sonst
                       nichts. Eine Spalte, die in JEDER Zeile schweigt, ist
                       keine Information, sie ist Breite.

                       Weg heisst hier nicht geloescht: sobald eine einzige
                       Zeile eine gezaehlte Zahl traegt, sind beide Spalten
                       wieder da. Die Top-8-Quote und der Faktor bleiben
                       ohnehin stehen — die rechnen mit dem gewichteten Wert
                       und brauchen die Zaehlung nicht.

                       Geprueft wird an den Zeilen, nicht am Datei-Flag: was
                       die Tabelle zeigen kann, entscheidet das, was in der
                       Tabelle steht. */
                    const hatWert = (k) => reihen.some(r => r[k] != null);
                    const SPALTEN_SICHTBAR = SPALTEN.filter(c =>
                        (c.k !== 'antritte' && c.k !== 'cuts' && c.k !== 'majorAnteil' && c.k !== 'majorWr')
                        || hatWert(c.k));

                    /* DAS BILD GEHOERT ZUM DECKNAMEN (15.09.2026).
                       -----------------------------------------------
                       Gemeldet: "warum fehlen in der Meta performance
                       die Pokemon Sprites?" — weil diese Zelle als
                       einzige Deck-Zelle der Seite blosses escapeHtml()
                       war. Jede andere Tabelle (City League, Tier-Liste,
                       Heatmap) setzt das Symbol ueber ArchetypeIcons
                       davor; hier stand seit jeher nur der Text.

                       Der Rueckfall ist ein leerer String, nicht ein
                       Platzhalterbild: ein Deck ohne hinterlegtes Symbol
                       bekommt dann seinen Namen allein, und das ist
                       richtiger als ein graues Kaestchen, das eine
                       fehlende Datei behauptet. */
                    const deckIcon = (name) => (typeof window !== 'undefined'
                        && window.ArchetypeIcons
                        && typeof window.ArchetypeIcons.getIconHtml === 'function')
                        ? window.ArchetypeIcons.getIconHtml(name, { size: 'sm', layout: 'inline', alt: '' })
                        : '';
                    const zelle = (r, k) => {
                        if (k === 'name')     return deckIcon(r.name) + escapeHtml(r.name);
                        if (k === 'listen')   return r.listen   == null ? '–' : fmtNumDS(r.listen);
                        if (k === 'anteil') {
                            if (r.anteil == null) return '–';
                            const txt = fmtPct(r.anteil);
                            return r.anteilAusTurnier
                                ? `<em title="${escapeHtml(deR
                                    ? 'Share an den gewichteten Turnier-Listen — dieses Deck hat keine eigene Zeile in der Online-Turnier-Auswertung'
                                    : 'Share of weighted tournament entries — this deck has no row of its own in the online-tournament breakdown')}">${txt}</em>`
                                : txt;
                        }
                        if (k === 'wr')       return r.wr       == null ? '–' : fmtPct(r.wr);
                        if (k === 'majorAnteil') return r.majorAnteil == null ? '–' : fmtPct(r.majorAnteil);
                        if (k === 'majorWr')     return r.majorWr     == null ? '–' : fmtPct(r.majorWr);
                        if (k === 'antritte') return r.antritte == null ? '–' : fmtHalb(r.antritte);
                        if (k === 'quote')    return r.quote    == null ? '–' : fmtPct(r.quote);
                        if (k === 'cuts')     return r.cuts     == null ? '–' : fmtHalb(r.cuts);
                        return '–';
                    };

                    // Nach Listen, absteigend. Das ist dieselbe Reihenfolge,
                    // die die "Vollstaendige Tabelle" hatte — sie ist hier
                    // aufgegangen, und wer sie gewohnt war, findet sie wieder.
                    reihen.sort((x, y) => (y.listen || 0) - (x.listen || 0)
                                       || (y.anteil || 0) - (x.anteil || 0));

                    /* V2-16 (07.10.2026): Sortierwerte fuer Win-Rate und Top-8-Quote,
                       geglaettet zum Mittel (rangGeglaettet, js/rangliste-sortieren.js).
                       k = 10 % der Nutzung des meistgespielten Decks. */
                    const _glatt = (typeof window !== 'undefined' && typeof window.rangGeglaettet === 'function')
                        ? window.rangGeglaettet : null;
                    const _mitWr = reihen.filter(r => r.wr != null && r.listen > 0);
                    const _sumL = _mitWr.reduce((a, r) => a + r.listen, 0);
                    const _wrMittel = _sumL > 0 ? _mitWr.reduce((a, r) => a + r.wr * r.listen, 0) / _sumL : null;
                    const _kListen = 0.1 * Math.max(0, ...reihen.map(r => r.listen || 0));
                    const _mitQ = reihen.filter(r => r.quote != null && r.antritteGew > 0);
                    const _sumA = _mitQ.reduce((a, r) => a + r.antritteGew, 0);
                    const _qMittel = (_convSchnitt && Number.isFinite(_convSchnitt.expected))
                        ? _convSchnitt.expected * 100
                        : (_sumA > 0 ? _mitQ.reduce((a, r) => a + r.quote * r.antritteGew, 0) / _sumA : null);
                    const _kAntritte = 0.1 * Math.max(0, ...reihen.map(r => r.antritteGew || 0));
                    const sortwert = (r, k) => {
                        if (!_glatt) return null;
                        if (k === 'wr' && r.wr != null) return _glatt(r.wr, r.listen, _wrMittel, _kListen);
                        if (k === 'quote' && r.quote != null) return _glatt(r.quote, r.antritteGew, _qMittel, _kAntritte);
                        return null;
                    };
                    const sortAttr = (r, k) => {
                        const sw = sortwert(r, k);
                        return sw != null ? ` data-sortwert="${sw.toFixed(4)}"` : '';
                    };

                    const kopfZellen = SPALTEN_SICHTBAR.map(c => {
                        const txt = deR ? c.de : c.en;
                        const hilfstext = c.hilf ? term(c.hilf)
                                         : (c.tip ? (deR ? c.tip.de : c.tip.en) : '');
                        const voll = hilfstext + (c.zusatz ? ' ' + c.zusatz : '');
                        const beschriftet = voll ? hintTerm(txt, voll) : escapeHtml(txt);
                        /* V2-16: „Listen" sortiert nicht mehr eigens (gleich wie Share). */
                        if (c.k === 'listen') {
                            return `<th class="ds-num cm-rang-th" data-rang-spalte="${c.k}">${beschriftet}</th>`;
                        }
                        return `<th class="${c.num ? 'ds-num ' : ''}cm-rang-th" data-rang-spalte="${c.k}"${c.sortName ? ` data-sortier-name="${c.sortName}"` : ''}
                                    role="button" tabindex="0" aria-sort="${c.k === 'anteil' ? 'descending' : 'none'}"
                                    title="${escapeHtml(deR ? 'Nach dieser Spalte sortieren' : 'Sort by this column')}">${
                                    beschriftet}<span class="cm-rang-pfeil" aria-hidden="true"></span></th>`;
                    }).join('');

                    // Vorne die Decks, ueber die es etwas zu sagen gibt; der Rest
                    // auf Knopfdruck. Die "Vollstaendige Tabelle" hiess so, weil
                    // sie JEDEN Archetyp zeigte, auch den mit einem einzigen
                    // Antritt — das bleibt moeglich, kostet aber nicht mehr
                    // standardmaessig 138 Zeilen Seitenhoehe.
                    const SICHTBAR = 25;
                    const zeilen = reihen.map((r, i) => `
                        <tr class="${r.duenn ? 'is-muted' : ''}${i >= SICHTBAR ? ' cm-rang-mehr' : ''}"${
                            i >= SICHTBAR ? ' hidden' : ''}>
                            <td class="ds-rank">${i + 1}</td>
                            ${SPALTEN_SICHTBAR.map(c => `<td class="${c.num ? 'ds-num' : ''}"${sortAttr(r, c.k)}>${zelle(r, c.k)}</td>`).join('')}
                        </tr>`).join('');
                    const versteckt = Math.max(0, reihen.length - SICHTBAR);

                    // Was der Verbund nicht aufloest, steht unter der Tabelle.
                    // Ein stiller Fehlschlag waere hier das Schlimmste: er
                    // sieht aus wie "dieses Deck spielt keine Turniere".
                    const offenHtml = nichtZugeordnet.length
                        ? `<p class="ds-note cm-rang-offen">${escapeHtml(deR
                            ? `${nichtZugeordnet.length} Turniername${nichtZugeordnet.length === 1 ? '' : 'n'} `
                              + `${nichtZugeordnet.length === 1 ? 'findet' : 'finden'} keine Entsprechung in der Deck-Übersicht und `
                              + `${nichtZugeordnet.length === 1 ? 'steht' : 'stehen'} deshalb als eigene Zeile: `
                              + nichtZugeordnet.join(', ')
                              + '. Zugeordnet wird nur, was einzeln nachgerechnet wurde — ein ähnlicher Name genügt nicht.'
                            : `${nichtZugeordnet.length} tournament name${nichtZugeordnet.length === 1 ? '' : 's'} `
                              + `${nichtZugeordnet.length === 1 ? 'has' : 'have'} no counterpart in the deck breakdown and therefore `
                              + `${nichtZugeordnet.length === 1 ? 'appears' : 'appear'} as separate rows: `
                              + nichtZugeordnet.join(', ')
                              + '. Only pairs checked one by one are matched — a similar name is not enough.')}</p>`
                        : '';

                    // V2-17 (DA-51): der Rest ohne eigene Zeile steht unter der
                    // Tabelle, nicht nur unter Quellen & Methodik. Dieselbe
                    // Rechnung wie der Datenumfang (feldGroesseAusAnteilen).
                    const _feldN = (typeof window.feldGroesseAusAnteilen === 'function')
                        ? window.feldGroesseAusAnteilen(normalizedDecks.map(
                            d => ({ anteil: d.share || 0, anzahl: d.new_count || 0 })))
                        : 0;
                    const _gelistetN = normalizedDecks.reduce((s, d) => s + (d.new_count || 0), 0);
                    const sonstigeHtml = (_feldN > _gelistetN)
                        ? `<p class="ds-note cm-rang-sonstige">${escapeHtml(deR
                            ? 'Sonstige: ' + fmtPct((_feldN - _gelistetN) / _feldN * 100) + ' · '
                              + fmtNumDS(_feldN - _gelistetN) + ' Listen ohne eigene Zeile (Limitless führt sie als „Other“).'
                            : 'Others: ' + fmtPct((_feldN - _gelistetN) / _feldN * 100) + ' · '
                              + fmtNumDS(_feldN - _gelistetN) + ' lists without a row of their own (filed as "Other" by Limitless).')}</p>`
                        : '';

                    overallTop8Html = `
                        <div class="ds-panel cm-rangliste-block">
                            <!-- UI-23 (27.09.2026, Hausi): die zweite Ueberschrift
                                 „🏆 Meta-Performance" und der Verweis „Nenner und
                                 Rechenweg →" sind weg — der Abschnitt heisst schon
                                 so, und der Rechenweg steht hinter dem Info-Knopf
                                 und unter „Quellen und Methodik". -->
                            <!-- DER ERKLAERTEXT WANDERT HINTER DEN KNOPF
                                 (10.09.2026). Er stand als sieben Zeilen ueber
                                 einer Tabelle mit neun Spalten. Gemeldet mit
                                 Bildschirmfoto: "auch der Info kann zu source,
                                 wird sonst zu viel Text auf der Seite".

                                 Auf der Flaeche bleibt nur der Weg zum Beleg —
                                 eine Zeile statt sieben. Der Text selbst wird
                                 gemeldet, nicht kopiert: er beschreibt die
                                 Spalten, die GERADE in der Tabelle stehen
                                 (zaehlungDa), und nennt den Hausnamen der
                                 Quote zur Laufzeit. -->
                            <p class="ds-note cm-rang-hinweis">${(() => {
                                const langText = (() => {
                                /* BEFUND (02.09.2026): der Text nannte vier
                                   Spalten, von denen zwei gerade nicht in der
                                   Tabelle stehen. Wer "Turnier-Antritte" liest
                                   und keine findet, sucht seinen eigenen Fehler.
                                   Also beschreibt der Text, was da IST — und
                                   sagt in einem Satz, was fehlt und warum. */
                                const zaehlungDa = hatWert('antritte');
                                if (deR) {
                                    return zaehlungDa
                                        ? 'Zwei Zählungen desselben Metas nebeneinander — beide aus den '
                                          + '<strong>Limitless-Online-Turnieren</strong>, aber verschieden gezählt: '
                                          + '<strong>Listen</strong> und <strong>Share</strong> stehen fertig auf der '
                                          + 'Deck-Übersicht von Limitless, <strong>Turnier-Listen</strong> und '
                                          + '<strong>Top 8</strong> zählen wir selbst aus den Endständen der einzelnen '
                                          + 'Turniere. Darum ist der Share in beiden fast '
                                          + 'gleich, die Stückzahlen aber nicht. Ein Strich heißt: das Deck steht in der einen '
                                          + 'Quelle und in der anderen nicht — oder es heißt in den beiden '
                                          + 'Quellen verschieden. Jede Spaltenüberschrift sortiert und erklärt sich selbst. '
                                        : '<strong>Listen</strong>, <strong>Share</strong> und <strong>'
                                          + tierQuotenName('mitUnentschieden') + '</strong> '
                                          + 'kommen von der Deck-Übersicht der Limitless-Online-Turniere, '
                                          + '<strong>Top-8-Conversion</strong> und '
                                          + '<strong>ggü. Schnitt</strong> aus den Endständen derselben Turniere. '
                                          + 'Ein Strich heißt: das Deck steht '
                                          + 'in der einen Quelle und in der anderen nicht — oder es heißt in den beiden '
                                          + 'Quellen verschieden. Die Stückzahlen (Listen und Top 8) fehlen noch: die Datei '
                                          + 'führt bisher nur eine gewichtete Summe, und halb teilnehmen geht nicht. Sie '
                                          + 'kommen mit dem nächsten Datenlauf; die Quoten stimmen schon jetzt. '
                                          + 'Jede Spaltenüberschrift sortiert und erklärt sich selbst. ';
                                }
                                return zaehlungDa
                                    ? 'Two counts of the same field side by side — both from the '
                                      + '<strong>Limitless online tournaments</strong>, counted differently: '
                                      + '<strong>lists</strong> and <strong>share</strong> come ready-made from the '
                                      + 'Limitless deck breakdown, <strong>tournament entries</strong> and '
                                      + '<strong>top 8</strong> we count ourselves from the standings of each event. '
                                      + 'That is why the share matches but the '
                                      + 'totals do not. A dash means the deck is in one source and not the other — '
                                      + 'or it goes by a different name in the two sources. Every column heading sorts '
                                      + 'and explains itself. '
                                    : '<strong>Lists</strong>, <strong>share</strong> and <strong>'
                                      + tierQuotenName('mitUnentschieden') + '</strong> come '
                                      + 'from the Limitless online-tournament deck breakdown, <strong>top-8 rate</strong> '
                                      + 'and <strong>vs. average</strong> '
                                      + 'from the standings of the same events. A dash means the deck is in one source and not the other — or it '
                                      + 'goes by a different name in the two sources. The raw counts (entries and top 8) are '
                                      + 'still missing: the file so far carries only a weighted sum, and you cannot '
                                      + 'half-attend. They arrive with the next data run; the rates are already correct. '
                                      + 'Every column heading sorts and explains itself. ';
                                })();
                                if (typeof window !== 'undefined' && window.DsAbschnittInfo) {
                                    window.DsAbschnittInfo.melde('rang', {
                                        titel: deR ? 'Meta-Performance' : 'Meta performance',
                                        html: '<p>' + langText + '</p>'
                                    });
                                    return '';
                                }
                                /* Ohne Register bleibt der Text, wo er war —
                                   sonst waere die Erklaerung ersatzlos weg. */
                                return langText;
                            })()}</p>
                            <div class="mobile-table-scroll">
                                <table class="ds-table cm-rangliste" data-rang-sortiert="anteil" data-rang-richtung="ab">
                                    <thead><tr><th class="ds-rank">#</th>${kopfZellen}</tr></thead>
                                    <tbody>${zeilen}</tbody>
                                </table>
                            </div>
                            ${versteckt > 0 ? `
                            <div class="cm-rang-mehr-zeile">
                                <button type="button" class="ds-btn cm-rang-mehr-btn"
                                        data-rang-mehr="${versteckt}"
                                        data-mehr-text="${escapeHtml(deR ? 'Alle ' + reihen.length + ' Decks zeigen' : 'Show all ' + reihen.length + ' decks')}"
                                        data-weniger-text="${escapeHtml(deR ? 'Nur die Top ' + SICHTBAR + ' zeigen' : 'Show only the top ' + SICHTBAR)}">${
                                        escapeHtml(deR ? 'Alle ' + reihen.length + ' Decks zeigen' : 'Show all ' + reihen.length + ' decks')}</button>
                            </div>` : ''}
                            ${sonstigeHtml}
                            ${offenHtml}
                        </div>`;
                }
            } catch (_e) {
                // Nicht mehr stumm: derselbe try/catch hat gerade drei
                // Tabellen verschluckt, weil ein Helfer überdeckt war.
                // Fehlt die CSV, ist die Warnung genauso richtig.
                console.warn('Top-8-Block konnte nicht gerendert werden:', _e && _e.message);
            }

            // AUF- UND ABSTEIGER STANDEN HIER BIS ZUM 01.09.2026.
            //
            // Zwei Tabellen mit je fuenf Zeilen: welche Decks seit dem
            // Vergleichsfenster mindestens 0,4 Prozentpunkte Anteil
            // gewonnen oder verloren haben. Gemeldet: "ganz unten auf
            // der Seite haben wir noch den Auf- und Absteiger. Ich
            // glaube, das ist mittlerweile auch eine Sache, die wir
            // wegnehmen koennen."
            //
            // Und sie hatte ein Problem, das sie nie loswurde: an den
            // meisten Tagen bewegte sich nichts ueber der Schwelle, und
            // dann standen zwei leere Kaesten mit einem Zettel-Symbol da.
            // Ein Block, der die Haelfte der Zeit "nichts" sagt, ist
            // kein Block. Die Bewegung selbst ist nicht verloren: die
            // Pfeile an den Tier-Karten zeigen sie pro Deck, dort wo das
            // Deck steht. Notiert in docs/geparkte-features.md.

            // ============================================================
            // Der Datenumfang: worauf die Zahlen dieser Ansicht beruhen.
            // Gerechnet wird er hier, weil dies die einzige Stelle ist,
            // die BEIDE Nenner kennt (Ladder-Listen und Turnier-Antritte).
            // Angezeigt wird er unter Quellen & Methodik.
            // ============================================================
            const totalDecks   = normalizedDecks.length;
            const totalEntries = normalizedDecks.reduce((s, d) => s + (d.new_count || 0), 0);
            // Der Rest, den niemand ausweist.
            //
            // Die gelisteten Anteile summieren sich auf 96,19 %, nicht auf 100.
            // Limitless fuehrt alles unterhalb seiner Namensschwelle als
            // "Other" — am 20.08.2026 waren das 1.038 Listen —, und
            // backend/scrapers/limitless_online_scraper.py:152 wirft diese
            // Zeile weg. Keine angezeigte Zahl ist dadurch falsch: 26.319 ist
            // die richtige Zahl gelisteter Listen, und 7,75 % ist der richtige
            // Anteil am Feld. Nur passte beides bisher nicht zusammen, weil
            // der Nenner der Prozentzahl (27.357) nirgends stand.
            // feldGroesseAusAnteilen grenzt den Nenner ein, den Limitless
            // benutzt hat; die Herleitung steht im Kopf der Funktion.
            const feldGesamt = (typeof window.feldGroesseAusAnteilen === 'function')
                ? window.feldGroesseAusAnteilen(normalizedDecks.map(
                    d => ({ anteil: d.share || 0, anzahl: d.new_count || 0 })))
                : 0;
            const restAnteil = feldGesamt > totalEntries
                ? (feldGesamt - totalEntries) / feldGesamt * 100 : 0;
            // Die Turnierzahlen standen bisher im Abschnitt "Ueberblick" ganz
            // unten, in einer lila Kachel, auf Englisch, hinter zwei weiteren
            // Abschnitten. Gemeldet: "die Ueberblick koennen wir rausnehmen,
            // wenn wir davon noch Daten verwenden wollen, dann koennen wir die
            // oben mit reinnehmen". Genau eine Angabe daraus ist es wert: woraus
            // die 26.319 Listen eigentlich bestehen.
            // Diese Zeile darf nur erscheinen, wenn sie zu den Listen daneben passt.
            //
            // GEMESSEN am 20.08.2026: data/limitless_meta_stats.json war seit dem
            // 20.04.2026 unveraendert — vier Monate. Der Scraper schreibt die Datei
            // nach backend/core/data/ (limitless_online_scraper.py:133), aber sie
            // stand nicht in SYNC_PATTERNS und kam deshalb nie in data/ an. Die
            // Kachel behauptete also "26.319 Listen aus 199 Turnieren", wobei die
            // 26.319 woechentlich frisch waren und die 199 aus dem April stammten.
            // Die Partienzahl war zusaetzlich in sich falsch: 119.820
            // Partie-Eintraege in den Matchup-Daten sind mindestens 59.910
            // gespielte Partien, angezeigt wurden 31.411.
            //
            // Zwei Sachen sind dagegen noetig, und beide gehoeren hierher:
            //   1. die Datei muss ankommen (SYNC_PATTERNS, siehe backend/core/
            //      prepare_card_data.py) — das behebt die Ursache;
            //   2. die Anzeige darf sich darauf nicht verlassen — das behebt den
            //      Schaden, auch wenn der naechste Lauf wieder ausfaellt.
            //
            // Punkt 2 steht hier: ohne generated_at, oder wenn der Stand aelter
            // ist als die Deckdatei, faellt die Zeile weg. Lieber keine Herkunft
            // als eine falsche — eine Zahl ohne Beleg ist besser als eine Zahl
            // mit dem Beleg eines anderen Tages.
            const HOECHSTALTER_TAGE = 14;
            let metaStats = null;
            let metaStatsStand = null;
            try {
                const ms = await fetch(`${BASE_PATH}limitless_meta_stats.json?t=${timestamp}`);
                if (ms.ok) {
                    const j = await ms.json();
                    const z = (v) => parseInt(v, 10) || 0;
                    const stand = j.generated_at ? new Date(j.generated_at) : null;
                    const frisch = stand && !isNaN(stand.getTime())
                        && (Date.now() - stand.getTime()) / 86400000 <= HOECHSTALTER_TAGE;
                    if (z(j.tournaments) > 0 && frisch) {
                        metaStats = { turniere: z(j.tournaments), spieler: z(j.players), partien: z(j.matches) };
                        metaStatsStand = stand;
                    } else if (z(j.tournaments) > 0) {
                        console.warn('limitless_meta_stats.json ist zu alt oder ohne Stand '
                            + '(generated_at=' + (j.generated_at || 'fehlt') + ') — Herkunftszeile bleibt weg');
                    }
                }
            } catch (e) {
                // Fehlt die Datei, bleibt die Kachel bei ihrer kurzen Zeile.
                console.warn('limitless_meta_stats.json nicht geladen:', e && e.message);
            }
            // DIE KACHELREIHE "GEMELDETE LISTEN / ARCHETYPEN / TOP 8
            // ARCHETYPES" STAND HIER BIS ZUM 01.09.2026.
            //
            // Gemeldet: "Ich weiss nicht, ob diese Aussage tatsaechlich
            // irgendeinen Mehrwert hat. Ich wuerde fast sagen, dass das
            // weg kann. … koennen wir das bei Quelle mit angeben? Okay,
            // die Daten berufen sich auf so und so viele gemeldete
            // Listen, so und so viele Turniere, so und so viele Spieler."
            //
            // Genau so ist es jetzt: die Zahlen sind nicht weg, sie
            // stehen unter Quellen & Methodik. Gerechnet werden sie
            // weiter hier — das ist die Stelle, die beide Nenner kennt —
            // und von dort weitergereicht. Auf der Startseite selbst
            // stand die Reihe zwischen der Antwort und den Decks und
            // beantwortete eine Frage, die dort niemand stellt.
            /* Wie eng ist das Feld? Der Anteil der acht groessten
               Archetypen — in der Szene "Top 8 Archetypes", und genau so
               gemeldet: "man wuerde hier von Top 8 Archetypes sprechen …
               die englischen Woerter, die in der Community benutzt
               werden, sollten wir schon benutzen."
               Die Zahl stand in der dritten Kachel der entfernten Reihe.
               Sie ist die einzige der drei, die sonst nirgends steht —
               sie zu loeschen waere keine Kuerzung, sondern ein Verlust.
               Also zieht sie mit den anderen beiden nach Quellen &
               Methodik. */
            var top8Anteil = null;
            if (fieldConv && fieldConv.totalBrought > 0 && Array.isArray(fieldConv.decks)) {
                var groesste = [...fieldConv.decks].sort((x, y) => y.brought - x.brought).slice(0, 8);
                var summe = groesste.reduce((s2, d) => s2 + d.brought, 0);
                if (summe > 0) top8Anteil = summe / fieldConv.totalBrought * 100;
            }
            if (window.DsDatenumfang && typeof window.DsDatenumfang.setzen === 'function') {
                window.DsDatenumfang.setzen({
                    listen: totalEntries,
                    archetypen: totalDecks,
                    antritte: (fieldConv && fieldConv.totalBrought > 0) ? fieldConv.totalBrought : null,
                    top8Anteil: top8Anteil,
                    feldGesamt: feldGesamt || 0,
                    restAnteil: restAnteil || 0,
                    turniere: metaStats ? metaStats.turniere : null,
                    spieler: metaStats ? metaStats.spieler : null,
                    partien: metaStats ? metaStats.partien : null,
                    stand: metaStatsStand ? metaStatsStand.toISOString() : null,
                });
            }

            // Die Basis, auf der JEDE Quote dieser Ansicht beruht, wandert in
            // den Datenraum-Ausweis über dem Tab. Vorher standen hier vier
            // Feldgrößen nebeneinander (22.699 / 23.613 / 7.456 / 14.026) und
            // keine davon sagte, welche der Nenner ist.
            if (window.DsNav && fieldConv && fieldConv.totalBrought > 0) {
                window.DsNav.setSpaceFacts({
                    sample: getLang() === 'de'
                        ? `${fmtNumDS(fieldConv.totalBrought)} gewichtete Listen · ${totalEntries.toLocaleString('de-DE')} Decks`
                        : `${fmtNumDS(fieldConv.totalBrought)} weighted entries · ${totalEntries.toLocaleString('en-US')} decks`
                }, 'gl');
            }

            /* BEFUND C6 / F15.19-F15.24: die Grundlage der Reihenfolge steht
               jetzt ueber der Liste.

               BEFUND B2 (07.09.2026): "die Werte kommen aus den Konstanten"
               stimmte fuer 6 von 17 Zahlen. Die anderen 11 waren hier als
               Literale wiederholt — 50, 15, 0.6, 10, 0.8, 15, 12, 1.5, 0.4,
               8, 10 — und wanderten damit genau so ab, wie der Satz es
               ausschliessen sollte. Jetzt steht rechts vom Doppelpunkt
               ausschliesslich ein Name, keine Zahl. Wer TIER_SCORE oder
               MINDEST_ANTEIL_GROESSTER aendert, aendert den Satz mit. */
            const cmGrundlage = cmTierGrundlageZeile({
                t1Max: T1_MAX, t2Max: T2_MAX, t3Max: T3_MAX,
                minShare: T1_MIN_SHARE, minWR: T1_MIN_WR,
                mindestAnteilGroesster: MINDEST_ANTEIL_GROESSTER * 100,
                mindestListen: minCountThreshold,
                groessteListenzahl: _maxCount,
                labsAktiv: !!(labsByName && Object.keys(labsByName).length > 0),
                labsMinPartien: TIER_SCORE.LABS_MIN_PARTIEN,
                vorListen: TIER_SCORE.PRIOR_LISTEN,
                anteilDeckel: TIER_SCORE.ANTEIL_DECKEL, anteilGewicht: TIER_SCORE.ANTEIL_GEWICHT,
                wrDeckel: TIER_SCORE.WR_DECKEL, wrGewicht: TIER_SCORE.WR_GEWICHT,
                labsWrDeckel: TIER_SCORE.LABS_WR_DECKEL, labsWrGewicht: TIER_SCORE.LABS_WR_GEWICHT,
                tag2Deckel: TIER_SCORE.TAG2_DECKEL, tag2Gewicht: TIER_SCORE.TAG2_GEWICHT
            });

            let html = heroHtml + overallTop8Html + cmGrundlage + '<div class="tier-listen-huelle">';

            // Render each tier
            ['tier-1', 'tier-2', 'tier-3', 'tier-trending'].forEach(tierKey => {
                const decks = tierGroups[tierKey];
                if (decks.length === 0) return;
                const tierMeta = tierTitles[tierKey];

                // Tier 1 bis 3 bekommen die volle Archetyp-Karte, eine je
                // Zeile: das sind die Decks, die man wirklich gegeneinander
                // abwaegt, und die Zahlen gehoeren neben die Rangliste statt
                // hinter einen Klick.
                //
                // Tier 3 stand bis zum 19.08.2026 nicht dabei. Die Begruendung
                // im alten Kommentar war "45 volle Karten mit offenen
                // Matchup-Tabellen waeren rund 25 000 px" — die galt fuer Tier 3
                // UND Trending zusammen und fuer offene Tabellen. Beides trifft
                // nicht mehr zu: die Karte klappt ihre Matchups zu.
                //
                // GEMESSEN am 19.08.2026, 1440 px:
                //     eine Karte                220 px
                //     Tier 3, 9 Decks           als Kacheln:   590 px
                //                               als Karten:  2.161 px
                //     Abschnitt "Tier-Liste"    4.631 px -> 6.202 px
                //
                // Das kostet niemanden etwas, der es nicht sehen will: der
                // ganze Abschnitt faengt zugeklappt an.
                //
                // Trending bleibt kompakt — 20 Decks, und das sind gerade die,
                // bei denen die Zahlen am duennsten sind.
                const isStacked = (tierKey === 'tier-1' || tierKey === 'tier-2' || tierKey === 'tier-3');
                const gridCls = isStacked ? 'arc-inline-list' : 'deck-grid tier-deck-grid';

                // UI-13: auch der Rogue-Block ist offen — kein <details>
                // mehr. Eine Unterzeile steht nur, wenn es eine gibt.
                /* UI-169 (Hausi 29.11.2026): jedes Tier startet zugeklappt und
                   zeigt eine Reihe Sprite-Kacheln, eine je Deck. Tipp auf eine
                   Kachel klappt nur dieses Deck auf, Tipp auf die Ueberschrift
                   das ganze Tier (js/tier-klappen.js). */
                const spriteKacheln = decks.map(d => {
                    const n = String(d.archetype || '');
                    const bild = (window.ArchetypeIcons && typeof window.ArchetypeIcons.getIconHtml === 'function')
                        ? window.ArchetypeIcons.getIconHtml(n, { size: 'lg', layout: 'inline', alt: '' }) : '';
                    return `<button type="button" class="tier-sprite"${bild ? '' : ' data-leer'} data-tier-deck="${escapeHtmlAttr(n)}" title="${escapeHtmlAttr(n)}" aria-label="${escapeHtmlAttr(n)}" aria-pressed="false">${bild || `<span class="tier-sprite-name">${escapeHtml(n)}</span>`}</button>`;
                }).join('');
                html += `
                    <div class="tier-section ${tierKey} tier-zu" id="cm-${tierKey}">
                        <h3>${tierMeta.title}${tierMeta.subtitle ? ` <small>${tierMeta.subtitle}</small>` : ''}</h3>
                        <div class="tier-sprites">${spriteKacheln}</div>
                        <div class="tier-inhalt"><div class="${gridCls}">`;
                
                decks.forEach(deck => {
                    const archetypeName = deck.archetype;
                    
                    const share = parseLocaleNumber(deck.share || deck.new_share, 0);
                    const oldShare = parseLocaleNumber(deck.old_share, 0);
                    const winRate = parseLocaleNumber(deck.winrate || deck.new_winrate, 0);
                    const powerScore = calculatePowerScore(share, winRate);
                    // Das Banner zeigte die ROHE Win Rate, waehrend dieselbe
                    // Datei fuer die Tier-Einordnung die geglaettete adjWR
                    // benutzt (computeTierScore, Listen-Vorwert k = 50). Sichtbar wurde das im
                    // Rogue-Block: "0.0 % · 100.0 % WR · 1 Decks" — eine Kachel
                    // in Tier-1-Groesse fuer ein Deck mit drei Partien. Die
                    // Seite glaubte ihrer eigenen Rohzahl fuer die Sortierung
                    // nicht und druckte sie trotzdem gross. Jetzt steht die
                    // Zahl da, nach der auch einsortiert wird; die rohe steht
                    // im Titel, wo man sie nachschlagen kann.
                    const sc = deck._tierScore;
                    /* DA-101 (26.12.2026): gezeigt wird die Zahl von Limitless; bei wenigen
                       Matches steht die Bilanz statt einer Prozentzahl (Festlegung DA-50, 20 Matches). */
                    const zeigWR = Number.isFinite(deck.winrateMitU) ? deck.winrateMitU : winRate;
                    const _bl = deck.bilanz;
                    const _blN = _bl ? _bl.s + _bl.n + (_bl.u || 0) : null;
                    const wrText = (_blN != null && _blN < 20) ? `${_bl.s}–${_bl.n}–${_bl.u || 0}` : `${fmtPct(zeigWR)} WR`;
                    const listenN = parseInt(deck.new_count || 0) || 0;
                    // Und ab wann eine Zahl hier als duenn markiert wird.
                    // Die Glaettung zieht kleine Stichproben schon Richtung
                    // 50 %, aber sie sagt es nicht: "51,3 % WR · 10 Listen"
                    // sieht aus wie "51,1 % WR · 187 Listen". Dieselbe
                    // Groessenordnung wie die Untergrenze der Konversions-
                    // tabelle (CONV_MIN_N = 20), damit die Seite ueberall
                    // dieselbe Grenze zieht.
                    const ROGUE_MIN_LISTEN = (typeof CONV_MIN_N === 'number') ? CONV_MIN_N : 20;
                    // Und dazu, welche der drei Konventionen das ist. Die
                    // Ladder-Datei rechnet S/(S+N+U); die Matchup-Tabelle im
                    // Archetyp-Kaertchen daneben rechnet S/(S+N). Zwei
                    // richtige Zahlen, die ohne diesen Zusatz aussehen wie
                    // ein Widerspruch.
                    /* BEFUND 08.09.2026: die Kachel schrieb „0,7 % · 49,4 % WR".
                       „WR" ist eine Kurzform, und sie war nur dann aufgeloest,
                       wenn die Glaettung gegriffen hatte — ohne Glaettung stand
                       das Kuerzel voellig nackt da. Jetzt traegt JEDE Kachel den
                       vollen Namen und die Formel; der Glaettungssatz kommt
                       dahinter, wo es einen gibt. */
                    const wrGlatt = (sc && isFinite(sc.adjWR)) ? ((getLang() === 'de'
                        ? `  Fürs Tier zählt der zum Mittel gezogene Wert ${fmtPct(sc.adjWR)} (${listenN} Listen).`
                        : `  The tier uses the value pulled toward the mean, ${fmtPct(sc.adjWR)} (${listenN} lists).`)) : '';
                    // DA-47: S/(S+N) aus der Bilanz (alle 114 Zeilen der Vergleichsdatei haben
                    // eine, gemessen 05.10. in tests/unit/test-w1-konvention-passt.js).
                    const wrTitel = escapeHtml(tierQuotenHinweis('mitUnentschieden') + wrGlatt);
                    
                    // Get archetype image
                    const archetypeCards = fuzzyArchetypeLookup(archetypeName, cardDataByArchetype);
                    const imageUrl = getArchetypeImage(archetypeName, archetypeCards);
                    
                    // Trend indicator
                    const shareChange = share - oldShare;
                    let trendHtml = getDeckTrendBadge(archetypeName, shareChange);
                    
                    const countChange = parseInt(deck.count_change || 0);
                    if (!trendHtml) {
                        if (countChange > 0) {
                            trendHtml = `<span class="stat-badge stat-trend-up">+${countChange}</span>`;
                        } else if (countChange < 0) {
                            trendHtml = `<span class="stat-badge stat-trend-down">${countChange}</span>`;
                        }
                    }
                    
                    const archetypeEscaped = escapeHtmlAttr(escapeJsStr(archetypeName));
                    
                    // Inline trend chip — ▲ +0.3% vs prev / ▼ -0.7% / → flat.
                    // Previous value explicit so users immediately see the
                    // delta without mental math (TrainerHill pattern).
                    // F-20 from visual sweep: tooltip now spells out the
                    // 7-day window so '-0.1 %' isn't read as 'since
                    // yesterday' or 'since last quarter'.
                    //
                    // Der Chip trug einen englischen Titel und einen Punkt als
                    // Dezimaltrenner auf einer deutschen Seite. Beides folgt
                    // jetzt derselben Formatierung wie die Zahlen daneben.
                    let inlineTrend = '';
                    if (oldShare > 0) {
                        const vorher = fmtPct(oldShare);
                        const chipTitel = escapeHtml(t('tier.rogueTrendTip').replace('{vorher}', vorher));
                        if (Math.abs(shareChange) >= 0.05) {
                            const arrow = shareChange > 0 ? '▲' : '▼';
                            const cls   = shareChange > 0 ? 'tier-trend-up' : 'tier-trend-down';
                            inlineTrend = `<span class="tier-trend-chip ${cls}" title="${chipTitel}">${arrow}&nbsp;${vorher}</span>`;
                        } else {
                            inlineTrend = `<span class="tier-trend-chip tier-trend-flat" title="${chipTitel}">→&nbsp;${vorher}</span>`;
                        }
                    }

                    // When labs CSV is loaded for this meta, surface the
                    // tournament WR + #tournaments so users can see *why*
                    // the tier ranking weighs this deck high/low — pure
                    // share would never explain a strong-WR deck climbing
                    // past a higher-share one.
                    let labsBadge = '';
                    const _sc = deck._tierScore;
                    if (_sc && _sc.labsHit && labsByName) {
                        const ent = labsByName[archetypeName];
                        if (ent) {
                            // Formel ins Tooltip. Eine Win Rate ohne ihre
                            // Konvention ist auf dieser Seite nicht eindeutig:
                            // die Rohdaten tragen drei verschiedene, und der
                            // Unterschied betraegt bis zu 6,4 pp auf identischer
                            // Bilanz. Trainer Hill macht das vor und schreibt die
                            // Formel neben die Zahl.
                            const _labsTitle = tierQuotenHinweis('matchpunkte') + '  ' + (getLang() === 'de'
                                ? `Turnierdaten aus Limitless Labs · ${ent.tournaments} Turniere, ${ent.games} Matches.`
                                : `Limitless Labs tournament data · ${ent.tournaments} tournaments, ${ent.games} matches.`);
                            /* DA-35 (03.10.2026, Tiefenanalyse D-09): die Quote kam
                               teils aus 4–7 Spielern („40,5 %" aus 4 Spielern) ohne
                               Hinweis. Unter RUTSCH_MIN_SPIELER steht die Bilanz
                               S–N–U statt einer Prozentzahl. */
                            const RUTSCH_MIN_SPIELER = 10;
                            const _duennMajor = Number.isFinite(ent.players) && ent.players < RUTSCH_MIN_SPIELER;
                            const _wert = _duennMajor
                                ? `${ent.wins}–${ent.losses}–${ent.ties} · ${ent.players} ${getLang() === 'de' ? 'Spieler' : 'players'}`
                                : `${fmtPct(ent.matchPointPct)} WR`;
                            labsBadge = `<span class="stat-badge stat-labs" title="${escapeHtml(_labsTitle)}" data-quote-konvention="matchpunkte">🏆 ${_wert} · ${ent.tournaments}T</span>`;
                        }
                    }

                    if (isStacked) {
                        // Placeholder only — the card data (matchups, top-cut
                        // conversion) loads on its own schedule and must not
                        // hold up the tier ranking.
                        html += `<div class="arc-inline" data-deck="${escapeHtml(archetypeName)}" data-tier-deck="${escapeHtmlAttr(archetypeName)}"></div>`;
                        return;
                    }

                    html += `
                        <div class="deck-banner-card" data-deck-name="${escapeHtmlAttr(String(archetypeName || '').toLowerCase())}" data-tier-deck="${escapeHtmlAttr(archetypeName)}" onclick="openArchetypeCard('${archetypeEscaped}')">
                            ${imageUrl ? `<div class="deck-banner-bg" style="background-image: url('${imageUrl}')"></div>` : ''}
                            <div class="deck-banner-content">
                                <div class="deck-banner-name">${archetypeName}</div>
                                <div class="deck-banner-stats">
                                    <span class="stat-badge" title="${wrTitel}" data-quote-konvention="mitUnentschieden">${fmtPct(share)} · ${wrText}</span>
                                    ${listenN > 0
                                      ? `<span class="stat-badge stat-sample-size${listenN < ROGUE_MIN_LISTEN ? ' tier-listen-duenn' : ''}" title="${escapeHtml(listenN < ROGUE_MIN_LISTEN ? tierMitQuote(t('tier.rogueThinTip'), 'mitUnentschieden').replace('{n}', String(ROGUE_MIN_LISTEN)) : t('tier.rogueSampleTip'))}">${
                                          getLang() === 'de'
                                            ? `${listenN.toLocaleString('de-DE')} ${listenN === 1 ? 'Liste' : 'Listen'}`
                                            : `${listenN.toLocaleString('en-US')} ${listenN === 1 ? 'list' : 'lists'}`
                                        }${listenN < ROGUE_MIN_LISTEN ? ` · ${escapeHtml(t('tier.clThinSample'))}` : ''}</span>`
                                      : ''}
                                    ${labsBadge}
                                    ${inlineTrend}
                                    ${trendHtml}
                                </div>
                            </div>
                        </div>`;
                });
                
                html += `
                        </div></div>
                    </div>`;
            });
            
            html += '</div>';
            
            // Prepend hero + tier sections before existing content.
            //
            // Der vorherige Lauf muss vorher raus. Bis zum 30.08.2026 lief
            // renderCurrentMetaTierList() je Seitenaufruf genau einmal, da
            // war das gleichgueltig. Seit der Sprachwechsel sie ein zweites
            // Mal ruft, wuerde das blosse Voranstellen Hero-Bereich und
            // Tier-Liste zweimal untereinander zeigen — einmal je Sprache
            // (nachgemessen: 2 x .tier-hero-section, "Top-Archetypen" ueber
            // "Top Archetypes"). Die erzeugten Knoten werden deshalb
            // markiert und beim naechsten Lauf zuerst entfernt.
            // Nicht ':scope >': ds-sections.js sortiert die erzeugten
            // Bloecke nach dem Einfuegen in .ds-sec-Abschnitte um, sie
            // stehen danach also nicht mehr direkt unter dem Host.
            container.querySelectorAll('[data-cm-tier-block="1"]').forEach(el => el.remove());
            const tierFragment = document.createRange().createContextualFragment(html);
            Array.from(tierFragment.children).forEach(el => el.setAttribute('data-cm-tier-block', '1'));
            container.insertBefore(tierFragment, container.firstChild);

            // Fill the stacked archetype cards. Deliberately after the
            // innerHTML assignment and deliberately not awaited: the tier
            // ranking is already on screen, and the cards arrive when their
            // own data does.
            if (typeof window.renderInlineArchetypeCards === 'function') {
                window.renderInlineArchetypeCards(container);
            }
        }
        
        /**
         * Calculate global card statistics across all decks
         * Counts how often each card appears in the meta (ignoring basic energies)
         */
        function calculateGlobalCardStats(cardDataArray) {
            // Basic energies to exclude
            const basicEnergies = new Set([
                'grass energy', 'fire energy', 'water energy', 'lightning energy', 
                'psychic energy', 'fighting energy', 'darkness energy', 'metal energy', 
                'fairy energy', 'dragon energy', 'basic grass energy', 'basic fire energy',
                'basic water energy', 'basic lightning energy', 'basic psychic energy',
                'basic fighting energy', 'basic darkness energy', 'basic metal energy'
            ]);
            
            if (!cardDataArray || cardDataArray.length === 0) return [];
            
            // Get unique archetypes to count total decks
            const uniqueArchetypes = new Set(cardDataArray.map(c => c.archetype).filter(Boolean));
            const totalDecks = uniqueArchetypes.size;
            const safeTotalDecks = Math.max(1, Math.floor(totalDecks));
            
            // Aggregate cards globally
            const globalCardStats = {};
            
            cardDataArray.forEach(card => {
                const cardName = card.card_name;
                const normalizedName = cardName.toLowerCase().trim();
                
                // Skip basic energies
                if (basicEnergies.has(normalizedName)) return;
                
                // Initialize card entry if doesn't exist
                if (!globalCardStats[cardName]) {
                    globalCardStats[cardName] = {
                        name: cardName,
                        archetypes: new Set(),
                        total_appearances: 0,
                        image_url: card.image_url || '',
                        type: card.type || '',
                        rarity: card.rarity || '',
                        set_code: card.set_code || '',
                        set_number: card.set_number || '',
                        /* ALLE Sets, in denen dieser Name im Bestand
                           liegt — nicht nur das der ersten Zeile.
                           BEFUND 16.09.2026: `set_code` oben nimmt den
                           Druck der ZUERST gelesenen Zeile. Fuer die
                           Anzeige reicht das; fuer die Frage "steht
                           diese Karte im neuen Set?" ist es eine
                           Zufallsantwort. Gemessen an
                           data/current_meta_card_data.csv: 37 Namen
                           tragen PBL in der ersten Zeile, 39 tragen es
                           in irgendeiner — Chi-Yu (MEG/PBL/TWM) und
                           Slowpoke fielen allein wegen der Zeilenfolge
                           heraus. Die Zeilenfolge ist keine
                           Entscheidung. */
                        set_codes: new Set(),
                        /* ACE SPEC ist eine Eigenschaft der KARTE, nicht
                           eines Drucks — jeder Druck von "Unfair Stamp"
                           ist eine. Diese Aufstellung fasst ohnehin nach
                           Namen zusammen, also steht das Kennzeichen auf
                           derselben Ebene. Gemessen an
                           data/current_meta_card_data.csv (11.09.2026):
                           23 Namen mit "Yes", 498 mit "No", 7 leer — und
                           KEIN Name mit widerspruechlichen Werten. */
                        is_ace_spec: ''
                    };
                }
                
                // Add archetype to set (for unique deck count)
                globalCardStats[cardName].archetypes.add(card.archetype);
                globalCardStats[cardName].total_appearances++;
                if (card.set_code) {
                    globalCardStats[cardName].set_codes.add(
                        String(card.set_code).trim().toUpperCase());
                }
                /* Ein einziges "Yes" genuegt; ein leeres Feld
                   ueberschreibt ein gesetztes nie. Die Regel dahinter
                   steht in backend/core/ace_spec_regel.py und laesst das
                   Feld bewusst leer, wo sie nichts belegen kann — ein
                   leeres Feld heisst "unbekannt", nicht "nein". */
                if (String(card.is_ace_spec || '').trim().toLowerCase() === 'yes') {
                    globalCardStats[cardName].is_ace_spec = 'Yes';
                } else if (!globalCardStats[cardName].is_ace_spec && card.is_ace_spec) {
                    globalCardStats[cardName].is_ace_spec = String(card.is_ace_spec).trim();
                }
            });
            
            // Calculate global share and convert to array
            const result = Object.values(globalCardStats).map(card => {
                const deckInclusionCount = card.archetypes.size;
                const rawShare = (deckInclusionCount / safeTotalDecks) * 100;
                const globalShare = Math.min(100, Math.max(0, rawShare));
                if (rawShare > 100.01) {
                    console.warn('[TopCards] Global share capped above 100%', {
                        card: card.name,
                        rawShare,
                        cappedShare: globalShare,
                        deckInclusionCount,
                        safeTotalDecks
                    });
                }
                
                return {
                    name: card.name,
                    deck_inclusion_count: deckInclusionCount,
                    global_share: parseFloat(globalShare.toFixed(1)),
                    total_appearances: card.total_appearances,
                    image_url: card.image_url,
                    type: card.type,
                    rarity: card.rarity,
                    set_code: card.set_code,
                    set_codes: Array.from(card.set_codes),
                    set_number: card.set_number,
                    is_ace_spec: card.is_ace_spec
                };
            });
            
            // Sort by global share (descending)
            result.sort((a, b) => b.global_share - a.global_share);

            // Der Nenner der Prozente ist die Zahl der Archetypen (nicht der
            // Decklisten). Er wird an das Ergebnis gehängt, damit das Widget
            // ihn einmal ausweisen kann ("von N Archetypen") — sonst liest der
            // Prozentwert wie ein Anteil an allen Decklisten (F21).
            result.totalArchetypes = safeTotalDecks;

            return result;
        }
        
        /**
         * Render Top Cards Widget (Format Staples)
         * Shows the most used cards across all decks in the current meta
         */
        /* ── Format-Staples: welcher Druck wird gezeigt ────────────────
         *
         * Es gibt keinen Modus-Umschalter mehr. Betreiber am 28.08.2026:
         * "generell brauchen wir da nicht gespielter Druck, niedrige
         * Seltenheit und max Seltenheit anbieten, da bieten wir einfach
         * nur default min rarity an und man kann ueber den Stern die
         * Raritaet aendern und Bild generiert dann so wie gerade die
         * Anzeige ist."
         *
         * Also: immer der guenstigste Druck, und wer eine Karte anders
         * haben will, waehlt sie ueber den Stern einzeln. Das Bild nimmt,
         * was zu sehen ist — kein zweiter Zustand, der abweichen kann.
         *
         * 'min' laeuft durch getPreferredVersionForCard(), denselben
         * Aufloeser, den die City League und die Kartenuebersicht des
         * laufenden Metas benutzen.
         *
         * Die Prozentzahl gehoert der KARTE, nicht dem Druck. Ein
         * Artwork-Wechsel bewegt darum keine Zahl; der Hinweis unter den
         * Kacheln sagt das, weil ein Bildwechsel direkt ueber einer
         * Prozentzahl sonst gelesen wird, als haette sich die Zahl
         * geaendert.
         */
        const STAPLES_DRUCK = 'min';

        /* Wie viele Staples gezeigt werden. 15 ist die gewachsene Zahl
         * und bleibt die Voreinstellung — nach Pokegear 3.0 (65,0 %)
         * faellt die Liste auf Budew (53,3 %), der groesste Sprung der
         * ganzen Top 30. Genau da endet das Pflichtprogramm. Wer die
         * zweite Reihe sehen will, schaltet auf 30. */
        const STAPLES_STUFEN = [15, 30];
        const STAPLES_ANZAHL_KEY = 'staples_anzahl_v1';
        let _staplesAnzahl = 15;
        let _staplesDaten = null;

        /* ── Die Kartenarten als eigene Listen ────────────────────────
         *
         * GEMELDET am 10.09.2026: "koennen wir Most played noch mal also
         * Option geben Top 10 Pokemon, Top 10 Supporter, Top 10 Items,
         * Top 10 Tools, Top 10 Stadion und Top 10 Special Energie.
         * Wichtig ist hier nicht einfach immer Top 10 zu zeigen wenn halt
         * nur 3 relevant sind dann halt auch nur 3 Anzeigen."
         *
         * DAS IST DER PUNKT DIESER LISTE. Sie zeigt nicht die haeufigsten
         * Karten, sondern die Karten, die VIELE ARCHETYPEN teilen — der
         * Prozentwert unter jeder Karte ist der Anteil der Archetypen,
         * nicht der Decklisten. Eine Liste, die immer auf zehn
         * auffuellt, behauptet damit zehn geteilte Karten, wo es
         * vielleicht zwei gibt.
         *
         * DIE SCHWELLE: 25 % der Archetypen, vom Betreiber gewaehlt.
         * Gemessen an data/current_meta_card_data.csv, Stand 10.09.2026
         * (62 Archetypen, 519 verschiedene Karten ohne Basis-Energie) —
         * so viele Karten stehen je Art ueber der Schwelle:
         *
         *     Pokemon          17     Stadion            4
         *     Item             17     Special Energy     3
         *     Supporter        14     Tool               2
         *
         * Dazu seit dem 11.09.2026 die Querliste ACE SPEC: 6 Karten
         * ueber der Schwelle (Unfair Stamp 53,2 %, Secret Box 50,0 %,
         * Hero's Cape 41,9 %, Prime Catcher 30,6 %, Precious Trolley
         * und Legacy Energy je 25,8 %) — nachgerechnet an derselben
         * Datei, mit derselben Zusammenfassung nach Namen wie im Widget.
         *
         * Genau der gewuenschte Effekt: Pokemon und Item fuellen die
         * Zehn, Tool zeigt zwei. Zum Vergleich lagen die anderen
         * geprueften Schwellen daneben — bei 10 % kaeme fast jede Art
         * auf volle zehn (Pokemon 50, Item 32, Supporter 25), bei 50 %
         * blieben Stadion und Special Energy ganz leer.
         *
         * `null` als Art heisst "alle" — das ist die gewachsene Ansicht
         * mit ihren Stufen 15/30 und OHNE Schwelle. Sie bleibt die
         * Voreinstellung; die Artenlisten kommen daneben. */
        const STAPLES_ART_SCHWELLE = 25;   // Prozent der Archetypen
        const STAPLES_ART_MAX = 10;
        /* UI-161 (Hausi, 10.11.2026): „Neues Set" zeigt bis zu 30 Karten, die sechs Arten bleiben bei 10. */
        const STAPLES_NEUES_SET_MAX = 30;
        const STAPLES_ART_KEY = 'staples_art_v1';
        /* DAS NEUE SET KOMMT NICHT UEBER 25 % — UND KANN ES NICHT.
           ------------------------------------------------------
           GEMESSEN am 16.09.2026 an data/current_meta_card_data.csv
           (61 Archetypen, 518 Namen): von den 39 Namen, die einen
           PBL-Druck tragen, liegt der STAERKSTE bei 24,6 % — Gwynn in
           15 von 61 Archetypen. Fuer 25 % braeuchte er 16. Es fehlt
           genau EIN Archetyp, und deshalb war die Liste „Neues Set"
           leer, seit sie am 11.09.2026 gebaut wurde. Nicht wegen einer
           Rotation: current_set steht seit dem 17.07.2026 auf PBL.

           Der Fehler war nicht die Zahl 25, sondern sie hier
           anzuwenden. 25 % beantwortet die Frage "welche Karte teilen
           viele Archetypen" — das ist die Frage der sechs Kartenarten.
           „Neues Set" fragt etwas anderes: "was aus diesem Set wird
           ueberhaupt gespielt". Ein Set, das seit Wochen draussen ist,
           erreicht formatweite 25 % nur mit seinen ein, zwei besten
           Karten; ein Set, das seit einem Tag draussen ist, nie.

           Die Bedingung, die hier wirklich gemeint ist: die Karte wird
           nicht nur von EINEM Deck gespielt. Ein einzelner Archetyp ist
           die Techkarte eines Decks, zwei sind ein Anfang. Die Zahl
           haengt damit an der Bedingung und nicht am Formatumfang —
           sie bleibt richtig, wenn das Feld von 61 auf 20 Archetypen
           schrumpft, was direkt nach einer Rotation der Normalfall ist.
           Gemessen: 30 der 39 PBL-Namen liegen in >= 2 Archetypen,
           9 in genau einem. */
        const STAPLES_NEUES_SET_MIN_ARCHETYPEN = 2;
        /* Reihenfolge = Reihenfolge der Knoepfe. `typen` sind die Werte
           der Spalte `type` in data/current_meta_card_data.csv — gemessen
           am 10.09.2026, nicht geraten: Basic / Stage 1 / Stage 2 sind
           die drei Pokemon-Stufen, die uebrigen stehen fuer sich. */
        /* DIE DEUTSCHEN NAMEN SIND DIE DES DEUTSCHEN SPIELS, NICHT
           UEBERSETZTE ENGLISCHE (10.09.2026).
           --------------------------------------------------------
           Beim ersten Anlauf stand hier "Supporter" — und
           tests/e2e_i18n_language_purity.py fiel prompt um: das Wort
           steht auf seiner Sperrliste (Zeile 68), weil die deutschen
           Karten "Unterstuetzer" heissen. Genauso "Tools": das deutsche
           Spiel nennt sie Ausruestung.

           Der Test hatte recht, und er hat den Fehler gefunden, bevor
           ihn jemand auf der Seite lesen musste.

           ENTSCHEIDUNG HAUSI (04.10.2026, Tiefenanalyse UI-76/UI-88): die
           Typnamen folgen der Szenesprache wie im Profil-Builder:
           Supporter / Item / Tool, nicht Unterstuetzer / Items /
           Ausruestung. Vorher standen auf der Seite beide Fassungen.
           Die Sperrliste in tests/e2e_i18n_language_purity.py ist
           entsprechend angepasst. */
        const STAPLES_ARTEN = [
            { id: 'pokemon', typen: ['Basic', 'Stage 1', 'Stage 2', 'V-UNION', 'VMAX', 'VSTAR', 'Level Up'],
              de: 'Pokémon',         en: 'Pokémon' },
            { id: 'supporter', typen: ['Supporter'],
              de: 'Supporter',       en: 'Supporters' },
            { id: 'item', typen: ['Item'],
              de: 'Item',            en: 'Items' },
            { id: 'tool', typen: ['Tool'],
              de: 'Tool',            en: 'Tools' },
            { id: 'stadion', typen: ['Stadium'],
              de: 'Stadion',         en: 'Stadiums' },
            { id: 'energie', typen: ['Special Energy'],
              de: 'Spezial-Energie', en: 'Special Energy' },
            /* ACE SPEC steht QUER zu den anderen (11.09.2026, auf Wunsch
               des Betreibers: "ruhig die ACE Spec in der jeweiligen
               Kategorie anzeigen wo sie hingehoeren aber fuer Ace Spec
               gesamt auch zeigen").
               Sie ist keine Kartenart, sondern ein Kennzeichen: gemessen
               an data/current_meta_card_data.csv (11.09.2026) verteilen
               sich die 23 ACE-SPEC-Karten des Metas auf Item (14),
               Ausruestung (4), Spezial-Energie (3) und Stadion (2). Sie
               bleiben deshalb dort stehen, wo sie hingehoeren, UND
               bekommen diese eigene Liste. Eine Karte steht damit
               bewusst in zwei Listen — der Erklaertext hinter dem
               Professor-Eich-Knopf sagt das.
               `typen` fehlt hier absichtlich; ausgewaehlt wird ueber das
               Kennzeichen, siehe staplesNachArt(). */
            { id: 'ace', kennzeichen: 'ace_spec',
              de: 'ACE SPEC', en: 'ACE SPEC' },
            /* DAS NEUESTE SET — auch keine Kartenart (11.09.2026).
               Bestellt: „wir koennen noch einen weiteren Filter machen,
               All used cards newest Set … damit man alle wichtigen
               Karten des neuen Sets sieht."
               Das Set-Kuerzel steht NICHT hier: es kommt zur Laufzeit
               aus window._formatWindow (gespeist von
               data/format_window.json), sonst waere der Filter bei der
               naechsten Rotation falsch — und beim Wechsel auf TEF-30C
               am 25.09. ist genau das der Fall. Die Beschriftung traegt
               deshalb das Kuerzel mit, damit man sieht, WELCHES Set
               gemeint ist. */
            { id: 'neuesSet', kennzeichen: 'neues_set',
              de: 'Neues Set', en: 'Newest set' }
        ];
        let _staplesArt = null;

        function staplesArt() { return _staplesArt; }

        /**
         * AUF WELCHES SET DER FILTER „NEUES SET" ZEIGT.
         *
         * Zwei Felder aus data/format_window.json, und sie beantworten
         * zwei VERSCHIEDENE Fragen:
         *
         *   current_set    welches FORMAT gerade gespielt wird. Es
         *                  wechselt erst, wenn echte Turnierlisten das
         *                  neue Set belegen (Ankerriegel,
         *                  backend/core/update_sets.py). Ein Sammelset
         *                  wie 30C dreht es womoeglich nie.
         *   neuestes_set   welches Set zuletzt ERSCHIENEN ist. Reines
         *                  Erscheinungsdatum, ohne Riegel.
         *
         * Dieser Filter heisst „Neues Set", also zaehlt das zweite.
         *
         * DIE KARENZ VON EINEM TAG ist eine Anweisung des Betreibers
         * (16.09.2026): "Nur die meiste genutzten Karten aus dem neuen
         * Set muessen halt sofort in dem Fall von PBL auf 30C
         * umspringen aber halt auch erst ab 1 Tag nach Release."
         * Am Erscheinungstag selbst steht also noch das vorherige Set
         * da — `tag > erschienen`, nicht `>=`.
         *
         * Fehlt eines der Felder oder das Datum, faellt die Regel auf
         * current_set zurueck: dann verhaelt sich der Filter wie vor
         * dem 16.09.2026, statt gar nichts zu zeigen.
         */
        function neuesSetCode(heute) {
            const fw = (typeof window !== 'undefined' && window._formatWindow)
                ? window._formatWindow : {};
            const laufend = String(fw.current_set || '').trim().toUpperCase();
            const neuestes = String(fw.neuestes_set || '').trim().toUpperCase();
            const erschienen = String(fw.neuestes_set_release_date || '').trim();
            /* `typeof Date` aus demselben Grund wie `typeof window`:
               die Regel laeuft in tests/unit/ in einem vm-Kontext, der
               nur mitbekommt, was er ausdruecklich hereinreicht. */
            const tag = String(heute || '').trim()
                || ((typeof Date !== 'undefined')
                    ? new Date().toISOString().slice(0, 10) : '');
            if (neuestes && erschienen && tag && tag > erschienen) return neuestes;
            return laufend;
        }

        /** Alle Sets, in denen ein Kartenname im Bestand gedruckt ist. */
        function kartenSets(c) {
            const viele = (c && Array.isArray(c.set_codes) && c.set_codes.length)
                ? c.set_codes : [(c && c.set_code) || ''];
            return viele.map(x => String(x || '').trim().toUpperCase())
                        .filter(x => x !== '');
        }

        /* Art setzen UND merken — eine Stelle fuer beides.
           `null` raeumt den Speichereintrag weg, statt "null" als Text
           hineinzuschreiben; sonst laege beim naechsten Laden eine
           Zeichenkette dort, die keiner Art entspricht. */
        function setzeStaplesArt(id) {
            _staplesArt = id || null;
            try {
                if (_staplesArt) localStorage.setItem(STAPLES_ART_KEY, _staplesArt);
                else localStorage.removeItem(STAPLES_ART_KEY);
            } catch (_e) { /* privater Modus: die Auswahl gilt fuer diese Sitzung */ }
            return _staplesArt;
        }

        function ladeStaplesArt() {
            try {
                const v = localStorage.getItem(STAPLES_ART_KEY);
                if (v && STAPLES_ARTEN.some(a => a.id === v)) _staplesArt = v;
            } catch (_e) { /* egal */ }
            return _staplesArt;
        }

        /* UI-161: leeres Herz = nicht auf der Wunschliste, volles Herz = drauf. Die Wunschliste ist
           window.userWishlist (Menge von "Name|Set|Nummer"). */
        function staplesAufWunschliste(kartenId) {
            return typeof window !== 'undefined' && !!window.userWishlist
                && typeof window.userWishlist.has === 'function' && window.userWishlist.has(kartenId);
        }
        /* Zeichnet nur die Herzen neu (nach Anmeldung, Hinzufuegen, Entfernen) — kein Neuaufbau des Widgets. */
        function staplesHerzenAbgleichen() {
            if (typeof document === 'undefined') return;
            document.querySelectorAll('.top-card-herz[data-wunsch-id]').forEach(b => {
                const drauf = staplesAufWunschliste(b.getAttribute('data-wunsch-id'));
                b.classList.toggle('ist-gewuenscht', drauf);
                b.setAttribute('aria-pressed', drauf ? 'true' : 'false');
                b.textContent = drauf ? '♥' : '♡';
            });
        }
        window.staplesHerzenAbgleichen = staplesHerzenAbgleichen;

        /* UI-161 (Hausi, 10.11.2026): ein Legendary-Stadion besteht aus zwei Haelften und wird nur als
           Paar gespielt. Zeigt die Liste eine Haelfte, steht die andere direkt daneben — erkannt an
           (Set, Nummer), nicht am Namen. Die Daten fuehren die Karte nach NAMEN bei einer Nummer; die
           zweite Kachel traegt dieselben Zahlen. `limit` zaehlt Kacheln, nicht Karten. */
        function staplesMitHaelften(karten, limit) {
            const out = [];
            const gesetzt = {};
            const schluessel = c => String(c.set_code || '').toUpperCase() + '|'
                + String(c.set_number || '').replace(/^0+(?=\d)/, '');
            (karten || []).forEach(c => {
                if (out.length >= limit) return;
                const partner = (typeof legendaryPartnerNummer === 'function')
                    ? legendaryPartnerNummer(c.set_number, c.set_code) : '';
                if (!partner) { out.push(c); return; }
                if (gesetzt[schluessel(c)]) return;
                if (out.length + 2 > limit) return;
                const bild = (nr) => {
                    let u = (typeof getUnifiedCardImage === 'function')
                        ? getUnifiedCardImage(String(c.set_code).toUpperCase(), nr) : '';
                    if (!u && c.image_url) {
                        const a = String(c.set_number).replace(/^0+(?=\d)/, '');
                        u = String(c.image_url).replace(
                            new RegExp('_0*' + a + '_'), '_' + String(nr).padStart(3, '0') + '_');
                    }
                    return u || c.image_url || '';
                };
                const eigene = String(c.set_number).replace(/^0+(?=\d)/, '');
                const haelften = [eigene, partner].sort((x, y) => Number(x) - Number(y));
                haelften.forEach((nr, k) => {
                    const kachel = Object.assign({}, c, {
                        set_number: nr,
                        image_url: nr === eigene ? c.image_url : bild(nr),
                        legendaerHaelfte: true,
                        haelfteZwei: k === 1
                    });
                    gesetzt[schluessel(kachel)] = true;
                    out.push(kachel);
                });
            });
            return out;
        }

        /**
         * Die Karten einer Art, ueber der Schwelle, hoechstens zehn.
         *
         * Gibt IMMER ein Feld zurueck — auch ein leeres. Der Aufrufer
         * entscheidet, was er mit null Treffern anfaengt; hier wird nicht
         * heimlich auf eine andere Art ausgewichen.
         */
        function staplesNachArt(daten, artId) {
            const art = STAPLES_ARTEN.filter(a => a.id === artId)[0];
            if (!art) return [];
            /* Zwei Auswahlwege, und der Eintrag sagt welchen: `typen`
               vergleicht die Spalte `type`, `kennzeichen` fragt ein
               eigenes Feld ab. ACE SPEC ist der zweite Fall — es ist
               keine Kartenart, sondern eine Eigenschaft, die quer zu
               ihnen liegt.
               Das Feld kennt drei Werte: "Yes", "No" und LEER. Leer
               heisst "die Regel konnte es nicht belegen", nicht "nein"
               (backend/core/ace_spec_regel.py). Hier zaehlt deshalb nur
               ein ausdrueckliches "Yes" — eine Karte ohne Beleg in die
               ACE-SPEC-Liste zu stellen waere geraten. */
            const passt = art.kennzeichen === 'ace_spec'
                ? (c => String(c.is_ace_spec || '').trim().toLowerCase() === 'yes')
                : art.kennzeichen === 'neues_set'
                ? (() => {
                    /* Welches Set gemeint ist, steht in neuesSetCode() —
                       mit der Karenz von einem Tag nach dem Erscheinen. */
                    const neu = neuesSetCode();
                    /* Ohne bekanntes Set trifft NICHTS zu — der Knopf
                       erscheint dann gar nicht erst (er wird nur
                       gezeichnet, wenn die Zaehlung ueber null liegt).
                       Alles durchzulassen waere schlimmer: der Filter
                       hiesse „Neues Set" und zeigte das ganze Format. */
                    if (!neu) return () => false;
                    /* Ueber ALLE Drucke des Namens, nicht ueber den
                       zuerst gelesenen — siehe set_codes oben. */
                    return c => kartenSets(c).indexOf(neu) !== -1;
                })()
                : (() => {
                    const menge = {};
                    (art.typen || []).forEach(t => { menge[t] = true; });
                    return c => menge[String(c.type || '').trim()] === true;
                })();
            /* ZWEI SCHWELLEN, WEIL ES ZWEI FRAGEN SIND.
               Die sechs Kartenarten fragen "wer wird breit geteilt" —
               dafuer ist der Anteil der Archetypen das Mass. „Neues
               Set" fragt "was daraus wird ueberhaupt gespielt"; dort
               schneidet dasselbe Mass die ganze Liste weg (die
               Rechnung steht bei STAPLES_NEUES_SET_MIN_ARCHETYPEN). */
            const ueberSchwelle = art.kennzeichen === 'neues_set'
                ? (c => Number(c.deck_inclusion_count) >= STAPLES_NEUES_SET_MIN_ARCHETYPEN)
                : (c => Number(c.global_share) >= STAPLES_ART_SCHWELLE);
            return staplesMitHaelften(
                (daten || []).filter(passt).filter(ueberSchwelle),
                art.kennzeichen === 'neues_set' ? STAPLES_NEUES_SET_MAX : STAPLES_ART_MAX);
        }

        /**
         * WELCHE KARTEN GERADE GEZEIGT WERDEN — die EINE Quelle dafuer.
         *
         * BEFUND 11.09.2026, vom Betreiber gemeldet: nach dem Umschalten
         * auf "Pokémon" standen unter den Bildern die richtigen Namen
         * (Shaymin, Meowth ex, Fezandipiti ex …), die BILDER daneben
         * waren aber Night Stretcher, Boss's Orders, Lillie's
         * Determination — die Karten der ungefilterten Liste.
         *
         * Ursache: es gab zwei Stellen, die die Auswahl trafen.
         * renderTopCardsWidget() beruecksichtigte die Art, staplesListe()
         * nicht — die nahm weiter `daten.slice(0, staplesAnzahl())`. Und
         * zeichneStaplesBilderNeu() paart beide NACH POSITION:
         * `liste[i]` zur i-ten Kachel. Sobald die Auswahl auseinanderlief,
         * bekam jede Kachel das Bild einer fremden Karte.
         *
         * Deshalb steht die Regel jetzt genau einmal hier, und beide
         * rufen sie. Eine Auswahl, die an zwei Stellen gerechnet wird,
         * laeuft frueher oder spaeter auseinander — hier hat es einen Tag
         * gedauert. */
        function staplesAuswahl(daten) {
            const art = staplesArt();
            return art
                ? staplesNachArt(daten || [], art)
                : staplesMitHaelften(daten || [], staplesAnzahl());
        }

        /** Wie viele Karten jede Art gerade hergibt — fuer die Knopfzeile. */
        function staplesArtZaehlung(daten) {
            const out = {};
            STAPLES_ARTEN.forEach(a => { out[a.id] = staplesNachArt(daten, a.id).length; });
            return out;
        }

        function staplesAnzahl() { return _staplesAnzahl; }

        function ladeStaplesAnzahl() {
            try {
                const n = parseInt(localStorage.getItem(STAPLES_ANZAHL_KEY), 10);
                if (STAPLES_STUFEN.indexOf(n) !== -1) _staplesAnzahl = n;
            } catch (_e) { /* egal */ }
            return _staplesAnzahl;
        }

        /* Ein Druck je Karte. Ein von Hand gewaehltes Artwork (Stern)
         * sticht den Standarddruck — wer eine Karte gesetzt hat, will sie
         * so sehen, im Widget wie im Bild. */
        function staplesDruckFuer(card, modus) {
            const basisSet = String(card.set_code || '').toUpperCase();
            const basisNr  = String(card.set_number || '').toUpperCase();
            const roh = { set: basisSet, number: basisNr, url: card.image_url || '' };
            if (!basisSet || !basisNr) return roh;

            try {
                if (typeof window.anzeigeDruckFuer === 'function') {
                    const eigen = window.anzeigeDruckFuer(basisSet, basisNr);
                    if (eigen) {
                        const u = (typeof getUnifiedCardImage === 'function')
                            ? getUnifiedCardImage(eigen.set, eigen.number) : '';
                        if (u) return { set: eigen.set, number: eigen.number, url: u };
                    }
                }
            } catch (_e) { /* faellt auf den Modus zurueck */ }

            if (card.legendaerHaelfte) return roh;   // die Vorliebe sucht nach NAMEN und wuerde die andere Haelfte liefern
            if (modus !== 'min' && modus !== 'max') return roh;
            if (typeof getPreferredVersionForCard !== 'function') return roh;

            /* Die globale Vorliebe ist eine geteilte Variable. Sie wird
             * hier nur geliehen und im finally zurueckgegeben — ohne das
             * finally bliebe sie nach einem Fehler mitten in der Schleife
             * auf 'max' stehen und wuerde still den Deckbau umstellen. */
            const vorher = (typeof globalRarityPreference !== 'undefined') ? globalRarityPreference : null;
            try {
                globalRarityPreference = modus;
                const v = getPreferredVersionForCard(card.name, basisSet, basisNr);
                if (v && v.set && v.number) {
                    const u = (typeof getUnifiedCardImage === 'function')
                        ? getUnifiedCardImage(v.set, v.number) : '';
                    return { set: String(v.set).toUpperCase(), number: String(v.number).toUpperCase(),
                             url: u || v.image_url || roh.url };
                }
            } catch (e) {
                console.warn('[Staples] Druckwahl fehlgeschlagen fuer', card.name, e);
            } finally {
                globalRarityPreference = vorher;
            }
            return roh;
        }

        function staplesListe() {
            const daten = _staplesDaten || [];
            let rangZaehler = 0;
            return staplesAuswahl(daten).map((card, i) => {
                const d = staplesDruckFuer(card, STAPLES_DRUCK);
                if (!card.haelfteZwei) rangZaehler++;
                return {
                    rang: rangZaehler, name: card.name, share: card.global_share,
                    anzahl: card.deck_inclusion_count,
                    set: d.set, number: d.number, url: d.url
                };
            });
        }

        /* Der guenstigste Druck braucht die Kartendatenbank. Auf dem
         * Meta-Reiter ist sie oft noch nicht geladen — erst laden, dann
         * tauschen, sonst faellt jede Karte auf den Druck aus der
         * Deckliste zurueck und das Widget sieht zufaellig aus. */
        async function staplesDruckeAnwenden() {
            if (typeof window.ensureCardDatabaseReady === 'function') {
                try { await window.ensureCardDatabaseReady(); } catch (_e) { /* egal */ }
            }
            zeichneStaplesBilderNeu();
        }

        /* Nur die Bilder tauschen. Die Zahlen daneben werden absichtlich
         * nicht neu gezeichnet — sie aendern sich nicht, und ein Flackern
         * wuerde genau das behaupten. */
        function zeichneStaplesBilderNeu() {
            const liste = staplesListe();
            document.querySelectorAll('.top-cards-container .top-card-item').forEach((el, i) => {
                const eintrag = liste[i];
                const img = el.querySelector('.top-card-img');
                if (!eintrag || !img || !eintrag.url) return;
                if (img.getAttribute('src') !== eintrag.url) img.setAttribute('src', eintrag.url);
                el.dataset.druck = eintrag.set + ' ' + eintrag.number;
                /* UI-165 (Hausi 24.11.2026): „Rarity geaendert, dann hinzugefuegt —
                 * er hat bloss die normale hinzugefuegt“. Das Herz trug die Nummer
                 * des Standarddrucks fest im onclick; jetzt gehoert es dem Print,
                 * der gerade angezeigt wird. */
                const herz = el.querySelector('.top-card-herz');
                if (herz && eintrag.name && eintrag.set && eintrag.number) {
                    herz.setAttribute('data-wunsch-id', `${eintrag.name}|${eintrag.set}|${eintrag.number}`);
                }
            });
            staplesHerzenAbgleichen();
        }

        /* Ein von Hand gewaehltes Artwork wirkt sofort, ohne Neuaufbau. */
        document.addEventListener('ds:anzeigedruck', function () {
            if (document.querySelector('.top-cards-container')) zeichneStaplesBilderNeu();
        });

        /* Die Anzahl aendert die Liste, nicht nur die Bilder — das Widget
         * wird also neu gebaut, aus den schon geladenen Daten. */
        async function setStaplesAnzahl(n) {
            const wert = parseInt(n, 10);
            if (STAPLES_STUFEN.indexOf(wert) === -1) return;
            _staplesAnzahl = wert;
            try { localStorage.setItem(STAPLES_ANZAHL_KEY, String(wert)); } catch (_e) { /* egal */ }
            const behaelter = document.querySelector('.top-cards-container');
            if (behaelter && _staplesDaten) {
                behaelter.outerHTML = renderTopCardsWidget(_staplesDaten);
                try {
                    await staplesDruckeAnwenden();
                } catch (e) {
                    console.warn('[Staples] Druckmodus nach Anzahlwechsel:', e);
                }
            }
        }

        /* Das Staples-Widget aus den SCHON geladenen Zahlen neu beschriften.
         *
         * URSACHE (gemessen 30.08.2026, Startseite "Current Meta (Global)"):
         * renderTopCardsWidget() baut den ganzen Block als HTML-String und
         * setzt ihn per innerHTML; updateTranslationsInDOM() erreicht nur
         * Elemente mit data-i18n. FOLGE: nach dem Umschalten von Deutsch
         * auf Englisch standen dort weiter 34 deutsche Zeilen —
         * "Meistgespielte Karten (Format-Staples)", "von 60 Archetypen mit
         * Deckliste", "Bild generieren", der Stern-Hinweis und 15
         * Prozentzeilen samt deutschem Zahlenformat ("100,0 %" statt
         * "100.0%").
         *
         * Bewusst NICHT renderCurrentMetaTopCards(): das laedt die Zeilen
         * mit forceRefresh erneut. Einem Sprachklick ist kein zweiter
         * Datenabruf zuzumuten — die Zahlen liegen in _staplesDaten schon
         * fertig da. Gleicher Weg wie setStaplesAnzahl() darueber.
         */
        async function staplesWidgetNeuBeschriften() {
            const behaelter = document.querySelector('.top-cards-container');
            if (!behaelter || !_staplesDaten) return false;
            behaelter.outerHTML = renderTopCardsWidget(_staplesDaten);
            try {
                await staplesDruckeAnwenden();
            } catch (e) {
                console.warn('[Staples] Druckmodus nach Sprachwechsel:', e);
            }
            return true;
        }

        /* Die Art wechseln. Wie setStaplesAnzahl: die Liste wird neu
           gebaut, aus den schon geladenen Daten — kein zweiter Abruf. */
        async function setStaplesArt(id) {
            const wert = (id === null || id === 'null' || id === '') ? null : String(id);
            if (wert !== null && !STAPLES_ARTEN.some(a => a.id === wert)) return;
            /* Setzen und Merken steht in setzeStaplesArt() — EINE Stelle.
               Hier stand dieselbe Schreiblogik ein zweites Mal; als der
               Rueckfall auf "Alle" dazukam, waeren es drei gewesen. */
            setzeStaplesArt(wert);
            const behaelter = document.querySelector('.top-cards-container');
            if (behaelter && _staplesDaten) {
                behaelter.outerHTML = renderTopCardsWidget(_staplesDaten);
                try {
                    await staplesDruckeAnwenden();
                } catch (e) {
                    console.warn('[Staples] Druckmodus nach Artwechsel:', e);
                }
            }
        }

        window.setStaplesAnzahl = setStaplesAnzahl;
        window.setStaplesArt = setStaplesArt;
        window.staplesListe = staplesListe;
        /* Fuer Tests und fuer die Bildkarte: die Auswahlregeln, ohne den
           Umweg ueber das gezeichnete Markup. */
        window.staplesArten = {
            liste: () => STAPLES_ARTEN.map(a => Object.assign({}, a)),
            schwelle: () => STAPLES_ART_SCHWELLE,
            mindestArchetypen: () => STAPLES_NEUES_SET_MIN_ARCHETYPEN,
            neuesSet: (heute) => neuesSetCode(heute),
            hoechstens: () => STAPLES_ART_MAX,
            waehle: (daten, id) => staplesNachArt(daten, id),
            zaehlung: (daten) => staplesArtZaehlung(daten),
            aktiv: () => staplesArt()
        };

        function renderTopCardsWidget(topCards) {
            if (!topCards || topCards.length === 0) return '';
            
            /* Welche Art gerade gewaehlt ist, entscheidet BEIDES: was
               gezeigt wird und wie viele. Bei einer Art gibt es keine
               Stufen 15/30 — die Liste ist so lang, wie die Schwelle
               hergibt, hoechstens zehn. */
            ladeStaplesArt();
            ladeStaplesAnzahl();
            /* EINE GEMERKTE ART, DIE ES NICHT MEHR GIBT, LEERT DIE LISTE.
               ----------------------------------------------------------
               BEFUND 15.09.2026, vom Betreiber gemeldet ("warum sind denn
               die meistgespielten Karten leer? was denn da los?") und hier
               nachgestellt: mit staples_art_v1 = "neuesSet" im Speicher
               standen die sieben Knoepfe mit ihren Zahlen da, das Gitter
               hatte NULL Kacheln, und KEIN Knopf war hervorgehoben — auch
               "Alle" nicht, denn eine Art war ja gewaehlt.

               Der Weg dahin: die Knopfzeile zeichnet nur Arten mit
               mindestens einer Karte (richtig so — ein Knopf ins Leere ist
               eine Enttaeuschung). Faellt die gemerkte Art unter die
               Schwelle, verschwindet ihr Knopf — die Auswahl bleibt aber
               stehen und filtert weiter. Ergebnis: eine leere Flaeche ohne
               Hinweis und ohne sichtbaren Weg zurueck.

               Das passiert nicht selten: "Neues Set" wechselt bei JEDER
               Formatrotation den Satz Karten, und ACE SPEC, Stadion und
               Ausruestung liegen ohnehin knapp ueber der Schwelle.

               ladeStaplesArt() kann das nicht entscheiden — beim Lesen aus
               dem Speicher sind die Daten noch nicht da. Hier sind sie es.
               Die Auswahl faellt deshalb genau hier auf "Alle" zurueck und
               wird auch im Speicher aufgeraeumt, damit der naechste Aufruf
               nicht wieder in dieselbe Grube faellt. */
            if (staplesArt() && staplesNachArt(topCards, staplesArt()).length === 0) {
                setzeStaplesArt(null);
            }
            const artJetzt = staplesArt();
            /* Dieselbe Auswahl wie staplesListe() — siehe den Kopf von
               staplesAuswahl(). Getrennt gerechnet ergab das am
               11.09.2026 Bilder fremder Karten unter richtigen Namen. */
            const gezeigt = staplesAuswahl(topCards);
            const deLbl = getLang() === 'de';
            // Der Nenner der Prozente sind die Archetypen, nicht die Decklisten.
            // Er wird einmal als Untertitel ausgewiesen ("von N Archetypen"),
            // damit "96,7% der Archetypen" nicht als Anteil an allen Decklisten
            // missverstanden wird (F21).
            /* DER EIGENE KOPF DIESES BLOCKS IST AM 01.09.2026 WEGGEFALLEN.
             *
             * Er lautete "Meistgespielte Karten (Format-Staples)" mit dem
             * Zusatz "von 60 Archetypen mit Deckliste" — und stand direkt
             * unter der Abschnittsueberschrift, die seither
             * "Meistgespielte Karten" heisst. Gemeldet: "Dann hast du hier
             * nochmal an der rechten Seite 'Formatstaples' stehen, das
             * brauchen wir auch nicht nochmal … Und ich glaube, dieses
             * 'von 60 Archetypen mit Decklists', das brauchen wir auch
             * nicht."
             *
             * Der Nenner ist damit nicht verschwunden: er steht in der
             * Zeile unter jeder Karte ("96,7 % der Archetypen" / "58
             * Archetypen") und ausfuehrlich unter Quellen & Methodik —
             * dorthin wird er hier gemeldet. Das ist wichtig: die Seite
             * weist an anderer Stelle 133 Archetypen aus, und ohne die
             * 60 daneben liest sich "100 % der Archetypen" als 133 von
             * 133. Die Zahl darf also die Flaeche verlassen, aber nicht
             * die Seite. */
            if (topCards.totalArchetypes != null && typeof window !== 'undefined'
                && window.DsDatenumfang
                && typeof window.DsDatenumfang.ergaenze === 'function') {
                window.DsDatenumfang.ergaenze({ staplesArchetypen: topCards.totalArchetypes });
            }

            const anzahl = staplesAnzahl();
            const zahlKnopf = (n) => `<button type="button" class="btn-toggle-item${
                    !artJetzt && n === anzahl ? ' active' : ''}" id="staplesAnzahl-${n}"
                    aria-pressed="${!artJetzt && n === anzahl ? 'true' : 'false'}"
                    onclick="setStaplesAnzahl(${n})">${escapeHtml(deLbl ? 'Top ' + n : 'Top ' + n)}</button>`;

            /* DIE ARTENZEILE ZEIGT NUR, WAS ES GIBT.
               --------------------------------------
               Eine Art ohne eine einzige Karte ueber der Schwelle bekommt
               keinen Knopf. Ein Knopf, der auf eine leere Liste fuehrt,
               ist die Enttaeuschung, die diese Aenderung gerade vermeiden
               soll — und die Zahl am Knopf sagt vorher, wie viele es sind,
               damit "Tools 2" nicht wie ein Fehler aussieht.

               Gemessen am 10.09.2026: Pokemon 17 (10 gezeigt), Item 17
               (10), Supporter 14 (10), Stadion 4, Special Energy 3,
               Tool 2. Alle sechs haben also etwas — das kann sich mit
               jedem Datenlauf aendern, und genau dann faellt ein Knopf
               weg statt ins Leere zu fuehren. */
            const zaehlung = staplesArtZaehlung(topCards);

            /* Was hinter dem Info-Knopf dieses Abschnitts steht.
               -------------------------------------------------
               Der Nenner ist die haeufigste Rueckfrage zu diesem Block:
               "100 % der Archetypen" liest sich sonst als 133 von 133,
               waehrend es 62 von 62 MIT DECKLISTE sind. Die Zahl stand
               frueher als eigener Kopf ueber den Kacheln und ist am
               01.09.2026 weggefallen ("das brauchen wir auch nicht
               nochmal") — hier ist ihr Platz.

               Dazu die neue Schwelle: ohne sie liest sich "Ausruestung 2"
               wie ein Fehler statt wie eine Auskunft.

               Gemeldet mit den Zahlen DIESES Aufrufs, nicht abgeschrieben. */
            if (typeof window !== 'undefined' && window.DsAbschnittInfo) {
                const artZeilen = STAPLES_ARTEN
                    .map(a => (deLbl ? a.de : a.en) + ': ' + (zaehlung[a.id] || 0))
                    .join(' · ');
                const nenner = topCards.totalArchetypes != null
                    ? escapeHtml(String(topCards.totalArchetypes)) : null;
                window.DsAbschnittInfo.melde('cards', {
                    titel: deLbl ? 'Meistgespielte Karten' : 'Most played cards',
                    html: deLbl
                        ? ('<p>Der Prozentwert unter jeder Karte ist der Anteil der '
                           + '<strong>Archetypen</strong>, die sie spielen — nicht der Anteil '
                           + 'aller Decklisten. ' + (nenner
                             ? 'Der Nenner sind die ' + nenner + ' Archetypen mit Deckliste.'
                             : '') + '</p>'
                           + '<p>Die Listen je Kartenart zeigen nur Karten ab '
                           + STAPLES_ART_SCHWELLE + ' % der Archetypen, höchstens '
                           + STAPLES_ART_MAX + '. Deshalb ist eine Liste manchmal kürzer als '
                           + 'zehn: es gibt schlicht nicht mehr Karten, die so viele '
                           + 'Archetypen teilen. Eine auf zehn aufgefüllte Liste würde zehn '
                           + 'geteilte Karten behaupten, wo es zwei gibt.</p>'
                           + '<p><strong>ACE SPEC</strong> ist keine Kartenart, sondern ein '
                           + 'Kennzeichen: eine ACE SPEC darf nur einmal je Deck liegen. Diese '
                           + 'Karten stehen deshalb doppelt — in ihrer Art (Item, Tool, '
                           + 'Stadion, Spezial-Energie) <em>und</em> in der eigenen Liste. Gezählt '
                           + 'wird nur, was ausdrücklich als ACE SPEC belegt ist; wo die Regel '
                           + 'nichts belegen kann, bleibt die Karte draußen statt geraten '
                           + 'dazuzukommen.</p>'
                           + '<p><strong>Neues Set</strong> folgt einer eigenen Regel. '
                           + 'Die ' + STAPLES_ART_SCHWELLE + '-%-Schwelle fragt, welche Karte '
                           + 'viele Archetypen <em>teilen</em> — ein frisch erschienenes Set '
                           + 'kann das gar nicht erreichen. Hier zählt deshalb, ob eine Karte '
                           + 'überhaupt in mehr als einem Deck liegt: ab '
                           + STAPLES_NEUES_SET_MIN_ARCHETYPEN + ' Archetypen, die '
                           + STAPLES_NEUES_SET_MAX + ' meistgespielten (ein Legendary-Stadion zählt mit beiden Hälften). Gezeigt wird das zuletzt '
                           + '<em>erschienene</em> Set, und zwar ab dem Tag nach dem Erscheinen '
                           + '— nicht das Format: ein Sammelset wechselt das Format nicht, '
                           + 'steht aber trotzdem im Laden.</p>'
                           + '<p>Gerade über der Schwelle: ' + escapeHtml(artZeilen) + '.</p>')
                        : ('<p>The percentage under each card is the share of '
                           + '<strong>archetypes</strong> that play it — not the share of all '
                           + 'decklists. ' + (nenner
                             ? 'The denominator is the ' + nenner + ' archetypes with a decklist.'
                             : '') + '</p>'
                           + '<p>The per-type lists only show cards at ' + STAPLES_ART_SCHWELLE
                           + ' % of archetypes or above, at most ' + STAPLES_ART_MAX
                           + '. That is why a list is sometimes shorter than ten: there simply '
                           + 'are no more cards shared that widely. Padding to ten would claim '
                           + 'ten shared cards where there are two.</p>'
                           + '<p><strong>ACE SPEC</strong> is not a card type but a marker: only '
                           + 'one ACE SPEC may sit in a deck. Those cards therefore appear twice — '
                           + 'in their own type (item, tool, stadium, special energy) <em>and</em> '
                           + 'in the ACE SPEC list. Only cards explicitly marked as ACE SPEC are '
                           + 'counted; where the rule cannot establish it, the card stays out '
                           + 'rather than being guessed in.</p>'
                           + '<p><strong>Newest set</strong> follows its own rule. The '
                           + STAPLES_ART_SCHWELLE + ' % threshold asks which card many '
                           + 'archetypes <em>share</em> — a freshly released set cannot reach '
                           + 'that at all. What counts here is whether a card sits in more than '
                           + 'one deck: from ' + STAPLES_NEUES_SET_MIN_ARCHETYPEN
                           + ' archetypes, the ' + STAPLES_NEUES_SET_MAX + ' most played (a Legendary stadium counts with both halves). It shows the '
                           + 'most recently <em>released</em> set, from the day after release — '
                           + 'not the format: a collector set does not move the format but is '
                           + 'on the shelves all the same.</p>'
                           + '<p>Currently above the threshold: ' + escapeHtml(artZeilen) + '.</p>')
                });
            }
            const artKnoepfe = STAPLES_ARTEN
                .filter(a => zaehlung[a.id] > 0)
                .map(a => {
                    const n = zaehlung[a.id];
                    const aktiv = artJetzt === a.id;
                    /* „Neues Set" allein sagt nicht, welches. Das Kuerzel
                       steht deshalb dabei — und kommt aus dem
                       Formatfenster, nicht aus dieser Datei. */
                    const setKurz = a.kennzeichen === 'neues_set'
                        ? neuesSetCode()
                        : '';
                    const lbl = (deLbl ? a.de : a.en) + (setKurz ? ' ' + setKurz : '');
                    return `<button type="button" class="btn-toggle-item${aktiv ? ' active' : ''}"
                        aria-pressed="${aktiv ? 'true' : 'false'}"
                        onclick="setStaplesArt('${a.id}')">${escapeHtml(lbl)}
                        <span class="top-cards-artzahl">${n}</span></button>`;
                }).join('');
            const alleKnopf = `<button type="button" class="btn-toggle-item${
                    artJetzt ? '' : ' active'}" aria-pressed="${artJetzt ? 'false' : 'true'}"
                    onclick="setStaplesArt(null)">${escapeHtml(deLbl ? 'Alle' : 'All')}</button>`;

            const steuerung = `
                    <div class="top-cards-controls">
                        <div class="btn-toggle-group top-cards-anzahl">
                            ${STAPLES_STUFEN.map(zahlKnopf).join('')}
                        </div>
                        <button type="button" class="btn-modern top-cards-bild"
                                onclick="staplesBildErzeugen()">${escapeHtml(t('mc.generateImage'))}</button>
                        <span class="top-cards-hint">${escapeHtml(t('staples.printHint'))}</span>
                    </div>
                    ${artKnoepfe ? `<div class="btn-toggle-group top-cards-arten">
                        ${alleKnopf}${artKnoepfe}
                    </div>` : ''}`;

            let html = `
                <div class="top-cards-container">
                    ${steuerung}
                    <div class="top-cards-grid">`;
            
            let rangZaehler = 0;
            gezeigt.forEach((card, index) => {
                if (!card.haelfteZwei) rangZaehler++;
                const rank = rangZaehler;
                const imageUrl = card.image_url || 'data:image/svg+xml,%3Csvg xmlns="http://www.w3.org/2000/svg" width="200" height="280"%3E%3Crect fill="%23ddd" width="200" height="280"/%3E%3C/svg%3E';
                
                /* Rangfarbe. Gemessen 28.08.2026: weisse Ziffern standen
                 * auf Gold mit 2,2:1, auf Silber mit 2,6:1, auf Bronze mit
                 * 3,1:1 — in beiden Modi, denn beide Farben lagen fest.
                 * Die Ziffer ist keine Zierde, sie ist der Rang. Die
                 * Flaechen bleiben, die Schrift wechselt auf Dunkel, wo
                 * das traegt. */
                let rankColor = '#95a5a6'; // Default gray
                if (rank === 1) rankColor = '#f39c12'; // Gold
                else if (rank === 2) rankColor = '#95a5a6'; // Silver
                else if (rank === 3) rankColor = '#cd7f32'; // Bronze
                else if (rank <= 5) rankColor = '#3498db'; // Blue for top 5
                const rankInk = lesbareSchrift(rankColor);
                
                // ♡ und ★ sind die Symbole, die diese Seite schon benutzt:
                // &#9825; fuer "auf die Wunschliste" (js/app-cards-db.js:2867)
                // und ★ fuer den Artwork-/Rarity-Wechsel (app-city-league.js,
                // app-deck-builder.js, app-current-meta-analysis.js). Hier stand
                // zuerst ein ▧ — gemeldet: "es waer schon gut, wenn wir ueberall
                // immer das gleiche Logo nutzen".
                //
                // Zwei Knoepfe je Karte, gemeldet am 19.08.2026: "hier muesste
                // man vielleicht nur noch die Moeglichkeit haben, die direkt
                // auf die Wunschliste zu packen, und dass man die Chance hat,
                // sich alle verschiedenen Artworks anzeigen zu lassen".
                //
                // Beides gibt es laengst — addToWishlist() in
                // js/firebase-collection.js und openRaritySwitcherFromDB() in
                // js/app-cards-db.js. Nur hier waren sie nie verdrahtet. Die
                // Kartendaten tragen set_code und set_number ohnehin mit.
                //
                // Ohne Set und Nummer laesst sich weder eine Wunschliste
                // fuehren noch ein Artwork nachschlagen — dann bleibt die
                // Karte eben ohne Knoepfe, statt zwei tote anzubieten.
                const hatDruck = !!(card.set_code && card.set_number);
                const kartenId = hatDruck ? `${card.name}|${card.set_code}|${card.set_number}` : '';
                const aufWunschliste = hatDruck && staplesAufWunschliste(kartenId);
                const aktionen = hatDruck ? `
                        <div class="top-card-actions">
                            <button type="button" class="top-card-act top-card-herz${aufWunschliste ? ' ist-gewuenscht' : ''}"
                                    data-wunsch-id="${escapeHtml(kartenId)}"
                                    aria-pressed="${aufWunschliste ? 'true' : 'false'}"
                                    onclick="addToWishlist(this.getAttribute('data-wunsch-id'))"
                                    title="${escapeHtml(t('akt.addWishlist'))}"
                                    aria-label="${escapeHtml((deLbl ? 'Auf die Wunschliste: ' : 'Add to wishlist: ') + card.name)}">${aufWunschliste ? '♥' : '♡'}</button>
                            <button type="button" class="top-card-act"
                                    onclick="openRaritySwitcherFromDB('${escapeHtmlAttr(escapeJsStr(card.name))}', '${escapeHtmlAttr(escapeJsStr(card.set_code))}', '${escapeHtmlAttr(escapeJsStr(String(card.set_number)))}', 'staples')"
                                    title="${escapeHtml(deLbl ? 'Andere Artworks dieser Karte' : 'Other artworks of this card')}"
                                    aria-label="${escapeHtml((deLbl ? 'Artworks: ' : 'Artworks: ') + card.name)}">★</button>
                        </div>` : '';

                html += `
                    <div class="top-card-item">
                        <div style="position:relative;">
                            <img src="${imageUrl}" class="top-card-img" alt="${escapeHtml(card.name)}" loading="lazy" data-image-source="limitless-en">
                            <div class="top-card-rank" style="background: ${rankColor}; color: ${rankInk};">#${rank}</div>
                        </div>
                        <div class="top-card-stats">
                            <div class="top-card-name">${escapeHtml(card.name)}</div>
                            <div class="top-card-share">${fmtPct(card.global_share)} ${escapeHtml(deLbl ? 'der Archetypen' : 'of archetypes')}</div>
                            <div class="top-card-decks">${card.deck_inclusion_count} ${escapeHtml(deLbl ? 'Archetypen' : 'archetypes')}</div>
                        </div>
                        ${aktionen}
                    </div>`;
            });
            
            html += `
                    </div>
                </div>`;
            
            return html;
        }
        
        /* Schwarz oder Weiss auf einer gegebenen Flaeche — was von
         * beiden staerker absticht. Auf Gold (#f39c12) ist das Schwarz;
         * weisse Ziffern standen dort mit 2,2:1. */
        function lesbareSchrift(hintergrund) {
            const m = String(hintergrund || '').match(/^#?([0-9a-f]{6})$/i);
            if (!m) return '#ffffff';
            const zahl = parseInt(m[1], 16);
            const kanal = [(zahl >> 16) & 255, (zahl >> 8) & 255, zahl & 255].map(v => {
                const x = v / 255;
                return x <= 0.03928 ? x / 12.92 : Math.pow((x + 0.055) / 1.055, 2.4);
            });
            const lum = 0.2126 * kanal[0] + 0.7152 * kanal[1] + 0.0722 * kanal[2];
            const gegenWeiss = 1.05 / (lum + 0.05);
            const gegenSchwarz = (lum + 0.05) / 0.05;
            return gegenSchwarz >= gegenWeiss ? '#10151f' : '#ffffff';
        }

        /**
         * Render and inject Top Cards Widget into Current Meta tab
         */
        async function renderCurrentMetaTopCards() {
            const container = document.querySelector('#currentMetaContent .container') || document.getElementById('currentMetaContent');
            if (!container) return;
            
            // Load card data
            let cardData = [];
            
            try {
                cardData = await loadCurrentMetaRowsWithFallback({ forceRefresh: true });
            } catch (e) {
                console.warn('Could not load card data for top cards widget:', e);
                return;
            }
            
            if (cardData.length === 0) return;
            
            // Calculate global card stats
            const globalStats = calculateGlobalCardStats(cardData);
            _staplesDaten = globalStats;
            
            // Render widget HTML
            const widgetHtml = renderTopCardsWidget(globalStats);
            
            // Find existing widget or prepend new one
            let existingWidget = container.querySelector('.top-cards-container');
            if (existingWidget) {
                existingWidget.outerHTML = widgetHtml;
            } else {
                // Insert after tier list but before stat cards
                const firstStatCard = container.querySelector('.stat-card');
                if (firstStatCard && firstStatCard.parentElement) {
                    firstStatCard.parentElement.insertAdjacentHTML('beforebegin', widgetHtml);
                } else {
                    container.insertAdjacentHTML('afterbegin', widgetHtml);
                }
            }

            /* Das Widget zeichnet zuerst die gespielten Drucke. Steht der
             * Schalter auf min/max oder gibt es von Hand gewaehlte
             * Artworks, werden die Bilder danach getauscht — das Widget
             * steht also sofort und wird nicht erst leer. */
            try {
                await staplesDruckeAnwenden();
            } catch (e) {
                console.warn('[Staples] Druckmodus konnte nicht angewendet werden:', e);
            }
        }

        /* ── Bild fuer einen Post ──────────────────────────────────────
         *
         * Der Betreiber: "wenn wir ueber Karten reden muessen wir immer
         * die Kartenbilder mit anzeigen weil teilweise ja Karten gleich
         * heissen". Darum traegt dieses Bild die echten Kartenbilder und
         * nicht nur Namen und Balken.
         */
        async function staplesBildErzeugen() {
            const liste = staplesListe();
            if (!liste.length) {
                if (typeof showToast === 'function') showToast(t('staples.imageNoData'), 'warning');
                return;
            }
            if (!window.DsShare || typeof window.DsShare.shareStaplesPost !== 'function') {
                if (typeof showToast === 'function') showToast(t('staples.imageNoData'), 'warning');
                return;
            }
            /* Das Bild traegt nur noch die gesperrte Kopfzeile, die
             * Kacheln und das Datum. Titel, Untertitel, Modus-Pille und
             * die Quelle im Fuss sind am 28.08.2026 raus:
             * "format staples als Text reicht, rest kann weg",
             * "der gespielter Druck Banner muss im Bild noch weg",
             * "unten in der Ecke reicht das Datum".
             *
             * Im Dateinamen bleiben Modus und Spanne stehen, damit zwei
             * Ausspielungen sich auf der Platte nicht ueberschreiben. */
            const einBild = (karten, spanne) => window.DsShare.shareStaplesPost({
                karten: karten,
                dateiname: 'format-staples' + (spanne ? '-' + spanne.replace(/\D+/g, '-') : '')
            });

            /* Ab 16 Karten zwei Bilder statt eines.
             *
             * 30 Kacheln passen rechnerisch auf 1080 x 1350 — dann ist
             * eine Karte 105 px breit und auf dem Telefon rund 40 px.
             * Da erkennt niemand mehr, welche Karte das ist, und genau
             * darum geht es hier ("weil teilweise ja Karten gleich
             * heissen"). Zwei Bilder halten die Kachel gross; die
             * Prozentzahlen sind ohnehin absolut und ueber beide Bilder
             * vergleichbar. */
            if (liste.length > 15) {
                await einBild(liste.slice(0, 15), '1\u201315');
                await einBild(liste.slice(15), '16\u2013' + liste.length);
                return;
            }
            await einBild(liste, '');
        }

        window.staplesBildErzeugen = staplesBildErzeugen;
        
// ============================================================================
// Live deck-name filter for the Current Meta tier list.
// Hides .deck-banner-card whose data-deck-name doesn't include the term
// (whitespace-insensitive). Tier section + hero card all flow through the
// same selector so one input filters everything visible above.
//
// Empty section headers stay rendered — keeps the visual hierarchy intact;
// users immediately see "your filter has no Tier 1 hits" rather than the
// section disappearing under their cursor.
// ============================================================================
/* filterTierDeckCards() stand hier bis zum 01.09.2026 — der Filter
   hinter dem Suchfeld ueber der Tier-Liste. Feld und Filter sind
   zusammen gegangen: das Feld stand im obersten Abschnitt, die Karten,
   die es filterte, im zugeklappten Abschnitt darunter. Warum, und was
   an einer Rueckkehr anders sein muesste, steht in
   docs/geparkte-features.md. */

/* Sprachwechsel zeichnet die Tier-Listen neu.
 *
 * URSACHE (gemessen 30.08.2026, Reiter "Current Meta (Global)"):
 * renderCurrentMetaTierList() baut den ganzen Block als HTML-String
 * zusammen und setzt ihn per innerHTML. switchLanguage() ruft nur
 * updateTranslationsInDOM(), und das fasst ausschliesslich Elemente mit
 * data-i18n an — gebautes HTML hat keins. FOLGE: nach dem Umschalten
 * von Deutsch auf Englisch standen dort weiter
 *   "Top-Archetypen", "Meistgespielte Deck-Varianten (Global)",
 *   "6 Varianten", "GEMELDETE LISTEN ... aus 475 Turnieren"
 * bis der Nutzer den Reiter verliess und neu betrat.
 *
 * Nur neu zeichnen, wenn die Ansicht ueberhaupt schon gezeichnet ist —
 * sonst fuellt ein Sprachwechsel auf einer anderen Seite still einen
 * verborgenen Reiter. Vorbild: js/app-quellen.js.
 *
 * Die City-League-Tier-Liste kommt nur mit, wenn ihre Bild-Zuordnung
 * schon im Speicher liegt (window.cityLeagueImageMap). Ohne sie wuerde
 * renderCityLeagueTierList() die 35-MB-Analyse-CSV erneut laden — das
 * ist einem Sprachklick nicht zumutbar.
 */
document.addEventListener('languageChanged', () => {
    const cmContent = document.getElementById('currentMetaContent');
    if (cmContent && cmContent.children.length && typeof renderCurrentMetaTierList === 'function') {
        Promise.resolve()
            .then(() => renderCurrentMetaTierList())
            .catch(err => console.warn('[i18n] Current-Meta-Tier-Liste nicht neu gezeichnet:', err));
    }
    /* Befund A2 (30.08.2026): der Handler hier zog nur die beiden
     * Tier-Listen nach, das Staples-Widget darueber blieb deutsch.
     * Nur nachziehen, wenn es ueberhaupt schon steht. */
    if (typeof staplesWidgetNeuBeschriften === 'function'
        && document.querySelector('.top-cards-container')) {
        Promise.resolve()
            .then(() => staplesWidgetNeuBeschriften())
            .catch(err => console.warn('[i18n] Staples-Widget nicht neu gezeichnet:', err));
    }
    const clMount = document.getElementById('cityLeagueTierSections');
    if (clMount && clMount.children.length && window.cityLeagueImageMap
        && typeof renderCityLeagueTierList === 'function') {
        Promise.resolve()
            .then(() => renderCityLeagueTierList(null, window.cityLeagueImageMap))
            .catch(err => console.warn('[i18n] City-League-Tier-Liste nicht neu gezeichnet:', err));
    }
});
