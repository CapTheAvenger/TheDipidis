(function() {
    const BATTLE_JOURNAL_OUTBOX_KEY = 'battleJournalOutboxV1';
    const BATTLE_JOURNAL_DRAFT_KEY = 'battleJournalDraftV1';
    const BATTLE_JOURNAL_THEME_KEY = 'battleJournalThemeV1';
    const BATTLE_JOURNAL_MAX_PREVIEW = 5;
    // Muss zu client/src/online/journal.ts (JOURNAL_KEY) im Showdown-Repo passen.
    const SHOWDOWN_UEBERGABE_KEY = 'thedipidis-journal-uebergabe';
    const SHOWDOWN_UEBERGABE_MAX_MS = 10 * 60 * 1000;
    // Beim Laden gemerkt: der Tieflink-Router schreibt die Adresse spaeter um.
    const JOURNAL_VERLANGT = /^#journal\b/i.test(window.location?.hash || '');

    let battleJournalSyncPromise = null;
    let battleJournalLastStatus = 'ready';
    let battleJournalTheme = localStorage.getItem(BATTLE_JOURNAL_THEME_KEY) || 'dark';

    function battleJournalText(key, fallback) {
        if (typeof t === 'function') {
            const translated = t(key);
            if (translated && translated !== key) return translated;
        }
        return fallback;
    }

    /* ── DAS KAMPFTAGEBUCH RECHNET S/(S+N+U) — UND SAGT ES JETZT AUCH ──
     *
     * ANORDNUNG DES BETREIBERS: „Win-Raten ueberall in der
     * Limitless-Bezeichnung ‚Win %‘ — keine eigenen Begriffe." Das ist
     * KEINE pauschale Umbenennung: js/win-rate-konvention.js haelt
     * „Win %" der Konvention MATCHPUNKTE (3S+U)/(3·Partien) vor, weil
     * Limitless genau diese Spalte so nennt. Eine S/(S+N+U)-Zahl so zu
     * nennen waere derselbe Fehler in die andere Richtung.
     *
     * HIER STEHT KEINE FREMDE DATEI DAHINTER. Diese Datei rechnet ueber
     * die vom Nutzer selbst eingetragenen Partien; die Konvention ist
     * deshalb nicht gemessen, sondern IM CODE ABLESBAR — und an allen
     * vier Zaehlstellen dieselbe: der Nenner ist die Zahl ALLER
     * Eintraege, Unentschieden eingeschlossen.
     *
     *   renderJournalHistory()   total = filtered.length, und
     *                            filtered enthaelt die 'tie'-Eintraege
     *                            (sie werden eine Zeile darueber als
     *                            totalT daraus gezaehlt) -> S/(S+N+U)
     *   shareTournamentSummary() total = entries.length, ties werden
     *                            daraus gezaehlt -> S/(S+N+U)
     *   _renderMASummary()       tot = entries.length, dito
     *   _renderMARankings()      opp[o].total++ fuer JEDEN Eintrag,
     *                            der 'else'-Zweig faengt die Ties ab
     *
     * Das ist MIT_UNENTSCHIEDEN. Eine Bilanz von 3S-1N-1U ergibt hier
     * 60 %, nicht 75 % (S/(S+N)) und nicht 66,7 % (Matchpunkte).
     *
     * Der Name wird zur Laufzeit aus dem Modul geholt, nie
     * abgeschrieben; faellt das Modul aus, steht die FORMEL da — die
     * ist kein vierter Name und nie falsch. Auf der LEINWAND
     * (shareTournamentSummary) gibt es keine Sprechblase, also muss
     * Name UND Formel mit aufs Bild. */
    const BJ_KONVENTION = 'ohneUnentschieden';
    /* DA-47 (Zahlenvertrag, Hausi 05.10.2026: „Rechnung angleichen"):
       das Journal rechnet die Win-Rate wie die ganze Seite, S / (S + N).
       Unentschieden und No-Shows stehen daneben, in keinem Bruch.
       Ohne Sieg und ohne Niederlage gibt es keine Quote (null), nicht 0 %. */
    function bjQuote(siege, niederlagen) {
        const s = Number(siege) || 0, n = Number(niederlagen) || 0;
        return (s + n) > 0 ? Math.round((s / (s + n)) * 100) : null;
    }
    function bjQuoteText(siege, niederlagen) {
        const q = bjQuote(siege, niederlagen);
        return q == null ? '\u2014' : q + '%';
    }

    function bjQuotenFormel(id) {
        const K = (typeof window !== 'undefined') ? window.WinRateKonvention : null;
        const k = (K && typeof K.hol === 'function') ? K.hol(id || BJ_KONVENTION) : null;
        return k ? k.formel : '';
    }

    function bjQuotenName(id) {
        const K = (typeof window !== 'undefined') ? window.WinRateKonvention : null;
        const kurz = (K && typeof K.kurz === 'function') ? K.kurz(id || BJ_KONVENTION) : '';
        return kurz || bjQuotenFormel(id) || String(id || BJ_KONVENTION);
    }

    /** {quote} und {formel} in einem Uebersetzungswert fuellen. */
    function bjMitQuote(text, id) {
        return String(text == null ? '' : text)
            .replace(/\{quote\}/g, bjQuotenName(id))
            .replace(/\{formel\}/g, bjQuotenFormel(id));
    }

    /* Voller Name plus Formel — der Hinweis, der an jeder Quote haengt. */
    function bjQuotenHinweis(id) {
        const K = (typeof window !== 'undefined') ? window.WinRateKonvention : null;
        const lang = (K && typeof K.hinweis === 'function') ? K.hinweis(id || BJ_KONVENTION) : '';
        const name = bjQuotenName(id);
        return lang ? (name + ' — ' + lang) : (name + ' ' + bjQuotenFormel(id));
    }

    function battleJournalSafeJsonParse(raw, fallback) {
        try {
            return JSON.parse(raw);
        } catch (_) {
            return fallback;
        }
    }

    function getBattleJournalOutbox() {
        const raw = localStorage.getItem(BATTLE_JOURNAL_OUTBOX_KEY);
        const parsed = battleJournalSafeJsonParse(raw, []);
        return Array.isArray(parsed) ? parsed.filter(Boolean) : [];
    }

    function saveBattleJournalOutbox(entries) {
        if (!Array.isArray(entries) || entries.length === 0) {
            localStorage.removeItem(BATTLE_JOURNAL_OUTBOX_KEY);
            return;
        }
        localStorage.setItem(BATTLE_JOURNAL_OUTBOX_KEY, JSON.stringify(entries));
    }

    function getBattleJournalDraft() {
        const raw = localStorage.getItem(BATTLE_JOURNAL_DRAFT_KEY);
        const parsed = battleJournalSafeJsonParse(raw, null);
        return parsed && typeof parsed === 'object' ? parsed : {};
    }

    function saveBattleJournalDraft(draft) {
        const safeDraft = {
            tournamentName: String(draft?.tournamentName || '').trim(),
            ownDeck: String(draft?.ownDeck || '').trim(),
            opponentArchetype: String(draft?.opponentArchetype || '').trim(),
            bestOf: String(draft?.bestOf || '').trim(),
            turnOrder: String(draft?.turnOrder || '').trim(),
            result: String(draft?.result || '').trim(),
            games: Array.isArray(draft?.games)
                ? draft.games.slice(0, 3).map(game => ({
                    turnOrder: String(game?.turnOrder || '').trim(),
                    result: String(game?.result || '').trim(),
                    brick: !!game?.brick,
                    mulligan: !!game?.mulligan,
                    notes: String(game?.notes || '').slice(0, 200)
                }))
                : (Array.isArray(draft?.bo3Games)
                    ? draft.bo3Games.slice(0, 3).map(game => ({
                        turnOrder: String(game?.turnOrder || '').trim(),
                        result: String(game?.result || '').trim(),
                        brick: !!game?.brick,
                        mulligan: !!game?.mulligan,
                        notes: String(game?.notes || '').slice(0, 200)
                    }))
                    : [])
        };

        const hasGameDetails = safeDraft.games.some(game => game.turnOrder || game.result);
        if (!safeDraft.tournamentName && !safeDraft.ownDeck && !safeDraft.opponentArchetype && !safeDraft.bestOf && !safeDraft.turnOrder && !safeDraft.result && !hasGameDetails) {
            localStorage.removeItem(BATTLE_JOURNAL_DRAFT_KEY);
            return;
        }
        localStorage.setItem(BATTLE_JOURNAL_DRAFT_KEY, JSON.stringify(safeDraft));
    }

    function battleJournalElements() {
        return {
            overlay: document.getElementById('battleJournalOverlay'),
            sheet: document.getElementById('battleJournalSheet'),
            form: document.getElementById('battleJournalForm'),
            tournamentName: document.getElementById('battleJournalTournamentName'),
            ownDeckValue: document.getElementById('battleJournalOwnDeckValue'),
            ownDeckList: document.getElementById('battleJournalOwnDeckList'),
            opponentValue: document.getElementById('battleJournalOpponentValue'),
            opponentList: document.getElementById('battleJournalOpponentList'),
            bestOfInput: document.getElementById('battleJournalBestOf'),
            noShowInput: document.getElementById('battleJournalNoShow'),
            noShowBtn: document.getElementById('battleJournalNoShowBtn'),
            bestOfRow: document.getElementById('battleJournalBestOfRow'),
            turnOrderInput: document.getElementById('battleJournalTurnOrder'),
            resultInput: document.getElementById('battleJournalResult'),
            gameDetails: document.getElementById('battleJournalGameDetails'),
            lastTournamentRow: document.getElementById('battleJournalLastTournamentRow'),
            lastTournamentLabel: document.getElementById('battleJournalLastTournamentLabel'),
            statusBadge: document.getElementById('battleJournalStatusBadge'),
            pendingCount: document.getElementById('battleJournalPendingCount'),
            pendingList: document.getElementById('battleJournalPendingList'),
            fabBadge: document.getElementById('battleJournalFabBadge'),
            profilePending: document.getElementById('battleJournalProfilePending'),
            profileState: document.getElementById('battleJournalProfileState'),
            saveFx: document.getElementById('battleJournalSaveFx'),
            themeToggle: document.getElementById('battleJournalThemeToggle'),
            metaInput: document.getElementById('battleJournalMeta'),
            typeInput: document.getElementById('battleJournalType'),
            brickInput: document.getElementById('battleJournalBrick'),
            mulliganInput: document.getElementById('battleJournalMulligan'),
            notesInput: document.getElementById('battleJournalNotes')
        };
    }

    function getBattleJournalActiveTab() {
        return document.querySelector('.tab-content.active')?.id || null;
    }

    function getBattleJournalCurrentOwnDeck() {
        const activeTab = getBattleJournalActiveTab();
        if (activeTab === 'city-league' || activeTab === 'city-league-analysis') return String(window.currentCityLeagueArchetype || '').trim();
        if (activeTab === 'current-meta' || activeTab === 'current-analysis') return String(window.currentMetaArchetype || '').trim();
        if (activeTab === 'past-meta') return String(window.pastMetaCurrentArchetype || '').trim();
        return String(window.currentMetaArchetype || window.currentCityLeagueArchetype || window.pastMetaCurrentArchetype || '').trim();
    }

    // Pull deck names from the MetaCall module (current_meta_card_data CSV).
    // Eagerly loaded at app start by MetaCall.preload() — independent of
    // whether the user has opened the Current Meta tab yet (where the
    // <select id="currentMetaDeckSelect"> options get populated).
    function getMetaCallDeckNames() {
        try {
            return (window.MetaCall && typeof window.MetaCall.getDeckNames === 'function')
                ? window.MetaCall.getDeckNames()
                : [];
        } catch (_e) { return []; }
    }

    function getValuesFromSelect(selectId) {
        const select = document.getElementById(selectId);
        if (!select) return [];
        return Array.from(select.querySelectorAll('option'))
            .map(option => String(option.value || '').trim())
            .filter(v => v && !v.startsWith('GROUP:'));
    }

    function getBattleJournalSavedDeckNames() {
        return Array.isArray(window.userDecks)
            ? window.userDecks.map(deck => String(deck?.name || '').trim()).filter(Boolean)
            : [];
    }

    function uniqueSorted(values) {
        return Array.from(new Set(values.filter(v => v && !v.startsWith('GROUP:')))).sort((left, right) => left.localeCompare(right));
    }

    function getTopOpponentChoices() {
        // Prefer the Current Meta dropdown when it's populated (it has deck
        // counts in the labels for ranking). Fall back to MetaCall's deck
        // list — already share-sorted desc — when the dropdown hasn't been
        // built yet (user hasn't visited the Current Meta tab this session).
        const select = document.getElementById('currentMetaDeckSelect');
        const hasOptions = !!(select && select.querySelectorAll('option').length > 0);
        if (!hasOptions) {
            return getMetaCallDeckNames().slice(0, 8);
        }

        const parsed = Array.from(select.querySelectorAll('option'))
            .map(option => {
                const value = String(option.value || '').trim();
                const label = String(option.textContent || '').trim();
                const countMatch = label.match(/\((\d+)\s*Decks?/i);
                return { value, count: countMatch ? parseInt(countMatch[1], 10) : 0 };
            })
            .filter(item => !!item.value && !item.value.startsWith('GROUP:'))
            .sort((a, b) => b.count - a.count || a.value.localeCompare(b.value));

        return parsed.slice(0, 8).map(item => item.value);
    }

    function getExtendedOpponentChoices() {
        // Pulled from international Current Meta + Past Meta dropdowns,
        // plus MetaCall's deck list as a safety net so suggestions work
        // immediately on app load — before the user has opened either
        // meta tab and triggered their <select> population. City League
        // is intentionally excluded (German/regional names don't match
        // the international archetypes the user logs).
        return uniqueSorted([
            ...getMetaCallDeckNames(),
            ...getValuesFromSelect('currentMetaDeckSelect'),
            ...getValuesFromSelect('pastMetaDeckSelect')
        ]);
    }

    // Cached choice lists for the custom autocomplete dropdowns. The
    // native <datalist> popup is broken/inline on Android (Samsung
    // Internet, some Chromium variants) and was rendering suggestions
    // as plain text on top of the form labels. We render our own
    // floating popover instead — see bjShowAutocomplete below.
    let _bjOwnDeckChoices  = [];
    let _bjOpponentChoices = [];

    function renderDeckChoices() {
        const els = battleJournalElements();
        const draft = getBattleJournalDraft();
        // Same rationale as getExtendedOpponentChoices: international
        // Current Meta + Past Meta names only, plus the user's own
        // saved decks. City League is dropped to avoid German/local
        // names polluting the suggestion list.
        const allOwnDeckChoices = uniqueSorted([
            getBattleJournalCurrentOwnDeck(),
            ...getBattleJournalSavedDeckNames(),
            ...getMetaCallDeckNames(),
            ...getValuesFromSelect('currentMetaDeckSelect'),
            ...getValuesFromSelect('pastMetaDeckSelect')
        ]);
        _bjOwnDeckChoices = allOwnDeckChoices;

        if (els.ownDeckList) {
            els.ownDeckList.innerHTML = allOwnDeckChoices
                .map(name => `<option value="${escapeHtml(name)}"></option>`)
                .join('');
        }

        const allOpponentChoices = uniqueSorted([
            ...getTopOpponentChoices(),
            ...getExtendedOpponentChoices()
        ]);
        _bjOpponentChoices = allOpponentChoices;

        if (els.opponentList) {
            els.opponentList.innerHTML = allOpponentChoices
                .map(name => `<option value="${escapeHtml(name)}"></option>`)
                .join('');
        }

        // Only restore draft values — never auto-fill so users can type freely
        if (els.ownDeckValue && !els.ownDeckValue.value && draft.ownDeck) {
            els.ownDeckValue.value = draft.ownDeck;
        }
        if (els.opponentValue && !els.opponentValue.value && draft.opponentArchetype) {
            els.opponentValue.value = draft.opponentArchetype;
        }
    }

    // Custom autocomplete (replaces native datalist for Android compat).
    // Returns the input + dropdown elements + the choice array for the
    // requested field.
    function _bjAutocompleteEls(field) {
        const isOwn = field === 'ownDeck';
        return {
            input: document.getElementById(isOwn ? 'battleJournalOwnDeckValue' : 'battleJournalOpponentValue'),
            dropdown: document.getElementById(isOwn ? 'battleJournalOwnDeckAutocomplete' : 'battleJournalOpponentAutocomplete'),
            choices: isOwn ? _bjOwnDeckChoices : _bjOpponentChoices
        };
    }

    function bjShowAutocomplete(field) {
        let { input, dropdown, choices } = _bjAutocompleteEls(field);
        if (!input || !dropdown) return;
        // Cache may have been built before MetaCall.preload finished or
        // before the meta-tab <select>s were populated. Lazy-refresh on
        // first focus so the user always gets fresh suggestions.
        if (!Array.isArray(choices) || choices.length === 0) {
            try { renderDeckChoices(); } catch (_e) { /* tolerate */ }
            choices = _bjAutocompleteEls(field).choices;
        }
        if (!Array.isArray(choices) || choices.length === 0) {
            dropdown.classList.add('d-none');
            return;
        }
        const term = String(input.value || '').trim().toLowerCase();
        let matches = choices;
        if (term) {
            matches = choices.filter(name => name && name.toLowerCase().includes(term));
        }
        matches = matches.slice(0, 12);
        if (matches.length === 0) {
            /* VP-27: statt still zu verschwinden sagt die Liste, dass der
             * eingegebene Name kein bekanntes Deck ist — gespeichert wird
             * er trotzdem so, wie er dasteht. */
            const de = (typeof getLang !== 'function') || getLang() === 'de';
            dropdown.innerHTML = `<div class="bj-autocomplete-leer" role="status">${escapeHtml(de
                ? 'Kein bekanntes Deck — wird so gespeichert, wie du es schreibst.'
                : 'No known deck — it will be saved as you typed it.')}</div>`;
            dropdown.classList.remove('d-none');
            return;
        }
        /* Keine Handler im Markup mehr — die Auswahl haengt unten an
         * einer Erkennung, die Tippen von Wischen unterscheidet. Name und
         * Feld reisen als Datenattribute mit. */
        dropdown.innerHTML = matches.map(name =>
            `<div class="bj-autocomplete-item" role="option"
                  data-bj-field="${escapeHtmlAttr(field)}"
                  data-bj-name="${escapeHtmlAttr(name)}"
            >${escapeHtml(name)}</div>`
        ).join('');
        dropdown.classList.remove('d-none');
    }

    /* ── Tippen ist nicht Wischen ──────────────────────────────────
     *
     * Hier stand ontouchstart="event.preventDefault(); bjSelectAutocomplete(...)".
     * Auf dem Telefon ist die erste Beruehrung eines Wischens damit schon
     * die Auswahl gewesen: der Betreiber wollte in der Gegnerliste
     * scrollen und hatte sofort ein Deck im Feld. Das preventDefault hat
     * zusaetzlich das Scrollen der Liste selbst unterbunden — es gab also
     * gar keinen Weg, den fuenften Eintrag zu erreichen.
     *
     * Jetzt merkt sich touchstart nur die Stelle, touchmove verwirft die
     * Beruehrung, sobald der Finger wandert, und erst touchend waehlt aus.
     * Kein passives Zuhoeren bei touchend, weil dort preventDefault
     * gebraucht wird: das unterdrueckt den nachgereichten Klick und damit
     * eine zweite Auswahl.
     */
    const BJ_TIPP_WEG  = 10;    /* px, ab hier ist es ein Wischen */
    const BJ_TIPP_ZEIT = 700;   /* ms, danach ist es ein langes Halten */
    let _bjTippStart = null;

    function _bjItemAus(ev) {
        const ziel = ev.target;
        return (ziel && ziel.closest) ? ziel.closest('.bj-autocomplete-item') : null;
    }

    function _bjWaehleAusItem(item) {
        if (!item) return;
        const feld = item.getAttribute('data-bj-field');
        const name = item.getAttribute('data-bj-name');
        if (feld && name) bjSelectAutocomplete(feld, name);
    }

    document.addEventListener('touchstart', function (ev) {
        const item = _bjItemAus(ev);
        if (!item || !ev.touches || ev.touches.length !== 1) { _bjTippStart = null; return; }
        const t = ev.touches[0];
        _bjTippStart = { x: t.clientX, y: t.clientY, item: item, zeit: Date.now() };
    }, { passive: true });

    document.addEventListener('touchmove', function (ev) {
        if (!_bjTippStart || !ev.touches || !ev.touches.length) return;
        const t = ev.touches[0];
        if (Math.abs(t.clientX - _bjTippStart.x) > BJ_TIPP_WEG
            || Math.abs(t.clientY - _bjTippStart.y) > BJ_TIPP_WEG) {
            _bjTippStart = null;
        }
    }, { passive: true });

    document.addEventListener('touchcancel', function () { _bjTippStart = null; }, { passive: true });

    document.addEventListener('touchend', function (ev) {
        const start = _bjTippStart;
        _bjTippStart = null;
        if (!start) return;
        if (_bjItemAus(ev) !== start.item) return;
        if (Date.now() - start.zeit > BJ_TIPP_ZEIT) return;
        ev.preventDefault();          // unterdrueckt den nachgereichten Klick
        _bjWaehleAusItem(start.item);
    }, { passive: false });

    /* Am Rechner: mousedown nur abfangen, damit das Eingabefeld den Fokus
     * behaelt und die Liste nicht vor dem Klick verschwindet. Ausgewaehlt
     * wird beim Klick. */
    document.addEventListener('mousedown', function (ev) {
        if (_bjItemAus(ev)) ev.preventDefault();
    });

    document.addEventListener('click', function (ev) {
        const item = _bjItemAus(ev);
        if (!item) return;
        ev.preventDefault();
        _bjWaehleAusItem(item);
    });

    function bjHideAutocomplete(field) {
        const { dropdown } = _bjAutocompleteEls(field);
        if (dropdown) dropdown.classList.add('d-none');
    }

    function bjSelectAutocomplete(field, name) {
        const { input } = _bjAutocompleteEls(field);
        if (input) {
            input.value = name;
            // Fire input event so the draft persistence + any other
            // listeners pick up the value just like a typed entry.
            input.dispatchEvent(new Event('input', { bubbles: true }));
            input.blur();
        }
        bjHideAutocomplete(field);
    }

    // ── Last tournament quick-select ─────────────────────────

    function getLastTournament() {
        // Check outbox (pending local entries) first, then synced history cache
        const outbox = getBattleJournalOutbox();
        for (let i = outbox.length - 1; i >= 0; i--) {
            if (outbox[i]?.tournamentName) {
                return { tournamentName: outbox[i].tournamentName, ownDeck: outbox[i].ownDeck || '', meta: outbox[i].meta || '', tournamentType: outbox[i].tournamentType || '' };
            }
        }
        // Also check Firestore-synced entries (journalHistoryCache is sorted newest first)
        if (Array.isArray(journalHistoryCache)) {
            for (const entry of journalHistoryCache) {
                if (entry?.tournamentName) {
                    return { tournamentName: entry.tournamentName, ownDeck: entry.ownDeck || '', meta: entry.meta || '', tournamentType: entry.tournamentType || '' };
                }
            }
        }
        return null;
    }

    function renderLastTournamentButton() {
        const els = battleJournalElements();
        if (!els.lastTournamentRow || !els.lastTournamentLabel) return;
        const last = getLastTournament();
        if (!last) {
            els.lastTournamentRow.classList.add('d-none');
            return;
        }
        const deckSuffix = last.ownDeck ? ` (${last.ownDeck})` : '';
        els.lastTournamentLabel.textContent = last.tournamentName + deckSuffix;
        els.lastTournamentRow.dataset.lastMeta = last.meta;
        els.lastTournamentRow.dataset.lastType = last.tournamentType;
        els.lastTournamentRow.classList.remove('d-none');
    }

    function applyLastTournament() {
        const els = battleJournalElements();
        const last = getLastTournament();
        if (!last) return;
        if (els.tournamentName) els.tournamentName.value = last.tournamentName;
        if (els.ownDeckValue) els.ownDeckValue.value = last.ownDeck;
        // Also restore meta and type
        const row = document.getElementById('battleJournalLastTournamentRow');
        const lastMeta = row?.dataset.lastMeta || '';
        const lastType = row?.dataset.lastType || '';
        if (lastMeta) {
            const metaSel = document.getElementById('battleJournalMeta');
            if (metaSel) metaSel.value = lastMeta;
        }
        if (lastType) selectJournalType(lastType);
    }

    /* FE-61 (T3-08, 05.10.2026): die Folgerunde. „+ Match" an der
       Turniergruppe belegte Turnier, Format und Typ vor, aber nicht das
       eigene Deck — jede Runde kostete 3 Handgriffe mehr, und es gab
       keine Rundennummer. _folgerunde liest beides aus den Eintraegen
       DIESES Turniers (gleicher Name und, wenn gesetzt, gleiches Format):
       das Deck aus dem neuesten Eintrag, die Runde = Zahl der Eintraege + 1.
       Nur lesen; gespeicherte Eintraege werden nicht angefasst. */
    function _folgerunde(eintraege, name, meta) {
        const liste = (Array.isArray(eintraege) ? eintraege : []).filter(function (e) {
            return e && (e.tournamentName || '') === (name || '')
                && (!meta || (e.meta || '') === meta);
        });
        if (!liste.length) return { deck: '', runde: 1 };
        const neuester = liste.reduce(function (a, b) {
            return (b.createdAtMs || 0) > (a.createdAtMs || 0) ? b : a;
        });
        return { deck: neuester.ownDeck || '', runde: liste.length + 1 };
    }

    function continueJournalTournament(name, meta, type) {
        openBattleJournalSheet();
        // Pre-fill tournament fields after sheet opens
        const nameEl = document.getElementById('battleJournalTournamentName');
        if (nameEl) nameEl.value = name || '';
        const metaSel = document.getElementById('battleJournalMeta');
        if (metaSel && meta) metaSel.value = meta;
        if (type) selectJournalType(type);
        const fr = _folgerunde(journalHistoryCache, name, meta);
        const els = battleJournalElements();
        if (fr.deck && els.ownDeckValue) {
            els.ownDeckValue.value = fr.deck;
            try { persistBattleJournalDraftFromForm(); } catch (e) { /* Entwurf ist Komfort */ }
        }
        journalHinweis(battleJournalText('bj.rundeN', 'Runde {n}').replace('{n}', String(fr.runde))
            + (fr.deck ? ' \u00b7 ' + fr.deck : ''));
    }

    /* Die Zeile unter dem Turniernamen: Rundennummer (FE-61) oder Herkunft
       aus TCG Showdown (TS-10). openBattleJournalSheet leert sie. */
    function journalHinweis(text) {
        const nameEl = document.getElementById('battleJournalTournamentName');
        if (!nameEl || !nameEl.parentNode) return;
        let hinweis = document.getElementById('battleJournalRundenHinweis');
        if (!hinweis) {
            hinweis = document.createElement('div');
            hinweis.id = 'battleJournalRundenHinweis';
            hinweis.className = 'bj-runden-hinweis';
            hinweis.setAttribute('aria-live', 'polite');
            nameEl.parentNode.insertBefore(hinweis, nameEl.nextSibling);
        }
        hinweis.textContent = text;
    }

    /* TS-10 (24.12.2026): ein Match aus TCG Showdown. Showdown legt das
       Ergebnis in localStorage ab (gleiche Herkunft) und oeffnet /#journal;
       hier geht das Formular vorausgefuellt auf. Gespeichert wird erst mit
       „Match speichern". Fremde Daten: nur bekannte Werte kommen durch. */
    function showdownUebergabePruefen(roh, jetzt) {
        const d = battleJournalSafeJsonParse(roh, null);
        if (!d || typeof d !== 'object' || d.v !== 1) return null;
        if (typeof d.ts !== 'number' || Math.abs(jetzt - d.ts) > SHOWDOWN_UEBERGABE_MAX_MS) return null;
        const wertung = (x) => (['win', 'loss', 'tie'].indexOf(x) >= 0 ? x : '');
        const deck = (x) => (typeof x === 'string' ? x.replace(/[\u0000-\u001f\u007f]/g, ' ').trim().slice(0, 60) : '');
        if (d.bestOf !== 'bo1' && d.bestOf !== 'bo3') return null;
        const games = (Array.isArray(d.games) ? d.games : []).slice(0, d.bestOf === 'bo3' ? 3 : 1).map((g) => ({
            turnOrder: g && (g.turnOrder === 'first' || g.turnOrder === 'second') ? g.turnOrder : '',
            result: wertung(g && g.result)
        }));
        if (!wertung(d.result) || !games.some((g) => g.result)) return null;
        // BO3 hat im Formular immer drei Zeilen; so passt der Vergleich in spieleKennung.
        while (d.bestOf === 'bo3' && games.length < 3) games.push({ turnOrder: '', result: '' });
        return { ownDeck: deck(d.ownDeck), opponentDeck: deck(d.opponentDeck), bestOf: d.bestOf, games: games, result: d.result };
    }

    /* Nur die Ergebnisse, Zeile fuer Zeile: wer die Reihenfolge korrigiert,
       aendert den Ausgang nicht; BO1 (eine Zeile) ist nicht BO3 (drei). */
    function spieleKennung(games) {
        return (games || []).map((g) => (g && g.result) || '-').join('|');
    }

    /* Wer ein Match bei 1:0 aufgibt, hat es verloren, obwohl die Games 1:1
       stehen; ein vereinbartes Tie bei 1:0 ist ein Tie. Das weiss nur
       Showdown. Es gilt, solange die Games so bleiben, wie sie kamen —
       aendert jemand eines, rechnet das Journal wieder selbst. */
    let showdownWertung = null;
    function matchErgebnis(games) {
        const abgeleitet = deriveOverallResult(games);
        if (showdownWertung && showdownWertung.kennung === spieleKennung(games)) {
            return { turnOrder: abgeleitet.turnOrder, result: showdownWertung.result };
        }
        return abgeleitet;
    }

    // Der Hinweis nennt das Showdown-Ergebnis nur, solange es auch gilt.
    function showdownHinweisSetzen() {
        if (!showdownWertung) return;
        journalHinweis(showdownWertung.kennung === spieleKennung(getGameDetails()) ? showdownWertung.hinweis : '');
    }

    function showdownUebergabeEinlesen() {
        if (!JOURNAL_VERLANGT) return false;
        let roh = null;
        try {
            roh = localStorage.getItem(SHOWDOWN_UEBERGABE_KEY);
            if (roh) localStorage.removeItem(SHOWDOWN_UEBERGABE_KEY);
        } catch (_e) { return false; }
        const u = roh ? showdownUebergabePruefen(roh, Date.now()) : null;
        if (!u) return false;
        openBattleJournalSheet();
        const els = battleJournalElements();
        if (els.ownDeckValue) els.ownDeckValue.value = u.ownDeck;
        if (els.opponentValue) els.opponentValue.value = u.opponentDeck;
        selectJournalType('Testing');
        setBattleJournalChoice('bestOf', u.bestOf);
        applyGameDetails(u.games);
        const wort = { win: ['bj.win', 'Win'], loss: ['bj.loss', 'Loss'], tie: ['bj.tie', 'Tie'] }[u.result];
        showdownWertung = {
            kennung: spieleKennung(u.games),
            result: u.result,
            hinweis: battleJournalText('bj.ausShowdown', 'Aus TCG Showdown: {ergebnis}. Prüfen, dann speichern.')
                .replace('{ergebnis}', battleJournalText(wort[0], wort[1]))
        };
        persistBattleJournalDraftFromForm(); // setzt auch den Hinweis
        return true;
    }

    // ── Dynamic game rows ────────────────────────────────────

    function getGameCount() {
        const els = battleJournalElements();
        const bestOf = String(els.bestOfInput?.value || '').trim();
        if (bestOf === 'bo3') return 3;
        if (bestOf === 'bo1') return 1;
        return 0;
    }

    /* VP-33 (22.12.2026): bei BO3 stehen Brick, Mulligan und Notiz an jedem
       Game. Die Match-Felder darunter gelten dann nicht — sichtbar geblieben,
       tippte man hinein und die Eingabe landete nirgends. Bei einem No-Show
       gibt es keine Games, also bleiben sie dort stehen. */
    function matchFelderSetzen() {
        const felder = document.querySelector('.bj-extra-fields');
        if (felder) felder.hidden = getGameCount() > 1 && !noShowAn();
    }

    function renderGameRows() {
        const els = battleJournalElements();
        matchFelderSetzen();
        if (!els.gameDetails) return;
        const count = getGameCount();

        if (count === 0) {
            els.gameDetails.classList.add('d-none');
            els.gameDetails.innerHTML = '<span class="battle-journal-label" data-i18n="bj.gameDetails">Game Details</span>';
            return;
        }

        els.gameDetails.classList.remove('d-none');

        const firstLabel = battleJournalText('bj.first', 'First');
        const secondLabel = battleJournalText('bj.second', 'Second');
        const winLabel = battleJournalText('bj.win', 'Win');
        const lossLabel = battleJournalText('bj.loss', 'Loss');
        const tieLabel = battleJournalText('bj.tie', 'Tie');
        const goingLabel = battleJournalText('bj.turnOrder', 'Going');
        const resultLabel = battleJournalText('bj.result', 'Result');
        const headerLabel = battleJournalText('bj.gameDetails', 'Game Details');
        const brickTitle = battleJournalText('bj.brickToggleTitle', 'Brick (Pech-Spiel)');
        const mulliganTitle = battleJournalText('bj.mulliganToggleTitle', 'Mulligan in diesem Game');
        const notesPlaceholder = battleJournalText('bj.gameNotesPlaceholder', 'Notiz zu diesem Game...');

        // BO3 (count > 1): brick + mulligan + notes belong on individual
        // games. BO1 has a single game so the match-level inputs already
        // cover that case — adding them per-game would just duplicate.
        const showPerGameExtras = count > 1;
        let html = `<span class="battle-journal-label">${escapeHtml(headerLabel)}</span>`;
        for (let i = 1; i <= count; i++) {
            const extrasHtml = showPerGameExtras ? `
                    <div class="battle-journal-game-extras">
                        <input type="hidden" id="battleJournalGame${i}Brick" value="">
                        <button type="button" class="bj-game-brick-btn" id="battleJournalGame${i}BrickBtn" data-game="${i}" onclick="setGameChoice(${i},'brick','1')" title="${escapeHtml(brickTitle)}" aria-label="${escapeHtml(brickTitle)}">🧱</button>
                        <input type="hidden" id="battleJournalGame${i}Mulligan" value="">
                        <button type="button" class="bj-game-mulligan-btn" id="battleJournalGame${i}MulliganBtn" data-game="${i}" onclick="setGameChoice(${i},'mulligan','1')" title="${escapeHtml(mulliganTitle)}" aria-label="${escapeHtml(mulliganTitle)}">🔄</button>
                        <input type="text" id="battleJournalGame${i}Notes" class="bj-game-notes-input" maxlength="200" placeholder="${escapeHtml(notesPlaceholder)}" oninput="onGameNotesInput(${i})">
                    </div>` : '';
            html += `
                <div class="battle-journal-game-row">
                    <span class="battle-journal-bo3-game">Game ${i}</span>
                    <input type="hidden" id="battleJournalGame${i}Turn" value="">
                    <input type="hidden" id="battleJournalGame${i}Result" value="">
                    <div class="battle-journal-game-btns">
                        <div class="battle-journal-choice-group">
                            <button type="button" class="battle-journal-choice" data-field="game${i}Turn" data-value="first" onclick="setGameChoice(${i},'turn','first')">${escapeHtml(firstLabel)}</button>
                            <button type="button" class="battle-journal-choice" data-field="game${i}Turn" data-value="second" onclick="setGameChoice(${i},'turn','second')">${escapeHtml(secondLabel)}</button>
                        </div>
                        <div class="battle-journal-choice-group battle-journal-choice-group-result">
                            <button type="button" class="battle-journal-choice battle-journal-choice-win" data-field="game${i}Result" data-value="win" onclick="setGameChoice(${i},'result','win')">W</button>
                            <button type="button" class="battle-journal-choice battle-journal-choice-loss" data-field="game${i}Result" data-value="loss" onclick="setGameChoice(${i},'result','loss')">L</button>
                            <button type="button" class="battle-journal-choice battle-journal-choice-tie" data-field="game${i}Result" data-value="tie" onclick="setGameChoice(${i},'result','tie')">T</button>
                        </div>
                    </div>${extrasHtml}
                </div>`;
        }
        els.gameDetails.innerHTML = html;
    }

    function getGameDetails() {
        const count = getGameCount();
        const games = [];
        for (let i = 1; i <= count; i++) {
            const turnEl = document.getElementById(`battleJournalGame${i}Turn`);
            const resultEl = document.getElementById(`battleJournalGame${i}Result`);
            const brickEl = document.getElementById(`battleJournalGame${i}Brick`);
            const mulliganEl = document.getElementById(`battleJournalGame${i}Mulligan`);
            const notesEl = document.getElementById(`battleJournalGame${i}Notes`);
            const game = {
                turnOrder: String(turnEl?.value || '').trim(),
                result: String(resultEl?.value || '').trim()
            };
            // Per-game brick/mulligan/notes only exist for BO3 (count > 1).
            // Omit the fields entirely for BO1 so the saved object stays as before.
            if (brickEl) game.brick = brickEl.value === '1';
            if (mulliganEl) game.mulligan = mulliganEl.value === '1';
            if (notesEl) game.notes = String(notesEl.value || '').trim();
            games.push(game);
        }
        return games;
    }

    function applyGameDetails(details) {
        const count = getGameCount();
        const games = Array.isArray(details) ? details : [];
        for (let i = 1; i <= count; i++) {
            const g = games[i - 1] || {};
            const turnVal = String(g.turnOrder || '').trim();
            const resultVal = String(g.result || '').trim();
            const turnEl = document.getElementById(`battleJournalGame${i}Turn`);
            const resultEl = document.getElementById(`battleJournalGame${i}Result`);
            if (turnEl) turnEl.value = turnVal;
            if (resultEl) resultEl.value = resultVal;
            // Highlight the correct buttons
            document.querySelectorAll(`[data-field="game${i}Turn"]`).forEach(btn => {
                btn.classList.toggle('is-selected', btn.dataset.value === turnVal);
            });
            document.querySelectorAll(`[data-field="game${i}Result"]`).forEach(btn => {
                btn.classList.toggle('is-selected', btn.dataset.value === resultVal);
            });
            // Per-game brick + mulligan + notes — only present in DOM for BO3.
            const brickEl = document.getElementById(`battleJournalGame${i}Brick`);
            const brickBtn = document.getElementById(`battleJournalGame${i}BrickBtn`);
            const mulliganEl = document.getElementById(`battleJournalGame${i}Mulligan`);
            const mulliganBtn = document.getElementById(`battleJournalGame${i}MulliganBtn`);
            const notesEl = document.getElementById(`battleJournalGame${i}Notes`);
            if (brickEl) {
                const isBrick = !!g.brick;
                brickEl.value = isBrick ? '1' : '';
                if (brickBtn) brickBtn.classList.toggle('is-active', isBrick);
            }
            if (mulliganEl) {
                const isMull = !!g.mulligan;
                mulliganEl.value = isMull ? '1' : '';
                if (mulliganBtn) mulliganBtn.classList.toggle('is-active', isMull);
            }
            if (notesEl) notesEl.value = String(g.notes || '');
        }
    }

    /* ── No-Show ──────────────────────────────────────────────────
     *
     * Ein Sieg, weil der Gegner nicht erschienen ist, zaehlt fuers
     * TURNIERERGEBNIS wie jeder andere Sieg — drei Punkte. Ueber das
     * MATCHUP sagt er nichts: es wurde keine Partie gespielt. Wer ihn
     * in die Siegquote gegen ein Deck einrechnet, macht dieses Deck
     * besser, als es ist.
     *
     * Deshalb gibt es genau zwei Fragen, und sie werden hier einmal
     * beantwortet statt an neun Fundstellen einzeln:
     *
     *   alsSiegGewertet(r)  — zaehlt das fuer die Bilanz als Sieg?
     *   nurGespielte(liste) — was darf ueber ein Matchup aussagen?
     *
     * Die Gefahr sitzt in der Form `if (win) … else if (loss) … else
     * tie` — die steht an neun Stellen, und ein neuer Wert landet dort
     * still im Unentschieden. Jede dieser Stellen filtert jetzt vorher
     * oder fragt ausdruecklich. */
    var NO_SHOW = 'noshow';
    function istNoShow(e) {
        if (!e) return false;
        return (typeof e === 'string' ? e : e.result) === NO_SHOW;
    }
    function alsSiegGewertet(result) {
        return result === 'win' || result === NO_SHOW;
    }
    /* FE-61: ein No-Show hat keinen Gegner. Die Zeile hiess dann
       „Deck vs Opponent" (englisch, und ein Gegner, den es nicht gab). */
    function _bjGegnerLeer(e) {
        return istNoShow(e)
            ? battleJournalText('bj.keinGegner', 'kein Gegner erschienen')
            : battleJournalText('bj.gegnerUnbekannt', 'Gegner unbekannt');
    }
    function nurGespielte(entries) {
        return (Array.isArray(entries) ? entries : []).filter(function (e) {
            return !istNoShow(e);
        });
    }

    function deriveOverallResult(games) {
        if (!games || games.length === 0) return { turnOrder: '', result: '' };
        // Only consider games that have a result filled in
        const filled = games.filter(g => g.result);
        if (filled.length === 0) return { turnOrder: games[0]?.turnOrder || '', result: '' };
        // Ein No-Show heisst: es wurde nicht gespielt. Dann ist das ganze
        // Match ein No-Show, egal was in den anderen Zeilen steht.
        if (filled.some(istNoShow)) return { turnOrder: games[0]?.turnOrder || '', result: NO_SHOW };
        if (filled.length === 1) return { turnOrder: games[0]?.turnOrder || '', result: filled[0].result };
        // BO3: 2 wins/losses = decisive, otherwise derive from what's filled
        let wins = 0, losses = 0;
        filled.forEach(g => {
            if (g.result === 'win') wins++;
            else if (g.result === 'loss') losses++;
        });
        let result = 'tie';
        if (wins >= 2) result = 'win';
        else if (losses >= 2) result = 'loss';
        else if (filled.length === 2 && wins === 1 && losses === 1) result = 'tie';
        else if (wins > losses) result = 'win';
        else if (losses > wins) result = 'loss';
        return { turnOrder: games[0]?.turnOrder || '', result };
    }

    // ── Status & summary ─────────────────────────────────────

    function setBattleJournalStatus(status) {
        battleJournalLastStatus = status;
        renderBattleJournalSummary();
    }

    function getBattleJournalStatusLabel(status) {
        const labels = {
            ready: battleJournalText('bj.statusReady', 'Ready'),
            offline: battleJournalText('bj.statusOffline', 'Offline'),
            syncing: battleJournalText('bj.statusSyncing', 'Syncing...'),
            synced: battleJournalText('bj.statusSynced', 'Synced'),
            waitingLogin: battleJournalText('bj.statusWaitingLogin', 'Waiting for Sign-In'),
            error: battleJournalText('bj.statusError', 'Sync Error')
        };
        return labels[status] || labels.ready;
    }

    function renderBattleJournalSummary() {
        const els = battleJournalElements();
        const pendingEntries = getBattleJournalOutbox();
        const pendingCount = pendingEntries.length;
        const online = navigator.onLine;
        const hasUser = !!(window.auth && window.auth.currentUser);
        const effectiveStatus = !online ? 'offline' : (!hasUser && pendingCount > 0 ? 'waitingLogin' : battleJournalLastStatus);

        if (els.statusBadge) {
            els.statusBadge.textContent = getBattleJournalStatusLabel(effectiveStatus);
            els.statusBadge.classList.remove('is-offline', 'is-syncing', 'is-success');
            if (effectiveStatus === 'offline' || effectiveStatus === 'waitingLogin' || effectiveStatus === 'error') {
                els.statusBadge.classList.add('is-offline');
            } else if (effectiveStatus === 'syncing') {
                els.statusBadge.classList.add('is-syncing');
            } else if (effectiveStatus === 'synced') {
                els.statusBadge.classList.add('is-success');
            }
        }

        const pendingLabel = battleJournalText('bj.pendingCount', '{count} pending').replace('{count}', String(pendingCount));
        if (els.pendingCount) els.pendingCount.textContent = pendingLabel;
        if (els.profilePending) els.profilePending.textContent = String(pendingCount);
        if (els.profileState) els.profileState.textContent = getBattleJournalStatusLabel(effectiveStatus);

        if (els.fabBadge) {
            els.fabBadge.textContent = String(pendingCount);
            els.fabBadge.classList.toggle('d-none', pendingCount === 0);
        }

        if (!els.pendingList) return;
        if (pendingCount === 0) {
            els.pendingList.innerHTML = getEmptyStateBoxHtml({
                title: escapeHtml(battleJournalText('bj.emptyState', 'No pending entries.')),
                description: escapeHtml(battleJournalText('bj.emptyStateDesc', 'Everything is synced. Log a new match with "Save match".')),
                icon: 'professor'
            });
            return;
        }

        els.pendingList.innerHTML = pendingEntries
            .slice(-BATTLE_JOURNAL_MAX_PREVIEW)
            .reverse()
            .map(entry => {
                const resultClass = istNoShow(entry) ? 'is-noshow'
                    : (entry.result === 'win' ? 'is-win' : (entry.result === 'loss' ? 'is-loss' : 'is-tie'));
                const resultText = istNoShow(entry)
                    ? battleJournalText('bj.noshow', 'No-Show')
                    : entry.result === 'win'
                        ? battleJournalText('bj.win', 'Win')
                        : entry.result === 'loss'
                            ? battleJournalText('bj.loss', 'Loss')
                            : battleJournalText('bj.tie', 'Tie');
                const turnText = istNoShow(entry) ? '\u2013'
                    : (entry.turnOrder === 'first' ? battleJournalText('bj.firstShort', '1st') : battleJournalText('bj.secondShort', '2nd'));
                const bestOfText = istNoShow(entry) ? '\u2013' : (entry.bestOf === 'bo3' ? 'BO3' : 'BO1');
                const tournamentPart = entry.tournamentName ? `${escapeHtml(entry.tournamentName)} · ` : '';
                const title = `${entry.ownDeck || 'Deck'} vs ${entry.opponentArchetype || _bjGegnerLeer(entry)}`;
                const bo3Text = entry.bestOf === 'bo3' && Array.isArray(entry.bo3Games) && entry.bo3Games.length === 3
                    ? ` · ${entry.bo3Games.map((g, i) => (g && (g.turnOrder || g.result)) ? `G${i + 1}:${g.turnOrder || '-'}-${g.result || '-'}` : '').filter(Boolean).join(' ')}`
                    : '';
                return `
                    <div class="battle-journal-pending-item">
                        <div class="battle-journal-pending-main">
                            <div class="battle-journal-pending-title">${tournamentPart}${escapeHtml(title)}</div>
                            <div class="battle-journal-pending-meta">${escapeHtml(bestOfText)} · ${escapeHtml(turnText)}${escapeHtml(bo3Text)} · ${new Date(entry.createdAtMs || Date.now()).toLocaleString(getLang() === 'de' ? 'de-DE' : 'en-GB', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' })}</div>
                        </div>
                        <span class="battle-journal-result-pill ${resultClass}">${escapeHtml(resultText)}</span>
                    </div>
                `;
            })
            .join('');
    }

    // ── Game choice toggle (Turn / Result per game row) ─────
    function setGameChoice(gameNum, type, value) {
        // Per-game brick / mulligan toggles (BO3 only). They have no multi-
        // value semantics — just on/off — so we ignore the passed value and
        // flip the hidden flag.
        if (type === 'brick' || type === 'mulligan') {
            const fieldName = type === 'brick' ? 'Brick' : 'Mulligan';
            const hiddenEl = document.getElementById(`battleJournalGame${gameNum}${fieldName}`);
            const btn = document.getElementById(`battleJournalGame${gameNum}${fieldName}Btn`);
            if (!hiddenEl) return;
            const newVal = hiddenEl.value === '1' ? '' : '1';
            hiddenEl.value = newVal;
            if (btn) btn.classList.toggle('is-active', newVal === '1');
            persistBattleJournalDraftFromForm();
            return;
        }
        const fieldSuffix = type === 'turn' ? 'Turn' : 'Result';
        const hiddenEl = document.getElementById(`battleJournalGame${gameNum}${fieldSuffix}`);
        if (!hiddenEl) return;
        // Toggle: clicking the already-selected value deselects it
        const newVal = hiddenEl.value === value ? '' : value;
        hiddenEl.value = newVal;
        document.querySelectorAll(`[data-field="game${gameNum}${fieldSuffix}"]`).forEach(btn => {
            btn.classList.toggle('is-selected', btn.dataset.value === newVal);
        });
        persistBattleJournalDraftFromForm();
    }

    function onGameNotesInput(_gameNum) {
        // Per-game notes need draft persistence so a half-typed note
        // survives a tab switch / reload, just like all other inputs.
        persistBattleJournalDraftFromForm();
    }

    // ── Choice buttons & form ────────────────────────────────

    function setBattleJournalChoice(field, value) {
        const els = battleJournalElements();
        const normalized = String(value || '').trim();

        if (field === 'bestOf' && els.bestOfInput) {
            els.bestOfInput.value = normalized;
            document.querySelectorAll('.battle-journal-choice[data-field="bestOf"]').forEach(button => {
                button.classList.toggle('is-selected', button.dataset.value === normalized);
            });
            renderGameRows();
            // Restore draft game details after rendering rows
            const draft = getBattleJournalDraft();
            applyGameDetails(draft.games || draft.bo3Games || []);
        } else if (field === 'ownDeck' && els.ownDeckValue) {
            els.ownDeckValue.value = normalized;
        } else if (field === 'opponentArchetype' && els.opponentValue) {
            els.opponentValue.value = normalized;
        }

        persistBattleJournalDraftFromForm();
    }

    /* Der No-Show-Schalter.
     *
     * BEFUND 26.09.2026, von Hausi am Turniertisch gefunden: der erste
     * Anlauf haengte den No-Show an eine GAME-Zeile. Das Formular
     * verlangt aber weiter einen Gegner-Archetyp — und wenn niemand
     * erschienen ist, gibt es keinen. Der Eintrag liess sich nicht
     * speichern.
     *
     * Ein No-Show ist eine Eigenschaft des MATCHES, nicht einer Partie.
     * Der Schalter blendet deshalb alles aus, was man ohne Gegner nicht
     * ausfuellen kann (Gegnerfeld, Best of, Game-Details), und die
     * Pruefung verlangt es dann auch nicht mehr. */
    function noShowAn() {
        const els = battleJournalElements();
        return (els.noShowInput?.value || '') === '1';
    }

    function noShowAnsichtSetzen() {
        const els = battleJournalElements();
        const an = noShowAn();
        if (els.noShowBtn) {
            els.noShowBtn.classList.toggle('is-active', an);
            els.noShowBtn.setAttribute('aria-pressed', String(an));
        }
        if (els.opponentValue) {
            els.opponentValue.disabled = an;
            if (an) els.opponentValue.value = '';
            els.opponentValue.closest('div')?.classList.toggle('is-ausgegraut', an);
        }
        if (els.bestOfRow) els.bestOfRow.classList.toggle('d-none', an);
        if (els.gameDetails && an) els.gameDetails.classList.add('d-none');
        matchFelderSetzen();
        if (!an) setBattleJournalChoice('bestOf', els.bestOfInput?.value || '');
    }

    function toggleNoShow() {
        const els = battleJournalElements();
        if (!els.noShowInput) return;
        els.noShowInput.value = noShowAn() ? '' : '1';
        noShowAnsichtSetzen();
        persistBattleJournalDraftFromForm();
    }

    function getBattleJournalFormValues() {
        const els = battleJournalElements();
        const nichtErschienen = noShowAn();
        const games = nichtErschienen ? [] : getGameDetails();
        const derived = nichtErschienen
            ? { turnOrder: '', result: NO_SHOW }
            : matchErgebnis(games);
        return {
            tournamentName: String(els.tournamentName?.value || '').trim(),
            ownDeck: String(els.ownDeckValue?.value || '').trim(),
            // Kein Gegner, kein Best of, keine Partie — nichts davon ist
            // beobachtet worden, also wird auch nichts davon gespeichert.
            opponentArchetype: nichtErschienen ? '' : String(els.opponentValue?.value || '').trim(),
            noShow: nichtErschienen,
            bestOf: nichtErschienen ? '' : String(els.bestOfInput?.value || '').trim(),
            meta: String(els.metaInput?.value || '').trim(),
            tournamentType: String(els.typeInput?.value || '').trim(),
            brick: els.brickInput?.checked || false,
            mulligan: els.mulliganInput?.checked || false,
            notes: String(els.notesInput?.value || '').trim(),
            turnOrder: derived.turnOrder,
            result: derived.result,
            games: games
        };
    }

    function persistBattleJournalDraftFromForm() {
        saveBattleJournalDraft(getBattleJournalFormValues());
        showdownHinweisSetzen();
    }

    function applyBattleJournalDraft() {
        const els = battleJournalElements();
        const draft = getBattleJournalDraft();
        if (els.tournamentName) els.tournamentName.value = draft.tournamentName || '';
        if (els.ownDeckValue) els.ownDeckValue.value = draft.ownDeck || '';
        if (els.opponentValue) els.opponentValue.value = draft.opponentArchetype || '';
        if (els.noShowInput) els.noShowInput.value = draft.noShow ? '1' : '';
        if (els.bestOfInput) els.bestOfInput.value = draft.bestOf || '';
        if (els.metaInput) els.metaInput.value = draft.meta || '';
        if (els.typeInput) els.typeInput.value = draft.tournamentType || '';
        if (els.brickInput) els.brickInput.checked = draft.brick || false;
        if (els.mulliganInput) els.mulliganInput.checked = draft.mulligan || false;
        if (els.notesInput) els.notesInput.value = draft.notes || '';
        document.querySelectorAll('.bj-type-chip').forEach(c => c.classList.toggle('is-selected', c.dataset.value === (draft.tournamentType || '')));

        renderDeckChoices();
        noShowAnsichtSetzen();
        setBattleJournalChoice('bestOf', draft.bestOf || '');
        // Game details are applied inside setBattleJournalChoice after renderGameRows
    }

    function resetBattleJournalForm() {
        const els = battleJournalElements();
        showdownWertung = null;
        if (els.form) els.form.reset();
        if (els.tournamentName) els.tournamentName.value = '';
        if (els.ownDeckValue) els.ownDeckValue.value = '';
        if (els.opponentValue) { els.opponentValue.value = ''; els.opponentValue.disabled = false; }
        if (els.noShowInput) els.noShowInput.value = '';
        if (els.turnOrderInput) els.turnOrderInput.value = '';
        if (els.resultInput) els.resultInput.value = '';
        if (els.metaInput) els.metaInput.value = '';
        if (els.typeInput) els.typeInput.value = '';
        document.querySelectorAll('.battle-journal-choice').forEach(button => button.classList.remove('is-selected'));
        document.querySelectorAll('.bj-type-chip').forEach(c => c.classList.remove('is-selected'));
        noShowAnsichtSetzen();
        const brickEl = document.getElementById('battleJournalBrick');
        if (brickEl) brickEl.checked = false;
        const mulliganEl = document.getElementById('battleJournalMulligan');
        if (mulliganEl) mulliganEl.checked = false;
        const notesEl = document.getElementById('battleJournalNotes');
        if (notesEl) notesEl.value = '';
        renderGameRows();
        renderDeckChoices();
        localStorage.removeItem(BATTLE_JOURNAL_DRAFT_KEY);
    }

    function clearBattleJournalDraft() {
        localStorage.removeItem(BATTLE_JOURNAL_DRAFT_KEY);
        resetBattleJournalForm();
    }

    function validateBattleJournalEntry(values) {
        if (!values.ownDeck) {
            showToast(battleJournalText('bj.validationOwnDeck', 'Please select your deck.'), 'warning');
            return false;
        }
        // Bei einem No-Show gibt es keinen Gegner, kein Best of und keine
        // Partie — danach zu fragen waere der Fehler, nicht die Luecke.
        if (values.result === NO_SHOW) return true;
        if (!values.opponentArchetype) {
            showToast(battleJournalText('bj.validationOpponent', 'Please select the opponent archetype.'), 'warning');
            return false;
        }
        if (!values.bestOf) {
            showToast(battleJournalText('bj.validationBestOf', 'Please choose BO1 or BO3.'), 'warning');
            return false;
        }
        const gameCount = values.bestOf === 'bo3' ? 3 : 1;
        const games = values.games || [];
        // Require at least 1 game with both turnOrder and result filled
        const filledGames = games.filter(g => g && g.turnOrder && g.result);
        if (filledGames.length === 0) {
            showToast(battleJournalText('bj.validationGames', 'Please fill Going and Result for at least one game.'), 'warning');
            return false;
        }
        return true;
    }

    function buildBattleJournalEntry(values) {
        const activeTab = getBattleJournalActiveTab();
        const sourceArchetype = getBattleJournalCurrentOwnDeck();
        const games = values.games || [];
        // Bei einem No-Show gibt es keine Spiele, aus denen sich etwas
        // ableiten liesse — das Ergebnis steht schon fest und kommt aus
        // dem Schalter, nicht aus der Ableitung.
        const nichtErschienen = values.result === NO_SHOW || !!values.noShow;
        const derived = nichtErschienen
            ? { turnOrder: '', result: NO_SHOW }
            : matchErgebnis(games);
        const isBo3 = !nichtErschienen && (values.bestOf || 'bo1') === 'bo3';
        // For BO3 the brick + mulligan + notes live per-game (inside
        // bo3Games[i]). The match-level fields still get stored — for BO3
        // they roll up to "any game flagged" and "concatenated notes" so
        // legacy code paths (history badges, summaries) keep working.
        // VP-33: was vor dem Umschalten auf BO3 schon im Match-Feld stand, geht
        // mit — verworfen wird keine Eingabe.
        const matchBrick = !!values.brick || (isBo3 && games.some(g => g && g.brick));
        const matchMulligan = !!values.mulligan || (isBo3 && games.some(g => g && g.mulligan));
        const matchNotes = isBo3
            ? games.map((g, i) => g && g.notes ? `G${i + 1}: ${g.notes}` : '')
                .concat(String(values.notes || '').trim()).filter(Boolean).join(' | ')
            : (values.notes || '');
        return {
            id: `bj_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`,
            tournamentName: values.tournamentName || '',
            meta: values.meta || '',
            tournamentType: values.tournamentType || '',
            ownDeck: values.ownDeck,
            opponentArchetype: values.opponentArchetype,
            // Ohne Partie gibt es kein Best of. Ein 'bo1' hier waere eine
            // Behauptung ueber etwas, das nie stattgefunden hat.
            bestOf: nichtErschienen ? '' : (values.bestOf || 'bo1'),
            turnOrder: derived.turnOrder,
            result: derived.result,
            bo3Games: games,
            brick: matchBrick,
            mulligan: matchMulligan,
            notes: matchNotes,
            createdAtMs: Date.now(),
            sourceTab: activeTab,
            sourceArchetype,
            userId: window.auth?.currentUser?.uid || null,
            // Passt der eingetragene Deckname auf genau eine gespeicherte
            // Liste, wird sie hier eingefroren. Kein Feld, kein Klick —
            // die Auswahl ist schon getroffen. Passt nichts, fehlt das
            // Feld und der Turnierdialog bleibt der Weg.
            ...(function () {
                const schnapp = bjSchnappschussNachName(values.ownDeck);
                return schnapp ? { deckSnapshot: schnapp } : {};
            })(),
            schemaVersion: 7
        };
    }

    /**
     * Der Schnappschuss zu einem Decknamen — wenn er eindeutig ist.
     *
     * Der Betreiber hat im Formular "Mega Excadrill V1" ausgewaehlt, also
     * genau den Namen einer gespeicherten Liste, und das Bild kam trotzdem
     * ohne Kartengitter: die Verknuepfung lag nur im Turnierdialog, den
     * niemand aufmacht. Wer den Namen einer gespeicherten Liste eintraegt,
     * hat die Liste gemeint. Also wird sie hier eingefroren.
     *
     * Bei zwei gleichnamigen Listen wird NICHT geraten — dann bleibt es
     * beim Dialog. Lieber kein Gitter als das falsche.
     */
    function bjSchnappschussNachName(deckName) {
        const gesucht = String(deckName || '').trim().toLowerCase();
        if (!gesucht) return null;
        const treffer = bjGespeicherteDecks()
            .filter(d => String(d.name || '').trim().toLowerCase() === gesucht);
        if (treffer.length !== 1) return null;
        return bjBaueSchnappschuss(treffer[0].id);
    }

    function playSaveFeedback() {
        const els = battleJournalElements();
        if (typeof navigator !== 'undefined' && typeof navigator.vibrate === 'function') {
            navigator.vibrate(20);
        }
        if (!els.saveFx) return;
        els.saveFx.classList.add('is-show');
        setTimeout(() => els.saveFx.classList.remove('is-show'), 850);
    }

    function updateThemeVisual() {
        const els = battleJournalElements();
        if (!els.sheet || !els.overlay) return;
        const isDark = battleJournalTheme === 'dark';
        els.sheet.classList.toggle('is-dark', isDark);
        els.overlay.classList.toggle('is-dark', isDark);
        if (els.themeToggle) {
            els.themeToggle.textContent = isDark
                ? battleJournalText('bj.themeLight', 'Light')
                : battleJournalText('bj.themeDark', 'Dark');
        }
    }

    function toggleBattleJournalTheme() {
        battleJournalTheme = battleJournalTheme === 'dark' ? 'light' : 'dark';
        localStorage.setItem(BATTLE_JOURNAL_THEME_KEY, battleJournalTheme);
        updateThemeVisual();
    }

    async function syncBattleJournalEntry(entry, user) {
        const payload = {
            tournamentName: entry.tournamentName || '',
            meta: entry.meta || '',
            tournamentType: entry.tournamentType || '',
            ownDeck: entry.ownDeck,
            opponentArchetype: entry.opponentArchetype,
            bestOf: entry.bestOf || 'bo1',
            turnOrder: entry.turnOrder,
            result: entry.result,
            bo3Games: Array.isArray(entry.bo3Games) ? entry.bo3Games : [],
            brick: entry.brick || false,
            mulligan: entry.mulligan || false,
            notes: entry.notes || '',
            sourceTab: entry.sourceTab || null,
            sourceArchetype: entry.sourceArchetype || null,
            /* Diese Liste ist eine Falle: sie zaehlt die Felder EINZELN auf,
             * und ein Feld, das buildBattleJournalEntry neu schreibt, faellt
             * hier still heraus. Genau das ist mit deckSnapshot passiert —
             * der eingefrorene Schnappschuss lag in der Outbox, ueberlebte
             * die Synchronisierung nicht und war nach dem naechsten Laden
             * weg. Ohne Firestore-Konto faellt das nicht auf, weil die
             * Outbox dann nie geleert wird.
             *
             * tests/unit/test-journal-sync-felder.js vergleicht die beiden
             * Feldlisten jetzt gegeneinander.
             *
             * Beide Felder werden nur geschrieben, wenn sie da sind: ein
             * null wuerde bei set({merge:true}) eine bestehende Angabe auf
             * dem Server ueberschreiben. */
            ...(entry.deckSnapshot ? { deckSnapshot: entry.deckSnapshot } : {}),
            ...(entry.placement ? { placement: entry.placement } : {}),
            createdAtMs: entry.createdAtMs,
            createdAt: firebase.firestore.FieldValue.serverTimestamp(),
            syncedAt: firebase.firestore.FieldValue.serverTimestamp(),
            schemaVersion: entry.schemaVersion || 4
        };

        await window.db
            .collection('users')
            .doc(user.uid)
            .collection('battleJournal')
            .doc(entry.id)
            .set(payload, { merge: true });
    }

    async function flushBattleJournalOutbox(showSuccessToast = true) {
        if (battleJournalSyncPromise) return battleJournalSyncPromise;

        battleJournalSyncPromise = (async () => {
            const pendingEntries = getBattleJournalOutbox();
            if (pendingEntries.length === 0) {
                setBattleJournalStatus('ready');
                return { synced: 0, remaining: 0 };
            }

            if (!navigator.onLine) {
                setBattleJournalStatus('offline');
                return { synced: 0, remaining: pendingEntries.length };
            }

            const user = window.auth?.currentUser || null;
            if (!user || !window.db || typeof window.db.collection !== 'function') {
                setBattleJournalStatus('waitingLogin');
                return { synced: 0, remaining: pendingEntries.length };
            }

            setBattleJournalStatus('syncing');
            let synced = 0;
            const remaining = [];

            for (const entry of pendingEntries) {
                try {
                    await syncBattleJournalEntry(entry, user);
                    synced += 1;
                } catch (error) {
                    console.error('[Battle Journal] Sync failed for entry', entry.id, error);
                    remaining.push(entry);
                }
            }

            saveBattleJournalOutbox(remaining);
            if (remaining.length === 0) {
                setBattleJournalStatus(synced > 0 ? 'synced' : 'ready');
            } else {
                setBattleJournalStatus('error');
            }

            if (synced > 0 && showSuccessToast) {
                showToast(battleJournalText('bj.syncSuccess', '{count} entries synced.').replace('{count}', String(synced)), 'success');
            }

            return { synced, remaining: remaining.length };
        })().finally(() => {
            battleJournalSyncPromise = null;
            renderBattleJournalSummary();
        });

        renderBattleJournalSummary();
        return battleJournalSyncPromise;
    }

    async function submitBattleJournalEntry(event) {
        if (event && typeof event.preventDefault === 'function') event.preventDefault();
        const values = getBattleJournalFormValues();
        if (!validateBattleJournalEntry(values)) return;

        const outbox = getBattleJournalOutbox();
        const newEntry = buildBattleJournalEntry(values);
        outbox.push(newEntry);
        saveBattleJournalOutbox(outbox);
        localStorage.removeItem(BATTLE_JOURNAL_DRAFT_KEY);
        resetBattleJournalForm();
        playSaveFeedback();

        // Copy WhatsApp-friendly result string to clipboard
        const clipText = formatEntryForClipboard(newEntry);
        copyTextToClipboard(clipText);

        if (navigator.onLine && window.auth?.currentUser) {
            showToast(battleJournalText('bj.savedAndCopied', 'Entry saved & copied to clipboard!'), 'success');
            await flushBattleJournalOutbox(false);
        } else if (!navigator.onLine) {
            setBattleJournalStatus('offline');
            showToast(battleJournalText('bj.savedOffline', 'Saved offline. It will sync automatically later.'), 'success', 4500);
        } else {
            setBattleJournalStatus('waitingLogin');
            showToast(battleJournalText('bj.savedWaitingLogin', 'Saved locally. Sign in once to sync it.'), 'info', 4500);
        }

        renderBattleJournalSummary();
        closeBattleJournalSheet();
        // FE-60 (T3-07, 05.10.2026): die Liste im Profil-Journal blieb stehen,
        // bis man den Unterreiter wechselte (gemessen: Server 18, Anzeige 17).
        // Jetzt wird sie nach jedem Speichern neu gelesen und gezeichnet.
        try { await openJournalHistoryTab(); } catch (_e) { /* Anzeige ist nachrangig */ }
    }

    /* UI-89 (03.10.2026, Tiefenanalyse N-16/F-15): das Format blieb leer,
       der Eintrag landete unter „Kein Meta". Vorbelegt wird das laufende
       Format, wenn es in der Liste steht; eine Wahl bleibt unangetastet. */
    function formatVorbelegen(sel) {
        if (!sel || sel.value) return sel ? sel.value : '';
        let live = '';
        try { live = (typeof window.getCurrentMetaFormat === 'function') ? String(window.getCurrentMetaFormat() || '') : ''; } catch (_e) { live = ''; }
        if (!live && Array.isArray(window.KNOWN_META_FORMAT_CODES)) live = window.KNOWN_META_FORMAT_CODES[0] || '';
        const da = Array.prototype.some.call(sel.options || [], (o) => o.value === live);
        if (live && da) sel.value = live;
        return sel.value;
    }
    window._journalFormatVorbelegen = formatVorbelegen;

    function openBattleJournalSheet() {
        const els = battleJournalElements();
        if (!els.overlay) return;
        // Always start with a blank form
        resetBattleJournalForm();
        formatVorbelegen(document.getElementById('battleJournalMeta'));
        // FE-61: der Rundenhinweis gehoert nur zur Folgerunde.
        const _rh = document.getElementById('battleJournalRundenHinweis');
        if (_rh) _rh.textContent = '';
        // Load history (incl. Firestore) so getLastTournament works after sync
        loadJournalHistory().then(() => renderLastTournamentButton()).catch(() => {});
        renderLastTournamentButton();
        renderBattleJournalSummary();
        updateThemeVisual();
        els.overlay.classList.add('is-open');
        els.overlay.setAttribute('aria-hidden', 'false');
        document.body.classList.add('battle-journal-open');
        // Die Klasse allein haelt die Seite nicht an, siehe
        // js/hintergrund-sperre.js.
        if (window.HintergrundSperre) window.HintergrundSperre.sperren('kampfjournal');
    }

    function closeBattleJournalSheet() {
        const els = battleJournalElements();
        if (!els.overlay) return;
        // Don't persist draft — journal opens blank every time
        localStorage.removeItem(BATTLE_JOURNAL_DRAFT_KEY);
        els.overlay.classList.remove('is-open');
        els.overlay.setAttribute('aria-hidden', 'true');
        document.body.classList.remove('battle-journal-open');
        if (window.HintergrundSperre) window.HintergrundSperre.freigeben('kampfjournal');
    }

    function handleBattleJournalVisibilitySync() {
        if (document.visibilityState === 'visible') flushBattleJournalOutbox(false);
    }

    // Populate any <select data-meta-format-options> with the live meta list.
    // Reads window.KNOWN_META_FORMAT_CODES (set by app-core.js), which prepends
    // the live format_window snapshot — so the current rotation is always at
    // the top and no manual HTML edit is needed on a Standard rotation.
    function populateMetaFormatSelects() {
        const codes = Array.isArray(window.KNOWN_META_FORMAT_CODES) ? window.KNOWN_META_FORMAT_CODES : [];
        if (codes.length === 0) return;
        document.querySelectorAll('select[data-meta-format-options]').forEach(sel => {
            const preserved = sel.value;
            // Keep the first placeholder <option value="">; drop everything else.
            const placeholder = sel.querySelector('option[value=""]');
            sel.innerHTML = '';
            if (placeholder) sel.appendChild(placeholder);
            codes.forEach(code => {
                const opt = document.createElement('option');
                opt.value = code;
                opt.textContent = code;
                sel.appendChild(opt);
            });
            if (preserved) sel.value = preserved;
        });
    }

    function initBattleJournal() {
        if (window.__battleJournalInitialized) return;
        window.__battleJournalInitialized = true;

        populateMetaFormatSelects();

        const els = battleJournalElements();
        if (!els.overlay || !els.form) return;

        applyBattleJournalDraft();
        renderBattleJournalSummary();
        updateThemeVisual();

        if (els.tournamentName) {
            els.tournamentName.addEventListener('input', () => persistBattleJournalDraftFromForm());
        }
        if (els.ownDeckValue) {
            els.ownDeckValue.addEventListener('input', () => persistBattleJournalDraftFromForm());
        }
        if (els.opponentValue) {
            els.opponentValue.addEventListener('input', () => persistBattleJournalDraftFromForm());
        }
        if (els.brickInput) {
            els.brickInput.addEventListener('change', () => persistBattleJournalDraftFromForm());
        }
        if (els.mulliganInput) {
            els.mulliganInput.addEventListener('change', () => persistBattleJournalDraftFromForm());
        }
        if (els.notesInput) {
            els.notesInput.addEventListener('input', () => persistBattleJournalDraftFromForm());
        }

        renderGameRows();

        els.overlay.addEventListener('click', event => {
            if (event.target === els.overlay) closeBattleJournalSheet();
        });

        document.addEventListener('keydown', event => {
            if (event.key !== 'Escape') return;
            /* VP-08: die Matchup-Auswertung liegt UEBER dem Journal — Escape
             * schliesst zuerst sie, nicht beide auf einmal. */
            const ma = document.getElementById('matchupAnalysisModal');
            if (ma && ma.style.display !== 'none' && ma.style.display !== '') {
                closeMatchupAnalysisModal();
                return;
            }
            if (els.overlay.classList.contains('is-open')) closeBattleJournalSheet();
        });

        document.addEventListener('languageChanged', () => {
            renderBattleJournalSummary();
            updateThemeVisual();
            renderDeckChoices();
            // Das OFFENE Matchup-Fenster fehlte hier bis zum 30.08.2026.
            // populateMatchupFilters() und renderMatchupAnalysis() werden
            // sonst nur von openMatchupAnalysisModal() gerufen. FOLGE: wer
            // die Sprache bei geoeffneter Matchup-Analyse umschaltete, sah
            // Auswahllisten und Tabelle weiter in der alten Sprache, bis er
            // das Fenster schloss und neu oeffnete. Nur wenn es wirklich
            // offen ist — sonst zeichnen wir in ein verborgenes Fenster.
            const maModal = document.getElementById('matchupAnalysisModal');
            if (maModal && maModal.style.display === 'flex') {
                try {
                    populateMatchupFilters();
                    renderMatchupAnalysis();
                } catch (err) {
                    console.warn('[i18n] Matchup-Analyse nicht neu gezeichnet:', err);
                }
            }
        });

        window.addEventListener('online', () => {
            setBattleJournalStatus('ready');
            flushBattleJournalOutbox(true);
        });

        window.addEventListener('offline', () => {
            setBattleJournalStatus('offline');
        });

        document.addEventListener('visibilitychange', handleBattleJournalVisibilitySync);
        flushBattleJournalOutbox(false);

        // TS-10: erst wenn die Seite steht — vorher fehlen Format und Texte.
        if (window.__appResourcesSettled) showdownUebergabeEinlesen();
        else window.addEventListener('app:ui-ready', () => showdownUebergabeEinlesen(), { once: true });
    }

    // ── Journal History (Profile Tab) ───────────────────────

    let journalHistoryCache = [];

    // ── Clipboard format helper ──────────────────────────────

    function formatEntryForClipboard(entry) {
        // Build WhatsApp-friendly format: "WLW Dragapult Dusknoir" / "W Charizard ex"
        let resultStr = '';
        if (entry.bestOf === 'bo3' && Array.isArray(entry.bo3Games)) {
            const filled = entry.bo3Games.filter(g => g && g.result);
            resultStr = filled.map(g => {
                if (g.result === 'win') return 'W';
                if (g.result === 'loss') return 'L';
                if (g.result === 'tie') return 'T';
                if (istNoShow(g)) return 'N';
                return '?';
            }).join('');
        } else {
            if (entry.result === 'win') resultStr = 'W';
            else if (entry.result === 'loss') resultStr = 'L';
            else if (entry.result === 'tie') resultStr = 'T';
            else if (istNoShow(entry)) resultStr = 'N';
            else resultStr = '?';
        }
        const opponent = entry.opponentArchetype || 'Unknown';
        return `${resultStr} ${opponent}`;
    }

    function copyTextToClipboard(text) {
        if (navigator.clipboard && typeof navigator.clipboard.writeText === 'function') {
            navigator.clipboard.writeText(text).catch(() => fallbackCopy(text));
        } else {
            fallbackCopy(text);
        }
    }

    function fallbackCopy(text) {
        const ta = document.createElement('textarea');
        ta.value = text;
        ta.style.cssText = 'position:fixed;left:-9999px';
        document.body.appendChild(ta);
        ta.select();
        try { document.execCommand('copy'); } catch (_) { /* ignore */ }
        document.body.removeChild(ta);
    }

    // ── Read-time migration for old tournament type values ───
    function _migrateTypeValues(entries) {
        // 'Regional/SPE/IC' war bis 08/2026 ein Sammeltopf. Seit die
        // Weltmeisterschaft und die International Championship eigene
        // Typen haben, wandern Alteintraege nach 'Regional/SPE'. Welche
        // davon in Wahrheit ICs waren, steht nirgends — das raten wir
        // nicht, der Nutzer kann sie im Bearbeiten-Dialog umhaengen.
        const map = {
            'City League':      'Cup',
            'Special Event':    'Regional/SPE',
            'League Cup':       'Cup',
            'League Challenge': 'Challenge',
            'Casual':           'Testing',
            'Regional':         'Regional/SPE',
            'Regional/SPE/IC':  'Regional/SPE'
        };
        return entries.map(e => {
            if (e.tournamentType && map[e.tournamentType]) {
                return { ...e, tournamentType: map[e.tournamentType] };
            }
            return e;
        });
    }

    async function loadJournalHistory() {
        const entries = [];

        // 1) Pending entries from localStorage outbox (not yet synced)
        const outbox = getBattleJournalOutbox();
        outbox.forEach(e => entries.push({ ...e, _pending: true }));

        // 2) Synced entries from Firestore
        const user = window.auth?.currentUser;
        if (user && window.db && typeof window.db.collection === 'function') {
            try {
                const snap = await window.db
                    .collection('users').doc(user.uid)
                    .collection('battleJournal')
                    .orderBy('createdAtMs', 'desc')
                    .limit(200)
                    .get();
                const pendingIds = new Set(outbox.map(e => e.id));
                snap.forEach(doc => {
                    const data = doc.data();
                    if (!pendingIds.has(doc.id)) {
                        entries.push({ id: doc.id, ...data, _pending: false });
                    }
                });
            } catch (err) {
                console.error('[Battle Journal] Failed to load history from Firestore', err);
            }
        }

        // Sort newest first
        entries.sort((a, b) => (b.createdAtMs || 0) - (a.createdAtMs || 0));
        journalHistoryCache = _migrateTypeValues(entries);
        return journalHistoryCache;
    }

    function renderJournalHistory() {
        const listEl = document.getElementById('journalHistoryList');
        const statsEl = document.getElementById('journalHistoryStats');
        if (!listEl) return;

        const filterTournament = document.getElementById('journalFilterTournament')?.value || '';
        const filterResult = document.getElementById('journalFilterResult')?.value || '';
        const filterMeta = document.getElementById('journalFilterMeta')?.value || '';
        const filterType = document.getElementById('journalFilterType')?.value || '';

        // Filter
        let filtered = journalHistoryCache;
        if (filterTournament) filtered = filtered.filter(e => e.tournamentName === filterTournament);
        if (filterResult) filtered = filtered.filter(e => e.result === filterResult);
        if (filterMeta) filtered = filtered.filter(e => (e.meta || '') === filterMeta);
        if (filterType) filtered = filtered.filter(e => (e.tournamentType || '') === filterType);

        // Stats
        //
        // W/L/T sind die GESPIELTEN Ergebnisse, No-Show steht daneben
        // und die Quote rechnet nur ueber gespielte Partien. Ein Sieg
        // am gruenen Tisch gehoert in die Turnierbilanz (die steht
        // weiter unten je Turnier), nicht in eine Siegquote.
        const gespielt = nurGespielte(filtered);
        const totalW = gespielt.filter(e => e.result === 'win').length;
        const totalL = gespielt.filter(e => e.result === 'loss').length;
        const totalT = gespielt.filter(e => e.result === 'tie').length;
        const totalN = filtered.length - gespielt.length;
        const total = filtered.length;
        // 0 von 0 Spielen ist nicht 0 %, sondern undefiniert. Der leere Journal
        // zeigte "0 % Win Rate" — ein neuer Nutzer liest das als "du verlierst
        // alles", bevor er das erste Match eingetragen hat.
        const winRateLabel = bjQuoteText(totalW, totalL);
        const noShowKachel = totalN > 0
            ? `<div class="bj-history-stat is-noshow" title="${escapeHtml(battleJournalText('bj.noshowHint', 'Gewonnen, weil der Gegner nicht erschienen ist — zaehlt nicht in die Quote.'))}"><strong>${totalN}</strong><span>${escapeHtml(battleJournalText('bj.noshow', 'No-Show'))}</span></div>`
            : '';

        if (statsEl) {
            statsEl.innerHTML = `
                <div class="bj-history-stat"><strong>${total}</strong><span>${battleJournalText('bj.histMatches', 'Matches')}</span></div>
                <div class="bj-history-stat is-win"><strong>${totalW}</strong><span>${battleJournalText('bj.win', 'Win')}</span></div>
                <div class="bj-history-stat is-loss"><strong>${totalL}</strong><span>${battleJournalText('bj.loss', 'Loss')}</span></div>
                <div class="bj-history-stat is-tie"><strong>${totalT}</strong><span>${battleJournalText('bj.tie', 'Tie')}</span></div>
                ${noShowKachel}
                <div class="bj-history-stat" title="${escapeHtml(bjQuotenHinweis(BJ_KONVENTION))}" data-quote-konvention="${BJ_KONVENTION}"><strong>${winRateLabel}</strong><span>${escapeHtml(bjMitQuote(battleJournalText('bj.histWinRate', '{quote}'), BJ_KONVENTION))}</span></div>
            `;
        }

        if (filtered.length === 0) {
            listEl.innerHTML = getEmptyStateBoxHtml({
                title: escapeHtml(battleJournalText('bj.histEmpty', 'No journal entries yet.')),
                description: escapeHtml(battleJournalText('bj.histEmptyDesc', 'Log your first match to start tracking your results!')),
                icon: 'professor'
            });
            return;
        }

        // Group by meta → tournament
        const metaGroups = {};
        filtered.forEach(entry => {
            const metaKey = entry.meta || '';
            const tournKey = entry.tournamentName || '';
            if (!metaGroups[metaKey]) metaGroups[metaKey] = {};
            if (!metaGroups[metaKey][tournKey]) metaGroups[metaKey][tournKey] = [];
            metaGroups[metaKey][tournKey].push(entry);
        });

        const locale = getLang() === 'de' ? 'de-DE' : 'en-GB';
        let html = '';

        const metaKeys = Object.keys(metaGroups).sort((a, b) => {
            if (!a && b) return 1;
            if (a && !b) return -1;
            return a.localeCompare(b);
        });

        metaKeys.forEach(metaKey => {
            const metaLabel = metaKey || battleJournalText('bj.noMeta', 'No Meta');
            const tournaments = metaGroups[metaKey];
            const tournNames = Object.keys(tournaments).sort((a, b) => {
                const aNewest = Math.max(...tournaments[a].map(e => e.createdAtMs || 0));
                const bNewest = Math.max(...tournaments[b].map(e => e.createdAtMs || 0));
                return bNewest - aNewest;
            });

            const metaEntries = Object.values(tournaments).flat();
            // Bilanz, nicht Matchup: ein No-Show ist hier ein Sieg (drei
            // Punkte), wird aber daneben ausgewiesen, damit niemand die
            // Zahl fuer gespielte Siege haelt.
            // FE-61 (T3-09): EINE Zaehlweise auf der ganzen Seite — W sind
            // gespielte Siege, No-Shows stehen als eigene Zahl daneben
            // (wie im Kopf). Die Turnierbilanz der Bilder zaehlt weiter
            // wie die Turnierleitung (alsSiegGewertet).
            const mW = metaEntries.filter(e => e.result === 'win').length;
            const mL = metaEntries.filter(e => e.result === 'loss').length;
            const mT = metaEntries.filter(e => e.result === 'tie').length;
            const mN = metaEntries.filter(istNoShow).length;

            html += `<div class="bj-meta-folder">
                <div class="bj-meta-folder-header" onclick="this.parentElement.classList.toggle('is-collapsed')">
                    <span class="bj-meta-folder-icon"></span>
                    <span class="bj-meta-folder-label">${escapeHtml(metaLabel)}</span>
                    <span class="bj-meta-folder-stats">${mW}W ${mL}L ${mT}T${mN > 0 ? ` \u00b7 ${mN} ${escapeHtml(battleJournalText('bj.noshow', 'No-Show'))}` : ''}</span>
                    <span class="bj-meta-folder-chevron">▾</span>
                </div>
                <div class="bj-meta-folder-content">`;

            tournNames.forEach(tournKey => {
                const entries = tournaments[tournKey];
                const tournLabel = tournKey || battleJournalText('bj.noTournament', 'No Tournament');
                const tW = entries.filter(e => e.result === 'win').length;
                const tL = entries.filter(e => e.result === 'loss').length;
                const tT = entries.filter(e => e.result === 'tie').length;
                const tN = entries.filter(istNoShow).length;
                const tTotal = entries.length;
                // BEFUND 26.09.2026: tW ENTHAELT den No-Show (Bilanz), also
                // durfte er nicht auch noch in die Quote. 1 Sieg + 1 No-Show
                // aus 8 Runden stand hier als 25 % — ein Wert, den kein
                // gespieltes Match hergibt. Quote: nur Gespieltes, in
                // Zaehler UND Nenner. Ohne gespielte Partie ist sie nicht 0,
                // sondern undefiniert.
                // FE-61: tW sind jetzt nur gespielte Siege (No-Show steht als
                // tN daneben); Quote DA-47: S / (S + N).
                const tWinRate = bjQuoteText(tW, tL);
                const safeTournKey = escapeHtml(tournKey).replace(/'/g, "\\'");
                const groupType = (entries[0]?.tournamentType || '').replace(/'/g, "\\'");
                // Die Platzierung haengt am Turnier, gespeichert ist sie an
                // jedem Eintrag — ein nachgetragener Match hat sie nicht.
                const tPlacement = (entries.find(e => e.placement) || {}).placement || '';
                const safeMetaKey = escapeHtml(metaKey).replace(/'/g, "\\'");
                const safeGroupType = escapeHtml(groupType);

                html += `<div class="bj-tournament-block" data-meta="${escapeHtml(metaKey)}" data-tournament-type="${safeGroupType}">
                    <div class="bj-tournament-header">
                        <div class="bj-tournament-info">
                            <strong class="bj-tournament-name">${escapeHtml(tournLabel)}</strong>
                            <span class="bj-tournament-record">${tW}-${tL}-${tT}${tN > 0 ? ` \u00b7 ${tN} ${escapeHtml(battleJournalText('bj.noshow', 'No-Show'))}` : ''} (${tWinRate})</span>${
                                tPlacement ? `<span class="bj-tournament-placement">${escapeHtml(tPlacement)}</span>` : ''}
                        </div>
                        <button type="button" class="bj-tournament-add-btn" onclick="continueJournalTournament('${safeTournKey}','${safeMetaKey}','${safeGroupType}')" title="${escapeHtml(battleJournalText('bj.addMatch', 'Add match'))}">+ Match</button>
                        <!-- Ein Knopf fuers Bild, der Rest unter die drei Punkte.
                             Vorher standen hier fuenf Knoepfe nebeneinander:
                             + Match, Edit, Share, Share+, 1:1. Nachgerechnet aus
                             css/styles.css und der Schriftbreite blieben dem
                             Turniernamen auf einem 390-px-Bildschirm rund 44 px —
                             und fuer .bj-tournament-header gab es in keiner der
                             33 CSS-Dateien eine einzige Mobilregel. Das war nicht
                             eng, das war kaputt. Jetzt drei Ziele statt fuenf,
                             und die beiden schmalen Textbilder bleiben erreichbar,
                             nur eine Ebene tiefer. -->
                        <button type="button" class="bj-tournament-share-btn bj-tournament-image-btn" onclick="shareTournamentPost('${safeTournKey}','${safeMetaKey}')" title="${escapeHtml(battleJournalText('bj.imageBtnTitle', 'Turnierbild fürs Posten erstellen'))}">${escapeHtml(battleJournalText('bj.imageBtn', 'Bild'))}</button>
                        <div class="bj-tournament-more">
                            <button type="button" class="bj-tournament-share-btn bj-tournament-more-btn" onclick="bjToggleTournamentMenu(this)" aria-haspopup="true" aria-expanded="false" aria-label="${escapeHtml(battleJournalText('bj.moreActions', 'Weitere Aktionen'))}">⋯</button>
                            <div class="bj-tournament-menu" role="menu" hidden>
                                <button type="button" role="menuitem" onclick="bjMenuAction(this, () => openEditTournamentModal('${safeTournKey}'))">${escapeHtml(battleJournalText('bj.editTournament', 'Turnier bearbeiten'))}</button>
                                <!-- Waehrend eines laufenden Turniers will man
                                     die eigene Liste oft nicht zeigen. Derselbe
                                     Knopf, nur ohne Kartengitter. -->
                                <button type="button" role="menuitem" onclick="bjMenuAction(this, () => shareTournamentPost('${safeTournKey}','${safeMetaKey}', true))">${escapeHtml(battleJournalText('bj.imageNoList', 'Bild ohne Deckliste'))}</button>
                                <button type="button" role="menuitem" onclick="bjMenuAction(this, () => shareTournamentCard('${safeTournKey}','${safeMetaKey}'))">${escapeHtml(battleJournalText('bj.imageSquare', 'Bild im Quadrat (1:1)'))}</button>
                                <button type="button" role="menuitem" onclick="bjMenuAction(this, () => shareTournamentSummary('${safeTournKey}', false, '${safeMetaKey}'))">${escapeHtml(battleJournalText('bj.shareTournament', 'Textbild für den Chat'))}</button>
                                <button type="button" role="menuitem" onclick="bjMenuAction(this, () => shareTournamentSummary('${safeTournKey}', true, '${safeMetaKey}'))">${escapeHtml(battleJournalText('bj.shareTournamentDetails', 'Textbild mit Bricks und Notizen'))}</button>
                                <!-- Derselbe Inhalt auf der Post-Seite: dort
                                     lassen sich Ueberschrift, Text und Hashtags
                                     noch aendern (Betreiber, 25.09.2026:
                                     „gleiches gilt fuer den Battle Journal,
                                     moechte ich auch ueber Posts in meinem
                                     Design haben"). -->
                                <button type="button" role="menuitem" onclick="bjMenuAction(this, () => postTournamentAufPostSeite('${safeTournKey}','${safeMetaKey}'))">${escapeHtml(battleJournalText('bj.postSeite', 'Auf der Post-Seite \u00f6ffnen'))}</button>
                            </div>
                        </div>
                    </div>`;

                entries.forEach(entry => {
                    html += _buildHistoryItemHtml(entry, locale);
                });

                html += `</div>`;
            });

            html += `</div></div>`;
        });

        listEl.innerHTML = html;
    }

    function _buildHistoryItemHtml(entry, locale) {
        const resultClass = istNoShow(entry) ? 'is-noshow'
            : (entry.result === 'win' ? 'is-win' : (entry.result === 'loss' ? 'is-loss' : 'is-tie'));
        const resultEmoji = istNoShow(entry) ? battleJournalText('bj.noshowShort', 'N')
            : (entry.result === 'win' ? 'W' : (entry.result === 'loss' ? 'L' : 'T'));
        const resultText = istNoShow(entry) ? battleJournalText('bj.noshow', 'No-Show')
            : entry.result === 'win' ? battleJournalText('bj.win', 'Win')
            : entry.result === 'loss' ? battleJournalText('bj.loss', 'Loss')
            : battleJournalText('bj.tie', 'Tie');
        const turnText = entry.turnOrder === 'first' ? battleJournalText('bj.firstShort', '1st') : (entry.turnOrder === 'second' ? battleJournalText('bj.secondShort', '2nd') : '');
        const bestOfText = istNoShow(entry) ? '\u2013' : (entry.bestOf === 'bo3' ? 'BO3' : 'BO1');
        const dateStr = new Date(entry.createdAtMs || Date.now()).toLocaleString(locale, { day: '2-digit', month: '2-digit', year: '2-digit', hour: '2-digit', minute: '2-digit' });
        const pendingBadge = entry._pending ? `<span class="bj-history-pending">${escapeHtml(battleJournalText('bj.histPending', 'pending'))}</span>` : '';

        let bo3Line = '';
        let bo3Detail = '';
        if (entry.bestOf === 'bo3' && Array.isArray(entry.bo3Games)) {
            const gameTexts = entry.bo3Games
                .filter(g => g && (g.turnOrder || g.result))
                .map((g, i) => {
                    const gTurn = g.turnOrder === 'first' ? '1st' : (g.turnOrder === 'second' ? '2nd' : '-');
                    const gRes = g.result || '-';
                    const brickMark = g.brick ? ' 🧱' : '';
                    const mullMark = g.mulligan ? ' 🔄' : '';
                    return `G${i + 1}: ${gTurn}/${gRes}${brickMark}${mullMark}`;
                });
            if (gameTexts.length > 0) bo3Line = `<div class="bj-history-games">${escapeHtml(gameTexts.join(' · '))}</div>`;
            // Per-game notes get their own indented lines so longer text
            // doesn't get crammed into the compact summary line.
            const noteLines = entry.bo3Games
                .map((g, i) => g && g.notes ? `G${i + 1}: ${g.notes}` : '')
                .filter(Boolean);
            if (noteLines.length > 0) {
                bo3Detail = noteLines
                    .map(line => `<div class="bj-history-notes bj-history-game-note">${escapeHtml(line)}</div>`)
                    .join('');
            }
        }

        const brickBadge = entry.brick ? `<span class="bj-brick-badge">🧱 Brick</span>` : '';
        const mulliganBadge = entry.mulligan ? `<span class="bj-mulligan-badge">🔄 Mulligan</span>` : '';
        // Suppress the rolled-up match-level notes for BO3 entries that
        // already render per-game notes — would just duplicate.
        const hasPerGameNotes = entry.bestOf === 'bo3'
            && Array.isArray(entry.bo3Games)
            && entry.bo3Games.some(g => g && g.notes);
        const notesLine = (entry.notes && !hasPerGameNotes)
            ? `<div class="bj-history-notes">${escapeHtml(entry.notes)}</div>`
            : '';
        const clipText = formatEntryForClipboard(entry);
        return `
            <div class="bj-history-item ${resultClass}${entry.brick ? ' is-brick' : ''}">
                <div class="bj-history-item-main">
                    <div class="bj-history-matchup">
                        <strong>${escapeHtml(entry.ownDeck || 'Deck')}</strong>
                        <span class="bj-history-vs">vs</span>
                        <strong>${escapeHtml(entry.opponentArchetype || _bjGegnerLeer(entry))}</strong>
                        ${brickBadge}
                        ${mulliganBadge}
                    </div>
                    <div class="bj-history-meta">${escapeHtml(bestOfText)}${turnText ? ' · ' + escapeHtml(turnText) : ''} · ${escapeHtml(dateStr)} ${pendingBadge}</div>
                    ${bo3Line}
                    ${bo3Detail}
                    ${notesLine}
                    <div class="bj-history-clip">${escapeHtml(clipText)}</div>
                </div>
                <div class="bj-history-actions">
                    <button type="button" class="bj-history-brick-btn${entry.brick ? ' is-active' : ''}" onclick="toggleBrickEntry('${escapeHtml(entry.id)}')" title="${entry.brick ? battleJournalText('bj.removeBrickTitle','Remove brick flag') : battleJournalText('bj.markBrickTitle','Mark as brick')}">🧱</button>
                    <button type="button" class="bj-history-edit-btn" onclick="openEditEntryModal('${escapeHtml(entry.id)}')" title="${escapeHtml(battleJournalText('bj.editEntry', 'Edit'))}">${escapeHtml(battleJournalText('bj.editEntry', 'Edit'))}</button>
                    <button type="button" class="bj-history-delete-btn" onclick="deleteJournalEntry('${escapeHtml(entry.id)}')" title="${escapeHtml(battleJournalText('bj.deleteEntry', 'Delete'))}">${escapeHtml(battleJournalText('bj.deleteEntry', 'Delete'))}</button>
                    <button type="button" class="bj-history-copy-btn" onclick="copyJournalEntry('${escapeHtml(entry.id)}')" title="${escapeHtml(battleJournalText('bj.copyEntry', 'Copy'))}">${escapeHtml(battleJournalText('bj.copyEntry', 'Copy'))}</button>
                    <span class="battle-journal-result-pill ${resultClass}">${resultEmoji} ${escapeHtml(resultText)}</span>
                </div>
            </div>
        `;
    }

    function selectJournalType(value) {
        const input = document.getElementById('battleJournalType');
        if (input) input.value = value;
        document.querySelectorAll('.bj-type-chip').forEach(c => {
            c.classList.toggle('is-selected', c.dataset.value === value);
        });
    }

    // Pulls the per-entry detail strings (brick flags + notes) for the
    // "Share with details" image. Falls back to legacy match-level fields
    // when the entry predates per-game data.
    function _entryDetailLines(entry) {
        const lines = [];
        const isBo3 = entry.bestOf === 'bo3' && Array.isArray(entry.bo3Games);
        if (isBo3) {
            entry.bo3Games.forEach((g, i) => {
                // VP-51: ein nicht gespieltes Game steht nicht als „G3: –/–“ da.
                if (!g || !(g.turnOrder || g.result || g.brick || g.mulligan || g.notes)) return;
                const tag = `G${i + 1}`;
                const turn = g.turnOrder === 'first' ? '1st' : (g.turnOrder === 'second' ? '2nd' : '\u2013');
                const res  = g.result === 'win' ? 'W' : (g.result === 'loss' ? 'L' : (g.result === 'tie' ? 'T' : (istNoShow(g) ? 'N' : '\u2013')));
                const brickMark = g.brick    ? ' \ud83e\uddf1' : '';
                const mullMark  = g.mulligan ? ' \ud83d\udd04' : '';
                const head = `${tag}: ${turn}/${res}${brickMark}${mullMark}`;
                lines.push(g.notes ? `${head} \u2014 ${g.notes}` : head);
            });
            const hasGameNotes = entry.bo3Games.some(g => g && g.notes);
            if (!hasGameNotes && entry.notes) lines.push(entry.notes);
        } else {
            const flags = [];
            if (entry.brick)    flags.push('\ud83e\uddf1 Brick');
            if (entry.mulligan) flags.push('\ud83d\udd04 Mulligan');
            if (flags.length) lines.push(flags.join(' \u00b7 '));
            if (entry.notes) lines.push(entry.notes);
        }
        return lines;
    }

    function _wrapCanvasText(ctx, text, maxWidth) {
        const words = String(text || '').split(/\s+/);
        const lines = [];
        let current = '';
        words.forEach(word => {
            const probe = current ? current + ' ' + word : word;
            if (ctx.measureText(probe).width <= maxWidth) {
                current = probe;
            } else {
                if (current) lines.push(current);
                current = word;
            }
        });
        if (current) lines.push(current);
        return lines;
    }

    async function shareTournamentSummary(tournamentName, withDetails, metaKey) {
        const entries = journalGruppe(tournamentName, metaKey);
        if (entries.length === 0) return;

        // Das Turnierbild zeigt die BILANZ — dort zaehlt ein No-Show als
        // Sieg, so wie ihn der Veranstalter gewertet hat.
        const wins = entries.filter(e => alsSiegGewertet(e.result)).length;
        const losses = entries.filter(e => e.result === 'loss').length;
        const ties = entries.filter(e => e.result === 'tie').length;
        const noShows = entries.filter(istNoShow).length;
        const total = entries.length;
        // `wins` enthaelt den No-Show (so hat die Turnierleitung gewertet),
        // die Quote darf ihn nicht enthalten — in keinem der beiden
        // Brueche. Dieselbe Regel wie nurGespielte() und wie js/ds-share.js.
        // DA-47: Quote S / (S + N) ueber gespielte Partien.
        const _bildQ = bjQuote(wins - noShows, losses);
        const winRate = _bildQ == null ? '\u2014' : _bildQ;

        const W = 600;
        /* 96 -> 116: unter der Bilanzzeile steht jetzt die Konvention.
           Auf einer Leinwand gibt es keinen title — Name UND Formel
           muessen deshalb sichtbar mit aufs Bild, sonst waere die Zahl
           dort wieder eine von dreien. Der Zuwachs geht in den Kopf,
           nicht in die Zeilen: `y = HEADER_H + 4` schiebt die erste
           Partie mit, ihr Hintergrundrechteck (fillRect bei y-16)
           beginnt damit unter der neuen Zeile. */
        const HEADER_H = 116;
        const FOOTER_H = 24;
        const BASE_ROW_H = 44;
        const DETAIL_LINE_H = 18;
        const DETAIL_FONT = '12px system-ui, sans-serif';
        const ROW_FONT    = '14px system-ui, sans-serif';

        // Pre-measure detail lines so the canvas is exactly tall enough
        // for the chosen mode \u2014 no overflow, no excess whitespace.
        const measureCanvas = document.createElement('canvas');
        const measureCtx = measureCanvas.getContext('2d');
        const rowSizes = entries.map(entry => {
            if (!withDetails) return { detailLines: [], h: BASE_ROW_H };
            measureCtx.font = DETAIL_FONT;
            const detailLines = _entryDetailLines(entry).flatMap(line =>
                _wrapCanvasText(measureCtx, line, W - 64)
            );
            const extra = detailLines.length ? detailLines.length * DETAIL_LINE_H + 4 : 0;
            return { detailLines, h: BASE_ROW_H + extra };
        });
        const totalRowH = rowSizes.reduce((sum, r) => sum + r.h, 0);
        const H = HEADER_H + totalRowH + FOOTER_H;

        const canvas = document.createElement('canvas');
        canvas.width = W;
        canvas.height = H;
        const ctx = canvas.getContext('2d');

        // Background
        ctx.fillStyle = '#1a1f2e';
        ctx.fillRect(0, 0, W, H);

        // Pok\u00e9ball gradient header
        const grad = ctx.createLinearGradient(0, 0, W, 0);
        grad.addColorStop(0, '#e74c3c');
        grad.addColorStop(1, '#c0392b');
        ctx.fillStyle = grad;
        ctx.fillRect(0, 0, W, 56);
        ctx.fillStyle = '#fff';
        ctx.font = 'bold 20px system-ui, sans-serif';
        ctx.fillText(tournamentName || 'Tournament', 16, 36);

        // Record line
        ctx.fillStyle = '#a0aec0';
        ctx.font = '14px system-ui, sans-serif';
        // Der No-Show wird benannt, sonst widersprechen sich auf demselben
        // Bild die Bilanz (2W) und die Quote (14 %) ohne Erklaerung. Und er
        // wird AUSGESCHRIEBEN: in der Formel darunter, S / (S + N + U), ist
        // N die Niederlage.
        ctx.fillText(`${wins}W-${losses}L-${ties}T${noShows > 0 ? `  \u00b7  ${noShows}\u00d7 No-Show` : ''}  \u00b7  ${_bildQ == null ? '\u2014' : winRate + ' %'} ${bjQuotenName(BJ_KONVENTION)}`, 16, 78);
        // Die Formel darunter, kleiner: sie ist der Nenner, ohne den
        // der Name auf dem geteilten Bild nichts festlegt.
        ctx.fillStyle = '#8794a8';
        ctx.font = '11px system-ui, sans-serif';
        ctx.fillText(bjQuotenFormel(BJ_KONVENTION), 16, 96);

        // Match rows
        let y = HEADER_H + 4;
        entries.forEach((entry, idx) => {
            const size = rowSizes[idx];
            const resultEmoji = alsSiegGewertet(entry.result) ? '\u2705' : (entry.result === 'loss' ? '\u274c' : '\ud83d\udfe1');
            ctx.fillStyle = istNoShow(entry) ? 'rgba(148,163,184,0.16)'
                : (entry.result === 'win' ? 'rgba(39,174,96,0.15)' : (entry.result === 'loss' ? 'rgba(231,76,60,0.12)' : 'rgba(243,156,18,0.12)'));
            ctx.fillRect(12, y - 16, W - 24, size.h - 8);
            ctx.fillStyle = '#e2e8f0';
            ctx.font = ROW_FONT;
            const brickMark = entry.brick    ? '  \ud83e\uddf1' : '';
            const mullMark  = entry.mulligan ? '  \ud83d\udd04' : '';
            const noShowMark = istNoShow(entry) ? '  \u00b7 No-Show' : '';
            ctx.fillText(`${resultEmoji}  ${entry.ownDeck || 'Deck'} vs ${entry.opponentArchetype || _bjGegnerLeer(entry)}${brickMark}${mullMark}${noShowMark}`, 20, y + 4);

            if (withDetails && size.detailLines.length) {
                ctx.fillStyle = '#cbd5e0';
                ctx.font = DETAIL_FONT;
                let dy = y + 24;
                size.detailLines.forEach(line => {
                    ctx.fillText(line, 32, dy);
                    dy += DETAIL_LINE_H;
                });
            }
            y += size.h;
        });

        // Watermark
        ctx.fillStyle = '#4a5568';
        ctx.font = '11px system-ui, sans-serif';
        const footerText = withDetails
            ? 'Pok\u00e9mon TCG Analysis \u00b7 Battle Journal \u00b7 Details'
            : 'Pok\u00e9mon TCG Analysis \u00b7 Battle Journal';
        ctx.fillText(footerText, 16, H - 8);

        const filenameSuffix = withDetails ? '-summary-details.png' : '-summary.png';
        canvas.toBlob(async function(blob) {
            if (!blob) return;
            if (navigator.share && navigator.canShare) {
                try {
                    const file = new File([blob], (tournamentName || 'tournament') + filenameSuffix, { type: 'image/png' });
                    if (navigator.canShare({ files: [file] })) {
                        await navigator.share({ files: [file], title: tournamentName });
                        return;
                    }
                } catch (_) { /* fallback */ }
            }
            const url = URL.createObjectURL(blob);
            const a = document.createElement('a');
            a.href = url;
            a.download = (tournamentName || 'tournament') + filenameSuffix;
            a.click();
            URL.revokeObjectURL(url);
            showToast(battleJournalText('bj.imageSaved', 'Image saved!'), 'success');
        }, 'image/png');
    }

    function toggleMatchupStats() {
        openMatchupAnalysisModal();
    }

    /* ── Matchup Analysis Modal ─────────────────────────── */

    function openMatchupAnalysisModal() {
        const modal = document.getElementById('matchupAnalysisModal');
        if (!modal) return;
        populateMatchupFilters();
        renderMatchupAnalysis();
        modal.style.display = 'flex';
        if (window.HintergrundSperre) window.HintergrundSperre.sperren('matchup-auswertung');
    }

    function closeMatchupAnalysisModal() {
        const modal = document.getElementById('matchupAnalysisModal');
        if (modal) modal.style.display = 'none';
        if (window.HintergrundSperre) window.HintergrundSperre.freigeben('matchup-auswertung');
    }

    function populateMatchupFilters() {
        const entries = journalHistoryCache;
        const deckSel = document.getElementById('maFilterDeck');
        const metaSel = document.getElementById('maFilterMeta');
        const typeSel = document.getElementById('maFilterType');
        const tournSel = document.getElementById('maFilterTournament');

        if (deckSel) {
            const decks = [...new Set(entries.map(e => e.ownDeck).filter(Boolean))].sort();
            const cur = deckSel.value;
            deckSel.innerHTML = `<option value="">${escapeHtml(battleJournalText('bj.allMyDecks', 'All My Decks'))}</option>`;
            decks.forEach(d => { deckSel.innerHTML += `<option value="${escapeHtml(d)}">${escapeHtml(d)}</option>`; });
            if (cur && decks.includes(cur)) deckSel.value = cur;
        }
        if (metaSel) {
            const metas = [...new Set(entries.map(e => e.meta).filter(Boolean))].sort();
            const cur = metaSel.value;
            metaSel.innerHTML = `<option value="">${escapeHtml(battleJournalText('bj.allMetas', 'All Formats'))}</option>`;
            metas.forEach(m => { metaSel.innerHTML += `<option value="${escapeHtml(m)}">${escapeHtml(m)}</option>`; });
            if (cur && metas.includes(cur)) metaSel.value = cur;
        }
        if (typeSel) {
            // Type filter is now chip-based, no select to populate
        }
        if (tournSel) {
            const tourns = [...new Set(entries.map(e => e.tournamentName).filter(Boolean))].sort();
            const cur = tournSel.value;
            tournSel.innerHTML = `<option value="">${escapeHtml(battleJournalText('bj.allTourneys', 'All Tournaments'))}</option>`;
            tourns.forEach(t => { tournSel.innerHTML += `<option value="${escapeHtml(t)}">${escapeHtml(t)}</option>`; });
            if (cur && tourns.includes(cur)) tournSel.value = cur;
        }
    }

    function toggleMATypeChip(btn) {
        const val = btn.dataset.value;
        const container = document.getElementById('maFilterTypeChips');
        if (!container) return;
        if (val === '') {
            // "Alle" clicked — reset all
            container.querySelectorAll('.ma-chip').forEach(c => c.classList.remove('ma-chip--active'));
            btn.classList.add('ma-chip--active');
        } else {
            // Toggle individual chip
            btn.classList.toggle('ma-chip--active');
            // Remove "Alle" active state
            const alleBtn = container.querySelector('.ma-chip[data-value=""]');
            if (alleBtn) alleBtn.classList.remove('ma-chip--active');
            // If nothing active, re-activate "Alle"
            const anyActive = container.querySelectorAll('.ma-chip--active');
            if (anyActive.length === 0 && alleBtn) alleBtn.classList.add('ma-chip--active');
        }
        renderMatchupAnalysis();
    }

    function renderMatchupAnalysis() {
        const fDeck  = document.getElementById('maFilterDeck')?.value || '';
        const fMeta  = document.getElementById('maFilterMeta')?.value || '';
        const activeChips = document.querySelectorAll('#maFilterTypeChips .ma-chip--active');
        const fTypes = [...activeChips].map(c => c.dataset.value).filter(Boolean);
        const fTourn = document.getElementById('maFilterTournament')?.value || '';
        const fBrick = document.getElementById('maFilterBrick')?.value || 'all';

        let entries = journalHistoryCache;
        if (fDeck)  entries = entries.filter(e => e.ownDeck === fDeck);
        if (fMeta)  entries = entries.filter(e => (e.meta || '') === fMeta);
        if (fTypes.length) entries = entries.filter(e => fTypes.includes(e.tournamentType || ''));
        if (fTourn) entries = entries.filter(e => e.tournamentName === fTourn);
        if (fBrick === 'exclude') entries = entries.filter(e => !e.brick);
        if (fBrick === 'only')    entries = entries.filter(e => !!e.brick);

        // Subtitle
        const sub = document.getElementById('maSubtitle');
        /* VP-05: der Kopf zaehlt wie die Kachel nur gespielte Matches;
         * No-Shows stehen getrennt dahinter. */
        const _gespielt = nurGespielte(entries).length;
        const _noShows = entries.length - _gespielt;
        if (sub) sub.textContent = _gespielt + ' ' + battleJournalText('ma.matches', 'Matches')
            + (fDeck ? ' ' + battleJournalText('ma.mit', 'with') + ' ' + fDeck : '')
            + (_noShows > 0 ? ` \u00b7 ${_noShows}\u00d7 No-Show` : '');

        // Summary stats
        _renderMASummary(entries);
        // 2D Heatmap
        _renderMAHeatmap(entries);
        // Ranking
        _renderMARankings(entries);
        // Bar list
        _renderMABarList(entries);
    }

    function _renderMASummary(entries) {
        const el = document.getElementById('maSummaryStats');
        if (!el) return;
        entries = nurGespielte(entries);
        const w = entries.filter(e => e.result === 'win').length;
        const l = entries.filter(e => e.result === 'loss').length;
        const t = entries.filter(e => e.result === 'tie').length;
        const tot = entries.length;
        const wr = bjQuoteText(w, l);
        const uniqueDecks = new Set(entries.map(e => e.ownDeck).filter(Boolean)).size;
        const uniqueOpps = new Set(entries.map(e => e.opponentArchetype).filter(Boolean)).size;
        el.innerHTML = `
            <div class="ma-stat"><strong>${tot}</strong><span>${escapeHtml(battleJournalText('ma.matches', 'Matches'))}</span></div>
            <div class="ma-stat is-win"><strong>${w}</strong><span>${escapeHtml(battleJournalText('ma.wins', 'Wins'))}</span></div>
            <div class="ma-stat is-loss"><strong>${l}</strong><span>${escapeHtml(battleJournalText('ma.losses', 'Losses'))}</span></div>
            <div class="ma-stat is-tie"><strong>${t}</strong><span>${escapeHtml(battleJournalText('ma.ties', 'Ties'))}</span></div>
            <div class="ma-stat" title="${escapeHtml(bjQuotenHinweis(BJ_KONVENTION))}" data-quote-konvention="${BJ_KONVENTION}"><strong>${wr}</strong><span>${escapeHtml(bjMitQuote(battleJournalText('ma.winRate', '{quote}'), BJ_KONVENTION))}</span></div>
            <div class="ma-stat"><strong>${uniqueDecks}</strong><span>${escapeHtml(battleJournalText('ma.decks', 'Decks'))}</span></div>
            <div class="ma-stat"><strong>${uniqueOpps}</strong><span>${escapeHtml(battleJournalText('ma.opponents', 'Opponents'))}</span></div>
        `;
    }

    function _renderMAHeatmap(entries) {
        entries = nurGespielte(entries);
        const wrap = document.getElementById('maHeatmapWrap');
        if (!wrap) return;

        if (entries.length === 0) {
            wrap.innerHTML = `<p class="color-grey fs-13">${escapeHtml(battleJournalText('ma.noData', 'No matchup data.'))}</p>`;
            return;
        }

        // Build 2D data: myDeck × opponent
        const grid = {};
        const myDecks = new Set();
        const oppDecks = new Set();
        entries.forEach(e => {
            const my = e.ownDeck || 'Unknown';
            const opp = e.opponentArchetype || 'Unknown';
            myDecks.add(my);
            oppDecks.add(opp);
            const key = my + '|||' + opp;
            if (!grid[key]) grid[key] = { w: 0, l: 0, t: 0, total: 0 };
            grid[key].total++;
            if (e.result === 'win') grid[key].w++;
            else if (e.result === 'loss') grid[key].l++;
            else grid[key].t++;
        });

        const myArr = [...myDecks].sort();
        const oppArr = [...oppDecks].sort((x, y) => {
            const tx = [...myDecks].reduce((s, d) => s + (grid[d + '|||' + x]?.total || 0), 0);
            const ty = [...myDecks].reduce((s, d) => s + (grid[d + '|||' + y]?.total || 0), 0);
            return ty - tx;
        });

        // When one axis has ≤1 entry, a 2D heatmap adds no information — use a compact list instead.
        // This is the common case (tracking 1 personal deck vs many opponents).
        if (myArr.length < 2 || oppArr.length < 2) {
            wrap.innerHTML = _renderMatchupList(myArr, oppArr, grid);
            return;
        }

        const COL_W = 100; // px — explicit column width beats any table-layout heuristic
        // Pokémon icons: stacked above column label, inline next to row label.
        const _iconStacked = (n) => (window.ArchetypeIcons ? window.ArchetypeIcons.getIconHtml(n, { size: 'sm' }) : '');
        const _iconInline  = (n) => (window.ArchetypeIcons ? window.ArchetypeIcons.getIconHtml(n, { size: 'sm', layout: 'inline' }) : '');
        let html = `<div class="ma-heatmap-scroll"><table class="ma-heatmap-table" style="width:max-content"><thead><tr><th class="ma-heatmap-corner" style="min-width:110px"></th>`;
        oppArr.forEach(opp => {
            const ic = _iconStacked(opp);
            const label = ic
                ? `<span style="display:flex;flex-direction:column;align-items:center;gap:2px;">${ic}<span class="col-label">${escapeHtml(opp)}</span></span>`
                : `<span class="col-label">${escapeHtml(opp)}</span>`;
            html += `<th class="ma-heatmap-col-header" style="min-width:${COL_W}px;width:${COL_W}px" title="${escapeHtml(opp)}">${label}</th>`;
        });
        html += '</tr></thead><tbody>';

        myArr.forEach(my => {
            const ic = _iconInline(my);
            const rowLabel = ic
                ? `<span style="display:inline-flex;align-items:center;gap:6px;">${ic}<span>${escapeHtml(my).replace(/ /g, '<br>')}</span></span>`
                : escapeHtml(my).replace(/ /g, '<br>');
            html += `<tr><td class="ma-heatmap-row-header" style="min-width:110px" title="${escapeHtml(my)}">${rowLabel}</td>`;
            oppArr.forEach(opp => {
                const key = my + '|||' + opp;
                const cell = grid[key];
                if (!cell || cell.total === 0) {
                    html += `<td class="ma-heatmap-cell ma-heatmap-empty" style="min-width:${COL_W}px">–</td>`;
                } else {
                    /* VP-05: dieselbe Quote wie ueberall, W/(W+L) — Unentschieden
                     * stehen daneben, in keinem Bruch (2-0-2 ist 100 %, nicht 50 %). */
                    const wr = bjQuote(cell.w, cell.l);
                    const cls = wr == null ? 'ma-heatmap-mid' : (wr >= 60 ? 'ma-heatmap-good' : (wr >= 40 ? 'ma-heatmap-mid' : 'ma-heatmap-bad'));
                    const wrTxt = wr == null ? '\u2014' : `${wr}<span class="ma-heatmap-pct">%</span>`;
                    html += `<td class="ma-heatmap-cell ${cls}" style="min-width:${COL_W}px" title="${escapeHtml(my)} vs ${escapeHtml(opp)}: ${cell.w}-${cell.l}-${cell.t} (${wr == null ? '\u2014' : wr + '%'})">${wrTxt}<div class="ma-heatmap-sub">${cell.w}-${cell.l}-${cell.t}</div></td>`;
                }
            });
            html += '</tr>';
        });

        html += '</tbody></table></div>';
        wrap.innerHTML = html;
    }

    // Compact list view — used when a 2D heatmap adds no info (1 axis has ≤1 entry).
    // Sorted by game count desc so the most-played matchups are at the top.
    function _renderMatchupList(myArr, oppArr, grid) {
        // Figure out which axis varies — the single item on the other axis is the "context"
        const isMultiOpp = oppArr.length >= myArr.length;
        const varAxis   = isMultiOpp ? oppArr : myArr;
        const fixedItem = isMultiOpp ? myArr[0] : oppArr[0];

        const pairs = varAxis.map(name => {
            const key = isMultiOpp ? (fixedItem + '|||' + name) : (name + '|||' + fixedItem);
            return { name, cell: grid[key] || { w: 0, l: 0, t: 0, total: 0 } };
        }).filter(p => p.cell.total > 0)
          .sort((a, b) => b.cell.total - a.cell.total);

        if (pairs.length === 0) {
            return `<p class="color-grey fs-13">${escapeHtml(battleJournalText('ma.noData', 'No matchup data.'))}</p>`;
        }

        // Header: which deck is being analyzed
        const contextLabel = fixedItem
            ? `<div class="ma-matchup-list-context">${escapeHtml(battleJournalText('ma.forDeck', 'For'))} <strong>${escapeHtml(fixedItem)}</strong></div>`
            : '';

        const rowsHtml = pairs.map(({ name, cell }) => {
            const wr  = bjQuote(cell.w, cell.l);   /* VP-05: W/(W+L) */
            const cls = wr == null ? 'ma-wr-mid' : (wr >= 60 ? 'ma-wr-good' : (wr >= 40 ? 'ma-wr-mid' : 'ma-wr-bad'));
            const record = `${cell.w}W-${cell.l}L${cell.t > 0 ? '-' + cell.t + 'T' : ''}`;
            const ic = window.ArchetypeIcons
                ? window.ArchetypeIcons.getIconHtml(name, { size: 'sm', layout: 'inline' })
                : '';
            return `
                <div class="ma-matchup-row">
                    <div class="ma-matchup-name" title="${escapeHtml(name)}">${ic}${escapeHtml(name)}</div>
                    <div class="ma-matchup-record">${record}<span class="ma-matchup-total">${cell.total}</span></div>
                    <div class="ma-matchup-wr ${cls}">${wr == null ? '\u2014' : wr + '%'}</div>
                </div>`;
        }).join('');

        return `${contextLabel}<div class="ma-matchup-list">${rowsHtml}</div>`;
    }

    function _renderMARankings(entries) {
        entries = nurGespielte(entries);
        const bestEl = document.getElementById('maRankBest');
        const worstEl = document.getElementById('maRankWorst');
        if (!bestEl || !worstEl) return;

        if (entries.length === 0) {
            bestEl.innerHTML = worstEl.innerHTML = `<p class="color-grey fs-13">${escapeHtml(battleJournalText('ma.noRankData', 'No data.'))}</p>`;
            return;
        }

        // Aggregate by opponent
        const opp = {};
        entries.forEach(e => {
            const o = e.opponentArchetype || 'Unknown';
            if (!opp[o]) opp[o] = { w: 0, l: 0, t: 0, total: 0 };
            opp[o].total++;
            if (e.result === 'win') opp[o].w++;
            else if (e.result === 'loss') opp[o].l++;
            else opp[o].t++;
        });

        const sorted = Object.entries(opp)
            .filter(([, s]) => s.total >= 2)
            .filter(([, s]) => (s.w + s.l) > 0)
            .map(([name, s]) => ({ name, ...s, wr: bjQuote(s.w, s.l) }))
            .sort((a, b) => b.wr - a.wr || b.total - a.total);

        const best = sorted.slice(0, 5);
        const worst = [...sorted].sort((a, b) => a.wr - b.wr || b.total - a.total).slice(0, 5);

        bestEl.innerHTML = best.length > 0 ? best.map(m => _rankItemHtml(m, 'best')).join('') : `<p class="color-grey fs-13">${escapeHtml(battleJournalText('ma.minTwoMatches', 'Min. 2 matches against the same opponent needed.'))}</p>`;
        worstEl.innerHTML = worst.length > 0 ? worst.map(m => _rankItemHtml(m, 'worst')).join('') : `<p class="color-grey fs-13">${escapeHtml(battleJournalText('ma.minTwoMatches', 'Min. 2 matches against the same opponent needed.'))}</p>`;
    }

    function _rankItemHtml(m, type) {
        const cls = type === 'best' ? 'ma-rank-good' : 'ma-rank-bad';
        const ic = window.ArchetypeIcons
            ? window.ArchetypeIcons.getIconHtml(m.name, { size: 'sm', layout: 'inline' })
            : '';
        return `<div class="ma-rank-item ${cls}">
            <span class="ma-rank-name">${ic}${escapeHtml(m.name)}</span>
            <span class="ma-rank-wr">${m.wr}%</span>
            <span class="ma-rank-record">${m.w}-${m.l}-${m.t}</span>
        </div>`;
    }

    function _renderMABarList(entries) {
        entries = nurGespielte(entries);
        const container = document.getElementById('maBarList');
        if (!container) return;

        if (entries.length === 0) {
            container.innerHTML = `<p class="color-grey fs-13">${escapeHtml(battleJournalText('ma.noData', 'No matchup data.'))}</p>`;
            return;
        }

        const matchups = {};
        entries.forEach(entry => {
            const opp = entry.opponentArchetype || 'Unknown';
            if (!matchups[opp]) matchups[opp] = { wins: 0, losses: 0, ties: 0, total: 0, bricks: 0 };
            matchups[opp].total++;
            if (entry.brick) matchups[opp].bricks++;
            if (entry.result === 'win') matchups[opp].wins++;
            else if (entry.result === 'loss') matchups[opp].losses++;
            else matchups[opp].ties++;
        });

        // Sort by total games descending (most played first)
        const sorted = Object.entries(matchups).sort((a, b) => b[1].total - a[1].total);
        let html = '<div class="bj-matchup-grid">';
        sorted.forEach(function([opp, stats]) {
            const _q = bjQuote(stats.wins, stats.losses);
            const winRate = _q == null ? 0 : _q;
            const barColor = winRate >= 60 ? '#1f8b4d' : (winRate >= 40 ? '#e67e22' : '#c0392b');
            const brickTag = stats.bricks > 0
                ? `<span class="bj-brick-count" title="${stats.bricks} Brick(s)">🧱 ${stats.bricks}</span>`
                : '';
            html += `
                <div class="bj-matchup-row">
                    <div class="bj-matchup-name">${escapeHtml(opp)}</div>
                    <div class="bj-matchup-bar-wrap">
                        <div class="bj-matchup-bar" style="width:${winRate}%;background:${barColor}"></div>
                    </div>
                    <div class="bj-matchup-stats">${stats.wins}-${stats.losses}-${stats.ties} <span class="bj-matchup-rate">${_q == null ? '\u2014' : winRate + '%'}</span>${brickTag}</div>
                </div>
            `;
        });
        html += '</div>';
        container.innerHTML = html;
    }

    function _truncate(str, max) {
        return str.length > max ? str.slice(0, max - 1) + '\u2026' : str;
    }

    function populateJournalTournamentFilter() {
        const select = document.getElementById('journalFilterTournament');
        if (!select) return;
        const tournaments = [...new Set(journalHistoryCache.map(e => e.tournamentName).filter(Boolean))].sort();
        const current = select.value;
        select.innerHTML = `<option value="">${escapeHtml(battleJournalText('bj.allTournaments', 'All Tournaments'))}</option>`;
        tournaments.forEach(name => {
            select.innerHTML += `<option value="${escapeHtml(name)}">${escapeHtml(name)}</option>`;
        });
        if (current && tournaments.includes(current)) select.value = current;
    }

    function populateJournalFilters() {
        populateJournalTournamentFilter();

        const metaSelect = document.getElementById('journalFilterMeta');
        if (metaSelect) {
            const metas = [...new Set(journalHistoryCache.map(e => e.meta).filter(Boolean))].sort();
            const current = metaSelect.value;
            metaSelect.innerHTML = `<option value="">${escapeHtml(battleJournalText('bj.allMetas', 'All Formats'))}</option>`;
            metas.forEach(m => {
                metaSelect.innerHTML += `<option value="${escapeHtml(m)}">${escapeHtml(m)}</option>`;
            });
            if (current && metas.includes(current)) metaSelect.value = current;
        }

        const typeSelect = document.getElementById('journalFilterType');
        if (typeSelect) {
            const types = [...new Set(journalHistoryCache.map(e => e.tournamentType).filter(Boolean))].sort();
            const current = typeSelect.value;
            typeSelect.innerHTML = `<option value="">${escapeHtml(battleJournalText('bj.allTypes', 'All Types'))}</option>`;
            types.forEach(tp => {
                typeSelect.innerHTML += `<option value="${escapeHtml(tp)}">${escapeHtml(tp)}</option>`;
            });
            if (current && types.includes(current)) typeSelect.value = current;
        }
    }

    async function openJournalHistoryTab() {
        await loadJournalHistory();
        populateJournalFilters();
        renderJournalHistory();
    }

    function copyJournalEntry(entryId) {
        const entry = journalHistoryCache.find(e => e.id === entryId);
        if (!entry) return;
        const text = formatEntryForClipboard(entry);
        copyTextToClipboard(text);
        showToast(battleJournalText('bj.copiedClipboard', 'Copied to clipboard!'), 'success');
    }

    function copyAllJournalEntries() {
        const tournamentFilter = document.getElementById('journalFilterTournament')?.value || '';
        const resultFilter = document.getElementById('journalFilterResult')?.value || '';
        let entries = journalHistoryCache;
        if (tournamentFilter) entries = entries.filter(e => e.tournamentName === tournamentFilter);
        if (resultFilter) entries = entries.filter(e => e.result === resultFilter);
        if (entries.length === 0) {
            showToast(battleJournalText('bj.histEmpty', 'No journal entries yet.'), 'info');
            return;
        }
        const lines = entries.map(e => formatEntryForClipboard(e));
        copyTextToClipboard(lines.join('\n'));
        showToast(battleJournalText('bj.copiedAllClipboard', '{count} entries copied!').replace('{count}', String(lines.length)), 'success');
    }

    async function clearAllJournalEntries() {
        const confirmMsg = battleJournalText('bj.clearConfirm', 'Delete ALL journal entries (local + synced)? This cannot be undone.');
        if (!(await (window.zeigeBestaetigung ? window.zeigeBestaetigung({ text: confirmMsg, gefaehrlich: true }) : confirm(confirmMsg)))) return;

        // 1) Clear local outbox
        saveBattleJournalOutbox([]);

        // 2) Delete all synced entries from Firestore
        const user = window.auth?.currentUser;
        if (user && window.db && typeof window.db.collection === 'function') {
            try {
                const snap = await window.db
                    .collection('users').doc(user.uid)
                    .collection('battleJournal')
                    .get();
                const batch = window.db.batch();
                snap.forEach(doc => batch.delete(doc.ref));
                await batch.commit();
            } catch (err) {
                console.error('[Battle Journal] Failed to delete Firestore entries', err);
                showToast(battleJournalText('bj.clearError', 'Error clearing synced entries.'), 'error');
            }
        }

        // 3) Refresh view
        journalHistoryCache = [];
        renderJournalHistory();
        renderBattleJournalSummary();
        showToast(battleJournalText('bj.clearSuccess', 'All journal entries deleted.'), 'success');
    }

    // ── Edit Tournament / Entry ──────────────────────────────

    let _editTournamentOrigName = '';

    /* ── Die gespielte Liste einfrieren ────────────────────────────
     *
     * Ein Journaleintrag trug bisher nur den Decknamen als Text. Fuer das
     * Turnierbild braucht es die 60 Karten. Ein Zeiger auf ein
     * gespeichertes Deck reicht dafuer NICHT: saveDeck() in
     * js/firebase-collection.js schreibt set() ohne Version auf dieselbe
     * Doc-ID, es gibt also keine alte Fassung. Wer nach dem Turnier zwei
     * Karten tauscht, dessen Bild von Sonntag zeigt ab Montag eine Liste,
     * die er nie gespielt hat.
     *
     * Deshalb eine Kopie: beim Verknuepfen werden die Karten in die
     * Turniereintraege geschrieben und aendern sich danach nicht mehr.
     * Eine Liste wiegt als JSON rund 1 KB — jeder Eintrag ist ein eigenes
     * Firestore-Dokument, das Ein-MiB-Limit gilt pro Dokument, hier ist
     * also Platz. */

    function bjGespeicherteDecks() {
        const decks = Array.isArray(window.userDecks) ? window.userDecks : [];
        return decks.filter(d => d && d.id && d.cards && Object.keys(d.cards).length > 0);
    }

    /** Baut die einzufrierende Kopie. Gibt null zurueck, wenn die id nicht
     *  (mehr) aufloest — dann bleibt der alte Schnappschuss stehen. */
    function bjBaueSchnappschuss(deckId) {
        const deck = bjGespeicherteDecks().find(d => String(d.id) === String(deckId));
        if (!deck) return null;
        const karten = {};
        let summe = 0;
        Object.keys(deck.cards).forEach(k => {
            const n = Number(deck.cards[k]) || 0;
            if (n > 0) { karten[k] = n; summe += n; }
        });
        return {
            deckId: String(deck.id),
            deckName: String(deck.name || ''),
            archetype: String(deck.archetype || ''),
            cards: karten,
            cardCount: summe,
            frozenAtMs: Date.now()
        };
    }

    /** Der Schnappschuss haengt am Turnier, gespeichert ist er an jedem
     *  Eintrag. Ein spaeter nachgetragener Match hat ihn nicht — also die
     *  ganze Gruppe fragen, nicht den ersten Eintrag. */
    function bjFindeSchnappschuss(entries) {
        const treffer = (entries || []).find(e => e && e.deckSnapshot && e.deckSnapshot.cards);
        return treffer ? treffer.deckSnapshot : null;
    }

    function bjSchnappschussDatum(ms) {
        try {
            return new Date(Number(ms) || Date.now())
                .toLocaleDateString(document.documentElement.lang === 'en' ? 'en-GB' : 'de-DE');
        } catch (e) { return ''; }
    }

    function bjFuelleSchnappschussAuswahl(entries) {
        const sel = document.getElementById('bjEditTournSnapshot');
        const state = document.getElementById('bjEditTournSnapshotState');
        if (!sel) return;

        const decks = bjGespeicherteDecks();
        const vorhanden = bjFindeSchnappschuss(entries);

        const leer = battleJournalText('bj.snapshotNone', 'Keine Liste verknüpft');
        sel.innerHTML = '<option value="">' + escapeHtml(leer) + '</option>'
            + decks.map(d => '<option value="' + escapeHtml(String(d.id)) + '">'
                + escapeHtml(String(d.name || '?'))
                + ' (' + (Object.keys(d.cards).length) + ')</option>').join('');

        /* Nichts verknuepft? Dann die Liste vorauswaehlen, die so heisst
         * wie das eingetragene Deck. Ein Tipp auf Speichern genuegt, statt
         * die eigene Liste in einer Auswahlliste wiederzufinden. */
        const nachName = !vorhanden
            ? decks.find(d => String(d.name || '').trim().toLowerCase()
                === String((entries.find(e => e.ownDeck) || {}).ownDeck || '').trim().toLowerCase())
            : null;

        sel.value = vorhanden && decks.some(d => String(d.id) === String(vorhanden.deckId))
            ? String(vorhanden.deckId)
            : (nachName ? String(nachName.id) : '');

        if (!state) return;
        if (!vorhanden && nachName) {
            state.textContent = battleJournalText('bj.snapshotSuggest',
                'Vorgeschlagen: „{deck}\u201c — auf Speichern tippen, dann steht die Liste im Turnierbild.')
                .replace('{deck}', String(nachName.name || ''));
            state.classList.remove('is-set');
        } else if (vorhanden) {
            state.textContent = battleJournalText('bj.snapshotFrozen',
                'Eingefroren am {date} · {n} Karten')
                .replace('{date}', bjSchnappschussDatum(vorhanden.frozenAtMs))
                .replace('{n}', String(vorhanden.cardCount || 0));
            state.classList.add('is-set');
        } else if (decks.length === 0) {
            // Der haeufigste Fall bei Gelegenheitsspielern: gar kein Deck
            // gespeichert. Das muss dastehen, sonst sieht ein leeres
            // Auswahlfeld nach einem Fehler aus.
            state.textContent = battleJournalText('bj.snapshotNoDecks',
                'Du hast noch keine Deckliste gespeichert. Ohne Liste zeigt das Turnierbild nur deine Deck-Symbole.');
            state.classList.remove('is-set');
        } else {
            state.textContent = battleJournalText('bj.snapshotPick',
                'Wähle die Liste, mit der du gespielt hast — sie wird kopiert und ändert sich danach nicht mehr.');
            state.classList.remove('is-set');
        }
    }

    // UI-179: das Datum eines Turniers nachtraeglich aendern. Gezeigt wird der
    // erste Turniertag; verschoben wird jedes Match um dieselbe Zahl von Tagen,
    // Uhrzeit und Reihenfolge bleiben, und Tag 2 bleibt der Tag nach Tag 1.
    function bjTagVon(ms) {
        const d = new Date(ms);
        const z = (n) => String(n).padStart(2, '0');
        return d.getFullYear() + '-' + z(d.getMonth() + 1) + '-' + z(d.getDate());
    }
    function bjErsterTag(entries) {
        const zeiten = entries.map(e => Number(e.createdAtMs)).filter(ms => ms > 0);
        return zeiten.length ? bjTagVon(Math.min(...zeiten)) : '';
    }
    function bjTageZwischen(von, nach) {
        const t = (s) => { const [j, m, d] = String(s).split('-').map(Number); return Date.UTC(j, m - 1, d); };
        const n = Math.round((t(nach) - t(von)) / 86400000);
        return Number.isFinite(n) ? n : 0;
    }
    function bjVerschiebe(ms, tage) {
        if (!(Number(ms) > 0) || !tage) return ms;
        const d = new Date(Number(ms));
        d.setDate(d.getDate() + tage);
        return d.getTime();
    }

    /* Ein vertipptes Jahr („0026“) schriebe Zeitstempel vor 1970 und liesse sich danach nicht mehr
       zurueckstellen. Erlaubt: 2016 bis Ende des naechsten Jahres. */
    function bjTagErlaubt(tag, heute) {
        const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(tag || ''));
        const jahr = m ? Number(m[1]) : 0;
        return jahr >= 2016 && jahr <= (heute || new Date()).getFullYear() + 1;
    }

    function openEditTournamentModal(tournamentName) {
        _editTournamentOrigName = tournamentName;
        const entries = journalHistoryCache.filter(e => e.tournamentName === tournamentName);
        if (entries.length === 0) return;

        const firstEntry = entries[0];
        const modal = document.getElementById('bjEditTournamentModal');
        if (!modal) return;

        populateMetaFormatSelects();
        document.getElementById('bjEditTournName').value = tournamentName || '';
        const datumFeld = document.getElementById('bjEditTournDate');
        if (datumFeld) {
            datumFeld.min = '2016-01-01';
            datumFeld.max = (new Date().getFullYear() + 1) + '-12-31';
            datumFeld.value = bjErsterTag(entries);
        }
        document.getElementById('bjEditTournMeta').value = firstEntry.meta || '';
        document.getElementById('bjEditTournType').value = firstEntry.tournamentType || '';
        document.querySelectorAll('#bjEditTournTypeGroup .bj-type-chip').forEach(c => {
            c.classList.toggle('is-selected', c.dataset.value === (firstEntry.tournamentType || ''));
        });

        // Populate deck datalist from main form's datalist
        const srcList = document.getElementById('battleJournalOwnDeckList');
        const destList = document.getElementById('bjEditTournDeckList');
        if (srcList && destList) destList.innerHTML = srcList.innerHTML;

        // Pre-fill deck from the first entry of this tournament
        const deckInput = document.getElementById('bjEditTournDeck');
        if (deckInput) deckInput.value = firstEntry.ownDeck || '';

        // Platzierung: irgendein Eintrag der Gruppe kann sie tragen, nicht
        // zwingend der erste. Aeltere Eintraege haben das Feld gar nicht.
        const placeInput = document.getElementById('bjEditTournPlacement');
        if (placeInput) {
            const withPlace = entries.find(e => e.placement);
            placeInput.value = withPlace ? withPlace.placement : '';
        }

        bjFuelleSchnappschussAuswahl(entries);

        modal.style.display = 'flex';
        if (window.HintergrundSperre) window.HintergrundSperre.sperren('turnier-bearbeiten');
    }

    function closeEditTournamentModal() {
        const modal = document.getElementById('bjEditTournamentModal');
        if (modal) modal.style.display = 'none';
        if (window.HintergrundSperre) window.HintergrundSperre.freigeben('turnier-bearbeiten');
    }

    function selectEditTournType(value) {
        const input = document.getElementById('bjEditTournType');
        if (input) input.value = value;
        document.querySelectorAll('#bjEditTournTypeGroup .bj-type-chip').forEach(c => {
            c.classList.toggle('is-selected', c.dataset.value === value);
        });
    }

    async function saveEditTournament() {
        const newName = String(document.getElementById('bjEditTournName')?.value || '').trim();
        const newMeta = String(document.getElementById('bjEditTournMeta')?.value || '').trim();
        const newType = String(document.getElementById('bjEditTournType')?.value || '').trim();
        const newDeck = String(document.getElementById('bjEditTournDeck')?.value || '').trim();
        // Leerer Text loescht die Platzierung, deshalb wird sie — anders als
        // newDeck — immer geschrieben und nicht nur, wenn sie gefuellt ist.
        const newPlacement = String(document.getElementById('bjEditTournPlacement')?.value || '')
            .trim().slice(0, 16);

        // Der Schnappschuss. Drei Faelle, und sie sind nicht dasselbe:
        //   Auswahl leer + es gab keinen  -> nichts schreiben
        //   Auswahl leer + es gab einen   -> Verknuepfung loesen (null)
        //   Auswahl gesetzt               -> neu einfrieren
        // Eine unveraenderte Auswahl friert absichtlich NEU ein: wer den
        // Dialog oeffnet und speichert, hat gerade bestaetigt, dass diese
        // Liste gilt. Das ist zugleich der "Liste aktualisieren"-Knopf,
        // ohne dass es einen zweiten Knopf braucht.
        const altGruppe = journalHistoryCache.filter(e => e.tournamentName === _editTournamentOrigName);
        // Geschrieben wird das Datum nur, wenn das Feld geaendert wurde.
        const alterTag = bjErsterTag(altGruppe);
        const neuerTag = String(document.getElementById('bjEditTournDate')?.value || '').trim();
        const tage = (alterTag && neuerTag) ? bjTageZwischen(alterTag, neuerTag) : 0;
        const alterSchnapp = bjFindeSchnappschuss(altGruppe);
        const gewaehlteId = String(document.getElementById('bjEditTournSnapshot')?.value || '').trim();
        let neuerSchnapp;                       // undefined = unveraendert lassen
        if (gewaehlteId) {
            neuerSchnapp = bjBaueSchnappschuss(gewaehlteId) || undefined;
        } else if (alterSchnapp) {
            neuerSchnapp = null;
        }
        const schnappFeld = (neuerSchnapp === undefined) ? {} : { deckSnapshot: neuerSchnapp };

        if (!newName) {
            showToast(battleJournalText('bj.editNameRequired', 'Tournament name is required.'), 'warning');
            return;
        }

        if (tage && !bjTagErlaubt(neuerTag)) {
            showToast(battleJournalText('bj.editDateInvalid', 'Please check the date.'), 'warning');
            return;
        }

        // Update local outbox entries
        const outbox = getBattleJournalOutbox();
        let outboxChanged = false;
        outbox.forEach(e => {
            if (e.tournamentName === _editTournamentOrigName) {
                e.tournamentName = newName;
                e.meta = newMeta;
                e.tournamentType = newType;
                e.placement = newPlacement;
                if (newDeck) e.ownDeck = newDeck;
                if (tage) e.createdAtMs = bjVerschiebe(e.createdAtMs, tage);
                if (neuerSchnapp !== undefined) e.deckSnapshot = neuerSchnapp;
                outboxChanged = true;
            }
        });
        if (outboxChanged) saveBattleJournalOutbox(outbox);

        // Update Firestore entries
        const user = window.auth?.currentUser;
        if (user && window.db && typeof window.db.collection === 'function') {
            try {
                const snap = await window.db
                    .collection('users').doc(user.uid)
                    .collection('battleJournal')
                    .where('tournamentName', '==', _editTournamentOrigName)
                    .get();
                if (!snap.empty) {
                    const batch = window.db.batch();
                    snap.forEach(doc => {
                        const ms = tage ? Number((doc.data() || {}).createdAtMs) : 0;
                        batch.update(doc.ref, {
                            ...(ms > 0 ? { createdAtMs: bjVerschiebe(ms, tage) } : {}),
                            tournamentName: newName,
                            meta: newMeta,
                            tournamentType: newType,
                            placement: newPlacement,
                            ...(newDeck ? { ownDeck: newDeck } : {}),
                            ...schnappFeld,
                            syncedAt: firebase.firestore.FieldValue.serverTimestamp()
                        });
                    });
                    await batch.commit();
                }
            } catch (err) {
                console.error('[Battle Journal] Failed to update tournament in Firestore', err);
                showToast(battleJournalText('bj.editError', 'Error saving changes.'), 'error');
            }
        }

        // Update local cache
        journalHistoryCache.forEach(e => {
            if (e.tournamentName === _editTournamentOrigName) {
                e.tournamentName = newName;
                e.meta = newMeta;
                e.tournamentType = newType;
                e.placement = newPlacement;
                if (newDeck) e.ownDeck = newDeck;
                if (tage) e.createdAtMs = bjVerschiebe(e.createdAtMs, tage);
                if (neuerSchnapp !== undefined) e.deckSnapshot = neuerSchnapp;
            }
        });

        closeEditTournamentModal();
        populateJournalFilters();
        renderJournalHistory();
        showToast(battleJournalText('bj.editSaved', 'Tournament updated!'), 'success');
    }

    let _editEntryId = '';

    function openEditEntryModal(entryId) {
        _editEntryId = entryId;
        const entry = journalHistoryCache.find(e => e.id === entryId);
        if (!entry) return;

        const modal = document.getElementById('bjEditEntryModal');
        if (!modal) return;

        document.getElementById('bjEditEntryOwnDeck').value = entry.ownDeck || '';
        document.getElementById('bjEditEntryOpponent').value = entry.opponentArchetype || '';
        document.getElementById('bjEditEntryResult').value = entry.result || '';
        document.getElementById('bjEditEntryTurnOrder').value = entry.turnOrder || '';
        const brickEl = document.getElementById('bjEditEntryBrick');
        if (brickEl) brickEl.checked = entry.brick || false;
        const mulliganEl = document.getElementById('bjEditEntryMulligan');
        if (mulliganEl) mulliganEl.checked = entry.mulligan || false;
        const notesEl = document.getElementById('bjEditEntryNotes');
        if (notesEl) notesEl.value = entry.notes || '';

        // Copy deck suggestions from main form datalist
        const srcList = document.getElementById('battleJournalOwnDeckList');
        const destList = document.getElementById('bjEditEntryOwnDeckList');
        if (srcList && destList) destList.innerHTML = srcList.innerHTML;

        // BO3 entries get the per-game editor; BO1 keeps the overall form.
        const overallEl = document.getElementById('bjEditEntryOverallFields');
        const gamesEl   = document.getElementById('bjEditEntryGamesContainer');
        if (entry.bestOf === 'bo3') {
            if (overallEl) overallEl.style.display = 'none';
            if (gamesEl)   gamesEl.style.display = '';
            // Legacy BO3 entries (schemaVersion < 6) only have match-level
            // brick / mulligan / notes — no per-game data. Pre-fill game 1
            // with that info so the user can see and edit it without
            // losing context.
            const seedGames = (entry.bo3Games || []).map(g => ({ ...(g || {}) }));
            const hasPerGameData = seedGames.some(g => g && (g.brick || g.mulligan || (g.notes && String(g.notes).trim())));
            if (!hasPerGameData && (entry.brick || entry.mulligan || (entry.notes && String(entry.notes).trim()))) {
                if (!seedGames[0]) seedGames[0] = {};
                if (entry.brick    && seedGames[0].brick    === undefined) seedGames[0].brick = true;
                if (entry.mulligan && seedGames[0].mulligan === undefined) seedGames[0].mulligan = true;
                if (entry.notes    && !seedGames[0].notes)                 seedGames[0].notes = entry.notes;
            }
            _renderEditBo3Games(seedGames);
        } else {
            if (overallEl) overallEl.style.display = '';
            if (gamesEl) {
                gamesEl.style.display = 'none';
                gamesEl.innerHTML = '';
            }
        }

        modal.style.display = 'flex';
        if (window.HintergrundSperre) window.HintergrundSperre.sperren('journal-eintrag');
    }

    // Builds the per-game editor (turn / result / brick / notes for each
    // of the 3 BO3 games) inside the edit modal. Pre-fills from the saved
    // entry so legacy entries that only have {turnOrder, result} still
    // render — the brick + notes inputs just start empty.
    function _renderEditBo3Games(savedGames) {
        const wrap = document.getElementById('bjEditEntryGamesContainer');
        if (!wrap) return;
        const games = Array.isArray(savedGames) ? savedGames : [];
        const firstLabel  = battleJournalText('bj.first', 'First');
        const secondLabel = battleJournalText('bj.second', 'Second');
        const brickTitle    = battleJournalText('bj.brickToggleTitle', 'Brick (Pech-Spiel)');
        const mulliganTitle = battleJournalText('bj.mulliganToggleTitle', 'Mulligan in diesem Game');
        const notesPh       = battleJournalText('bj.gameNotesPlaceholder', 'Notiz zu diesem Game...');

        let html = '';
        for (let i = 1; i <= 3; i++) {
            const g = games[i - 1] || {};
            const turn = String(g.turnOrder || '');
            const res  = String(g.result || '');
            const brick = !!g.brick;
            const mulligan = !!g.mulligan;
            const notes = String(g.notes || '');
            const sel = (a, b) => a === b ? ' is-selected' : '';
            html += `
                <div class="battle-journal-game-row bj-edit-game-row">
                    <span class="battle-journal-bo3-game">Game ${i}</span>
                    <input type="hidden" id="bjEditGame${i}Turn"     value="${escapeHtml(turn)}">
                    <input type="hidden" id="bjEditGame${i}Result"   value="${escapeHtml(res)}">
                    <input type="hidden" id="bjEditGame${i}Brick"    value="${brick ? '1' : ''}">
                    <input type="hidden" id="bjEditGame${i}Mulligan" value="${mulligan ? '1' : ''}">
                    <div class="battle-journal-game-btns">
                        <div class="battle-journal-choice-group">
                            <button type="button" class="battle-journal-choice${sel(turn,'first')}"  data-edit-game="${i}" data-edit-field="Turn"   data-edit-value="first"  onclick="setEditGameChoice(${i},'turn','first')">${escapeHtml(firstLabel)}</button>
                            <button type="button" class="battle-journal-choice${sel(turn,'second')}" data-edit-game="${i}" data-edit-field="Turn"   data-edit-value="second" onclick="setEditGameChoice(${i},'turn','second')">${escapeHtml(secondLabel)}</button>
                        </div>
                        <div class="battle-journal-choice-group battle-journal-choice-group-result">
                            <button type="button" class="battle-journal-choice battle-journal-choice-win${sel(res,'win')}"   data-edit-game="${i}" data-edit-field="Result" data-edit-value="win"  onclick="setEditGameChoice(${i},'result','win')">W</button>
                            <button type="button" class="battle-journal-choice battle-journal-choice-loss${sel(res,'loss')}" data-edit-game="${i}" data-edit-field="Result" data-edit-value="loss" onclick="setEditGameChoice(${i},'result','loss')">L</button>
                            <button type="button" class="battle-journal-choice battle-journal-choice-tie${sel(res,'tie')}"   data-edit-game="${i}" data-edit-field="Result" data-edit-value="tie"  onclick="setEditGameChoice(${i},'result','tie')">T</button>
                        </div>
                    </div>
                    <div class="battle-journal-game-extras">
                        <button type="button" class="bj-game-brick-btn${brick ? ' is-active' : ''}"       id="bjEditGame${i}BrickBtn"    onclick="setEditGameChoice(${i},'brick','1')"    title="${escapeHtml(brickTitle)}"    aria-label="${escapeHtml(brickTitle)}">🧱</button>
                        <button type="button" class="bj-game-mulligan-btn${mulligan ? ' is-active' : ''}" id="bjEditGame${i}MulliganBtn" onclick="setEditGameChoice(${i},'mulligan','1')" title="${escapeHtml(mulliganTitle)}" aria-label="${escapeHtml(mulliganTitle)}">🔄</button>
                        <input type="text" id="bjEditGame${i}Notes" class="bj-game-notes-input" maxlength="200" placeholder="${escapeHtml(notesPh)}" value="${escapeHtml(notes)}">
                    </div>
                </div>`;
        }
        wrap.innerHTML = html;
    }

    function setEditGameChoice(gameNum, type, _value) {
        if (type === 'brick' || type === 'mulligan') {
            const fieldName = type === 'brick' ? 'Brick' : 'Mulligan';
            const hidden = document.getElementById(`bjEditGame${gameNum}${fieldName}`);
            const btn = document.getElementById(`bjEditGame${gameNum}${fieldName}Btn`);
            if (!hidden) return;
            const newVal = hidden.value === '1' ? '' : '1';
            hidden.value = newVal;
            if (btn) btn.classList.toggle('is-active', newVal === '1');
            return;
        }
        const fieldSuffix = type === 'turn' ? 'Turn' : 'Result';
        const hidden = document.getElementById(`bjEditGame${gameNum}${fieldSuffix}`);
        if (!hidden) return;
        const newVal = hidden.value === _value ? '' : _value;
        hidden.value = newVal;
        document.querySelectorAll(`[data-edit-game="${gameNum}"][data-edit-field="${fieldSuffix}"]`).forEach(btn => {
            btn.classList.toggle('is-selected', btn.dataset.editValue === newVal);
        });
    }

    function _readEditBo3Games() {
        const games = [];
        for (let i = 1; i <= 3; i++) {
            const turn = String(document.getElementById(`bjEditGame${i}Turn`)?.value || '').trim();
            const res  = String(document.getElementById(`bjEditGame${i}Result`)?.value || '').trim();
            const brick = (document.getElementById(`bjEditGame${i}Brick`)?.value || '') === '1';
            const mulligan = (document.getElementById(`bjEditGame${i}Mulligan`)?.value || '') === '1';
            const notes = String(document.getElementById(`bjEditGame${i}Notes`)?.value || '').trim();
            games.push({ turnOrder: turn, result: res, brick, mulligan, notes });
        }
        return games;
    }

    function closeEditEntryModal() {
        const modal = document.getElementById('bjEditEntryModal');
        if (modal) modal.style.display = 'none';
        if (window.HintergrundSperre) window.HintergrundSperre.freigeben('journal-eintrag');
    }

    async function saveEditEntry() {
        const cached = journalHistoryCache.find(e => e.id === _editEntryId);
        const isBo3  = cached && cached.bestOf === 'bo3';

        const newOwnDeck  = String(document.getElementById('bjEditEntryOwnDeck')?.value || '').trim();
        const newOpponent = String(document.getElementById('bjEditEntryOpponent')?.value || '').trim();

        const bearbeitetesErgebnis = String(document.getElementById('bjEditEntryResult')?.value || '').trim();
        const bleibtNoShow = !isBo3 && bearbeitetesErgebnis === NO_SHOW;
        if (!newOwnDeck || (!newOpponent && !bleibtNoShow)) {
            showToast(battleJournalText('bj.editDeckRequired', 'Deck and opponent are required.'), 'warning');
            return;
        }

        let updatePayload;
        if (isBo3) {
            const games = _readEditBo3Games();
            const derived = deriveOverallResult(games);
            // TS-10: unveraenderte Games behalten das gespeicherte Ergebnis
            // (aufgegebenes Match, vereinbartes Tie).
            if (cached.result && spieleKennung(cached.bo3Games) === spieleKennung(games)) derived.result = cached.result;
            const matchBrick    = games.some(g => g && g.brick);
            const matchMulligan = games.some(g => g && g.mulligan);
            const matchNotes = games
                .map((g, i) => g && g.notes ? `G${i + 1}: ${g.notes}` : '')
                .filter(Boolean)
                .join(' | ');
            updatePayload = {
                ownDeck: newOwnDeck,
                opponentArchetype: newOpponent,
                bo3Games: games,
                result: derived.result,
                turnOrder: derived.turnOrder,
                brick: matchBrick,
                mulligan: matchMulligan,
                notes: matchNotes,
                // Mitziehen, nicht stehen lassen: ein Eintrag mit
                // deckSnapshot traegt Fassung 7. Beim Bearbeiten eine 6
                // zurueckzuschreiben wuerde ihn aelter aussehen lassen,
                // als er ist.
                schemaVersion: 7
            };
        } else {
            updatePayload = {
                ownDeck: newOwnDeck,
                opponentArchetype: newOpponent,
                result: String(document.getElementById('bjEditEntryResult')?.value || '').trim(),
                turnOrder: String(document.getElementById('bjEditEntryTurnOrder')?.value || '').trim(),
                brick: document.getElementById('bjEditEntryBrick')?.checked || false,
                mulligan: document.getElementById('bjEditEntryMulligan')?.checked || false,
                notes: String(document.getElementById('bjEditEntryNotes')?.value || '').trim()
            };
        }

        // Update local outbox
        const outbox = getBattleJournalOutbox();
        let outboxChanged = false;
        outbox.forEach(e => {
            if (e.id === _editEntryId) {
                Object.assign(e, updatePayload);
                outboxChanged = true;
            }
        });
        if (outboxChanged) saveBattleJournalOutbox(outbox);

        // Update Firestore
        const user = window.auth?.currentUser;
        if (user && window.db && typeof window.db.collection === 'function') {
            try {
                const docRef = window.db
                    .collection('users').doc(user.uid)
                    .collection('battleJournal').doc(_editEntryId);
                const doc = await docRef.get();
                if (doc.exists) {
                    await docRef.update({
                        ...updatePayload,
                        syncedAt: firebase.firestore.FieldValue.serverTimestamp()
                    });
                }
            } catch (err) {
                console.error('[Battle Journal] Failed to update entry in Firestore', err);
                showToast(battleJournalText('bj.editError', 'Error saving changes.'), 'error');
            }
        }

        // Update local cache
        if (cached) Object.assign(cached, updatePayload);

        closeEditEntryModal();
        renderJournalHistory();
        showToast(battleJournalText('bj.editEntrySaved', 'Match updated!'), 'success');
    }

    async function toggleBrickEntry(entryId) {
        const cached = journalHistoryCache.find(e => e.id === entryId);
        if (!cached) return;
        const newBrick = !cached.brick;

        // Update outbox if pending
        const outbox = getBattleJournalOutbox();
        let outboxChanged = false;
        outbox.forEach(e => { if (e.id === entryId) { e.brick = newBrick; outboxChanged = true; } });
        if (outboxChanged) saveBattleJournalOutbox(outbox);

        // Update Firestore if synced
        const user = window.auth?.currentUser;
        if (!outboxChanged && user && window.db && typeof window.db.collection === 'function') {
            try {
                const docRef = window.db.collection('users').doc(user.uid).collection('battleJournal').doc(entryId);
                await docRef.update({ brick: newBrick, syncedAt: firebase.firestore.FieldValue.serverTimestamp() });
            } catch (err) {
                console.error('[Battle Journal] toggleBrickEntry Firestore error', err);
            }
        }

        // Update cache
        cached.brick = newBrick;
        renderJournalHistory();
        showToast(newBrick ? battleJournalText('bj.toastBrickMarked','🧱 Marked as brick') : battleJournalText('bj.toastBrickRemoved','Brick flag removed'), 'success');
    }

    async function deleteJournalEntry(entryId) {
        // UI-83: die Rueckfrage nennt den Eintrag (eigenes Deck gegen Gegner).
        const _eintrag = (Array.isArray(journalHistoryCache) && journalHistoryCache.find(e => e && e.id === entryId)) || {};
        const _eintragName = (_eintrag.ownDeck || '—') + ' vs ' + (_eintrag.opponentArchetype || '—');
        const _frage = battleJournalText('bj.deleteEntryConfirm', 'Delete the match {name}?').replace('{name}', _eintragName);
        if (!(await (window.zeigeBestaetigung ? window.zeigeBestaetigung({ text: _frage, gefaehrlich: true }) : confirm(_frage)))) return;

        // Remove from outbox
        const outbox = getBattleJournalOutbox().filter(e => e.id !== entryId);
        saveBattleJournalOutbox(outbox);

        // Remove from Firestore
        const user = window.auth?.currentUser;
        if (user && window.db && typeof window.db.collection === 'function') {
            try {
                await window.db
                    .collection('users').doc(user.uid)
                    .collection('battleJournal').doc(entryId)
                    .delete();
            } catch (err) {
                console.error('[Battle Journal] Failed to delete entry from Firestore', err);
            }
        }

        journalHistoryCache = journalHistoryCache.filter(e => e.id !== entryId);
        populateJournalFilters();
        renderJournalHistory();
        renderBattleJournalSummary();
        showToast(battleJournalText('bj.entryDeleted', 'Entry deleted.'), 'success');
    }

    window.openBattleJournalSheet = openBattleJournalSheet;
    window.closeBattleJournalSheet = closeBattleJournalSheet;
    window.submitBattleJournalEntry = submitBattleJournalEntry;
    window.setBattleJournalChoice = setBattleJournalChoice;
    window.toggleNoShow = toggleNoShow;
    window.setGameChoice = setGameChoice;
    window.onGameNotesInput = onGameNotesInput;
    window.setEditGameChoice = setEditGameChoice;
    window.bjShowAutocomplete = bjShowAutocomplete;
    window.bjHideAutocomplete = bjHideAutocomplete;
    window.bjSelectAutocomplete = bjSelectAutocomplete;
    window.clearBattleJournalDraft = clearBattleJournalDraft;
    window.flushBattleJournalOutbox = flushBattleJournalOutbox;
    window.renderBattleJournalSummary = renderBattleJournalSummary;
    window.toggleBattleJournalTheme = toggleBattleJournalTheme;
    window.applyLastTournament = applyLastTournament;
    window.renderJournalHistory = renderJournalHistory;
    window.openJournalHistoryTab = openJournalHistoryTab;
    window._bjSetCache = function(entries) { journalHistoryCache = _migrateTypeValues(entries); };
    window._bjGetCache = function() { return journalHistoryCache; };

    /**
     * Genau die Eintraege, aus denen die Kopfzeile eines Turnierblocks
     * gerechnet wurde.
     *
     * Die Kopfzeile entsteht aus der GEFILTERTEN Liste, gruppiert nach
     * Meta UND Turniername. Das Teilen-Bild filterte bis zum 20.08.2026
     * nur nach dem Turniernamen und ueber den ungefilterten Bestand —
     * gemessen: Kopfzeile 2-1-1 (50 %), Bild 2-3-1 (33 %), 17 Punkte und
     * zwei Matches Unterschied. Der Meta-Schluessel lag an der Stelle
     * bereits vor, er wurde nur nicht mitgegeben.
     *
     * Ein Bild, das etwas anderes behauptet als die Zeile, neben der sein
     * Knopf steht, ist schlimmer als kein Bild: es verlaesst die Seite.
     */
    function journalGruppe(tournamentName, metaKey) {
        var liste = journalHistoryCache || [];
        var el = function (id) { var e = document.getElementById(id); return e ? e.value : ''; };
        var fTournament = el('journalFilterTournament');
        var fResult     = el('journalFilterResult');
        var fMeta       = el('journalFilterMeta');
        var fType       = el('journalFilterType');
        if (fTournament) liste = liste.filter(function (e) { return e.tournamentName === fTournament; });
        if (fResult)     liste = liste.filter(function (e) { return e.result === fResult; });
        if (fMeta)       liste = liste.filter(function (e) { return (e.meta || '') === fMeta; });
        if (fType)       liste = liste.filter(function (e) { return (e.tournamentType || '') === fType; });
        liste = liste.filter(function (e) {
            return String(e.tournamentName || '') === String(tournamentName || '');
        });
        if (metaKey != null) {
            liste = liste.filter(function (e) { return String(e.meta || '') === String(metaKey); });
        }
        return liste;
    }
    window._bjGetGroup = journalGruppe;
    window._bjNoShow = { NO_SHOW, istNoShow, alsSiegGewertet, nurGespielte, deriveOverallResult,
        noShowAn, toggleNoShow, getBattleJournalFormValues, validateBattleJournalEntry };
    window.copyJournalEntry = copyJournalEntry;
    window.copyAllJournalEntries = copyAllJournalEntries;
    window.clearAllJournalEntries = clearAllJournalEntries;
    window.selectJournalType = selectJournalType;
    /* ── Das Drei-Punkte-Menue der Turnierzeile ────────────────────
     * Kein Bibliotheks-Popover: ein verstecktes div, das beim Klick
     * sichtbar wird, und ein Dokumentklick schliesst es wieder. Mehr
     * braucht eine Liste mit vier Eintraegen nicht. */
    function bjSchliesseAlleMenues(ausser) {
        document.querySelectorAll('.bj-tournament-menu').forEach(m => {
            if (m === ausser) return;
            m.hidden = true;
            const knopf = m.parentElement && m.parentElement.querySelector('.bj-tournament-more-btn');
            if (knopf) knopf.setAttribute('aria-expanded', 'false');
        });
    }

    function bjToggleTournamentMenu(btn) {
        const menu = btn.parentElement && btn.parentElement.querySelector('.bj-tournament-menu');
        if (!menu) return;
        const offen = !menu.hidden;
        bjSchliesseAlleMenues(menu);
        menu.hidden = offen;
        btn.setAttribute('aria-expanded', offen ? 'false' : 'true');
    }

    /** Erst zumachen, dann handeln — sonst liegt das Menue ueber dem
     *  Bild, das gerade aufgeht. */
    function bjMenuAction(btn, fn) {
        bjSchliesseAlleMenues(null);
        try { fn(); } catch (e) { console.error('[Battle Journal] Menuaktion fehlgeschlagen', e); }
    }

    document.addEventListener('click', function (ev) {
        if (ev.target && ev.target.closest && ev.target.closest('.bj-tournament-more')) return;
        bjSchliesseAlleMenues(null);
    });

    window.bjToggleTournamentMenu = bjToggleTournamentMenu;
    window.bjMenuAction = bjMenuAction;

    /* Das Turnierposter im Hochformat. Liegt wie das quadratische Bild in
     * js/ds-share.js — hier steht nur der Aufruf. */
    window.shareTournamentPost = function (tournamentName, metaKey, ohneDeckliste) {
        if (!window.DsShare || typeof window.DsShare.sharePostCard !== 'function') {
            showToast(battleJournalText('bj.shareCardMissing',
                'Das Bildmodul ist nicht geladen. Seite neu laden.'), 'warning');
            return;
        }
        window.DsShare.sharePostCard(tournamentName,
            { metaKey: metaKey, ohneDeckliste: !!ohneDeckliste });
    };

    window.shareTournamentSummary = shareTournamentSummary;

    /* ── DAS TURNIER AUF DER POST-SEITE (25.09.2026) ────────────────
     *
     * BESTELLT: „und gleiches gilt fuer den Battle Journal, moechte ich
     * auch ueber Posts in meinem Design haben."
     *
     * Das Hochformat-Poster bleibt, wie es ist. Hier geht derselbe
     * Inhalt an posts/index.html, wo Ueberschrift, Text und Hashtags
     * noch zu aendern sind. Eingesammelt wird er von der Funktion, die
     * auch das Poster fuellt — collectTournamentSpec() in js/ds-share.js:
     * zwei Sammler haetten zwei Bilanzen ergeben, und genau das war am
     * 11.09.2026 schon einmal ein Befund (2-1-1 gegen 2-3-1). */
    /* Aus einem Turnierspiegel wird, was das Bild braucht — an EINER
     * Stelle, damit das uebergebene Stueck und die Auswahlliste nicht
     * auseinanderlaufen koennen. */
    function bjUebergabeDaten(spec) {
        var U = window.DsPostUebergabe;
        var karten = (spec.deckSnapshot && spec.deckSnapshot.cards) || null;
        return {
            titel: spec.tournament,
            format: spec.format || '',
            art: spec.type || '',
            datum: spec.date || '',
            platz: spec.place || null,
            bilanz: spec.record || null,
            quote: (typeof spec.winRate === 'number' && isFinite(spec.winRate))
                ? spec.winRate : null,
            deck: spec.deck || '',
            /* Die eingefrorene Liste des Turniers — dieselbe, die das
             * Poster zeichnet. Ohne sie waere der Post auf der anderen
             * Seite ein anderes Deck. */
            karten: karten,
            bilder: (U && typeof U.bildAdressen === 'function')
                ? U.bildAdressen(karten || {}) : {},
            runden: spec.rounds || []
        };
    }

    /* ALLE TURNIERE DES JOURNALS (26.09.2026).
     *
     * BESTELLT: „dann brauchen wir als naechstes einen Main-Filter
     * Battle Journal, und da kann ich dann einfach das entsprechende
     * Turnier auswaehlen, was ich nutzen will."
     *
     * DIE FILTER DES JOURNALS GELTEN MIT. journalGruppe() liest die vier
     * Auswahlfelder ueber der Liste; wer sie umgeht, uebergibt zu einem
     * Turniernamen eine andere Bilanz als die Zeile, neben der der Knopf
     * steht — genau der Befund vom 11.09.2026 (2-1-1 gegen 2-3-1).
     * Deshalb wird JEDES Paar (Name, Meta) vorher durch dieselbe
     * Gruppierung geschickt, und ein leeres Paar wird uebersprungen.
     * Sonst faellt collectTournamentSpec auf den ungefilterten Bestand
     * zurueck und liefert dieselbe falsche Bilanz durch die Hintertuer.
     *
     * Reihenfolge: das jüngste zuerst — gekuerzt wird von hinten. */
    function bjAlleTurniere(teile) {
        var cache = journalHistoryCache || [];
        var paare = {};
        cache.forEach(function (e) {
            var n = String(e.tournamentName || '');
            if (!n) return;
            var m = String(e.meta || '');
            var k = n + '\u0000' + m;
            var ms = e.createdAtMs || 0;
            if (!paare[k] || paare[k].ms < ms) paare[k] = { name: n, meta: m, ms: ms };
        });
        var reihe = Object.keys(paare).map(function (k) { return paare[k]; })
            .sort(function (a, b) { return b.ms - a.ms; });
        var namen = {};
        reihe.forEach(function (p) { namen[p.name] = (namen[p.name] || 0) + 1; });
        return reihe
            .map(function (p) {
                if (!journalGruppe(p.name, p.meta).length) return null;
                var sp = null;
                try { sp = teile.collectTournamentSpec(p.name, { metaKey: p.meta }); }
                catch (e) { sp = null; }
                if (!sp) return null;
                var d = bjUebergabeDaten(sp);
                /* ZWEI TURNIERE KOENNEN GLEICH HEISSEN (Pruefagent,
                 * 26.09.2026). „League Cup Mainz" gibt es in jedem
                 * Format. Im Waehler drueben stuenden dann zwei
                 * ununterscheidbare Eintraege — oder einer fiele weg,
                 * weil die Entdopplung ueber den Titel geht. Das Meta
                 * haengt deshalb dran, aber nur wo es gebraucht wird. */
                var mehrfach = namen[p.name] > 1;
                return {
                    titel: sp.tournament + ((mehrfach && p.meta)
                        ? ' (' + p.meta + ')' : ''),
                    daten: d
                };
            })
            .filter(Boolean);
    }

    window.postTournamentAufPostSeite = function (tournamentName, metaKey) {
        var U = window.DsPostUebergabe;
        var teile = window.DsShare && window.DsShare._internals;
        if (!U || typeof U.oeffnen !== 'function'
            || !teile || typeof teile.collectTournamentSpec !== 'function') {
            showToast(battleJournalText('bj.shareCardMissing',
                'Das Bildmodul ist nicht geladen. Seite neu laden.'), 'warning');
            return;
        }
        var spec = null;
        try { spec = teile.collectTournamentSpec(tournamentName, { metaKey: metaKey }); }
        catch (e) { spec = null; }
        if (!spec) {
            showToast(battleJournalText('bj.postSeiteLeer',
                'Fuer dieses Turnier fehlen die Daten.'), 'warning');
            return;
        }
        /* Das angeklickte Turnier zuerst, die anderen dahinter — und
         * keines zweimal. */
        var liste = [{ titel: spec.tournament, daten: bjUebergabeDaten(spec) }];
        try {
            bjAlleTurniere(teile).forEach(function (e) {
                if (e.titel !== spec.tournament) liste.push(e);
            });
        } catch (e) { /* dann eben nur das angeklickte */ }
        var erg = (typeof U.oeffnenMitBestand === 'function')
            ? U.oeffnenMitBestand('turnier', spec.tournament,
                                  bjUebergabeDaten(spec), liste)
            : U.oeffnen('turnier', spec.tournament, bjUebergabeDaten(spec));
        if (!erg.ok) {
            showToast(battleJournalText('bj.postSeiteFehler',
                'Die Uebergabe hat nicht geklappt.') + ' (' + erg.grund + ')', 'error');
            return;
        }
        if (!erg.fenster) {
            showToast(battleJournalText('bj.postSeiteHand',
                'Turnier uebergeben. Post-Seite von Hand oeffnen:') + ' ' + erg.adresse,
                'info', 8000);
        }
    };

    // Das quadratische Ergebnisbild lebt in js/ds-share.js — hier steht
    // nur die Bruecke, damit der Knopf im Turnierkopf einen Namen zum
    // Rufen hat und ein fehlendes Modul nicht als toter Knopf endet.
    window.shareTournamentCard = function (tournamentName, metaKey) {
        if (!window.DsShare || typeof window.DsShare.shareResultCard !== 'function') {
            showToast(battleJournalText('bj.shareCardMissing',
                'Image module not loaded — reload the page.'), 'warning');
            return;
        }
        window.DsShare.shareResultCard(tournamentName, { metaKey: metaKey });
    };
    window.toggleMatchupStats = toggleMatchupStats;
    window.openMatchupAnalysisModal = openMatchupAnalysisModal;
    window.closeMatchupAnalysisModal = closeMatchupAnalysisModal;
    window.renderMatchupAnalysis = renderMatchupAnalysis;
    window.toggleMATypeChip = toggleMATypeChip;
    window.openEditTournamentModal = openEditTournamentModal;
    window.closeEditTournamentModal = closeEditTournamentModal;
    window.selectEditTournType = selectEditTournType;
    window.saveEditTournament = saveEditTournament;
    window.openEditEntryModal = openEditEntryModal;
    window.closeEditEntryModal = closeEditEntryModal;
    window.saveEditEntry = saveEditEntry;
    window.toggleBrickEntry = toggleBrickEntry;
    window.deleteJournalEntry = deleteJournalEntry;
    window.continueJournalTournament = continueJournalTournament;
    window._bjFolgerunde = _folgerunde;
    window.bjQuote = bjQuote;

    /**
     * Returns per-opponent win rates from journal entries for a given own-deck name.
     * Used by Meta Call to pre-populate win-rate overrides.
     * @param {string} ownDeck - Deck name to filter by (case-insensitive, partial match allowed)
     * @param {number} [minGames=3] - Minimum games required to include an opponent
     * @returns {{ [opponentArchetype: string]: { wins, losses, ties, total, winRate } }}
     */
    function getBattleJournalWinRates(ownDeck, minGames, options) {
        minGames = minGames || 1;
        const excludeBricks = (options && options.excludeBricks) || false;
        // Strict-but-apostrophe-robust match: the journal entry's ownDeck
        // must equal the selected deck after normalizing out whitespace,
        // hyphens and every common apostrophe variant. Prior loose
        // startsWith match leaked data between similar names; a pure
        // lowercase+trim match missed legitimate hits when the journal
        // had "N's Zoroark" (U+0027) but the UI selected "N's Zoroark"
        // (U+2019) from the online share list.
        function _normDeck(s) {
            return String(s || '').toLowerCase()
                .replace(/[\s\-\u0027\u2018\u2019\u201B\u0060\u00B4\u02BC]/g, '');
        }
        const normOwn = _normDeck(ownDeck);
        if (!normOwn) return {};
        /* UI-62 (02.10.2026): Journal-Zeilen tragen oft einen Zusatz, den
           der Spieler selbst getippt hat — „Mega Excadrill Frankfurt" fuer
           das Archetyp-Deck „Mega Excadrill". Mit der strengen Gleichheit
           oben fiel jede solche Partie aus der Meta-Call-Rechnung. Der
           Zusatz wird nur geduldet, wenn (1) der Archetypname am WORTANFANG
           steht und (2) die Zeile nicht zu einem anderen, laengeren
           bekannten Archetyp gehoert („Dragapult" darf nicht
           „Dragapult Dusknoir" einsammeln). Ohne Liste bekannter Decks
           bleibt es bei der strengen Gleichheit. */
        function _woerter(s) {
            return String(s || '').toLowerCase()
                .replace(/[\u0027\u2018\u2019\u201B\u0060\u00B4\u02BC\-]/g, '')
                .split(/\s+/).filter(Boolean);
        }
        var bekannteWorte = ((options && options.bekannteDecks) || []).map(_woerter)
            .filter(function(w) { return w.length > 0; });
        var ownWorte = _woerter(ownDeck);
        function _beginntMit(worte, praefix) {
            if (worte.length < praefix.length) return false;
            for (var i = 0; i < praefix.length; i++) if (worte[i] !== praefix[i]) return false;
            return true;
        }
        function _gehoertZuEigenemDeck(entryDeck) {
            if (_normDeck(entryDeck) === normOwn) return true;
            if (!bekannteWorte.length) return false;
            var ew = _woerter(entryDeck);
            if (ew.length <= ownWorte.length || !_beginntMit(ew, ownWorte)) return false;
            for (var k = 0; k < bekannteWorte.length; k++) {
                var kw = bekannteWorte[k];
                if (kw.length > ownWorte.length && _beginntMit(ew, kw)) return false;
            }
            return true;
        }
        const JZ = (typeof window !== 'undefined') ? window.JournalZuordnung : null;
        const zuordnen = !!(JZ && options && options.gegnerZuordnen);
        function _kartenNamen(snap) {
            const map = (typeof window !== 'undefined' && window.cardsBySetNumberMap) || {};
            const raus = {};
            Object.keys((snap && snap.cards) || {}).forEach(function(k) {
                const c = map[k];
                if (!c || !c.name) return;
                const g = JZ.norm(String(c.name).replace(/\s+(ex|EX|V|VSTAR|VMAX|GX)$/, ''));
                raus[g] = (raus[g] || 0) + (Number(snap.cards[k]) || 0);
            });
            return raus;
        }
        function _gehoertPerSchnappschuss(e) {
            if (!JZ || !e || !e.deckSnapshot) return false;
            return JZ.gehoertZuEigenem({ ownDeck: '', deckSnapshot: e.deckSnapshot }, ownDeck,
                (options && options.bekannteDecks) || [], _kartenNamen).ja;
        }
        const all = Array.isArray(journalHistoryCache) ? journalHistoryCache : [];
        const matchups = {};
        all.forEach(function(e) {
            if (!e || !e.opponentArchetype) return;
            if (excludeBricks && e.brick) return;
            // Ein No-Show sagt nichts ueber das Matchup — er wurde nicht
            // gespielt. Ohne diese Zeile landet er unten im `else` und
            // zaehlt als Unentschieden.
            if (istNoShow(e)) return;
            if (!_gehoertZuEigenemDeck(e.ownDeck) && !_gehoertPerSchnappschuss(e)) return;
            let opp = e.opponentArchetype;
            if (zuordnen) {
                /* FE-20: Gegnernamen nur bei SICHERER Zuordnung zusammenfuehren;
                   der Rest bleibt unter seinem eigenen Namen (und erscheint in der
                   Liste „nicht zugeordnet"). */
                const z = JZ.ordneZu(opp, options.bekannteDecks, options.manuell);
                if (z.deck) opp = z.deck;
            }
            if (!matchups[opp]) matchups[opp] = { wins: 0, losses: 0, ties: 0, total: 0 };
            matchups[opp].total++;
            if (e.result === 'win')       matchups[opp].wins++;
            else if (e.result === 'loss') matchups[opp].losses++;
            else                          matchups[opp].ties++;
        });
        const result = {};
        Object.keys(matchups).forEach(function(opp) {
            var m = matchups[opp];
            if (m.total >= minGames) {
                result[opp] = {
                    wins: m.wins, losses: m.losses, ties: m.ties, total: m.total,
                    // DA-47: S / (S + N); nur Unentschieden -> null.
                    winRate: bjQuote(m.wins, m.losses),
                };
            }
        });
        return result;
    }
    window.getBattleJournalWinRates = getBattleJournalWinRates;
    /** FE-20: Gegnernamen des Journals, die keinem bekannten Deck sicher zugeordnet
     *  werden koennen. @returns {Array<{name,total,art}>} absteigend nach Partien. */
    function getBattleJournalUnzugeordnet(options) {
        const JZ = window.JournalZuordnung;
        if (!JZ) return [];
        const bekannte = (options && options.bekannteDecks) || [];
        const all = Array.isArray(journalHistoryCache) ? journalHistoryCache : [];
        const zaehl = {};
        all.forEach(function(e) {
            if (!e || !e.opponentArchetype || istNoShow(e)) return;
            if (options && options.excludeBricks && e.brick) return;
            const z = JZ.ordneZu(e.opponentArchetype, bekannte, options && options.manuell);
            if (z.deck) return;
            const k = JZ.norm(e.opponentArchetype);
            if (!zaehl[k]) zaehl[k] = { name: String(e.opponentArchetype), total: 0, art: z.art };
            zaehl[k].total++;
        });
        return Object.keys(zaehl).map(function(k) { return zaehl[k]; })
            .sort(function(x, y) { return y.total - x.total || x.name.localeCompare(y.name); });
    }
    window.getBattleJournalUnzugeordnet = getBattleJournalUnzugeordnet;

    if (document.readyState === 'loading') {
        document.addEventListener('DOMContentLoaded', initBattleJournal, { once: true });
    } else {
        initBattleJournal();
    }
})();