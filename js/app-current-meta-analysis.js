// app-current-meta-analysis.js — extracted from app.js
// Part of Hausi's Pokemon TCG Analysis

        // CURRENT META DECK ANALYSIS - Complete Implementation
        // ========================================================================
        
        // Current Meta Global Variables
        let currentMetaFormatFilter = 'all'; // 'all', 'live', 'play'
        let currentMetaRarityMode = 'min'; // 'min', 'max', 'all'
        let currentMetaGlobalRarityPreference = 'min';
        let currentMetaTournamentStartDate = null; // Date object from settings start_date

        // Global "data window from" filter — when set, ALL tournament-row
        // pipelines (Card Analysis aggregations + Deck Builder consistency
        // scoring + Major-anchor) reject rows with tournament_date earlier
        // than this. Resets on page reload (intentional — the filter is a
        // session-level analytical lens, not a saved preference). Read by
        // app-deck-builder.js via window.currentMetaDateFrom.
        let currentMetaDateFrom = null; // 'YYYY-MM-DD' | null
        if (typeof window !== 'undefined') window.currentMetaDateFrom = null;

        /* ── DIE NAMEN DER QUOTEN IN DIESEM REITER (08.09.2026) ──────────
         *
         * ANORDNUNG DES BETREIBERS: „Win-Raten ueberall in der
         * Limitless-Bezeichnung ‚Win %‘ — keine eigenen Begriffe."
         * „Win %" gehoert dabei AUSSCHLIESSLICH der Konvention
         * MATCHPUNKTE (3S+U)/(3·Partien) — so nennt Limitless genau
         * diese Spalte. Eine S/(S+N+U)-Zahl so zu nennen waere derselbe
         * Fehler in die andere Richtung.
         *
         * DIESER REITER ZEIGT ZWEI KONVENTIONEN, KEINE DAVON MATCHPUNKTE
         * (nachgemessen am 08.09.2026):
         *
         *   Kachel „Gesamte Quote"  MIT_UNENTSCHIEDEN  S/(S+N+U)
         *       win_rate_numeric aus data/limitless_online_decks.csv,
         *       135 von 136 Zeilen auf 0,011 Punkte genau.
         *
         *   Alles, was aus der Paarungsdatei kommt — beste/schlechteste
         *   Matchups, das Matchup-Feld, die Tabelle „vs Meta Call" —
         *       OHNE_UNENTSCHIEDEN  S/(S+N)
         *       win_rate aus data/limitless_online_decks_matchups.csv,
         *       1.716 von 1.716 Zeilen auf 0,005 Punkte genau; S/(S+N+U)
         *       verfehlt dieselbe Spalte um bis zu 16,7 Punkte.
         *
         * Der Name wird zur Laufzeit aus dem Modul geholt, nie
         * abgeschrieben: wird er dort umbenannt, wandert die Aenderung
         * mit. Faellt das Modul aus, steht die FORMEL da — die ist kein
         * vierter Name und nie falsch. */
        function cmaQuotenName(id) {
            const K = (typeof window !== 'undefined') ? window.WinRateKonvention : null;
            const kurz = (K && typeof K.kurz === 'function') ? K.kurz(id) : '';
            return kurz || cmaQuotenFormel(id) || String(id);
        }

        function cmaQuotenFormel(id) {
            const K = (typeof window !== 'undefined') ? window.WinRateKonvention : null;
            const k = (K && typeof K.hol === 'function') ? K.hol(id) : null;
            return k ? k.formel : '';
        }

        /** {quote} und {formel} in einem Uebersetzungswert fuellen. */
        function cmaMitQuote(text, id) {
            return String(text == null ? '' : text)
                .replace(/\{quote\}/g, cmaQuotenName(id))
                .replace(/\{formel\}/g, cmaQuotenFormel(id));
        }

        /* Voller Name plus Formel — der Hinweis, ohne den eine Kurzform
           wie „WR" oder „Ø WR" ein Hausname waere. */
        function cmaQuotenHinweis(id) {
            const K = (typeof window !== 'undefined') ? window.WinRateKonvention : null;
            const lang = (K && typeof K.hinweis === 'function') ? K.hinweis(id) : '';
            const name = cmaQuotenName(id);
            return lang ? (name + ' — ' + lang) : (name + ' ' + cmaQuotenFormel(id));
        }

        /* WELCHE BESCHRIFTUNG IM MARKUP WELCHE KONVENTION MEINT.
         *
         * Diese vier Beschriftungen stehen als data-i18n in index.html
         * und werden von js/i18n.js gesetzt — dort steht deshalb ein
         * Platzhalter {quote} und KEIN Name. Ihn hier zu fuellen ist der
         * einzige Weg, den Namen zur Laufzeit aus js/win-rate-konvention.js
         * zu holen, statt ihn ein zweites Mal hinzuschreiben. */
        const CMA_QUOTEN_SCHLUESSEL = {
            // DA-47 (05.10.2026): S/(S+N) aus der Bilanz, wie Tier-Karte und Heatmap.
            'stats.totalWinrate': 'ohneUnentschieden',
            'matchup.winRate':    'ohneUnentschieden',
        };

        /**
         * Setzt in allen [data-i18n]-Beschriftungen dieses Reiters den
         * Platzhalter {quote} auf den Namen der Konvention, die dort
         * wirklich gerechnet wird — und haengt den vollen Hinweis als
         * title an, damit auch eine Kurzform aufgeloest ist.
         */
        function cmaQuotenNamenImDom(wurzel) {
            const d = wurzel || (typeof document !== 'undefined' ? document : null);
            if (!d || typeof d.querySelectorAll !== 'function') return 0;
            let gesetzt = 0;
            Object.keys(CMA_QUOTEN_SCHLUESSEL).forEach((key) => {
                const id = CMA_QUOTEN_SCHLUESSEL[key];
                d.querySelectorAll('[data-i18n="' + key + '"]').forEach((el) => {
                    const roh = (typeof t === 'function') ? t(key) : '';
                    const txt = cmaMitQuote(roh && roh !== key ? roh : '{quote}', id);
                    el.textContent = txt;
                    if (typeof el.setAttribute === 'function') {
                        el.setAttribute('title', cmaQuotenHinweis(id));
                        el.setAttribute('data-quote-konvention', id);
                    }
                    gesetzt++;
                });
            });
            return gesetzt;
        }

        if (typeof window !== 'undefined') {
            window.cmaQuotenNamenImDom = cmaQuotenNamenImDom;
            /* i18n ersetzt beim Sprachwechsel ALLE data-i18n-Texte und
               schriebe den Platzhalter zurueck. Also danach noch einmal. */
            /* KEIN EIGENER languageChanged-Listener AN DIESER STELLE.
               tests/unit/test-sprachbefunde-2026-08-30.js liest den ERSTEN
               Listener der Datei und verlangt von ihm die Neuzeichnung der
               Ansicht; ein zweiter, frueherer Listener haette ihn verdeckt.
               Der Aufruf haengt deshalb im bestehenden Handler weiter unten. */
            if (typeof document !== 'undefined' && typeof document.addEventListener === 'function') {
                if (document.readyState === 'loading') {
                    document.addEventListener('DOMContentLoaded', () => cmaQuotenNamenImDom());
                } else {
                    cmaQuotenNamenImDom();
                }
            }
        }
        // _currentMetaRenderGen is declared in app-core.js (alongside _cityLeagueRenderGen and _pastMetaRenderGen)

        // Parse "14th March 2026" style dates into Date objects
        function parseEnglishTournamentDate(str) {
            if (!str) return null;
            const d = new Date(String(str).replace(/(\d+)(st|nd|rd|th)/, '$1'));
            return isNaN(d.getTime()) ? null : d;
        }

        // Parse DD.MM.YYYY from settings into Date object
        function parseDDMMYYYY(str) {
            if (!str) return null;
            const parts = String(str).split('.');
            if (parts.length !== 3) return null;
            const d = new Date(parseInt(parts[2], 10), parseInt(parts[1], 10) - 1, parseInt(parts[0], 10));
            return isNaN(d.getTime()) ? null : d;
        }

        /**
         * Ab welchem Datum zaehlt ein Turnier zum aktuellen Meta?
         *
         * Die Antwort stand bis zum 21.08.2026 allein in
         * config/current_meta_analysis_settings.json — einer Scraper-Config,
         * die bei der Rotation niemand mitgedreht hat. GEMESSEN an diesem
         * Tag: dort stand "10.04.2026", waehrend dieselbe Angabe in
         * config/scraper_settings.json bereits auf "31.07.2026" stand und
         * data/format_window.json den Praesenzstart von PBL mit
         * 2026-07-31 fuehrt. 112 Tage Unterschied, drei Formate.
         * update_sets.py dreht in der Standalone-Datei nur den
         * format_filter, nicht das Startdatum (behoben im selben Zug).
         *
         * Dieselbe Falle hat schon einmal die Format-Beschriftung
         * getroffen; dort gewinnt seit dem 20.08.2026 das Formatfenster
         * und die Config ist nur noch Rueckfall (js/app-meta-cards.js).
         * Hier jetzt genauso: eine Quelle der Wahrheit, die niemand von
         * Hand nachziehen muss.
         */
        async function loadCurrentMetaTournamentStartDate() {
            // 1. Das Formatfenster — es wird bei jeder Rotation geschrieben.
            try {
                const basis = (typeof BASE_PATH === 'string' && BASE_PATH) ? BASE_PATH : 'data/';
                const r = await fetch(basis + 'format_window.json?t=' + Date.now());
                if (r && r.ok) {
                    const fw = await r.json();
                    const iso = String((fw && (fw.in_person_legal_date || fw.set_release_date)) || '').trim();
                    if (/^\d{4}-\d{2}-\d{2}$/.test(iso)) {
                        const [j, m, tg] = iso.split('-').map(Number);
                        const d = new Date(Date.UTC(j, m - 1, tg));
                        if (!isNaN(d.getTime())) {
                            currentMetaTournamentStartDate = d;
                            devLog(`[Current Meta] Startdatum aus format_window: ${iso}`);
                            return;
                        }
                    }
                }
            } catch (_e) { /* Rueckfall auf die Config unten */ }

            // 2. Rueckfall: die Scraper-Config. Nur, wenn das Fenster fehlt.
            const paths = [
                './config/current_meta_analysis_settings.json?t=' + Date.now(),
                './current_meta_analysis_settings.json?t=' + Date.now()
            ];
            for (const p of paths) {
                try {
                    const resp = await fetch(p);
                    if (!resp.ok) continue;
                    const settings = await resp.json();
                    const raw = settings?.sources?.tournaments?.start_date;
                    if (raw) {
                        currentMetaTournamentStartDate = parseDDMMYYYY(raw);
                        devLog(`[Current Meta] Tournament start_date from settings: ${raw} → ${currentMetaTournamentStartDate}`);
                        return;
                    }
                } catch (e) { /* ignore */ }
            }
            devLog('[Current Meta] No tournament start_date found in settings');
        }

        // Eine Datumsgrenze, nicht zwei.
        //
        // Hier stand eine eigene Umsetzung neben
        // window._filterMajorRowsToCurrentFormat (app-deck-builder.js).
        // Beide schnitten Turniere vor dem Formatstart weg, aber
        // unterschiedlich: diese hier warf Zeilen OHNE lesbares Datum
        // mit hinaus, die andere behaelt sie ausdruecklich — "Daten
        // wegwerfen, die man nicht datieren kann, waere eine stille
        // Reparatur". Zwei Grenzen mit zwei Antworten auf denselben
        // Datenbestand sind eine Fehlerquelle, die niemand sieht: der
        // Deckbauer und die Metaansicht koennen dieselbe Frage
        // verschieden beantworten.
        //
        // Massgeblich ist ab jetzt die Fassung aus dem Deckbauer. Die
        // Zeilen hier sind nur noch die Uebersetzung: aus dem
        // ermittelten Startdatum wird das Feld, das jene Funktion liest.
        function filterTournamentRowsByMetaDate(rows) {
            if (!currentMetaTournamentStartDate || !Array.isArray(rows)) return rows;
            const cutoff = currentMetaTournamentStartDate;
            const iso = cutoff.toISOString().slice(0, 10);

            const gemeinsam = (typeof window !== 'undefined')
                ? window._filterMajorRowsToCurrentFormat : null;
            if (typeof gemeinsam === 'function') {
                const res = gemeinsam(rows, { in_person_legal_date: iso });
                const gefiltert = (res && Array.isArray(res.rows)) ? res.rows : rows;
                devLog(`[Current Meta] Tournament date filter: ${rows.length} → ${gefiltert.length} rows (cutoff: ${iso})`);
                return gefiltert;
            }

            // Rueckfall, falls der Deckbauer nicht geladen ist: dieselbe
            // Regel, hier noch einmal ausgeschrieben — undatierte Zeilen
            // bleiben drin.
            const filtered = rows.filter(row => {
                const d = parseEnglishTournamentDate(row.tournament_date);
                if (!d) return true;
                return d >= cutoff;
            });
            devLog(`[Current Meta] Tournament date filter (Rueckfall): ${rows.length} → ${filtered.length} rows (cutoff: ${iso})`);
            return filtered;
        }
        
        // Initialize Current Meta Deck from localStorage
        if (!window.currentMetaDeck) {
            window.currentMetaDeck = {};
        }
        if (!window.currentMetaDeckOrder) {
            window.currentMetaDeckOrder = [];
        }

        function normalizeCurrentMetaTournamentArchetypeName(value) {
            const name = String(value || '')
                .replace(/\d+(?:[.,]\d+)?\$\d+(?:[.,]\d+)?€.*$/u, '')
                .trim();
            return (typeof cmTurnierArchetypUeberBruecke === 'function') ? cmTurnierArchetypUeberBruecke(name) : name;
        }

        /* FE-79 (08.12.2026, Hausi: "Ogerpon Meganium Hydrapple hat
           angeblich kein Day 2"): die Turnierkarten-Datei (Day-2-Listen von
           limitlesstcg.com) nennt das Deck "Hydrapple", labs und die
           Online-Daten "Ogerpon Meganium Hydrapple". Day-2-Kachel, Filter
           "Major" und die Kartenuebersicht verglichen den Namen woertlich
           und fanden nichts ("Keine Daten verfuegbar").
           Die Bruecke steht belegt in data/archetype_aliases.json
           (decklisten_zu_labs) und greift nur, wenn labs im laufenden Format
           den Decklisten-Namen selbst NICHT fuehrt, den Zielnamen aber
           schon — in TEF-CRI fuehrt labs "Hydrapple" als eigenes Deck, dort
           bleibt der Name stehen. Ohne geladene Bruecke bleibt alles beim
           Alten. */
        let _cmBrueckeKarte = null;
        let _cmBrueckeVersprechen = null;
        function cmBrueckeBauen(aliases, labsZeilen) {
            /* nur das juengste labs-Format zaehlt: labs_tournament_decks.csv
               fuehrt alle Formate, und "Hydrapple" gab es frueher als eigenes
               Deck (SVI-MEG, TEF-CRI …). */
            let format = '', datum = '';
            (labsZeilen || []).forEach(r => {
                const d = String((r && r.tournament_date) || '');
                if (r && r.meta && d > datum) { datum = d; format = String(r.meta); }
            });
            const namen = new Set();
            (labsZeilen || []).forEach(r => {
                if (r && String(r.meta) === format && r.deck_name) namen.add(String(r.deck_name).trim().toLowerCase());
            });
            const karte = new Map();
            const quelle = (aliases && aliases.decklisten_zu_labs) || {};
            Object.keys(quelle).forEach(von => {
                const e = quelle[von];
                if (von.startsWith('_') || !e || !e.labs) return;
                const vonK = von.trim().toLowerCase();
                if (namen.has(vonK) || !namen.has(String(e.labs).trim().toLowerCase())) return;
                karte.set(vonK, String(e.labs).trim());
            });
            return karte;
        }
        function cmTurnierArchetypUeberBruecke(name) {
            if (!name || !_cmBrueckeKarte) return name;
            return _cmBrueckeKarte.get(name.toLowerCase()) || name;
        }
        function cmDecklistenBrueckeLaden() {
            if (!_cmBrueckeVersprechen) {
                _cmBrueckeVersprechen = (async function () {
                    try {
                        const base = (typeof BASE_PATH !== 'undefined') ? BASE_PATH : '';
                        const [al, zeilen] = await Promise.all([
                            fetch(base + 'archetype_aliases.json').then(r => r.ok ? r.json() : {}),
                            fetchAndParseCSV(base + 'labs_tournament_decks.csv', ',')
                        ]);
                        _cmBrueckeKarte = cmBrueckeBauen(al, zeilen);
                    } catch (e) {
                        _cmBrueckeKarte = null;
                    }
                })();
            }
            return _cmBrueckeVersprechen;
        }
        window.cmBrueckeBauen = cmBrueckeBauen;
        window._cmBrueckeSetzen = function (k) { _cmBrueckeKarte = k; };
        window.normalizeCurrentMetaTournamentArchetypeName = normalizeCurrentMetaTournamentArchetypeName;

        function normalizeCurrentMetaArchetypeKey(value) {
            return String(value || '')
                .toLowerCase()
                .replace(/['\u2019\u2018`]s\b/g, '').replace(/['\u2019\u2018`]/g, '')
                .replace(/\bex\b/g, '')
                .replace(/[^a-z0-9\s-]/g, ' ')
                .replace(/\s+/g, ' ')
                .trim();
        }

        /**
         * Strip trailing " ex"/" Ex" from archetype names so that
         * dropdown values (e.g. "Ceruledge Ex") match Limitless data keys ("Ceruledge").
         */
        // Strip the trailing " Ex" / " ex" decoration plus any trailing
        // English-set-code suffix that current_meta_analysis_scraper
        // appends ("Crustle Dri", "Eelektrik Blk", "Slowking Scr") so
        // the resulting label matches the bare names Limitless uses on
        // its decks-overview page ("Crustle", "Eelektrik", "Slowking").
        // Case-preserving — used both for dropdown labels and for h3 /
        // matchup-variable-name lookups against limitless_online_decks.html.
        // Keep the set-code list in sync with normalizeArchetypeForMatch
        // in app-meta-cards.js (and update_sets.FALLBACK_SET_ORDER).
        //
        // Set codes are appended by the scraper when a deck name needs
        // disambiguation per format ("Beedrill CRI" = the Beedrill list
        // that emerged after Crimson Invasion was legal). Stripping
        // these for display turns "Beedrill Ex CRI" → "Beedrill" so the
        // dropdown and tier cards read clean. Each new EN set / JP set
        // that ships needs adding here — missing entries leak the raw
        // set suffix into the UI (the CRI miss is what triggered this).
        function stripExSuffix(name) {
            // DAZU DIE KUERZEL AUS DEM FORMATFENSTER (29.09.2026, SC-7).
            // Die feste Liste darunter musste bei jeder Rotation von Hand
            // um das neue Set ergaenzt werden — sonst hielt
            // test-online-major-merge.js die Deploy-Kette an (gemessen mit
            // scripts/simuliere_setwechsel.py). Das laufende EN- und
            // JP-Set, das neueste Set und beide Haelften des Vorformats
            // stehen in window._formatWindow: der Schnappschuss in
            // index.html liefert current_set und current_set_jp SYNCHRON,
            // bevor ein Modul laeuft (js/app-core.js, loadFormatWindow).
            const fw = (typeof window !== 'undefined' && window._formatWindow) || {};
            const laufend = [fw.current_set, fw.current_set_jp, fw.neuestes_set]
                .concat(String(fw.previous_format_key || '').split('-'))
                .map(c => String(c || '').trim().toLowerCase())
                .filter(c => /^[a-z0-9]{2,5}$/.test(c));
            let s = String(name || '')
                .replace(/\s+(?:30c|asc|blk|cri|dri|jtg|m3|m4|m5|m6|m6a|meg|mee|mep|mew|obf|paf|pal|par|pbl|pfl|por|pre|scr|sfa|ssp|svi|sve|svp|tef|twm|wht)$/i, '');
            if (laufend.length) {
                s = s.replace(new RegExp('\\s+(?:' + laufend.join('|') + ')$', 'i'), '');
            }
            return s.replace(/\s+ex$/i, '').trim();
        }

        /**
         * Merge Meta Live (Online) rows from current_meta_card_data.csv
         * with the latest Major snapshot from tournament_cards_data_cards.csv,
         * using additive deck counts.
         *
         * Why an explicit additive merge instead of just summing the two
         * `meta` buckets in current_meta_card_data.csv?
         *   The Meta Play! rows in that CSV are structurally sparse
         *   (Limitless deck-list parser drops most cards — only 4 of
         *   ~33 Prague Cynthia's Garchomp cards survive). Tournament
         *   data gives the full per-deck list of every captured Major
         *   tournament, so we use that side instead.
         *
         * Inputs
         *   onlineRows:        Meta Live rows already filtered to the
         *                      target archetype (post-stale-spelling-dedup).
         *   tournamentRows:    Raw tournament_cards_data rows (full file).
         *   archetype:         Canonical archetype name.
         *
         * Returns: a fresh array of card rows whose deck_count /
         *          total_count / total_decks_in_archetype reflect the
         *          combined Online + Major dataset. Cards present in
         *          one source but not the other still get listed; the
         *          missing-side contribution is simply 0.
         *
         * Skips silently (returns onlineRows unchanged) when there
         * isn't enough Major data (<4 placements) — small samples
         * would just inflate the divisor without adding signal.
         */
        function mergeOnlineMajorAdditive(onlineRows, tournamentRows, archetype) {
            if (!Array.isArray(onlineRows) || !Array.isArray(tournamentRows) || !archetype) {
                return onlineRows;
            }
            if (tournamentRows.length === 0) return nurOnline(onlineRows);

            /* Ohne Major-Seite darf die gemischte Eingabe NICHT unveraendert
               weiterlaufen.
        
               BEFUND (01.09.2026): beim Filter 'all' enthaelt onlineRows die
               'Meta Live'- UND die 'Meta Play!'-Zeilen derselben Datei. Die
               beiden zaehlen ueber verschiedene Deckbasen. Solange die
               Zusammenfuehrung greift, spielt das keine Rolle — sie rechnet
               die Major-Seite ohnehin aus tournament_cards_data. Faellt sie
               aber weg, geht die Mischung ungerechnet nach draussen, und die
               Summe je Deck steht bei 120 statt 60. Gemessen an 6 Archetypen
               (Dhelmise Pbl, Toucannon Pbl, Basic Box M, Mega Lucario,
               Mega Absol Box, Ogerpon Meganium Hydrapple, "Other").
        
               In dem Fall bleibt die Online-Seite allein stehen. Das ist
               ehrlich: die 'Meta Play!'-Zeilen sind laut Kopfkommentar
               ohnehin luecken behaftet und nur als Ersatz fuer die
               Turnierdaten gedacht — nicht als eigene Quelle daneben. */
            function nurOnline(reihen) {
                const live = reihen.filter(r => {
                    const m = String(r.meta || '').trim();
                    return !m || m.startsWith('Meta Live');
                });
                return live.length > 0 ? live : reihen;
            }

            const stripPriceTag = (s) => String(s || '')
                .replace(/\d+(?:[.,]\d+)?\$\d+(?:[.,]\d+)?€.*$/u, '')
                .trim();
            // BEFUND (01.09.2026): hier stand der ROHE Name, waehrend die
            // Turnierzeilen unten durch stripExSuffix() gehen. Fuer jeden
            // Archetyp, dessen Name ein Set-Kuerzel traegt — "Dhelmise Pbl",
            // "Toucannon Pbl", "Basic Box M" — konnte der Vergleich damit
            // nie greifen: links "dhelmise pbl", rechts "dhelmise". Die
            // Major-Seite fiel still weg, und die Funktion gab die Eingabe
            // unveraendert zurueck. Beide Seiten muessen gleich behandelt
            // werden, sonst vergleicht der Filter zwei Schreibweisen.
            const archLower = stripExSuffix(stripPriceTag(archetype)).toLowerCase();

            // Restrict to the current meta date window. The 'play' path
            // applies this filter when loading currentMetaTournamentCardsData,
            // but the 'all' path's lazy-load doesn't (line ~1318-1326), so
            // depending on filter-toggle order the cached value could
            // include tournaments outside the meta window. Filter here
            // defensively so the cumulative sum below stays scoped.
            const metaScoped = (typeof filterTournamentRowsByMetaDate === 'function')
                ? filterTournamentRowsByMetaDate(tournamentRows)
                : tournamentRows;

            const archetypeRows = metaScoped.filter(r => {
                const cleaned = stripExSuffix(stripPriceTag(r.archetype || '')).toLowerCase();
                return cleaned && cleaned === archLower;
            });
            if (archetypeRows.length === 0) return nurOnline(onlineRows);

            // Aggregate per-card stats CUMULATIVELY across every Major
            // tournament in the meta window. Previous implementation
            // filtered down to the single latest tournament_date, which
            // produced surprising results for archetypes with sparse
            // recent Major presence: Lucario/Hariyama's latest Major had
            // only 3 decks, the < 4 floor below silently dropped ALL
            // Major contribution, and the "All" filter then matched
            // "Limitless Only" exactly even though the archetype-select
            // dropdown's deck-count column showed 11 Major decks cumulated
            // across multiple tournaments. The 'play' filter already
            // sums across tournaments to compute that 11 — this merge
            // now does the same so "All" actually means
            // Online_cumulative + Major_cumulative.
            //
            // A "bucket" = (tournament_id, price-tagged archetype string).
            // All card rows inside a bucket share the same
            // total_decks_in_archetype value, and prints of the same
            // card inside one bucket share their deck-inclusion (the
            // deck-list snapshot picked one print per slot). So we
            // collapse prints WITHIN a bucket (max for deck_count, sum
            // for total_count), then sum ACROSS buckets for the
            // cumulative Major total.
            const bucketCardsByName = new Map();   // bucketKey → Map(card_lower → per-bucket stats)
            const bucketTotalDecks = new Map();    // bucketKey → total_decks_in_archetype
            archetypeRows.forEach(r => {
                const tournamentKey = String(r.tournament_id || r.tournament_name || '').trim() || '_';
                const tag = String(r.archetype || '').trim();
                const bucketKey = `${tournamentKey}|||${tag}`;
                const archTotal = parseInt(r.total_decks_in_archetype || 0, 10) || 0;
                const prevTotal = bucketTotalDecks.get(bucketKey) || 0;
                if (archTotal > prevTotal) bucketTotalDecks.set(bucketKey, archTotal);

                const cn = String(r.card_name || '').trim().toLowerCase();
                if (!cn) return;
                if (!bucketCardsByName.has(bucketKey)) bucketCardsByName.set(bucketKey, new Map());
                const cardMap = bucketCardsByName.get(bucketKey);
                const dc = parseInt(r.deck_inclusion_count || 0, 10) || 0;
                const tc = parseLocaleNumber(r.total_count || 0, 0);
                const mc = parseInt(r.max_count || 0, 10) || 0;
                if (!cardMap.has(cn)) {
                    cardMap.set(cn, {
                        card_name: r.card_name || '',
                        dc: 0, tc: 0, mc: 0,
                        set_code: r.set_code || '',
                        set_number: r.set_number || '',
                        rarity: r.rarity || '',
                        type: r.type || '',
                        image_url: r.image_url || '',
                        is_ace_spec: r.is_ace_spec || '',
                    });
                }
                const e = cardMap.get(cn);
                // Within a bucket the multiple print rows of one card
                // share their deck base — take max() rather than sum to
                // avoid inflating deck_count by the print-row count.
                if (dc > e.dc) e.dc = dc;
                e.tc += tc;
                if (mc > e.mc) e.mc = mc;
            });

            let majorTotalDecks = 0;
            bucketTotalDecks.forEach(v => { majorTotalDecks += v; });
            // Floor at < 1 (i.e. require at least one Major deck). User
            // report: Ursaluna/Lunatone has only 1 Major deck cumulatively
            // in the meta window, and the previous < 2 floor swallowed
            // the merge so "All" matched "Limitless Only" exactly. 1 Major
            // deck is still mathematically valid additive evidence — the
            // earlier <4 floor in the latest-tournament-only version
            // existed to suppress sparse-tournament noise, which doesn't
            // apply once we sum across the whole meta window.
            if (majorTotalDecks < 1) return nurOnline(onlineRows);

            // Sum per-bucket per-card stats across all buckets.
            const majorAgg = new Map();
            bucketCardsByName.forEach(cardMap => {
                cardMap.forEach((s, cn) => {
                    if (!majorAgg.has(cn)) {
                        majorAgg.set(cn, {
                            card_name: s.card_name,
                            deck_count: 0, total_count: 0, max_count: 0,
                            set_code: s.set_code,
                            set_number: s.set_number,
                            rarity: s.rarity,
                            type: s.type,
                            image_url: s.image_url,
                            is_ace_spec: s.is_ace_spec,
                        });
                    }
                    const e = majorAgg.get(cn);
                    e.deck_count += s.dc;
                    e.total_count += s.tc;
                    e.max_count = Math.max(e.max_count, s.mc);
                });
            });

            // Online total: max(total_decks_in_archetype) across Meta Live rows.
            // Per-source rows all carry the SAME total for one archetype,
            // so max is correct (not sum, which would double-count prints).
            let onlineTotal = 0;
            onlineRows.forEach(card => {
                const meta = (card.meta || '').trim();
                if (meta && !meta.startsWith('Meta Live')) return;
                const t = parseInt(card.total_decks_in_archetype || 0, 10) || 0;
                if (t > onlineTotal) onlineTotal = t;
            });
            if (onlineTotal === 0) return nurOnline(onlineRows);
            const combinedTotal = onlineTotal + majorTotalDecks;

            // Group online rows by lower-case card name (multiple prints
            // of the same card share their deck_count / total_count once
            // the row is already stale-dedup'd, but we still aggregate
            // defensively).
            //
            // BEFUND (01.09.2026): Hier fehlte der Meta-Live-Filter, den die
            // Zaehlung von onlineTotal darueber schon hatte. Beim Filter
            // 'all' enthaelt onlineRows AUCH die 'Meta Play!'-Zeilen
            // derselben Datei — und die zaehlen ueber eine ANDERE Deckbasis.
            // Ihr total_count landete per max() im Zaehler, waehrend der
            // Nenner die Meta-Live-Deckzahl blieb. Gemessen an Dragapult:
            // 60,00 Karten je Deck werden dadurch zu 139,55.
            //
            // Sichtbar wurde das erst am 01.09.2026, weil der Datenlauf an
            // diesem Tag zum ersten Mal 'Meta Play!'-Zeilen fuer dieses
            // Format schrieb. Folge auf der Seite: "Deckliste kopieren"
            // lieferte keine 60 Karten mehr, weil die Rohsumme die Toleranz
            // von verteileKopienAufDeckgroesse() riss und stillschweigend
            // auf einzelnes Runden zurueckfiel.
            //
            // Die Major-Seite kommt bewusst NICHT aus diesen Zeilen, sondern
            // aus tournament_cards_data — siehe der Kopfkommentar dieser
            // Funktion: die 'Meta Play!'-Zeilen sind strukturell luecken-
            // haft (von ~33 Karten ueberleben 4 den Listenparser).
            const onlineByName = new Map();
            onlineRows.forEach(card => {
                const meta = String(card.meta || '').trim();
                if (meta && !meta.startsWith('Meta Live')) return;
                const cn = String(card.card_name || '').trim().toLowerCase();
                if (!cn) return;
                if (!onlineByName.has(cn)) onlineByName.set(cn, []);
                onlineByName.get(cn).push(card);
            });
            // Kein eigener Ausstieg fuer eine leere Online-Seite noetig:
            // ohne Meta-Live-Zeile bleibt onlineTotal 0, und die Pruefung
            // darueber hat dann schon unveraendert zurueckgegeben.

            const merged = [];
            const seen = new Set();

            // 1. Process every Online card; add Major contribution when present.
            onlineByName.forEach((rows, cn) => {
                // Per the comment above on the grouping: multi-print rows
                // of the same card share their deck_count / total_count
                // once the upstream stale-dedup has run, so summing them
                // multiplies the metric by the print count. That's the
                // root of the "117 % PFL" display bug. Take max() (any
                // single value works when they're equal; max is safe
                // when they're not). total_count uses max() too because
                // each row already reflects the aggregated total — not
                // per-print fragments.
                let online_dc = 0, online_tc = 0, online_mc = 0;
                const tmpl = rows[0];
                rows.forEach(r => {
                    const dc = parseInt(r.deck_count || r.deck_inclusion_count || 0, 10) || 0;
                    const tc = parseLocaleNumber(r.total_count || 0, 0);
                    if (dc > online_dc) online_dc = dc;
                    if (tc > online_tc) online_tc = tc;
                    online_mc = Math.max(online_mc, parseInt(r.max_count || 0, 10) || 0);
                });
                const major = majorAgg.get(cn);
                const combined_dc = online_dc + (major ? major.deck_count : 0);
                const combined_tc = online_tc + (major ? major.total_count : 0);
                const combined_mc = Math.max(online_mc, major ? major.max_count : 0);
                // Defensive cap — combined_dc shouldn't exceed combinedTotal
                // now that prints are collapsed, but pin it anyway.
                const rawPct = combinedTotal > 0 ? (combined_dc / combinedTotal) * 100 : 0;
                const pct = Math.min(100, Math.max(0, rawPct));
                merged.push({
                    ...tmpl,
                    deck_count: combined_dc,
                    deck_inclusion_count: combined_dc,
                    total_count: combined_tc,
                    max_count: combined_mc,
                    total_decks_in_archetype: combinedTotal,
                    percentage_in_archetype: pct.toFixed(2).replace('.', ','),
                    average_count: combined_dc > 0 ? (combined_tc / combined_dc).toFixed(2).replace('.', ',') : '0',
                    average_count_overall: combinedTotal > 0 ? (combined_tc / combinedTotal).toFixed(2).replace('.', ',') : '0',
                    meta: 'Meta Online+Major',
                    _online_deck_count: online_dc,
                    _major_deck_count: major ? major.deck_count : 0,
                    _online_total: onlineTotal,
                    _major_total: majorTotalDecks,
                });
                seen.add(cn);
            });

            // 2. Add Major-only cards (in Prague but absent from Online aggregate).
            majorAgg.forEach((m, cn) => {
                if (seen.has(cn)) return;
                // Defensive cap — same as the Online+Major branch above.
                // Without it, Major-only cards whose deck_count exceeds the
                // Online-derived combinedTotal render as e.g. 117 % share
                // in the archetype overview (Poké Pad on N's Zoroark was
                // the user-flagged repro).
                const rawPct = combinedTotal > 0 ? (m.deck_count / combinedTotal) * 100 : 0;
                const pct = Math.min(100, Math.max(0, rawPct));
                merged.push({
                    archetype,
                    card_name: m.card_name,
                    card_identifier: `${m.set_code} ${m.set_number}`.trim(),
                    deck_count: m.deck_count,
                    deck_inclusion_count: m.deck_count,
                    total_count: m.total_count,
                    max_count: m.max_count,
                    total_decks_in_archetype: combinedTotal,
                    percentage_in_archetype: pct.toFixed(2).replace('.', ','),
                    average_count: m.deck_count > 0 ? (m.total_count / m.deck_count).toFixed(2).replace('.', ',') : '0',
                    average_count_overall: combinedTotal > 0 ? (m.total_count / combinedTotal).toFixed(2).replace('.', ',') : '0',
                    set_code: m.set_code,
                    set_number: m.set_number,
                    rarity: m.rarity,
                    type: m.type,
                    image_url: m.image_url,
                    is_ace_spec: m.is_ace_spec,
                    meta: 'Meta Online+Major',
                    _online_deck_count: 0,
                    _major_deck_count: m.deck_count,
                    _online_total: onlineTotal,
                    _major_total: majorTotalDecks,
                });
            });

            devLog(`[Current Meta] Online+Major additive merge: online=${onlineByName.size}, major=${majorAgg.size}, merged=${merged.length} | totalDecks ${onlineTotal}+${majorTotalDecks}=${combinedTotal} | majorBuckets=${bucketTotalDecks.size}`);
            return merged;
        }

        // ── Possessive-trainer normalisation ─────────────────────────
        // Mirrors backend/scrapers/current_meta_analysis_scraper._POSSESSIVE_TRAINERS.
        // Limitless source data is inconsistent — sometimes "Cynthia Garchomp Ex",
        // sometimes "Cynthia's Garchomp" — and append_mode in the scraper means
        // both spellings can co-exist in current_meta_card_data.csv after a
        // historical name change. Without this fix the dropdown shows two
        // separate entries for the same physical deck (the screenshot the
        // user reported).
        //
        // Keep this dict in sync with the Python side. Lowercased lookup keys
        // → canonical apostrophe-form output. Adding a new trainer here is
        // safe: if the head word doesn't match, the function is a no-op.
        const _POSSESSIVE_TRAINERS_FRONTEND = {
            rocket: "Rocket's",   rockets: "Rocket's",
            cynthia: "Cynthia's",
            marnie: "Marnie's",
            lillie: "Lillie's",
            erika:  "Erika's",
            ethan:  "Ethan's",
            iono:   "Iono's",
            misty:  "Misty's",
            hop:    "Hop's",
            n:      "N's",        ns: "N's",
            steven: "Steven's",
        };

        // Canonicalises an archetype name so equivalent spellings collapse.
        //   "Cynthia Garchomp Ex"   → "Cynthia's Garchomp"
        //   "Cynthia's Garchomp"    → "Cynthia's Garchomp"
        //   "Rockets Mewtwo"        → "Rocket's Mewtwo"
        //   "Rocket's Mewtwo Por"   → "Rocket's Mewtwo"
        // No-op for archetype names without a known trainer head word.
        function canonicalizeArchetype(name) {
            const stripped = stripExSuffix(name);
            if (!stripped) return stripped;
            const parts = stripped.split(/\s+/);
            const headLower = (parts[0] || '').toLowerCase();
            const canonicalHead = _POSSESSIVE_TRAINERS_FRONTEND[headLower];
            if (!canonicalHead) return stripped;
            return [canonicalHead, ...parts.slice(1)].join(' ').trim();
        }
        
        // Load Current Meta Analysis Data
        async function loadCurrentMetaAnalysis() {
          try {
            devLog('Loading Current Meta Analysis...');
            const deckGrid = document.getElementById('currentMetaDeckGrid');
            if (deckGrid && !deckGrid.innerHTML.trim()) {
                showTableSkeleton(deckGrid, { rows: 6, cols: 4, withImage: true });
            }
            const data = await loadCurrentMetaRowsWithFallback();
            devLog('Loaded data:', data ? `${data.length} rows` : 'null');
            
            // Load tournament start_date from settings for Major Tournament date filtering
            await loadCurrentMetaTournamentStartDate();
            
            // Note: Major Tournament data (tournament_cards_data_cards.csv) is VERY LARGE (50MB+)
            // and will be loaded lazily only when a deck is actually opened in Major Tournament mode.
            
            // Load deck stats (winrates)
            const deckStatsRaw = await loadCSV('limitless_online_decks.csv');
            // Drop zombie entries (share=0 — decks that were played in
            // an earlier window but had no matches in the current
            // snapshot). The CSV keeps them so comparison.csv can
            // still show "exited" trends, but the active-meta table
            // shouldn't clutter its tail with rows that play no role
            // in the current period.
            const deckStats = (deckStatsRaw || []).filter(d => {
                const v = (d.share_numeric != null ? String(d.share_numeric) : (d.share || '0'))
                    .replace(',', '.').replace('%', '').trim();
                const n = parseFloat(v);
                return !isNaN(n) && n > 0;
            });
            if (deckStatsRaw && deckStatsRaw.length !== deckStats.length) {
                devLog(`Filtered ${deckStatsRaw.length - deckStats.length} zombie decks (share=0)`);
            }
            if (deckStats) {
                window.currentMetaDeckStats = deckStats;
                devLog('Loaded deck stats:', deckStats.length, 'decks');
                /* „Top-Archetypen nach Share" (Donut + Balken) ist WEG
                   (Hausi 05.10.2026: „das habe ich doch schon mal gesagt,
                   dass es weg soll" — dieselbe Entscheidung wie UI-45 fuer
                   Japan). Der Block hing sich unten an die Meta-Seite,
                   sobald die Deck-Analyse geladen war. Er wird nicht mehr
                   gezeichnet; Anteile stehen in den Kacheln und der
                   Meta-Performance. */
            }
            
            // Load matchup data
            const matchupData = await loadCSV('limitless_online_decks_matchups.csv');
            if (matchupData) {
                window.currentMetaMatchupData = matchupData;
                devLog('Loaded matchup data:', matchupData.length, 'matchups');
            }
            
            if (data && data.length > 0) {
                // Fix card name encoding issues (e.g. PokÃ© → Poké) in-place so
                // all subsequent deck lookups use correctly encoded names.
                healCurrentMetaCardRows(data);
                window.currentMetaAnalysisData = data;
                await populateCurrentMetaDeckSelect(data);
                setCurrentMetaFormatFilter('all'); // Set default filter
                window.currentMetaAnalysisLoaded = true;
                
                // Load meta card analysis for consistency calculations
                devLog('Loading meta card analysis for consistency...');
                loadMetaCardAnalysis('currentMeta');
            } else {
                const content = document.getElementById('currentMetaDeckSelect');
                if (content) {
                    content.innerHTML = '<option value="">Error loading data</option>';
                }
            }
          } catch (error) {
            console.error('[Current Meta Analysis] Error loading:', error);
            const content = document.getElementById('currentMetaDeckSelect');
            if (content) {
                content.innerHTML = '<option value="">Error loading analysis data</option>';
            }
          }
        }
        
        // Fuse two archetypes' pre-aggregated rows into a single virtual
        // archetype for the Card Overview. Weighting is "pool both" — the
        // combined denominator is decksA + decksB, the combined numerator
        // is decks_with_card_A + decks_with_card_B. Each card collapses
        // across prints within an archetype first (so a 4× Boss's Orders
        // entry split across two prints in archetype A doesn't double-
        // count) and then across archetypes. Pure function — returns new
        // row objects shape-compatible with the rest of the rendering
        // pipeline so downstream code (deduplicateCards, stat panels,
        // Deck Builder) keeps working without further changes.
        function _fuseArchetypeRows(rowsA, rowsB) {
            // Take MAX across rows rather than rows[0]. current_meta_card_data.csv
            // is append-only — older scrape runs leave stale rows with smaller
            // total_decks_in_archetype values behind, and rows[0] could land on
            // any of them depending on how the source array was assembled.
            // Repro: Ursaluna/Lunatone had 79 rows at total=20 plus 16 stale
            // rows at total=12 plus 1 Meta-Play row at total=1. rows[0] picked
            // the total=12 stale row, fusion read 12+20=32 instead of 20+20=40.
            // max() is correct because the latest scrape has the largest deck
            // pool (archetypes grow over time; even pruning keeps the rolling
            // window's max representative).
            const maxTotal = (rows) => {
                let m = 0;
                for (const r of (rows || [])) {
                    const t = parseInt(r.total_decks_in_archetype || 0, 10) || 0;
                    if (t > m) m = t;
                }
                return m;
            };
            const totalA = maxTotal(rowsA);
            const totalB = maxTotal(rowsB);
            const totalCombined = totalA + totalB;
            if (totalCombined === 0) return [];

            const normName = (s) => String(s || '').toLowerCase().trim();
            const intP = (v) => parseInt(v || 0, 10) || 0;

            const collapseWithinArchetype = (rows) => {
                const byCard = new Map();
                rows.forEach(row => {
                    const key = normName(row.card_name);
                    if (!key) return;
                    if (!byCard.has(key)) {
                        byCard.set(key, { ...row });
                        return;
                    }
                    const e = byCard.get(key);
                    e.deck_inclusion_count = intP(e.deck_inclusion_count) + intP(row.deck_inclusion_count);
                    e.total_count = intP(e.total_count) + intP(row.total_count);
                    e.max_count = Math.max(intP(e.max_count), intP(row.max_count));
                });
                return byCard;
            };

            const aMap = collapseWithinArchetype(rowsA);
            const bMap = collapseWithinArchetype(rowsB);
            const allKeys = new Set([...aMap.keys(), ...bMap.keys()]);
            const merged = [];

            allKeys.forEach(key => {
                const a = aMap.get(key);
                const b = bMap.get(key);
                const rep = a || b;
                const dwA = a ? intP(a.deck_inclusion_count) : 0;
                const dwB = b ? intP(b.deck_inclusion_count) : 0;
                const dwCombined = dwA + dwB;
                const tcCombined = (a ? intP(a.total_count) : 0) + (b ? intP(b.total_count) : 0);
                const maxCombined = Math.max(
                    a ? intP(a.max_count) : 0,
                    b ? intP(b.max_count) : 0
                );
                const pct = totalCombined > 0 ? Math.min(100, dwCombined / totalCombined * 100) : 0;
                const avgCount = dwCombined > 0 ? (tcCombined / dwCombined) : 0;
                // average_count_overall muss mitgerechnet werden, sonst
                // erbt die fusionierte Zeile ueber `...rep` den Mittelwert
                // EINES der beiden Archetypen. Die Deckgroessen-Kachel
                // summiert genau dieses Feld und meldete fuer eine Fusion
                // deshalb rund 30 statt 60 Karten.
                const avgOverall = totalCombined > 0 ? (tcCombined / totalCombined) : 0;
                merged.push({
                    ...rep,
                    // Set both `deck_count` and `deck_inclusion_count` to the
                    // combined value. Card-tile rendering reads
                    // `card.deck_count || card.deck_inclusion_count` so if
                    // only the latter is updated the spread of `rep` leaks
                    // the primary archetype's pre-fusion deck_count through
                    // (user-reported: fusion showed "21/52 (100,0%)" — the
                    // 21 came from rep.deck_count after Ursaluna's
                    // per-archetype Major-merge, the 52 was the correct
                    // combined total_decks, and the 100% was the correct
                    // fused percentage; only the numerator was stale).
                    deck_count: dwCombined,
                    deck_inclusion_count: dwCombined,
                    total_count: tcCombined,
                    max_count: maxCombined,
                    average_count: avgCount.toFixed(2),
                    average_count_overall: avgOverall.toFixed(2),
                    total_decks_in_archetype: totalCombined,
                    percentage_in_archetype: pct.toFixed(2).replace('.', ',')
                });
            });
            return merged;
        }

        // Populate deck select dropdown
        async function populateCurrentMetaDeckSelect(data) {
            const comparisonData = await loadCSV('limitless_online_decks_comparison.csv');
            const comparisonMap = new Map();

            const normalizeRankKey = (value) => String(value || '')
                .toLowerCase()
                .replace(/['’]s\b/g, '')
                .replace(/[^a-z0-9\s-]/g, ' ')
                .replace(/\s+/g, ' ')
                .trim();

            if (comparisonData && comparisonData.length > 0) {
                comparisonData.forEach(row => {
                    if (row.deck_name && row.new_count) {
                        const entry = {
                            count: parseInt(row.new_count || 0, 10),
                            rank: parseInt(row.new_rank || 999, 10)
                        };
                        const exactKey = String(row.deck_name || '').toLowerCase();
                        const normalizedKey = normalizeRankKey(row.deck_name);
                        comparisonMap.set(exactKey, entry);
                        if (normalizedKey) comparisonMap.set(`norm:${normalizedKey}`, entry);
                    }
                });
                devLog('Loaded comparison data for', comparisonMap.size, 'decks');
            }

            // Canonicalise archetype names IN-PLACE before any filtering or
            // deduplication. Both the dropdown-build map (keyed by row.archetype)
            // and the per-deck stat filters (`row.archetype === selectedDeck`)
            // run downstream — they all see the canonical form, so duplicates
            // like "Cynthia Garchomp Ex" + "Cynthia's Garchomp" collapse into
            // one entry. Mutating row.archetype here is safe because data is
            // a fresh array from loadCurrentMetaRowsWithFallback (not shared
            // with other tabs that might rely on the raw form).
            data.forEach(row => {
                if (row && row.archetype) row.archetype = canonicalizeArchetype(row.archetype);
            });

            let filteredData = data;
            if (currentMetaFormatFilter === 'live') {
                // 'Meta Live (Dated)' ist auch live — siehe Kommentar an
                // der zweiten Filterstelle weiter unten.
                filteredData = data.filter(row => String(row.meta || '').startsWith('Meta Live'));
                devLog(`Filtered archetypes to Limitless only: ${filteredData.length} rows`);
            } else if (currentMetaFormatFilter === 'all') {
                devLog(`Keeping all archetype data: ${filteredData.length} rows`);
            } else if (currentMetaFormatFilter === 'play') {
                filteredData = data.filter(row => row.meta === 'Meta Play!');
                devLog(`Filtered archetypes to Major Tournament only: ${filteredData.length} rows`);

                if (filteredData.length === 0) {
                    if (typeof cmDecklistenBrueckeLaden === 'function') await cmDecklistenBrueckeLaden();  /* FE-79 */
                    if (!window.currentMetaTournamentCardsData) {
                        const rawTournament = await loadCSV('tournament_cards_data_cards.csv', { latestChunkOnly: true });
                        window.currentMetaTournamentCardsDataRaw = rawTournament;
                        window.currentMetaTournamentCardsData = filterTournamentRowsByMetaDate(rawTournament);
                    }

                    const tournamentRows = Array.isArray(window.currentMetaTournamentCardsData)
                        ? window.currentMetaTournamentCardsData
                        : [];
                    const perArchetypeTournamentCounts = new Map();

                    tournamentRows.forEach(row => {
                        const rawArchetype = normalizeCurrentMetaTournamentArchetypeName(row.archetype);
                        if (!rawArchetype) return;

                        const tournamentKey = String(row.tournament_id || row.tournament_name || '').trim();
                        if (!tournamentKey) return;

                        const normalizedKey = normalizeCurrentMetaArchetypeKey(rawArchetype) || rawArchetype.toLowerCase();
                        const deckCount = parseInt(row.total_decks_in_archetype || 0, 10) || 0;

                        if (!perArchetypeTournamentCounts.has(normalizedKey)) {
                            perArchetypeTournamentCounts.set(normalizedKey, {
                                name: rawArchetype,
                                tournaments: new Map()
                            });
                        }

                        const archetypeEntry = perArchetypeTournamentCounts.get(normalizedKey);
                        const existingCount = archetypeEntry.tournaments.get(tournamentKey) || 0;
                        if (deckCount > existingCount) {
                            archetypeEntry.tournaments.set(tournamentKey, deckCount);
                        }
                    });

                    filteredData = Array.from(perArchetypeTournamentCounts.values()).map(entry => ({
                        archetype: entry.name,
                        total_decks_in_archetype: Array.from(entry.tournaments.values()).reduce((sum, count) => sum + count, 0),
                        meta: 'Meta Play!'
                    }));

                    devLog(`Built Major Tournament archetype list from tournament CSV: ${filteredData.length} archetypes`);
                }
            }

            devLog(`Building archetype list from ${filteredData.length} rows...`);
            const archetypeMap = new Map();

            filteredData.forEach(row => {
                const archetype = String(row.archetype || '').trim();
                if (!archetype) return;

                if (!archetypeMap.has(archetype)) {
                    const comparisonInfo = comparisonMap.get(archetype.toLowerCase())
                        || comparisonMap.get(`norm:${normalizeRankKey(archetype)}`);
                    const deckCount = currentMetaFormatFilter === 'play'
                        ? parseInt(row.total_decks_in_archetype || 0, 10)
                        : (comparisonInfo ? comparisonInfo.count : parseInt(row.total_decks_in_archetype || 0, 10));
                    const rank = comparisonInfo ? comparisonInfo.rank : 999;

                    archetypeMap.set(archetype, {
                        name: archetype,
                        deckCount,
                        rank,
                        limitlessCount: 0,
                        majorCount: 0
                    });
                }
            });

            archetypeMap.forEach((archetypeInfo, archetypeName) => {
                const archetypeDecks = filteredData.filter(row => row.archetype === archetypeName);

                if (archetypeDecks.length > 0 && archetypeDecks[0].meta) {
                    // Auch hier zaehlt 'Meta Live (Dated)' als live —
                    // sonst steht die Limitless-Zahl bei gesetztem
                    // Datenfenster auf 0.
                    const liveEntry = archetypeDecks.find(
                        row => String(row.meta || '').startsWith('Meta Live'));
                    const limitlessCount = liveEntry ? parseInt(liveEntry.total_decks_in_archetype || 0, 10) : 0;

                    const playEntry = archetypeDecks.find(row => row.meta === 'Meta Play!');
                    const majorCount = playEntry ? parseInt(playEntry.total_decks_in_archetype || 0, 10) : 0;

                    archetypeInfo.limitlessCount = limitlessCount;
                    archetypeInfo.majorCount = majorCount;
                }
            });
            
            const archetypeList = Array.from(archetypeMap.values());
            devLog('Found archetypes:', archetypeList.length);
            
            // Sort by rank first (lower rank = higher position), then by deck count descending
            const sortedByMeta = [...archetypeList].sort((a, b) => {
                if (a.rank !== b.rank) {
                    return a.rank - b.rank; // Lower rank number = better position
                }
                return b.deckCount - a.deckCount; // Higher deck count = better
            });
            const top10 = sortedByMeta.slice(0, 10);
            const rest = sortedByMeta.slice(10).sort((a, b) => a.name.localeCompare(b.name));
            
            const select = document.getElementById('currentMetaDeckSelect');
            if (!select) return;
            
            select.innerHTML = `<option value="" data-i18n="currentMeta.selectDeck">${typeof t === 'function' ? t('currentMeta.selectDeck') : '-- Select a Deck --'}</option>`;
            
            if (top10.length > 0) {
                const optgroup = document.createElement('optgroup');
                optgroup.label = (typeof t === 'function' ? t('cl.topMetaDecks') : 'Top 10 Meta Decks'); // UI-98: deutsch
                top10.forEach(deck => {
                    const option = document.createElement('option');
                    option.value = deck.name;
                    option.textContent = stripExSuffix(deck.name);
                    optgroup.appendChild(option);
                });
                select.appendChild(optgroup);
            }
            
            if (rest.length > 0) {
                const optgroup = document.createElement('optgroup');
                optgroup.label = (typeof t === 'function' ? t('cl.allOtherDecks') : 'All Other Decks'); // UI-98: deutsch
                rest.forEach(deck => {
                    const option = document.createElement('option');
                    option.value = deck.name;
                    option.textContent = stripExSuffix(deck.name);
                    optgroup.appendChild(option);
                });
                select.appendChild(optgroup);
            }
            
            select.onchange = function() {
                const archetype = this.value;
                if (archetype) {
                    loadCurrentMetaDeckData(archetype);
                    if (window.currentMetaDeck && Object.keys(window.currentMetaDeck).length > 0) {
                        updateDeckDisplay('currentMeta');
                    }
                } else {
                    clearCurrentMetaDeckView();
                }
            };

            // Apply pending navigation selection (from jumpToCardAnalysis
            // or a deep-link like #current-analysis?deck=Dragapult).
            const pendingMeta = String(window.pendingCurrentMetaDeckSelection || '').trim();
            if (pendingMeta) {
                const matchingOption = Array.from(select.options).find(option =>
                    option.value && option.value.toLowerCase() === pendingMeta.toLowerCase()
                );
                if (matchingOption) {
                    select.value = matchingOption.value;
                    // The custom searchable dropdown displays the label in
                    // its own surface element — without syncing it, deep-
                    // links would load data but the dropdown still showed
                    // '-- Select a Deck --' (F-09 from the visual sweep).
                    if (typeof syncSearchableSelectDisplay === 'function') {
                        try { syncSearchableSelectDisplay(select); } catch (_e) { /* tolerate */ }
                    }
                    window.pendingCurrentMetaDeckSelection = null;
                    window.currentMetaArchetype = matchingOption.value;
                    loadCurrentMetaDeckData(matchingOption.value);
                }
            }

            if (!pendingMeta) {
                const savedArchetype = String(window.currentMetaArchetype || '').trim();
                if (savedArchetype) {
                    const savedOption = Array.from(select.options).find(option =>
                        option.value && option.value.toLowerCase() === savedArchetype.toLowerCase()
                    );
                    if (savedOption) {
                        select.value = savedOption.value;
                        loadCurrentMetaDeckData(savedOption.value);
                    }
                }
            }

            if (!select.value) {
                window.currentMetaArchetype = '';
                clearCurrentMetaDeckView();
            }

            // Convert native <select> to custom searchable dropdown
            if (typeof initSearchableSelect === 'function') initSearchableSelect(select);
            if (typeof cmQuickWahlZeichnen === 'function') cmQuickWahlZeichnen();   // UI-153

            // Mirror the same option groups into the Cooking-mode fusion
            // select so users can pair the primary archetype with a second
            // one and see a combined Card Overview. Kept in sync every
            // time the primary list is rebuilt (filter changes etc.).
            const fusionSelect = document.getElementById('currentMetaDeckSelectSecondary');
            if (fusionSelect) {
                // Fuse selection is session-scoped (matches the primary
                // archetype dropdown, which also resets on reload). We
                // keep the choice in `window.currentMetaArchetypeSecondary`
                // for within-session navigation between primaries, but
                // don't persist to localStorage — a new page load starts
                // with no fusion partner picked.
                const savedSecondary = String(window.currentMetaArchetypeSecondary || '').trim();
                fusionSelect.innerHTML = `<option value="">${typeof t === 'function' ? t('cm.fuseNone') : '-- None (single deck) --'}</option>`;
                if (top10.length > 0) {
                    const og = document.createElement('optgroup');
                    og.label = (typeof t === 'function' ? t('cl.topMetaDecks') : 'Top 10 Meta Decks'); // UI-98: deutsch
                    top10.forEach(deck => {
                        const o = document.createElement('option');
                        o.value = deck.name;
                        o.textContent = stripExSuffix(deck.name);
                        og.appendChild(o);
                    });
                    fusionSelect.appendChild(og);
                }
                if (rest.length > 0) {
                    const og = document.createElement('optgroup');
                    og.label = (typeof t === 'function' ? t('cl.allOtherDecks') : 'All Other Decks'); // UI-98: deutsch
                    rest.forEach(deck => {
                        const o = document.createElement('option');
                        o.value = deck.name;
                        o.textContent = stripExSuffix(deck.name);
                        og.appendChild(o);
                    });
                    fusionSelect.appendChild(og);
                }
                if (savedSecondary) {
                    const match = Array.from(fusionSelect.options).find(o => o.value && o.value.toLowerCase() === savedSecondary.toLowerCase());
                    if (match) fusionSelect.value = match.value;
                }
                fusionSelect.onchange = function() {
                    const primary = String(window.currentMetaArchetype || '').trim();
                    const secondary = String(this.value || '').trim();
                    if (secondary && primary && secondary.toLowerCase() === primary.toLowerCase()) {
                        showToast(t('cm.fusionSamePicked') || 'Fusion partner can\'t be the same archetype as the primary.', 'warning');
                        this.value = '';
                        window.currentMetaArchetypeSecondary = '';
                    } else {
                        window.currentMetaArchetypeSecondary = secondary;
                    }
                    _applyCurrentMetaFusionStateClass();
                    if (primary) loadCurrentMetaDeckData(primary);
                };
                if (typeof initSearchableSelect === 'function') initSearchableSelect(fusionSelect);
                _applyCurrentMetaFusionStateClass();
            }
        }

        // Toggle a CSS hook on #current-analysis when a fusion partner is set
        // so the existing deep-dive sections that don't make sense for a
        // hypothetical merged deck (stats / matchups / User-vs-Vanilla /
        // Tech vs Normal / Meta Card Analysis) hide automatically.
        function _applyCurrentMetaFusionStateClass() {
            const container = document.getElementById('current-analysis');
            if (!container) return;
            const active = !!(window.currentMetaArchetypeSecondary && String(window.currentMetaArchetypeSecondary).trim());
            container.setAttribute('data-cm-fusion', active ? 'active' : 'inactive');
        }
        if (typeof window !== 'undefined') {
            window._applyCurrentMetaFusionStateClass = _applyCurrentMetaFusionStateClass;
        }
        
        // Das Formatfenster wird an mehreren Stellen im Haus geladen, hier
        // aber nirgends gemerkt. Einmal holen genuegt: der Reiter braucht es
        // nur, um dem Nutzer sagen zu koennen, WELCHES Format gerade laeuft.
        let _cmFormatFenster = null;
        async function _cmHoleFormatFenster() {
            if (_cmFormatFenster !== null) return _cmFormatFenster;
            try {
                const basis = (typeof BASE_PATH === 'string' && BASE_PATH) ? BASE_PATH : 'data/';
                const r = await fetch(basis + 'format_window.json?t=' + Date.now());
                _cmFormatFenster = (r && r.ok) ? await r.json() : {};
            } catch (_e) { _cmFormatFenster = {}; }
            return _cmFormatFenster;
        }

        /** "TEF-PBL" — oder leer, wenn das Fenster fehlt. */
        async function _cmFormatSchluessel() {
            const w = await _cmHoleFormatFenster();
            const alt = String((w && w.oldest_legal_set) || '').trim();
            const neu = String((w && w.current_set) || '').trim();
            if (alt && neu) return `${alt}-${neu}`;
            return neu || '';
        }

        /* ── Welche Datei steckt hinter dem Ladeschluessel? ───────────
         *
         * BEFUND B1 (Abnahme 07.09.2026): unter "Used in Top 256" stand
         * sichtbar "Quelle: data/tournament_cards_data_cards.csv".
         * DIESE DATEI GIBT ES NICHT.
         *
         * `tournament_cards_data_cards.csv` ist der LOGISCHE Schluessel,
         * mit dem loadCSV() gerufen wird. _loadTournamentCardsChunked()
         * (js/app-core.js, Z. 2545 ff.) loest ihn ueber
         * data/tournament_cards_manifest.json und `current_set` aus
         * data/format_window.json auf EINE Formatdatei auf.
         *
         * Nachgezaehlt am 07.09.2026: `ls data/tournament_cards_data_cards*`
         * ergibt 16 Dateien, jede mit Formatsuffix, KEINE ohne. Fuer das
         * laufende Format TEF-PBL ist es
         * data/tournament_cards_data_cards_TEF-PBL.csv.
         *
         * Dieselbe Datei wusste es an anderer Stelle laengst besser
         * (_cmMajorLeerGrund, Kommentar oben) — die Angabe unter der
         * Liste war abgeschrieben und damit falsch.
         *
         * Deshalb wird sie hier ZUR LAUFZEIT ermittelt, auf demselben Weg
         * wie der Lader. Laesst sie sich nicht aufloesen, wird KEIN Name
         * genannt: ein geratener Dateiname waere derselbe Fehler noch
         * einmal.
         *
         * @returns {Promise<{pfad: string|null, format: string|null}>}
         */
        let _cmTurnierDatei = undefined;
        async function _cmTurnierKartenDatei() {
            if (_cmTurnierDatei !== undefined) return _cmTurnierDatei;
            const basis = (typeof BASE_PATH === 'string' && BASE_PATH) ? BASE_PATH : 'data/';
            let ergebnis = { pfad: null, format: null };
            try {
                const fenster = await _cmHoleFormatFenster();
                const set = String((fenster && fenster.current_set) || '').trim().toUpperCase();
                const r = await fetch(basis + 'tournament_cards_manifest.json?t=' + Date.now());
                const manifest = (r && r.ok) ? await r.json() : null;
                /* Die Auswahl selbst wird NICHT nachgebaut. Zwei
                   Deklarationen derselben Regel laufen auseinander, sobald
                   eine angefasst wird — genau der Fehler, der in
                   js/app-meta-cards.js schon einmal beschrieben steht.
                   Also dieselbe Funktion, die der Lader benutzt. */
                const waehle = (typeof window !== 'undefined'
                    && typeof window.waehleAktuellenChunk === 'function')
                    ? window.waehleAktuellenChunk : null;
                if (set && manifest && waehle) {
                    const treffer = waehle(manifest, set);
                    if (Array.isArray(treffer) && treffer.length === 1 && treffer[0]) {
                        const schluessel = await _cmFormatSchluessel();
                        ergebnis = { pfad: basis + treffer[0], format: schluessel || set };
                    }
                }
            } catch (_e) {
                /* Kein Name ist besser als ein falscher. */
            }
            _cmTurnierDatei = ergebnis;
            return ergebnis;
        }

        /**
         * Warum ist die Major-Liste leer?
         *
         * Der Filter "Major Tournament Decks" liest
         * tournament_cards_data_cards.csv mit latestChunkOnly. Dieser Lader
         * gibt seit dem Formatwechsel bewusst NICHTS zurueck, wenn zum
         * aktuellen Set kein Chunk existiert (app-core.js) — richtig, denn
         * ein Chunk aus dem Vorformat waere schlicht das falsche Meta.
         *
         * Auf dem Schirm kam davon nichts an: das Auswahlmenue war leer und
         * darunter stand "Bitte waehle ein Deck aus dem Dropdown" — eine
         * Aufforderung, die niemand befolgen kann. Gemessen am 21.08.2026 im
         * Format TEF-PBL: 0 Eintraege im Menue, weil bis heute kein einziges
         * Regional, International oder Special Event in diesem Format
         * gespielt wurde (die Weltmeisterschaft steht erst bevor). Das ist
         * keine Stoerung, sondern der Stand der Saison — und genau das muss
         * dastehen.
         *
         * Rueckgabe: { grund, text } mit grund
         *   'kein-major-im-format' — das Format hat noch kein Major-Turnier
         *   'datumsfenster'        — es gaebe Daten, der Datumsfilter nimmt sie weg
         *   'unbekannt'            — leer, aber der Grund laesst sich nicht belegen
         */
        async function _cmMajorLeerGrund() {
            const de = (typeof getLang === 'function' && getLang() === 'de');
            const format = await _cmFormatSchluessel();
            /* DIE ANTWORT HING AN EINER VARIABLEN, DIE MEIST LEER WAR
               (05.09.2026, live gefunden).

               `currentMetaTournamentCardsDataRaw` wird nur an EINER
               Stelle gefuellt (weiter oben in dieser Datei), und die
               sitzt hinter zwei Waechtern: `currentMetaFormatFilter ===
               'play'` UND `filteredData.length === 0`. Beim Filter
               "Alle" laeuft sie deshalb nie. `roh.length === 0` hiess
               dann nicht "es gibt keine Major-Daten", sondern "es hat
               noch niemand nachgesehen" — und die Statuszeile schrieb
               fuer TEF-PBL "es gibt noch keine Major-Daten", waehrend
               der Knopf daneben 35 Major-Archetypen zeigte.

               Nachgemessen: data/tournament_cards_data_cards_TEF-PBL.csv
               hat 879 Zeilen (Worlds 2026, 28.08., 797 Spieler), ist im
               Manifest gelistet und live mit HTTP 200 erreichbar.

               Also wird hier nachgeladen, bevor geurteilt wird. Nur ein
               Ladeversuch, der wirklich stattgefunden hat, darf zu
               "kein Major im Format" fuehren. */
            if (!Array.isArray(window.currentMetaTournamentCardsDataRaw)) {
                try {
                    const rohGeladen = await loadCSV('tournament_cards_data_cards.csv', { latestChunkOnly: true });
                    window.currentMetaTournamentCardsDataRaw = Array.isArray(rohGeladen) ? rohGeladen : [];
                    if (!Array.isArray(window.currentMetaTournamentCardsData)) {
                        window.currentMetaTournamentCardsData =
                            filterTournamentRowsByMetaDate(window.currentMetaTournamentCardsDataRaw);
                    }
                } catch (e) {
                    /* Ein gescheiterter Ladeversuch ist NICHT "kein
                       Major im Format" — das waere dieselbe
                       Verwechslung noch einmal. */
                    console.warn('[Current Meta] Major-Rohdaten nicht ladbar:', e);
                    return {
                        grund: 'unbekannt',
                        text: (typeof t === 'function' ? t('currentMeta.majorLeerUnbekannt') : '')
                    };
                }
            }
            const roh = Array.isArray(window.currentMetaTournamentCardsDataRaw)
                ? window.currentMetaTournamentCardsDataRaw : [];
            const gefiltert = Array.isArray(window.currentMetaTournamentCardsData)
                ? window.currentMetaTournamentCardsData : [];

            if (roh.length > 0 && gefiltert.length === 0) {
                return {
                    grund: 'datumsfenster',
                    text: (typeof t === 'function' ? t('currentMeta.majorLeerDatum') : '')
                        .replace('{format}', format || '?')
                };
            }
            if (roh.length === 0) {
                return {
                    grund: 'kein-major-im-format',
                    text: (typeof t === 'function' ? t('currentMeta.majorLeerFormat') : '')
                        .replace('{format}', format || (de ? 'dieses Format' : 'this format'))
                };
            }
            return {
                grund: 'unbekannt',
                text: (typeof t === 'function' ? t('currentMeta.majorLeerUnbekannt') : '')
            };
        }

        // Format filter functions
        /* Die Zeile "Aktiver Filter: Alle Turniere".
         *
         * Stand bis zum 30.08.2026 nur in setCurrentMetaFormatFilter() und
         * wurde daher ausschliesslich beim Klick auf einen Filterknopf
         * geschrieben. FOLGE (gemessen 30.08.2026): nach einem
         * Sprachwechsel blieb sie in der alten Sprache stehen, bis der
         * Nutzer den Filter noch einmal anfasste. Als eigene Funktion kann
         * der languageChanged-Listener am Dateiende sie nachziehen.
         */
        /* Merkzettel: gibt es im aktuellen Format noch kein Major?
           Enthaelt den Formatschluessel, solange das gilt, sonst null.
           Als Zustand statt als fertiger Satz, damit der Sprachwechsel
           den Hinweis in der neuen Sprache neu schreiben kann.

           UI-44 (28.09.2026, Hausi): bis hierher stand der Vorbehalt als
           oranger Satz unter „Alle“ („… hier steht also genau dasselbe wie
           unter Limitless Decks“). Jetzt steht er knapp unter dem Knopf
           „Major-Decks“ — dort, wo die Daten fehlen. */
        let _cmKeinMajorFormat = null;

        function _cmMajorHinweisZeichnen() {
            const el = document.getElementById('currentMetaMajorHinweis');
            if (!el) return;
            const text = _cmKeinMajorFormat && typeof t === 'function'
                ? t('currentMeta.majorNochKeine') : '';
            el.textContent = text;
            el.hidden = !text;
        }

        function updateCurrentMetaFilterStatusLabel(format) {
            const statusEl = document.getElementById('currentMetaFilterStatus');
            if (!statusEl) return;
            const labels = {
                'all': typeof t === 'function' ? t('currentMeta.allTournaments') : 'All Tournaments',
                'live': typeof t === 'function' ? t('currentMeta.limitlessOnly') : 'Limitless Decks Only',
                'play': typeof t === 'function' ? t('currentMeta.majorOnly') : 'Major Tournament Decks Only'
            };
            _cmMajorHinweisZeichnen();
            if (!labels[format]) return;
            statusEl.classList.remove('cm-filter-status-vorbehalt');
            const filterLabel = typeof t === 'function' ? t('currentMeta.activeFilter') : 'Active filter:';
            statusEl.textContent = `${filterLabel} ${labels[format]}`;
        }

        async function setCurrentMetaFormatFilter(format) {
            currentMetaFormatFilter = format;
            devLog('[Current Meta] Format filter set to:', format);
            
            // Update button styles via classList toggle (className= would
            // wipe the .current-meta-format-btn class that owns the filter
            // pill styling — bug from earlier where active vs inactive
            // looked nearly identical because the format-btn class was
            // gone). Toggle .active so .current-meta-format-btn.active
            // CSS takes effect.
            ['All', 'Live', 'Play'].forEach(f => {
                const btn = document.getElementById(`currentMetaFilter${f}`);
                if (!btn) return;
                const isActive = f.toLowerCase() === format;
                btn.classList.add('current-meta-format-btn');
                btn.classList.toggle('active', isActive);
                // UI-141 (15.10.2026): die drei Knoepfe sind Pillen der Filterleiste
                // (.ds-filter-btn, wie die Raumwahl). Der aktive traegt .is-on;
                // .btn-primary/.btn-secondary gibt es an ihnen nicht mehr.
                btn.classList.remove('btn-secondary', 'btn-primary');
                btn.classList.toggle('is-on', isActive);
                btn.setAttribute('aria-pressed', String(isActive));
                btn.disabled = false;
                btn.title = '';
            });
            
            // Update status text. Der Vorbehalt-Zweig weiter unten ruft
            // dieselbe Funktion noch einmal, sobald er weiss, ob er gilt.
            const statusEl = document.getElementById('currentMetaFilterStatus');
            updateCurrentMetaFilterStatusLabel(format);
            
            // Refresh dropdown list to show only archetypes matching the filter
            const currentMetaDeckSelect = document.getElementById('currentMetaDeckSelect');
            const previouslySelected = currentMetaDeckSelect ? currentMetaDeckSelect.value : null;

            const dataToUse = window.currentMetaAnalysisData;

            if (dataToUse) {
                await populateCurrentMetaDeckSelect(dataToUse);
            }
            
            // Leere Major-Liste erklaeren, statt den Nutzer auf ein leeres
            // Menue zeigen zu lassen. Siehe _cmMajorLeerGrund().
            const echteOptionen = currentMetaDeckSelect
                ? Array.from(currentMetaDeckSelect.options).filter(o => o.value).length
                : 0;
            if (format === 'play' && echteOptionen === 0) {
                const grund = await _cmMajorLeerGrund();
                _cmKeinMajorFormat = grund.grund === 'kein-major-im-format'
                    ? ((await _cmFormatSchluessel()) || '?') : null;
                _cmMajorHinweisZeichnen();
                if (statusEl && grund.text) {
                    statusEl.textContent = grund.text;
                    statusEl.classList.add('cm-filter-status-vorbehalt');
                }
                if (typeof renderNoDeckSelectedState === 'function') {
                    renderNoDeckSelectedState('currentMetaDeckGrid', grund.text || '');
                }
                clearCurrentMetaDeckView();
                if (typeof renderNoDeckSelectedState === 'function') {
                    renderNoDeckSelectedState('currentMetaDeckGrid', grund.text || '');
                }
                if (currentMetaDeckSelect) currentMetaDeckSelect.value = '';
                if (typeof syncSearchableSelectDisplay === 'function') {
                    syncSearchableSelectDisplay(currentMetaDeckSelect);
                }
                devLog(`[Current Meta] Major-Liste leer — Grund: ${grund.grund}`);
                return;
            }
            // "Alle" und "Nur Limitless" zeigen dasselbe, solange es im
            // Format kein Major gibt. Das sagt seit UI-44 (28.09.2026) ein
            // knapper Zusatz unter dem Knopf "Major-Decks" — bei JEDEM
            // Filter, nicht nur bei "Alle": er beschreibt die Datenlage,
            // nicht die Auswahl.
            {
                const grund = await _cmMajorLeerGrund();
                // Nur das Format merken, den Satz baut
                // _cmMajorHinweisZeichnen() — sonst koennte der
                // Sprachwechsel den Hinweis nicht mitnehmen.
                _cmKeinMajorFormat = grund.grund === 'kein-major-im-format'
                    ? ((await _cmFormatSchluessel()) || '?') : null;
            }
            updateCurrentMetaFilterStatusLabel(format);

            // Respect value already set by populateCurrentMetaDeckSelect (pending selection)
            const currentValue = currentMetaDeckSelect ? currentMetaDeckSelect.value : '';
            if (!currentValue && previouslySelected && currentMetaDeckSelect) {
                const stillExists = Array.from(currentMetaDeckSelect.options).some(opt => opt.value === previouslySelected);
                
                if (stillExists) {
                    currentMetaDeckSelect.value = previouslySelected;
                    if (typeof syncSearchableSelectDisplay === 'function') syncSearchableSelectDisplay(currentMetaDeckSelect);
                    loadCurrentMetaDeckData(previouslySelected);
                } else {
                    currentMetaDeckSelect.value = '';
                    clearCurrentMetaDeckView();
                }
            } else {
                console.warn('No deck selected - filter saved for when deck is selected');
            }
        }

        // Data-window date filter — surfaced via the date picker next to
        // the format filter. Setting a date narrows ALL tournament-row
        // pipelines (Card Analysis aggregations + Deck Builder consistency
        // scoring + Major-anchor) to rows with tournament_date >= dateStr.
        // Clearing returns to the full data window.
        function _renderCurrentMetaDateStatus() {
            const statusEl = document.getElementById('currentMetaDateStatus');
            const inputEl = document.getElementById('currentMetaDateFrom');
            const clearBtn = document.getElementById('currentMetaDateClear');
            if (inputEl) inputEl.value = currentMetaDateFrom || '';
            if (statusEl) {
                statusEl.textContent = currentMetaDateFrom
                    ? `Active window: data ≥ ${currentMetaDateFrom}`
                    : '';
            }
            if (clearBtn) clearBtn.style.display = currentMetaDateFrom ? '' : 'none';
        }

        async function setCurrentMetaDateFrom(dateStr) {
            const valid = dateStr && /^\d{4}-\d{2}-\d{2}$/.test(dateStr);
            currentMetaDateFrom = valid ? dateStr : null;
            if (typeof window !== 'undefined') window.currentMetaDateFrom = currentMetaDateFrom;
            // Drop the dated-aggregate cache so the next deck-data load
            // re-runs with the new window. Raw rows stay cached on
            // window._datedTournamentRowsRaw.
            if (typeof window !== 'undefined') {
                window._currentMetaDatedAggregateCache = null;
            }
            _renderCurrentMetaDateStatus();
            if (typeof devLog === 'function') devLog('[Current Meta] Date window set to:', currentMetaDateFrom || '(cleared)');

            // Re-render the current archetype so the user sees the filter
            // take effect immediately.
            const sel = document.getElementById('currentMetaDeckSelect');
            if (sel && sel.value) {
                await loadCurrentMetaDeckData(sel.value);
            }
            // Re-run Meta Call's predictor with the new filter so the
            // Day-2 / Geheimtipps lists reflect the same data window the
            // user sees here. Fires only when Meta Call has already been
            // initialised (no-op on a fresh page load before the user
            // visits the Meta Call tab — the next loadData() pass picks
            // up the cutoff via window.currentMetaDateFrom anyway).
            if (typeof window !== 'undefined' && typeof window.metaCallApplyDateFilter === 'function') {
                try { await window.metaCallApplyDateFilter(); } catch (e) {
                    if (typeof devLog === 'function') devLog('[Current Meta] Meta Call refresh failed:', e);
                }
            }
        }

        async function clearCurrentMetaDateFrom() {
            await setCurrentMetaDateFrom('');
        }

        if (typeof window !== 'undefined') {
            window.setCurrentMetaDateFrom = setCurrentMetaDateFrom;
            window.clearCurrentMetaDateFrom = clearCurrentMetaDateFrom;
            // Restore status display on load (input value is auto-restored
            // from the persisted state; the badge needs a manual paint).
            if (document.readyState === 'loading') {
                document.addEventListener('DOMContentLoaded', _renderCurrentMetaDateStatus);
            } else {
                _renderCurrentMetaDateStatus();
            }
        }

        // Vanilla vs Deep Dive: split the Current Meta Analysis tab into a
        // beginner-friendly mode (only Card Overview + Deck Builder visible)
        // and a Deep Dive that surfaces every advanced section.
        // Session-scoped: every page reload resets to 'vanilla' so the
        // user always lands on the simpler Overview by default. Toggling
        // mid-session is kept in the DOM attribute only.

        function setCurrentMetaViewMode(mode) {
            const next = mode === 'deepDive' ? 'deepDive' : 'vanilla';
            const container = document.getElementById('current-analysis');
            const prev = container ? container.getAttribute('data-cm-view') : null;
            if (container) container.setAttribute('data-cm-view', next);
            const vanillaBtn = document.getElementById('cmViewModeVanillaBtn');
            const deepBtn    = document.getElementById('cmViewModeDeepDiveBtn');
            if (vanillaBtn) {
                vanillaBtn.classList.toggle('is-active', next === 'vanilla');
                vanillaBtn.classList.toggle('is-on', next === 'vanilla');
                vanillaBtn.setAttribute('aria-selected', String(next === 'vanilla'));
            }
            if (deepBtn) {
                deepBtn.classList.toggle('is-active', next === 'deepDive');
                deepBtn.classList.toggle('is-on', next === 'deepDive');
                deepBtn.setAttribute('aria-selected', String(next === 'deepDive'));
            }

            // Re-render the Card Overview when toggling crosses the fusion
            // visibility line — vanilla suppresses fusion (see fusionActive
            // gate in loadCurrentMetaDeckData), so the on-screen cards
            // change between the two modes if a fusion partner is set.
            if (prev && prev !== next) {
                const secondary = String(window.currentMetaArchetypeSecondary || '').trim();
                const primary = String(window.currentMetaArchetype || '').trim();
                if (secondary && primary && typeof loadCurrentMetaDeckData === 'function') {
                    loadCurrentMetaDeckData(primary);
                }
            }
        }

        function _initCurrentMetaViewMode() {
            // Always start in vanilla (Overview) on a fresh page load —
            // matches the primary-archetype + fusion-partner reset
            // behaviour so the Deck Analysis (Global) tab is fully
            // session-scoped.
            setCurrentMetaViewMode('vanilla');
        }

        if (typeof window !== 'undefined') {
            window.setCurrentMetaViewMode = setCurrentMetaViewMode;
            if (document.readyState === 'loading') {
                document.addEventListener('DOMContentLoaded', _initCurrentMetaViewMode);
            } else {
                _initCurrentMetaViewMode();
            }
        }

        // Pure helper — given an array of rows with a `tournament_date`
        // field (any format _parseAnyTournamentDate handles) and a
        // YYYY-MM-DD cutoff, return only rows on or after the cutoff.
        // Returns the original array unchanged when cutoff is empty/invalid
        // so callers can wrap unconditionally without a no-op branch.
        function filterRowsByDateFrom(rows, cutoffISO) {
            if (!Array.isArray(rows) || rows.length === 0) return rows;
            if (!cutoffISO || !/^\d{4}-\d{2}-\d{2}$/.test(cutoffISO)) return rows;
            const cutoffMs = Date.parse(cutoffISO + 'T00:00:00Z');
            if (!Number.isFinite(cutoffMs)) return rows;
            const parser = (typeof _parseAnyTournamentDate === 'function')
                ? _parseAnyTournamentDate
                : (typeof window !== 'undefined' && typeof window._parseAnyTournamentDate === 'function')
                    ? window._parseAnyTournamentDate
                    : ((s) => { const d = new Date(String(s || '')); return isNaN(d.getTime()) ? null : d; });
            return rows.filter(r => {
                const raw = r && (r.tournament_date || r.date || '');
                if (!raw) return false;
                const d = parser(raw);
                if (!d) return false;
                return d.getTime() >= cutoffMs;
            });
        }
        if (typeof window !== 'undefined') window.filterRowsByDateFrom = filterRowsByDateFrom;

        // Re-aggregate per-tournament rows (online_tournament_dated_cards.csv)
        // by archetype so the result is shape-compatible with
        // current_meta_card_data.csv (the pre-aggregated source the All /
        // Limitless views render from). Used when the user sets a data-
        // window-from date — the pre-aggregate has no per-row dates, so
        // the only way to make the filter actually affect the All view
        // is to re-aggregate from a date-tagged source.
        //
        // Output rows match the column shape consumed by
        // loadCurrentMetaDeckData / Card Overview rendering:
        //   archetype, card_name, card_identifier, total_count, max_count,
        //   deck_inclusion_count, average_count, total_decks_in_archetype,
        //   percentage_in_archetype, set_code, set_number, rarity, type,
        //   image_url, is_ace_spec, meta
        function _aggregateDatedRowsByArchetype(rows) {
            const archetypeBuckets = new Map(); // arch → Set<tid|arch>
            // Two-stage aggregation: first collapse multi-print rows
            // within each (tournament, archetype, card_name) — different
            // set prints of the same card share their deck base in this
            // CSV (each print row's deck_inclusion_count reflects the
            // same set of source decks). Summing across prints would
            // multiply the unique-deck count by the print count, which
            // is exactly what produced "Poké Pad 117 % PFL" (4 prints
            // × ~29 %). max() approximates the deck-union correctly,
            // while total_count is still summed because different prints
            // legitimately contribute different copies to a single deck.
            const perTournamentCard = new Map(); // tid|arch|card → entry
            for (const r of rows) {
                if (!r) continue;
                const arch = String(r.archetype || '').trim();
                const card = String(r.card_name || '').trim();
                const tid  = String(r.tournament_id || '').trim();
                if (!arch || !card || !tid) continue;
                const archDecks = archetypeBuckets.get(arch) || new Set();
                archDecks.add(`${tid}|${arch}`);
                archetypeBuckets.set(arch, archDecks);
                const tcKey = `${tid}|${arch}|${card}`;
                let tc = perTournamentCard.get(tcKey);
                if (!tc) {
                    tc = {
                        archetype: arch,
                        card_name: card,
                        deck_inclusion_count: 0,
                        total_count: 0,
                        max_count: 0,
                        _tmpl: r,
                    };
                    perTournamentCard.set(tcKey, tc);
                }
                const dc = parseInt(r.deck_inclusion_count || 0, 10) || 0;
                if (dc > tc.deck_inclusion_count) tc.deck_inclusion_count = dc;
                tc.total_count += parseLocaleNumber(r.total_count || 0, 0);
                const m = parseInt(r.max_count || 0, 10) || 0;
                if (m > tc.max_count) tc.max_count = m;
            }
            // Second stage: sum the per-tournament-max values across all
            // tournaments inside one (archetype, card_name) bucket.
            const cardData = new Map();         // arch|card → entry
            for (const tc of perTournamentCard.values()) {
                const key = `${tc.archetype}|${tc.card_name}`;
                let entry = cardData.get(key);
                if (!entry) {
                    entry = {
                        archetype: tc.archetype,
                        card_name: tc.card_name,
                        card_identifier: tc._tmpl.card_identifier || '',
                        total_count: 0,
                        max_count: 0,
                        deck_inclusion_count: 0,
                        set_code: tc._tmpl.set_code || '',
                        set_number: tc._tmpl.set_number || '',
                        rarity: tc._tmpl.rarity || '',
                        type: tc._tmpl.type || '',
                        image_url: tc._tmpl.image_url || '',
                        is_ace_spec: tc._tmpl.is_ace_spec || '',
                        meta: 'Meta Live (Dated)',
                    };
                    cardData.set(key, entry);
                }
                entry.deck_inclusion_count += tc.deck_inclusion_count;
                entry.total_count          += tc.total_count;
                if (tc.max_count > entry.max_count) entry.max_count = tc.max_count;
            }
            const out = [];
            for (const entry of cardData.values()) {
                const totalDecks = (archetypeBuckets.get(entry.archetype) || new Set()).size;
                // Defensive cap: should be ≤ 100 now that prints are
                // collapsed correctly, but pin it just in case the data
                // shape changes upstream.
                const rawPct = totalDecks > 0 ? (entry.deck_inclusion_count / totalDecks) * 100 : 0;
                const pct = Math.min(100, Math.max(0, rawPct));
                const avg = entry.deck_inclusion_count > 0 ? entry.total_count / entry.deck_inclusion_count : 0;
                out.push({
                    ...entry,
                    total_decks_in_archetype: totalDecks,
                    percentage_in_archetype: zahlKomma(pct),
                    average_count: avg.toFixed(2).replace('.', ','),
                    average_count_overall: (totalDecks > 0 ? entry.total_count / totalDecks : 0).toFixed(2).replace('.', ','),
                });
            }
            return out;
        }
        if (typeof window !== 'undefined') window._aggregateDatedRowsByArchetype = _aggregateDatedRowsByArchetype;

        // Lazy-load + cache the dated-aggregate. Returns null when the
        // raw dated CSV is unavailable. Cached at consume-time on
        // window._currentMetaDatedAggregateCache; invalidated when the
        // user changes the date filter.
        async function _getCurrentMetaDatedAggregate() {
            if (!currentMetaDateFrom) return null;
            if (typeof window !== 'undefined' && window._currentMetaDatedAggregateCache) {
                return window._currentMetaDatedAggregateCache;
            }
            if (typeof loadCSV !== 'function') return null;
            let raw = (typeof window !== 'undefined') ? window._datedTournamentRowsRaw : null;
            if (!raw) {
                try {
                    raw = await loadCSV('online_tournament_dated_cards.csv');
                    // W3 Phase 0 — load all rows, no drop-filter.
                    // Attendance weighting moves to Phase 1.
                    if (typeof window !== 'undefined') window._datedTournamentRowsRaw = raw || [];
                } catch (e) {
                    if (typeof devLog === 'function') devLog('[Current Meta] Dated rows load failed:', e);
                    return null;
                }
            }
            if (!Array.isArray(raw) || raw.length === 0) return null;
            const filtered = filterRowsByDateFrom(raw, currentMetaDateFrom);
            const agg = _aggregateDatedRowsByArchetype(filtered);
            if (typeof window !== 'undefined') window._currentMetaDatedAggregateCache = agg;
            if (typeof devLog === 'function') {
                devLog(`[Current Meta] Dated aggregate: ${filtered.length} rows → ${agg.length} (cutoff ${currentMetaDateFrom})`);
            }
            return agg;
        }

        /* ── JEDE KENNZAHL NENNT NENNER UND QUELLE (Befund H6, 07.09.2026) ──
         *
         * GEMESSEN auf der Live-Seite: die drei Kacheln der "Deck
         * Statistics" und die Liste "Used in Top 256" trugen weder title
         * noch aria-label noch eine Fussnote. "Matchup gegen Top 20 ·
         * 47,05 % (20 MU)" sagt nicht, was 20 MU sind, wie viele Partien
         * dahinterstehen, aus welcher Datei die Zahl kommt und welchen
         * Zeitraum sie abdeckt.
         *
         * index.html ist in dieser Runde gesperrt, die Kacheln entstehen
         * dort. Also wird der Text an der Stelle gesetzt, an der die ZAHL
         * entsteht — hier. Der Hinweis haengt sichtbar unter dem Wert und
         * zusaetzlich als title/aria-label an der Kachel: ein reines title
         * erscheint nur beim Verweilen mit der Maus, also auf keinem
         * Telefon. Dieselbe Begruendung steht in js/app-archetype-card.js
         * ueber tile().
         *
         * DIE STILE STEHEN INLINE, WEIL css/ EBENFALLS GESPERRT IST. Sobald
         * eine Klasse dafuer existiert, gehoert das dorthin.
         */
        function _cmKennzahlHinweis(wertId, text) {
            const wertEl = document.getElementById(wertId);
            if (!wertEl) return null;
            const kachel = (typeof wertEl.closest === 'function'
                ? wertEl.closest('.current-meta-stat-card') : null) || wertEl.parentElement;
            if (kachel) {
                kachel.setAttribute('title', text);
                kachel.setAttribute('aria-label', text);
            }
            const fussId = wertId + 'Fussnote';
            /* DIE ERKLAERUNG WANDERT HINTER DEN KNOPF (15.09.2026).
               ----------------------------------------------------
               Gemeldet, mit Bildschirmfoto genau dieser Kacheln: "bei
               Decks ist noch zu viel Decks, alles was so erklärungskram
               ist auf der Seite, entweder hinter das Prof Eich Icon
               packen … aber ich will die Seite nicht mit Erklärungen
               vollballern. Die Daten die zu sehen sind sollen eindeutig
               sein und dann brauchen wir auch nicht so massive
               Erklärungen."

               Angestrichen waren drei Kacheln mit zusammen ueber 1.200
               Zeichen Fliesstext unter drei Zahlen.

               Der Text bleibt vollstaendig und wird weiter hier gebaut —
               er nennt gerechnete Werte, die kein Vorrat kennt. Er steht
               ab jetzt im Register von js/ds-abschnitt-info.js und
               erscheint auf Knopfdruck. Das title/aria-label an der
               Kachel bleibt zusaetzlich, damit die Auskunft auch ohne
               Klick erreichbar ist.

               Kein Register geladen? Dann bleibt der sichtbare Absatz.
               Eine Erklaerung ersatzlos zu streichen, weil ein Skript
               fehlt, waere der schlechtere Tausch. */
            const AI = (typeof window !== 'undefined') ? window.DsAbschnittInfo : null;
            const de = (typeof getLang === 'function') && getLang() === 'de';
            if (AI && typeof AI.melde === 'function' && typeof AI.knopfHtml === 'function') {
                const id = 'cm-kennzahl-' + wertId;
                const titel = (kachel && kachel.querySelector)
                    ? ((kachel.querySelector('h3, h4, .current-meta-stat-label') || {}).textContent || '').trim()
                    : '';
                const ueberschrift = titel || (de ? 'Zu dieser Zahl' : 'About this figure');
                AI.melde(id, { titel: ueberschrift, html: '<p>' + _cmEsc(text) + '</p>' });
                const alterAbsatz = document.getElementById(fussId);
                if (alterAbsatz && alterAbsatz.parentNode) alterAbsatz.parentNode.removeChild(alterAbsatz);
                const knopfId = fussId + 'Knopf';
                let knopfHuelle = document.getElementById(knopfId);
                if (!knopfHuelle) {
                    if (typeof document.createElement !== 'function') return null;
                    knopfHuelle = document.createElement('div');
                    knopfHuelle.id = knopfId;
                    knopfHuelle.className = 'cm-stat-info';
                    // UI-141: kein Inline-Abstand mehr — am Telefon steht der Knopf
                    // neben der Zahl (css/deck-analyse.css), am Rechner darunter.
                    knopfHuelle.setAttribute('style', '');
                    if (kachel && typeof kachel.appendChild === 'function') kachel.appendChild(knopfHuelle);
                    else return null;
                }
                knopfHuelle.innerHTML = AI.knopfHtml(id, ueberschrift);
                return knopfHuelle;
            }
            let fuss = document.getElementById(fussId);
            if (!fuss) {
                if (typeof document.createElement !== 'function') return null;
                fuss = document.createElement('div');
                fuss.id = fussId;
                fuss.className = 'cm-stat-fussnote';
                fuss.setAttribute('style',
                    'margin-top:6px;font-size:0.72em;line-height:1.35;color:var(--ink-2, #555);');
                if (kachel && typeof kachel.appendChild === 'function') kachel.appendChild(fuss);
                else return null;
            }
            fuss.textContent = text;
            return fuss;
        }

        /* Maskieren fuer den Dialog. Der Text ist Fliesstext aus dem
           eigenen Quelltext plus gerechnete Zahlen — trotzdem maskiert,
           weil er hier zum ersten Mal als HTML eingesetzt wird und nicht
           mehr als textContent. */
        function _cmEsc(s) {
            return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) {
                return ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c];
            });
        }

        /**
         * Der Fussnotentext der Win-%-Kachel.
         *
         * Der Nenner ist die Bilanz DERSELBEN Zeile: wins + losses + ties
         * aus data/limitless_online_decks.csv. Nachgezaehlt am 07.09.2026
         * ueber alle 136 Zeilen der Datei — in 135 davon ergibt
         * wins / (wins + losses + ties) die Spalte win_rate_numeric auf
         * 0,02 Punkte genau (Dragapult: 7.943 / 14.861 = 53,4486 gegen
         * 53,45 in der Datei). Die eine Ausnahme ist Wailord (168-267-1 →
         * 38,53 gegen 38,65 in der Spalte); deshalb sagt der Text NICHT
         * "so ist es gerechnet", sondern nennt die angezeigte Spalte und
         * die Bilanz daneben, damit beides nachprueft werden kann.
         */
        function _cmWinrateFussnote(eintrag) {
            const de = (typeof getLang === 'function') && getLang() === 'de';
            const z = (v) => {
                const n = (typeof parseLocaleNumber === 'function')
                    ? parseLocaleNumber(v, NaN) : parseFloat(String(v).replace(',', '.'));
                return Number.isFinite(n) ? n : null;
            };
            const w = eintrag ? z(eintrag.wins) : null;
            const l = eintrag ? z(eintrag.losses) : null;
            const u = eintrag ? z(eintrag.ties) : null;
            const hatBilanz = w != null && l != null && u != null;
            const n = hatBilanz ? (w + l + u) : null;
            const zahl = (x) => (typeof zahlLokal === 'function')
                ? zahlLokal(x, 0) : String(Math.round(x));
            const nenner = hatBilanz
                ? (de
                    ? `Nenner: ${zahl(n)} Matches (Bilanz ${zahl(w)}–${zahl(l)}–${zahl(u)}, W-L-T).`
                    : `Denominator: ${zahl(n)} games (record ${zahl(w)}–${zahl(l)}–${zahl(u)}, W-L-T).`)
                : (de
                    ? 'Nenner: die Bilanzspalten dieser Zeile fehlen — ohne sie ist die Grundgesamtheit nicht nachzählbar.'
                    : 'Denominator: this row carries no record columns — without them the base cannot be counted.');
            /* BEFUND B2 (07.09.2026): HIER STAND „Win %".
               js/win-rate-konvention.js reserviert diesen Namen fuer die
               MATCHPUNKTE-Konvention (3S+U)/(3·Matches) — so nennt
               Limitless diese Spalte, und so hat es der Betreiber am
               05.09.2026 angeordnet. Gerechnet wird hier aber
               win_rate_numeric aus data/limitless_online_decks.csv, und
               das ist S/(S+N+U): nachgewiesen in der Konventionsdatei
               (KONVENTIONEN.mitUnentschieden.beleg — 135 von 136 Zeilen
               auf 0,01 Punkte genau) und nachgerechnet von
               tests/unit/test-win-rate-konventionen-belegt.js.

               Zwei Formeln unter einem Namen sind genau der Fehler,
               gegen den die Konventionsdatei geschrieben wurde. Der Name
               kommt deshalb jetzt AUS dem Modul (kurz()), nicht aus einer
               Abschrift: wird er dort umbenannt, wandert die Aenderung
               mit. Dass „Win %" hier NICHT gemeint ist, steht dabei —
               sonst sucht der Leser den Unterschied zwischen zwei
               Reitern und findet ihn nicht. */
            const WK = (typeof window !== 'undefined') ? window.WinRateKonvention : null;
            /* KEIN ABGESCHRIEBENER NAME. Faellt das Modul aus, steht die
               FORMEL da — sie ist kein vierter Name und nie falsch. */
            /* DA-47 (05.10.2026, Entscheidung Hausi „Rechnung angleichen"):
               die Kachel zeigt jetzt S/(S+N) aus der Bilanz derselben Zeile —
               dieselbe Zahl wie Tier-Karte und Heatmap. */
            const kurzName = cmaQuotenName('ohneUnentschieden');
            const kurzFormel = (WK && WK.hol('ohneUnentschieden') && WK.hol('ohneUnentschieden').formel)
                || 'W / (W + L)';
            const winProzentName = (WK && WK.kurz('matchpunkte')) || 'Win %';
            const winProzentFormel = (WK && WK.hol('matchpunkte') && WK.hol('matchpunkte').formel)
                || '(3S + U) / (3 · Matches)';
            return de
                ? `${kurzName} = ${kurzFormel}: Wins ÷ entschiedene Matches, Ties `
                  + `zählen nicht mit. NICHT „${winProzentName}“ — `
                  + `so heißt bei Limitless die Matchpunkte-Konvention ${winProzentFormel}, `
                  + `und die wird hier nicht gerechnet. ${nenner} Quelle: data/limitless_online_decks.csv, `
                  + `Spalten wins und losses. Zeitraum: Gesamtstand des letzten Scraper-Laufs — `
                  + `die Datei führt kein Turnierdatum, das Datenfenster „Daten ab“ wirkt hier nicht.`
                : `${kurzName} = ${kurzFormel}: wins ÷ decided games, ties left out. `
                  + `NOT “${winProzentName}” — that is the label Limitless `
                  + `uses for the match-points convention ${winProzentFormel}, which is not what is `
                  + `computed here. ${nenner} Source: data/limitless_online_decks.csv, `
                  + `columns wins and losses. Period: cumulative for the latest scraper run — `
                  + `the file carries no tournament date, so the “data from” window does not apply here.`;
        }

        /**
         * Der Schnitt der Kachel "Matchup vs Top 20" — Text UND Nenner
         * aus EINEM Durchgang durch dieselben Zeilen.
         *
         * Bis zum 07.09.2026 stand diese Rechnung mitten in
         * loadCurrentMetaDeckData(). Sie war von aussen nicht aufrufbar,
         * und die beiden Nenner, die darunter angezeigt werden, hingen an
         * zwei losen Variablen (Mutationen M1/M2: vertauscht ergab das
         * "Nenner: 20 Matches" neben "47,05 % (20 MU)", ohne dass eine
         * Zusicherung fiel).
         *
         * @param {Array}  deckStats    Zeilen aus data/limitless_online_decks.csv
         * @param {Array}  matchupData  Zeilen aus data/limitless_online_decks_matchups.csv
         * @param {string} cleanArch    Deckname, durch matchKey normalisiert
         * @param {Function} matchKey   derselbe Normalisierer wie oben
         * @returns {{text: string, paarungen: number, partien: number,
         *            spiegelPartien: number}}
         */
        function _cmTop20Schnitt(deckStats, matchupData, cleanArch, matchKey) {
            const leer = { text: '-', paarungen: 0, partien: 0, spiegelPartien: 0 };
            const stats = Array.isArray(deckStats) ? deckStats : [];
            const mus = Array.isArray(matchupData) ? matchupData : [];
            if (!stats.length || !mus.length) return leer;

            // Get top 20 decks by rank
            const top20Decks = stats
                .filter(d => d.rank && parseInt(d.rank) <= 20)
                .map(d => d.deck_name);

            // Get matchups against top 20 — use the same set-code-aware
            // matcher we used for the deck-stat lookup above so
            // "Crustle Dri" lines up with matchup-grid rows emitted under
            // the bare "Crustle" key.
            const relevant = mus.filter(m =>
                m.deck_name && matchKey(m.deck_name) === cleanArch &&
                m.opponent && top20Decks.some(deck => deck && deck.toLowerCase() === m.opponent.toLowerCase())
            );
            if (!relevant.length) return leer;

            let partien = 0;
            let siege = 0;
            let spiegelPartien = 0;
            /* BEFUND B3 (07.09.2026): WELCHE URSACHE IST DIE GRÖSSERE?
               Für die Fußnote wird derselbe Satz Paarungen noch zweimal
               gemittelt — geglättet und partiengewichtet, und geglättet
               und ungewichtet (letzteres ist genau das, was ein Leser
               bekommt, der die Zellen der Tabelle im Kopf mittelt).
               Erst diese beiden Zahlen sagen, ob die Abweichung von der
               Glättung oder von der Gewichtung kommt; geraten wurde es
               vorher. Die Glättung kommt aus js/matchup-glaettung.js,
               nicht aus einer zweiten Abschrift. */
            const _G = (typeof window !== 'undefined') ? window.DsGlaettung : null;
            let siegeGeglaettet = 0, summeZellen = 0, zellen = 0;
            let kleinste = null, groesste = null;
            relevant.forEach(m => {
                const games = parseInt(m.total_games) || 0;
                const winRate = parseLocaleNumber(m.win_rate || '0', 0);
                partien += games;
                siege += (games * winRate / 100);
                if (_G && typeof _G.ausEintrag === 'function') {
                    const g = _G.ausEintrag({ record: m.record, total_games: m.total_games,
                        win_rate_numeric: winRate });
                    siegeGeglaettet += (games * g / 100);
                    summeZellen += g;
                    zellen++;
                }
                if (kleinste === null || games < kleinste) kleinste = games;
                if (groesste === null || games > groesste) groesste = games;
                /* Der Spiegel zaehlt mit — und das muss dastehen.
                   Gemessen am 07.09.2026 fuer Mega Excadrill:
                   1.032 der 10.361 Partien sind die Spiegelpaarung
                   (Bilanz 512-512-8, also per Bauart 50,0 %). Ohne sie
                   sind es 19 Paarungen, 9.329 Partien und 46,72 % statt
                   47,05 %. Herausgerechnet wird nichts — der Spiegel ist
                   eine echte Paarung gegen ein Top-20-Deck; verschwiegen
                   wird er auch nicht mehr. */
                if (matchKey(String(m.opponent || '')) === cleanArch) spiegelPartien += games;
            });
            if (!(partien > 0)) return leer;

            /* Der Name `_wr` ist verdrahtet: tests/unit/test-schlussabnahme-30-08.js
               prueft, dass die Zahl durch zahlLokal() geht und nicht durch
               toFixed(2) — sonst stuende im deutschen Text wieder ein Punkt. */
            const _wr = siege / partien * 100;
            const schnitt = (typeof zahlLokal === 'function') ? zahlLokal(_wr, 2) : _wr.toFixed(2);
            return {
                text: `${schnitt} % (${relevant.length} MU)`,
                paarungen: relevant.length,
                partien: partien,
                spiegelPartien: spiegelPartien,
                /* Die drei Zahlen, aus denen die Fußnote ihre Ursachen
                   auseinanderzieht. `zellenMittel` ist null, wenn die
                   Glättung nicht geladen ist — dann sagt die Fußnote
                   nichts über einen Vergleich, den sie nicht rechnen
                   kann. */
                wert: _wr,
                geglaettetGewichtet: zellen ? (siegeGeglaettet / partien * 100) : null,
                zellenMittel: zellen ? (summeZellen / zellen) : null,
                kleinstePaarung: kleinste,
                groesstePaarung: groesste,
            };
        }

        /**
         * Der Fussnotentext der Kachel "Matchup vs Top 20".
         *
         * @param {{paarungen: number, partien: number, spiegelPartien: number}} s
         *        genau das Ergebnis von _cmTop20Schnitt() — EIN Wert, damit
         *        Kachel und Nenner nicht auseinanderlaufen koennen.
         *        `paarungen` ist die Zahl in "(N MU)", `partien` die Summe
         *        total_games dieser Paarungen, also der Nenner des
         *        gewichteten Schnitts.
         */
        function _cmMatchupFussnote(s) {
            const de = (typeof getLang === 'function') && getLang() === 'de';
            const paarungen = (s && s.paarungen) || 0;
            const partien = (s && s.partien) || 0;
            const spiegel = (s && s.spiegelPartien) || 0;
            const zahl = (x) => (typeof zahlLokal === 'function')
                ? zahlLokal(x, 0) : String(Math.round(x));
            if (!(partien > 0)) {
                return de
                    ? 'Kein Matchup dieses Decks gegen die Ränge 1–20 in '
                      + 'data/limitless_online_decks_matchups.csv — deshalb steht hier ein Strich.'
                    : 'No pairing of this deck against ranks 1–20 in '
                      + 'data/limitless_online_decks_matchups.csv — hence the dash.';
            }
            /* Der Spiegel steckt mit drin. Er ist per Bauart 50 % und
               zieht den Schnitt zur Mitte; wie stark, sagt seine
               Partienzahl. Ungesagt war das eine Auslassung. */
            const spiegelSatz = spiegel > 0
                ? (de
                    ? ` Das Mirror-Matchup zählt mit: ${zahl(spiegel)} der ${zahl(partien)} Matches. `
                      + `Sie liegt per Bauart bei 50 % und zieht den Schnitt entsprechend zur Mitte.`
                    : ` The mirror is included: ${zahl(spiegel)} of the ${zahl(partien)} games. `
                      + `By construction it sits at 50 % and pulls the average towards the middle.`)
                : (de
                    ? ' Ein Mirror-Matchup ist nicht dabei.'
                    : ' No mirror pairing is included.');
            /* BEFUND B6 (07.09.2026): ZWEI RECHENWEGE IN EINER ANSICHT.
               Dieser Schnitt ist ROH — er mittelt die Spalte win_rate
               der Datei, partiengewichtet. Die Matchup-Tabelle der
               Archetyp-Karte im selben Reiter zeigt fuer dieselben
               Paarungen GEGLAETTETE Werte: js/matchup-glaettung.js legt
               je Paarung K/2 Pseudo-Siege und K/2 Pseudo-Niederlagen
               dazu (Beta-Binomial), damit aus einem 3-0 nicht "100 %"
               wird. Ein Leser, der die Zellen im Kopf mittelt, kommt
               deshalb NICHT auf die Zahl in dieser Kachel — und nichts
               sagte ihm, warum.

               NACHTRAG, BEFUND B3 (07.09.2026): DIE FUSSNOTE NANNTE DIE
               KLEINERE URSACHE.
               Sie schob den ganzen Unterschied auf die Glaettung. Es
               sind aber ZWEI Unterschiede, und bei den Decks mit Daten
               ist der zweite der groessere:

                 1. geglaettet statt roh (Beta-Binomial, K = 20)
                 2. UNGEWICHTET statt partiengewichtet — dieser Schnitt
                    wiegt jede Paarung nach ihren Partien, ein Mittel
                    ueber die Zellen zaehlt jede gleich.

               NACHGERECHNET am 07.09.2026 an
               data/limitless_online_decks_matchups.csv (alle 100 Decks
               mit Top-20-Paarungen, Zellenwerte aus DsGlaettung):

                 Dragapult     53,23 % Kachel gegen 53,80 % Zellenmittel
                               Glaettung -0,13, Gewichtung +0,70
                 Festival Lead 51,01 % gegen 54,45 %
                               Glaettung -0,22, Gewichtung +3,66
                 Ränge 1-20    Median |Glaettung| 0,15, |Gewichtung| 0,92;
                               die Gewichtung ist bei 16 der 20 Decks
                               die groessere Ursache.
                 alle 100      Median |Glaettung| 1,77, |Gewichtung| 0,71 —
                               bei duennen Decks dreht sich das um.

               Weil es sich dreht, behauptet die Fussnote nichts mehr
               pauschal: sie RECHNET beide Beitraege fuer das gerade
               gezeigte Deck aus und nennt den groesseren. Die Zahlen
               kommen aus _cmTop20Schnitt(), also aus denselben Zeilen,
               die auch die Kachel traegt.

               Geglaettet wird in der Kachel weiterhin bewusst nicht:
               dieser Schnitt ruht auf der SUMME der Partien aller
               Paarungen, nicht auf einer einzelnen duennen Zelle.

               K kommt aus dem Modul, nicht aus einer Abschrift — steht
               es dort eines Tages auf 30, wandert die Zahl mit. */
            const G = (typeof window !== 'undefined') ? window.DsGlaettung : null;
            const kWert = (G && typeof G.K === 'number') ? G.K : null;
            const zahl2 = (x) => (typeof zahlLokal === 'function')
                ? zahlLokal(x, 2) : Number(x).toFixed(2);
            /* Vorzeichen ausgeschrieben: "-0,13" und "+0,70" addieren
               sich auf die genannte Gesamtabweichung, "0,13 und 0,70"
               taeten es nicht. */
            const pp = (x) => (x >= 0 ? '+' : '\u2212') + zahl2(Math.abs(x));
            const zellenMittel = (s && typeof s.zellenMittel === 'number') ? s.zellenMittel : null;
            const wert = (s && typeof s.wert === 'number') ? s.wert : null;
            const gg = (s && typeof s.geglaettetGewichtet === 'number') ? s.geglaettetGewichtet : null;
            let glaettungSatz;
            if (kWert && zellenMittel !== null && wert !== null && gg !== null) {
                /* Zwei Schritte auf einem Weg, in dieser Reihenfolge:
                   erst glaetten (Gewichtung bleibt), dann die Gewichtung
                   weglassen. Beide Beitraege addieren sich exakt auf die
                   Gesamtabweichung. */
                const dGlaettung = gg - wert;
                const dGewichtung = zellenMittel - gg;
                const gewichtungGroesser = Math.abs(dGewichtung) > Math.abs(dGlaettung);
                const spannePaarungen = (s.kleinstePaarung != null && s.groesstePaarung != null)
                    ? (de
                        ? ` Die Matchups sind hier ${zahl(s.kleinstePaarung)} bis `
                          + `${zahl(s.groesstePaarung)} Matches groß.`
                        : ` Pairings here range from ${zahl(s.kleinstePaarung)} to `
                          + `${zahl(s.groesstePaarung)} games.`)
                    : '';
                const ursache = de
                    ? (gewichtungGroesser
                        ? ` Der größere Teil kommt also von der GEWICHTUNG, nicht von der `
                          + `Glättung: hier wiegt jedes Matchup nach seinen Matches, im `
                          + `Zellenmittel zählt jede gleich.${spannePaarungen}`
                        : ` Der größere Teil kommt hier von der GLÄTTUNG: bei so dünnen `
                          + `Matchups zieht der Prior die Zellen sichtbar zur Mitte.`
                          + `${spannePaarungen}`)
                    : (gewichtungGroesser
                        ? ` So the larger part comes from the WEIGHTING, not from the `
                          + `smoothing: here every pairing counts by its games, in a cell `
                          + `average every pairing counts the same.${spannePaarungen}`
                        : ` The larger part here comes from the SMOOTHING: with pairings this `
                          + `thin the prior visibly pulls the cells towards the middle.`
                          + `${spannePaarungen}`);
                glaettungSatz = (de
                    ? ` Dieser Schnitt ist ROH (Spalte win_rate) und PARTIENGEWICHTET. Die `
                      + `Matchup-Tabelle der Archetyp-Karte darüber zeigt dieselben Matchups `
                      + `GEGLÄTTET (js/matchup-glaettung.js, Beta-Binomial mit K = ${zahl(kWert)}); `
                      + `ein einfaches Mittel über jene Zellen ergibt ${zahl2(zellenMittel)} % `
                      + `statt ${zahl2(wert)} %. Davon ${pp(dGlaettung)} Punkte durch die `
                      + `Glättung und ${pp(dGewichtung)} Punkte dadurch, dass ein Zellenmittel `
                      + `ungewichtet ist.`
                    : ` This average is RAW (column win_rate) and GAME-WEIGHTED. The matchup `
                      + `table of the archetype card above shows the same pairings SMOOTHED `
                      + `(js/matchup-glaettung.js, beta-binomial with K = ${zahl(kWert)}); a plain `
                      + `mean over those cells gives ${zahl2(zellenMittel)} % instead of `
                      + `${zahl2(wert)} %. Of that, ${pp(dGlaettung)} points come from the `
                      + `smoothing and ${pp(dGewichtung)} points from a cell mean being `
                      + `unweighted.`) + ursache;
            } else if (kWert) {
                glaettungSatz = de
                    ? ` Dieser Schnitt ist ROH (Spalte win_rate) und PARTIENGEWICHTET. Die `
                      + `Matchup-Tabelle der Archetyp-Karte darüber zeigt dieselben Matchups `
                      + `GEGLÄTTET (js/matchup-glaettung.js, Beta-Binomial mit K = ${zahl(kWert)}) `
                      + `und ungewichtet nebeneinander; ein Mittel über jene Zellen ergibt `
                      + `deshalb nicht diese Zahl.`
                    : ` This average is RAW (column win_rate) and GAME-WEIGHTED. The matchup `
                      + `table of the archetype card above shows the same pairings SMOOTHED `
                      + `(js/matchup-glaettung.js, beta-binomial with K = ${zahl(kWert)}) and `
                      + `unweighted, so averaging those cells does not reproduce this figure.`;
            } else {
                glaettungSatz = de
                    ? ' Dieser Schnitt ist ROH (Spalte win_rate) und PARTIENGEWICHTET.'
                    : ' This average is RAW (column win_rate) and GAME-WEIGHTED.';
            }
            return (de
                ? `Matchgewichteter Schnitt über ${zahl(paarungen)} Matchups gegen die Ränge 1–20. `
                  + `Nenner: ${zahl(partien)} Matches (Summe total_games dieser Matchups). `
                  + `Quelle: data/limitless_online_decks_matchups.csv (win_rate, total_games); `
                  + `die Ränge aus data/limitless_online_decks.csv (Spalte rank). `
                  + `Zeitraum: Gesamtstand des letzten Scraper-Laufs, nicht nach Datum eingegrenzt.`
                : `Game-weighted average over ${zahl(paarungen)} pairings against ranks 1–20. `
                  + `Denominator: ${zahl(partien)} games (sum of total_games for those pairings). `
                  + `Source: data/limitless_online_decks_matchups.csv (win_rate, total_games); `
                  + `ranks from data/limitless_online_decks.csv (column rank). `
                  + `Period: cumulative for the latest scraper run, not narrowed by date.`)
                + glaettungSatz + spiegelSatz;
        }

        // Load deck data with format filtering
        /* UI-81 (03.10.2026, Tiefenanalyse F-10): Der Tieflink
           #current-analysis?deck=… wurde gelesen, aber nie geschrieben —
           nach einem Deckwechsel im Auswahlfeld stand weiter das alte Deck
           in der Adresse, Neuladen und Teilen zeigten das FALSCHE Deck.
           replaceState loest kein hashchange aus (keine Schleife mit
           applyHash) und legt keinen neuen Verlaufseintrag an. */
        function _deckInAdresse(archetype, loc, hist) {
            loc = loc || window.location; hist = hist || window.history;
            const hash = String(loc.hash || '');
            if (!/^#current-analysis(\?|$)/.test(hash)) return null;
            const ziel = archetype
                ? '#current-analysis?deck=' + encodeURIComponent(archetype)
                : '#current-analysis';
            if (hash === ziel) return ziel;
            try { hist.replaceState(hist.state, '', ziel); } catch (e) { return null; }
            return ziel;
        }
        window._deckInAdresse = _deckInAdresse;

        /* UI-109 (05.10.2026): #current-analysis?deck=X im offenen Tab (ohne
           Neuladen) setzte nur den Wunsch — eingeloest wurde er nur beim
           ersten Aufbau der Auswahl. Gemessen 04.10.: Auswahl leer, Ansicht
           776 px; nach Neuladen Dragapult. Steht die Auswahl schon, waehlt
           diese Funktion das Deck sofort. */
        function pendingDeckEinloesen(doc) {
            doc = doc || document;
            const wunsch = String(window.pendingCurrentMetaDeckSelection || '').trim();
            if (!wunsch) return false;
            const select = doc.getElementById('currentMetaDeckSelect');
            if (!select || !select.options || select.options.length < 2) return false;
            const opt = Array.from(select.options).find(o => o.value && o.value.toLowerCase() === wunsch.toLowerCase());
            if (!opt) return false;
            window.pendingCurrentMetaDeckSelection = null;
            window.currentMetaArchetype = opt.value;
            if (select.value !== opt.value) {
                select.value = opt.value;
                if (typeof syncSearchableSelectDisplay === 'function') {
                    try { syncSearchableSelectDisplay(select); } catch (_e) { /* Anzeige nachrangig */ }
                }
                loadCurrentMetaDeckData(opt.value);
            }
            return true;
        }
        window.pendingDeckEinloesen = pendingDeckEinloesen;

        async function loadCurrentMetaDeckData(archetype) {
            _deckInAdresse(archetype);
            if (currentMetaFormatFilter === 'play') if (typeof cmDecklistenBrueckeLaden === 'function') await cmDecklistenBrueckeLaden();  /* FE-79 */
            // First user interaction with this tab — hide the empty-state guidance
            // shown by default. The empty state stays in the DOM so it can flash
            // back if the deck-select is reset to "" (handled below at the
            // empty-archetype guard).
            const emptyState = document.getElementById('currentAnalysisEmptyState');
            if (emptyState) emptyState.classList.add('d-none');
            /* UI-117 (Abfragerunde 06.10.2026): die Filter erscheinen erst nach
               der Deckwahl (css/meta-card-analysis.css, .cm-nach-wahl). */
            const _tab = document.getElementById('current-analysis');
            if (_tab) {
                if (archetype) _tab.setAttribute('data-cm-gewaehlt', '');
                else _tab.removeAttribute('data-cm-gewaehlt');
            }

            // The archetype card sits right under the dropdown: after
            // arriving here from a tier-list click, the first thing you
            // want confirmed is that you landed on the right deck. Tiles
            // only — the matchups ARE the rest of this tab.
            const arcHost = document.getElementById('currentMetaArchetypeCard');
            if (arcHost) {
                if (archetype && typeof window.renderArchetypeCardInto === 'function') {
                    arcHost.classList.remove('d-none');
                    window.renderArchetypeCardInto(arcHost, archetype).catch(() => {
                        arcHost.classList.add('d-none');
                    });
                } else {
                    arcHost.classList.add('d-none');
                }
            }

            if (!archetype) {
                if (emptyState) emptyState.classList.remove('d-none');
                // Also hide the Quick Reference panel when the user clears
                // the selection — without this the panel sticks around
                // showing the previous archetype's lists.
                if (typeof renderCurrentMetaQuickRef === 'function') {
                    renderCurrentMetaQuickRef('').catch(() => {});
                }
                return;
            }

            // CRITICAL: Use different data sources based on filter to ensure correct numbers:
            // - 'play' (Major Tournament Decks): tournament_cards_data_cards.csv (Top 256 only, ~31 cards for Alakazam)
            // - 'live' (Limitless Decks): current_meta_card_data.csv with Meta Live rows (~47 cards)
            // - 'all': current_meta_card_data.csv with all rows (~85 cards)

            let data = null;
            let needsAggregation = false;
            
            if (currentMetaFormatFilter === 'play') {
                // Use Major Tournament data (Top 256 only), filtered to current meta period
                if (!window.currentMetaTournamentCardsData) {
                    showToast('Lade Major-Tournament-Kartendaten...', 'info');
                    const rawTournament = await loadCSV('tournament_cards_data_cards.csv', { latestChunkOnly: true });
                    window.currentMetaTournamentCardsDataRaw = rawTournament;
                    window.currentMetaTournamentCardsData = filterTournamentRowsByMetaDate(rawTournament);
                }
                data = window.currentMetaTournamentCardsData;
                // Apply user-selected data-window cutoff on top of the
                // meta-period filter — narrows the Card Analysis tables
                // to rows on or after the chosen date.
                if (currentMetaDateFrom && Array.isArray(data) && data.length > 0) {
                    const beforeN = data.length;
                    data = filterRowsByDateFrom(data, currentMetaDateFrom);
                    if (typeof devLog === 'function') {
                        devLog(`[Current Meta][DateWindow] Major rows ${beforeN} → ${data.length} (cutoff ${currentMetaDateFrom})`);
                    }
                }
                needsAggregation = true;
            } else {
                // Use current meta (Limitless) data with optional format filtering.
                // When a data-window date is active, swap to the dated-
                // aggregate path: the pre-aggregated current_meta_card_data.csv
                // has no per-row dates, so the only way to make the filter
                // actually narrow the All / Limitless view is to re-aggregate
                // online_tournament_dated_cards.csv at runtime.
                if (currentMetaDateFrom) {
                    const dated = await _getCurrentMetaDatedAggregate();
                    if (dated && dated.length > 0) {
                        data = dated;
                        if (typeof devLog === 'function') {
                            devLog(`[Current Meta][DateWindow] Limitless view → dated aggregate (${dated.length} rows, cutoff ${currentMetaDateFrom})`);
                        }
                    } else {
                        // Fallback: dated source unavailable, keep aggregate.
                        data = window.currentMetaAnalysisData;
                    }
                } else {
                    data = window.currentMetaAnalysisData;
                }
                needsAggregation = false;
            }
            
            if (!data) {
                console.error('[loadCurrentMetaDeckData] No data available for filter:', currentMetaFormatFilter);
                clearCurrentMetaDeckView();
                return;
            }
            
            window.currentMetaArchetype = archetype;

            // Quick Reference Lists (Feature B) — fire-and-forget so
            // the heavy data loads (per-decklist CSV via the consistency
            // builder + online dated_cards CSV) happen in parallel with
            // the main deck-view aggregation below. Each panel renders
            // its own loading state and resolves independently.
            if (typeof renderCurrentMetaQuickRef === 'function') {
                renderCurrentMetaQuickRef(archetype).catch(err => {
                    console.warn('[Current Meta] QuickRef render failed:', err);
                });
            }

            // Check if we have a saved deck for this archetype
            const savedDeck = localStorage.getItem('currentMetaDeck');
            if (savedDeck) {
                try {
                    const parsed = JSON.parse(savedDeck);
                    if (parsed.archetype !== archetype) {
                        // Different archetype - CLEAR old deck
                        window.currentMetaDeck = {};
                        window.currentMetaDeckOrder = [];
                        saveCurrentMetaDeck();
                    }
                } catch (e) {
                    console.error('[loadCurrentMetaDeckData] Error reading saved deck:', e);
                }
            }
            
            // Filter by archetype. When a Cooking-mode fusion partner is
            // set, partition the rows into primary / secondary buckets so
            // _fuseArchetypeRows can pool them into one virtual archetype
            // downstream. Same-archetype-twice was already blocked at the
            // onchange handler, but we double-check here so a stale state
            // can't crash the merge. Also gated on Cooking view-mode: a
            // saved fusion from a previous session shouldn't silently
            // alter the Quick-Overview card list when the user can't see
            // the partner dropdown to disable it.
            const secondaryArchRaw = String(window.currentMetaArchetypeSecondary || '').trim();
            const cmViewMode = (document.getElementById('current-analysis') || {}).getAttribute
                ? document.getElementById('current-analysis').getAttribute('data-cm-view')
                : null;
            const isCookingMode = cmViewMode === 'deepDive';
            const fusionActive = isCookingMode && !!secondaryArchRaw && secondaryArchRaw.toLowerCase() !== archetype.toLowerCase();
            const normalizedTarget = normalizeCurrentMetaArchetypeKey(archetype);
            const normalizedFusion = fusionActive ? normalizeCurrentMetaArchetypeKey(secondaryArchRaw) : null;

            const matchesArch = (rowArchetype, targetRaw, targetNorm) => {
                if (!rowArchetype) return false;
                if (rowArchetype.toLowerCase() === targetRaw.toLowerCase()) return true;
                const normalizedRow = normalizeCurrentMetaArchetypeKey(rowArchetype);
                return normalizedRow && normalizedRow === targetNorm;
            };

            let primaryRows = [];
            let secondaryRows = [];
            data.forEach(row => {
                const rowArchetype = currentMetaFormatFilter === 'play'
                    ? normalizeCurrentMetaTournamentArchetypeName(row.archetype)
                    : String(row.archetype || '').trim();
                if (matchesArch(rowArchetype, archetype, normalizedTarget)) {
                    primaryRows.push(row);
                } else if (fusionActive && matchesArch(rowArchetype, secondaryArchRaw, normalizedFusion)) {
                    secondaryRows.push(row);
                }
            });

            // Apply format filter only when using current_meta data with 'live' or 'all'
            // (tournament_cards_data is already filtered to Top 256, should NOT be filtered further by meta)
            if (currentMetaFormatFilter === 'live' && !needsAggregation) {
                // 'Meta Live (Dated)' gehoert dazu. Der strikte Vergleich
                // auf 'Meta Live' liess genau die Zeilen fallen, die
                // _fuseArchetypeRows fuer ein gesetztes Datenfenster
                // erzeugt (siehe die Zuweisung meta: 'Meta Live (Dated)'
                // weiter oben) — der Filter "live" war damit leer,
                // sobald ein Datumsfenster aktiv war, und die Oberflaeche
                // sagte "No data found" statt "keine Zeilen im Fenster".
                const istLive = (row) => {
                    const m = String((row && row.meta) || '');
                    return m === 'Meta Live' || m.startsWith('Meta Live');
                };
                primaryRows = primaryRows.filter(istLive);
                secondaryRows = secondaryRows.filter(istLive);
            }

            // Combining primary + secondary is deferred to the setTimeout
            // block below. Order matters for the 'All' filter: each
            // archetype needs its own mergeOnlineMajorAdditive pass against
            // tournament_cards_data BEFORE we collapse the two pools into
            // one virtual archetype — otherwise the fusion totals miss the
            // Major slice entirely (user-reported: 20 Limitless + 1 Major
            // Ursaluna × 20 Limitless + 11 Major Lucario should fuse to a
            // 21+31=52-deck pool, but skipping the per-archetype Major
            // merge gave us 20+20=40 at best, or 12+20=32 with stale rows).
            let deckCards;

            if (primaryRows.length === 0 && (!fusionActive || secondaryRows.length === 0)) {
                showToast(t('toast.noDataForFilter').replace('{n}', archetype).replace('{f}', currentMetaFormatFilter), 'warning');
                clearCurrentMetaDeckView();
                return;
            }

            // Pre-load tournament_cards_data when the user is on the
            // 'Online + Major' filter — the additive merge inside the
            // setTimeout block needs it synchronously, and pre-loading
            // here keeps the merge logic simple. Cached after first load.
            if (currentMetaFormatFilter === 'all' && !window.currentMetaTournamentCardsData) {
                try {
                    const rawTournament = await loadCSV('tournament_cards_data_cards.csv', { latestChunkOnly: true });
                    if (rawTournament && rawTournament.length) {
                        window.currentMetaTournamentCardsDataRaw = rawTournament;
                        // Diese Zuweisung ging bis 21.08.2026 ungefiltert
                        // durch — an allen anderen Stellen laeuft dieselbe
                        // Liste durch die Datumsgrenze. Der Filter "Alle"
                        // konnte damit Turniere von VOR dem Formatstart
                        // einrechnen, waehrend "Nur Major" sie wegliess.
                        window.currentMetaTournamentCardsData =
                            filterTournamentRowsByMetaDate(rawTournament);
                    }
                } catch (e) {
                    devLog('[Current Meta] Could not load tournament data for Online+Major merge:', e);
                }
            }

            // Show loading indicator for aggregation work
            const _earlyTotalRowEstimate = primaryRows.length + secondaryRows.length;
            if (needsAggregation && _earlyTotalRowEstimate > 100) {
                showToast(t('toast.processingCards').replace('{n}', _earlyTotalRowEstimate), 'info');
            }

            // Use setTimeout to allow UI to update and prevent complete freezing
            setTimeout(() => {
                // Tournament cards data stores one row per tournament per card print,
                // so stats must be aggregated before deduplication (like Past Meta).
                // Current meta data is already pre-aggregated — skip aggregation for that.
                //
                // Stale-spelling dedup: append-mode preserves rows from past
                // scrape runs even when the canonical archetype name changed
                // mid-stream (e.g. "Cynthia Garchomp Ex" → "Cynthia's Garchomp").
                // After canonicalizeArchetype() collapses both spellings, the
                // same (archetype, card, meta, print) appears multiple times
                // with overlapping per-source totals — which would inflate
                // deck_count when subsequently summed downstream. Keep only
                // the latest row per dedup-key — CSV row order = scrape recency.
                // Applied to primary AND secondary archetype buckets so the
                // fusion path doesn't pick up stale rows downstream.
                const _staleSpellingDedup = (rows) => {
                    if (!rows || rows.length === 0) return rows;
                    const latestRowMap = new Map();
                    rows.forEach(row => {
                        const key = `${row.archetype}|||${row.card_name || ''}|||${row.meta || ''}|||${row.set_code || ''}|${row.set_number || ''}`;
                        latestRowMap.set(key, row);
                    });
                    if (latestRowMap.size < rows.length) {
                        devLog(`[Current Meta] Stale-spelling dedup: ${rows.length} → ${latestRowMap.size} rows`);
                    }
                    return Array.from(latestRowMap.values());
                };
                if (!needsAggregation) {
                    primaryRows = _staleSpellingDedup(primaryRows);
                    if (fusionActive) secondaryRows = _staleSpellingDedup(secondaryRows);
                }

                // Preserve raw per-tournament rows for Recency scoring in
                // Consistency builder. For fusion, we hand it the union so
                // the scorer sees every original row across both archetypes.
                window.currentMetaRawDeckCards = fusionActive
                    ? primaryRows.concat(secondaryRows)
                    : primaryRows.slice();

                // Per-archetype enrichment BEFORE fusion combines pools. The
                // 'play' path's date-weighted aggregation and the 'all' path's
                // Online+Major additive merge both need the source archetype
                // name to scope their tournament-row lookups, so they only
                // work when applied per archetype rather than to the merged
                // pool. After this pass each archetype's rows already reflect
                // its full Limitless + Major pool; _fuseArchetypeRows then
                // simply pools the two combined sets.
                if (needsAggregation && !fusionActive) {
                    // 'play' filter currently only supports the single-archetype
                    // path — the fusion case bypasses date-weighted aggregation
                    // (documented limitation in PR #145).
                    if (primaryRows.length > 0) primaryRows = aggregateCardStatsByDate(primaryRows);
                } else if (currentMetaFormatFilter === 'all') {
                    // 'Online + Major' filter: combine Meta Live (Online) rows
                    // with the cumulative Major snapshot from tournament_cards_data
                    // additively. Online_count + Major_count over Online_total +
                    // Major_total. tournament_cards_data is the proper Major
                    // source because the Meta Play! rows in
                    // current_meta_card_data.csv are structurally sparse
                    // (Limitless deck-list parser drops most cards). For fusion
                    // we run this merge twice — once per archetype — so each
                    // pool reflects its own Limitless + Major spread before
                    // they pool together.
                    const tournamentRows = window.currentMetaTournamentCardsData || [];
                    if (tournamentRows.length > 0) {
                        if (primaryRows.length > 0) {
                            primaryRows = mergeOnlineMajorAdditive(primaryRows, tournamentRows, archetype);
                        }
                        if (fusionActive && secondaryRows.length > 0) {
                            secondaryRows = mergeOnlineMajorAdditive(secondaryRows, tournamentRows, secondaryArchRaw);
                        }
                    }
                }

                // Combine archetypes (or pass through when single-archetype).
                if (fusionActive && secondaryRows.length > 0) {
                    deckCards = _fuseArchetypeRows(primaryRows, secondaryRows);
                    devLog(`[Current Meta][Fusion] ${archetype} (${primaryRows.length} rows) × ${secondaryArchRaw} (${secondaryRows.length} rows) → ${deckCards.length} merged cards`);
                } else {
                    deckCards = primaryRows;
                }

                // Deduplicate only after statistics have been merged across tournaments/prints.
                deckCards = deduplicateCards(deckCards);
            
                window.currentCurrentMetaDeckCards = deckCards;
                
                // Kartenzahl der Kachel.
                //
                // Frueher stand hier die Summe der max_count-Werte. Die
                // beschreibt kein Deck: Mega Excadrill meldete 101 Karten,
                // N's Zoroark 106, Toucannon 183 — bei 60 erlaubten. Der
                // damalige Kommentar begruendete das mit Gleichlauf zur
                // Filteransicht; die rechnete denselben Fehler, also war
                // beides gleich falsch. Jetzt rechnen beide ueber
                // mittlereDeckGroesse() die Summe der ungerundeten
                // Mittelwerte, und die ergibt je Archetyp 60.
                const uniqueCards = deckCards.length;
                const deckGroesse = (typeof mittlereDeckGroesse === 'function')
                    ? mittlereDeckGroesse(deckCards)
                    : { groesse: 0, basis: 'unbekannt' };
                const totalCardsInDeck = deckGroesse.basis === 'unbekannt'
                    ? '–' : Math.round(deckGroesse.groesse);
                
                // Get winrate from deck stats
                let winrate = '-';
                const deckStats = window.currentMetaDeckStats || [];
                // Use normalizeArchetypeForMatch (set-code aware) instead
                // of stripExSuffix here — current_meta_card_data.csv carries
                // names like "Crustle Dri" and "Eelektrik Blk" that won't
                // resolve to limitless_online_decks.csv's bare "Crustle" /
                // "Eelektrik" with just-Ex stripping. Falls back to the
                // older stripExSuffix path when the helper isn't loaded.
                const matchKey = (window.normalizeArchetypeForMatch || stripExSuffix);
                const cleanArch = matchKey(archetype);
                const deckStatEntry = deckStats.find(d => d.deck_name && matchKey(d.deck_name) === cleanArch);
                /* BEFUND (Schlussabnahme 30.08.2026): hier stand die
                   ROHSPALTE `win_rate` ("54.05%") — mit Punkt. Die
                   Datei fuehrt daneben `win_rate_numeric` ("54,05"),
                   genau fuer diesen Fall. Auf demselben Bildschirm
                   stand die Kachel darueber auf "54,0 %". */
                // DA-47: S/(S+N) aus der Bilanz, wenn sie da ist.
                const _s = deckStatEntry ? parseInt(deckStatEntry.wins, 10) : NaN;
                const _n = deckStatEntry ? parseInt(deckStatEntry.losses, 10) : NaN;
                if (Number.isFinite(_s) && Number.isFinite(_n) && (_s + _n) > 0) {
                    const zahl = _s / (_s + _n) * 100;
                    winrate = (typeof zahlLokal === 'function' ? zahlLokal(zahl, 2) : zahl.toFixed(2)) + ' %';
                } else if (deckStatEntry && (deckStatEntry.win_rate_numeric || deckStatEntry.win_rate)) {
                    const roh = deckStatEntry.win_rate_numeric || deckStatEntry.win_rate;
                    const zahl = (typeof parseLocaleNumber === 'function')
                        ? parseLocaleNumber(roh, NaN) : parseFloat(String(roh).replace(',', '.'));
                    winrate = Number.isFinite(zahl)
                        ? (typeof zahlLokal === 'function' ? zahlLokal(zahl, 2) : zahl.toFixed(2)) + ' %'
                        : String(deckStatEntry.win_rate);
                }
                
                /* Kachel und Fussnote kommen aus EINEM Aufruf.
                   MUTATIONEN M1/M2 (Abnahme 07.09.2026): `_muPaarungen`
                   und `_muPartien` waren an nichts gebunden. Vertauscht
                   man sie, steht neben "47,05 % (20 MU)" die Zeile
                   "Nenner: 20 Matches" — und keine Zusicherung fiel um,
                   weil die Rechnung tief in dieser Ladefunktion sass und
                   nirgends ausgefuehrt werden konnte. Jetzt ist sie eine
                   eigene Funktion, die Text UND Nenner aus denselben
                   Zeilen liefert. */
                const _top20 = _cmTop20Schnitt(deckStats, window.currentMetaMatchupData || [],
                    cleanArch, matchKey);
                const matchupVsTop20 = _top20.text;

                // Update stats
                updateDeckStatsByIds({
                    currentMetaStatCards: `${uniqueCards} / ${totalCardsInDeck}`,
                    currentMetaStatWinrate: winrate,
                    currentMetaStatMatchup: matchupVsTop20
                }, 'currentMetaStatsSection');

                /* Befund H6: die beiden Quoten trugen keinerlei Erklaerung.
                   Jetzt steht unter jeder, was gezaehlt wurde, wie gross
                   der Nenner ist, aus welcher Datei und welchem Feld die
                   Zahl kommt und welchen Zeitraum sie abdeckt. */
                cmaQuotenNamenImDom();
                _cmKennzahlHinweis('currentMetaStatWinrate', _cmWinrateFussnote(deckStatEntry));
                _cmKennzahlHinweis('currentMetaStatMatchup', _cmMatchupFussnote(_top20));
                
                // Render matchups
                renderCurrentMetaMatchups(archetype);
                /* FE-62 (06.10.2026): die volle, sortierbare Tabelle aller
                   Paarungen (schlechteste oben) — NACH dem alten Fuellweg,
                   weil der den Abschnitt in einigen Faellen versteckt. */
                zeigeCmMatchupTabelle(archetype);

                // Render "Matchups vs Meta Call" — picks up window.MetaCall
                // state if available. Silently hides itself when MetaCall
                // hasn't run yet (user lands on Deck Analysis first).
                try { renderMatchupsVsMetaCall(archetype); }
                catch (e) { console.error('[VsMetaCall] render failed:', e); }
                try { renderUserVsVanillaPanel(archetype); }
                catch (e) { console.error('[UserVsVanilla] render failed:', e); }

                // Render Top 256 tournament breakdown (only visible on Major Tournament filter)
                renderCurrentMetaTop256(archetype);
                
                /* FE-77: Variantenzeile fuer dieses Deck (setzt sich bei einem
                   anderen Deck zurueck) und, falls aktiv, ihre Win-Rate. */
                if (window.DeckVariante) {
                    try { window.DeckVariante.zeichnen(); window.DeckVariante.kopfzahlen(archetype); window.DeckVariante.matchupHinweis(); }
                    catch (e) { console.error('[Variante]', e); }
                }

                // Render cards using current active view (defaults to table when both are hidden)
                applyCurrentMetaFilter();
                
                // DON'T auto-display deck here - let the caller decide
                // (only display when user actively selects archetype from dropdown)
            }, 100);  // Delay to allow UI to update
        }
        
        function clearCurrentMetaDeckView() {
            const _tabLeer = document.getElementById('current-analysis');
            if (_tabLeer) _tabLeer.removeAttribute('data-cm-gewaehlt');
            const _kg = document.getElementById('currentMetaKartenGruende');
            if (_kg) { _kg.hidden = true; _kg.dataset.deck = ''; }
            ['currentMetaArchetypeCard', 'currentMetaStatsSection', 'currentMetaMatchupsSection', 'currentMetaDeckVisual', 'currentMetaDeckTableView', 'currentMetaTop256Section'].forEach(id => {
                const el = document.getElementById(id);
                if (el) el.classList.add('d-none');
            });
            renderNoDeckSelectedState('currentMetaDeckGrid', 'Bitte wähle ein Deck aus dem Dropdown, um die Karten zu laden');
            resetDeckOverviewCounts('currentMetaCardCount', 'currentMetaCardCountSummary', '0 ' + t('cl.cards'), '/ 0 ' + t('cl.total'));
            // Beide Behaelter sind jetzt versteckt; die naechste Anzeige
            // faellt damit auf das Raster zurueck (siehe isTableViewActive
            // in applyCurrentMetaFilter). Der Umschalter muss denselben
            // Zustand tragen, sonst verspricht er nach dem naechsten
            // Deckwechsel das, was schon da ist (Befund B, 30.08.2026).
            document.querySelectorAll('button[onclick*="toggleCurrentMetaDeckGridView"]')
                .forEach(b => window.ansichtsUmschalterBeschriften(b, 'grid'));
        }
        
        // Render "Used in Top 256" breakdown per major tournament for
        // selected archetype. Visible on every Tournament-Format-Filter
        // value (All / Limitless / Major) — the major-tournament
        // breakdown is useful context regardless of the filter the
        // user picked for the deck-cards aggregation.
        async function renderCurrentMetaTop256(archetype) {
            const section = document.getElementById('currentMetaTop256Section');
            const listEl = document.getElementById('currentMetaTop256List');
            if (!section || !listEl) return;
            if (typeof cmDecklistenBrueckeLaden === 'function') await cmDecklistenBrueckeLaden();  /* FE-79 */

            // Load and cache tournament cards data (filtered by meta date)
            if (!window.currentMetaTournamentCardsData) {
                const rawTournament = await loadCSV('tournament_cards_data_cards.csv', { latestChunkOnly: true });
                window.currentMetaTournamentCardsDataRaw = rawTournament;
                window.currentMetaTournamentCardsData = filterTournamentRowsByMetaDate(rawTournament);
            }
            const tourData = window.currentMetaTournamentCardsData || [];

            // Collect deck counts per (tournament, snapshot) for the
            // selected archetype.
            //
            // tournament_cards_data_cards.csv stores ONE row per
            // (tournament_id, archetype-label, card). Two data formats
            // coexist in the historical CSVs:
            //
            //   (A) Single-snapshot format — current scraper output:
            //       one archetype label per tournament (no price tag),
            //       `total_decks_in_archetype` repeated on every row
            //       = the true deck count.
            //       e.g. Lucario Hariyama @ Campinas 2026-05-16:
            //            1 distinct label, total_decks_in_archetype=11
            //            on all 35 card rows → 11 decks.
            //
            //   (B) Multi-snapshot format — older scraper output that
            //       price-tagged each distinct decklist into its own
            //       archetype label ("Cynthia's Garchomp27.91$22.10€"
            //       vs "...33.40$24.89€"). Each snapshot's
            //       total_decks_in_archetype was 1 or 2.
            //
            // Correct count for BOTH formats: sum, across distinct
            // snapshot labels per tournament, of MAX(total_decks_in_
            // archetype) for that snapshot.
            //   - (A): 1 snapshot × 11 = 11.
            //   - (B, 16 distinct snapshots × 1 deck each): 16.
            //
            // The previous logic counted distinct snapshot labels
            // (= 1 in case A, = 16 in case B), which was correct for
            // B but produced "1×" everywhere for the current single-
            // snapshot data the user is seeing today.
            const tourMap = new Map();
            tourData.forEach(row => {
                const rowArchetype = normalizeCurrentMetaTournamentArchetypeName(row.archetype);
                if (!rowArchetype || rowArchetype.toLowerCase() !== archetype.toLowerCase()) return;
                const key = row.tournament_name || String(row.tournament_id);
                const snapshotKey = String(row.archetype || row.deck_id || row.tournament_id || '');
                if (!tourMap.has(key)) {
                    tourMap.set(key, {
                        name: row.tournament_name || key,
                        date: row.tournament_date || '',
                        snapshotDecks: new Map(),  // snapshotKey -> max(total_decks_in_archetype)
                    });
                }
                const entry = tourMap.get(key);
                const decks = parseInt(row.total_decks_in_archetype || '0', 10) || 0;
                const prev = entry.snapshotDecks.get(snapshotKey) || 0;
                if (decks > prev) entry.snapshotDecks.set(snapshotKey, decks);
            });
            // Materialize the count from the snapshot-deck map so existing
            // render code (which expects entry.count) still works.
            tourMap.forEach(entry => {
                entry.count = Array.from(entry.snapshotDecks.values()).reduce((a, b) => a + b, 0);
                // Defensive fallback: if every row had total_decks_in_
                // archetype=0 (shouldn't happen, but old CSVs might),
                // fall back to the legacy distinct-snapshot count so we
                // still render something useful rather than "0×".
                if (entry.count === 0) entry.count = entry.snapshotDecks.size;
            });

            if (tourMap.size === 0) {
                section.classList.add('d-none');
                return;
            }

            // Sort newest first using ordinal-aware date parsing
            const parseDate = s => {
                const d = new Date((s || '').replace(/(\d+)(st|nd|rd|th)/, '$1'));
                return isNaN(d) ? new Date(0) : d;
            };
            const tourList = Array.from(tourMap.values()).sort((a, b) => parseDate(b.date) - parseDate(a.date));

            /* Befund H6 (07.09.2026): die Ueberschrift "Used in Top 256"
               stand ohne jede Angabe da. Was ist die Zahl vor dem Turnier?
               Woher kommt sie? Welchen Zeitraum umfasst die Liste?

               Nachgezaehlt am Code darueber: die Zahl ist die Summe der
               Decklisten dieses Archetyps je Turnier — je Schnappschuss-
               Etikett das Maximum von total_decks_in_archetype, dann
               addiert (die beiden Dateiformate stehen im Kommentar oben).
               Die Liste laeuft ueber genau die Turniere, die
               filterTournamentRowsByMetaDate() im aktuellen Meta-Fenster
               laesst — das Datenfenster "Daten ab" wirkt hier NICHT: es
               greift in loadCurrentMetaDeckData() auf eine oertliche
               Kopie der Zeilen, nicht auf window.currentMetaTournamentCardsData,
               aus der diese Liste liest. Das steht so da, statt einen
               gefilterten Zeitraum zu behaupten. */
            const _de256 = (typeof getLang === 'function') && getLang() === 'de';
            const _summe256 = tourList.reduce((a, x) => a + (x.count || 0), 0);
            /* B1: die Quelle wird geholt, nicht abgeschrieben. Siehe
               _cmTurnierKartenDatei() — "tournament_cards_data_cards.csv"
               ohne Formatsuffix existiert nicht. */
            const _datei256 = await _cmTurnierKartenDatei();
            const _quelle256 = _de256
                ? (_datei256.pfad
                    ? `Quelle: ${_datei256.pfad} — genau die Formatdatei, die der Lader für ${_datei256.format} holt. `
                    : `Quelle: die Turnierkarten-Datei des laufenden Formats. Welche es ist, ließ sich hier nicht auflösen `
                      + `(data/tournament_cards_manifest.json oder data/format_window.json nicht lesbar) — deshalb steht hier kein Dateiname. `)
                : (_datei256.pfad
                    ? `Source: ${_datei256.pfad} — the very format file the loader fetches for ${_datei256.format}. `
                    : `Source: the tournament-cards file of the current format. Which one it is could not be resolved here `
                      + `(data/tournament_cards_manifest.json or data/format_window.json unreadable) — hence no file name. `);
            const _hinweis256 = _de256
                ? `Zahl vor dem Turniernamen = Day-2-Listen dieses Archetyps in diesem Turnier `
                  + `(Summe über die Schnappschuss-Etikette, Spalte total_decks_in_archetype). `
                  + _quelle256
                  + `Zeitraum: ${tourList.length} ${tourList.length === 1 ? 'Turnier' : 'Turniere'} im aktuellen Meta-Fenster, zusammen ${_summe256} Listen. `
                  + `Das Datenfenster „Daten ab“ wirkt auf diese Liste nicht.`
                : `The number before each event = Day 2 lists of this archetype in that event `
                  + `(sum over snapshot labels, column total_decks_in_archetype). `
                  + _quelle256
                  + `Period: ${tourList.length} ${tourList.length === 1 ? 'event' : 'events'} in the current meta window, ${_summe256} lists in total. `
                  + `The “data from” window does not apply to this list.`;
            /* UI-77 (03.10.2026, Tiefenanalyse N-05): Spaltenname und
               Dateipfad standen sichtbar unter der Liste — Entwicklertext.
               Sichtbar bleibt, was der Leser braucht (was die Zahl ist,
               Zeitraum, Vorbehalt); die Herkunft samt Datei steht weiter
               vollstaendig im Titel/aria-label der Ueberschrift. */
            const _hinweisSichtbar256 = _de256
                ? `Zahl vor dem Turniernamen = Day-2-Listen dieses Archetyps in diesem Turnier. `
                  + `${tourList.length} ${tourList.length === 1 ? 'Turnier' : 'Turniere'} im aktuellen Meta-Fenster, zusammen ${_summe256} Listen. `
                  + `Das Datenfenster „Daten ab“ wirkt auf diese Liste nicht.`
                : `The number before each event = Day 2 lists of this archetype in that event. `
                  + `${tourList.length} ${tourList.length === 1 ? 'event' : 'events'} in the current meta window, ${_summe256} lists in total. `
                  + `The “data from” window does not apply to this list.`;
            /* UI-153 (Hausi 27.10.2026): Turniername -> Limitless-Labs-Seite des Decks
               (labs.limitlesstcg.com/<Turnier-Nr.>/decks/<deck-slug>), damit man die
               einzelne Liste schnell ansehen kann. Aufloesung ueber Datum + Name
               (cmLabsLinkFuer) — gibt es keine eindeutige Zuordnung, bleibt der Name
               ein normaler Text. Geraten wird nicht. */
            const _labsRef256 = typeof cmLabsReferenzen === 'function' ? await cmLabsReferenzen() : null;
            tourList.forEach(t => { t.labsUrl = (_labsRef256 && typeof cmLabsLinkFuer === 'function') ? cmLabsLinkFuer(_labsRef256, t.name, t.date, archetype) : ''; });
            listEl.innerHTML = tourList.map(t =>
                `<div class="top256-entry">` +
                `<span class="top256-count">${t.count}\u00d7</span>` +
                (t.labsUrl
                    ? `<a class="top256-tournament top256-labs-link" href="${escapeHtmlAttr(t.labsUrl)}" target="_blank" rel="noopener noreferrer" title="${escapeHtmlAttr(_de256 ? 'Liste auf Limitless Labs ansehen' : 'View the list on Limitless Labs')}">${t.name}</a>`
                    : `<span class="top256-tournament">${t.name}</span>`) +
                (t.date ? `<span class="top256-date">(${(() => { const _d = (typeof parseEnglishTournamentDate === 'function') ? parseEnglishTournamentDate(t.date) : null; return _d ? _d.toLocaleDateString((typeof getLang === 'function' && getLang() === 'en') ? 'en-GB' : 'de-DE', { day: '2-digit', month: '2-digit', year: 'numeric' }) : t.date; })()})</span>` : '') +  /* F2-12 (07.10.2026): „(26th September 2026)" auf Deutsch */
                `</div>`
            ).join('')
            + `<div class="top256-herkunft" style="margin-top:8px;font-size:max(11px,0.72em);line-height:1.35;color:var(--ink-2, #555);">`
            + escapeHtml(_hinweisSichtbar256) + `</div>`;
            const _titel256 = document.querySelector('.current-meta-top256-title');
            if (_titel256) {
                _titel256.setAttribute('title', _hinweis256);
                _titel256.setAttribute('aria-label', _hinweis256);
            }
            section.classList.remove('d-none');
        }

        // CSV fallback for renderCurrentMetaMatchups. Computes top/bottom
        // matchups from limitless_online_decks_matchups.csv (loaded into
        // window.currentMetaMatchupData) so the block works for ANY deck
        // the user picks in the Archetype dropdown — not just the top
        // decks present in the preloaded Current-Meta HTML. Returns true
        // when the fallback wrote rows, false when no matchups data is
        // available for the archetype.
        function renderMatchupsFromCSVFallback(archetype, matchupsSection, bestTable, worstTable, titleEl) {
            const rows = window.currentMetaMatchupData;
            if (!Array.isArray(rows) || rows.length === 0) return false;

            const target = archetype.trim().toLowerCase();
            const stripped = stripExSuffix(archetype).trim().toLowerCase();
            const deckMatchups = rows.filter(r => {
                const d = String(r.deck_name || '').trim().toLowerCase();
                return d === target || d === stripped;
            });
            if (deckMatchups.length === 0) return false;

            // Parse "62,50" or "62.50" → 62.50; strip "%" suffix.
            const parseWr = (s) => {
                const v = parseLocaleNumber(s || '0', 0);
                return Number.isFinite(v) ? v : 0;
            };

            const enriched = deckMatchups
                .map(r => ({
                    opponent: r.opponent || '',
                    wr:       parseWr(r.win_rate),
                    record:   r.record || '',
                }))
                // Number.isFinite statt `> 0`: der Filter sollte fehlende Werte
                // ausschliessen, traf aber auch echte Nullen. 51 von 1491 Zeilen in
                // limitless_online_decks_matchups.csv haben win_rate = 0, verteilt
                // auf 32 Decks — darunter Iron Thorns gegen Mega Excadrill mit
                // 0 aus 12. Die Tabelle "Worst Matchups" konnte das schlechteste
                // Matchup eines Decks strukturell nicht anzeigen, und der
                // anteilsgewichtete Schnitt lag dadurch zu hoch. Fehlende Werte
                // kommen als leerer String an und bleiben weiterhin draussen.
                .filter(m => m.opponent && Number.isFinite(m.wr));

            if (enriched.length === 0) return false;

            // Sort by WR. Best = top 5 desc, Worst = bottom 2 asc (mirrors
            // the Current Meta HTML's typical 5+2 split). Tie-break by
            // record length so larger-sample matchups float to the top.
            const byBest  = [...enriched].sort((a, b) => b.wr - a.wr || (b.record.length - a.record.length));
            const byWorst = [...enriched].sort((a, b) => a.wr - b.wr || (b.record.length - a.record.length));

            // Decimal separator matches the active language so the EN
            // view shows "62.5%" and the DE view shows "62,5%".
            const decimal = (getLang() === 'de') ? ',' : '.';
            const fmtPct = (v) => zahlKomma(v, 1, decimal);

            const fmtRow = (m) => `
                <tr>
                    <td>${m.opponent}</td>
                    <td>${fmtPct(m.wr)}%</td>
                    <td>${m.record}</td>
                </tr>`;

            const bestRows = byBest.slice(0, 5).map(fmtRow).join('');
            const worstRows = byWorst.slice(0, 2).map(fmtRow).join('');

            bestTable.innerHTML  = bestRows  || '<tr><td colspan="3" style="text-align:center;padding:20px;">' + t('heatmap.noData') + '</td></tr>';
            worstTable.innerHTML = worstRows || '<tr><td colspan="3" style="text-align:center;padding:20px;">' + t('heatmap.noData') + '</td></tr>';

            // Title — best-effort: archetype name + average WR. No rank
            // or vs-Top20 numbers here since they're not in the matchups
            // CSV; the HTML extraction path overrides this when available.
            const avgWr = enriched.reduce((s, m) => s + m.wr, 0) / enriched.length;
            if (titleEl) {
                titleEl.textContent = `${archetype} (${t('matchup.avgWr')} ${fmtPct(avgWr)}%, ${enriched.length} ${t('matchup.matchups')})`;
                /* „Ø WR" ist eine Kurzform. Zulaessig nur mit einem
                   Hinweis, der den vollen Namen und die Formel nennt —
                   der Schnitt laeuft ueber die Spalte win_rate der
                   Paarungsdatei, also S/(S+N). */
                if (typeof titleEl.setAttribute === 'function') {
                    titleEl.setAttribute('title', cmaQuotenHinweis('ohneUnentschieden'));
                    titleEl.setAttribute('data-quote-konvention', 'ohneUnentschieden');
                }
            }

            matchupsSection.classList.remove('d-none');
            return true;
        }

        // Render "Matchups vs Meta Call" panel — shows the selected deck's
        // expected performance against the Meta Call predicted tournament
        // field. Pulls the field from window.MetaCall.getPredictedField()
        // and per-opponent WR from the matchups CSV; computes a share-
        // weighted average WR + best/worst lists within the predicted
        // field. Hides the panel when MetaCall hasn't rendered yet (e.g.
        // user landed on Deck Analysis before opening the Meta Call tab).
        function renderMatchupsVsMetaCall(archetype) {
            const section = document.getElementById('currentMetaVsMetaCallSection');
            const summaryEl = document.getElementById('currentMetaVsMetaCallSummary');
            const tbody = document.getElementById('currentMetaVsMetaCallBody');
            if (!section || !tbody) return;

            const hideSection = (reason) => {
                section.classList.add('d-none');
                if (reason) devLog(`[VsMetaCall] hidden: ${reason}`);
            };

            if (!archetype) return hideSection('no archetype');
            if (typeof window.MetaCall === 'undefined' ||
                typeof window.MetaCall.getPredictedField !== 'function') {
                return hideSection('MetaCall not loaded');
            }

            const field = window.MetaCall.getPredictedField() || [];
            if (field.length === 0) return hideSection('predicted field empty — open Meta Call tab to populate');

            const rows = window.currentMetaMatchupData;
            if (!Array.isArray(rows) || rows.length === 0) {
                return hideSection('matchup CSV not loaded');
            }

            // Build opponent → WR lookup from CSV (1:1 to the matchups CSV,
            // not from MetaCall's adjusted matrix — keeps the panel about
            // pure online performance which is what the deck-builder is
            // calibrating against).
            const target = archetype.trim().toLowerCase();
            const stripped = stripExSuffix(archetype).trim().toLowerCase();
            const parseWr = (s) => {
                const v = parseLocaleNumber(s || '0', 0);
                return Number.isFinite(v) ? v : 0;
            };
            const wrByOpp = {};
            rows.forEach(r => {
                const d = String(r.deck_name || '').trim().toLowerCase();
                if (d !== target && d !== stripped) return;
                const opp = String(r.opponent || '').trim();
                const wr = parseWr(r.win_rate);
                if (opp && Number.isFinite(wr)) wrByOpp[opp.toLowerCase()] = { opponent: opp, wr };
            });

            if (Object.keys(wrByOpp).length === 0) {
                return hideSection(`no matchup rows for ${archetype}`);
            }

            // Pair every field deck with its WR lookup. No top-N cap —
            // the user explicitly wants the complete table sorted by
            // share. Skip mirror matches (same deck vs itself).
            const paired = field
                .map(d => {
                    const k = String(d.name || '').trim().toLowerCase();
                    if (k === target || k === stripped) return null;
                    const hit = wrByOpp[k];
                    if (!hit) return null;
                    return {
                        opponent:   hit.opponent,
                        fieldKey:   k,
                        fieldShare: d.finalShare || 0,
                        wr:         hit.wr,
                    };
                })
                .filter(Boolean)
                .sort((a, b) => b.fieldShare - a.fieldShare);

            if (paired.length === 0) {
                return hideSection('no field decks have matchup data');
            }

            // Share-weighted average WR — the headline number. Coverage
            // is computed against the full top-12 field so the user sees
            // how much of the meaningful meta the panel actually reflects.
            const totalShare = paired.reduce((s, p) => s + p.fieldShare, 0) || 1;
            const weightedWr = paired.reduce((s, p) => s + p.wr * p.fieldShare, 0) / totalShare;
            // Abdeckung: Zaehler und Nenner muessen dieselbe Menge meinen.
            //
            // Vorher stand im Nenner der Anteil der Top 12, im Zaehler aber
            // der Anteil ALLER gepaarten Gegner — auch derer auf Rang 13 und
            // tiefer. Das Verhaeltnis lief regelmaessig ueber 1 und wurde mit
            // Math.min(100, …) auf 100 gedeckelt. Auf dem Schirm stand dann
            // "Feld-Abdeckung: 100 %", was sich liest wie "das ganze Feld ist
            // erfasst" — die Deckelung war der einzige Grund fuer die Zahl,
            // und ein Nenner stand nirgends.
            //
            // Jetzt zaehlt nur, was auch im Nenner steht: die Top 12 des
            // vorhergesagten Feldes. Damit kann der Quotient 100 % gar nicht
            // ueberschreiten, und 100 % heisst wieder, was es sagt. Wie viele
            // Gegner insgesamt Daten haben, steht als eigene Zahl daneben,
            // statt sich in die Prozentzahl zu mischen.
            const FIELD_REF_TOP_N = 12;
            const referenz = field.slice(0, FIELD_REF_TOP_N);
            const referenzSchluessel = new Set(
                referenz.map(d => String(d.name || '').trim().toLowerCase()));
            const referenzAnteil = referenz.reduce((s, d) => s + (d.finalShare || 0), 0);
            const inReferenz = paired.filter(p => referenzSchluessel.has(p.fieldKey));
            const abgedeckterAnteil = inReferenz.reduce((s, p) => s + p.fieldShare, 0);
            const coveragePct = referenzAnteil > 0
                ? (abgedeckterAnteil / referenzAnteil) * 100
                : 0;
            const refGesamt = referenz.length;
            const refGetroffen = inReferenz.length;

            // Verdict — same thresholds as the per-row WR pills below.
            // i18n strings keep the verdict text aligned EN/DE.
            const wrClass = wrColorClass(weightedWr);
            const verdictKey =
                weightedWr >= 60 ? 'matchup.verdictStrongPos' :
                weightedWr >= 53 ? 'matchup.verdictPos' :
                weightedWr >= 47 ? 'matchup.verdictEven' :
                weightedWr >= 40 ? 'matchup.verdictNeg' :
                                   'matchup.verdictStrongNeg';

            // EN uses "." as decimal separator, DE uses ",". Other
            // locale conventions (thousands separator) aren't relevant
            // here since values stay under 100 %.
            const decimal = (getLang() === 'de') ? ',' : '.';
            const fmt = (v, d = 1) => v.toFixed(d).replace('.', decimal);

            summaryEl.innerHTML = `
                <div class="mc-vs-summary-row">
                    <span class="mc-vs-summary-label" title="${escapeHtml(cmaQuotenHinweis('ohneUnentschieden'))}" data-quote-konvention="ohneUnentschieden">${t('matchup.weightedWrLabel')}</span>
                    <span class="mc-vs-pill ${wrClass}">${fmt(weightedWr)}%</span>
                    <span class="mc-vs-summary-verdict">${t(verdictKey)}</span>
                    <span class="mc-vs-summary-coverage" title="${escapeHtml(
                        t('matchup.fieldCoverageTip')
                            .replace('{n}', String(refGesamt)))}">${
                        t('matchup.fieldCoverage')} ${coveragePct.toFixed(0)}% ${
                        t('matchup.fieldCoverageOf').replace('{n}', String(refGesamt))} (${
                        refGetroffen}/${refGesamt}) · ${paired.length} ${t('matchup.opponents')}</span>
                </div>`;

            const fmtRow = (m) => `
                <tr>
                    <td>${escapeHtml(m.opponent)}</td>
                    <td class="mc-vs-share">${fmt(m.fieldShare, 2)}%</td>
                    <td class="mc-vs-wr"><span class="mc-vs-pill ${wrColorClass(m.wr)}">${fmt(m.wr)}%</span></td>
                </tr>`;

            tbody.innerHTML = paired.map(fmtRow).join('') ||
                '<tr><td colspan="3" class="mc-vs-empty">' + t('heatmap.noData') + '</td></tr>';

            section.classList.remove('d-none');
        }

        // ──────────────────────────────────────────────────────────
        // User Deck vs Vanilla Build — Meta-Call-weighted
        //
        // Sits below renderMatchupsVsMetaCall. Compares the user's
        // current deck against a vanilla consistency baseline of the
        // same archetype, expressing the difference as a single
        // share-weighted WR per side over the Meta-Call predicted
        // field.
        //
        // The baseline ("Vanilla") = the archetype's raw matchup-CSV
        // WRs, unchanged. The user side = the same WRs plus a
        // per-opponent tech-counter bonus / penalty: for every
        // counter-card category the user runs that the opponent's
        // threat profile lists, +3 pts (cap +9 / matchup). Missing
        // counters that the meta would expect (vanilla's archetype
        // typically runs them but the user dropped them) cost
        // -2 pts each. This is a heuristic — labelled as such in
        // the UI — built on the same active_threats.json the
        // Consistency Generator already consumes.
        //
        // Read-only: never mutates the deck. Re-renders on archetype
        // selection. For live deck-edit updates the caller should
        // expose window.refreshUserVsVanillaPanel and trigger it.
        // ──────────────────────────────────────────────────────────
        const _USER_VS_VANILLA_BONUS_PER_CAT = 3;
        const _USER_VS_VANILLA_BONUS_CAP = 9;

        let _activeThreatsPromise = null;
        function _loadActiveThreats() {
            if (typeof window === 'undefined') return Promise.resolve(null);
            if (window._activeThreatsCache !== undefined) {
                return Promise.resolve(window._activeThreatsCache);
            }
            if (_activeThreatsPromise) return _activeThreatsPromise;
            _activeThreatsPromise = fetch('data/active_threats.json', { cache: 'no-cache' })
                .then(r => r.ok ? r.json() : null)
                .catch(() => null)
                .then(data => {
                    window._activeThreatsCache = data;
                    return data;
                });
            return _activeThreatsPromise;
        }

        // archetype name (lower) → Set<categoryName>. Built once per
        // active_threats payload and stashed on window so other tabs
        // can reuse it without redoing the scan.
        function _archetypeThreatCategoryMap(intel) {
            if (window._archetypeThreatCats) return window._archetypeThreatCats;
            const map = new Map();
            if (!intel || !intel.threats) {
                window._archetypeThreatCats = map;
                return map;
            }
            for (const [cat, info] of Object.entries(intel.threats)) {
                if (!info || !Array.isArray(info.cards)) continue;
                info.cards.forEach(threatCard => {
                    if (!Array.isArray(threatCard.archetypes)) return;
                    threatCard.archetypes.forEach(a => {
                        const name = String(a.archetype || '').trim().toLowerCase();
                        if (!name) return;
                        if (!map.has(name)) map.set(name, new Set());
                        map.get(name).add(cat);
                    });
                });
            }
            window._archetypeThreatCats = map;
            return map;
        }

        // counter card name (lower) → Set<categoryName>.
        function _counterCardCategoryMap(intel) {
            if (window._counterCardCats) return window._counterCardCats;
            const map = new Map();
            if (!intel || !intel.counters) {
                window._counterCardCats = map;
                return map;
            }
            for (const [cat, list] of Object.entries(intel.counters)) {
                if (!Array.isArray(list)) continue;
                list.forEach(c => {
                    const name = String(c.card_name || '').trim().toLowerCase();
                    if (!name) return;
                    if (!map.has(name)) map.set(name, new Set());
                    map.get(name).add(cat);
                });
            }
            window._counterCardCats = map;
            return map;
        }

        // Pull the user's deck object for the current-meta source and
        // return a Set<lower-cased-base-card-name>. Strips the
        // "(SET NUM)" suffix from deck keys.
        function _userDeckCardNames() {
            const deck = (typeof window !== 'undefined' && window.currentMetaDeck) || {};
            const names = new Set();
            Object.keys(deck).forEach(key => {
                if ((deck[key] || 0) <= 0) return;
                const m = String(key).match(/^(.+?)\s*\(/);
                const base = (m ? m[1] : key).trim().toLowerCase();
                if (base) names.add(base);
            });
            return names;
        }

        // Headline: counters the user is running, grouped by category.
        // Returns a Map<category, Set<counter-card-name>>.
        function _userCounterCategories(userNames, counterCats) {
            const result = new Map();
            userNames.forEach(name => {
                const cats = counterCats.get(name);
                if (!cats) return;
                cats.forEach(cat => {
                    if (!result.has(cat)) result.set(cat, new Set());
                    result.get(cat).add(name);
                });
            });
            return result;
        }

        /* ── WER ZULETZT STARTET, SCHREIBT ──────────────────────
         *
         * Diese Funktion wartet zweimal: auf `active_threats.json`
         * (Z. ~2531) und auf die Motorlaeufe ueber das ganze Feld
         * (Z. ~2593, kalt mehrere hundert Millisekunden). Sie wird
         * bei JEDER Deckmutation angestossen — bei einem Bau also
         * mehrfach kurz hintereinander.
         *
         * Ohne Zaehler gilt "wer zuletzt FERTIG wird, schreibt": ein
         * aelterer Lauf hat sein Deck bei Z. ~2536 eingefroren, haengt
         * dann im Motor und malt danach ueber einen juengeren Lauf.
         * Der Leser sieht Zahlen zu einem Deck, das nicht mehr im
         * Bauer steht — und nichts an der Anzeige sagt ihm das.
         *
         * Der Zaehler dreht das um: nach jedem `await` prueft ein
         * Lauf, ob er noch der juengste ist, und schreibt sonst gar
         * nichts. Kein Abbruch der laufenden Rechnung — nur kein
         * Schreiben. Das ist der billige Teil und der sichere.
         *
         * Gefunden am 06.09.2026 bei der Ursachensuche zu "Kein Deck
         * geladen nach dem Bau". Das war ein ANDERER Fehler (der
         * Y.2-Pfad rief gar nicht an, siehe app-deck-builder.js), aber
         * dieser hier stand daneben und wartete. */
        let _uvvLauf = 0;

        async function renderUserVsVanillaPanel(archetype) {
            const meinLauf = ++_uvvLauf;
            const ueberholt = () => meinLauf !== _uvvLauf;
            const section = document.getElementById('currentMetaUserVsVanillaSection');
            const summaryEl = document.getElementById('currentMetaUserVsVanillaSummary');
            const detailEl = document.getElementById('currentMetaUserVsVanillaDetail');
            if (!section || !summaryEl || !detailEl) return;

            const hide = (reason) => {
                section.classList.add('d-none');
                if (reason) devLog(`[UserVsVanilla] hidden: ${reason}`);
            };

            if (!archetype) return hide('no archetype');
            if (typeof window.MetaCall === 'undefined' ||
                typeof window.MetaCall.getPredictedField !== 'function') {
                return hide('MetaCall not loaded');
            }

            const field = window.MetaCall.getPredictedField() || [];
            if (field.length === 0) return hide('predicted field empty');

            const rows = window.currentMetaMatchupData;
            if (!Array.isArray(rows) || rows.length === 0) return hide('matchup CSV missing');

            const target = archetype.trim().toLowerCase();
            const stripped = stripExSuffix(archetype).trim().toLowerCase();
            const parseWr = (s) => {
                const v = parseLocaleNumber(s || '0', 0);
                return Number.isFinite(v) ? v : 0;
            };
            /* ── BEIDE RICHTUNGEN LESEN ──────────────────────────
             *
             * BEFUND (Agententeam B, 06.09.2026, nachgemessen).
             * Dieser Block las nur Zeilen, in denen UNSER Deck in der
             * Spalte `deck_name` steht. Die Datei fuehrt ein Paar aber
             * nicht immer beidseitig: die grossen Decks bekommen eine
             * volle Matchup-Tabelle, kleinere nur eine Zeile gegen die
             * grossen. Fuer Mega Excadrill hiess das gemessen:
             *
             *   20 Gegner vorwaerts  = 74,16 % des Feldes
             *   78 Gegner rueckwaerts, davon 76 mit Feldanteil
             *                        = 25,42 % des Feldes, weggeworfen
             *   zusammen             = 99,58 %
             *
             * Weggeworfen wurden ausgerechnet die SCHLECHTESTEN
             * Matchups: Ethan's Typhlosion 19,0 % auf 100 Partien,
             * Ceruledge 22,5 % auf 80, Lopunny Dusknoir 35,8 % auf 67
             * (und von 0,03 % auf 1,94 % Feldanteil gewachsen). Der
             * Nenner wurde ueber den Rest normiert, die Zahl sah also
             * vollstaendig aus.
             *
             * Es entschied nicht die Datenlage, sondern die
             * Zeilenrichtung in einer CSV. Meta Call macht es laengst
             * richtig (`getBaseMatchup`), dieses Panel nicht.
             *
             * Wo ein Paar DOCH beidseitig steht, sind die Zahlen exakt
             * spiegelbildlich — nachgemessen ueber alle 20 gemeinsamen
             * Gegner von Mega Excadrill: groesste Abweichung zwischen
             * `wr` und `100 - wr_rueck` ist 0,000 pp. Die
             * Vorwaertszeile hat trotzdem Vorrang, weil sie die
             * Originalrichtung ist. */
            const _bilanzAus = (txt) => {
                const m = /^\s*(\d+)\s*-\s*(\d+)\s*-\s*(\d+)\s*$/.exec(String(txt || ''));
                if (!m) return null;
                return { s: +m[1], n: +m[2], u: +m[3] };
            };
            const wrByOpp = {};
            const _eintragen = (key, name, wr, bilanz, richtung) => {
                if (!key || !Number.isFinite(wr)) return;
                const da = wrByOpp[key];
                if (da && da.richtung === 'vor') return;   // Vorwaerts gewinnt
                wrByOpp[key] = { opponent: name, wr, bilanz, richtung };
            };
            rows.forEach(r => {
                const d = String(r.deck_name || '').trim().toLowerCase();
                const o = String(r.opponent  || '').trim().toLowerCase();
                const wr = parseWr(r.win_rate);
                const bil = _bilanzAus(r.record);
                if (d === target || d === stripped) {
                    _eintragen(o, String(r.opponent || '').trim(), wr, bil, 'vor');
                } else if (o === target || o === stripped) {
                    /* Gespiegelt: unsere Quote ist die Gegenquote, und in
                       der Bilanz tauschen Siege und Niederlagen die
                       Plaetze. Unentschieden bleiben Unentschieden. */
                    _eintragen(d, String(r.deck_name || '').trim(), 100 - wr,
                               bil ? { s: bil.n, n: bil.s, u: bil.u } : null, 'rueck');
                }
            });
            if (Object.keys(wrByOpp).length === 0) return hide(`no matchup rows for ${archetype}`);

            const intel = await _loadActiveThreats();
            if (ueberholt()) return;
            if (!intel) return hide('active_threats.json unavailable');

            const archetypeThreatCats = _archetypeThreatCategoryMap(intel);
            const counterCats = _counterCardCategoryMap(intel);
            const userNames = _userDeckCardNames();
            const userByCat = _userCounterCategories(userNames, counterCats);

            if (userNames.size === 0) {
                summaryEl.innerHTML = `
                    <div class="mc-vs-summary-row">
                        <span class="mc-vs-summary-label">${t('matchup.userVsVanillaEmpty') || 'No deck loaded — add or generate cards to compare.'}</span>
                    </div>`;
                detailEl.innerHTML = '';
                _renderCardDiffSection(archetype);
                section.classList.remove('d-none');
                return;
            }

            const paired = field
                .map(d => {
                    const k = String(d.name || '').trim().toLowerCase();
                    if (k === target || k === stripped) return null;
                    const hit = wrByOpp[k];
                    if (!hit) return null;
                    const oppCats = archetypeThreatCats.get(k) || new Set();
                    let matchedCats = 0;
                    const matchedNames = [];
                    oppCats.forEach(cat => {
                        if (userByCat.has(cat)) {
                            matchedCats += 1;
                            matchedNames.push(cat);
                        }
                    });
                    const bonus = Math.min(_USER_VS_VANILLA_BONUS_CAP,
                                            matchedCats * _USER_VS_VANILLA_BONUS_PER_CAT);
                    return {
                        opponent:    hit.opponent,
                        opponentKey: k,
                        fieldShare:  d.finalShare || 0,
                        wr:          hit.wr,
                        bilanz:      hit.bilanz || null,
                        userWr:      Math.max(0, Math.min(100, hit.wr + bonus)),
                        matchedCats: matchedNames,
                        bonus,
                    };
                })
                .filter(Boolean)
                .sort((a, b) => b.fieldShare - a.fieldShare);

            if (paired.length === 0) return hide('no field decks have matchup data');

            const totalShare = paired.reduce((s, p) => s + p.fieldShare, 0) || 1;

            // Run the card-text capability engine BEFORE the WR
            // aggregation so detected tech-wins (e.g. Spiky Hopper
            // bypasses Crustle's ex-immunity) flow into the per-
            // opponent userWr value and the aggregate "Your Build"
            // pill. Returns Map<opponentName, {matchups, winsBonus}>.
            // Bonus is the sum of matchup_value over unique
            // attacker→defender interaction tags where result is
            // 'attacker_wins', capped per opponent to prevent any
            // single matchup from swinging WR by more than 15 pts.
            const capabilityData = await _computeCapabilityBonuses(paired);
            if (ueberholt()) return;
            if (capabilityData && capabilityData.size > 0) {
                paired.forEach(p => {
                    const d = capabilityData.get(p.opponent);
                    // `<= 0` stand hier bis zum 05.09.2026 und war die zweite
                    // Haelfte desselben Fehlers: selbst wenn die Rechnung oben
                    // ein Minus geliefert haette, waere es hier verworfen
                    // worden. Jetzt faellt nur die echte Null durch — die
                    // aendert ohnehin nichts.
                    if (!d || !d.winsBonus) return;
                    const before = p.userWr;
                    p.userWr = Math.max(0, Math.min(100, p.userWr + d.winsBonus));
                    p.bonus  = (p.bonus || 0) + d.winsBonus;
                    p._capabilityWinsBonus = d.winsBonus;
                    p._capabilityMatchups  = d.matchups;
                    if (typeof console !== 'undefined') {
                        console.log('[CapabilityDetector] WR boost',
                            p.opponent, '|', before.toFixed(1) + '%',
                            '+', d.winsBonus, 'pts →',
                            p.userWr.toFixed(1) + '%');
                    }
                });
            }

            const vanillaWr = paired.reduce((s, p) => s + p.wr * p.fieldShare, 0) / totalShare;
            const userWr    = paired.reduce((s, p) => s + p.userWr * p.fieldShare, 0) / totalShare;

            const decimal = (getLang() === 'de') ? ',' : '.';
            const fmt = (v, d = 1) => v.toFixed(d).replace('.', decimal);
            const signed = (v) => (v >= 0 ? `+${fmt(v)}` : fmt(v));

            /* ── DIE DREI SPALTEN MUESSEN SICH NACHRECHNEN LASSEN ────
             *
             * Live gesehen am 06.09.2026, direkt nach dem Ausliefern:
             * Vanilla 19,1 %, Dein Build 21,5 %, Delta +2,5 pp. Wer
             * die beiden Spalten voneinander abzieht, bekommt 2,4 —
             * und traut dann zu Recht keiner der drei Zahlen mehr.
             *
             * Der Grund ist keine falsche Rechnung, sondern zwei
             * getrennte Rundungen: die Spalten runden je fuer sich auf
             * eine Stelle (19,06 → 19,1; 21,54 → 21,5), das Delta
             * rundet die ungerundete Differenz (2,48 → 2,5). Beide
             * Zahlen sind fuer sich korrekt; nebeneinander sind sie
             * unlesbar.
             *
             * Deshalb wird hier ZUERST auf die angezeigte Stelle
             * gerundet und DANN differenziert. Das Delta ist damit
             * exakt die Differenz, die der Leser im Kopf bildet. Der
             * Preis ist ein Rundungsfehler von bis zu 0,05 pp gegenueber
             * der exakten Differenz — unterhalb der Stelle, die
             * ueberhaupt angezeigt wird, und ein sehr guenstiger Tausch
             * gegen drei Zahlen, die zueinander passen.
             *
             * Pfeil und Farbe haengen an derselben gerundeten Zahl,
             * sonst zeigt ein Block mit "+0,0 pp" einen gruenen Pfeil
             * nach oben. */
            const auf1 = (v) => Math.round(v * 10) / 10;
            const delta = auf1(userWr) - auf1(vanillaWr);
            const arrow = delta >= 0.05 ? '↑' : delta <= -0.05 ? '↓' : '→';
            const deltaClass = delta >= 0.5 ? 'wr-pos' : delta <= -0.5 ? 'wr-neg' : 'wr-neutral';

            const vanillaClass = wrColorClass(vanillaWr);
            const userClass = wrColorClass(userWr);

            /* ── ZWEI LISTEN NEBENEINANDER, MIT DER ZAHL, DIE ZAEHLT ──
             *
             * Betreiber am 05.09.2026 auf die Frage nach der
             * Eingriffstiefe: "Zwei Listen nebeneinander" — Max
             * Consistency gegen die getechte Variante, "beide
             * Kennzahlen darunter", Hauptzahl P(>=6 Siege), erwartete
             * Siege als Stuetzzeile.
             *
             * Die beiden Spalten gibt es hier laengst: Vanilla ist die
             * Liste, die der Bauer aus den Mehrheitsverhaeltnissen
             * baut, "Your Build" die des Nutzers mit seinen
             * Tech-Karten. Was fehlte, war die Zahl, an der man die
             * Entscheidung trifft. "+6,2 Punkte gewichtete Win Rate"
             * beantwortet nicht die Frage, die am Turniertag zaehlt.
             *
             * WIE GERECHNET WIRD, UND WAS DAS NICHT IST
             * -----------------------------------------
             * Neun Runden, in jeder wird ein Gegner nach seinem
             * Feldanteil gezogen und mit der Matchup-Quote dieses
             * Gegners gewonnen. Die Verteilung ueber die Siegzahl wird
             * aufgefaltet.
             *
             * HIER STAND EIN FALSCHER SATZ, und er ist nachgerechnet
             * worden statt geglaubt: "kein Binomial ueber eine
             * Durchschnittsquote, das wuerde die Streuung zwischen
             * guten und schlechten Matchups wegmitteln". Das stimmt
             * nicht. Weil der Gegner in JEDER Runde unabhaengig neu
             * gezogen wird, ist die Rundenquote exakt die gewichtete
             * Durchschnittsquote — die Faltung und das Binomial liefern
             * dieselbe Zahl. Nachgemessen an einem Feld mit Quoten von
             * 38 bis 70 %: 25,55 % gegen 25,55 %; und an einem
             * kuenstlich gespreizten Feld (75 % / 25 %): 25,39 % gegen
             * 25,39 %. Auch gegen 400.000 Monte-Carlo-Laeufe stimmt die
             * Faltung auf 0,05 pp, und die Massesumme ist 1,0000000000.
             *
             * Die Faltung bleibt trotzdem stehen, aber aus dem
             * ehrlichen Grund: sie ist die Stelle, an der eine
             * Rundenabhaengigkeit eingebaut werden KOENNTE (im Schweizer
             * System trifft man mit steigender Rundenzahl auf Gegner
             * mit aehnlicher Bilanz, und dieselbe Paarung kommt nicht
             * zweimal). Solange das nicht modelliert ist, ist sie ein
             * Binomial mit mehr Zeilen — und das darf hier stehen, aber
             * nicht als Ueberlegenheit verkauft werden.
             *
             * HIER STAND DER NAECHSTE FALSCHE SATZ (06.09.2026).
             * ------------------------------------------------
             * Er lautete: "UNENTSCHIEDEN ZAEHLEN NICHT ALS SIEG. Wer
             * 6-2-1 faehrt, hat sechs Siege — wer 5-2-2 faehrt, hat
             * fuenf und steht hier darunter, obwohl beide 19 Punkte
             * haben. Die Zahl ist damit die VORSICHTIGERE von beiden."
             *
             * Daran war ZWEIERLEI falsch, beides nachgerechnet:
             *
             * 1. 5-2-2 hat nicht 19 Punkte, sondern 17 (3x5 + 2). Der
             *    Satz stand woertlich so auch im Fusstext AUF DER
             *    SEITE. Die einzige Bilanz mit 19 Punkten und unter
             *    sechs Siegen ist 5-0-4 — vier Unentschieden aus neun
             *    Runden, bei einer gemessenen Quote von 0,9 % ein
             *    praktisch unmoeglicher Fall.
             *
             * 2. Damit war "vorsichtiger" die GENAUE UMKEHRUNG.
             *    ">=19 Punkte" ist praktisch eine echte Teilmenge von
             *    ">=6 Siege". Gemessen an einer Rundenquote von 47,9 %:
             *
             *      U-Quote     P(>=6 Siege)   P(>=19 Punkte)
             *        0,9 %        21,4 %          8,1 %      2,6x
             *       11,0 %        21,4 %         14,4 %      1,5x
             *
             *    Der Fall, der NUR bei Punkten zaehlt, hat 0,000 %
             *    Wahrscheinlichkeit; der Fall, der nur bei Siegen
             *    zaehlt (6-3-0: sechs Siege, aber nur 18 Punkte), hat
             *    13,3 %. Die Siegzaehlung war also nicht die
             *    vorsichtige Lesart, sondern die um Faktor 2,6
             *    grosszuegigere — an einer Zahl, an der eine
             *    Deckentscheidung haengt.
             *
             * WAS JETZT GERECHNET WIRD: die Frage selbst.
             * -------------------------------------------
             * Tag 2 haengt an PUNKTEN, nicht an Siegen, und die Seite
             * weiss das laengst — `MAJOR_DAY2_POINTS = { 8: 16, 9: 19 }`
             * in js/app-meta-call.js. Also faltet dieser Block jetzt
             * ueber Punkte: Sieg 3, Unentschieden 1, Niederlage 0,
             * Schwelle 19 aus neun Runden. Dieselbe Rechnung wie
             * `calcDay2()` dort.
             *
             * DIE UNENTSCHIEDENQUOTE IST DIE GROESSTE STELLSCHRAUBE,
             * weil ein Unentschieden einen Punkt bringt. Sie wird
             * deshalb GEMESSEN — aus den Bilanzen der Gegner, die
             * dieses Panel ohnehin liest, nach Feldanteil gewichtet.
             * Fuer Mega Excadrill sind das 0,9 %.
             *
             * Und das ist zugleich die ehrliche Vorsicht, die der alte
             * Satz nur behauptet hat: online wird kaum unentschieden
             * gespielt (1,3 % ueber 175.000 Partien), auf
             * Praesenzturnieren sehr viel oefter (Worlds SF 11,0 %,
             * alle Majors zusammen 15,3 %). Weil Unentschieden Punkte
             * bringen, faellt die Chance mit der niedrigen
             * Onlinequote NIEDRIGER aus — 8,1 % statt 14,4 %. Diesmal
             * ist "vorsichtiger" gemessen und nicht behauptet, und der
             * Fusstext sagt dem Leser genau das.
             *
             * Die Rundenzahl ist fest neun, weil dieser Block kein
             * Turnierformular hat. Meta Call rechnet dieselbe Frage
             * mit den dort eingestellten Runden und Punkten; wer es
             * genauer will, geht dorthin. Steht die Zahl hier, muss
             * auch dastehen, worauf sie beruht — das tut sie. */
            /* Neun Runden, Schwelle 19 Punkte. Die Quelle dieser
               Regel ist `MAJOR_DAY2_POINTS = { 8: 16, 9: 19 }` in
               js/app-meta-call.js — sie steht dort als Modulkonstante
               und laesst sich nicht importieren, deshalb hier
               gespiegelt. `test-zwei-listen.js` prueft, dass beide
               Fassungen uebereinstimmen. */
            const RUNDEN = 9, PUNKTE_FUER_TAG2 = 19;

            /* Die gemessene Unentschiedenquote — aus genau den
               Bilanzen, die dieses Panel ohnehin liest, nach
               Feldanteil gewichtet. Kein fester Wert: eine erfundene
               Quote waere hier die groesste Fehlerquelle von allen,
               weil ein Unentschieden einen Punkt bringt. */
            let uGew = 0, uNenner = 0;
            paired.forEach(o => {
                if (!o.bilanz) return;
                const n = o.bilanz.s + o.bilanz.n + o.bilanz.u;
                if (n <= 0) return;
                const gew = o.fieldShare / totalShare;
                uGew    += gew * (o.bilanz.u / n);
                uNenner += gew;
            });
            const pUnentschieden = uNenner > 0 ? (uGew / uNenner) : 0;

            /* Die Punkteverteilung ueber `RUNDEN` Runden gegen das
               gewichtete Feld. Sieg 3, Unentschieden 1, Niederlage 0 —
               dieselbe Rechnung wie `calcDay2()` im Meta Call.
               `quoteVon` liefert je Gegner die Siegwahrscheinlichkeit
               dieser Liste; die Unentschiedenquote ist gemessen und
               fuer alle Gegner gleich, weil die Datei sie nicht je
               Paarung belastbar hergibt. */
            const punktVerteilung = (quoteVon) => {
                const MAXP = RUNDEN * 3;
                let dp = new Float64Array(MAXP + 1);
                dp[0] = 1;
                for (let r = 0; r < RUNDEN; r++) {
                    const neu = new Float64Array(MAXP + 1);
                    for (let k = 0; k <= MAXP; k++) {
                        if (dp[k] < 1e-15) continue;
                        for (const o of paired) {
                            const anteil = o.fieldShare / totalShare;
                            if (anteil <= 1e-9) continue;
                            /* Die Matchup-Quote der Datei ist S/(S+N) —
                               Unentschieden sind dort schon aus dem
                               Nenner gestrichen. Sie beschreibt also
                               die ENTSCHIEDENEN Partien, und genau so
                               wird sie hier auf den Rest verteilt. */
                            const pw = Math.max(0, Math.min(1, quoteVon(o) / 100));
                            const rest = 1 - pUnentschieden;
                            neu[Math.min(MAXP, k + 3)] += dp[k] * anteil * rest * pw;
                            neu[Math.min(MAXP, k + 1)] += dp[k] * anteil * pUnentschieden;
                            neu[k]                     += dp[k] * anteil * rest * (1 - pw);
                        }
                    }
                    dp = neu;
                }
                let p = 0;
                for (let k = PUNKTE_FUER_TAG2; k <= MAXP; k++) p += dp[k];
                return p * 100;
            };
            const pVanilla = punktVerteilung(o => o.wr);
            const pUser    = punktVerteilung(o => o.userWr);
            /* Erwartete Punkte statt erwarteter Siege — dieselbe
               Waehrung wie die Kopfzahl darueber. */
            const sVanilla = RUNDEN * ((1 - pUnentschieden) * 3 * vanillaWr / 100 + pUnentschieden);
            const sUser    = RUNDEN * ((1 - pUnentschieden) * 3 * userWr    / 100 + pUnentschieden);
            /* Gerundet vor der Differenz — siehe `auf1` oben. Gilt fuer
               die Prozentzeile UND fuer die erwarteten Siege darunter. */
            const pDelta   = auf1(pUser) - auf1(pVanilla);
            const sDelta   = auf1(sUser) - auf1(sVanilla);
            const pDeltaCls = pDelta >= 0.5 ? 'wr-pos' : pDelta <= -0.5 ? 'wr-neg' : 'wr-neutral';

            const matchedOpponents  = paired.filter(p => p.bonus > 0).length;
            // Gegner, bei denen die Kartentext-Pruefung gegen UNS ausgeht.
            // Bis zum 05.09.2026 gab es diese Zahl nicht, weil es den Fall
            // nicht geben konnte.
            const belasteteOpponents = paired.filter(p => (p._capabilityWinsBonus || 0) < 0).length;
            const userCounterCount = Array.from(userByCat.values()).reduce((s, set) => s + set.size, 0);

            summaryEl.innerHTML = `
                <div class="mc-vs-summary-row uv-summary-row">
                    <div class="uv-pill-block">
                        <span class="mc-vs-summary-label">${t('matchup.userVsVanillaVanilla') || 'Vanilla'}</span>
                        <span class="mc-vs-pill ${vanillaClass}">${fmt(vanillaWr)}%</span>
                    </div>
                    <span class="uv-arrow ${deltaClass}">${arrow}</span>
                    <div class="uv-pill-block">
                        <span class="mc-vs-summary-label">${t('matchup.userVsVanillaYou') || 'Your Build'}</span>
                        <span class="mc-vs-pill ${userClass}">${fmt(userWr)}%</span>
                    </div>
                    <div class="uv-pill-block">
                        <span class="mc-vs-summary-label">${t('matchup.userVsVanillaDelta') || 'Delta'}</span>
                        <span class="mc-vs-pill ${deltaClass}">${signed(delta)}pts</span>
                    </div>
                </div>
                <div class="uv-tag2-block">
                    <div class="uv-tag2-titel" title="${escapeHtml(t('matchup.uvTag2Titel'))}">${
                        escapeHtml(t('matchup.uvTag2Label').replace('{k}', PUNKTE_FUER_TAG2).replace('{n}', RUNDEN))
                    }</div>
                    <div class="uv-tag2-reihe">
                        <div class="uv-tag2-spalte">
                            <span class="uv-tag2-kopf">${escapeHtml(t('matchup.userVsVanillaVanilla') || 'Vanilla')}</span>
                            <span class="uv-tag2-wert">${fmt(pVanilla)}%</span>
                            <span class="uv-tag2-stuetze">${escapeHtml(t('matchup.uvTag2Siege').replace('{n}', fmt(sVanilla)))}</span>
                        </div>
                        <div class="uv-tag2-spalte">
                            <span class="uv-tag2-kopf">${escapeHtml(t('matchup.userVsVanillaYou') || 'Your Build')}</span>
                            <span class="uv-tag2-wert">${fmt(pUser)}%</span>
                            <span class="uv-tag2-stuetze">${escapeHtml(t('matchup.uvTag2Siege').replace('{n}', fmt(sUser)))}</span>
                        </div>
                        <div class="uv-tag2-spalte">
                            <span class="uv-tag2-kopf">${escapeHtml(t('matchup.userVsVanillaDelta') || 'Delta')}</span>
                            <span class="uv-tag2-wert ${pDeltaCls}">${signed(pDelta)}pp</span>
                            <span class="uv-tag2-stuetze">${escapeHtml(t('matchup.uvTag2Siege').replace('{n}', signed(sDelta)))}</span>
                        </div>
                    </div>
                    <div class="uv-tag2-fuss">${escapeHtml(t('matchup.uvTag2Fuss').replace('{u}', fmt(pUnentschieden * 100)))}</div>
                </div>`;

            const breakdownLines = [];
            if (userCounterCount > 0) {
                // Per-category detail so the user can audit which exact
                // cards the active_threats.json classification credited
                // — important when a card looks miscategorised (e.g.
                // Lillie's Determination labeled as a hand_disruption
                // counter while the player treats it as pure setup).
                const lineTpl = t('matchup.userVsVanillaBreakdownCategoryLine') || '{cat}: {cards}';
                const cardEsc = (s) => escapeHtml(String(s || ''));
                const headerLine = t('matchup.userVsVanillaBreakdownCountersDetail') || 'Tech cards detected in your build by category:';
                breakdownLines.push(`<strong>${escapeHtml(headerLine)}</strong>`);
                Array.from(userByCat.entries())
                    .sort((a, b) => a[0].localeCompare(b[0]))
                    .forEach(([cat, nameSet]) => {
                        const names = Array.from(nameSet).sort().map(cardEsc).join(', ');
                        breakdownLines.push(
                            lineTpl
                                .replace('{cat}', `<em>${escapeHtml(cat)}</em>`)
                                .replace('{cards}', names)
                        );
                    });
            } else {
                breakdownLines.push(t('matchup.userVsVanillaBreakdownNoCounters') || 'No tech-counter cards detected — your deck performs at vanilla baseline.');
                // Explain the limitation. The counter library in
                // active_threats.json is intentionally narrow (only
                // cards that defend against specific threat categories
                // — hand_disruption, retreat_lock, bench_damage,
                // ability_lock). Archetype-internal tools like Scoop
                // Up Cyclone or Binding Mochi are not tracked here
                // even though they're tactically meaningful.
                breakdownLines.push(t('matchup.userVsVanillaBreakdownLibraryNote') || 'Note: the counter library only tracks cards explicitly listed in data/active_threats.json. Archetype-internal tools (e.g. ACE SPECs, generic Pokemon Tools, in-archetype draw supporters) are not counted unless added to that list.');
            }
            breakdownLines.push(
                (t('matchup.userVsVanillaBreakdownMatched') || 'Bonus applied vs {m}/{n} opponents in the predicted field.')
                    .replace('{m}', matchedOpponents).replace('{n}', paired.length)
            );
            if (belasteteOpponents > 0) {
                breakdownLines.push(
                    (t('matchup.userVsVanillaBreakdownGegen')
                        || 'Against {m} of {n} opponents the card text goes the other way — that is subtracted here.')
                        .replace('{m}', belasteteOpponents).replace('{n}', paired.length)
                );
            }
            /* Der wichtigste Satz an dieser Stelle: was die Zahl NICHT weiss.
               Sie vergleicht Kartentexte gegen das erwartete Feld — den Preis
               dafuer, dass eine Tech-Karte einen Sucher verdraengt, kennt sie
               nicht. Ohne diesen Hinweis liest sich "+6,2 pts" wie ein
               Nettogewinn, und genau daran zerlegt jemand seine konsistente
               Liste (Feature-Review vom 05.09.2026). */
            breakdownLines.push(
                t('matchup.userVsVanillaBreakdownKeinPreis')
                    || 'This number does not include the consistency cost: a tech card takes a slot away from a search card. Compare it with the consistency score of your build before swapping.'
            );
            breakdownLines.push(
                t('matchup.userVsVanillaHeuristicNote') || 'Heuristic estimate (+3pts per matched threat category, cap +9pts/matchup).'
            );

            detailEl.innerHTML = `
                <ul class="uv-breakdown">${breakdownLines.map(l => `<li>${l}</li>`).join('')}</ul>`;

            // Per-opponent vanilla vs build comparison. The aggregated
            // pills above hide WHICH opponents the bonus fired on —
            // this table surfaces that explicitly so the user can sanity
            // check whether the tech adjustment maps to the matchups
            // they actually expect.
            const oppBody = document.getElementById('currentMetaUserVsVanillaOpponentBody');
            if (oppBody) {
                const fmtDelta = (b) => {
                    if (b === 0) return '<span class="uv-delta-none">—</span>';
                    const cls = b > 0 ? 'wr-pos' : 'wr-neg';
                    const sign = b > 0 ? '+' : '';
                    return `<span class="mc-vs-pill ${cls}">${sign}${fmt(b)}pts</span>`;
                };
                const oppRow = (p) => `
                    <tr>
                        <td>${escapeHtml(p.opponent)}</td>
                        <td class="mc-vs-share">${fmt(p.fieldShare, 2)}%</td>
                        <td class="mc-vs-wr"><span class="mc-vs-pill ${wrColorClass(p.wr)}">${fmt(p.wr)}%</span></td>
                        <td class="mc-vs-wr"><span class="mc-vs-pill ${wrColorClass(p.userWr)}">${fmt(p.userWr)}%</span></td>
                        <td class="mc-vs-wr">${fmtDelta(p.bonus)}</td>
                    </tr>`;
                oppBody.innerHTML = paired.map(oppRow).join('') ||
                    `<tr><td colspan="5" class="mc-vs-empty">${t('heatmap.noData') || 'No data available'}</td></tr>`;
            }

            // Card-text capability detector — render using the data
            // already computed before the WR aggregation. The detector
            // section sits ABOVE the per-opponent table (see
            // index.html). Only `attacker_wins` interactions are
            // displayed; `defender_wins` (e.g. opponent's Shaymin
            // blocks user's bench-snipe) and `neutral` interactions
            // are filtered out so the section reads as "your techs
            // against the field", not "the field's techs against you".
            /* Der Stand der Regelbasis wird gelesen, bevor die Liste
               ihn hinschreibt — sonst stuende dort "Datum unbekannt"
               ueber Zeilen, deren Datum in der Datei steht. */
            await _ensureUvRegelstand();
            _renderCapabilityTechSection(capabilityData, archetype);

            _renderCardDiffSection(archetype);

            section.classList.remove('d-none');
        }

        // Builds the user-deck-card-key list (SET|number + name) from
        // window.currentMetaDeck. Keys in the deck look like
        // "Mega Lopunny ex (PFL 84)" — extract the set+number from
        // the parenthesised suffix so we can hit pokemon_card_effects
        // by its primary SET|number index instead of relying on the
        // name fallback (which collides for cards with multiple prints
        // and reprints).
        function _userDeckCardKeys() {
            const deck = (typeof window !== 'undefined' && window.currentMetaDeck) || {};
            const out = [];
            const reSetNum = /\(([A-Z0-9]+)\s+([A-Za-z0-9]+)\)\s*$/;
            for (const rawKey of Object.keys(deck)) {
                if ((deck[rawKey] || 0) <= 0) continue;
                const m = rawKey.match(reSetNum);
                const name = (rawKey.replace(reSetNum, '').trim());
                out.push({
                    key:  m ? `${m[1]}|${m[2]}` : null,
                    name: name,
                });
            }
            return out;
        }

        // Maps each archetype name (lower-cased) to the cards that
        // archetype runs in current_meta_card_data. Source rows look
        // like { archetype, card_name, set_code, set_number, ... } —
        // we keep cards with deck_inclusion_count > 0 (i.e. at least
        // one deck in the archetype actually plays it). Cache key
        // tracks the source row count so the map is rebuilt whenever
        // currentMetaAnalysisData changes (e.g. tab loaded data after
        // the panel rendered once with an empty dataset).
        function _buildArchetypeCardMap() {
            const rows = window.currentMetaAnalysisData || [];
            const cacheTag = `rows=${rows.length}`;
            if (window._archetypeCardMap && window._archetypeCardMapTag === cacheTag) {
                return window._archetypeCardMap;
            }
            const map = new Map();
            for (const r of rows) {
                if (!r) continue;
                const arch = String(r.archetype || '').trim().toLowerCase();
                if (!arch) continue;
                const set = String(r.set_code || '').toUpperCase().trim();
                const num = String(r.set_number || '').trim();
                if (!set || !num) continue;
                const key = `${set}|${num}`;
                const name = String(r.card_name || '').trim();
                if (!map.has(arch)) map.set(arch, []);
                map.get(arch).push({ key, name });
            }
            window._archetypeCardMap = map;
            window._archetypeCardMapTag = cacheTag;
            return map;
        }

        // Per-opponent capability matchup cap. A single matchup can't
        // swing WR by more than this many points regardless of how
        // many strong tech interactions fire. Two unique tech wins
        // (e.g. ex-immunity bypass + KO-prevention bypass) can stack
        // up to the cap; a third doesn't push further.
        const _CAPABILITY_BONUS_CAP = 15;

        // Computes detected matchups + WR bonuses for each opponent
        // in the predicted field. Pure data — no DOM writes. The
        // caller folds winsBonus into paired[].userWr before
        // rendering the summary/table, then passes the data into
        // _renderCapabilityTechSection for the narrative list. Logs
        // are unconditional console.log calls (devLog is silenced in
        // production) so the trail is visible during diagnostics.
        async function _computeCapabilityBonuses(pairedOpponents) {
            const log = (...a) => console.log('[CapabilityDetector]', ...a);
            if (typeof window.CardCapabilityEngine === 'undefined') {
                log('window.CardCapabilityEngine undefined — script not loaded?');
                return null;
            }
            const userDeckCards = _userDeckCardKeys();
            log('user deck cards parsed:', userDeckCards.length, userDeckCards.slice(0, 4));
            if (userDeckCards.length === 0) return null;

            const cardEffectsIndex = (typeof window._loadCardEffectsIndex === 'function')
                ? await window._loadCardEffectsIndex()
                : (window._cardEffectsIndex || null);
            log('cardEffectsIndex size:', cardEffectsIndex && cardEffectsIndex.size);
            if (!cardEffectsIndex || !cardEffectsIndex.size) return null;

            const archetypeCardMap = _buildArchetypeCardMap();
            log('archetypeCardMap keys:', archetypeCardMap.size, 'sample:', Array.from(archetypeCardMap.keys()).slice(0, 5));

            const fieldArchetypes = new Map();
            const lookupMisses = [];
            for (const p of pairedOpponents) {
                const k = (p.opponentKey || p.opponent || '').toLowerCase();
                const cards = archetypeCardMap.get(k);
                if (cards && cards.length) {
                    fieldArchetypes.set(p.opponent, cards);
                } else {
                    lookupMisses.push(k);
                }
            }
            log('field archetypes matched:', fieldArchetypes.size, '/ misses:', lookupMisses);

            const lang = (typeof getLang === 'function') ? getLang() : 'en';
            let detected;
            try {
                detected = await window.CardCapabilityEngine.detectMatchups({
                    userDeckCards,
                    archetypeCardMap: fieldArchetypes,
                    cardEffectsIndex,
                    lang,
                });
            } catch (err) {
                console.error('[CapabilityDetector] runtime error:', err);
                return null;
            }
            log('detected matchups for opponents:', detected ? detected.size : 0);
            if (!detected || detected.size === 0) return new Map();

            /* BIS ZUM 05.09.2026 KONNTE DIESE ZAHL NICHT FALLEN.
               Hier stand `matchups.filter(m => m.result === 'attacker_wins')`
               und darunter `if (wins.length === 0) continue`. Beides zusammen
               warf die Gegenrichtung weg, BEVOR gerechnet wurde: eine
               `defender_wins`-Zeile — der Gegner schaltet unseren Plan ab —
               konnte den Wert nicht mehr erreichen. data/card_capability_
               interactions.json enthaelt genau so eine Zeile
               (attack.bench_damage vs. ability.bench_protection,
               matchup_value -3), und sie ist nie angekommen.

               Zusammen mit dem stets nicht-negativen Kategorienbonus weiter
               oben war das angezeigte Delta damit MATHEMATISCH nie negativ.
               Die Zweige fuer den fallenden Pfeil und die rote Pille waren
               toter Code. Wer zehn Tech-Karten anheftet, sah eine gruene
               Pille — auch fuer ein Deck, das gerade seine Sucher verloren
               hat.

               Jetzt zaehlen beide Richtungen in dieselbe Summe, und der
               Deckel gilt symmetrisch. Getrennt bleibt nur die ANZEIGE:
               die Erzaehlliste darunter heisst "deine Techs gegen das Feld"
               und zeigt weiter die Siege; die Gegenrichtung steht als eigene
               Liste daneben, damit ein Minus nicht unerklaert im Raum haengt.
               `neutral` bleibt draussen — ein mehrdeutiger Ausgang ist keine
               Aussage.

               Was diese Zahl weiterhin NICHT enthaelt: den Konsistenzpreis
               der Tech-Karten. Vier Tech-Slots sind vier gestrichene Sucher,
               und das steht in __totalConsistencyScore, nicht hier. Der
               Hinweistext sagt das jetzt ausdruecklich. */
            const out = new Map();
            for (const [oppName, matchups] of detected.entries()) {
                const wins     = matchups.filter(m => m.result === 'attacker_wins');
                const verluste = matchups.filter(m => m.result === 'defender_wins');
                if (wins.length === 0 && verluste.length === 0) continue;
                // Derselbe Interaktions-Tag, von mehreren Karten ausgeloest,
                // zaehlt einmal: zwei ignores_effects-Angreifer sind nicht
                // der doppelte Sieg, nur der redundantere Zugriff.
                const seenInteractions = new Set();
                let totalBonus = 0;
                for (const m of wins.concat(verluste)) {
                    if (seenInteractions.has(m.interactionTag)) continue;
                    seenInteractions.add(m.interactionTag);
                    totalBonus += (m.matchupValue || 0);
                }
                const capped = Math.max(-_CAPABILITY_BONUS_CAP,
                                        Math.min(totalBonus, _CAPABILITY_BONUS_CAP));
                out.set(oppName, {
                    matchups: wins,
                    gegenrichtung: verluste,
                    winsBonus: capped,
                    winsBonusRaw: totalBonus,
                });
            }
            log('attacker_wins matchups after filter:', out.size, 'opponents');
            return out;
        }

        /* ══════════════════════════════════════════════════════════
         * BELEGT / UNBELEGT — 07.09.2026
         *
         * ENTSCHEIDUNG DES BETREIBERS, woertlich: "Empfehlungen auf
         * das begrenzen, was belegt ist, Rest offen als 'keine Daten'
         * anschreiben."
         *
         * BEFUND DER ABNAHME: diese Liste zeigte je Zeile NUR die
         * `confidence`. Das ist eine Aussage ueber die SICHERHEIT DER
         * ABLEITUNG aus dem Kartentext und wird als Aussage ueber die
         * Karte gelesen. Weder die Quelle noch ihre Version noch ihr
         * Stand standen irgendwo, und die Zahl der Partien hinter dem
         * Matchup auch nicht — obwohl sie hier, anders als im Tech
         * Lab, wirklich vorliegt: der Nutzer hat ein Deck, der Gegner
         * ist ein Deck, und die Stichprobe der Paarung steht in
         * derselben Datei, aus der die Siegquote daneben kommt.
         *
         * Die Worte sind dieselben wie im Build-vs-Assistenten
         * (js/app-anti-tech.js) — derselbe Sachverhalt soll an jeder
         * Stelle gleich heissen.
         * ═══════════════════════════════════════════════════════════ */
        const UV_BELEG_QUELLE = 'data/card_capability_interactions.json';
        let _uvRegelstand = null;

        function _uvText(key, de) {
            const v = (typeof t === 'function') ? t(key) : null;
            return (v && v !== key) ? v : de;
        }

        function _ensureUvRegelstand() {
            if (_uvRegelstand) return Promise.resolve(_uvRegelstand);
            return fetch('./' + UV_BELEG_QUELLE, { cache: 'no-cache' })
                .then(r => r.ok ? r.json() : null)
                .catch(() => null)
                .then(d => {
                    _uvRegelstand = {
                        version:   (d && d.version) || null,
                        datum:     (d && d.generated_at) || null,
                        paarungen: (d && Array.isArray(d.interactions)) ? d.interactions.length : 0
                    };
                    return _uvRegelstand;
                });
        }

        // ISO -> deutsches Datum. Unbekanntes bleibt unbekannt statt zu
        // einem erfundenen Datum zu werden.
        function _uvBelegDatum(iso) {
            const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(iso || '').trim());
            if (!m) return _uvText('antiTech.belegDatumUnbekannt', 'Datum unbekannt');
            const de = (typeof getLang === 'function' ? getLang() : 'de') === 'de';
            return de ? `${m[3]}.${m[2]}.${m[1]}` : `${m[1]}-${m[2]}-${m[3]}`;
        }

        /* Partien je Gegner, gelesen aus derselben Datei, aus der die
           Siegquoten in der Tabelle darunter kommen. Nur gelesen, nicht
           gerechnet. */
        function _uvPartienByOpponent(archetype) {
            const map = new Map();
            const rows = (typeof window !== 'undefined') ? window.currentMetaMatchupData : null;
            const arch = String(archetype || '').trim();
            if (!Array.isArray(rows) || !arch) return map;
            const ziel     = arch.toLowerCase();
            const gestutzt = stripExSuffix(arch).trim().toLowerCase();
            for (const r of rows) {
                const d = String(r.deck_name || '').trim().toLowerCase();
                if (d !== ziel && d !== gestutzt) continue;
                const opp = String(r.opponent || '').trim();
                if (!opp) continue;
                const n = parseInt(String(r.total_games || '').replace(/[^0-9]/g, ''), 10);
                if (Number.isFinite(n) && !map.has(opp.toLowerCase())) map.set(opp.toLowerCase(), n);
            }
            return map;
        }

        /* Der sichtbare Satz je Zeile. `interactionTag` ist der Beleg:
           er benennt die Paarung aus der Regelbasis und ist
           nachschlagbar. Eine Zeile ohne ihn ist abgeleitet — sie wird
           nicht zum Befund erklaert. */
        function _uvBelegSatz(m, partien) {
            if (!m || !m.interactionTag) {
                return _uvText('antiTech.belegNein', 'unbelegt')
                    + ' · ' + _uvText('antiTech.belegHeuristik',
                        'aus dem Kartentext abgeleitet, nicht an Matches gemessen');
            }
            const st = _uvRegelstand || { version: null, datum: null, paarungen: 0 };
            const teile = [_uvText('antiTech.belegJa', 'belegt')];
            teile.push(UV_BELEG_QUELLE.replace(/^data\//, '') + (st.version ? ' v' + st.version : ''));
            teile.push(_uvText('antiTech.belegStand', 'Stand') + ' ' + _uvBelegDatum(st.datum));
            const n = Number(partien) || 0;
            teile.push(n > 0
                ? _uvText('antiTech.belegPartien', 'Matchup aus {n} Matches').replace('{n}', String(n))
                : _uvText('antiTech.belegOhnePartien', 'Matchzahl des Matchups nicht bekannt'));
            return teile.join(' · ');
        }

        function _uvBelegKlasse(m) {
            return (m && m.interactionTag) ? 'uv-tech-beleg-ja' : 'uv-tech-beleg-nein';
        }

        // Renders the "Detected tech matchups" narrative list using
        // pre-computed capability data from _computeCapabilityBonuses.
        // Pure DOM — no engine calls, no data computation.
        function _renderCapabilityTechSection(capabilityData, archetype) {
            const container = document.getElementById('currentMetaUserVsVanillaDetectedTech');
            if (!container) return;
            const header = t('matchup.detectedTechHeader') || 'Detected tech interactions';
            // Empty state: hide the section entirely so the user isn't
            // confronted with a header + "none" message that adds no
            // value when the deck simply has no card-text interactions
            // against the predicted field. Was a dev-facing note about
            // the matcher's foundation / regex library — pure noise for
            // anyone who isn't building the engine.
            if (!capabilityData || capabilityData.size === 0) {
                container.innerHTML = '';
                return;
            }
            const confidenceLabel = (c) => {
                if (c === 'high')   return t('matchup.techConfidenceHigh')   || 'high confidence';
                if (c === 'medium') return t('matchup.techConfidenceMedium') || 'medium confidence';
                return t('matchup.techConfidenceLow') || 'low confidence';
            };
            /* SEIT DIE GEGENRICHTUNG ZAEHLT, MUSS SIE AUCH DASTEHEN.
               Am 05.09.2026 wurde die Rechnung repariert: `defender_wins`
               (der Gegner schaltet unseren Plan ab) zaehlt seither in
               dieselbe Summe wie unsere Siege. Diese Liste hier bekam
               aber weiter nur `data.matchups` — also nur die Siege. Fuer
               einen Gegner, bei dem AUSSCHLIESSLICH die Gegenrichtung
               feuert, stand deshalb eine Ueberschrift ueber einer leeren
               Liste, und die Zaehlung oben ("Erkannte Tech-Interaktionen
               (16)") zaehlte ihn mit. Live gefunden: 16 von 19 Gegnern
               mit leerer Liste und einem Minus, das niemand erklaeren
               konnte.

               Jetzt werden beide Richtungen gerendert, jede mit ihrem
               Vorzeichen — und wer gar nichts Anzeigbares hat, faellt aus
               der Liste UND aus der Zaehlung. */
            const items = [];
            let gezaehlt = 0;
            const partienJeGegner = _uvPartienByOpponent(archetype);
            for (const [oppName, data] of capabilityData.entries()) {
                const siege  = data.matchups || [];
                const gegen  = data.gegenrichtung || [];
                if (siege.length === 0 && gegen.length === 0) continue;
                gezaehlt += 1;
                const b = data.winsBonus;
                const bonusBadge = (typeof b === 'number' && b !== 0)
                    ? ` <span class="uv-tech-bonus${b < 0 ? ' uv-tech-bonus-neg' : ''}">${
                        b > 0 ? '+' : ''}${String(b).replace('.', ',')}pts</span>`
                    : '';
                const partien = partienJeGegner.get(String(oppName || '').trim().toLowerCase());
                /* Die Einordnung steht IN der Zeile, in eigener Schrift
                   — nicht in einem title-Attribut: was im Tooltip
                   steht, liest auf dem Telefon niemand. */
                const zeile = (m, richtung) =>
                    `<li class="uv-tech-line uv-tech-${m.confidence} uv-tech-${richtung}">`
                    + `${escapeHtml(m.narrative)} <span class="uv-tech-meta">(${
                        escapeHtml(confidenceLabel(m.confidence))})</span>`
                    + `<span class="uv-tech-beleg ${_uvBelegKlasse(m)}" style="display:block;font-size:0.8em;line-height:1.3;opacity:0.85">${
                        escapeHtml(_uvBelegSatz(m, partien))}</span></li>`;
                items.push(`<li class="uv-tech-opp"><strong>vs ${escapeHtml(oppName)}</strong>${bonusBadge}<ul class="uv-tech-list">${
                    siege.map(m => zeile(m, 'pro')).join('')
                    + gegen.map(m => zeile(m, 'contra')).join('')
                }</ul></li>`);
            }
            if (items.length === 0) {
                container.innerHTML = '';
                return;
            }
            /* Das Alter der Datenbasis steht UEBER der Liste. Fuenf
               Paarungen vom Mai sind eine Aussage ueber die Abdeckung —
               wer sie nicht kennt, haelt eine kurze Liste fuer "mehr
               gibt es nicht". */
            const _st = _uvRegelstand || { version: null, datum: null, paarungen: 0 };
            const _kopf = _uvText('antiTech.belegKopf',
                'Regelbasis: {datei}{version} · Stand {datum} · {n} Matchups. '
              + 'Alles darüber hinaus ist aus Kartentexten abgeleitet und als unbelegt gekennzeichnet.')
                .replace('{datei}', UV_BELEG_QUELLE.replace(/^data\//, ''))
                .replace('{version}', _st.version ? ' v' + _st.version : '')
                .replace('{datum}', _uvBelegDatum(_st.datum))
                .replace('{n}', String(_st.paarungen));
            container.innerHTML = `
                <div class="uv-tech-section">
                    <h4 class="uv-tech-title">${escapeHtml(header)} <span class="uv-tech-count">(${gezaehlt})</span></h4>
                    <div class="uv-tech-beleg-kopf" style="margin:0 0 8px;font-size:0.85em;line-height:1.35;opacity:0.85">${escapeHtml(_kopf)}</div>
                    <ul class="uv-tech-opp-list">${items.join('')}</ul>
                </div>`;
            console.log('[CapabilityDetector] rendered section:', gezaehlt, 'of',
                capabilityData.size, 'opponent groups (rest had nothing to show)');
        }

        // Card-by-card diff between the user's current deck and the
        // baseline Vanilla snapshot captured the last time
        // autoCompleteConsistency ran. Renders into
        // #currentMetaUserVsVanillaCardDiff. Falls back to an empty
        // state when no Vanilla snapshot exists for this source yet.
        function _renderCardDiffSection(archetype) {
            const container = document.getElementById('currentMetaUserVsVanillaCardDiff');
            if (!container) return;

            const baseline = (window.lastVanillaDeck && window.lastVanillaDeck.currentMeta) || null;
            if (!baseline) {
                container.innerHTML = `
                    <div class="uv-card-diff-empty">
                        ${t('matchup.userVsVanillaDiffNoBaseline') || 'Run Consistency Generate to capture a Vanilla baseline — the card-level diff appears here once you start editing.'}
                    </div>`;
                return;
            }

            // Per-card counts in user's deck, keyed by base card name
            // (set/print stripped). Aggregates across multiple prints
            // of the same card.
            const userByName = new Map();
            const deck = (typeof window !== 'undefined' && window.currentMetaDeck) || {};
            Object.entries(deck).forEach(([key, count]) => {
                if ((count || 0) <= 0) return;
                const m = String(key).match(/^(.+?)\s*\(/);
                const base = (m ? m[1] : key).trim();
                if (!base) return;
                userByName.set(base, (userByName.get(base) || 0) + count);
            });

            // Build the diff set by union of card names from both
            // sides. Skip the internal __ keys captured alongside the
            // snapshot (e.g. __archetype, __capturedAt).
            const allNames = new Set();
            Object.keys(baseline).forEach(k => { if (!k.startsWith('__')) allNames.add(k); });
            userByName.forEach((_v, k) => allNames.add(k));

            const diffs = [];
            allNames.forEach(name => {
                const userCount = userByName.get(name) || 0;
                const vanillaCount = baseline[name] || 0;
                const delta = userCount - vanillaCount;
                if (delta === 0) return;
                diffs.push({ name, userCount, vanillaCount, delta });
            });

            // Banner showing whether the snapshot matches the
            // currently-selected archetype. If the user generated for
            // archetype A and then switches to archetype B, the diff
            // is meaningless — flag it instead of silently misleading.
            const baselineArch = baseline.__archetype || null;
            const archMismatch = baselineArch &&
                                  baselineArch.trim().toLowerCase() !== archetype.trim().toLowerCase();
            const mismatchBanner = archMismatch
                ? `<div class="uv-card-diff-mismatch">${
                    (t('matchup.userVsVanillaDiffMismatch') || 'Vanilla baseline was captured for "{src}" — run Consistency Generate for "{tgt}" to refresh.')
                        .replace('{src}', baselineArch).replace('{tgt}', archetype)
                }</div>`
                : '';

            if (diffs.length === 0) {
                container.innerHTML = `
                    ${mismatchBanner}
                    <div class="uv-card-diff-empty">
                        ${t('matchup.userVsVanillaDiffMatch') || 'Your deck matches the Vanilla baseline card-for-card.'}
                    </div>`;
                return;
            }

            diffs.sort((a, b) => Math.abs(b.delta) - Math.abs(a.delta) || a.name.localeCompare(b.name));

            const added = diffs.filter(d => d.delta > 0);
            const removed = diffs.filter(d => d.delta < 0);

            const renderEntry = (d) => {
                const cls = d.delta > 0 ? 'uv-diff-add' : 'uv-diff-rem';
                const sign = d.delta > 0 ? '+' : '';
                return `<li class="${cls}">
                    <span class="uv-diff-delta">${sign}${d.delta}</span>
                    <span class="uv-diff-name">${escapeHtml(d.name)}</span>
                    <span class="uv-diff-counts">${d.userCount} / ${d.vanillaCount}</span>
                </li>`;
            };

            const heading = t('matchup.userVsVanillaDiffHeading') || 'Card diff vs Vanilla';
            const subHeading = t('matchup.userVsVanillaDiffSub') || 'user / vanilla';
            const addedLabel = t('matchup.userVsVanillaDiffAdded') || 'Added vs Vanilla';
            const removedLabel = t('matchup.userVsVanillaDiffRemoved') || 'Cut vs Vanilla';

            container.innerHTML = `
                ${mismatchBanner}
                <div class="uv-card-diff-header">
                    <h4 class="uv-card-diff-title">${heading}</h4>
                    <span class="uv-card-diff-sub">${subHeading}</span>
                </div>
                <div class="uv-card-diff-grid">
                    ${added.length > 0 ? `<div class="uv-card-diff-col">
                        <div class="uv-card-diff-col-label uv-diff-add-label">${addedLabel} (${added.length})</div>
                        <ul class="uv-card-diff-list">${added.map(renderEntry).join('')}</ul>
                    </div>` : ''}
                    ${removed.length > 0 ? `<div class="uv-card-diff-col">
                        <div class="uv-card-diff-col-label uv-diff-rem-label">${removedLabel} (${removed.length})</div>
                        <ul class="uv-card-diff-list">${removed.map(renderEntry).join('')}</ul>
                    </div>` : ''}
                </div>`;
        }

        // Expose so deck-mutation callbacks can re-trigger the panel
        // without forcing the user to reselect the archetype.
        if (typeof window !== 'undefined') {
            window.refreshUserVsVanillaPanel = () => {
                try {
                    const sel = document.getElementById('currentMetaArchetypeSelect');
                    const archetype = (sel && sel.value) || window.currentMetaArchetype;
                    if (archetype && archetype !== 'all') renderUserVsVanillaPanel(archetype);
                } catch (e) { devLog('[UserVsVanilla] refresh failed:', e); }
            };
        }

        // WR → CSS class for the color-coded pill. Thresholds match the
        // legend strip rendered below the table.
        function wrColorClass(wr) {
            if (wr >= 60) return 'wr-strong-pos';
            if (wr >= 53) return 'wr-pos';
            if (wr >= 47) return 'wr-neutral';
            if (wr >= 40) return 'wr-neg';
            return 'wr-strong-neg';
        }
        // escapeHtml stand hier ein zweites Mal, gleicher Name, obere
        // Ebene, spaeteres Laden - es ueberschrieb still die Fassung
        // aus app-utils.js. Jetzt gibt es nur noch die eine dort.

        /* ── DIE GEGNERSUCHE LIEST DIE REGISTRY, NICHT MEHR window.matchupData_* ──
         *
         * BEFUND A-F4.25 / A-F4.26 (07.09.2026, live gemessen): das
         * Auswahlfeld unter "Gegner-Matchup auswaehlen" blieb leer, und das
         * Matchup-Detail darunter erschien nie — nicht einmal der
         * "keine Daten"-Zweig.
         *
         * ZWEI URSACHEN, BEIDE NACHGEMESSEN.
         *
         * 1. Der Block hier las `window['matchupData_' + Deckname]`. Diese
         *    Globals gibt es seit dem Umbau in js/app-meta-cards.js nicht
         *    mehr: dort stand frueher ein <script>-Block aus der
         *    Scraper-HTML, der sie setzte (829 KB HTML fuer 50 KB Daten,
         *    ausgefuehrt wie eval). Er ist ersatzlos entfallen; die
         *    Matchups kommen jetzt aus derselben Quelle als CSV und liegen
         *    in `window._matchupRegistry` (app-meta-cards.js, Z. 1333).
         *    `grep -rn "matchupData_" js/` findet nur noch LESENDE Stellen —
         *    keine einzige, die sie schreibt.
         *
         * 2. Selbst ein Treffer waere unsichtbar geblieben. Der Behaelter
         *    #currentMetaMatchupDetails traegt in css/city-league.css:1219
         *    `display: none` auf der GRUNDKLASSE, und die Anzeigefunktion
         *    entfernte nur `d-none` — eine Klasse, die dort nie stand.
         *    Nachgesehen: es gibt keine zweite Regel fuer diese Klasse in
         *    css/ und keine im Markup. Also wird die Anzeige hier per
         *    Inline-Stil erzwungen. Das ist genau das Muster, das dieses
         *    Projekt sich sonst als Falle notiert (js/deck-analysis-shared.js)
         *    — hier ist es die einzige verbleibende Moeglichkeit, weil
         *    css/ und index.html in dieser Runde gesperrt sind. Steht der
         *    Behaelter eines Tages ohne `display:none` da, schadet der
         *    Inline-Stil nicht.
         *
         * DIE QUELLE IST IN BEIDEN FAELLEN DIESELBE DATEI:
         * data/limitless_online_decks_matchups.csv. Die Registry ist der
         * erste Weg (sie traegt Bilanz und Partienzahl bereits aufbereitet);
         * fehlt sie, weil app-meta-cards.js auf dieser Seite noch nicht
         * gelaufen ist, greift derselbe Datensatz aus
         * window.currentMetaMatchupData — die Rohzeilen, die DIESE Datei
         * oben selbst laedt. Kein dritter Zahlenweg.
         *
         * GEMESSEN am 07.09.2026 an data/limitless_online_decks_matchups.csv:
         * 1.716 Zeilen, 100 Decks. data/limitless_online_decks.csv fuehrt
         * 136 Decks — 36 davon haben KEINE einzige Matchup-Zeile. Fuer die
         * sagt die Oberflaeche das jetzt hin, mit Deckname und Dateiname,
         * statt ein leeres Feld anzubieten.
         */

        /** Gross-/Kleinschreibung egal, sonst exakt. Wie findKey() in
         *  js/app-archetype-card.js — die Tierliste schreibt klein. */
        function _cmRegistrySchluessel(reg, name) {
            if (!reg || !name) return null;
            if (reg[name]) return name;
            const gesucht = String(name).toLowerCase();
            return Object.keys(reg).find(k => k.toLowerCase() === gesucht) || null;
        }

        /**
         * EINE Schreibweise fuer die Siegquote einer Paarung.
         *
         * Der Wert ist win_rate_numeric aus
         * data/limitless_online_decks_matchups.csv, also S/(S+N)
         * (Konvention ohneUnentschieden). Hier stand bis zum
         * 07.09.2026 „Win %“ — der Name, den
         * js/win-rate-konvention.js den Matchpunkten vorbehaelt
         * (Befund B2). Diese Funktion setzt nur die Schreibweise,
         * die Beschriftung steht in selectCurrentMetaOpponent().
         *
         * BEFUND B3 (Abnahme 07.09.2026): dieselbe Zahl kam in zwei
         * Schreibweisen auf dieselbe Stelle. Der Registry-Weg reichte
         * `win_rate` aus js/app-meta-cards.js durch — dort gebaut als
         * `wrNum.toFixed(2) + '%'`, also "68.73%" mit PUNKT. Der
         * CSV-Rueckfall haengte das Prozentzeichen an den Rohwert der
         * Datei, die "68,73" mit KOMMA fuehrt. Angezeigt wurden beide
         * unveraendert in derselben Zelle (selectCurrentMetaOpponent).
         * Im deutschen Text ist der Punkt konventionswidrig.
         *
         * js/app-meta-cards.js gehoert einem anderen Arbeitspaket, also
         * wird der Rohwert dort NICHT angefasst: die Anzeige wird hier
         * aus `win_rate_numeric` gebildet — der Zahl, die beide Wege
         * ohnehin schon fuehren. Damit gibt es genau eine Stelle, an der
         * die Schreibweise entsteht.
         *
         * @param {number} zahl  Siegquote als Zahl (68.73)
         * @param {*} roh        Rohwert, nur als Rueckfall wenn `zahl`
         *                       keine Zahl ist — geraten wird nichts.
         */
        function _cmWinProzentText(zahl, roh) {
            /* Number(null) ist 0 — ein fehlender Wert darf hier nicht als
               "0,00 %" dastehen. Dieselbe Vorsichtsmassnahme wie in
               zahlLokal() (js/app-utils.js). */
            if (zahl === null || zahl === undefined || zahl === '') {
                return String(roh == null ? '' : roh);
            }
            const n = Number(zahl);
            if (!Number.isFinite(n)) return String(roh == null ? '' : roh);
            const de = (typeof getLang === 'function') && getLang() === 'de';
            const s = (typeof zahlLokal === 'function') ? zahlLokal(n, 2) : n.toFixed(2);
            return de ? `${s} %` : `${s}%`;
        }

        /**
         * Die Gegnerliste eines Archetyps, aus der Registry oder ersatzweise
         * aus den Rohzeilen derselben CSV.
         *
         * @returns {{liste: Array, quelle: string}} quelle ist
         *          'registry' | 'csv' | 'keine' — sie steht spaeter im
         *          Hinweis, damit nachvollziehbar bleibt, woher die Zahlen
         *          kommen.
         */
        function currentMetaGegnerliste(archetype) {
            if (!archetype) return { liste: [], quelle: 'keine' };
            const ohneEx = (typeof stripExSuffix === 'function')
                ? stripExSuffix(archetype) : archetype;

            // 1. Registry (js/app-meta-cards.js). Erst der Name wie
            //    ausgewaehlt, dann ohne "ex" — Limitless fuehrt
            //    "Ceruledge", das Auswahlfeld kennt "Ceruledge Ex".
            const reg = (typeof window !== 'undefined' && window._matchupRegistry) || null;
            if (reg) {
                const key = _cmRegistrySchluessel(reg, archetype)
                         || _cmRegistrySchluessel(reg, ohneEx);
                if (key && reg[key]) {
                    const liste = Object.keys(reg[key]).filter(Boolean).sort().map(gegner => {
                        const e = reg[key][gegner] || {};
                        return {
                            opponent: gegner,
                            // B3: EINE Schreibweise, aus der Zahl gebildet.
                            win_rate: _cmWinProzentText(e.win_rate_numeric, e.win_rate),
                            win_rate_numeric: e.win_rate_numeric,
                            record: e.record,
                            total_games: e.total_games,
                        };
                    });
                    if (liste.length) return { liste, quelle: 'registry' };
                }
            }

            // 2. Dieselbe Datei als Rohzeilen — window.currentMetaMatchupData
            //    wird oben in loadCurrentMetaAnalysis() aus
            //    limitless_online_decks_matchups.csv geladen.
            const rows = (typeof window !== 'undefined') ? window.currentMetaMatchupData : null;
            if (Array.isArray(rows) && rows.length) {
                const ziel = String(archetype).trim().toLowerCase();
                const zielOhneEx = String(ohneEx).trim().toLowerCase();
                const liste = rows.filter(r => {
                    const d = String(r.deck_name || '').trim().toLowerCase();
                    return d === ziel || d === zielOhneEx;
                }).map(r => {
                    const zahl = (typeof parseLocaleNumber === 'function')
                        ? parseLocaleNumber(r.win_rate || '0', 0) : 0;
                    return {
                        opponent: String(r.opponent || '').trim(),
                        win_rate: _cmWinProzentText(zahl, r.win_rate),
                        win_rate_numeric: zahl,
                        record: r.record,
                        total_games: parseInt(r.total_games || '0', 10) || 0,
                    };
                }).filter(m => m.opponent)
                  .sort((a, b) => a.opponent.localeCompare(b.opponent));
                if (liste.length) return { liste, quelle: 'csv' };
            }

            /* BEFUND B2 (Abnahme 07.09.2026): hier stand fuer JEDEN
               leeren Ausgang 'keine', und der Text darunter behauptete
               dann, das Deck komme in der Datei nicht vor. Ausgefuehrt
               ohne Registry UND ohne window.currentMetaMatchupData stand
               fuer Dragapult auf der Seite, es gebe dort keine
               Gegner-Paarungen — die Datei fuehrt fuer Dragapult 20.
               Bei einem echten Ladefehler ist das eine nachweislich
               falsche Aussage ueber eine Datei.

               Also drei leere Zustaende statt einem, und jeder sagt, was
               er wirklich weiss:
                 'keine'         geladene Zeilen da, dieses Deck nicht drin
                 'leer-geladen'  geladen, aber die Zeilenmenge ist leer
                 'nicht-geladen' es liegt gar keine Zeilenmenge vor */
            if (!Array.isArray(rows)) return { liste: [], quelle: 'nicht-geladen' };
            if (rows.length === 0) return { liste: [], quelle: 'leer-geladen' };
            return { liste: [], quelle: 'keine' };
        }

        /**
         * Der leere Ausgang der Gegnerliste, in Worten.
         *
         * Getrennt von der Anzeige, damit er ausgefuehrt geprueft werden
         * kann — und damit an EINER Stelle steht, welcher Zustand welchen
         * Satz bekommt.
         */
        function _cmGegnerLeerText(archetype, quelle) {
            const de = (typeof getLang === 'function') && getLang() === 'de';
            const q = 'data/limitless_online_decks_matchups.csv';
            if (quelle === 'nicht-geladen') {
                return de
                    ? `Die Gegner-Matchups sind auf dieser Seite noch nicht geladen (${q}). `
                      + `Über die Gegner von „${archetype}“ sagt die leere Auswahl deshalb nichts — `
                      + `das ist ein Ladezustand, kein Befund über das Deck.`
                    : `Opponent pairings have not been loaded on this page yet (${q}). `
                      + `The empty list therefore says nothing about “${archetype}” — `
                      + `this is a loading state, not a finding about the deck.`;
            }
            if (quelle === 'leer-geladen') {
                return de
                    ? `${q} wurde geladen, enthält aber keine einzige Zeile. `
                      + `Deshalb steht hier für „${archetype}“ nichts — geprüft ist damit nur die Datei, nicht das Deck.`
                    : `${q} was loaded but carries no rows at all. `
                      + `Hence nothing for “${archetype}” — that tests the file, not the deck.`;
            }
            return de
                ? `Für „${archetype}“ stehen in ${q} keine Gegner-Matchups. Deshalb ist die Auswahl leer — es ist kein Ladefehler.`
                : `No opponent pairings for “${archetype}” in ${q}. That is why the list is empty — not a loading error.`;
        }

        /**
         * Fuellt Auswahlfeld und Zwischenspeicher der Gegnersuche.
         *
         * Wird auf JEDEM Weg durch renderCurrentMetaMatchups() aufgerufen —
         * auch auf dem CSV-Ersatzweg und dem Weg ohne Daten. Vorher stand
         * dieser Block hinter zwei `return`s: fuer jedes Deck, das nicht in
         * der vorgeladenen Scraper-HTML steht, wurde er nie erreicht.
         */
        function fuelleCurrentMetaGegnerauswahl(archetype) {
            const dropdown = document.getElementById('currentMetaOpponentDropdown');
            const detailsEl = document.getElementById('currentMetaMatchupDetails');
            const sucheEl = document.getElementById('currentMetaOpponentSearch');
            if (!dropdown) return { liste: [], quelle: 'keine' };

            const de = (typeof getLang === 'function') && getLang() === 'de';
            const { liste, quelle } = currentMetaGegnerliste(archetype);
            window.currentMetaDeckMatchups = liste;
            window.currentMetaDeckMatchupsQuelle = quelle;

            if (sucheEl) sucheEl.value = '';
            const versteckt = document.getElementById('currentMetaOpponentSelected');
            if (versteckt) versteckt.value = '';

            if (!liste.length) {
                /* STILLE AUSFAELLE SIND VERBOTEN. Ein leeres Auswahlfeld
                   sieht aus wie ein Ladefehler; der wahre Grund ist meist,
                   dass dieses Deck in der Matchup-Datei gar nicht vorkommt
                   (36 von 136 Decks, gemessen am 07.09.2026). Also steht
                   der Grund da, mit Deckname und Datei.

                   WELCHER Grund, entscheidet _cmGegnerLeerText() aus dem
                   Zustand — bis zum Befund B2 stand hier fuer jeden
                   leeren Ausgang derselbe Satz, auch fuer den Ladefehler. */
                const text = _cmGegnerLeerText(archetype, quelle);
                dropdown.innerHTML = '<div class="cm-gegner-leer" style="padding: 10px; color: var(--ink-2, #444); font-weight: 500;">'
                    + escapeHtml(text) + '</div>';
                if (detailsEl) {
                    detailsEl.innerHTML = '<p class="cm-gegner-leer-hinweis" style="margin:0; color: var(--ink-2, #444); font-weight:500;">'
                        + escapeHtml(text) + '</p>';
                    detailsEl.classList.remove('d-none');
                    // Siehe Kopf dieses Blocks: die Grundklasse traegt
                    // display:none in css/city-league.css.
                    detailsEl.style.display = 'block';
                }
                return { liste, quelle };
            }

            /* ZWEIMAL MASKIEREN, UND ZWAR IN DIESER REIHENFOLGE.
               Der Name landet im onclick-Attribut: erst als
               JS-Zeichenkette (Apostroph), dann als Attributwert (spitze
               Klammern, Anfuehrungszeichen). Die alte Fassung schrieb
               '${opponent}' voellig roh hinein — Deck- und Gegnernamen
               kommen aus einer Scraper-Datei, nicht aus dem Repo. */
            dropdown.innerHTML = liste.map(m => {
                const jsName = escapeHtml(escapeJsStr(m.opponent));
                return `<div class="opponent-option" data-value="${escapeHtml(m.opponent)}"`
                    + ` onclick="selectCurrentMetaOpponent(this, '${jsName}')"`
                    + ` style="padding: 10px; cursor: pointer; border-bottom: 1px solid #eee; transition: background 0.2s;">`
                    + `${escapeHtml(m.opponent)}</div>`;
            }).join('');

            // Das Detail gehoert erst nach einer Auswahl dorthin. Ein
            // stehengebliebenes Detail des vorigen Decks waere schlimmer
            // als keins.
            if (detailsEl) {
                detailsEl.innerHTML = '';
                detailsEl.classList.add('d-none');
                detailsEl.style.display = 'none';
            }
            return { liste, quelle };
        }

        function zeigeCmMatchupTabelle(archetype) {
            const ziel = document.getElementById('currentMetaMatchupTabelle');
            const abschnitt = document.getElementById('currentMetaMatchupsSection');
            const titel = document.getElementById('currentMetaMatchupsTitle');
            if (!ziel || !abschnitt || typeof window.renderArchetypeMatchupTabelle !== 'function') return;
            window.renderArchetypeMatchupTabelle(ziel, archetype).then(() => {
                if (titel) {
                    titel.textContent = 'Matchups · ' + archetype;
                    // UI-141: Legende und Hinweise der Tabelle liegen im Register
                    // (js/app-archetype-card.js, hinweiseHtml) — der Professor-Eich-
                    // Knopf dazu steht in der Ueberschrift, wie bei den Kennzahlen.
                    const AI = window.DsAbschnittInfo;
                    if (AI && typeof AI.hat === 'function' && AI.hat('arc-mu-hinweise-embed')) {
                        titel.insertAdjacentHTML('beforeend', ' ' + AI.knopfHtml('arc-mu-hinweise-embed', 'Matchups'));
                    }
                }
                abschnitt.classList.remove('d-none');
            }).catch(e => console.error('[FE-62] Matchup-Tabelle:', e));
        }

        // Render best/worst matchups for Current Meta - extract directly from loaded HTML (1:1 copy)
        function renderCurrentMetaMatchups(archetype) {
            const deckStats = window.currentMetaDeckStats || [];
            const matchupsSection = document.getElementById('currentMetaMatchupsSection');
            const bestTable = document.getElementById('currentMetaBestMatchups');
            const worstTable = document.getElementById('currentMetaWorstMatchups');
            const titleEl = document.getElementById('currentMetaMatchupsTitle');

            /* ZUERST die Gegnerauswahl, dann alles andere. Sie haengt nicht
               an der vorgeladenen Scraper-HTML, sondern an der Matchup-CSV,
               und muss deshalb auch auf den Wegen gefuellt werden, die
               weiter unten vorzeitig zurueckkehren (A-F4.25/A-F4.26). */
            const gegner = fuelleCurrentMetaGegnerauswahl(archetype);
            devLog(`[Current Meta] Gegnerauswahl ${archetype}: ${gegner.liste.length} Matchups (Quelle: ${gegner.quelle})`);
            
            // Find the matchup tables directly from the loaded HTML content (1:1 same as Current Meta Tab)
            const currentMetaContent = document.getElementById('currentMetaContent');
            if (!currentMetaContent) {
                console.error('Current Meta content not loaded');
                if (matchupsSection) matchupsSection.classList.add('d-none');
                return;
            }
            
            // Find all h3 elements (deck names) and locate the one matching our archetype
            const allH3 = currentMetaContent.querySelectorAll('h3');
            let matchingSection = null;
            
            const cleanArchForH3 = stripExSuffix(archetype);
            for (let h3 of allH3) {
                const h3Text = h3.textContent.trim();
                // Check if h3 starts with the archetype name (try both original and stripped)
                if (h3Text.startsWith(archetype + ' ') || h3Text.startsWith(cleanArchForH3 + ' ')) {
                    // Found it! The parent div contains the matchup tables
                    matchingSection = h3.parentElement;
                    devLog(`? Found HTML section for: ${archetype}`);
                    break;
                }
            }
            
            if (!matchingSection) {
                // CSV fallback — the preloaded Current-Meta HTML only contains
                // the top decks, so picking a low-share archetype (e.g.
                // Archaludon Dudunsparce at rank 57) leaves the matchups
                // block hidden even though the data exists in
                // limitless_online_decks_matchups.csv. Build the block
                // directly from window.currentMetaMatchupData here.
                if (renderMatchupsFromCSVFallback(archetype, matchupsSection, bestTable, worstTable, titleEl)) {
                    devLog(`Rendered matchups via CSV fallback for: ${archetype}`);
                    return;
                }
                /* BEFUND (Abnahmerunde 30.08.2026): hier stand console.error.
                   Fuer ein Deck ohne eine einzige Partie ist "keine
                   Matchup-Daten" aber der richtige Zustand, kein Fehler —
                   die Oberflaeche sagt das daneben auch ehrlich. Ein
                   roter Konsoleneintrag pro datenarmem Deck verdeckt die
                   echten Fehler. Gemeldet wird jetzt als Hinweis. */
                devLog(`Keine Matchup-Daten fuer: ${archetype} (weder HTML-Abschnitt noch CSV)`);
                /* BEFUND A-F4.26 (07.09.2026): hier wurde der ganze
                   Abschnitt versteckt. Fuer ein Deck ohne Paarungen sah
                   die Seite damit genauso aus wie bei einem Ladefehler —
                   nichts da, kein Wort dazu. Der Abschnitt bleibt jetzt
                   stehen und sagt, was fehlt und wo es fehlt; die
                   Gegnerauswahl darueber traegt denselben Satz. */
                const _de = (typeof getLang === 'function') && getLang() === 'de';
                const _leer = '<tr><td colspan="3" style="text-align: center; padding: 20px;">'
                    + escapeHtml(t('heatmap.noData')) + '</td></tr>';
                if (bestTable) bestTable.innerHTML = _leer;
                if (worstTable) worstTable.innerHTML = _leer;
                if (titleEl) {
                    titleEl.textContent = _de
                        ? `${archetype} — keine Gegner-Matchups in data/limitless_online_decks_matchups.csv`
                        : `${archetype} — no opponent pairings in data/limitless_online_decks_matchups.csv`;
                }
                matchupsSection.classList.remove('d-none');
                return;
            }
            
            // Extract the Best and Worst Matchups tables directly from HTML
            // (Look for .matchups-grid-container class OR inline grid style)
            let tablesGrid = matchingSection.querySelector('.matchups-grid-container');
            if (!tablesGrid) {
                tablesGrid = matchingSection.querySelector('div[style*="grid-template-columns"]');
            }
            if (!tablesGrid) {
                console.error(`? No matchup tables found in section for: ${archetype}`);
                matchupsSection.classList.add('d-none');
                return;
            }
            
            const allTablesInGrid = tablesGrid.querySelectorAll('table');
            if (allTablesInGrid.length < 2) {
                console.error(`? Expected 2 tables (best/worst), found: ${allTablesInGrid.length}`);
                matchupsSection.classList.add('d-none');
                return;
            }
            
            const bestMatchupsTable = allTablesInGrid[0]; // First table = Best Matchups
            const worstMatchupsTable = allTablesInGrid[1]; // Second table = Worst Matchups
            
            devLog(`? Extracted matchup tables from HTML for: ${archetype}`);
            
            // Extract title from H3 (already contains all info: "Gholdengo Lunatone (Rank #2 | Total WR: 52.2%, Vs Top20: 15:4)")
            const h3El = matchingSection.querySelector('h3');
            if (h3El) {
                titleEl.innerHTML = h3El.innerHTML; // Copy title exactly 1:1
            }
            
            // Copy table body rows directly from HTML (1:1 same data as Current Meta Tab)
            const bestTbody = bestMatchupsTable.querySelector('tbody');
            const worstTbody = worstMatchupsTable.querySelector('tbody');
            
            // Strip the "(N games)" suffix from the Record cell so the
            // column reads as a clean W-L-T tuple. The Python scraper
            // emits "<td>54 - 22 - 0 (76 games)</td>" — the (76 games)
            // part is redundant (sum of W+L+T) and crowds the narrow
            // mobile column. Match the literal " (N games)" tail with
            // a regex on the row's outerHTML so we don't have to walk
            // the DOM per row.
            const _stripGamesSuffix = (html) =>
                html.replace(/\s*\(\d+\s*games\)/gi, '');

            if (bestTbody) {
                // Copy all <tr> rows except the header row
                const bestRows = Array.from(bestMatchupsTable.querySelectorAll('tr')).slice(1); // Skip header
                let bestHtml = '';
                bestRows.forEach(row => {
                    bestHtml += _stripGamesSuffix(row.outerHTML);
                });
                bestTable.innerHTML = bestHtml || '<tr><td colspan="3" style="text-align: center; padding: 20px;">' + t('heatmap.noData') + '</td></tr>';
            } else {
                bestTable.innerHTML = '<tr><td colspan="3" style="text-align: center; padding: 20px;">' + t('heatmap.noData') + '</td></tr>';
            }

            if (worstTbody) {
                // Copy all <tr> rows except the header row
                const worstRows = Array.from(worstMatchupsTable.querySelectorAll('tr')).slice(1); // Skip header
                let worstHtml = '';
                worstRows.forEach(row => {
                    worstHtml += _stripGamesSuffix(row.outerHTML);
                });
                worstTable.innerHTML = worstHtml || '<tr><td colspan="3" style="text-align: center; padding: 20px;">' + t('heatmap.noData') + '</td></tr>';
            } else {
                worstTable.innerHTML = '<tr><td colspan="3" style="text-align: center; padding: 20px;">' + t('heatmap.noData') + '</td></tr>';
            }
            
            matchupsSection.classList.remove('d-none');
        }
        
        // Filter opponents in dropdown
        function filterCurrentMetaOpponents(inputEl) {
            const searchValue = inputEl.value.toLowerCase();
            const dropdown = document.getElementById('currentMetaOpponentDropdown');
            const options = dropdown.querySelectorAll('.opponent-option');
            
            let hasVisibleOptions = false;
            options.forEach(option => {
                const opponentName = option.getAttribute('data-value').toLowerCase();
                if (opponentName.includes(searchValue)) {
                    option.classList.remove('d-none');
                    hasVisibleOptions = true;
                } else {
                    option.classList.add('d-none');
                }
            });

            if (hasVisibleOptions) {
                dropdown.classList.remove('d-none');
            } else {
                dropdown.classList.add('d-none');
            }
        }
        
        // Select opponent and show matchup details
        function selectCurrentMetaOpponent(optionEl, opponent) {
            const inputEl = document.getElementById('currentMetaOpponentSearch');
            const hiddenEl = document.getElementById('currentMetaOpponentSelected');
            const dropdown = document.getElementById('currentMetaOpponentDropdown');
            const detailsEl = document.getElementById('currentMetaMatchupDetails');
            
            // Update input and hidden field
            inputEl.value = opponent;
            hiddenEl.value = opponent;
            dropdown.classList.add('d-none');
            
            // Find matchup data
            const deckMatchups = window.currentMetaDeckMatchups || [];
            const matchup = deckMatchups.find(m => m.opponent === opponent);
            
            if (matchup) {
                const winRate = matchup.win_rate || '-';
                const record = matchup.record || '-';
                const totalGames = matchup.total_games || '0';
                
                /* BEFUND (Schlussabnahme 30.08.2026): dieser Block war der
                   letzte in der Ansicht mit fest verdrahtetem Englisch
                   ("Win Rate:", "Record:", "Total Games:") und drei
                   Festfarben (#2c3e50, #333), die im Dunkelmodus dunkel
                   auf dunkel stehen. Beschriftung kommt jetzt aus i18n,
                   Farbe aus den Tokens. */
                /* Nenner und Quelle unter die drei Zahlen. Ohne sie steht
                   dort eine Quote ohne Grundgesamtheit — genau der Fehler,
                   den diese Seite an anderen Stellen schon abgearbeitet
                   hat (Befund H6, 07.09.2026).

                   BEFUND B2 (07.09.2026): DER NAME WAR FALSCH.
                   Hier stand „Win % = Siege ÷ entschiedene Partien" —
                   zwei Zeilen Code, zwei Konventionen unter einem Namen:
                   dieselbe Datei nennt 1.700 Zeilen weiter oben ebenfalls
                   „Win %" und rechnet dort S/(S+N+U). js/win-rate-konvention.js
                   haelt „Win %" fuer die Matchpunkte frei
                   (Betreiberanordnung 05.09.2026). Die Spalte win_rate aus
                   data/limitless_online_decks_matchups.csv ist S/(S+N)
                   (KONVENTIONEN.ohneUnentschieden.beleg: alle 1.716 Zeilen
                   auf 0,005 Punkte genau). Der Name kommt jetzt aus dem
                   Modul, nicht aus einer Abschrift. */
                const _de = (typeof getLang === 'function') && getLang() === 'de';
                const _spiele = parseInt(totalGames, 10);
                const _WK = (typeof window !== 'undefined') ? window.WinRateKonvention : null;
                const _kName = cmaQuotenName('ohneUnentschieden');
                const _kFormel = (_WK && _WK.hol('ohneUnentschieden') && _WK.hol('ohneUnentschieden').formel)
                    || 'W / (W + L)';
                const _wpName = (_WK && _WK.kurz('matchpunkte')) || 'Win %';
                const _wpFormel = (_WK && _WK.hol('matchpunkte') && _WK.hol('matchpunkte').formel)
                    || '(3S + U) / (3 · Matches)';
                const _herkunft = _de
                    ? `${_kName} = ${_kFormel}: Wins ÷ entschiedene Matches, Ties bleiben ganz außen vor — so gerechnet von Limitless. NICHT „${_wpName}“: so heißt dort die Matchpunkte-Konvention ${_wpFormel}. Bilanz ${record} aus ${Number.isFinite(_spiele) ? _spiele : totalGames} Matches. Quelle: data/limitless_online_decks_matchups.csv (Spalten win_rate, record, total_games), Gesamtstand des letzten Scraper-Laufs — nicht nach Datum eingegrenzt.`
                    : `${_kName} = ${_kFormel}: wins ÷ decided games, ties left out entirely — as reported by Limitless. NOT “${_wpName}”: that is the label for the match-points convention ${_wpFormel}. Record ${record} from ${Number.isFinite(_spiele) ? _spiele : totalGames} games. Source: data/limitless_online_decks_matchups.csv (columns win_rate, record, total_games), cumulative for the latest scraper run — not narrowed by date.`;
                detailsEl.innerHTML = `
                    <h4 style="margin-top: 0; color: var(--ink);">${t('matchup.vsTitle').replace('{n}', escapeHtml(opponent))}</h4>
                    <div style="display: grid; grid-template-columns: repeat(3, 1fr); gap: 15px; margin-top: 10px;">
                        <div>
                            <strong style="color: var(--ink-2);" title="${escapeHtml(cmaQuotenHinweis('ohneUnentschieden'))}" data-quote-konvention="ohneUnentschieden">${escapeHtml(cmaMitQuote(t('matchup.winRate'), 'ohneUnentschieden'))}:</strong><br>
                            <span style="font-size: 1.5em; color: var(--dv-pos-ink);">${escapeHtml(winRate)}</span>
                        </div>
                        <div>
                            <strong style="color: var(--ink-2);">${t('matchup.record')}:</strong><br>
                            <span style="font-size: 1.2em; color: var(--ink);">${escapeHtml(record)}</span>
                        </div>
                        <div>
                            <strong style="color: var(--ink-2);">${t('matchup.totalGames')}</strong><br>
                            <span style="font-size: 1.5em; color: var(--ink);">${escapeHtml(totalGames)}</span>
                        </div>
                    </div>
                    <p class="cm-matchup-herkunft" style="margin: 10px 0 0; font-size: 0.85em; color: var(--ink-2);">${escapeHtml(_herkunft)}</p>
                `;
                detailsEl.classList.remove('d-none');
                // css/city-league.css:1219 setzt display:none auf der
                // Grundklasse — ohne diese Zeile bleibt das Detail auch
                // nach einer Auswahl unsichtbar (Befund A-F4.26).
                detailsEl.style.display = 'block';
            } else {
                // Befund C (30.08.2026): festes 'No matchup data found'.
                detailsEl.innerHTML = '<p style="color: #444; text-align: center; font-weight: 500;">'
                    + escapeHtml(t('cm.noMatchupData')) + '</p>';
                detailsEl.classList.remove('d-none');
                detailsEl.style.display = 'block';
            }
        }
        
        // Close dropdown when clicking outside
        document.addEventListener('click', function(e) {
            const dropdown = document.getElementById('currentMetaOpponentDropdown');
            const input = document.getElementById('currentMetaOpponentSearch');
            if (dropdown && input && !input.contains(e.target) && !dropdown.contains(e.target)) {
                dropdown.classList.add('d-none');
            }
        });
        
        function applyCurrentMetaFilter() {
            const filterSelect = document.getElementById('currentMetaFilterSelect');
            const archetype = document.getElementById('currentMetaDeckSelect')?.value;
            
            if (!filterSelect || !archetype || !window.currentCurrentMetaDeckCards) return;
            
            if (window.KartenGruende) {
                window.KartenGruende.zeichnen(document.getElementById('currentMetaKartenGruende'), archetype, window.currentCurrentMetaDeckCards);
            }
            const filterValue = filterSelect.value;
            /* FE-77: unter einer Variante zaehlen nur deren Listen — Anteil
               und Ø kommen dann aus den Einzellisten (js/deck-variante.js). */
            const _var = window.DeckVariante;
            const allCards = (_var && _var.aktiv(archetype))
                ? _var.variantenKarten(window.currentCurrentMetaDeckCards, _var.listenDerVariante(archetype))
                : window.currentCurrentMetaDeckCards;
            const filteredCards = applyShareFilterWithAceSpecBoost(allCards, filterValue);
            
            devLog(`Filter applied: ${filterValue}, showing ${filteredCards.length} of ${allCards.length} cards`);
            
            // Siehe mittlereDeckGroesse(): Mittelwerte, nicht max_count.
            const _fT = (typeof mittlereDeckGroesse === 'function')
                ? mittlereDeckGroesse(filteredCards) : { groesse: 0, basis: 'unbekannt' };
            const _aT = (typeof mittlereDeckGroesse === 'function')
                ? mittlereDeckGroesse(allCards) : { groesse: 0, basis: 'unbekannt' };
            const filteredTotal = _fT.basis === 'unbekannt' ? '–' : Math.round(_fT.groesse);
            const allTotal = _aT.basis === 'unbekannt' ? '–' : Math.round(_aT.groesse);
            
            const tableViewContainer = document.getElementById('currentMetaDeckTableView');
            const gridViewContainer = document.getElementById('currentMetaDeckVisual');
            // Active view = the one NOT hidden; default to grid when both are hidden
            const isTableViewActive = tableViewContainer && !tableViewContainer.classList.contains('d-none');
            
            if (isTableViewActive) {
                renderCurrentMetaDeckTable(filteredCards);
            } else {
                renderCurrentMetaDeckGrid(filteredCards);
            }

            if (gridViewContainer && !isTableViewActive) {
                gridViewContainer.classList.remove('d-none');
            }
            if (tableViewContainer && isTableViewActive) {
                tableViewContainer.classList.remove('d-none');
            }
            
            updateCurrentMetaCardCounts(filteredCards.length, filteredTotal, allTotal);

        }
        
        /**
         * BEFUND B4 (Abnahme 07.09.2026): diese Funktion schrieb
         * `countEl.textContent` selbst und ging damit am gemeinsamen
         * Schreiber uebersichtZaehlerSchreiben() (js/deck-analysis-shared.js)
         * vorbei — genau die zweite Wahrheit, die dort im Kopf als
         * Befund C3 beschrieben steht.
         *
         * Gemessen: bei aktivem Typfilter "Item" stand fuenf Frames lang
         * "70 Karten" statt "24 Karten", und ohne den Vorbehalt "Raster
         * wird noch aufgebaut", den der gemeinsame Schreiber setzt.
         *
         * Ab jetzt schreibt diesen Zaehler NIEMAND mehr direkt:
         *
         *   Rasteransicht  -> filterCurrentMetaOverviewCards(), also
         *                     uebersichtKachelnFiltern(). Der zaehlt, was
         *                     wirklich sichtbar ist, und meldet den Aufbau
         *                     als Aufbau. Genau dafuer traegt das Raster
         *                     seine Sollmarke.
         *   Tabellenansicht -> uebersichtZaehlerSchreiben() mit der
         *                     Zeilenzahl. Dort gibt es keine Kacheln; die
         *                     Sollmarke des leeren Rasters wird geloescht,
         *                     sonst meldete der naechste Lauf einen Aufbau,
         *                     der nie kommt (Vorbild js/app-past-meta.js).
         *
         * Die SUMME daneben bleibt hier: sie ist die Deckgroesse, eine
         * andere Zahl, und kein zweiter Kartenzaehler.
         */
        function updateCurrentMetaCardCounts(uniqueCount, filteredTotal, allTotal) {
            const summaryEl = document.getElementById('currentMetaCardCountSummary');

            // Befund J (30.08.2026): der Nenner stand fest auf "Total",
            // waehrend die City-League-Ansicht daneben schon t('cl.total')
            // benutzt und "60 Gesamt" schreibt. Gleiche Zahl, gleiche
            // Stelle, zwei Sprachen.
            if (summaryEl) summaryEl.textContent = `/ ${filteredTotal} ${t('cl.total')}`;

            const tabelle = document.getElementById('currentMetaDeckTableView');
            const tabelleAktiv = !!(tabelle && tabelle.classList
                && !tabelle.classList.contains('d-none'));
            const gitter = document.getElementById('currentMetaDeckGrid');
            const suchfeld = document.getElementById('currentMetaOverviewSearch');

            /* Der Rasterweg nur, wenn uebersichtKachelnFiltern ueberhaupt
               zaehlen KANN: es steigt ohne Suchfeld oder ohne Raster
               wortlos aus, und dann bliebe der Zaehler stehen. */
            if (!tabelleAktiv && gitter && suchfeld
                && typeof filterCurrentMetaOverviewCards === 'function') {
                filterCurrentMetaOverviewCards();
                return;
            }

            if (gitter && gitter.removeAttribute) {
                gitter.removeAttribute(window.UEBERSICHT_ZAEHLER_MARKE || 'data-kacheln-soll');
            }
            if (typeof window.uebersichtZaehlerSchreiben === 'function') {
                window.uebersichtZaehlerSchreiben('currentMetaCardCount', {
                    anzahl: uniqueCount,
                    kartenWort: t('cl.cards'),
                    quelle: 'updateCurrentMetaCardCounts',
                });
            }
        }
        
        // Set overview rarity mode
        function setCurrentMetaOverviewRarityMode(mode) {
            devLog('Setting Current Meta overview rarity mode to:', mode);
            currentMetaRarityMode = mode;
            
            if (mode === 'all') {
                currentMetaGlobalRarityPreference = null;
                globalRarityPreference = null;
            } else {
                currentMetaGlobalRarityPreference = mode;
                globalRarityPreference = mode;
            }
            
            // Update button styles with null-checks
            const btnMin = document.getElementById('currentMetaOverviewRarityMin');
            const btnMax = document.getElementById('currentMetaOverviewRarityMax');
            const btnAll = document.getElementById('currentMetaOverviewRarityAll');
            
            if (btnMin) {
                btnMin.classList.remove('btn-active', 'btn-inactive');
                btnMin.classList.add(mode === 'min' ? 'btn-active' : 'btn-inactive');
            }
            if (btnMax) {
                btnMax.classList.remove('btn-active', 'btn-inactive');
                btnMax.classList.add(mode === 'max' ? 'btn-active' : 'btn-inactive');
            }
            if (btnAll) {
                btnAll.classList.remove('btn-active', 'btn-inactive');
                btnAll.classList.add(mode === 'all' ? 'btn-active' : 'btn-inactive');
            }
            
            const cards = window.currentCurrentMetaDeckCards;
            if (cards && cards.length > 0) {
                applyCurrentMetaFilter();  // Use filter function to preserve percentage filter
            } else {
                console.warn('No cards available to render - mode saved for when deck is selected');
            }
            
            if (window.currentMetaDeck && Object.keys(window.currentMetaDeck).length > 0) {
                updateDeckDisplay('currentMeta');
            }
        }
        
        // Global helper function to determine card type for filtering and sorting
        function getCardType(name, set, number) {
            // Try to get card from database first
            if (set && number) {
                const dbCard = getCanonicalCardRecord(set, number) || null;
                
                if (dbCard && dbCard.type) {
                    const dbType = dbCard.type;
                    
                    // Map database type to display category
                    // Energy types
                    if (dbType === 'Basic Energy' || dbType === 'Special Energy') {
                        return 'Energy';
                    }
                    
                    // Trainer types - exact match
                    if (dbType === 'Supporter') return 'Supporter';
                    if (dbType === 'Stadium') return 'Stadium';
                    
                    // Item and Tool - check for Ace Spec first
                    if (dbType === 'Item' || dbType === 'Tool' || dbType === 'Item/Technical Machine') {
                        if (isAceSpec(name)) return 'Ace Spec';
                        if (dbType === 'Tool' || dbType === 'Item/Technical Machine') return 'Tool';
                        return 'Item';
                    }
                    
                    // Pokemon types (any type starting with element: G Basic, R Stage 1, W Stage 2, etc.)
                    return 'Pokemon';
                }
            }
            
            // FALLBACK: If card not in database, use name-based detection
            console.warn(`[getCardType] Card not found in database: ${name} (${set} ${number}), using fallback detection`);
            
            // 1. Check if it's energy
            if (isBasicEnergy(name)) return 'Energy';
            if (name.includes('Energy')) return 'Energy';
            
            // 2. Check for Ace Spec (special items - highest priority)
            if (isAceSpec(name)) return 'Ace Spec';
            
            // 3. Check for Tools (Pokemon Tools attached to Pokemon)
            if (['Balloon', 'Belt', 'Cape', 'Charm', 'Band', 'Guard', 'Helmet', 
                 'Glasses', 'Shard', 'Stone'].some(t => name.includes(t))) {
                return 'Tool';
            }
            
            // 4. Check for Stadiums
            if (['Stadium', 'Tower', 'Watchtower', 'Path', 'Temple', 'Forest', 'Mountain', 
                 'Beach', 'Town', 'Hall', 'Garden', 'Ruins', 'Lake', 'Crater'].some(t => name.includes(t))) {
                return 'Stadium';
            }
            
            // 5. Check for Supporters
            if (name.includes("'s ") || 
                ['Professor', 'Arven', 'Iono', 'Judge', 'Cynthia', 'Marnie', 'Irida', 'Carmine', 
                 'Penny', 'Colress', 'Raihan', 'Tulip', 'Grusha', 'Larry', 'Kieran'].some(t => name.includes(t))) {
                return 'Supporter';
            }
            
            // 6. Check for Items
            if (['Ball', 'Pad', 'Rod', 'Cart', 'Poffin', 'Nest', 'Candy', 'Switch',
                 'Stretcher', 'Letter', 'Bike', 'Scooter', 'Scoop', 'Gong', 'Device', 
                 'Container', 'Scrapper', 'Deck', 'Doll', 'Fossil', 'Potion', 'Mail',
                 'Premium Power Pro', 'Escape Rope', 'Max Elixir'].some(t => name.includes(t))) {
                return 'Item';
            }
            
            // 7. Check for Pokemon with ex/GX/V suffix
            if (/\s(ex|GX|V|VMAX|VSTAR|BREAK)$/i.test(name)) {
                return 'Pokemon';
            }
            
            // 8. Default: assume Pokemon
            return 'Pokemon';
        }
        
        // Render grid view
        /**
         * Den Kachelfilter nach dem letzten Schub EINMAL nachziehen.
         *
         * BEFUND A2-Zwilling (07.09.2026): setCurrentMetaOverviewRarityMode()
         * ruft applyCurrentMetaFilter(), das Gitter wird neu geschrieben, und
         * damit sind alle Kacheln wieder sichtbar — der Typfilter ist weg,
         * seine Schaltflaeche bleibt aber `btn-active` und
         * `currentMetaOverviewCardTypeFilter` steht weiter auf z. B. 'Item'.
         * Dasselbe gilt fuer das Suchfeld daneben.
         *
         * Steht als eigene Funktion da und nicht als Abschluss im Zeichner,
         * damit sie ohne den 700-Zeilen-Zeichner geprueft werden kann.
         *
         * @param {number} renderGen  Der Lauf, zu dem der Aufruf gehoert.
         *        Ein veralteter Lauf darf nicht mehr filtern: sonst schreibt
         *        der abgebrochene Deckwechsel seine Zahl ueber die des
         *        neuen.
         * @returns {boolean} ob wirklich gefiltert wurde.
         */
        function _currentMetaFilterNachziehen(renderGen) {
            if (renderGen !== _currentMetaRenderGen) return false;
            /* FE-73/74: Band antippbar, Rahmen fuer situative Karten — nach dem
               letzten Schub, wenn alle Kacheln stehen (js/karten-korrelation.js). */
            if (window.KartenKorrelation && typeof window.KartenKorrelation.markiere === 'function') {
                const _kkArch = String(window.currentMetaArchetype || '').trim();
                if (_kkArch && _kkArch !== 'all') {
                    window.KartenKorrelation.markiere(document.getElementById('currentMetaDeckGrid'), _kkArch);
                }
            }
            if (typeof filterCurrentMetaOverviewCards !== 'function') return false;
            filterCurrentMetaOverviewCards();
            return true;
        }

        function renderCurrentMetaDeckGrid(cards) {
            const visualContainer = document.getElementById('currentMetaDeckVisual');
            const gridContainer = document.getElementById('currentMetaDeckGrid');
            if (!gridContainer) return;

            if (!Array.isArray(cards) || cards.length === 0) {
                /* Die Ansage "so viele Kacheln kommen noch" muss weg,
                   sonst meldet der naechste Filterlauf einen Aufbau, der
                   nie kommt (Vorbild js/app-past-meta.js:1324). */
                gridContainer.removeAttribute(
                    window.UEBERSICHT_ZAEHLER_MARKE || 'data-kacheln-soll');
                // Frueher: getEmptyStateHtml() ohne Argumente. Das traf
                // die gleichnamige Funktion aus app-city-league.js und
                // sagte deshalb "Turnierdaten" statt "Deckliste".
                gridContainer.innerHTML = getEmptyStateBoxHtml({
                    title: t('cm.noCardsInDeck'),
                    description: t('cm.noCardsInDeckDesc'),
                    icon: 'cards'
                });
                if (visualContainer) {
                    document.getElementById('currentMetaDeckTableView')?.classList.add('d-none');
                    visualContainer.classList.remove('d-none');
                }
                return;
            }
            
            const sortedCards = sortCardsByType([...cards]);
            const currentDeck = window.currentMetaDeck || {};
            const priceMap = getOverviewPriceLookupCache();

            // Decklist Skeleton activation flag — same gating logic as the
            // City League Card Overview: bucket only when ONE archetype is
            // selected, since cross-archetype % values aren't comparable.
            const selectedArchForSkeleton = String(window.currentMetaArchetype || '').trim();
            const useSkeletonLayout = selectedArchForSkeleton && selectedArchForSkeleton !== 'all';
            const SKELETON_MAIN_MIN  = 85;
            const SKELETON_NICHE_MAX = 50;
            // Titel des Anteilsbands. Steht einmal hier statt in jeder
            // Kartenzeile — 60 Karten mal derselbe String.
            const USAGE_TITLE = (typeof t === 'function' && t('cl.usageBarTitle'))
                || (typeof getLang === 'function' && getLang() === 'en'
                    ? 'of the analysed lists play this card'
                    : 'der ausgewerteten Listen spielen diese Karte');

            const cardHtmls = [];
            sortedCards.forEach(card => {
                const originalSetCode = card.set_code || '';
                const originalSetNumber = card.set_number || '';
                const rawCardName = card.card_name || '';
                const cardName = getDisplayCardName(rawCardName, originalSetCode, originalSetNumber);
                const cardNameEscaped = escapeHtmlAttr(escapeJsStr(cardName));
                
                let versionsToRender = [];
                
                if (currentMetaRarityMode === 'all') {
                    let allVersions = getInternationalPrintsForCard(originalSetCode, originalSetNumber);
                    if (allVersions && allVersions.length > 0) {
                        versionsToRender = allVersions.map(v => ({
                            ...card,
                            set_code: v.set,
                            set_number: v.number,
                            image_url: v.image_url,
                            rarity: v.rarity
                        }));
                    } else {
                        versionsToRender = [card];
                    }
                } else {
                    const preferredVersion = getPreferredVersionForCard(cardName, originalSetCode, originalSetNumber);
                    if (preferredVersion) {
                        versionsToRender = [{
                            ...card,
                            set_code: preferredVersion.set,
                            set_number: preferredVersion.number,
                            image_url: preferredVersion.image_url,
                            rarity: preferredVersion.rarity
                        }];
                    } else {
                        versionsToRender = [card];
                    }
                }
                
                versionsToRender.forEach(displayCard => {
                    const setCode = displayCard.set_code || '';
                    const setNumber = displayCard.set_number || '';
                    const cardNameWarning = getNameWarningHtml(rawCardName, cardName, setCode, setNumber);

                    const imageUrl = getBestCardImage({
                        ...displayCard,
                        set_code: setCode,
                        set_number: setNumber,
                        card_name: cardName
                    });
                    const rawPercentage = safeParseFloat(card.percentage_in_archetype || card.share_percent || 0);
                    
                    const legalMaxCopies = getLegalMaxCopies(cardName, card);
                    const rawMaxCount = parseInt(card.max_count) || 0;
                    const totalCount = safeParseFloat(card.total_count || 0);
                    const decksWithCard = safeParseFloat(card.deck_count || card.deck_inclusion_count || 0);
                    const finalMaxCount = rawMaxCount > 0
                        ? Math.min(legalMaxCopies, rawMaxCount)
                        : 0;
                    
                    let deckCount = 0;
                    if (Object.keys(currentDeck).length > 0 && setCode && setNumber) {
                        for (const deckKey in currentDeck) {
                            const match = deckKey.match(/\(([A-Z0-9]+)\s+([A-Z0-9]+)\)$/);
                            if (match) {
                                if (match[1] === setCode && match[2] === setNumber) {
                                    deckCount = currentDeck[deckKey] || 0;
                                    break;
                                }
                            }
                        }
                    } else if (Object.keys(currentDeck).length > 0 && !setCode && !setNumber) {
                        deckCount = currentDeck[cardName] || 0;
                    }
                    
                    const totalDecksInArchetype = safeParseFloat(card.total_decks_in_archetype || 0);
                    const avgCountOverallRaw = safeParseFloat(card.average_count_overall || '', NaN);
                    const avgCountInUsedRaw = safeParseFloat(card.average_count || card.avg_count || '', NaN);

                    const resolvedPercentage = Number.isFinite(rawPercentage) && rawPercentage > 0
                        ? rawPercentage
                        : (totalDecksInArchetype > 0 && decksWithCard > 0 ? (decksWithCard / totalDecksInArchetype) * 100 : 0);
                    const avgCountOverallValue = Number.isFinite(avgCountOverallRaw) && avgCountOverallRaw > 0
                        ? avgCountOverallRaw
                        : (totalDecksInArchetype > 0 ? (totalCount / totalDecksInArchetype) : 0);
                    const avgCountInUsedValueRaw = Number.isFinite(avgCountInUsedRaw) && avgCountInUsedRaw > 0
                        ? avgCountInUsedRaw
                        : (decksWithCard > 0 ? (totalCount / decksWithCard) : 0);

                    // Phase-6 PR1 (Fix E / AC5) — if Consistency Generate ran
                    // and produced an effective avg for this card (e.g. ACE-
                    // SPEC-conditional override on top of the baseline merge),
                    // show THAT value as the primary Ø so display matches
                    // what Math.round actually used to pick the deck count.
                    // The baseline combined-merge avg becomes a secondary
                    // info shown next to the primary.
                    const _effEntry = (window.__effectiveAvgMap && window.__effectiveAvgMap['currentMeta'])
                        ? window.__effectiveAvgMap['currentMeta'][String(cardName || '').toLowerCase()]
                        : null;
                    const avgCountInUsedValue = _effEntry && Number.isFinite(_effEntry.effective)
                        ? _effEntry.effective
                        : avgCountInUsedValueRaw;
                    const _baselineDisplay = _effEntry && Number.isFinite(_effEntry.baseline)
                        ? _effEntry.baseline
                        : avgCountInUsedValueRaw;
                    const _hasOverride = _effEntry
                        && Number.isFinite(_effEntry.effective)
                        && Math.abs(_effEntry.effective - _baselineDisplay) >= 0.15;

                    const finalAvgUsed = Math.min(legalMaxCopies, avgCountInUsedValue);
                    const finalAvgOverall = Math.min(legalMaxCopies, avgCountOverallValue);
                    const finalAvgBaseline = Math.min(legalMaxCopies, _baselineDisplay);
                    const maxCount = finalMaxCount;

                    /* DER DRITTE REITER WURDE VERGESSEN (05.09.2026).
                       Am 02./03.09. ist die rote Marke auf City League
                       und Past Meta vom rohen Maximum auf die
                       repraesentative Zahl umgestellt worden — der
                       Kommentar in js/app-city-league.js:4889 sagt
                       woertlich "Also zeigt die Marke jetzt auf BEIDEN
                       Reitern die repraesentative Zahl". Hier stand
                       weiter `finalMaxCount`.

                       Gemessen am 05.09.2026 auf der Live-Seite: 67
                       Marken, Summe 138, ueber einer Kachel, die
                       "66 Karten / 60 Gesamt" sagt. Auf City League
                       summieren sich dieselben Marken auf 69 und der
                       Satz darunter erklaert, warum es nicht 60 sind.
                       Und: dort trugen alle 33 Marken einen erklaerenden
                       `title`, hier keine einzige von 67.

                       Dieselben zwei Funktionen wie dort — sie sind
                       global und app-city-league.js wird vorher geladen
                       (index.html:3777 vor :3791). Fehlen sie wider
                       Erwarten, bleibt es beim alten Verhalten. */
                    const _markeWert = (typeof _markeZahl === 'function')
                        ? _markeZahl(finalAvgOverall, finalAvgUsed, finalMaxCount, decksWithCard, totalDecksInArchetype)
                        : maxCount;
                    const _markeTitel = (typeof _markeHinweis === 'function')
                        ? ` title="${escapeHtml(_markeHinweis(finalAvgOverall, finalAvgUsed, finalMaxCount, decksWithCard, totalDecksInArchetype))}"`
                        : '';

                    // Defensive 100 % cap mirrors the data-merge cap so a
                    // stray row with deck_count > total_decks_in_archetype
                    // can never render as e.g. 117 % on the card overview.
                    const percentage = zahlKomma(Math.min(100, Math.max(0, resolvedPercentage)));
                    const avgCountOverall = Math.max(0, finalAvgOverall).toFixed(2).replace('.', ',');
                    const avgCountInUsedDecks = Math.max(0, finalAvgUsed).toFixed(2).replace('.', ',');
                    const avgCountBaselineDisplay = Math.max(0, finalAvgBaseline).toFixed(2).replace('.', ',');
                    const decksWithCardDisplay = Math.round(Math.max(0, decksWithCard));
                    const totalDecksDisplay = Math.round(Math.max(0, totalDecksInArchetype));
                    
                    // Price lookup
                    let eurPrice = '';
                    let cardmarketUrl = '';
                    let germanCardName = (displayCard.name_de || card.name_de || card.card_name_de || '').toLowerCase();
                    if (setCode && setNumber) {
                        const normalizedSet = normalizeSetCode(setCode);
                        const normalizedNumber = normalizeCardNumber(setNumber);
                        let priceCard = priceMap.get(`${normalizedSet}-${normalizedNumber}`);
                        if (!priceCard && /^\d+$/.test(normalizedNumber)) {
                            priceCard = priceMap.get(`${normalizedSet}-${normalizedNumber.padStart(3, '0')}`);
                        }
                        if (priceCard) {
                            eurPrice = priceCard.eur_price || '';
                            cardmarketUrl = priceCard.cardmarket_url || '';
                            if (priceCard.name_de) germanCardName = String(priceCard.name_de).toLowerCase();
                        }
                    }
                    const isBasicEnergyEntry = (typeof isBasicEnergyCardEntry === 'function' && isBasicEnergyCardEntry({
                        card_name: cardName,
                        type: card.type || card.card_type,
                        supertype: card.supertype,
                        subtypes: card.subtypes
                    })) || /basic energy/i.test(String(card.type || card.card_type || ''));

                    if (isBasicEnergyEntry) {
                        eurPrice = '0,05€';
                        cardmarketUrl = '';
                    }
                    const priceDisplay = eurPrice || '0,00€';
                    const priceBackground = eurPrice ? 'linear-gradient(135deg, #ff6b35 0%, #ff8c42 100%)' : 'linear-gradient(135deg, #777 0%, #999 100%)';
                    const cardmarketUrlEscaped = escapeHtmlAttr(escapeJsStr(cardmarketUrl || ''));
                    
                    // Card type category
                    const cardType = card.type || card.card_type || '';
                    const cardCategory = getCardTypeCategory(cardType);
                    const isAceSpecCard = isAceSpec(cardName);
                    const filterCategory = isAceSpecCard ? 'Ace Spec' : cardCategory;
                    const germanCardNameEscaped = germanCardName.replace(/"/g, '&quot;');
                    
                    // Collection badge
                    const otherPrintOwnedCount = getOtherInternationalPrintOwnedCount(setCode, setNumber);
                    const otherPrintSparkleHtml = otherPrintOwnedCount > 0
                        ? `<div class="city-league-other-print-sparkle${deckCount > 0 ? ' city-league-other-print-sparkle-hasdeck' : ''}" title="Owned other INT prints: ${otherPrintOwnedCount}x">
                            <span class="city-league-other-print-sparkle-icon"></span>
                            <span class="city-league-other-print-sparkle-count">${otherPrintOwnedCount}</span>
                        </div>`
                        : '';
                    
                    // Coloured usage bar overlay — only in skeleton mode.
                    const usagePct = Math.max(0, Math.min(100, resolvedPercentage || 0));
                    // Das Anteilsband: wie viele der ausgewerteten Listen
                    // spielen diese Karte. Zwei Aenderungen gegenueber
                    // vorher:
                    //
                    // 1. Es laeuft immer, nicht nur im Skelettmodus. Es ist
                    //    die einzige Angabe, die ein Kartengitter lesbar
                    //    macht — eine 4-of, die 38 % der Listen spielen, und
                    //    eine, die 100 % spielen, sehen sonst gleich aus.
                    // 2. Die Farbe kommt aus css/tokens.css statt aus einer
                    //    Ampel im Markup. Gruen-Orange-Grau war hart
                    //    verdrahtet, in keinem Thema anzufassen, und genau
                    //    die Skala, die tokens.css fuer diese Seite
                    //    ausgeschlossen hat.
                    const usageBucket = usagePct >= SKELETON_MAIN_MIN ? 'main'
                        : usagePct >= SKELETON_NICHE_MAX ? 'option' : 'niche';
                    const usageBarHtml = usagePct > 0
                        ? `<div class="card-usage-bar" data-usage="${usageBucket}" title="${
                            Math.round(usagePct)}% ${USAGE_TITLE}"><div class="card-usage-fill" style="width:${
                            usagePct}%;"></div></div>`
                        : '';

                    const isPinned = (typeof isPinnedCard === 'function') && isPinnedCard('currentMeta', cardName);
                    const pinnedClass = isPinned ? ' card-is-pinned' : '';
                    const pinTitle = isPinned
                        ? (t('deck.pinTitleUnpin') || 'Unpin')
                        : (t('deck.pinTitlePin') || 'Pin');
                    const pinIcon = isPinned ? '📌' : '📍';
                    const pinBadgeHtml = isPinned
                        ? `<div class="deck-card-pin-badge cm-deep-dive-only" title="${pinTitle}">📌</div>`
                        : '';

                    const isExcluded = (typeof isExcludedCard === 'function') && isExcludedCard('currentMeta', cardName);
                    const excludedClass = isExcluded ? ' card-is-excluded' : '';
                    const excludeTitle = isExcluded
                        ? (t('deck.excludeTitleUnexclude') || 'Un-exclude — let the algorithm consider this card again')
                        : (t('deck.excludeTitleExclude') || 'Exclude — keep this card out of the next Consistency Generate');
                    const excludeIcon = isExcluded ? '⛔' : '🚫';
                    const excludeBadgeHtml = isExcluded
                        ? `<div class="deck-card-exclude-badge cm-deep-dive-only" title="${excludeTitle}">⛔</div>`
                        : '';

                    cardHtmls.push({ pct: usagePct, isAceSpec: isAceSpecCard, html: `
                        <div class="card-item city-league-card-item${pinnedClass}${excludedClass}" data-card-name="${cardName.toLowerCase()}" data-card-name-de="${germanCardNameEscaped}" data-card-set="${setCode.toLowerCase()}" data-card-number="${setNumber.toLowerCase()}" data-card-type="${filterCategory}">
                            <div class="card-image-container city-league-card-image-container">
                                <img src="${imageUrl}" alt="${cardName}" loading="lazy" referrerpolicy="no-referrer" class="city-league-card-image" tabindex="0" role="button" onkeydown="if (event.key === 'Enter' || event.key === ' ') { event.preventDefault(); this.click(); }" onerror="handleCardImageError(this, '${setCode}', '${setNumber}')" onclick="if (typeof event !== 'undefined' && event) event.stopPropagation(); showSingleCard(this.src, '${cardNameEscaped} (${setCode} ${setNumber})');">
                                ${usageBarHtml}
                                <div class="city-league-card-badge city-league-card-badge-max"${_markeTitel}>${_markeWert}</div>
                                ${pinBadgeHtml}
                                ${excludeBadgeHtml}
                                ${typeof getWishlistBadgeHtml === 'function' ? getWishlistBadgeHtml(cardName, setCode, setNumber) : ''}
                                ${deckCount > 0 ? `<div class="city-league-card-badge city-league-card-badge-deck">${deckCount}</div>` : ''}
                                ${otherPrintSparkleHtml}
                                <div class="card-info-bottom city-league-card-info-bottom">
                                    <div class="card-info-text city-league-card-info-text">
                                        <div class="city-league-card-title-mobile">${cardName}${cardNameWarning}</div>
                                        <div class="city-league-card-set-stats-row"><div class="city-league-card-set-mobile">${setCode} ${setNumber}</div>${resolvedPercentage > 0 ? `<div class="city-league-card-stats-mobile">${percentage}%</div>` : ''}</div>
                                        ${resolvedPercentage > 0 ? (
                                            _hasOverride
                                                ? `<div class="city-league-card-avg-mobile" title="Algorithm uses Ø ${avgCountInUsedDecks}x for this card (${_effEntry && _effEntry.overrideReason || 'override'}). Baseline cross-meta average: ${avgCountBaselineDisplay}x.">Ø ${avgCountInUsedDecks}x <span style="opacity:0.7;font-size:0.85em;">(base ${avgCountBaselineDisplay}x)</span></div>`
                                                : `<div class="city-league-card-avg-mobile">Ø ${avgCountInUsedDecks}x <span class="city-league-card-avg-basis">(${avgCountOverall}x)</span></div>`
                                        ) : ''}
                                        <div class="city-league-card-deck-stats-mobile">${decksWithCardDisplay}/${totalDecksDisplay} (${percentage}%)</div>
                                    </div>
                                    <div class="card-action-buttons city-league-card-action-buttons">
                                        <div class="city-league-card-action-row">
                                            <button class="city-league-card-action-btn city-league-card-remove-btn" onclick="event.stopPropagation(); removeCardFromDeck('currentMeta', '${cardNameEscaped}')" title="${t('cl.removeFromDeck')}">-</button>
                                            <button class="city-league-card-action-btn city-league-card-add-btn" onclick="event.stopPropagation(); addCardToDeck('currentMeta', '${cardNameEscaped}', '${setCode}', '${setNumber}')" title="${t('cl.addToDeckTooltip')}">+</button>
                                            <button class="city-league-card-action-btn city-league-card-rarity-btn" onclick="event.stopPropagation(); openRaritySwitcher('${cardNameEscaped}', '${cardNameEscaped} (${setCode} ${setNumber})')" title="${t('cl.switchPrint')}">★</button>
                                        </div>
                                        <div class="city-league-card-action-row">
                                            ${setCode && setNumber ? `<button class="city-league-card-action-btn city-league-card-limitless-btn" onclick="event.stopPropagation(); openLimitlessCard('${setCode}', '${setNumber}')" title="${t('cl.openLimitless')}">L</button>` : '<span></span>'}
                                            <button class="city-league-card-action-btn city-league-card-proxy-btn" onclick="event.stopPropagation(); addCardToProxy('${cardNameEscaped}', '${setCode}', '${setNumber}', 1)" title="${t('cl.proxyTooltip')}">P</button>
                                            <button class="city-league-card-action-btn city-league-card-market-btn" onclick="event.stopPropagation(); openCardmarket('${cardmarketUrlEscaped}', '${cardNameEscaped}')" data-market-bg="${priceBackground}" data-market-cursor="${eurPrice ? 'pointer' : 'not-allowed'}" title="${eurPrice ? t('cl.buyCardmarket') + ' ' + eurPrice : t('cl.priceNA')}">${priceDisplay}</button>
                                        </div>
                                        <!-- Cooking-mode-only row: pin (force into next build) + exclude
                                             (keep out of next build). Hidden in vanilla via .cm-deep-dive-only
                                             so the standard view stays at two action rows. -->
                                        <div class="city-league-card-action-row cm-deep-dive-only">
                                            <button class="city-league-card-action-btn city-league-card-pin-btn${isPinned ? ' is-active' : ''}" onclick="event.stopPropagation(); togglePinCard('currentMeta', '${cardNameEscaped}')" title="${pinTitle}">${pinIcon}</button>
                                            <button class="city-league-card-action-btn city-league-card-exclude-btn${isExcluded ? ' is-active' : ''}" onclick="event.stopPropagation(); toggleExcludeCard('currentMeta', '${cardNameEscaped}')" title="${excludeTitle}">${excludeIcon}</button>
                                        </div>
                                    </div>
                                </div>
                            </div>
                        </div>
                ` });
                });
            });

            // ── Render path ───────────────────────────────────────────
            // Without skeleton: existing flat batch render. With skeleton:
            // bucket already-rendered HTML by usage % into Main / Options /
            // Niche sections. Same HTML strings, no re-render.
            const renderGen = ++_currentMetaRenderGen;
            const BATCH_SIZE = 12;

            /* ── DER TYPFILTER MUSS DEN NEUAUFBAU UEBERLEBEN ────────────
             * BEFUND A2-Zwilling (07.09.2026): setCurrentMetaOverviewRarityMode()
             * ruft applyCurrentMetaFilter(), das hier landet und das Gitter
             * neu schreibt. Alle Kacheln sind danach wieder sichtbar — der
             * Typfilter ist weg, seine Schaltflaeche bleibt aber
             * `btn-active`, und `currentMetaOverviewCardTypeFilter` steht
             * weiter auf z. B. 'Item'. Das Suchfeld daneben verpufft auf
             * dieselbe Weise, ohne sich zu leeren.
             *
             * Nachgezogen wird beim ZEICHNER, nicht beim Aufrufer: die
             * Kacheln kommen in Schueben von zwoelf je Frame. Wer sofort
             * nach dem ersten Schub filtert, filtert zwoelf von siebzig und
             * schreibt "12 Karten" in den Zaehler — genau der Befund C3,
             * den js/deck-analysis-shared.js beschreibt. Deshalb dieselbe
             * Loesung wie in js/app-past-meta.js:1630 ff.: das Raster sagt
             * an, wie viele Kacheln es am Ende traegt, und der Filter
             * laeuft EINMAL, wenn der letzte Schub drin ist. */
            gridContainer.setAttribute(
                window.UEBERSICHT_ZAEHLER_MARKE || 'data-kacheln-soll', String(cardHtmls.length));

            if (!useSkeletonLayout) {
                const flatHtmls = cardHtmls.map(c => c.html);
                gridContainer.innerHTML = flatHtmls.slice(0, BATCH_SIZE).join('');
                if (flatHtmls.length > BATCH_SIZE) {
                    let offset = BATCH_SIZE;
                    (function renderNextBatch() {
                        if (renderGen !== _currentMetaRenderGen) return;
                        if (offset >= flatHtmls.length) { _currentMetaFilterNachziehen(renderGen); return; }
                        const batch = flatHtmls.slice(offset, offset + BATCH_SIZE);
                        gridContainer.insertAdjacentHTML('beforeend', batch.join(''));
                        offset += BATCH_SIZE;
                        requestAnimationFrame(renderNextBatch);
                    })();
                } else {
                    _currentMetaFilterNachziehen(renderGen);
                }
            } else {
                // Same bucketing as City League — Ace Spec gets the
                // ranked-override (1st = Main, 2nd/3rd = Options, rest =
                // Niche) since only one Ace Spec is legal per deck so
                // the usual %-cutoffs are misleading for that card type.
                const aceCards = cardHtmls.filter(c => c.isAceSpec);
                const aceSorted = [...aceCards].sort((a, b) => b.pct - a.pct);
                const aceMainSet    = new Set(aceSorted.slice(0, 1));
                const aceOptionsSet = new Set(aceSorted.slice(1, 3));

                const bucketOf = (c) => {
                    if (c.isAceSpec) {
                        if (aceMainSet.has(c))    return 'main';
                        if (aceOptionsSet.has(c)) return 'options';
                        return 'niche';
                    }
                    if (c.pct >= SKELETON_MAIN_MIN)  return 'main';
                    if (c.pct >= SKELETON_NICHE_MAX) return 'options';
                    return 'niche';
                };

                const mainItems    = cardHtmls.filter(c => bucketOf(c) === 'main');
                const optionsItems = cardHtmls.filter(c => bucketOf(c) === 'options');
                const nicheItems   = cardHtmls.filter(c => bucketOf(c) === 'niche');

                const sectionHtml = (titleHtml, items, opts) => {
                    if (!items.length) return '';
                    const inner = `<div class="card-grid card-grid-condensed deck-grid-skeleton-grid">${items.map(c => c.html).join('')}</div>`;
                    if (opts && opts.collapsible) {
                        return `<details class="meta-card-skeleton-section meta-card-skeleton-niche" open>
                            <summary><span class="meta-card-skeleton-title">${titleHtml}</span><span class="meta-card-skeleton-count">${items.length}</span></summary>
                            ${inner}
                        </details>`;
                    }
                    return `<section class="meta-card-skeleton-section">
                        <h3 class="meta-card-skeleton-title">${titleHtml} <span class="meta-card-skeleton-count">${items.length}</span></h3>
                        ${inner}
                    </section>`;
                };

                /* N2-14 (07.10.2026): L, P, ★, ♡ waren nur per title erklaert — auf dem
                   Handy gar nicht. Eine Zeile ueber den Karten. */
                const _knopfLegende = `<p class="karten-knopf-legende">${(typeof getLang === 'function' && getLang() === 'en')
                    ? 'L = open on Limitless · P = add to proxies · ★ = change rarity · ♡ = wishlist'
                    : 'L = auf Limitless öffnen · P = zu den Proxys · ★ = Change Rarity · ♡ = Wunschliste'}</p>`;
                gridContainer.innerHTML = _knopfLegende + `<div class="meta-card-skeleton-wrap">
                    ${sectionHtml(`<i class="ds-usage-dot" data-usage="main" aria-hidden="true"></i> ${
                        t('cl.skelMain') || 'Main Cards'} <span class="meta-card-skeleton-hint">${
                        t('cl.skelMainHint') || '(staples + #1 Ace Spec)'}</span>`, mainItems)}
                    ${sectionHtml(`<i class="ds-usage-dot" data-usage="option" aria-hidden="true"></i> ${
                        t('cl.skelOptions') || 'Options'} <span class="meta-card-skeleton-hint">${
                        t('cl.skelOptionsHint') || '(flex slots + Ace Spec #2\u20133)'}</span>`, optionsItems)}
                    ${sectionHtml(`<i class="ds-usage-dot" data-usage="niche" aria-hidden="true"></i> ${
                        t('cl.skelNiche') || 'Situational'} <span class="meta-card-skeleton-hint">${
                        t('cl.skelNicheHint') || '(rare picks \u2014 click to collapse)'}</span>`, nicheItems, { collapsible: true })}
                </div>`;
                // Die Skelett-Fassung schreibt in einem Zug, also gleich
                // hier nachziehen.
                _currentMetaFilterNachziehen(renderGen);
            }
            document.getElementById('currentMetaDeckTableView')?.classList.add('d-none');
            visualContainer.classList.remove('d-none');
        }
        
        function renderCurrentMetaDeckTable(cards) {
            const tableContainer = document.getElementById('currentMetaDeckTable');
            const tableViewContainer = document.getElementById('currentMetaDeckTableView');
            if (!tableContainer) return;
            
            // Group cards into FOUR tiers: Check Ace Spec FIRST, then by usage percentage
            const coreCards = [];
            const aceSpecCards = [];
            const techCards = [];
            const spicyCards = [];
            
            // Hardcoded Ace Spec names for reliable detection (CSV is_ace_spec is buggy)
            const _aceSpecNamesMeta = ['prime catcher','unfair stamp','master ball','maximum belt','hero\'s cape','awakening drum','reboot pod','survival brace','grand tree','neutral center','sparkling crystal','dangerous laser','scoop up cyclone','computer search','dowsing machine','rock guard','life dew','victory star','g booster','g scope','rich energy','legacy energy','secret box','hyper aroma','neo upper energy','scramble switch','deluxe bomb','megaton blower','amulet of hope','pok\u00e9 vital a'];
            cards.forEach(card => {
                // Check if card is Ace Spec (exclusive category)
                const _cn = String(card.card_name || card.name || '').trim().toLowerCase();
                const isAceSpec = _aceSpecNamesMeta.includes(_cn) ||
                                  (card.rarity && card.rarity.toLowerCase().includes('ace spec')) ||
                                  (Array.isArray(card.rules) && card.rules.some(r => r.toUpperCase().includes('ACE SPEC')));
                
                if (isAceSpec) {
                    aceSpecCards.push(card);
                } else {
                    const pct = parsePct(card.percentage_in_archetype);
                    if (pct >= 80) {
                        coreCards.push(card);
                    } else if (pct >= 15) {
                        techCards.push(card);
                    } else {
                        spicyCards.push(card);
                    }
                }
            });
            
            // Sort each tier using PTCG card sorting
            sortCardsPTCG(coreCards);
            sortCardsPTCG(techCards);
            sortCardsPTCG(spicyCards);
            
            // Sort Ace Spec cards by usage percentage (descending - most played first)
            aceSpecCards.sort((a, b) => parsePct(b.percentage_in_archetype) - parsePct(a.percentage_in_archetype));
            
            const currentDeck = window.currentMetaDeck || {};
            
            // Helper function to render a single tier
            const renderTier = (tierCards, tierTitle, tierEmoji) => {
                if (tierCards.length === 0) return '';
                
                let html = `<div class="tier-listen-huelle">`;
                html += `<h3 style="margin: 20px 0 15px 0; color: #2c3e50; font-size: 1.3em; display: flex; align-items: center; gap: 10px;"><span>${tierEmoji}</span> ${tierTitle}</h3>`;
                html += '<div style="display: flex; flex-direction: column; gap: 15px;">';
                
                tierCards.forEach(card => {
                    const cardName = card.card_name;
                    let displayCard = card;
                    const allCards = window.allCardsDatabase || [];
                    const allVersions = allCards.filter(c => (c.name_en || c.name) === cardName && c.set && c.number);
                    
                    if (currentMetaRarityMode !== 'all' && allVersions.length > 0) {
                        // Set order loaded from sets.json at startup (higher = newer)
                        const SET_ORDER = window.setOrderMap || {};
                        
                        const getRarityValue = (card) => {
                            const r = (card.rarity || card.card_rarity || '').toLowerCase();
                            if (!r || r === '') return 0;
                            if (r.includes('common')) return 1;
                            if (r.includes('uncommon')) return 2;
                            if (r.includes('rare')) return 3;
                            return -1;
                        };
                        
                        allVersions.sort((a, b) => {
                            const rarityDiff = currentMetaRarityMode === 'min' ? getRarityValue(a) - getRarityValue(b) : getRarityValue(b) - getRarityValue(a);
                            if (rarityDiff !== 0) return rarityDiff;
                            return (SET_ORDER[b.set] || 0) - (SET_ORDER[a.set] || 0);
                        });
                        
                        const preferredVersion = allVersions[0];
                        displayCard = {
                            ...card,
                            set_code: preferredVersion.set,
                            set_number: preferredVersion.number,
                            image_url: preferredVersion.image_url || card.image_url
                        };
                    }
                    
                    const imageUrl = getBestCardImage({
                        ...displayCard,
                        card_name: cardName
                    });
                    const rawPercentage = parseLocaleNumber(card.percentage_in_archetype || card.share_percent || 0, 0);
                    const maxCount = parseInt(card.max_count) || card.max_count || '?';
                    const cardNameEscaped = escapeHtmlAttr(escapeJsStr(cardName));
                    const setCode = displayCard.set_code || '';
                    const setNumber = displayCard.set_number || '';
                    const avgCountUsedRaw = parseLocaleNumber(card.average_count || card.avg_count || 0, 0);
                    
                    let deckCount = 0;
                    if (setCode && setNumber) {
                        for (const deckKey in currentDeck) {
                            const match = deckKey.match(/\(([A-Z0-9]+)\s+([A-Z0-9]+)\)$/);
                            if (match && match[1] === setCode && match[2] === setNumber) {
                                deckCount = currentDeck[deckKey] || 0;
                                break;
                            }
                        }
                    } else {
                        deckCount = currentDeck[cardName] || 0;
                    }
                    
                    const decksWithCard = parseLocaleNumber(card.deck_count || card.deck_inclusion_count || 0, 0);
                    const totalDecksInArchetype = parseLocaleNumber(card.total_decks_in_archetype || 0, 0);
                    const totalCount = parseLocaleNumber(card.total_count || 0, 0);
                    const avgCountOverallRaw = parseLocaleNumber(card.average_count_overall || 0, 0);

                    const resolvedPercentage = Number.isFinite(rawPercentage) && rawPercentage > 0
                        ? rawPercentage
                        : (totalDecksInArchetype > 0 && decksWithCard > 0 ? (decksWithCard / totalDecksInArchetype) * 100 : 0);
                    const avgCountUsedValue = Number.isFinite(avgCountUsedRaw) && avgCountUsedRaw > 0
                        ? avgCountUsedRaw
                        : (decksWithCard > 0 ? (totalCount / decksWithCard) : 0);
                    const avgCountOverallValue = Number.isFinite(avgCountOverallRaw) && avgCountOverallRaw > 0
                        ? avgCountOverallRaw
                        : (totalDecksInArchetype > 0 ? (totalCount / totalDecksInArchetype) : 0);

                    const percentage = zahlKomma(Math.min(100, Math.max(0, resolvedPercentage)));
                    const avgCount = Math.max(0, avgCountUsedValue).toFixed(2).replace('.', ',');
                    const avgCountOverall = Math.max(0, avgCountOverallValue).toFixed(2).replace('.', ',');
                    const decksWithCardDisplay = Math.round(Math.max(0, decksWithCard));
                    const totalDecksDisplay = Math.round(Math.max(0, totalDecksInArchetype));

                    /* Befund H6 (07.09.2026): "Usage Share: 92,3 %" stand
                       ohne title, ohne aria-label und ohne Nenner da. Der
                       Nenner ist die Zahl der Listen dieses Archetyps —
                       sie stand zwei Felder weiter als "Deck Count", aber
                       nichts sagte, dass es derselbe Nenner ist.

                       Nachgerechnet an der Datei: percentage_in_archetype
                       ist deck_inclusion_count ÷ total_decks_in_archetype;
                       genau diese beiden Zahlen stehen jetzt in Klammern
                       hinter der Quote. Fehlt die Spalte, rechnet der
                       Code darueber aus denselben zwei Feldern — die
                       Klammer stimmt also in beiden Faellen. */
                    /* BEFUND B5 (07.09.2026): ZWEI NAMEN FUER EINE KENNZAHL.
                       Hier stand "Usage Share:" fest verdrahtet — auf
                       Englisch, mitten in der deutschen Oberflaeche, und
                       unter einem anderen Namen als derselbe Wert im
                       Japan-Reiter, der ueber t('cl.usageShare') laeuft
                       und dort auf Deutsch "Playrate:" heisst
                       (js/i18n.js:612 englisch, :3223 deutsch).

                       Es gewinnt der SCHLUESSEL, nicht ein neuer Name:
                       cl.usageShare ist schon da, wird schon benutzt und
                       ist schon uebersetzt. Ihn hier aufzurufen ist die
                       einzige Aenderung, die keine dritte Schreibweise in
                       die Welt setzt — und sie faellt zugleich das feste
                       Englisch. js/i18n.js gehoert einem anderen
                       Arbeitspaket und wird nicht angefasst; der
                       Rueckfall unten ist der englische Wert aus :612,
                       damit auch ohne i18n kein leeres Feld dasteht. */
                    const _usageLabel = (typeof t === 'function' && t('cl.usageShare') !== 'cl.usageShare')
                        ? t('cl.usageShare')
                        : 'Usage Share:';
                    const _deShare = (typeof getLang === 'function') && getLang() === 'de';
                    const _shareHinweis = _deShare
                        ? `Anteil der Listen dieses Archetyps, die diese Karte führen: `
                          + `${decksWithCardDisplay} von ${totalDecksDisplay} Listen. `
                          + `Quelle: data/current_meta_card_data.csv, Spalte percentage_in_archetype `
                          + `(= deck_inclusion_count ÷ total_decks_in_archetype). `
                          + `Zeitraum: die Turnierzeilen, die der aktive Turnierfilter und das `
                          + `Datenfenster „Daten ab“ übrig lassen.`
                        : `Share of this archetype's lists that run this card: `
                          + `${decksWithCardDisplay} of ${totalDecksDisplay} lists. `
                          + `Source: data/current_meta_card_data.csv, column percentage_in_archetype `
                          + `(= deck_inclusion_count ÷ total_decks_in_archetype). `
                          + `Period: the tournament rows left by the active tournament filter and `
                          + `the “data from” window.`;

                    html += `
                        <div class="card-table-row" data-card-name="${cardName.toLowerCase()}" style="display: flex; align-items: center; background: white; border-radius: 8px; padding: 15px; box-shadow: 0 2px 8px rgba(0,0,0,0.1); gap: 20px;">
                            <div style="flex-shrink: 0; position: relative; width: 120px;">
                                <img src="${imageUrl}" alt="${cardName}" loading="lazy" referrerpolicy="no-referrer" style="width: 100%; border-radius: 6px; cursor: zoom-in; aspect-ratio: 2.5/3.5; object-fit: cover;" onerror="handleCardImageError(this, '${setCode}', '${setNumber}')" onclick="showSingleCard(this.src, '${cardNameEscaped} (${setCode} ${setNumber})');">
                                ${deckCount > 0 ? `<div style="position: absolute; top: 5px; left: 5px; background: #1f8035; color: white; border-radius: 50%; width: 24px; height: 24px; display: flex; align-items: center; justify-content: center; font-weight: bold; font-size: 0.85em; box-shadow: 0 2px 4px rgba(0,0,0,0.3);">${deckCount}</div>` : ''}
                                ${typeof getWishlistBadgeHtml === 'function' ? getWishlistBadgeHtml(cardName, setCode, setNumber) : ''}
                            </div>
                            <div style="flex-grow: 1; min-width: 0;">
                                <h3 style="margin: 0 0 8px 0; font-size: 1.2em; color: #333;">${cardName}</h3>
                                <div style="color: #333; font-size: 0.9em; margin-bottom: 10px; font-weight: 600;">${setCode} ${setNumber}</div>
                                <div style="display: grid; grid-template-columns: repeat(auto-fit, minmax(200px, 1fr)); gap: 10px; margin-bottom: 10px;">
                                    <div title="${escapeHtml(_shareHinweis)}"><span style="color: #555; font-size: 0.85em; font-weight: 600;">${escapeHtml(_usageLabel)}</span> <span style="font-weight: 600; color: #667eea; margin-left: 5px;">${percentage}%</span> <span style="color: #555; font-size: 0.78em; font-weight: 500;">(${decksWithCardDisplay} / ${totalDecksDisplay})</span></div>
                                    <div><span style="color: #555; font-size: 0.85em; font-weight: 600;">Ø Count (if used):</span> <span style="font-weight: 600; color: var(--tint-ok-ink); margin-left: 5px;">${avgCount}x</span></div>
                                    <div><span style="color: #555; font-size: 0.85em; font-weight: 600;">Ø Count (overall):</span> <span style="font-weight: 600; color: #f39c12; margin-left: 5px;">${avgCountOverall}x</span></div>
                                    <div><span style="color: #555; font-size: 0.85em; font-weight: 600;">Deck Count:</span> <span style="font-weight: 600; color: #333; margin-left: 5px;">${decksWithCardDisplay} / ${totalDecksDisplay}</span></div>
                                    <div><span style="color: #555; font-size: 0.85em; font-weight: 600;">Max Count:</span> <span style="font-weight: 600; color: #dc3545; margin-left: 5px;">${maxCount}</span></div>
                                </div>
                            </div>
                            <div style="flex-shrink: 0; display:flex; flex-direction:column; gap:6px;">
                                <button class="btn btn-success" style="padding: 10px 20px; font-size: 0.95em;" onclick="addCardToDeck('currentMeta', '${cardNameEscaped}', '${setCode}', '${setNumber}')">Add to Deck</button>
                                <button class="btn" style="padding: 10px 20px; font-size: 0.85em; background:var(--solid-bad); color:white;" onclick="addCardToProxy('${cardNameEscaped}', '${setCode}', '${setNumber}', 1)">Proxy</button>
                            </div>
                        </div>
                    `;
                });
                
                html += '</div></div>';
                return html;
            };
            
            // Render all FOUR tiers
            let html = '';
            html += renderTier(coreCards, 'Core Cards (80% - 100%)', '');
            html += renderTier(aceSpecCards, 'Ace Spec (Max 1 per Deck)', '');
            html += renderTier(techCards, 'Tech Cards (15% - 79%)', '');
            html += renderTier(spicyCards, 'Spicy Techs (< 15%)', '');
            
            if (html === '') {
                // Befund C (30.08.2026): festes 'No cards found'.
                html = '<p style="text-align: center; padding: 20px; color: #444;">'
                    + escapeHtml(t('cl.noCardsFound')) + '</p>';
            }
            
            tableContainer.innerHTML = html;
            document.getElementById('currentMetaDeckVisual')?.classList.add('d-none');
            tableViewContainer.classList.remove('d-none');
            devLog('Current Meta table rendered with tier grouping:', { core: coreCards.length, aceSpec: aceSpecCards.length, tech: techCards.length, spicy: spicyCards.length });
        }
        
        // Der Filter selbst liegt in js/deck-analysis-shared.js — er war
        // dreimal fast wortgleich da (88-95 %, Messung am 03.09.2026).
        // Hier bleibt nur, was sich zwischen den drei Reitern
        // unterscheidet: die Kennungen und der Typfilter.
        function filterCurrentMetaOverviewCards() {
            window.uebersichtKachelnFiltern({
                suchfeldId: 'currentMetaOverviewSearch',
                gitterId:   'currentMetaDeckGrid',
                zaehlerId:  'currentMetaCardCount',
                typFilter:  currentMetaOverviewCardTypeFilter,
                kartenWort: t('cl.cards'),
            });
        }
        
        function toggleCurrentMetaDeckGridView() {
            const gridViewContainer = document.getElementById('currentMetaDeckVisual');
            const tableViewContainer = document.getElementById('currentMetaDeckTableView');
            // Get button from DOM instead of event
            const gridButtons = document.querySelectorAll('button[onclick*="toggleCurrentMetaDeckGridView"]');
            
            if (!gridViewContainer || !tableViewContainer) {
                console.warn('Grid or table container not found');
                return;
            }
            
            const cards = window.currentCurrentMetaDeckCards;
            if (!cards || cards.length === 0) {
                showToast(t('cl.selectDeckFirst'), 'warning');
                return;
            }
            
            const isGridViewActive = !gridViewContainer.classList.contains('d-none');
            
            // BEFUND (30.08.2026): beide Zweige riefen nur `add('d-none')`
            // — es wurde etwas versteckt und NIE etwas eingeblendet.
            // Gemessen mit drei Klicks hintereinander: das Gitter blieb
            // durchgehend 2404 px sichtbar, die Tabelle durchgehend leer,
            // und nur die Beschriftung kippte einmal um und nie zurueck.
            // Der Grund, warum das Gitter trotzdem stehenblieb: das
            // anschliessende applyCurrentMetaFilter() zeichnet es sofort
            // wieder.
            //
            // Die beiden Geschwisteransichten machen es richtig
            // (toggleDeckGridView in app-city-league.js,
            // togglePastMetaDeckGridView in app-past-meta.js). Derselbe
            // Knopf, drei Ansichten, zwei Verhalten — hier die dritte
            // nachgezogen. Anders als bei City League genuegt hier
            // `d-none` allein: die beiden Behaelter in index.html:1403/1408
            // tragen keine zweite Versteckklasse (nachgesehen, nicht
            // angenommen).
            //
            // Befund J (30.08.2026): der Umschalter beschriftete sich
            // ausserdem in beiden Sprachen englisch.
            // Befund B (30.08.2026): der Zustand wird am Knopf vermerkt,
            // sonst ueberschreibt der naechste Sprachwechsel die
            // zustandsabhaengige Beschriftung mit dem statischen
            // data-i18n-Wert und der Knopf verspricht, was schon da ist.
            if (isGridViewActive) {
                gridViewContainer.classList.add('d-none');
                tableViewContainer.classList.remove('d-none');
                gridButtons.forEach(b => window.ansichtsUmschalterBeschriften(b, 'list'));
            } else {
                tableViewContainer.classList.add('d-none');
                gridViewContainer.classList.remove('d-none');
                gridButtons.forEach(b => window.ansichtsUmschalterBeschriften(b, 'grid'));
            }
            
            // Re-apply filter to preserve percentage filter and render correct view
            applyCurrentMetaFilter();
            
            filterCurrentMetaOverviewCards();
        }
        
        function copyCurrentMetaDeckOverview() {
            const deck = window.currentMetaDeck;
            const hasDeck = deck && Object.keys(deck).length > 0;
            
            const allCards = window.currentCurrentMetaDeckCards || [];
            const allCardsFromDb = window.allCardsDatabase || [];
            
            if (!hasDeck && allCards.length === 0) {
                showToast(t('cl.noCopyCards'), 'warning');
                return;
            }
            
            const cardDataByName = {};
            allCards.forEach(card => {
                cardDataByName[card.card_name] = card;
            });
            allCardsFromDb.forEach(card => {
                if (!cardDataByName[card.name]) {
                    cardDataByName[card.name] = {
                        card_name: card.name,
                        type: card.type || 'Unknown',
                        card_type: card.type || 'Unknown',
                        set_code: card.set,
                        set_number: card.number,
                        rarity: card.rarity
                    };
                }
            });
            
            const deckCards = [];
            
            if (hasDeck) {
                for (const [deckKey, count] of Object.entries(deck)) {
                    if (count <= 0) continue;
                    
                    const baseNameMatch = deckKey.match(/^(.+?)\s*\(/);
                    const baseName = baseNameMatch ? baseNameMatch[1] : deckKey;
                    const setMatch = deckKey.match(/\(([A-Z0-9]+)\s+([A-Z0-9]+)\)$/);
                    const originalSet = setMatch ? setMatch[1] : null;
                    const originalNumber = setMatch ? setMatch[2] : null;
                    
                    let cardData = cardDataByName[baseName];
                    if (!cardData) continue;
                    
                    cardData = { ...cardData };
                    
                    const pref = getRarityPreference(baseName);
                    
                    if (pref && pref.mode === 'specific' && pref.set && pref.number) {
                        const specificCard = allCardsFromDb.find(c => 
                            c.name === baseName && c.set === pref.set && c.number === pref.number
                        );
                        if (specificCard) {
                            cardData.set_code = specificCard.set;
                            cardData.set_number = specificCard.number;
                        }
                    }
                    else if (currentMetaGlobalRarityPreference === 'max' || currentMetaGlobalRarityPreference === 'min') {
                        if (originalSet && originalNumber) {
                            const preferredVersion = getPreferredVersionForCard(baseName, originalSet, originalNumber);
                            if (preferredVersion) {
                                cardData.set_code = preferredVersion.set;
                                cardData.set_number = preferredVersion.number;
                            }
                        }
                    }
                    else if (originalSet && originalNumber) {
                        cardData.set_code = originalSet;
                        cardData.set_number = originalNumber;
                    }
                    
                    deckCards.push({ ...cardData, count: count });
                }
            } else {
                /* BEFUND (30.08.2026): ohne selbstgebautes Deck nahm diese
                   Schleife `max_count` — die HOECHSTE Kopienzahl ueber alle
                   ausgewerteten Listen. Gemessen an Dragapult (Global):
                   die Anzeige darueber sagt "52 Karten / 60 Gesamt", in der
                   Zwischenablage landeten **109** (Pokemon 39, Trainer 58,
                   Energie 12). Die Ausgabe traegt PTCGL-Abschnittskoepfe,
                   sieht also aus wie eine Deckliste — sie ist keine, sondern
                   ein Kartenpool. Deck-Analyse (Japan) lieferte 74.

                   Vergangenes Meta macht es seit dem 29.08. richtig
                   (getPastMetaRepresentativeCardCopies): der Mittelwert ist
                   die repraesentative Kopienzahl, `max_count` nur dort, wo es
                   keinen Mittelwert gibt — also bei einer Auswahl aus einer
                   einzigen Liste. Dieselbe Rechnung, dieselben Feldnamen
                   (average_count_overall / average_count / max_count).

                   Der Boden von einer Kopie bleibt bewusst WEG: er gehoert
                   auf das einzelne Kaertchen im Gitter, damit eine Karte aus
                   0,3 % der Listen dort nicht als "0" steht. In einer
                   Deckliste waeren es erfundene Karten. */
                const einzelneListe = allCards.length > 0 &&
                    allCards.every(c => (parseInt(c.total_decks_in_archetype || 0, 10) || 0) <= 1);
                const zahl = (v) => {
                    const n = parseFloat(String(v == null ? '' : v).replace(',', '.'));
                    return isFinite(n) ? n : 0;
                };
                /* Einzeln runden verliert die Summe: die rohen Mittelwerte
                   ergeben in JEDEM Archetyp exakt 60, gerundet aber nur in
                   10 von 60 Faellen — Dragapult 56, Grimmsnarl Froslass 61.
                   Nach groessten Resten verteilen haelt die Summe.
                   Siehe verteileKopienAufDeckgroesse() in js/app-utils.js. */
                const _verteilung = (!einzelneListe
                        && typeof verteileKopienAufDeckgroesse === 'function')
                    ? verteileKopienAufDeckgroesse(allCards, 60, {
                        wert: (c) => c.average_count_overall ?? c.average_count })
                    : null;
                const _kopienNach = new Map();
                if (_verteilung && _verteilung.basis === 'verteilt') {
                    allCards.forEach((c, i) => _kopienNach.set(c, _verteilung.kopien[i]));
                }
                allCards.forEach(card => {
                    const cardName = card.card_name;
                    const maxCount = einzelneListe
                        ? (parseInt(card.max_count, 10) || 0)
                        : (_kopienNach.has(card)
                            ? _kopienNach.get(card)
                            : Math.round(zahl(card.average_count_overall ?? card.average_count)));
                    if (maxCount <= 0) return;
                    
                    const originalSet = card.set_code || '';
                    const originalNumber = card.set_number || '';
                    let cardData = { ...card };
                    
                    if (currentMetaRarityMode === 'min' || currentMetaRarityMode === 'max') {
                        if (originalSet && originalNumber) {
                            const preferredVersion = getPreferredVersionForCard(cardName, originalSet, originalNumber);
                            if (preferredVersion) {
                                cardData.set_code = preferredVersion.set;
                                cardData.set_number = preferredVersion.number;
                            }
                        }
                    }
                    
                    deckCards.push({
                        card_name: cardName,
                        type: cardData.type || cardData.card_type || 'Unknown',
                        card_type: cardData.type || cardData.card_type || 'Unknown',
                        set_code: cardData.set_code || '',
                        set_number: cardData.set_number || '',
                        count: maxCount
                    });
                });
            }
            
            const sortedCards = sortCardsByType(deckCards);
            
            const pokemon = [];
            const trainer = [];
            const energy = [];
            let pokemonCount = 0;
            let trainerCount = 0;
            let energyCount = 0;
            
            sortedCards.forEach(card => {
                const cardType = card.type || card.card_type || '';
                const category = getCardTypeCategory(cardType);
                const count = card.count;
                const cardName = card.card_name || '';
                const setCode = card.set_code || '';
                const setNumber = card.set_number || '';
                
                const line = `${count} ${cardName} ${setCode} ${setNumber}`.trim();
                
                if (category === 'Pokemon') {
                    pokemon.push(line);
                    pokemonCount += count;
                } else if (category === 'Basic Energy' || category === 'Energy' || category === 'Special Energy') {
                    energy.push(line);
                    energyCount += count;
                } else {
                    trainer.push(line);
                    trainerCount += count;
                }
            });
            
            let output = '';
            if (pokemon.length > 0) output += `Pokémon: ${pokemonCount}\n` + pokemon.join('\n') + '\n\n';
            if (trainer.length > 0) output += `Trainer: ${trainerCount}\n` + trainer.join('\n') + '\n\n';
            if (energy.length > 0) output += `Energy: ${energyCount}\n` + energy.join('\n');
            
            /* BEFUND (01.09.2026): wenn die Zahlen kein volles Deck ergeben,
               landete trotzdem "Deck in Zwischenablage kopiert!" auf dem
               Schirm — und in der Zwischenablage eine Liste, die PTCGL nicht
               annimmt. Der Nutzer sucht den Fehler dann bei sich. Die Zahl
               steht hier ohnehin schon da; sie gehoert in die Meldung. */
            const _gesamt = pokemonCount + trainerCount + energyCount;
            navigator.clipboard.writeText(output).then(() => {
                if (_gesamt === 60) {
                    showToast(t('cl.deckCopied'), 'success');
                } else {
                    showToast(t('cl.deckCopiedIncomplete').replace('{n}', String(_gesamt)),
                        'warning');
                }
            }).catch(err => {
                console.error('Error copying:', err);
                showToast(t('toast.copyFailed'), 'error');
            });
        }
        
        // Add filter change listener
        document.addEventListener('DOMContentLoaded', function() {
            const filterSelect = document.getElementById('currentMetaFilterSelect');
            if (filterSelect) {
                filterSelect.onchange = applyCurrentMetaFilter;
            }
        });
/* Sprachwechsel zieht die Filterzeile der Deck-Analyse (Global) nach.
 *
 * URSACHE (gemessen 30.08.2026): "Aktiver Filter: Alle Turniere" wird im
 * Skript gesetzt, traegt also kein data-i18n und wird von
 * updateTranslationsInDOM() nicht erreicht. FOLGE: nach dem Umschalten
 * auf Englisch stand die deutsche Zeile weiter da.
 *
 * Nur nachziehen, wenn die Zeile ueberhaupt schon etwas sagt — sonst
 * schriebe ein Sprachwechsel auf einer anderen Seite Text in einen
 * verborgenen Reiter. Vorbild: js/app-quellen.js.
 */
document.addEventListener('languageChanged', () => {
    /* i18n hat gerade ALLE data-i18n-Texte neu gesetzt — darunter die
       Beschriftungen mit dem Platzhalter {quote}. Den Namen der Konvention
       wieder einsetzen, sonst stuende dort roh „{quote}". */
    if (typeof cmaQuotenNamenImDom === 'function') cmaQuotenNamenImDom();
    const statusEl = document.getElementById('currentMetaFilterStatus');
    if (statusEl && statusEl.textContent.trim()
        && typeof updateCurrentMetaFilterStatusLabel === 'function') {
        updateCurrentMetaFilterStatusLabel(currentMetaFormatFilter);
    }
    // Auch "44 Karten / 60 Gesamt" und die Kartenliste kommen aus dem
    // Skript. Ohne das hier stand nach dem Umschalten weiter "44 Karten"
    // in einer englischen Oberflaeche. Nur wenn ueberhaupt ein Deck
    // geladen ist — applyCurrentMetaFilter() steigt sonst selbst aus.
    if (Array.isArray(window.currentCurrentMetaDeckCards)
        && window.currentCurrentMetaDeckCards.length
        && typeof applyCurrentMetaFilter === 'function') {
        try {
            applyCurrentMetaFilter();
        } catch (err) {
            console.warn('[i18n] Deck-Analyse (Global) nicht neu gezeichnet:', err);
        }
    }
});

/* UI-43 (28.09.2026, Hausi): der Frische-Chip in der Ueberschrift dieses
 * Reiters („Daten: 27.9.2026 (älteste von 3 Quellen)“) ist entfernt — der
 * Stand steht auf „Aktuelles Meta“. Die Ueberschrift nennt stattdessen das
 * Format (js/ds-nav.js, formatMarke). */


/* UI-153 (Hausi 27.10.2026): Schnellwahl in der Deck-Analyse.
 *
 * WUNSCH: „einfach nur die Sprites der Archetypen aus Tier 1, 2, 3 als Button,
 * dass dann das Deck ausgewaehlt wird — besser, als sich durchs ganze Menue zu
 * scrollen.“
 *
 * Die Tier-Einteilung entsteht in renderCurrentMetaTierList() (Meta-Seite) und
 * liegt danach in window._cmTierGruppen; hier wird sie NICHT neu gerechnet.
 * Ein Knopf erscheint nur, wenn das Deck auch im Auswahlfeld steht — ein Knopf
 * ohne Wirkung waere schlechter als keiner. Gewaehlt wird ueber dasselbe Feld
 * und dieselbe Ladefunktion wie beim Antippen einer Tier-Kachel
 * (navigateToCurrentMetaWithDeck). */
function cmQuickWahlKnoepfe(gruppen, optionen, gewaehlt) {
    const verfuegbar = new Map();
    (optionen || []).forEach(function (o) {
        const w = String(o || '').trim();
        if (w) verfuegbar.set(w.toLowerCase(), w);
    });
    const out = [];
    const schon = new Set();
    (gruppen || []).forEach(function (g, i) {
        (g.namen || []).forEach(function (name) {
            const wert = verfuegbar.get(String(name || '').trim().toLowerCase());
            if (!wert || schon.has(wert)) return;
            schon.add(wert);
            out.push({
                wert: wert,
                tier: i + 1,
                aktiv: String(gewaehlt || '').trim().toLowerCase() === wert.toLowerCase()
            });
        });
    });
    return out;
}

function cmQuickWahlZeichnen() {
    const host = document.getElementById('cmQuickWahl');
    const select = document.getElementById('currentMetaDeckSelect');
    if (!host || !select) return;
    const optionen = Array.from(select.options).map(function (o) { return o.value; }).filter(Boolean);
    const knoepfe = cmQuickWahlKnoepfe(window._cmTierGruppen, optionen, select.value);
    if (!knoepfe.length) { host.hidden = true; host.innerHTML = ''; return; }
    const sym = function (name) {
        return (window.ArchetypeIcons && typeof window.ArchetypeIcons.getIconHtml === 'function')
            ? window.ArchetypeIcons.getIconHtml(name, { size: 'md', layout: 'inline', alt: '' })
            : '';
    };
    let letzte = 0;
    host.innerHTML = knoepfe.map(function (k) {
        const trenner = (letzte && k.tier !== letzte) ? '<span class="cm-qw-trenner" aria-hidden="true"></span>' : '';
        letzte = k.tier;
        const anzeige = (typeof stripExSuffix === 'function') ? stripExSuffix(k.wert) : k.wert;
        const bild = sym(k.wert);
        return trenner + '<button type="button" class="cm-qw-btn" data-archetype="' + escapeHtmlAttr(k.wert) + '"'
            + ' data-tier="' + k.tier + '" aria-pressed="' + (k.aktiv ? 'true' : 'false') + '"'
            + ' title="' + escapeHtmlAttr(anzeige) + ' (Tier ' + k.tier + ')" aria-label="' + escapeHtmlAttr(anzeige) + '">'
            + (bild || '<span class="cm-qw-kurz">' + escapeHtml(anzeige.slice(0, 3)) + '</span>') + '</button>';
    }).join('');
    host.hidden = false;
}

async function cmQuickWahlWaehlen(wert) {
    const select = document.getElementById('currentMetaDeckSelect');
    if (!select || !wert) return;
    const treffer = Array.from(select.options).find(function (o) {
        return String(o.value || '').toLowerCase() === String(wert).toLowerCase();
    });
    if (!treffer) return;
    select.value = treffer.value;
    window.currentMetaArchetype = treffer.value;
    if (typeof syncSearchableSelectDisplay === 'function') syncSearchableSelectDisplay(select);
    cmQuickWahlZeichnen();
    if (typeof loadCurrentMetaDeckData === 'function') await loadCurrentMetaDeckData(treffer.value);
    cmQuickWahlZeichnen();
}

document.addEventListener('click', function (e) {
    const btn = e.target && e.target.closest ? e.target.closest('#cmQuickWahl .cm-qw-btn') : null;
    if (!btn) return;
    cmQuickWahlWaehlen(btn.getAttribute('data-archetype'));
});
document.addEventListener('cm:tierGruppen', cmQuickWahlZeichnen);
document.addEventListener('change', function (e) {
    if (e.target && e.target.id === 'currentMetaDeckSelect') cmQuickWahlZeichnen();
});
document.addEventListener('languageChanged', cmQuickWahlZeichnen);
window.cmQuickWahlKnoepfe = cmQuickWahlKnoepfe;
window.cmQuickWahlZeichnen = cmQuickWahlZeichnen;


/* UI-153: Labs-Verweise fuer die Day-2-Liste. Zwei kleine Dateien, einmal geladen:
 *   labs_tournaments.json          -> Turnier-Nr. je Datum/Name
 *   labs_tournament_decks.csv      -> Deck-Name <-> Deck-Slug
 * Ein Deck-Name, hinter dem ZWEI Slugs stehen (Okidogi, Alakazam, Tyranitar,
 * Toxtricity Box), bekommt keinen Deck-Link, sondern den der Turnier-Deckliste. */
let _cmLabsRefVersprechen = null;
function cmLabsReferenzen() {
    if (!_cmLabsRefVersprechen) {
        _cmLabsRefVersprechen = (async function () {
            try {
                const base = (typeof BASE_PATH !== 'undefined') ? BASE_PATH : '';
                const [tr, zeilen] = await Promise.all([
                    fetch(base + 'labs_tournaments.json').then(function (r) { return r.ok ? r.json() : []; }),
                    fetchAndParseCSV(base + 'labs_tournament_decks.csv', ',')
                ]);
                return cmLabsReferenzenBauen(tr, zeilen);
            } catch (e) {
                _cmLabsRefVersprechen = null;
                return { turniere: [], slugs: new Map() };
            }
        })();
    }
    return _cmLabsRefVersprechen;
}

function cmLabsReferenzenBauen(turniere, deckZeilen) {
    const slugs = new Map();
    (deckZeilen || []).forEach(function (r) {
        if (!r || !r.deck_name || !r.deck_slug) return;
        const k = String(r.deck_name).trim().toLowerCase();
        if (!slugs.has(k)) slugs.set(k, new Set());
        slugs.get(k).add(String(r.deck_slug).trim());
    });
    return { turniere: Array.isArray(turniere) ? turniere : [], slugs: slugs };
}

function cmLabsTurnierName(name) {
    return String(name || '').toLowerCase()
        .replace(/\s*[\u2013\u2014-]\s*limitless\s*$/, '')
        .replace(/\bchampionship\b/g, '')
        .replace(/[^a-z0-9]+/g, ' ').trim();
}

function cmLabsDatumIso(datum) {
    const d = (typeof parseEnglishTournamentDate === 'function') ? parseEnglishTournamentDate(datum) : null;
    if (!d || isNaN(d)) return '';
    return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0');
}

function cmLabsLinkFuer(ref, turnierName, turnierDatum, archetyp) {
    if (!ref || !Array.isArray(ref.turniere)) return '';
    const iso = cmLabsDatumIso(turnierDatum);
    if (!iso) return '';
    const mitId = ref.turniere.filter(function (t) { return t && t.tournament_date && t.tournament_id; });
    let amTag = mitId.filter(function (t) { return t.tournament_date === iso; });
    if (!amTag.length) {
        /* Limitless und Labs fuehren dasselbe Turnier teils mit einem Tag Unterschied
           (Louisville: 10.10. dort, 09.10. hier). Dann zaehlt nur ein EINDEUTIGER Treffer. */
        const t0 = Date.parse(iso + 'T00:00:00Z');
        amTag = mitId.filter(function (t) {
            const d = Date.parse(t.tournament_date + 'T00:00:00Z');
            return Math.abs(d - t0) <= 86400000;
        });
    }
    if (!amTag.length) return '';
    let treffer = null;
    if (amTag.length === 1) {
        treffer = amTag[0];
    } else {
        const ziel = cmLabsTurnierName(turnierName);
        const gleich = amTag.filter(function (t) { return cmLabsTurnierName(t.tournament_name) === ziel; });
        if (gleich.length === 1) treffer = gleich[0];
    }
    if (!treffer) return '';
    const basis = 'https://labs.limitlesstcg.com/' + encodeURIComponent(String(treffer.tournament_id));
    const sl = ref.slugs && ref.slugs.get(String(archetyp || '').trim().toLowerCase());
    if (sl && sl.size === 1) return basis + '/decks/' + encodeURIComponent(Array.from(sl)[0]);
    return basis + '/decks';
}
window.cmLabsLinkFuer = cmLabsLinkFuer;
window.cmLabsReferenzenBauen = cmLabsReferenzenBauen;
