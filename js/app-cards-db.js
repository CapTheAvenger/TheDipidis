// app-cards-db.js — extracted from app.js
// Part of Hausi's Pokemon TCG Analysis

        function renderDeckAnalysisTable(data, container, countElementId, summaryElementId) {
            if (!container || !data || data.length === 0) return;

            const headers = Object.keys(data[0]);
            let html = '<table><thead><tr>';
            headers.forEach(header => {
                html += `<th>${header}</th>`;
            });
            html += '</tr></thead><tbody>';

            data.forEach(row => {
                html += '<tr>';
                headers.forEach(header => {
                    html += `<td>${row[header]}</td>`;
                });
                html += '</tr>';
            });

            html += '</tbody></table>';
            container.innerHTML = html;

            const countEl = document.getElementById(countElementId);
            const summaryEl = document.getElementById(summaryElementId);
            if (countEl && summaryEl) {
                countEl.textContent = `${data.length} ${t('deck.cards')}`;
                summaryEl.textContent = `/ ${data.length} Total`;
            }
        }
        
        // Load Cards
        let allCards = [];
        // Card Database Variables
        let allCardsData = [];
        let filteredCardsData = [];

        /* UI-165 (Hausi, 24.11.2026): Sammlung je Fassung — Normal und
         * Reverse Holo. Ob eine Karte eine Reverse hat, steht in den Daten
         * (`eur_price_reverse`, Cardmarket-Feld `trend-holo`), nicht in einer
         * Seltenheitsregel: gemessen DLR 93 von 141, alle im Hauptset.
         * Die Ansicht (Normal | ✦ Reverse) bestimmt, welche Zahl − + aendert
         * und welcher Preis auf der Kachel steht; beide Zahlen stehen immer
         * auf der Kachel. Der Besitzfilter zaehlt nach der Ansicht. */
        const SAMMLUNG_ANSICHT_KEY = 'cardDbSammlungAnsicht';
        const BESITZ_FILTER_KEY = 'cardDbBesitzFilter';
        const BESITZ_FILTER = ['alle', 'besitz', 'fehlt', 'wunsch', 'tausch'];
        let sammlungAnsicht = 'normal';
        let besitzFilter = 'alle';
        try {
            if (localStorage.getItem(SAMMLUNG_ANSICHT_KEY) === 'reverse') sammlungAnsicht = 'reverse';
            const _bf = localStorage.getItem(BESITZ_FILTER_KEY);
            if (BESITZ_FILTER.indexOf(_bf) !== -1) besitzFilter = _bf;
        } catch (_e) { /* ohne Speicher: Vorgabe */ }

        function reversePreisZahl(card) {
            const roh = String((card && card.eur_price_reverse) || '').replace(/[^\d,.-]/g, '').replace(',', '.');
            const n = parseFloat(roh);
            return isFinite(n) && n > 0 ? n : 0;
        }
        function kartenHatReverse(card) {
            return reversePreisZahl(card) > 0;
        }
        function sammlungKartenId(card) {
            return `${card.name}|${card.set}|${card.number}`;
        }
        /* Reine Regel, ausgefuehrt in tests/unit/test-ui165-sammlung-reverse.js.
         * listen = { normal: Map, reverse: Map, wunsch: Set, tausch: Set } */
        function besitzFilterPasst(card, filter, ansicht, listen) {
            if (!filter || filter === 'alle') return true;
            const id = sammlungKartenId(card);
            const l = listen || {};
            if (filter === 'wunsch') return !!(l.wunsch && l.wunsch.has(id));
            if (filter === 'tausch') {
                // FE-103: auch Varianten auf der Tauschliste (Name|SET|Nr|variante)
                if (!l.tausch) return false;
                if (l.tausch.has(id)) return true;
                for (const t of l.tausch) if (String(t).indexOf(id + '|') === 0) return true;
                return false;
            }
            const rev = ansicht === 'reverse';
            if (rev && !kartenHatReverse(card)) return false;
            const zaehler = rev ? l.reverse : l.normal;
            let n = (zaehler && zaehler.get(id)) || 0;
            // FE-94-Varianten (Hausi 17.12.2026: Knapfel PRE 9 nur als Pokéball-/
            // Meisterball-Reverse im Besitz): reverse-* zaehlt in der Reverse-
            // Ansicht, alle anderen Varianten (Holo, Stempel) in der normalen.
            // FE-111 (Hausi 17.12.2026, Knapfel PRE 9 nur als Pokeball-/
            // Meisterball-Reverse): in der normalen Ansicht zaehlt JEDE Fassung
            // (Reverse und alle Varianten), in der Reverse-Ansicht nur Reverse.
            if (!rev) n += (l.reverse && l.reverse.get(id)) || 0;
            const v = l.variante && l.variante.get(id);
            if (v) Object.keys(v).forEach(function (s) { if (!rev || s.indexOf('reverse') === 0) n += Number(v[s]) || 0; });
            if (filter === 'besitz') return n > 0;
            if (filter === 'fehlt') return n === 0;
            return true;
        }
        /* Set und Stufe in EINER Zeile (Hausi 24.11.: „Basic, Stage 1 und
         * Stage 2 sinnvoll abkuerzen“). Der volle Name steht im title. */
        const TYP_KURZ = {
            'Basic': 'B', 'Stage 1': 'S1', 'Stage 2': 'S2', 'Supporter': 'Sup',
            'Stadium': 'Stad', 'Special Energy': 'Sp. Energy', 'Basic Energy': 'Energy', 'Level Up': 'LV.X'
        };
        function typKurz(typ) {
            const s = String(typ || '');
            return Object.prototype.hasOwnProperty.call(TYP_KURZ, s) ? TYP_KURZ[s] : s;
        }
        function sammlungListen() {
            return {
                normal: window.userCollectionCounts instanceof Map ? window.userCollectionCounts : new Map(),
                reverse: window.userCollectionReverseCounts instanceof Map ? window.userCollectionReverseCounts : new Map(),
                variante: window.userCollectionVariantCounts instanceof Map ? window.userCollectionVariantCounts : new Map(),
                wunsch: window.userWishlist instanceof Set ? window.userWishlist : new Set(),
                tausch: window.userTradelist instanceof Set ? window.userTradelist : new Set()
            };
        }
        function sammlungLeisteAbgleichen() {
            const n = document.getElementById('btnAnsichtNormal');
            const r = document.getElementById('btnAnsichtReverse');
            if (n) { n.classList.toggle('active', sammlungAnsicht === 'normal'); n.setAttribute('aria-pressed', String(sammlungAnsicht === 'normal')); }
            if (r) { r.classList.toggle('active', sammlungAnsicht === 'reverse'); r.setAttribute('aria-pressed', String(sammlungAnsicht === 'reverse')); }
            document.querySelectorAll('#cardsBesitzFilter [data-besitz]').forEach(b => {
                const an = b.getAttribute('data-besitz') === besitzFilter;
                b.classList.toggle('active', an);
                b.setAttribute('aria-pressed', String(an));
            });
            const box = document.getElementById('cardsBesitzFilter');
            if (box) {
                const angemeldet = !!(typeof auth !== 'undefined' && auth && auth.currentUser);
                box.hidden = !angemeldet;
            }
        }
        function setSammlungAnsicht(ansicht) {
            sammlungAnsicht = ansicht === 'reverse' ? 'reverse' : 'normal';
            try { localStorage.setItem(SAMMLUNG_ANSICHT_KEY, sammlungAnsicht); } catch (_e) { /* egal */ }
            sammlungLeisteAbgleichen();
            filterAndRenderCards({ scrollToTop: false });
        }
        function setBesitzFilter(filter) {
            besitzFilter = BESITZ_FILTER.indexOf(filter) !== -1 ? filter : 'alle';
            try { localStorage.setItem(BESITZ_FILTER_KEY, besitzFilter); } catch (_e) { /* egal */ }
            sammlungLeisteAbgleichen();
            filterAndRenderCards();
        }
        function sammlungPlusAusDb(btn) {
            const id = btn && btn.getAttribute('data-card-id');
            if (!id) return;
            if (sammlungAnsicht === 'reverse') { if (typeof addReverseToCollection === 'function') addReverseToCollection(id); }
            else addToCollection(id);
        }
        function sammlungMinusAusDb(btn) {
            const id = btn && btn.getAttribute('data-card-id');
            if (!id) return;
            if (sammlungAnsicht === 'reverse') { if (typeof removeReverseFromCollection === 'function') removeReverseFromCollection(id); }
            else removeFromCollection(id);
        }
        /* Die Bestandspille oben links auf dem Bild: „3×“ und, wenn es eine
         * Reverse gibt, „✦1×“. Die Zahl der aktiven Ansicht ist markiert. */
        function bestandPilleHtml(card, cardId, andereDrucke) {
            const l = sammlungListen();
            const n = l.normal.get(cardId) || 0;
            const rev = kartenHatReverse(card);
            const r = rev ? (l.reverse.get(cardId) || 0) : 0;
            const de = !(typeof getLang === 'function' && getLang() === 'en');
            const titel = de
                ? `Im Besitz: ${n}× Normal` + (rev ? `, ${r}× Reverse Holo` : ' (keine Reverse Holo)')
                : `Owned: ${n}× normal` + (rev ? `, ${r}× reverse holo` : ' (no reverse holo)');
            const andere = andereDrucke > 0 ? (de ? ` · andere Prints: ${andereDrucke}×` : ` · other prints: ${andereDrucke}×`) : '';
            // FE-97: Tippen auf den Bestand oeffnet das Sammlungsfenster (alle Prints, alle Varianten).
            const _oeffnen = (window.ArchetypBox && typeof window.ArchetypBox.sammlungOeffnen === 'function' && card && card.set && card.number)
                ? ` role="button" tabindex="0" onclick="event.stopPropagation();ArchetypBox.sammlungOeffnen('${escapeHtmlAttr(escapeJsStr(String(card.set)))}','${escapeHtmlAttr(escapeJsStr(String(card.number)))}')"`
                  + ` onkeydown="if(event.key==='Enter'||event.key===' '){event.preventDefault();event.stopPropagation();ArchetypBox.sammlungOeffnen('${escapeHtmlAttr(escapeJsStr(String(card.set)))}','${escapeHtmlAttr(escapeJsStr(String(card.number)))}')}"`
                : '';
            return `<div class="card-database-bestand${_oeffnen ? ' is-knopf' : ''}" title="${escapeHtml(titel + andere + (_oeffnen ? (de ? ' · tippen: Sammlung bearbeiten' : ' · tap: edit collection') : ''))}"${_oeffnen}>`
                + `<span class="bestand-normal${n ? '' : ' leer'}${sammlungAnsicht === 'normal' ? ' aktiv' : ''}">${n}×</span>`
                + (rev ? `<span class="bestand-reverse${r ? '' : ' leer'}${sammlungAnsicht === 'reverse' ? ' aktiv' : ''}">✦${r}×</span>` : '')
                + `</div>`;
        }

        // Mutual exclusion for base meta radio buttons — no handler needed,
        // radio buttons inherently allow only one selection.
        // Kept as a no-op stub so existing onchange references don't error.
        function handleBaseMetaChange(changedCb) {}

        // Toggle card filter visibility
        function toggleCardFilter(filterId) {
            const filterOptions = document.getElementById(filterId);
            if (!filterOptions) return;
            const group = filterOptions.closest('.cards-filter-group');
            const header = group ? group.querySelector('.cards-filter-header') : null;
            
            if (filterOptions && header) {
                const isCollapsed = filterOptions.classList.contains('collapsed');
                
                if (isCollapsed) {
                    // Expand
                    filterOptions.classList.remove('collapsed');
                    header.classList.remove('collapsed');
                    header.setAttribute('aria-expanded', 'true');
                    // Show search input if present
                    const searchInput = group.querySelector('.cards-filter-search-input');
                    if (searchInput) searchInput.style.display = '';
                } else {
                    // Collapse
                    filterOptions.classList.add('collapsed');
                    header.classList.add('collapsed');
                    header.setAttribute('aria-expanded', 'false');
                    // Hide search input if present
                    const searchInput = group.querySelector('.cards-filter-search-input');
                    if (searchInput) searchInput.style.display = 'none';
                }
            }
        }

        function ensureCardsFilterMarkup() {
            const sections = [
                {
                    groupId: 'filter-meta-format',
                    targetId: 'metaFormatOptions',
                    html: `
                        <div class="cards-filter-header collapsed" onclick="toggleCardFilter('metaFormatOptions')" role="button" tabindex="0" aria-expanded="false">
                            <span data-i18n="cdb.filterMetaFormat">Meta / Format</span>
                            <span class="toggle-icon">▼</span>
                        </div>
                        <div class="cards-filter-options collapsed" id="metaFormatOptions">
                            <label class="label-block"><input type="radio" name="baseMetaFilter" value="total" checked onchange="filterAndRenderCards()"> <span data-i18n="cards.totalAll">Total (All Cards)</span></label>
                            <label class="label-block"><input type="radio" name="baseMetaFilter" value="all_playables" onchange="filterAndRenderCards()"> <span data-i18n="cards.allPlayables">All Playables</span></label>
                            <label class="label-block"><input type="radio" name="baseMetaFilter" value="city_league" onchange="filterAndRenderCards()"> <span data-i18n="cdb.filterCityLeagueOnly">City League Only</span></label>
                        </div>
                    `
                },
                {
                    groupId: 'filter-set',
                    targetId: 'setFilterOptions',
                    html: `
                        <div class="cards-filter-header collapsed" onclick="toggleCardFilter('setFilterOptions')" role="button" tabindex="0" aria-expanded="false">
                            <span data-i18n="cdb.filterSet">Set</span>
                            <span class="toggle-icon">▼</span>
                        </div>
                        <div class="cards-filter-options collapsed" id="setFilterOptions"></div>
                    `
                },
                {
                    groupId: 'filter-rarity',
                    targetId: 'rarityFilterOptions',
                    html: `
                        <div class="cards-filter-header collapsed" onclick="toggleCardFilter('rarityFilterOptions')" role="button" tabindex="0" aria-expanded="false">
                            <span data-i18n="cdb.filterRarity">Rarity</span>
                            <span class="toggle-icon">▼</span>
                        </div>
                        <div class="cards-filter-options collapsed" id="rarityFilterOptions"></div>
                    `
                },
                {
                    groupId: 'filter-category',
                    targetId: 'categoryFilterOptions',
                    html: `
                        <div class="cards-filter-header collapsed" onclick="toggleCardFilter('categoryFilterOptions')" role="button" tabindex="0" aria-expanded="false">
                            <span data-i18n="cdb.filterCategory">Category</span>
                            <span class="toggle-icon">▼</span>
                        </div>
                        <div class="cards-filter-options collapsed" id="categoryFilterOptions"></div>
                    `
                },
                {
                    groupId: 'filter-element-type',
                    targetId: 'elementTypeFilterOptions',
                    html: `
                        <div class="cards-filter-header collapsed" onclick="toggleCardFilter('elementTypeFilterOptions')" role="button" tabindex="0" aria-expanded="false">
                            <span data-i18n="cdb.filterElementType">Element Type</span>
                            <span class="toggle-icon">▼</span>
                        </div>
                        <div class="cards-filter-options collapsed" id="elementTypeFilterOptions"></div>
                    `
                },
                {
                    groupId: 'filter-stage',
                    targetId: 'stageFilterOptions',
                    html: `
                        <div class="cards-filter-header collapsed" onclick="toggleCardFilter('stageFilterOptions')" role="button" tabindex="0" aria-expanded="false">
                            <span data-i18n="cdb.filterStage">Stage</span>
                            <span class="toggle-icon">▼</span>
                        </div>
                        <div class="cards-filter-options collapsed" id="stageFilterOptions"></div>
                    `
                },
                {
                    groupId: 'filter-reg-mark',
                    targetId: 'regMarkFilterOptions',
                    html: `
                        <div class="cards-filter-header collapsed" onclick="toggleCardFilter('regMarkFilterOptions')" role="button" tabindex="0" aria-expanded="false">
                            <span data-i18n="cdb.filterRegMark">Regulation Mark</span>
                            <span class="toggle-icon">▼</span>
                        </div>
                        <div class="cards-filter-options collapsed" id="regMarkFilterOptions"></div>
                    `
                },
                {
                    groupId: 'filter-main-pokemon',
                    targetId: 'mainPokemonList',
                    html: `
                        <div class="cards-filter-header collapsed" onclick="toggleCardFilter('mainPokemonList')" role="button" tabindex="0" aria-expanded="false">
                            <span data-i18n="cdb.filterMainPokemon">Main Pokemon</span>
                            <span class="toggle-icon">▼</span>
                        </div>
                        <input type="text" id="mainPokemonSearch" class="cards-filter-search-input" placeholder="Search main Pokemon..." data-i18n-placeholder="cards.searchPokemon" oninput="filterMainPokemonList()" aria-label="${(typeof getLang === 'function' && getLang() === 'en') ? `Search main Pokemon filter list` : `Hauptpokémon-Filterliste durchsuchen`}" data-i18n-aria="cards.searchPokemonAria" style="display:none">
                        <div class="cards-filter-options collapsed" id="mainPokemonList"></div>
                    `
                },
                {
                    groupId: 'filter-archetype',
                    targetId: 'archetypeList',
                    html: `
                        <div class="cards-filter-header collapsed" onclick="toggleCardFilter('archetypeList')" role="button" tabindex="0" aria-expanded="false">
                            <span data-i18n="cdb.filterArchetype">Archetype</span>
                            <span class="toggle-icon">▼</span>
                        </div>
                        <input type="text" id="archetypeSearch" class="cards-filter-search-input" placeholder="Search archetype..." data-i18n-placeholder="cards.searchArchetype" oninput="filterArchetypeList()" aria-label="${(typeof getLang === 'function' && getLang() === 'en') ? `Search archetype filter list` : `Archetyp-Filterliste durchsuchen`}" data-i18n-aria="cards.searchArchetypeAria" style="display:none">
                        <div class="cards-filter-options collapsed" id="archetypeList"></div>
                    `
                },
                {
                    groupId: 'filter-deck-coverage',
                    targetId: 'deckCoverageFilterOptions',
                    html: `
                        <div class="cards-filter-header collapsed" onclick="toggleCardFilter('deckCoverageFilterOptions')" role="button" tabindex="0" aria-expanded="false">
                            <span data-i18n="cdb.filterDeckCoverage">Deck Coverage</span>
                            <span class="toggle-icon">▼</span>
                        </div>
                        <div class="cards-filter-options collapsed" id="deckCoverageFilterOptions"></div>
                    `
                }
            ];

            sections.forEach(section => {
                const group = document.getElementById(section.groupId);
                if (!group) return;
                if (group.querySelector(`#${section.targetId}`)) return;
                group.innerHTML = section.html;
            });

            // Keyboard support for filter headers (Enter/Space)
            document.querySelectorAll('.cards-filter-header[role="button"]').forEach(header => {
                if (!header._kbBound) {
                    header._kbBound = true;
                    header.addEventListener('keydown', function(e) {
                        if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); this.click(); }
                    });
                }
            });

            // Filter labels were injected as data-i18n markup; trigger a
            // translation pass so the freshly inserted nodes pick up the
            // active language (the initial DOMContentLoaded pass ran
            // before this markup existed).
            if (typeof updateTranslationsInDOM === 'function') {
                try { updateTranslationsInDOM(); } catch (_) {}
            }
        }
        
        // Pagination for Cards Tab
        let currentCardsPage = 1;
        const cardsPerPage = 63;
        let showAllCards = false;
        let showOnlyOnePrint = true; // Toggle for deduplication: true = only show 1 print per card (low rarity, newest)
        const cardsFilterRenderState = {
            isFiltering: false,
            pending: false,
            lastSignature: ''
        };

        /* ── Warum die Kartenliste einen Grund braucht ────────────────
         *
         * Zwei Zustaende der Kartenuebersicht sagten bis zum 07.09.2026
         * nichts ueber sich selbst. Beide werden hier vermerkt und in
         * renderCardDatabase() ausgesprochen — ein leeres oder
         * unerwartetes Ergebnis muss seinen Grund nennen.
         *
         *   window._cdbLeerGrund     warum KEINE Karte uebrig blieb
         *   window._cdbDruckHinweis  warum "Standard-Druck" gerade nicht wirkt
         *
         * Am window und nicht als Modulvariable, aus zwei Gruenden: die
         * Zusicherungen unter tests/unit/ schneiden einzelne Regionen aus
         * renderCardDatabase heraus und fuehren sie fuer sich aus — eine
         * Modulvariable waere dort ein ReferenceError statt eines Wertes —
         * und ein Zustand, den die Oberflaeche ausspricht, soll auch von
         * aussen ablesbar sein.
         */
        window._cdbLeerGrund = '';
        window._cdbDruckHinweis = false;

        /* ── "Haupt-Pokémon" war eine Worthaelfte ─────────────────────
         *
         * GEMESSEN am 07.09.2026 an den echten Daten (city_league_analysis.csv,
         * tournament_cards_data_cards_TEF-PBL.csv, current_meta_card_data.csv):
         * die Filterliste "Haupt-Pokémon" trug 43 Eintraege, davon zwoelf
         * Namensfragmente — "Basic", "Cynthia's", "Ethan's", "Festival",
         * "Hop's", "Lillie's", "Mega", "N's", "Other", "Raging", "Rocket's",
         * "Steven's". "Excadrill" und "Zoroark" standen NICHT darin, obwohl es
         * die Archetypen "Mega Excadrill", "N's Zoroark" und "Blaziken Zoroark"
         * gibt. Ursache: `cleanedArchetype.split(' ')[0]` — das erste Wort.
         *
         * Das erste Wort ist bei drei Bauarten von Archetypnamen das falsche:
         *
         *   "N's Zoroark"        Besitzer-Praefix, der Trainer heisst N
         *   "Mega Excadrill"     Formwort vor der Art
         *   "Raging Bolt Ogerpon"  die Art selbst ist zweiteilig
         *
         * Die ersten beiden loesen sich durch Abstreifen. Die dritte NICHT:
         * ob "Raging Bolt" oder "Raging" die Art ist, steht nicht im
         * Archetypnamen. Es steht in den KARTENNAMEN derselben Daten
         * ("raging bolt ex"), und genau die werden gefragt — geraten wird
         * nichts. Bestaetigt kein Kartenname einen Wortanfang, bleibt der
         * GANZE Rest stehen ("Basic Box M", "Festival Lead") statt einer
         * Haelfte davon: ein vollstaendiger Name, den die Daten hergeben,
         * ist ehrlicher als ein Fragment, das sie nicht hergeben.
         */
        const HAUPT_FORMWORTE = /^(mega|alolan|galarian|hisuian|paldean|primal|shadow|dark|light|ancient|future|origin)\s+/i;

        function hauptPokemonAusArchetyp(archetyp) {
            const roh = String(archetyp || '').trim();
            if (!roh) return '';
            if (!window.archetypMainPokemonMap) window.archetypMainPokemonMap = new Map();
            const gemerkt = window.archetypMainPokemonMap.get(roh);
            if (gemerkt !== undefined) return gemerkt;

            // 1. Besitzer-Praefix ab: "N's Zoroark" -> "Zoroark".
            let rest = (typeof window.stripTrainerOwnerPrefix === 'function')
                ? String(window.stripTrainerOwnerPrefix(roh).base || '').trim()
                : roh;
            // 2. Formwort ab: "Mega Excadrill" -> "Excadrill".
            rest = rest.replace(HAUPT_FORMWORTE, '').trim();
            if (!rest) rest = roh;

            // 3. Der LAENGSTE Wortanfang, den ein geladener Kartenname belegt.
            //    "Raging Bolt Ogerpon" -> "Raging Bolt" (Karte "raging bolt ex"),
            //    nicht "Raging".
            const worte = rest.split(/\s+/).filter(Boolean);
            const karten = window.cardDeckCoverageMap;
            let gewaehlt = '';
            if (karten && karten.size > 0 && worte.length > 1) {
                for (let n = worte.length; n >= 1 && !gewaehlt; n--) {
                    const kandidat = worte.slice(0, n).join(' ');
                    const klein = kandidat.toLowerCase();
                    for (const name of karten.keys()) {
                        if (name === klein || name.startsWith(klein + ' ')) { gewaehlt = kandidat; break; }
                    }
                }
            }
            /* Bestaetigt kein Kartenname einen Wortanfang, bleibt es beim
             * ersten Wort DES BEREINIGTEN Namens. Das ist nicht dasselbe wie
             * frueher: aus "Mega Excadrill" wird jetzt "Excadrill" und nicht
             * "Mega". Gemessen bleiben drei Eintraege uebrig, die keine
             * Pokémon sind — "Basic", "Festival", "Other". Die stammen aus
             * Sammelbezeichnungen der Quelle ("Basic Box M", "Festival Lead",
             * "Other"); ein Pokémon steht dort nicht drin, und eines zu
             * erfinden waere schlimmer als der Sammelname. */
            if (!gewaehlt) gewaehlt = worte[0] || rest;

            /* Kartennamen tragen den Kartentyp mit ("beedrill ex"), ein
             * Haupt-Pokémon nicht. Dieselbe Endungsliste wie
             * getBasePokemonName() weiter unten in dieser Datei. */
            const ohneTyp = gewaehlt
                .replace(/\s+(vstar|vmax|vunion|v-union|ex|gx|v|lv\.x|legend|sp|radiant)$/i, '')
                .trim();
            if (ohneTyp) gewaehlt = ohneTyp;

            window.archetypMainPokemonMap.set(roh, gewaehlt);
            return gewaehlt;
        }
        window.hauptPokemonAusArchetyp = hauptPokemonAusArchetyp;
        const cardsVirtualState = {
            observer: null,
            slots: [],
            estimatedHeight: 320,
            renderedCount: 0
        };
        let _loadCardsRunning = false;
        
        async function loadCards() {
            if (_loadCardsRunning) return;
            _loadCardsRunning = true;
            const content = document.getElementById('cardsContent');
            const resultsInfo = document.getElementById('cardResultsInfo');
            const setProgress = (msg) => {
                if (content) content.innerHTML = `<div class="loading">${msg}</div>`;
            };
            setProgress('Loading card database...');
            
            try {
                ensureCardsFilterMarkup();

                // Ensure set mapping is loaded (for English sets)
                if (!window.englishSetCodes || window.englishSetCodes.size === 0) {
                    await loadSetMapping();
                }
                
                // Use already loaded cards from loadAllCardsDatabase() instead of loading again
                if (!window.allCardsDatabase || window.allCardsDatabase.length === 0) {
                    setProgress('Loading card database (this may take a moment)...');
                    await loadAllCardsDatabase();
                }
                
                // Filter to only English cards
                let englishCards = [];
                if (window.englishSetCodes && window.englishSetCodes.size > 0) {
                    englishCards = window.allCardsDatabase.filter(card => 
                        window.englishSetCodes.has(card.set)
                    );
                }
                // Fallback: if set mapping failed or no matches, keep card database usable.
                if (englishCards.length === 0 && Array.isArray(window.allCardsDatabase) && window.allCardsDatabase.length > 0) {
                    console.warn('[Cards Tab] No English sets matched. Falling back to all cards database.');
                    englishCards = window.allCardsDatabase.filter(card => card && (card.name || card.name_en));
                }
                
                // Store reference to cards
                window.allCardsData = englishCards;

                if (!window.allCardsData || window.allCardsData.length === 0) {
                    content.innerHTML = '<div class="error">No card data available. allCardsDatabase: ' + (window.allCardsDatabase ? window.allCardsDatabase.length : 'null') + ', englishSetCodes: ' + (window.englishSetCodes ? window.englishSetCodes.size : 'null') + '</div>';
                    if (resultsInfo) {
                        const zeroLabel = (typeof t === 'function') ? t('cdb.zeroCardsFound') : '0 cards found';
                        resultsInfo.textContent = zeroLabel && zeroLabel !== 'cdb.zeroCardsFound' ? zeroLabel : '0 cards found';
                    }
                    window.cardsLoaded = false;
                    return;
                }
                
                // --- PHASE 1: Render cards immediately with basic filters ---
                try { populateRarityFilter(window.allCardsData); } catch (e) { console.error('[Cards Tab] populateRarityFilter error:', e); }
                try { populateCategoryFilter(); } catch (e) { console.error('[Cards Tab] populateCategoryFilter error:', e); }
                try { await loadPokemonTypeMap(); } catch (e) { console.error('[Cards Tab] loadPokemonTypeMap error:', e); }
                try { populateElementTypeFilter(); } catch (e) { console.error('[Cards Tab] populateElementTypeFilter error:', e); }
                try { populateStageFilter(); populateRegMarkFilter(); } catch (e) { console.error('[Cards Tab] populateStage/RegMarkFilter error:', e); }
                try { await populateSetFilter(window.allCardsData); } catch (e) { console.error('[Cards Tab] populateSetFilter error:', e); }
                try { setupCardFilters(); } catch (e) { console.error('[Cards Tab] setupCardFilters error:', e); }
                try { initializeCardsFilterPanel(); } catch (e) { console.error('[Cards Tab] initializeCardsFilterPanel error:', e); }

                filterAndRenderCards({ force: true });
                window.cardsLoaded = true;

                // --- PHASE 2: Load enrichment data (playable cards, coverage, formats) in background ---
                // This avoids blocking initial render on ~200MB of CSV downloads
                _loadCardsEnrichment();
            } catch (error) {
                console.error('[Cards Tab] Error loading card database:', error);
                content.innerHTML = '<div class="error" style="padding: 20px; color: #c00;">' +
                    '<h3>Error loading card database</h3>' +
                    '<p><strong>' + (error.message || String(error)) + '</strong></p>' +
                    '<pre style="font-size:11px; white-space:pre-wrap; color:#666;">' + (error.stack || '') + '</pre>' +
                    '<p style="margin-top:12px;"><button onclick="window.cardsLoaded=false;_loadCardsRunning=false;loadCards()" class="btn-blue">Retry</button></p>' +
                    '</div>';
            } finally {
                _loadCardsRunning = false;
            }
        }

        // Phase 2: Load enrichment data after cards are already visible.
        // Runs asynchronously — does not block the initial card render.
        async function _loadCardsEnrichment() {
            try {
                devLog('[Cards Tab] Phase 2: Loading enrichment data...');
                await loadPlayableCards();
                enrichPlayablePrintIds(); // expand with international_prints from card DB
                await loadDeckCoverageStats();
                await loadFormatsForCards();

                // Populate enrichment-dependent filters
                try { populateDeckCoverageFilter(); } catch (e) { console.error('[Cards Tab] populateDeckCoverageFilter error:', e); }
                try { populateMainPokemonFilter(); } catch (e) { console.error('[Cards Tab] populateMainPokemonFilter error:', e); }
                try { populateArchetypeFilter(); } catch (e) { console.error('[Cards Tab] populateArchetypeFilter error:', e); }
                try { populateMetaFilter(); } catch (e) { console.error('[Cards Tab] populateMetaFilter error:', e); }

                // Re-render so coverage badges and enrichment filters take effect
                filterAndRenderCards({ force: true });
                devLog('[Cards Tab] Phase 2: Enrichment complete.');
            } catch (error) {
                console.error('[Cards Tab] Enrichment loading failed (cards still visible):', error);
            }
        }

        function initializeCardsFilterPanel() {
            const section = document.querySelector('#cards .cards-filter-section');
            const toggleBtn = document.getElementById('cardsFiltersToggle');
            if (!section || !toggleBtn) return;

            const isMobile = window.matchMedia && window.matchMedia('(max-width: 768px)').matches;
            section.classList.toggle('mobile-filters-collapsed', isMobile);
            toggleBtn.setAttribute('aria-expanded', isMobile ? 'false' : 'true');
            toggleBtn.textContent = t(isMobile ? 'cards.showFilters' : 'cards.hideFilters');
        }

        function toggleCardsFilterPanel() {
            const section = document.querySelector('#cards .cards-filter-section');
            const toggleBtn = document.getElementById('cardsFiltersToggle');
            if (!section || !toggleBtn) return;

            const collapsed = section.classList.toggle('mobile-filters-collapsed');
            toggleBtn.setAttribute('aria-expanded', collapsed ? 'false' : 'true');
            toggleBtn.textContent = t(collapsed ? 'cards.showFilters' : 'cards.hideFilters');
        }
        window.toggleCardsFilterPanel = toggleCardsFilterPanel;
        
        // Cached parsed CSV rows to avoid re-downloading & re-parsing large files
        let _cachedCityLeagueRows = null;
        let _cachedTournamentRows = null;
        let _cachedCurrentMetaRows = null;

        async function _fetchAndParseCsvCached(file, cacheRef) {
            if (cacheRef === 'cityLeague' && _cachedCityLeagueRows) return _cachedCityLeagueRows;
            if (cacheRef === 'tournament' && _cachedTournamentRows) return _cachedTournamentRows;
            if (cacheRef === 'currentMeta' && _cachedCurrentMetaRows) return _cachedCurrentMetaRows;

            let rows;
            // Turnierkarten: nur der Chunk des AKTUELLEN Formats.
            //
            // Hier stand `manifest.chunks[manifest.chunks.length - 1]` —
            // der alphabetisch letzte Eintrag der Liste. Dass das lange
            // funktioniert hat, war Zufall: in einem Verzeichnis mit
            // "TEF-CRI" und "TEF-POR" ist der letzte Name mal der
            // richtige und mal nicht, und mit der naechsten Rotation
            // aendert sich die Antwort ohne Zutun.
            //
            // Es gilt dieselbe Regel wie in app-core.js, aus derselben
            // Funktion: window.waehleAktuellenChunk. Eine leere Auswahl
            // ist eine gueltige Antwort — im aktuellen Format TEF-PBL
            // gab es noch kein Major, die Turnierebene der
            // Kartendatenbank ist deswegen leer und nicht kaputt.
            if (file === 'tournament_cards_data_cards.csv') {
                try {
                    const [manifestResp, fensterResp] = await Promise.all([
                        fetch(BASE_PATH + 'tournament_cards_manifest.json'),
                        fetch(BASE_PATH + 'format_window.json'),
                    ]);
                    if (manifestResp.ok && fensterResp.ok) {
                        const manifest = await manifestResp.json();
                        const fenster = await fensterResp.json();
                        const aktuell = String((fenster && fenster.current_set) || '').trim();
                        const waehle = window.waehleAktuellenChunk;
                        const gewaehlt = (typeof waehle === 'function')
                            ? waehle(manifest, aktuell)
                            : [];
                        if (gewaehlt.length === 0) {
                            devLog(`[Cards DB] Kein Chunk fuer current_set=${aktuell || '?'} — `
                                + 'Turnierebene bleibt leer (kein Major in diesem Format).');
                            window._kartenDbTurnierLeerGrund = aktuell
                                ? `kein-major-in-${aktuell}`
                                : 'format-unbekannt';
                            rows = [];
                        } else {
                            const resp = await fetch(BASE_PATH + gewaehlt[0]);
                            if (resp.ok) {
                                const text = await resp.text();
                                rows = parseCSV(text);
                                window._kartenDbTurnierLeerGrund = null;
                            }
                        }
                    } else {
                        // Ohne Formatfenster ist nicht entscheidbar, welcher
                        // Chunk der richtige ist. Leer und benannt ist besser
                        // als irgendein Chunk.
                        console.warn('[Cards DB] Manifest oder Formatfenster nicht lesbar — '
                            + 'Turnierebene bleibt leer.');
                        window._kartenDbTurnierLeerGrund = 'format-unbekannt';
                        rows = [];
                    }
                } catch (e) {
                    console.warn('[Cards DB] Chunkwahl fehlgeschlagen:', e);
                    window._kartenDbTurnierLeerGrund = 'format-unbekannt';
                    rows = [];
                }
            }

            if (!rows) {
                // Der frueher hier stehende Rueckfall auf die Monolithdatei
                // tournament_cards_data_cards.csv ist entfallen: die Datei
                // existiert im Repo nicht mehr, der Zweig konnte also nur
                // einen 404 produzieren.
                const response = await fetch(BASE_PATH + file);
                if (!response.ok) throw new Error(`HTTP ${response.status}`);
                const text = await response.text();
                rows = parseCSV(text);
            }

            if (cacheRef === 'cityLeague') _cachedCityLeagueRows = rows;
            if (cacheRef === 'tournament') _cachedTournamentRows = rows;
            if (cacheRef === 'currentMeta') _cachedCurrentMetaRows = rows;
            return rows;
        }

        async function loadPlayableCards() {
            window.playableCardsSet = new Set(); // All playables (City League + Current Meta + Tournament)
            window.cityLeagueCardsSet = new Set(); // Only City League cards
            window.playablePrintIds = new Set(); // Specific print IDs (SET-NUMBER) of playable cards
            window.cityLeaguePrintIds = new Set(); // Specific print IDs for City League cards
            
            function addPrintId(setCode, setNumber, targetSet) {
                if (setCode && setNumber) {
                    const id = (setCode.trim() + '-' + String(setNumber).trim()).toUpperCase();
                    targetSet.add(id);
                }
            }
            
            try {
                // Load City League Analysis CSV
                try {
                    const cityLeagueCards = await _fetchAndParseCsvCached('city_league_analysis.csv', 'cityLeague');
                    cityLeagueCards.forEach(card => {
                        if (card.card_name) {
                            const cardNameNorm = normalizeCardName(card.card_name);
                            if (cardNameNorm) {
                                window.playableCardsSet.add(cardNameNorm);
                                window.cityLeagueCardsSet.add(cardNameNorm);
                            }
                            addPrintId(card.set_code, card.set_number, window.playablePrintIds);
                            addPrintId(card.set_code, card.set_number, window.cityLeaguePrintIds);
                        }
                    });
                    devLog(`Loaded ${cityLeagueCards.length} playable cards from City League, unique: ${window.cityLeagueCardsSet.size}`);
                } catch (err) {
                    console.warn('Could not load City League playable cards:', err);
                }
                
                // Load Current Meta Analysis CSV (direct file, not fallback — avoids double-counting tournament rows)
                try {
                    const currentMetaCards = await _fetchAndParseCsvCached('current_meta_card_data.csv', 'currentMeta');
                    currentMetaCards.forEach(card => {
                        if (card.card_name) {
                            const cardNameNorm = normalizeCardName(card.card_name);
                            if (cardNameNorm) window.playableCardsSet.add(cardNameNorm);
                            addPrintId(card.set_code, card.set_number, window.playablePrintIds);
                        }
                    });
                    devLog(`Loaded ${currentMetaCards.length} playable cards from Current Meta`);
                } catch (err) {
                    console.warn('Could not load Current Meta playable cards:', err);
                }
                
                // Load Tournament Scraper JH CSV (cached — also used by loadDeckCoverageStats)
                try {
                    const tournamentCards = await _fetchAndParseCsvCached('tournament_cards_data_cards.csv', 'tournament');
                    tournamentCards.forEach(card => {
                        if (card.card_name) {
                            const cardNameNorm = normalizeCardName(card.card_name);
                            if (cardNameNorm) window.playableCardsSet.add(cardNameNorm);
                            addPrintId(card.set_code, card.set_number, window.playablePrintIds);
                        }
                    });
                    devLog(`Loaded ${tournamentCards.length} playable cards from Tournament JH`);
                } catch (err) {
                    console.warn('Could not load Tournament JH playable cards:', err);
                }
                
                devLog(`Total unique playable cards (All Playables): ${window.playableCardsSet.size}`);
                devLog(`City League only cards: ${window.cityLeagueCardsSet.size}`);
                devLog(`Playable print IDs: ${window.playablePrintIds.size}`);
                devLog(`City League print IDs: ${window.cityLeaguePrintIds.size}`);
            } catch (error) {
                console.error('Error loading playable cards:', error);
            }
        }
        
        /**
         * Expand playablePrintIds / cityLeaguePrintIds with international_prints
         * from the card database. For each known playable print (SET-NUMBER),
         * find the matching card in allCardsData and add all its international_prints.
         */
        function enrichPlayablePrintIds() {
            if (!window.allCardsData || !window.playablePrintIds) return;
            
            // Build quick lookup: printId → card's international_prints string
            const printToIntl = new Map();
            window.allCardsData.forEach(card => {
                if (!card || !card.set || !card.number) return;
                const id = (card.set + '-' + String(card.number).trim()).toUpperCase();
                if (card.international_prints) {
                    printToIntl.set(id, card.international_prints);
                }
            });
            
            function expandSet(printIds) {
                const extra = [];
                printIds.forEach(id => {
                    const intlStr = printToIntl.get(id);
                    if (!intlStr) return;
                    intlStr.split(',').forEach(p => {
                        const trimmed = p.trim().toUpperCase();
                        if (trimmed && !printIds.has(trimmed)) extra.push(trimmed);
                    });
                });
                extra.forEach(id => printIds.add(id));
            }
            
            const beforePlay = window.playablePrintIds.size;
            const beforeCity = window.cityLeaguePrintIds ? window.cityLeaguePrintIds.size : 0;
            expandSet(window.playablePrintIds);
            if (window.cityLeaguePrintIds) expandSet(window.cityLeaguePrintIds);
            devLog(`[PlayablePrints] Expanded playable: ${beforePlay} → ${window.playablePrintIds.size}, city league: ${beforeCity} → ${window.cityLeaguePrintIds ? window.cityLeaguePrintIds.size : 0}`);
        }
        
        // Set release dates for temporal filtering (format: YYYY-MM-DD)
        const SET_RELEASE_DATES = {
            // 2026 Sets
            'PBL': '2026-07-17',
            'CRI': '2026-05-22',
            'M5': '2026-05-22',
            'M4': '2026-03-13',
            'POR': '2026-04-01',
            'M3': '2026-03-01',
            'ASC': '2026-02-21',
            'PFL': '2026-01-24',  // Pok Pad is in this set
            'MEG': '2025-12-20',
            'MEE': '2025-12-20',
            'MEP': '2025-12-01',
            'BLK': '2025-11-15',
            'WHT': '2025-11-15',
            'DRI': '2025-10-25',
            'JTG': '2025-09-13',
            'PRE': '2025-01-17',
            'SSP': '2024-11-08',
            // 2024 Sets
            'SCR': '2024-09-13',
            'SFA': '2024-08-02',
            'TWM': '2024-05-24',
            'TEF': '2024-03-22',
            'PAF': '2024-01-26',
            // 2023 Sets
            'PAR': '2023-11-03',
            'MEW': '2023-09-22',
            'OBF': '2023-08-11',
            'PAL': '2023-06-09',
            'SVI': '2023-03-31',
            'SVE': '2023-03-31',
            'SVP': '2023-03-01',
            // 2022-2023 Sets
            'CRZ': '2023-01-20',
            'SIR': '2022-11-11',
            'LOR': '2022-09-09',
            'PGO': '2022-07-01',
            'ASR': '2022-05-27',
            'BRS': '2022-02-25',
            // Older sets default to 2020
            'DEFAULT': '2020-01-01'
        };
        window.SET_RELEASE_DATES = SET_RELEASE_DATES;
        
        // For temporal filtering: City League data often has NO tournament_date
        // We'll treat City League as "current meta" (post-release for all cards)
        // and only filter Tournament data by date
        const CITY_LEAGUE_META_NAME = 'City League';
        window.CITY_LEAGUE_META_NAME = CITY_LEAGUE_META_NAME;
        
        async function loadDeckCoverageStats() {
            window.cardDeckCoverageMap = new Map(); // Map<card_name, {archetypesWithCard: Map, archetypes: Set, tournamentDates: Set}>
            window.archetypeDeckCounts = new Map(); // Map<meta|archetype, {totalDecks: number, tournamentDates: Set}>
            let totalDecksCount = 0;
            
            // Initialize new filter maps
            window.mainPokemonCardsMap = new Map(); // Map<mainPokemon, Set<card_name>>
            window.archetypeCardsMap = new Map(); // Map<archetype, Set<card_name>>
            window.metaCardsMap = new Map(); // Map<meta, Map<card_name, Set<set_code>>>
            window.allMainPokemons = new Set();
            window.allArchetypes = new Set();
            window.allMetas = new Set();
            
            window.archetypMainPokemonMap = new Map(); // Archetyp -> Haupt-Pokémon, siehe hauptPokemonAusArchetyp()

            /* ── Erhebungen ──────────────────────────────────────────────
             *
             * Eine Abdeckung ist immer eine Aussage ueber EINE Erhebung:
             * "von den N Decks, die diese eine Auswertung gezaehlt hat,
             * spielen n die Karte". Ueber zwei Erhebungen zu summieren
             * ergibt keine Quote, sondern eine Zahl ohne Bedeutung.
             *
             * GEMESSEN am 07.09.2026 in der Live-Konfiguration (mit
             * window.getCurrentMetaFormat aus index.html, das alle drei
             * Quellenlabel auf TEF-PBL abbildet): DREI Erhebungen fallen
             * auf denselben Schluessel —
             *
             *   Tournament / TEF-PBL        27 Archetypen,  143 Decks
             *   Current Meta / Meta Live    60 Archetypen, 1187 Decks
             *   Current Meta / Meta Play!   34 Archetypen,  253 Decks
             *
             * 32 von 66 Archetypen melden dabei verschieden viele Decks
             * (Dragapult 22 / 20 / 46). Solange der Zaehler ueber die
             * Erhebungen summiert wurde, standen 243 von 948
             * Karte-Archetyp-Paaren UEBER jeder Einzelerhebung und 12
             * DARUNTER — beides Zahlen, die in keiner Quelle stehen.
             *
             * Deshalb wird ab hier je Erhebung getrennt mitgeschrieben.
             * Gepruefte Voraussetzung: innerhalb EINER Erhebung ist
             * total_decks_in_archetype je Archetyp konstant (gemessen:
             * 0 Abweichungen bei 121 Erhebung-Archetyp-Paaren) — die
             * Erhebung ist also wirklich eine Erhebung und nicht selbst
             * ein Gemisch.
             *
             * Schluessel: Quelle + das ROHE Formatlabel der Zeile. Genau
             * das trennt "Meta Live" von "Meta Play!", die beide auf
             * TEF-PBL normalisiert werden.
             */
            window.erhebungen = new Map(); // Map<erhebungId, {id, quelle, label, archetypen: Map<archetypeKey, decks>, decksGesamt}>

            /* Frueher stand hier `const archetypeKeysSeen = new Set()`: die
             * ERSTE Zeile eines Archetyps setzte seine Deckzahl, jede weitere
             * wurde verworfen. Genau daraus entstand die Abdeckung ueber
             * 100 % — siehe den Block ueber window.archetypeDeckCounts unten. */

            try {
                // Load City League, Tournament AND Current Meta data for comprehensive coverage
                const dataSources = [
                    { file: 'city_league_analysis.csv', name: 'City League', cache: 'cityLeague' },
                    { file: 'tournament_cards_data_cards.csv', name: 'Tournament', cache: 'tournament' },
                    { file: 'current_meta_card_data.csv', name: 'Current Meta', cache: 'currentMeta' }
                ];
                
                for (const source of dataSources) {
                    try {
                        devLog(`[Deck Coverage] Loading: ${source.file}`);
                        const rows = await _fetchAndParseCsvCached(source.file, source.cache);
                        
                        devLog(`[Deck Coverage] Parsed ${rows.length} rows from ${source.file}`);
                        
                        let processedRows = 0;
                        
                        rows.forEach(row => {
                            const resolvedMeta = normalizeTournamentFormatLabel(row.meta || row.format || '', row.set_code || '');
                            if (!row.card_name || !row.archetype || !resolvedMeta) {
                                if (processedRows === 0) {
                                    devLog(`[Deck Coverage] Skipping row - missing fields:`, { 
                                        has_card_name: !!row.card_name, 
                                        has_archetype: !!row.archetype, 
                                        has_meta: !!resolvedMeta,
                                        meta_value: resolvedMeta
                                    });
                                }
                                return;
                            }
                            processedRows++;
                            
                            const cardName = normalizeCardName(row.card_name);
                            
                            // Skip basic energies from coverage tracking
                            if (isBasicEnergy(row.card_name)) return;
                            
                            const cleanedArchetype = (typeof sanitizeTournamentArchetypeName === 'function')
                                ? sanitizeTournamentArchetypeName(row.archetype)
                                : String(row.archetype || '').trim();
                            if (!cleanedArchetype) return;

                            const archetypeKey = `${resolvedMeta}|${cleanedArchetype}`;
                            const tournamentDate = row.tournament_date || null; // e.g., "13th February 2026"
                            
                            // Extract the actual counts from CSV
                            // deck_count = how many decks of this archetype play THIS CARD
                            // total_decks_in_archetype = total number of decks in this archetype
                            const parsedDeckCount = parseInt(row.deck_count) || 0;
                            const parsedDeckInclusion = parseInt(row.deck_inclusion_count) || 0;
                            const parsedMaxCount = parseInt(row.max_count) || 0;
                            // Some rows miss deck_count but still provide max_count/deck_inclusion_count.
                            // In that case infer at least 1 deck so coverage and max-copy badges stay consistent.
                            const deckCountWithThisCard = parsedDeckCount || parsedDeckInclusion || (parsedMaxCount > 0 ? 1 : 0);
                            const totalDecksInArchetype = parseInt(row.total_decks_in_archetype) || deckCountWithThisCard;
                            
                            /* ── Der Nenner der Abdeckung ────────────────────
                             *
                             * GEMESSEN am 07.09.2026 gegen die echten Dateien:
                             * die Abdeckungsplakette zeigte Werte bis 225 %.
                             * 501 von 4.115 Archetyp-Eintraegen hatten einen
                             * Zaehler ueber ihrem Nenner; mit gesetztem
                             * Archetyp-Filter waren 6 von 66 Archetypen ueber
                             * 100 %, z. B.
                             *
                             *   TEF-POR|Dragapult   Nenner 22, Zaehler 46
                             *
                             * Nachverfolgt: den Nenner 22 setzte die ERSTE Zeile
                             * dieses Schluessels (Quelle "Tournament", Karte
                             * POR 62). Den Zaehler 46 summierten spaeter zwei
                             * Zeilen der Quelle "Current Meta" — Dreepy TWM 128
                             * mit 20 von 20 Decks und Dreepy ASC 158 mit 46 von
                             * 46 Decks. Dieselbe Karte, derselbe Archetyp, zwei
                             * Schnappschuesse verschiedener Groesse.
                             *
                             * Die alte Deckelung `Math.min(totalDecksInArchetype,
                             * ...)` griff dabei ins Leere: sie deckelte gegen die
                             * Groesse DIESER Zeile (46), waehrend der Nenner aus
                             * einer anderen Zeile stammte (22).
                             *
                             * Zwei Aenderungen, beide ohne erfundene Zahl:
                             *   1. Der Nenner ist die GROESSTE gemeldete
                             *      Archetypgroesse — die einzige, die alle
                             *      beitragenden Zaehler tragen kann. Die erste
                             *      gelesene Zeile war willkuerlich.
                             *   2. Jede gemeldete Groesse und jede Quelle werden
                             *      mitgeschrieben. Melden die Quellen
                             *      verschiedene Groessen, sagt die Plakette das
                             *      (calculateDynamicCoverage -> uneinheitlich).
                             */
                            /* Die Erhebung dieser Zeile: Quelle + ROHES Label.
                             * Nach der Normalisierung heissen "Meta Live" und
                             * "Meta Play!" beide TEF-PBL; sie sind aber zwei
                             * getrennte Auswertungen mit eigenen Deckzahlen,
                             * und genau die duerfen nicht verschmelzen. */
                            const erhebungLabel = String(row.meta || row.format || '').trim() || resolvedMeta;
                            const erhebungId = `${source.name} / ${erhebungLabel}`;
                            let erhebung = window.erhebungen.get(erhebungId);
                            if (!erhebung) {
                                erhebung = {
                                    id: erhebungId,
                                    quelle: source.name,
                                    label: erhebungLabel,
                                    format: resolvedMeta,
                                    archetypen: new Map(), // archetypeKey -> Decks in dieser Erhebung
                                    decksGesamt: 0
                                };
                                window.erhebungen.set(erhebungId, erhebung);
                            }
                            const bisher = erhebung.archetypen.get(archetypeKey) || 0;
                            if (totalDecksInArchetype > bisher) {
                                erhebung.decksGesamt += (totalDecksInArchetype - bisher);
                                erhebung.archetypen.set(archetypeKey, totalDecksInArchetype);
                            }

                            let archetypEintrag = window.archetypeDeckCounts.get(archetypeKey);
                            if (!archetypEintrag) {
                                archetypEintrag = {
                                    totalDecks: 0,
                                    tournamentDates: new Set(),
                                    gemeldeteGroessen: new Set(),
                                    quellen: new Set()
                                };
                                window.archetypeDeckCounts.set(archetypeKey, archetypEintrag);
                            }
                            if (totalDecksInArchetype > 0) {
                                archetypEintrag.gemeldeteGroessen.add(totalDecksInArchetype);
                                archetypEintrag.quellen.add(source.name);
                            }
                            if (totalDecksInArchetype > archetypEintrag.totalDecks) {
                                totalDecksCount += (totalDecksInArchetype - archetypEintrag.totalDecks);
                                archetypEintrag.totalDecks = totalDecksInArchetype;
                            }

                            // Track tournament dates for this archetype
                            if (tournamentDate) {
                                archetypEintrag.tournamentDates.add(tournamentDate);
                            }
                            
                            // Track which archetype-decks this card appears in
                            if (!window.cardDeckCoverageMap.has(cardName)) {
                                window.cardDeckCoverageMap.set(cardName, {
                                    archetypesWithCard: new Map(), // Map<archetypeKey, {deckCount, tournamentDate, maxCount}>
                                    archetypes: new Set(),
                                    tournamentDates: new Set(), // All tournament dates where this card appeared
                                    setCode: row.set_code || null, // Store set code for release date lookup
                                    maxCountOverall: 0, // Track the overall maximum count across all archetypes
                                    /* Dieselben Zahlen wie in archetypesWithCard,
                                     * aber nach Erhebung getrennt. Nur diese
                                     * Ebene wird gerechnet — siehe die Notiz an
                                     * window.erhebungen weiter oben. */
                                    proErhebung: new Map() // Map<erhebungId, Map<archetypeKey, {deckCount, ...}>>
                                });
                            }
                            
                            const cardStats = window.cardDeckCoverageMap.get(cardName);
                            // Store set code if not already set (use first occurrence)
                            if (!cardStats.setCode && row.set_code) {
                                cardStats.setCode = row.set_code;
                            }
                            // Track tournament dates
                            if (tournamentDate) {
                                cardStats.tournamentDates.add(tournamentDate);
                            }
                            
                            // Track max_count (how many copies of this card are played in a single deck)
                            const maxCountInDeck = parseInt(row.max_count) || 0;
                            if (maxCountInDeck > cardStats.maxCountOverall) {
                                cardStats.maxCountOverall = maxCountInDeck;
                            }
                            
                            /* Store how many decks of this archetype have THIS SPECIFIC CARD.
                             * Multiple prints of the same card (e.g. PAL 172 + BRS 132 of
                             * Boss's Orders) are SUM-merged so the coverage reflects ALL
                             * decks playing ANY print — INNERHALB EINER ERHEBUNG.
                             *
                             * Ueber Erhebungen hinweg wird nicht mehr summiert. Die
                             * folgende Gesamtsumme in archetypesWithCard bleibt nur fuer
                             * die Druckwahl (deduplizierte Kartenliste) stehen, wo es um
                             * das haeufigste set_code geht und nicht um eine Quote; die
                             * Abdeckung liest ausschliesslich proErhebung. */
                            let erhebungKarten = cardStats.proErhebung.get(erhebungId);
                            if (!erhebungKarten) {
                                erhebungKarten = new Map();
                                cardStats.proErhebung.set(erhebungId, erhebungKarten);
                            }
                            const vorher = erhebungKarten.get(archetypeKey);
                            erhebungKarten.set(archetypeKey, {
                                deckCount: (vorher ? vorher.deckCount : 0) + deckCountWithThisCard,
                                tournamentDate: tournamentDate || (vorher ? vorher.tournamentDate : null),
                                maxCount: Math.max(maxCountInDeck, vorher ? vorher.maxCount : 0),
                                setCode: row.set_code || (vorher ? vorher.setCode : null)
                            });

                            const currentEntry = cardStats.archetypesWithCard.get(archetypeKey);
                            const currentCount = currentEntry ? currentEntry.deckCount : 0;
                            const combinedCount = currentCount + deckCountWithThisCard;
                            cardStats.archetypesWithCard.set(archetypeKey, {
                                deckCount: combinedCount,
                                tournamentDate: tournamentDate || (currentEntry ? currentEntry.tournamentDate : null),
                                maxCount: Math.max(maxCountInDeck, currentEntry ? currentEntry.maxCount : 0),
                                setCode: row.set_code || (currentEntry ? currentEntry.setCode : null)
                            });
                            cardStats.archetypes.add(cleanedArchetype);
                            
                            /* Die Haupt-Pokémon-Karte wird NICHT mehr hier gefuellt.
                             * hauptPokemonAusArchetyp() befragt die Kartennamen, und
                             * die stehen erst fest, wenn alle Quellen gelesen sind —
                             * mitten in der Schleife haette "Raging Bolt Ogerpon" je
                             * nach Zeilenreihenfolge mal "Raging Bolt" und mal
                             * "Raging" ergeben. Der Aufbau folgt unten in einem
                             * zweiten Durchgang. */

                            // Track archetype
                            window.allArchetypes.add(cleanedArchetype);
                            if (!window.archetypeCardsMap.has(cleanedArchetype)) {
                                window.archetypeCardsMap.set(cleanedArchetype, new Set());
                            }
                            window.archetypeCardsMap.get(cleanedArchetype).add(cardName);
                            
                            // Track meta
                            if (processedRows <= 3) {
                                devLog(`[Deck Coverage] Adding meta: "${resolvedMeta}" for card: ${cardName}`);
                            }
                            window.allMetas.add(resolvedMeta);
                            if (!window.metaCardsMap.has(resolvedMeta)) {
                                window.metaCardsMap.set(resolvedMeta, new Map());
                            }
                            const metaMap = window.metaCardsMap.get(resolvedMeta);
                            if (!metaMap.has(cardName)) {
                                metaMap.set(cardName, new Set());
                            }
                            if (row.set_code) {
                                metaMap.get(cardName).add(row.set_code);
                            }
                        });
                        
                        devLog(`[Deck Coverage] Processed ${processedRows} rows from ${source.name}`);
                        devLog(`[Deck Coverage] Loaded from ${source.name}`);
                    } catch (err) {
                        console.error(`[Deck Coverage] Error loading ${source.name} deck coverage:`, err);
                    }
                }
                
                // Set total unique decks from all sources combined
                window.totalUniqueDecks = totalDecksCount;

                /* Zweiter Durchgang: die Haupt-Pokémon. Erst jetzt stehen alle
                 * Kartennamen fest, die hauptPokemonAusArchetyp() befragt. */
                window.archetypMainPokemonMap = new Map();
                window.allMainPokemons = new Set();
                window.mainPokemonCardsMap = new Map();
                window.archetypeCardsMap.forEach((kartenDesArchetyps, archetyp) => {
                    const haupt = hauptPokemonAusArchetyp(archetyp);
                    if (!haupt) return;
                    window.allMainPokemons.add(haupt);
                    if (!window.mainPokemonCardsMap.has(haupt)) {
                        window.mainPokemonCardsMap.set(haupt, new Set());
                    }
                    const ziel = window.mainPokemonCardsMap.get(haupt);
                    kartenDesArchetyps.forEach(k => ziel.add(k));
                });

                devLog(`[Deck Coverage] Total unique decks: ${window.totalUniqueDecks}`);
                devLog(`[Deck Coverage] Cards with coverage data: ${window.cardDeckCoverageMap.size}`);
                devLog(`[Filter Data] Main Pokemons: ${window.allMainPokemons.size}, Archetypes: ${window.allArchetypes.size}, Metas: ${window.allMetas.size}`);
                
                // Log metas for debugging
                devLog(`[Filter Data] Available Metas:`, Array.from(window.allMetas).sort());
                if (window.metaCardsMap.size > 0) {
                    window.metaCardsMap.forEach((cardsMap, meta) => {
                        devLog(`  Meta "${meta}": ${cardsMap.size} unique cards`);
                    });
                }
                
            } catch (error) {
                console.error('Error loading deck coverage stats:', error);
            }
        }
        
        async function loadFormatsForCards() {
            try {
                const uniqueFormats = new Set();
                
                // 1. Load formats from current meta card data
                try {
                    const currentMetaRows = await loadCurrentMetaRowsWithFallback();
                    currentMetaRows.forEach(row => {
                        const format = normalizeTournamentFormatLabel(row.format || row.meta || '', row.set_code || '');
                        if (format && format !== 'Meta Live' && format !== 'Meta Play!') {
                            uniqueFormats.add(format);
                        }
                    });
                    devLog(`[Cards Tab] Loaded formats from current meta/fallback dataset`);
                } catch (err) {
                    console.warn('[Cards Tab] Could not load current_meta_card_data.csv:', err);
                }
                
                // 2. Load formats from tournament scraper JH overview
                try {
                    const response = await fetch(BASE_PATH + 'tournament_cards_data_overview.csv');
                    if (!response.ok) throw new Error(`HTTP ${response.status}`);
                    const csvText = await response.text();
                    
                    // Parse CSV (semicolon separated)
                    const lines = csvText.split('\n').filter(line => line.trim());
                    const headers = lines[0].split(';');
                    const formatIndex = headers.indexOf('format');
                    
                    if (formatIndex !== -1) {
                        // Extract unique format values
                        for (let i = 1; i < lines.length; i++) {
                            const cells = lines[i].split(';');
                            if (cells[formatIndex] && cells[formatIndex].trim()) {
                                const normalized = normalizeTournamentFormatLabel(cells[formatIndex].trim());
                                if (normalized && normalized !== 'Meta Live' && normalized !== 'Meta Play!') {
                                    uniqueFormats.add(normalized);
                                }
                            }
                        }
                        devLog(`[Cards Tab] Loaded formats from tournament overview`);
                    }
                } catch (err) {
                    console.warn('[Cards Tab] Could not load tournament_cards_data_overview.csv:', err);
                }

                // 3. Guarantee baseline known formats are available when data exists but misses labels.
                KNOWN_META_FORMAT_CODES.forEach(formatCode => uniqueFormats.add(formatCode));

                // Sort newest -> oldest by the latest set code in the format label.
                const getFormatSortTimestamp = (formatCode) => {
                    const code = String(formatCode || '').trim().toUpperCase();
                    if (!code) return 0;

                    const latestCode = code.includes('-') ? code.split('-').pop() : code;
                    const releaseDate = SET_RELEASE_DATES[latestCode] || SET_RELEASE_DATES[code] || SET_RELEASE_DATES.DEFAULT;
                    const ts = Date.parse(releaseDate || '');
                    return Number.isNaN(ts) ? 0 : ts;
                };

                const sortedFormats = Array.from(uniqueFormats).sort((a, b) => {
                    const tsDiff = getFormatSortTimestamp(b) - getFormatSortTimestamp(a);
                    if (tsDiff !== 0) return tsDiff;
                    return b.localeCompare(a);
                });
                window.cardFormatsData = {
                    formats: sortedFormats.map(format => ({
                        code: format,
                        name: format,
                        sets: [] // Will be populated if needed
                    }))
                };
                
                devLog(`[Cards Tab] Loaded ${sortedFormats.length} total unique formats:`, sortedFormats);
            } catch (error) {
                console.error('[Cards Tab] Error loading formats:', error);
                window.cardFormatsData = { formats: [] };
            }
        }
        
        function populateMetaFormatFilter() {
            const container = document.getElementById('metaFormatOptions');
            if (!container) return;
            
            // Keep existing base options (Total, all playables, City League)
            // Add formats dynamically
            if (window.cardFormatsData && window.cardFormatsData.formats && window.cardFormatsData.formats.length > 0) {
                window.cardFormatsData.formats.forEach(format => {
                    const label = document.createElement('label');
                    label.className = 'label-block';
                    label.innerHTML = `<input type="checkbox" value="meta:${escapeHtml(format.code)}" onchange="filterAndRenderCards()"> ${escapeHtml(format.name)}`;
                    container.appendChild(label);
                });
                devLog(`[Cards Tab] Populated ${window.cardFormatsData.formats.length} formats in filter`);
            } else {
                console.warn('[Cards Tab] No formats available to populate');
            }
        }

        function populateRarityFilter(cards) {
            const container = document.getElementById('rarityFilterOptions');
            if (!container) return;

            const preferredOrder = [
                'Common',
                'Uncommon',
                'Rare',
                'Holo Rare',
                'Double Rare',
                'Triple Rare',
                'Ultra Rare',
                'Illustration Rare',
                'Special Illustration Rare',
                'Secret Rare',
                'Hyper Rare',
                'Promo'
            ];

            const uniqueRarities = Array.from(new Set((cards || [])
                .map(card => String(card?.rarity || '').trim())
                .filter(rarity => rarity && rarity.toLowerCase() !== 'rarity')));

            uniqueRarities.sort((a, b) => {
                const idxA = preferredOrder.findIndex(v => v.toLowerCase() === a.toLowerCase());
                const idxB = preferredOrder.findIndex(v => v.toLowerCase() === b.toLowerCase());
                if (idxA !== -1 && idxB !== -1) return idxA - idxB;
                if (idxA !== -1) return -1;
                if (idxB !== -1) return 1;
                return a.localeCompare(b);
            });

            container.innerHTML = uniqueRarities.map(rarity => (
                `<label class="label-block"><input type="checkbox" value="${escapeHtml(rarity)}" onchange="filterAndRenderCards()"> ${escapeHtml(rarity)}</label>`
            )).join('');
        }

        function populateCategoryFilter() {
            const container = document.getElementById('categoryFilterOptions');
            if (!container) return;

            const categories = [
                { value: 'pokemon_all', i18nKey: 'cdb.catPokemonAll', label: 'Pokemon (All)' },
                { value: 'supporter', i18nKey: 'cdb.catSupporter', label: 'Supporter' },
                { value: 'item', i18nKey: 'cdb.catItem', label: 'Item' },
                { value: 'tool', i18nKey: 'cdb.catTool', label: 'Pokemon Tool' },
                { value: 'stadium', i18nKey: 'cdb.catStadium', label: 'Stadium' },
                { value: 'special_energy', i18nKey: 'cdb.catSpecialEnergy', label: 'Special Energy' },
                { value: 'basic_energy', i18nKey: 'cdb.catBasicEnergy', label: 'Basic Energy' }
            ];

            container.innerHTML = categories.map(category => (
                `<label class="label-block"><input type="checkbox" value="${category.value}" onchange="filterAndRenderCards()"> <span data-i18n="${category.i18nKey}">${category.label}</span></label>`
            )).join('');

            if (typeof updateTranslationsInDOM === 'function') {
                try { updateTranslationsInDOM(); } catch (_) {}
            }
        }

        // Load Pokédex → TCG element type mapping (Fire, Water, Grass, etc.)
        async function loadPokemonTypeMap() {
            if (window.pokemonTypeMap) return;
            try {
                const resp = await fetch('data/pokemon_type_map.json');
                if (!resp.ok) throw new Error(`HTTP ${resp.status}`);
                window.pokemonTypeMap = await resp.json();
                devLog(`[Cards Tab] Loaded pokemon_type_map.json: ${Object.keys(window.pokemonTypeMap).length} entries`);
            } catch (e) {
                console.warn('[Cards Tab] Could not load pokemon_type_map.json:', e.message);
                window.pokemonTypeMap = {};
            }
        }

        // Lazy-loader for data/energy_type_map.json (~400 KB, ~17k
        // entries keyed by "SET::NUMBER" → "Grass" / "Fire" / etc.).
        // The chunked card-data files have historically lost the
        // energy_type field on auto-update — `cards_chunk_standard.json`
        // and friends are regenerated weekly without it, so picking
        // Fighting under Element Type filtered out every card. This
        // map is a tertiary fallback: when card.energy_type is missing
        // we look the print up here. File is small enough to load
        // once and cache forever per session.
        async function _ensureEnergyTypeMap() {
            if (window._energyTypeMap) return window._energyTypeMap;
            if (window._energyTypeMapPromise) return await window._energyTypeMapPromise;
            window._energyTypeMapPromise = fetch('./data/energy_type_map.json', { cache: 'force-cache' })
                .then(r => r.ok ? r.json() : null)
                .catch(() => null)
                .then(map => {
                    window._energyTypeMap = map || {};
                    return window._energyTypeMap;
                });
            return window._energyTypeMapPromise;
        }

        // Kick off the load early so the map is ready by the time
        // the user starts clicking element-type checkboxes.
        if (typeof window !== 'undefined') {
            _ensureEnergyTypeMap().catch(() => null);
        }

        // Get TCG element type for a card (Fire, Water, Grass, etc.)
        function getCardElementType(card) {
            if (!card) return null;
            // Primary: use energy_type from card data (scraped from Limitless ptcg-symbol)
            if (card.energy_type) return card.energy_type;
            // Secondary: energy_type_map.json keyed by "SET::NUMBER".
            // Carries energy_type for every Pokémon print even when the
            // chunked card data has dropped the field. Loaded async on
            // page init; will be the empty object until the fetch
            // resolves, in which case we fall through to the pokedex-
            // map path below.
            const map = (typeof window !== 'undefined') ? window._energyTypeMap : null;
            if (map && card.set && card.number != null) {
                const key = `${String(card.set).toUpperCase()}::${String(card.number)}`;
                const v = map[key];
                if (v) return v;
            }
            // Fallback: PokeAPI type map by pokedex number
            if (window.pokemonTypeMap) {
                const dex = card.pokedex_number;
                if (dex) return window.pokemonTypeMap[String(dex)] || null;
            }
            return null;
        }

        /* UI-156: Stage-Filter. Stufe einer Pokémon-Karte aus card.type; Vorsatzbuchstaben
           (D/M/W = Dunkel, Mega, ...) zählen zur Stufe, "Mega Evolution", V, VMAX usw. sind keine. */
        function cardStageOf(card) {
            const m = /^[A-Z]?(Basic|Stage 1|Stage 2)$/.exec(String((card && card.type) || '').trim());
            if (!m) return null;
            return m[1] === 'Basic' ? 'basic' : (m[1] === 'Stage 1' ? 'stage1' : 'stage2');
        }

        function populateStageFilter() {
            const container = document.getElementById('stageFilterOptions');
            if (!container) return;
            const stufen = [
                { value: 'basic', label: t('cdb.stageBasic') },
                { value: 'stage1', label: 'Stage 1' },
                { value: 'stage2', label: 'Stage 2' }
            ];
            container.innerHTML = stufen.map(st => (
                `<label class="label-block"><input type="checkbox" value="${st.value}" onchange="filterAndRenderCards()"> ${escapeHtml(st.label)}</label>`
            )).join('');
        }

        /* UI-156: Regulation-Mark-Filter. Marken kommen aus data/regulation_marks.json,
           verbunden wird nur über (Set, Nummer), nie über den Namen. Karten ohne Marke
           in den Daten fallen heraus, solange eine Marke gewählt ist. */
        function regMarkOfCard(card, markenK, druckMarkeFn) {
            if (!card || !markenK || typeof druckMarkeFn !== 'function') return null;
            const set = String(card.set || '').toUpperCase();
            const nr = String(card.number || '');
            if (!set || !nr) return null;
            return druckMarkeFn(markenK, set + '-' + nr) || null;
        }

        function regMarkIndexKontext(daten, lib) {
            if (!daten || !daten.marks || !lib || typeof lib.kontext !== 'function') return null;
            const sets = Object.keys(daten.marks).reduce((a, m) => a.concat(Object.keys(daten.marks[m] || {})), []);
            for (const set of sets) {
                const k = lib.kontext(daten, set);
                if (k) return k;
            }
            return null;
        }

        function populateRegMarkFilter() {
            const container = document.getElementById('regMarkFilterOptions');
            if (!container) return;
            const marken = ['G', 'H', 'I', 'J'];
            container.innerHTML = marken.map(m => (
                `<label class="label-block"><input type="checkbox" value="${m}" onchange="filterAndRenderCards()"> ${m}</label>`
            )).join('');
            _regMarkenLaden();
        }

        function populateElementTypeFilter() {
            const container = document.getElementById('elementTypeFilterOptions');
            if (!container) return;

            /* BEFUND (Abnahmerunde 30.08.2026): die Energietypen standen
               als einzige Liste im Filter auf Englisch, waehrend die
               Kategorie-Liste direkt darueber vollstaendig deutsch ist.
               Auf den deutschen Karten heissen sie Pflanze, Feuer,
               Wasser, Elektro, Psycho, Kampf, Finsternis, Metall,
               Drache, Farblos — das ist kein Szene-Denglisch, sondern
               der aufgedruckte Name. Der `value` bleibt englisch, weil
               die Filterlogik und die Kartendaten darauf laufen. */
            const elementTypes = [
                { value: 'Grass', label: t('cards.energyGrass'), color: '#78C850' },
                { value: 'Fire', label: t('cards.energyFire'), color: '#F08030' },
                { value: 'Water', label: t('cards.energyWater'), color: '#6890F0' },
                { value: 'Lightning', label: t('cards.energyLightning'), color: '#F8D030' },
                { value: 'Psychic', label: t('cards.energyPsychic'), color: '#F85888' },
                { value: 'Fighting', label: t('cards.energyFighting'), color: '#C03028' },
                { value: 'Darkness', label: t('cards.energyDarkness'), color: '#705848' },
                { value: 'Metal', label: t('cards.energyMetal'), color: '#B8B8D0' },
                { value: 'Dragon', label: t('cards.energyDragon'), color: '#7038F8' },
                { value: 'Colorless', label: t('cards.energyColorless'), color: '#A8A878' }
            ];

            container.innerHTML = elementTypes.map(et => (
                `<label class="label-block"><input type="checkbox" value="${et.value}" onchange="filterAndRenderCards()"> ${escapeHtml(et.label)}</label>`
            )).join('');
        }

        function populateDeckCoverageFilter() {
            const container = document.getElementById('deckCoverageFilterOptions');
            if (!container) return;

            // Das globale Coverage-Maximum liegt strukturell bei ~84,86 %
            // (Boss's Orders, 1244/1466 Decks). Die frueheren Optionen
            // '>= 90%' und '100%' konnten deshalb NIE treffen (0 Karten) —
            // entfernt (Audit 2, F07, gemessen 21.08.2026).
            const thresholds = [
                { value: '50', label: '>= 50%' },
                { value: '70', label: '>= 70%' }
            ];

            container.innerHTML = thresholds.map(threshold => (
                `<label class="label-block"><input type="radio" name="deckCoverageFilter" value="${threshold.value}" onchange="filterAndRenderCards()"> ${threshold.label}</label>`
            )).join('');
        }
        
        function kartenSetsNeuesteZuerst(sets, ordnung) {
            const o = ordnung || {};
            const rang = s => o[s] || o[String(s).toUpperCase()] || o[String(s).toLowerCase()] || 0;
            return sets.map((s, i) => ({ s, i, r: rang(s) }))
                .sort((a, b) => (b.r - a.r) || (a.i - b.i))
                .map(x => x.s);
        }
        window.kartenSetsNeuesteZuerst = kartenSetsNeuesteZuerst;

        async function populateSetFilter(cards) {
            const container = document.getElementById('setFilterOptions');
            if (!container) return;
            
            try {
                // Load pokemon_sets_mapping.csv to get proper set order (newest first)
                const response = await fetch('data/pokemon_sets_mapping.csv');
                if (!response.ok) throw new Error(`HTTP ${response.status}`);
                const csvText = await response.text();
                const lines = csvText.split('\n').filter(line => line.trim() && !line.startsWith('set_code'));
                
                // Extract set codes in order (already sorted newest to oldest in CSV)
                const orderedSets = lines.map(line => {
                    const parts = line.split(',');
                    return parts[0]?.trim();
                }).filter(set => set);
                
                // Get unique English sets from cards only
                const availableSets = new Set();
                cards.forEach(c => {
                    if (c && c.set && c.set !== 'set' && window.englishSetCodes && window.englishSetCodes.has(c.set)) {
                        availableSets.add(c.set);
                    }
                });
                
                // Filter ordered sets to only include those that exist in cards (and are English)
                let setsToShow = orderedSets.filter(set => availableSets.has(set));
                /* UI-94 (Hausi 07.10.2026: „Neueste Sets zuerst“): die Mapping-Datei fuehrt
                   neue Sets (PBL, 30C) am Ende — gemessen 07.10.: 30C stand als letztes. Die
                   Reihenfolge kommt jetzt aus derselben Set-Ordnung wie die Kartenliste
                   (window.setOrderMap, neuestes zuerst); Sets ohne Eintrag behalten ihren Platz. */
                setsToShow = kartenSetsNeuesteZuerst(setsToShow, window.setOrderMap);
                
                devLog(`[Cards Tab] Showing ${setsToShow.length} English sets (newest first)`);
                
                container.innerHTML = '';
                setsToShow.forEach(set => {
                    const label = document.createElement('label');
                    label.className = 'label-block';
                    label.innerHTML = `<input type="checkbox" value="${escapeHtml(set)}" onchange="filterAndRenderCards()"> ${escapeHtml(set)}`;
                    container.appendChild(label);
                });
            } catch (error) {
                console.error('[Cards Tab] Error loading set order:', error);
                // Fallback: Get only English sets, alphabetically
                const sets = [...new Set(cards
                    .filter(c => c && c.set && c.set !== 'set' && window.englishSetCodes && window.englishSetCodes.has(c.set))
                    .map(c => c.set)
                )].sort();
                
                container.innerHTML = '';
                sets.forEach(set => {
                    const label = document.createElement('label');
                    label.className = 'label-block';
                    label.innerHTML = `<input type="checkbox" value="${escapeHtml(set)}" onchange="filterAndRenderCards()"> ${escapeHtml(set)}`;
                    container.appendChild(label);
                });
            }
        }
        
        function populateMainPokemonFilter() {
            const container = document.getElementById('mainPokemonList');
            if (!container || !window.allMainPokemons) return;
            
            // Sort alphabetically
            const sortedMainPokemons = Array.from(window.allMainPokemons).sort();
            
            // Store all items for search filtering
            window.mainPokemonFilterItems = [];
            
            container.innerHTML = '';
            sortedMainPokemons.forEach(pokemon => {
                const label = document.createElement('label');
                label.className = 'label-block';
                label.innerHTML = `<input type="checkbox" value="${escapeHtml(pokemon)}" onchange="filterArchetypesByMainPokemon(); filterAndRenderCards()"> ${escapeHtml(pokemon)}`;
                container.appendChild(label);
                window.mainPokemonFilterItems.push({ element: label, name: pokemon.toLowerCase() });
            });
            
            devLog(`[Cards Tab] Populated ${sortedMainPokemons.length} main pokemons`);
        }
        
        function populateArchetypeFilter() {
            const container = document.getElementById('archetypeList');
            if (!container || !window.allArchetypes) return;
            
            // Sort alphabetically
            const sortedArchetypes = Array.from(window.allArchetypes).sort();
            
            // Store all items for search filtering
            window.archetypeFilterItems = [];
            window.allArchetypeItems = []; // Store all archetypes for filtering
            
            container.innerHTML = '';
            sortedArchetypes.forEach(archetype => {
                const label = document.createElement('label');
                label.className = 'label-block';
                label.innerHTML = `<input type="checkbox" value="${escapeHtml(archetype)}" onchange="filterAndRenderCards()"> ${escapeHtml(archetype)}`;
                container.appendChild(label);
                const item = { element: label, name: archetype.toLowerCase(), archetype: archetype };
                window.archetypeFilterItems.push(item);
                window.allArchetypeItems.push(item);
            });
            
            devLog(`[Cards Tab] Populated ${sortedArchetypes.length} archetypes`);
        }
        
        function filterArchetypesByMainPokemon() {
            if (!window.allArchetypeItems) return;
            
            // Get selected main pokemons
            const selectedMainPokemons = Array.from(document.querySelectorAll('#mainPokemonList input:checked')).map(cb => cb.value.toLowerCase());
            
            // If no main pokemon selected, show all archetypes
            if (selectedMainPokemons.length === 0) {
                window.archetypeFilterItems = window.allArchetypeItems.slice();
                window.allArchetypeItems.forEach(item => {
                    item.element.classList.remove('d-none');
                });
                // Reset search filter
                filterArchetypeList();
                return;
            }
            
            // Filter archetypes that contain any of the selected main pokemons
            window.allArchetypeItems.forEach(item => {
                const archetypeLower = item.name;
                let matches = false;
                
                for (const mainPokemon of selectedMainPokemons) {
                    if (archetypeLower.includes(mainPokemon)) {
                        matches = true;
                        break;
                    }
                }
                
                if (matches) {
                    item.element.classList.remove('d-none');
                } else {
                    item.element.classList.add('d-none');
                    // Uncheck if hidden
                    const checkbox = item.element.querySelector('input[type="checkbox"]');
                    if (checkbox && checkbox.checked) {
                        checkbox.checked = false;
                    }
                }
            });
            
            // Update archetypeFilterItems to only include visible items for search
            window.archetypeFilterItems = window.allArchetypeItems.filter(item => !item.element.classList.contains('d-none'));
            
            // Apply current search filter
            filterArchetypeList();
            
            devLog(`[Cards Tab] Filtered archetypes by main pokemon: ${selectedMainPokemons.join(', ')} - ${window.archetypeFilterItems.length} visible`);
        }
        
        function populateMetaFilter() {
            const container = document.getElementById('metaFormatOptions');
            if (!container || !window.allMetas) return;
            
            const normalizeMetaCode = (meta) => String(meta || '').trim().toUpperCase();
            const isValidMetaCode = (meta) => {
                const code = normalizeMetaCode(meta);
                if (!/^[A-Z0-9]{3}-[A-Z0-9]{3}$/.test(code)) return false;
                const parts = code.split('-');
                if (parts.length !== 2) return false;
                if (parts[0] === parts[1]) return false; // e.g. SVI-SVI
                return true;
            };

            const getMetaTimestamp = (meta) => {
                const code = normalizeMetaCode(meta);
                const latest = code.includes('-') ? code.split('-').pop() : code;
                /* UI-94: Formate ohne festes Datum (TEF-30C, TEF-MEM) landeten am Ende —
                   zuerst die Set-Ordnung aus den Daten, erst dann die Datumstabelle. */
                const ord = window.setOrderMap || {};
                const rang = ord[latest] || ord[latest.toLowerCase()];
                if (rang) return 1e13 + rang;
                const dateStr = SET_RELEASE_DATES[latest] || SET_RELEASE_DATES[code] || SET_RELEASE_DATES.DEFAULT;
                const ts = Date.parse(dateStr || '');
                return Number.isNaN(ts) ? 0 : ts;
            };

            // Keep only valid tournament windows and sort newest -> oldest.
            const sortedMetas = Array.from(window.allMetas)
                .map(normalizeMetaCode)
                .filter(isValidMetaCode)
                .sort((a, b) => {
                    const tsDiff = getMetaTimestamp(b) - getMetaTimestamp(a);
                    if (tsDiff !== 0) return tsDiff;
                    return b.localeCompare(a);
                });
            
            // Add separator before metas
            const separator = document.createElement('div');
            separator.className = 'meta-filter-separator';
            // BEFUND (Abnahmerunde 30.08.2026): fest verdrahtetes Englisch
            // mitten im sonst deutschen Filterfeld — direkt ueber
            // "Meta / Format" und den deutschen Set-Kuerzeln.
            separator.innerHTML = '<strong class="label-block meta-filter-title">'
                + escapeHtml(t('cards.tournamentFormats')) + '</strong>';
            container.appendChild(separator);
            
            sortedMetas.forEach(meta => {
                const label = document.createElement('label');
                label.className = 'label-block';
                label.innerHTML = `<input type="checkbox" value="meta:${escapeHtml(meta)}" onchange="filterAndRenderCards()"> ${escapeHtml(meta)}`;
                container.appendChild(label);
            });
            
            devLog(`[Cards Tab] Populated ${sortedMetas.length} metas in Meta/Format filter`);
        }
        
        function filterMainPokemonList() {
            if (!window.mainPokemonFilterItems) return;
            
            const searchInput = document.getElementById('mainPokemonSearch');
            const searchTerm = searchInput ? searchInput.value.toLowerCase() : '';
            
            window.mainPokemonFilterItems.forEach(item => {
                if (searchTerm === '' || item.name.includes(searchTerm)) {
                    item.element.classList.remove('d-none');
                } else {
                    item.element.classList.add('d-none');
                }
            });
        }
        
        function filterArchetypeList() {
            // Get all archetype items (respecting main pokemon filter)
            const itemsToFilter = window.archetypeFilterItems || [];
            
            const searchInput = document.getElementById('archetypeSearch');
            const searchTerm = searchInput ? searchInput.value.toLowerCase() : '';
            
            // Filter within currently visible items (after main pokemon filter)
            itemsToFilter.forEach(item => {
                if (searchTerm === '' || item.name.includes(searchTerm)) {
                    item.element.classList.remove('d-none');
                } else {
                    item.element.classList.add('d-none');
                }
            });
        }
        
        function setupCardFilters() {
            if (!window.scheduleFilterAndRenderCards) {
                let cardFilterDebounceTimer = null;
                window.scheduleFilterAndRenderCards = function(delay = 260) {
                    if (cardFilterDebounceTimer) {
                        clearTimeout(cardFilterDebounceTimer);
                    }
                    cardFilterDebounceTimer = setTimeout(() => {
                        filterAndRenderCards();
                    }, delay);
                };
            }

            if (window._cardsFilterEventsBound) {
                return;
            }
            window._cardsFilterEventsBound = true;

            const searchInput = document.getElementById('cardSearch');
            
            // Debounced autocomplete to avoid excessive DOM updates per keystroke
            let _autocompleteDebounce = null;
            function scheduleAutocomplete(value) {
                clearTimeout(_autocompleteDebounce);
                _autocompleteDebounce = setTimeout(() => showCardAutocomplete(value), 120);
            }
            
            // Search input with autocomplete
            if (searchInput) {
                // Show autocomplete on input (debounced)
                searchInput.addEventListener('input', (e) => {
                    scheduleAutocomplete(e.target.value);
                    window.scheduleFilterAndRenderCards();
                });
                
                // Hide autocomplete on blur (with delay to allow clicking)
                searchInput.addEventListener('blur', () => {
                    setTimeout(() => hideCardAutocomplete(), 200);
                });
                
                // Hide autocomplete on ESC
                searchInput.addEventListener('keydown', (e) => {
                    if (e.key === 'Escape') {
                        hideCardAutocomplete();
                    } else if (e.key === 'ArrowDown') {
                        const firstItem = document.querySelector('#cardSearchAutocomplete .cards-autocomplete-item');
                        if (firstItem) {
                            e.preventDefault();
                            firstItem.focus({ preventScroll: true });
                        }
                    }
                });

                searchInput.setAttribute('aria-autocomplete', 'list');
                searchInput.setAttribute('aria-controls', 'cardSearchAutocomplete');
            }
            
            // Coverage radio buttons: clicking an already-selected radio deselects it
            document.querySelectorAll('#deckCoverageFilterOptions input[type="radio"]').forEach(radio => {
                radio.addEventListener('click', function() {
                    if (this.dataset.wasChecked === 'true') {
                        this.checked = false;
                        this.dataset.wasChecked = 'false';
                        window.scheduleFilterAndRenderCards(80);
                    } else {
                        document.querySelectorAll('#deckCoverageFilterOptions input[type="radio"]').forEach(r => r.dataset.wasChecked = 'false');
                        this.dataset.wasChecked = 'true';
                    }
                });
            });

            window.addEventListener('resize', () => {
                initializeCardsFilterPanel();
            }, { passive: true });
        }
        
        function showCardAutocomplete(searchTerm) {
            const dropdown = document.getElementById('cardSearchAutocomplete');
            if (!dropdown || !window.allCardsData) return;
            
            // Hide if search is too short
            if (!searchTerm || searchTerm.length < 2) {
                hideCardAutocomplete();
                return;
            }
            
            const lowerSearch = searchTerm.toLowerCase().trim();
            // Multi-token AND: "Pad POR" → card must match both 'pad' and
            // 'por' across name / set / number, so the autocomplete stays
            // in sync with the omni-search filter below.
            const tokens = lowerSearch.split(/\s+/).filter(Boolean);

            // Find matching cards (limit to 15 suggestions)
            const matches = [];
            const nameSet = new Set(); // Avoid duplicate names

            for (const card of window.allCardsData) {
                if (!card.name || nameSet.has(card.name)) continue;

                const haystack = [
                    (card.name || '').toLowerCase(),
                    (card.name_en || '').toLowerCase(),
                    (card.name_de || '').toLowerCase(),
                    (card.set || '').toLowerCase(),
                    String(card.number || '').toLowerCase()
                ].join(' ');

                if (tokens.every(t => haystack.includes(t))) {
                    matches.push(card);
                    nameSet.add(card.name);

                    if (matches.length >= 15) break;
                }
            }
            
            if (matches.length === 0) {
                hideCardAutocomplete();
                return;
            }
            
            // Build dropdown HTML
            dropdown.innerHTML = matches.map(card => {
                // Count how many versions exist
                const versions = window.allCardsData.filter(c => c.name === card.name).length;
                const cardNameEsc = escapeHtmlAttr(escapeJsStr(card.name));
                
                return `
                    <div class="cards-autocomplete-item" role="option" tabindex="0" onclick="selectCardFromAutocomplete('${cardNameEsc}')" onkeydown="handleCardAutocompleteKeydown(event, '${cardNameEsc}')" aria-label="Select ${escapeHtml(card.name)} from autocomplete">
                        <img src="${card.image_url}" alt="${escapeHtml(card.name)}" loading="lazy">
                        <div class="cards-autocomplete-item-info">
                            <div class="cards-autocomplete-item-name">${escapeHtml(card.name)}</div>
                            <div class="cards-autocomplete-item-meta">${escapeHtml(card.set)} ${escapeHtml(card.number)} · ${escapeHtml(card.type || 'Unknown')}</div>
                        </div>
                        <div class="cards-autocomplete-count">${versions} version${versions > 1 ? 's' : ''}</div>
                    </div>
                `;
            }).join('');
            
            dropdown.setAttribute('role', 'listbox');
            dropdown.setAttribute('aria-hidden', 'false');
            dropdown.classList.remove('d-none');
        }
        
        function hideCardAutocomplete() {
            const dropdown = document.getElementById('cardSearchAutocomplete');
            if (dropdown) {
                dropdown.classList.add('d-none');
                dropdown.setAttribute('aria-hidden', 'true');
            }
        }

        function handleCardAutocompleteKeydown(event, cardName) {
            if (event.key === 'Enter' || event.key === ' ') {
                event.preventDefault();
                selectCardFromAutocomplete(cardName);
                return;
            }

            if (event.key === 'Escape') {
                event.preventDefault();
                hideCardAutocomplete();
                const searchInput = document.getElementById('cardSearch');
                if (searchInput) searchInput.focus({ preventScroll: true });
                return;
            }

            if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
                event.preventDefault();
                const items = Array.from(document.querySelectorAll('#cardSearchAutocomplete .cards-autocomplete-item'));
                const currentIndex = items.indexOf(event.currentTarget);
                if (currentIndex === -1 || items.length === 0) return;
                const delta = event.key === 'ArrowDown' ? 1 : -1;
                const nextIndex = (currentIndex + delta + items.length) % items.length;
                items[nextIndex].focus({ preventScroll: true });
            }
        }
        window.handleCardAutocompleteKeydown = handleCardAutocompleteKeydown;
        
        function selectCardFromAutocomplete(cardName) {
            const searchInput = document.getElementById('cardSearch');
            if (searchInput) {
                searchInput.value = cardName;
                hideCardAutocomplete();
                filterAndRenderCards();
            }
        }
        
        function resetCardFilters() {
            // Card search
            const searchInput = document.getElementById('cardSearch');
            if (searchInput) searchInput.value = '';
            
            // Main Pokemon search
            const mainPokemonSearch = document.getElementById('mainPokemonSearch');
            if (mainPokemonSearch) {
                mainPokemonSearch.value = '';
                filterMainPokemonList();
            }
            
            // Archetype search
            const archetypeSearch = document.getElementById('archetypeSearch');
            if (archetypeSearch) {
                archetypeSearch.value = '';
                filterArchetypeList();
            }
            
            // Uncheck all checkboxes and coverage radios
            const allCheckboxes = document.querySelectorAll('.cards-filter-options input[type="checkbox"], #mainPokemonList input[type="checkbox"], #archetypeList input[type="checkbox"]');
            allCheckboxes.forEach(cb => cb.checked = false);
            document.querySelectorAll('#deckCoverageFilterOptions input[type="radio"]').forEach(r => r.checked = false);
            
            // Reset archetype filter (show all archetypes again)
            filterArchetypesByMainPokemon();
            
            // Reset pagination and show all mode
            currentCardsPage = 1;
            showAllCards = false;
            
            // Check "Total" radio by default
            const totalRadio = document.querySelector('#metaFormatOptions input[name="baseMetaFilter"][value="total"]');
            if (totalRadio) totalRadio.checked = true;
            
            filterAndRenderCards();
        }
        
        // Japanische Sets sind NIE international legal — auch dann nicht,
        // wenn ihr Rang mitten im internationalen Fenster liegt.
        //
        // BEFUND (23.08.2026): data/sets.json fuehrt M4 = 152 und M5 = 153
        // zwischen POR (151) und CRI (154). Der Rangbereich unten zog sie
        // damit als "legal" herein, und in den ausgelieferten Chunks stehen
        // 83 M4-, 81 M5- und 76 M6-Karten. Die Kartendatenbank zeigte sie im
        // Standardformat an — doppelt sogar, denn dieselben Karten stehen
        // international unter CRI und PBL schon drin. Nachgemessen an den
        // Kartenlisten: M4 deckt sich zu 95 % mit CRI, M5 zu 94 % mit PBL.
        // Es sind dieselben Karten unter japanischem Setnamen.
        //
        // Keine gepflegte Sperrliste: die Kartendaten wissen es selbst. Jede
        // Karte aus M4/M5/M6 traegt jp_only, und die Trennung ist sauber —
        // genau diese drei Sets bestehen zu 100 % aus jp_only-Karten,
        // waehrend die beidseitigen Promo-Sets gemischt sind (SMP 31 %,
        // SVP 22 %, SP 11 %, HSP 22 %) und legal bleiben muessen.
        //
        // Eine Sperrliste waere ausserdem schon morgen unvollstaendig: M6
        // faellt heute nur deshalb heraus, weil PBL zufaellig das neueste
        // internationale Set ist.
        let _jpOnlySetCache = null;
        function getJapaneseOnlySetCodes() {
            if (_jpOnlySetCache) return _jpOnlySetCache;
            const daten = (typeof window !== 'undefined' && window.allCardsData) || [];
            if (!daten.length) return new Set();   // noch nicht geladen: nichts sperren
            const gesamt = new Map();
            const nurJp = new Map();
            for (const karte of daten) {
                const code = (karte && karte.set ? String(karte.set) : '').toUpperCase();
                if (!code) continue;
                gesamt.set(code, (gesamt.get(code) || 0) + 1);
                if (karte.jp_only) nurJp.set(code, (nurJp.get(code) || 0) + 1);
            }
            const raus = new Set();
            for (const [code, n] of gesamt) {
                if (n > 0 && nurJp.get(code) === n) raus.add(code);
            }
            _jpOnlySetCache = raus;
            return raus;
        }
        if (typeof window !== 'undefined') {
            window.getJapaneseOnlySetCodes = getJapaneseOnlySetCodes;
        }

        /* UI-54 (01.10.2026): "Alle Drucke + Meta" liess SVP und SVE pauschal
           durch den Set-Filter, obwohl die Regulierungsmarke je Druck gilt
           (Iono PAF 80 / SVP 124 ist Marke G, rotiert; SVP 87 ist H, legal).
           Die Marken stehen in data/regulation_marks.json (DA-28), die
           Rechnung teilt sich die Kartenuebersicht mit den Archetyp-Boxen
           (window.ArchetypBox.marken). Ein Druck OHNE Marke in den Daten
           (SVE-Energien) bleibt bei der alten Regel. Verbunden wird nur ueber
           (Set, Nummer). */
        const _REG_PROMO_SETS = { SVP: 1, SVE: 1, MEP: 1 };
        let _regMarkenDaten;   // undefined: nicht geholt, null: nicht ladbar

        function _regMarkenLaden() {
            if (_regMarkenDaten !== undefined || typeof fetch !== 'function') return;
            _regMarkenDaten = null;
            fetch(BASE_PATH + 'regulation_marks.json').then(r => (r.ok ? r.json() : null)).then(d => {
                _regMarkenDaten = d && d.marks ? d : null;
                if (_regMarkenDaten && typeof filterAndRenderCards === 'function') filterAndRenderCards();
            }).catch(() => { _regMarkenDaten = null; });
        }

        /* kontexte: [{ index, legal:Set }] je gewaehltem Format. */
        function _regPromoPasst(card, kontexte, druckMarke) {
            const set = String((card && card.set) || '').toUpperCase();
            if (!_REG_PROMO_SETS[set] || !kontexte || !kontexte.length || typeof druckMarke !== 'function') return true;
            let markiert = false;
            for (const k of kontexte) {
                const m = druckMarke(k, set + '-' + String(card.number || ''));
                if (!m) return true;                 // keine Marke bekannt: alte Regel
                markiert = true;
                if (k.legal.has(m)) return true;
            }
            return !markiert;
        }

        function getFormatLegalSetCodes(formatCode) {
            const map = window.setOrderMap;
            if (!map || !formatCode) return null;
            const parts = formatCode.split('-');
            if (parts.length !== 2) return null;
            const startOrder = map[parts[0].toUpperCase()];
            const endOrder = map[parts[1].toUpperCase()];
            if (startOrder == null || endOrder == null) return null;
            const minOrder = Math.min(startOrder, endOrder);
            const maxOrder = Math.max(startOrder, endOrder);
            const japanisch = getJapaneseOnlySetCodes();
            const legalSets = new Set();
            for (const [code, order] of Object.entries(map)) {
                if (japanisch.has(code)) continue;
                if (order >= minOrder && order <= maxOrder) legalSets.add(code);
            }
            // Promo & energy sets from current era are always Standard-legal
            ['SVP', 'SVE'].forEach(code => { if (map[code] != null) legalSets.add(code); });
            return legalSets;
        }

                function filterAndRenderCards(options = {}) {
          try {
            if (!window.allCardsData || window.allCardsData.length === 0) {
                console.warn('[Cards Tab] No cards loaded yet');
                const content = document.getElementById('cardsContent');
                const resultsInfo = document.getElementById('cardResultsInfo');
                const _safeT = (key, fallback) => {
                    if (typeof t === 'function') {
                        const v = t(key);
                        if (v && v !== key) return v;
                    }
                    return fallback;
                };
                if (content) {
                    content.innerHTML = getEmptyStateBoxHtml({
                        title: _safeT('cdb.noCardsLoaded', 'No Cards Loaded'),
                        description: _safeT('cdb.noCardsLoadedDesc', 'Check your data files or reload the page.'),
                        icon: 'pokeball'
                    });
                }
                if (resultsInfo) {
                    resultsInfo.textContent = _safeT('cdb.zeroCardsFound', '0 cards found');
                }
                return;
            }

            if (cardsFilterRenderState.isFiltering) {
                cardsFilterRenderState.pending = true;
                return;
            }
            
            // Always reset to page 1 when filters change
            currentCardsPage = 1;
            showAllCards = false;
            
            const searchInput = document.getElementById('cardSearch');
            const rawSearch = searchInput ? searchInput.value.toLowerCase().trim() : '';
            const searchTerm = rawSearch;
            // Multi-token AND search: "Pad POR" → ['pad', 'por'] each must
            // match somewhere in the card's haystack (name EN/DE, set,
            // number, dex). Single-token still works: "Pad" → ['pad'].
            const searchTokens = rawSearch ? rawSearch.split(/\s+/).filter(Boolean) : [];
            /* VP-11: alle Set-Kuerzel des Datenbestands, klein geschrieben —
             * nur fuer die Mehrwortsuche gebraucht. */
            const setKuerzelSuche = new Set();
            if (searchTokens.length > 1) {
                (window.allCardsData || []).forEach(c => {
                    if (c && c.set) setKuerzelSuche.add(String(c.set).toLowerCase());
                });
            }

            // If any print of a card name matches EN/DE search, include all prints of that name.
            // Built from the SHORTEST matching token (longest meaningful) so
            // we don't accidentally include "all Charizard prints" when the
            // user types "Pad POR" — only prints where every token matches
            // should pass, handled by the per-card filter below.
            const searchMatchedCardNames = new Set();
            if (searchTokens.length === 1) {
                window.allCardsData.forEach(card => {
                    const nameEn = (card.name_en || card.name || '').toLowerCase();
                    const nameDe = (card.name_de || '').toLowerCase();
                    if (nameEn.includes(searchTokens[0]) || nameDe.includes(searchTokens[0])) {
                        searchMatchedCardNames.add((card.name || '').toLowerCase());
                    }
                });
            }
            
            // Get selected values from checkboxes
            const selectedMetas = Array.from(document.querySelectorAll('#metaFormatOptions input:checked')).map(cb => cb.value);
            const selectedSets = Array.from(document.querySelectorAll('#setFilterOptions input:checked')).map(cb => cb.value);
            const selectedRarities = Array.from(document.querySelectorAll('#rarityFilterOptions input:checked')).map(cb => cb.value);
            const selectedCategories = Array.from(document.querySelectorAll('#categoryFilterOptions input:checked')).map(cb => cb.value);
            const selectedElementTypes = Array.from(document.querySelectorAll('#elementTypeFilterOptions input:checked')).map(cb => cb.value);
            const selectedStages = Array.from(document.querySelectorAll('#stageFilterOptions input:checked')).map(cb => cb.value);
            const selectedRegMarks = Array.from(document.querySelectorAll('#regMarkFilterOptions input:checked')).map(cb => cb.value);
            const selectedDeckCoverages = Array.from(document.querySelectorAll('#deckCoverageFilterOptions input:checked')).map(cb => parseFloat(cb.value));
            const selectedMainPokemons = Array.from(document.querySelectorAll('#mainPokemonList input:checked')).map(cb => cb.value);
            const selectedArchetypes = Array.from(document.querySelectorAll('#archetypeList input:checked')).map(cb => cb.value);
            const selectedMetaFilters = Array.from(document.querySelectorAll('#metaFormatOptions input:checked')).filter(cb => cb.value.startsWith('meta:')).map(cb => cb.value.replace('meta:', ''));
            const sortOrderSelect = document.getElementById('cardSortOrder');
            const sortOrder = sortOrderSelect ? sortOrderSelect.value : 'set';

            /* ── "Nur City League" gab 0 Karten ohne ein Wort dazu ─────
             *
             * GEMESSEN am 07.09.2026 (F6.5): data/city_league_analysis.csv
             * ist 304 Byte gross und enthaelt NUR die Kopfzeile.
             * window.cityLeagueCardsSet bleibt deshalb leer, jede Karte
             * faellt durch den Filter, und die Ansicht sagte lediglich
             * "Keine Karten gefunden - Filtereinstellungen anpassen" - ein
             * Rat, der hier nicht hilft: kein Filter schafft Daten herbei,
             * die es nicht gibt.
             *
             * Die Option bleibt waehlbar, sie ist richtig, sobald die
             * Saison wieder laeuft. Der Wortlaut ist der, den die Seite
             * fuer denselben Zustand schon fuehrt (js/app-city-league.js,
             * cityLeagueOffSeasonHtml): ein Zustand, zwei Ansichten, ein
             * Satz. */
            const _clLeer = !window.cityLeagueCardsSet || window.cityLeagueCardsSet.size === 0;
            window._cdbLeerGrund = (selectedMetas.indexOf('city_league') !== -1 && _clLeer)
                ? 'city-league-saisonpause'
                : '';

            const signature = JSON.stringify({
                searchTerm,
                selectedMetas,
                selectedSets,
                selectedRarities,
                selectedCategories,
                selectedElementTypes,
                selectedStages,
                selectedRegMarks,
                regMarkenDa: !!_regMarkenDaten,
                selectedDeckCoverages,
                selectedMainPokemons,
                selectedArchetypes,
                selectedMetaFilters,
                sortOrder,
                showOnlyOnePrint,
                // UI-165: ohne diese drei blieb ein Klick auf „Im Besitz“ an der
                // Signaturpruefung haengen — gleiche Signatur, kein Neuzeichnen.
                besitzFilter,
                sammlungAnsicht,
                angemeldet: !!(typeof auth !== 'undefined' && auth && auth.currentUser),
                dataLen: window.allCardsData.length
            });

            if (!options.force && signature === cardsFilterRenderState.lastSignature) {
                return;
            }
            cardsFilterRenderState.lastSignature = signature;
            cardsFilterRenderState.isFiltering = true;
            
            devLog(`[Cards Tab] Filtering - Search: "${searchTerm}", Metas: ${selectedMetas.length}, Sets: ${selectedSets.length}, Rarities: ${selectedRarities.length}, Categories: ${selectedCategories.length}, ElementTypes: ${selectedElementTypes.length}, DeckCov: ${selectedDeckCoverages.length}, MainPkm: ${selectedMainPokemons.length}, Archetypes: ${selectedArchetypes.length}, MetaFilters: ${selectedMetaFilters.length}`);
            devLog(`[Filter Debug] Selected Meta Values:`, selectedMetas);
            devLog(`[Filter Debug] Selected Meta Filters (meta: prefix):`, selectedMetaFilters);
            
            let passedFilters = 0;
            let failedSearch = 0;
            let failedMeta = 0;
            let failedSet = 0;
            let failedRarity = 0;
            let failedCategory = 0;
            let failedElementType = 0;
            let failedDeckCoverage = 0;
            let failedMainPokemon = 0;
            let failedArchetype = 0;
            let failedMetaFilter = 0;
            let failedFormatSet = 0;
            let failedValidation = 0;
            
            // In All Prints mode + meta period: restrict to format-legal sets
            let metaLegalSets = null;
            if (!showOnlyOnePrint && selectedMetaFilters.length > 0) {
                metaLegalSets = new Set();
                for (const meta of selectedMetaFilters) {
                    const sets = getFormatLegalSetCodes(meta);
                    if (sets) sets.forEach(s => metaLegalSets.add(s));
                }
                if (metaLegalSets.size === 0) metaLegalSets = null;
                else devLog(`[Cards Tab] All Prints + Meta: restricting to ${metaLegalSets.size} format-legal sets`);
            }
            // UI-54: Marken je Format, sobald data/regulation_marks.json da ist.
            let metaMarkenKontexte = null;
            let metaMarkenDruck = null;
            if (metaLegalSets) {
                _regMarkenLaden();
                const lib = window.ArchetypBox && window.ArchetypBox.marken;
                if (_regMarkenDaten && lib) {
                    metaMarkenDruck = lib.druckMarke;
                    metaMarkenKontexte = selectedMetaFilters
                        .map(m => lib.kontext(_regMarkenDaten, String(m).split('-')[0].toUpperCase()))
                        .filter(Boolean);
                    if (!metaMarkenKontexte.length) metaMarkenKontexte = null;
                }
            }
            
            let regMarkK = null;
            if (selectedRegMarks.length > 0) {
                _regMarkenLaden();
                regMarkK = regMarkIndexKontext(_regMarkenDaten, window.ArchetypBox && window.ArchetypBox.marken);
            }
            const _besitzListen = sammlungListen();
            // Abgemeldet gibt es keinen Besitz — ein gemerkter Filter darf dann nicht alles ausblenden.
            const _besitzAktiv = besitzFilter !== 'alle' && !!(typeof auth !== 'undefined' && auth && auth.currentUser);
            sammlungLeisteAbgleichen();
            window.filteredCardsData = window.allCardsData.filter(card => {
                // Skip invalid cards (allow missing image_url — UI will show placeholder)
                if (!card || !card.name || card.name === 'name') {
                    failedValidation++;
                    return false;
                }
                
                // Search filter — Omni-Search: name (EN/DE), set+number,
                // Pokédex number. Multi-token AND: "Pad POR" → must match
                // both 'pad' and 'por' somewhere in the haystack so the
                // user can combine name + set or name + number filters in
                // one search field.
                if (searchTokens.length > 0) {
                    const nameEn = (card.name_en || card.name || '').toLowerCase();
                    const nameDe = (card.name_de || '').toLowerCase();
                    const baseName = (card.name || '').toLowerCase();
                    const setCode = (card.set || '').toLowerCase();
                    const cardNum = String(card.number || '').toLowerCase();
                    // Befund N (30.08.2026): card.pokedex_number ist in
                    // allen 20.419 CSV-Zeilen leer — die Spalte steht nicht
                    // einmal in der Kopfzeile. Der Helfer faellt deshalb auf
                    // window.pokedexNumbers zurueck (1064 Namen -> Nummer),
                    // sonst bleibt das Pokedex-Versprechen des Platzhalters
                    // ohne Wirkung.
                    const dexNum = (typeof window.cardPokedexSearchValue === 'function')
                        ? window.cardPokedexSearchValue(card)
                        : (card.pokedex_number || '').toString();
                    // One blob containing every searchable field, joined
                    // with spaces. .includes(token) on this matches names,
                    // set codes, numbers, dex IDs and any concat of them.
                    const haystack = [nameEn, nameDe, baseName, setCode, cardNum, dexNum,
                                      `${setCode} ${cardNum}`, `${setCode}${cardNum}`].join(' ');
                    let matchesSearch;
                    if (searchTokens.length === 1) {
                        // Single-token path keeps the legacy "include all
                        // prints of a matched name" behaviour so typing
                        // "Charizard" still surfaces every print.
                        const t = searchTokens[0];
                        matchesSearch = searchMatchedCardNames.has(baseName) ||
                                        haystack.includes(t) ||
                                        (dexNum !== '' && dexNum === t) ||
                                        (t.length >= 3 && dexNum !== '' && dexNum.includes(t));
                    } else {
                        // Multi-token: every token must match the haystack
                        // (or, for very short tokens, the dex number).
                        // N2-11 (07.10.2026): „Pikachu 25" fand 213 Karten — die 25 traf
                        // jede Nummer mit 25 und Pikachus Pokédex-Nummer. Neben einem
                        // Namen ist eine reine Zahl die KARTENNUMMER.
                        matchesSearch = searchTokens.every(t => kartenSucheTokenPasst(t, haystack, cardNum, dexNum, setCode, setKuerzelSuche));
                    }
                    if (!matchesSearch) {
                        failedSearch++;
                        return false;
                    }
                }
                
                // Meta/Format filter (Total, All Playables, City League)
                // NOTE: Meta-Zeiträume (meta:XXX) are handled later in "Meta Filter" section
                const basicMetaFilters = selectedMetas.filter(m => !m.startsWith('meta:'));
                /* Hier stand `_cityLeagueGewaehlt = ...` — eine Zuweisung an
                 * einen nirgends deklarierten Namen. In einer Datei unter
                 * 'use strict' waere das ein ReferenceError, sonst ein
                 * stilles globales Feld; gelesen wurde es an keiner Stelle.
                 * Der Leerzustand entscheidet ueber selectedMetas selbst
                 * (siehe _cdbLeerGrund weiter unten). */
                if (basicMetaFilters.length > 0) {
                    let metaMatch = false;
                    const cardNameNorm = normalizeCardName(card.name);
                    
                    if (basicMetaFilters.includes('total')) {
                        metaMatch = true; // Show all cards
                    } else if (basicMetaFilters.includes('all_playables')) {
                        if (showOnlyOnePrint) {
                            // Standard Print: match by name (dedup picks best later)
                            if (window.playableCardsSet && window.playableCardsSet.has(cardNameNorm)) {
                                metaMatch = true;
                            }
                        } else {
                            // All Prints: match by specific print ID (SET-NUMBER)
                            // Only show prints that are actual playable prints or their international reprints
                            const printId = (card.set + '-' + String(card.number).trim()).toUpperCase();
                            if (window.playablePrintIds && window.playablePrintIds.has(printId)) {
                                metaMatch = true;
                            }
                        }
                    } else if (basicMetaFilters.includes('city_league')) {
                        if (showOnlyOnePrint) {
                            if (window.cityLeagueCardsSet && window.cityLeagueCardsSet.has(cardNameNorm)) {
                                metaMatch = true;
                            }
                        } else {
                            const printId = (card.set + '-' + String(card.number).trim()).toUpperCase();
                            if (window.cityLeaguePrintIds && window.cityLeaguePrintIds.has(printId)) {
                                metaMatch = true;
                            }
                        }
                    }
                    
                    if (!metaMatch) {
                        failedMeta++;
                        return false;
                    }
                }
                
                // Set filter
                if (selectedSets.length > 0 && !selectedSets.includes(card.set)) {
                    failedSet++;
                    return false;
                }
                
                // Rarity filter
                if (selectedRarities.length > 0 && !selectedRarities.includes(card.rarity)) {
                    failedRarity++;
                    return false;
                }
                
                // Category filter
                if (selectedCategories.length > 0) {
                    let categoryMatch = false;
                    const type = card.type || '';
                    
                    // Card types in data: Basic, Stage 1, Stage 2, VSTAR, Item, Supporter, Stadium, Tool, Special Energy, Basic Energy
                    const pokemonTypes = ['Basic', 'Stage 1', 'Stage 2', 'VSTAR', 'VMAX', 'VUNION', 'V', 'GX', 'EX', 'ex', 'BREAK'];
                    
                    for (const category of selectedCategories) {
                        if (category === 'pokemon_all') {
                            const isPokemon = pokemonTypes.some(pt => type === pt || type.includes(pt)) && !['Item', 'Supporter', 'Stadium', 'Tool', 'Energy'].some(t => type.includes(t));
                            if (isPokemon) { categoryMatch = true; break; }
                        } else if (category === 'supporter') {
                            if (type.includes('Supporter')) { categoryMatch = true; break; }
                        } else if (category === 'item') {
                            if (type.includes('Item') && !type.includes('Tool')) { categoryMatch = true; break; }
                        } else if (category === 'tool') {
                            if (type.includes('Tool')) { categoryMatch = true; break; }
                        } else if (category === 'stadium') {
                            if (type.includes('Stadium')) { categoryMatch = true; break; }
                        } else if (category === 'special_energy') {
                            if (type.includes('Special Energy')) { categoryMatch = true; break; }
                        } else if (category === 'basic_energy') {
                            if (type === 'Basic Energy') { categoryMatch = true; break; }
                        }
                    }
                    
                    if (!categoryMatch) {
                        failedCategory++;
                        return false;
                    }
                }
                
                // Stage filter (UI-156)
                if (selectedStages.length > 0) {
                    const stufe = cardStageOf(card);
                    if (!stufe || !selectedStages.includes(stufe)) return false;
                }

                // Regulation Mark filter (UI-156)
                if (selectedRegMarks.length > 0) {
                    const marke = regMarkOfCard(card, regMarkK, window.ArchetypBox && window.ArchetypBox.marken && window.ArchetypBox.marken.druckMarke);
                    if (!marke || !selectedRegMarks.includes(marke)) return false;
                }

                // Element Type filter (Fire, Water, Grass, etc.)
                if (selectedElementTypes.length > 0) {
                    const elementType = getCardElementType(card);
                    if (!elementType || !selectedElementTypes.includes(elementType)) {
                        failedElementType++;
                        return false;
                    }
                }
                
                // Deck Coverage filter
                if (selectedDeckCoverages.length > 0 && window.cardDeckCoverageMap) {
                    // Multi-strategy name lookup: normalizeCardName first, then plain lowercase as fallback
                    let coverageStats = window.cardDeckCoverageMap.get(normalizeCardName(card.name));
                    if (!coverageStats) {
                        coverageStats = window.cardDeckCoverageMap.get(card.name.toLowerCase());
                    }
                    
                    // Calculate DYNAMIC coverage based on active filters
                    // If no coverage entry found, percentage stays 0 and will fail the threshold
                    let percentage = 0;
                    if (coverageStats) {
                        const dynamicCoverage = calculateDynamicCoverage(card.name);
                        percentage = dynamicCoverage ? dynamicCoverage.percentage : 0;
                    }
                    
                    let coverageMatch = false;
                    
                    // Check if card meets any of the selected coverage thresholds
                    for (const threshold of selectedDeckCoverages) {
                        if (threshold === 100) {
                            // Exactly 100%
                            if (percentage >= 99.5) { // Allow small rounding errors
                                coverageMatch = true;
                                break;
                            }
                        } else {
                            // Greater than or equal to threshold
                            if (percentage >= threshold) {
                                coverageMatch = true;
                                break;
                            }
                        }
                    }
                    
                    if (!coverageMatch) {
                        failedDeckCoverage++;
                        return false;
                    }
                }
                
                // NEW: Main Pokemon Filter - Show cards from decks with selected main pokemon
                if (selectedMainPokemons.length > 0) {
                    const cardNameNorm = normalizeCardName(card.name);
                    let mainPokemonMatch = false;
                    
                    for (const mainPokemon of selectedMainPokemons) {
                        if (window.mainPokemonCardsMap && window.mainPokemonCardsMap.has(mainPokemon)) {
                            const cardsForMainPokemon = window.mainPokemonCardsMap.get(mainPokemon);
                            if (cardsForMainPokemon.has(cardNameNorm)) {
                                mainPokemonMatch = true;
                                break;
                            }
                        }
                    }
                    
                    if (!mainPokemonMatch) {
                        failedMainPokemon++;
                        return false;
                    }
                }
                
                // NEW: Archetype Filter - Show cards from selected archetypes
                if (selectedArchetypes.length > 0) {
                    const cardNameNorm = normalizeCardName(card.name);
                    let archetypeMatch = false;
                    
                    for (const archetype of selectedArchetypes) {
                        if (window.archetypeCardsMap && window.archetypeCardsMap.has(archetype)) {
                            const cardsForArchetype = window.archetypeCardsMap.get(archetype);
                            if (cardsForArchetype.has(cardNameNorm)) {
                                archetypeMatch = true;
                                break;
                            }
                        }
                    }
                    
                    if (!archetypeMatch) {
                        failedArchetype++;
                        return false;
                    }
                }
                
                // NEW: Meta Filter - Show cards from selected metas (combined with archetype if both selected)
                if (selectedMetaFilters.length > 0) {
                    const cardNameNorm = normalizeCardName(card.name);
                    let metaFilterMatch = false;
                    
                    // Debug log for first card only
                    if (passedFilters === 0 && failedMetaFilter === 0) {
                        devLog(`[Meta Filter Debug] Checking meta filters:`, selectedMetaFilters);
                        devLog(`[Meta Filter Debug] Available metas in metaCardsMap:`, window.metaCardsMap ? Array.from(window.metaCardsMap.keys()) : 'metaCardsMap not loaded');
                        if (window.metaCardsMap) {
                            selectedMetaFilters.forEach(meta => {
                                if (window.metaCardsMap.has(meta)) {
                                    devLog(`  Meta "${meta}" found with ${window.metaCardsMap.get(meta).size} cards`);
                                } else {
                                    devLog(`  Meta "${meta}" NOT FOUND in metaCardsMap`);
                                }
                            });
                        }
                    }
                    
                    // metaCardsMap is Map<meta, Map<cardName, Set<setCode>>>
                    // Match both card name AND set to avoid false positives
                    // (e.g. Pikachu ex SSP 57 ≠ Pikachu ex ASC 276)
                    // In all-prints mode, also accept reprints linked via international_prints
                    // (e.g. MEP-3 Alakazam is a promo reprint of MEG-56 Alakazam)
                    const _setMatchesMeta = (cardObj, metaSetCodes) => {
                        if (metaSetCodes.size === 0 || metaSetCodes.has(cardObj.set)) return true;
                        if (!showOnlyOnePrint && cardObj.international_prints) {
                            const printSets = cardObj.international_prints.split(',').map(p => p.split('-')[0].trim());
                            if (printSets.some(s => metaSetCodes.has(s))) return true;
                        }
                        return false;
                    };
                    if (selectedArchetypes.length > 0) {
                        for (const meta of selectedMetaFilters) {
                            if (window.metaCardsMap && window.metaCardsMap.has(meta)) {
                                const cardsForMeta = window.metaCardsMap.get(meta);
                                if (cardsForMeta.has(cardNameNorm)) {
                                    const metaSetCodes = cardsForMeta.get(cardNameNorm);
                                    if (_setMatchesMeta(card, metaSetCodes)) {
                                        metaFilterMatch = true;
                                        break;
                                    }
                                }
                            }
                        }
                    } else {
                        for (const meta of selectedMetaFilters) {
                            if (window.metaCardsMap && window.metaCardsMap.has(meta)) {
                                const cardsForMeta = window.metaCardsMap.get(meta);
                                if (cardsForMeta.has(cardNameNorm)) {
                                    const metaSetCodes = cardsForMeta.get(cardNameNorm);
                                    if (_setMatchesMeta(card, metaSetCodes)) {
                                        metaFilterMatch = true;
                                        break;
                                    }
                                }
                            }
                        }
                    }
                    
                    if (!metaFilterMatch) {
                        failedMetaFilter++;
                        return false;
                    }
                }
                
                // In All Prints + meta period: only show prints from format-legal sets
                if (metaLegalSets && !metaLegalSets.has(card.set)) {
                    failedFormatSet++;
                    return false;
                }
                if (metaLegalSets && metaMarkenKontexte && !_regPromoPasst(card, metaMarkenKontexte, metaMarkenDruck)) {
                    failedFormatSet++;
                    return false;
                }

                // UI-165: Besitzfilter (Alle · Im Besitz · Fehlt · Wunschliste · Tauschliste)
                if (_besitzAktiv && !besitzFilterPasst(card, besitzFilter, sammlungAnsicht, _besitzListen)) {
                    return false;
                }
                
                passedFilters++;
                return true;
            });
            
            devLog(`[Cards Tab] Filter results:`);
            devLog(`  - Passed all filters: ${passedFilters}`);
            devLog(`  - Failed validation: ${failedValidation}`);
            devLog(`  - Failed search: ${failedSearch}`);
            devLog(`  - Failed meta: ${failedMeta}`);
            devLog(`  - Failed set: ${failedSet}`);
            devLog(`  - Failed rarity: ${failedRarity}`);
            devLog(`  - Failed category: ${failedCategory}`);
            devLog(`  - Failed element type: ${failedElementType}`);
            devLog(`  - Failed deck coverage: ${failedDeckCoverage}`);
            devLog(`  - Failed main pokemon: ${failedMainPokemon}`);
            devLog(`  - Failed archetype: ${failedArchetype}`);
            devLog(`  - Failed meta filter: ${failedMetaFilter}`);
            devLog(`  - Failed format set: ${failedFormatSet}`);
            // Deduplicate cards (same card name, different prints) - prefer print from coverage data
            // Only deduplicate if showOnlyOnePrint is enabled AND no search term active
            // When user searches for a specific card, always show all prints
            /* ── "Alle Drucke" und "Standard-Druck" zeigten dasselbe ──
             *
             * BEFUND (07.09.2026, F6.16b): bei aktiver Namenssuche liefern
             * beide Knoepfe dieselben Treffer. Vermutet wurde ein Fehler in
             * setPrintView(); nachgelesen ist es DIESE Zeile — die
             * Zusammenlegung wird bei gesetztem Suchbegriff uebersprungen,
             * absichtlich, damit die gesuchte Karte nicht mit ihren eigenen
             * Drucken verschwindet. Die Entscheidung bleibt: wer nach einer
             * Karte sucht, will ihre Drucke sehen.
             *
             * Falsch war nur, dass niemand es gesagt hat. Der Knopf blieb
             * hervorgehoben, als sei "Standard-Druck" in Kraft, und war es
             * nicht. Das ist der stille Ausfall, nicht die Regel selbst —
             * also steht der Grund jetzt in der Ergebniszeile. */
            window._cdbDruckHinweis = Boolean(showOnlyOnePrint && searchTerm);
            if (showOnlyOnePrint && !searchTerm) {
                deduplicateCardsForDisplay(window.filteredCardsData);
            }
            
            // Apply sorting based on user selection
            sortCardsDatabase(window.filteredCardsData);
            
                        renderCardDatabase(window.filteredCardsData, { scrollToTop: false });
                        cardsFilterRenderState.isFiltering = false;

                        // Auto-fetch live prices for visible cards when proxy is available
                        if (typeof autoFetchLivePrices === 'function' && window.filteredCardsData.length > 0) {
                            const startIdx = showAllCards ? 0 : (currentCardsPage - 1) * cardsPerPage;
                            const endIdx = showAllCards ? window.filteredCardsData.length : Math.min(startIdx + cardsPerPage, window.filteredCardsData.length);
                            autoFetchLivePrices(window.filteredCardsData.slice(startIdx, endIdx));
                        }

                        if (cardsFilterRenderState.pending) {
                                cardsFilterRenderState.pending = false;
                                window.scheduleFilterAndRenderCards(60);
                        }
          } catch (err) {
                        cardsFilterRenderState.isFiltering = false;
            console.error('[Cards Tab] filterAndRenderCards error:', err);
            const content = document.getElementById('cardsContent');
            if (content) {
                content.innerHTML = '<div class="error" style="padding:20px;color:#c00;">' +
                    '<h3>Error rendering cards</h3>' +
                    '<p>' + (err.message || String(err)) + '</p>' +
                    '<pre style="font-size:11px;white-space:pre-wrap;color:#666;">' + (err.stack || '') + '</pre>' +
                    '</div>';
            }
          }
        }
        
        function togglePrintView() {
            /**
             * Toggle between showing all prints vs. only one print per card
             */
            setPrintView(!showOnlyOnePrint);
        }
        
        function setPrintView(onePrint) {
            /**
             * Set print view to specific mode
             */
            showOnlyOnePrint = onePrint;
            
            // Update button appearance
            const btnStandard = document.getElementById('btnStandardPrint');
            const btnAll = document.getElementById('btnAllPrints');
            if (btnStandard && btnAll) {
                btnStandard.classList.toggle('active', showOnlyOnePrint);
                btnAll.classList.toggle('active', !showOnlyOnePrint);
            }
            
            devLog(`[Print View] Set to: ${showOnlyOnePrint ? 'Standard Print' : 'All Prints'}`);
            
            // Re-render with new setting
            filterAndRenderCards();
        }
        
        /**
         * Der Schluessel, unter dem zwei Eintraege als DERSELBE Druck gelten.
         *
         * Ein Nachdruck ist dieselbe Karte in einem anderen Set: gleicher Text,
         * gleiche Attacken. Zwei Karten mit demselben NAMEN sind dagegen nicht
         * automatisch Nachdrucke voneinander. Armarouge PBL 12 (140 HP, Flame
         * Legion) und Armarouge SSP 34 (140 HP, Crimson Blaster) sind zwei
         * verschiedene Karten — der Betreiber hat gemeldet, dass PBL 12 im
         * Standard-Druck fehlt. Ursache: die Zusammenfassung lief ueber den
         * blossen Namen, und SSP 34 gewann den Vergleich, weil es die
         * niedrigere Seltenheit hat.
         *
         * Die Druckfamilie steht in international_prints. Gemessen ueber alle
         * 20.878 Drucke: jede Karte hat eine Familie, jede Familie enthaelt den
         * eigenen Druck, und keine Familie spannt zwei Namen. Ueber den Namen
         * bleiben 4.334 Eintraege uebrig, ueber die Familie 15.230 — die
         * Differenz sind Karten, die es wirklich gibt und die vorher unsichtbar
         * waren.
         */
        function cardPrintFamilyKey(card) {
            const roh = String(card.international_prints || '').trim();
            if (!roh) {
                // Ohne Familienangabe steht die Karte fuer sich. Lieber ein
                // Eintrag zu viel als eine echte Karte verschwinden lassen.
                return String(card.set || '').toUpperCase() + '-' + String(card.number || '').toUpperCase();
            }
            return roh.split(',').map(t => t.trim().toUpperCase()).filter(Boolean).sort().join(',');
        }

        function deduplicateCardsForDisplay(cards) {
            /**
             * Fasst NACHDRUCKE einer Karte zu einem Eintrag zusammen.
             * Innerhalb der Familie gewinnt die niedrigste Seltenheit, dann das
             * neueste Set. Verschiedene Karten mit gleichem Namen bleiben
             * getrennt stehen. Arbeitet auf dem uebergebenen Array.
             */
            const druckeGesamt = cards.length;
            const cardsByName = new Map();
            
            // Gruppieren nach (Name, Druckfamilie) — nicht nach Name allein.
            cards.forEach(card => {
                const cardName = String(card.name || '').toLowerCase();
                const key = cardName + '|' + cardPrintFamilyKey(card);
                if (!cardsByName.has(key)) {
                    cardsByName.set(key, { name: cardName, prints: [] });
                }
                cardsByName.get(key).prints.push(card);
            });
            
            // Get active filters to determine which archetypes are relevant
            const selectedMainPokemons = Array.from(document.querySelectorAll('#mainPokemonList input:checked')).map(cb => cb.value);
            const selectedArchetypes = Array.from(document.querySelectorAll('#archetypeList input:checked')).map(cb => cb.value);
            const selectedMetaFilters = Array.from(document.querySelectorAll('#metaFormatOptions input:checked')).filter(cb => cb.value.startsWith('meta:')).map(cb => cb.value.replace('meta:', ''));
            
            // For each card name, choose the best print
            const selectedCards = [];

            const getBudgetRarityRank = (rarity) => {
                const r = String(rarity || '').toLowerCase();
                if (r.includes('uncommon')) return 2;
                if (/\bcommon\b/.test(r)) return 1;
                if (r.includes('holo rare')) return 4;
                if (r.includes('double rare')) return 5;
                if (r.includes('triple rare')) return 6;
                if (r.includes('ultra rare')) return 7;
                if (r.includes('special art') || r.includes('special illustration')) return 10;
                if (r.includes('illustration rare') || r === 'art rare') return 9;
                if (r.includes('secret rare')) return 11;
                if (r.includes('hyper rare') || r.includes('rainbow')) return 12;
                if (r.includes('promo')) return 13;
                if (r.includes('rare')) return 3;
                return 50;
            };
            
            cardsByName.forEach((gruppe) => {
                const prints = gruppe.prints;
                const cardName = gruppe.name;
                if (prints.length === 1) {
                    selectedCards.push(prints[0]);
                    return;
                }

                // Budget mode: always keep the lowest rarity tier first.
                const minRarityRank = Math.min(...prints.map(p => getBudgetRarityRank(p.rarity)));
                const budgetCandidatePrints = prints.filter(p => getBudgetRarityRank(p.rarity) === minRarityRank);
                
                // Multiple prints exist - choose the best one based on FILTERED coverage data
                const coverageData = window.cardDeckCoverageMap ? window.cardDeckCoverageMap.get(cardName) : null;
                
                if (coverageData && (selectedMainPokemons.length > 0 || selectedArchetypes.length > 0 || selectedMetaFilters.length > 0)) {
                    // Calculate which set_code appears most in the FILTERED archetypes
                    const setCodeCounts = new Map();
                    
                    if (cardName === 'hawlucha' || cardName === 'charmander' || cardName === 'charmeleon') {
                        devLog(`[Dedup Debug] ${cardName}: Active filters - MainPokemon: [${selectedMainPokemons.join(', ')}], Archetype: [${selectedArchetypes.join(', ')}], Meta: [${selectedMetaFilters.join(', ')}]`);
                        devLog(`[Dedup Debug] ${cardName}: Has ${coverageData.archetypesWithCard.size} archetypes in coverage data`);
                    }
                    
                    coverageData.archetypesWithCard.forEach((entry, archetypeKey) => {
                        const [meta, archetype] = archetypeKey.split('|');
                        // Dieselbe Regel wie in der Filterliste, sonst waehlt die
                        // Druckwahl nach einer Worthaelfte aus (siehe hauptPokemonAusArchetyp).
                        const mainPokemon = hauptPokemonAusArchetyp(archetype);
                        
                        // Check if this archetype matches active filters
                        let matchesFilters = true;
                        if (selectedMainPokemons.length > 0 && !selectedMainPokemons.includes(mainPokemon)) {
                            matchesFilters = false;
                        }
                        if (selectedArchetypes.length > 0 && !selectedArchetypes.includes(archetype)) {
                            matchesFilters = false;
                        }
                        if (selectedMetaFilters.length > 0 && !selectedMetaFilters.includes(meta)) {
                            matchesFilters = false;
                        }
                        
                        if (cardName === 'hawlucha' || cardName === 'charmander' || cardName === 'charmeleon') {
                            if (matchesFilters && entry.setCode) {
                                devLog(`[Dedup Debug] ${cardName}: Matched archetype ${archetypeKey} with setCode ${entry.setCode}`);
                            }
                        }
                        
                        if (matchesFilters && entry.setCode) {
                            const count = setCodeCounts.get(entry.setCode) || 0;
                            const deckCount = typeof entry === 'number' ? entry : (entry.deckCount || 0);
                            setCodeCounts.set(entry.setCode, count + deckCount);
                        }
                    });
                    
                    // Find the most common set_code in filtered archetypes
                    if (setCodeCounts.size > 0) {
                        let mostCommonSet = null;
                        let highestCount = 0;
                        setCodeCounts.forEach((count, setCode) => {
                            if (count > highestCount) {
                                highestCount = count;
                                mostCommonSet = setCode;
                            }
                        });
                        
                        // Try to find print matching the most common set
                        if (mostCommonSet) {
                            const matchingPrint = budgetCandidatePrints.find(p => p.set === mostCommonSet);
                            if (matchingPrint) {
                                if (cardName === 'hawlucha' || cardName === 'charmander' || cardName === 'charmeleon') {
                                    devLog(`[Dedup Debug] ${cardName}: Selected ${mostCommonSet} print (most common in filtered archetypes)`);
                                }
                                selectedCards.push(matchingPrint);
                                return;
                            } else {
                                if (cardName === 'hawlucha' || cardName === 'charmander' || cardName === 'charmeleon') {
                                    devLog(`[Dedup Debug] ${cardName}: Most common set ${mostCommonSet} but no matching print found. Available sets:`, prints.map(p => p.set));
                                }
                            }
                        } else {
                            if (cardName === 'hawlucha' || cardName === 'charmander' || cardName === 'charmeleon') {
                                devLog(`[Dedup Debug] ${cardName}: No most common set found (setCodeCounts empty)`);
                            }
                        }
                    } else {
                        if (cardName === 'hawlucha' || cardName === 'charmander' || cardName === 'charmeleon') {
                            devLog(`[Dedup Debug] ${cardName}: setCodeCounts.size = 0, no archetypes matched filters`);
                        }
                    }
                } else {
                    if (cardName === 'hawlucha' || cardName === 'charmander' || cardName === 'charmeleon') {
                        devLog(`[Dedup Debug] ${cardName}: No coverage data or no filters active (coverage: ${!!coverageData}, filters: ${selectedMainPokemons.length > 0 || selectedArchetypes.length > 0 || selectedMetaFilters.length > 0})`);
                    }
                }
                
                // No coverage data or no matching print - use standard priority
                // Prefer: Common/Uncommon from newest set.
                //
                // Pull from window.setOrderMap (sourced from data/sets.json
                // by loadSetOrderMap() in app-core.js, refreshed on every
                // boot). The hardcoded fallback below was missing every set
                // released after POR — CRI in particular got rank 0 and
                // lost every dedup tiebreak, which is why the Card DB tab
                // hid all CRI Commons/Uncommons whose name also appeared
                // in older sets (Vulpix, Fennekin, Ho-Oh, Litleo, Remoraid,
                // Octillery, Delibird, Keldeo, Froakie, Frogadier, Bergmite,
                // Carnivine — user could see CRI 3, 5, 6, 7, 12, 13 etc.
                // but had to scroll for ages to find the missing #4 / #8-11
                // entries in their actual set positions).
                //
                // The dynamic map keeps every new-set rotation honest
                // without code edits. The fallback stays so an unbooted
                // page (no fetch yet) still produces a deterministic sort.
                const setOrder = (typeof window !== 'undefined' && window.setOrderMap) || {
                    // Last-resort hardcoded fallback — only used if
                    // setOrderMap hasn't loaded yet. Numbers are this
                    // snapshot's own scale, not sets.json's; only the
                    // relative order matters, and the live setOrderMap
                    // from data/sets.json supersedes it once loaded.
                    'PBL': 121, 'CRI': 120, 'M5': 119, 'M4': 118,
                    'POR': 117, 'M3': 116, 'ASC': 115, 'PFL': 114, 'MEG': 113, 'MEE': 112, 'MEP': 111,
                    'BLK': 110, 'WHT': 109, 'DRI': 108, 'JTG': 107, 'PRE': 106, 'SSP': 105,
                    'SCR': 104, 'SFA': 103, 'TWM': 102, 'TEF': 101, 'PAF': 100, 'PAR': 99,
                    'MEW': 98, 'OBF': 97, 'PAL': 96, 'SVI': 95, 'SVE': 94, 'SVP': 93,
                    'CRZ': 92, 'SIR': 91, 'LOR': 90, 'PGO': 89,
                    'ASR': 88, 'BRS': 87, 'FST': 86, 'CEL': 85, 'EVS': 84, 'CRE': 83,
                    'BST': 82, 'TM': 81, 'SHF': 80, 'VIV': 79, 'CPA': 78,
                    'DAA': 77, 'RCL': 76, 'SSH': 75, 'SP': 74, 'CEC': 73,
                };
                
                // Sort prints by priority
                const sortedPrints = budgetCandidatePrints.sort((a, b) => {
                    const rarityA = getBudgetRarityRank(a.rarity);
                    const rarityB = getBudgetRarityRank(b.rarity);
                    
                    // First priority: lowest rarity (Common/Uncommon preferred)
                    if (rarityA !== rarityB) {
                        return rarityA - rarityB;
                    }
                    
                    // Second priority: newest set
                    const setA = setOrder[a.set] || 0;
                    const setB = setOrder[b.set] || 0;
                    if (setA !== setB) {
                        return setB - setA; // Higher number = newer
                    }
                    
                    // Third priority: set number (lower first)
                    const numA = parseInt((a.number || '0').toString().replace(/[^\d]/g, '')) || 0;
                    const numB = parseInt((b.number || '0').toString().replace(/[^\d]/g, '')) || 0;
                    return numA - numB;
                });
                
                if (cardName === 'hawlucha' || cardName === 'charmander' || cardName === 'charmeleon') {
                    devLog(`[Dedup Debug] ${cardName}: Using fallback - selected ${sortedPrints[0].set} ${sortedPrints[0].rarity}`);
                }
                selectedCards.push(sortedPrints[0]);
            });
            
            // Replace array content with deduplicated cards
            cards.length = 0;
            cards.push(...selectedCards);
            
            const uniqueCards = cardsByName.size;
            devLog(`[Cards Tab] Deduplicated: ${uniqueCards} distinct cards from ${druckeGesamt} prints`);
        }
        
        function sortCardsDatabase(cards) {
            /**
             * Sort cards based on the selected sort order from dropdown
             * Options: "set" (default), "deck" (like deck overview), "coverage"
             */
            const sortOrderSelect = document.getElementById('cardSortOrder');
            const sortOrder = sortOrderSelect ? sortOrderSelect.value : 'set';
            
            devLog(`[Cards Tab] Sorting cards by: ${sortOrder}`);
            
            if (sortOrder === 'set') {
                // Sort by SET release order DESCENDING (newest first), then SET NUMBER ascending
                const SET_ORDER = window.setOrderMap || {};
                cards.sort((a, b) => {
                    const setCodeA = (a.set || '').toUpperCase();
                    const setCodeB = (b.set || '').toUpperCase();
                    
                    // First by set release order (descending = newest first)
                    const orderA = SET_ORDER[setCodeA] || SET_ORDER[setCodeA.toLowerCase()] || 0;
                    const orderB = SET_ORDER[setCodeB] || SET_ORDER[setCodeB.toLowerCase()] || 0;
                    if (orderA !== orderB) {
                        return orderB - orderA; // descending: newest set first
                    }
                    
                    // Then by set number ascending within same set (1, 2, 3...)
                    const setNumA = parseInt((a.number || '0').toString().replace(/[^\d]/g, '')) || 0;
                    const setNumB = parseInt((b.number || '0').toString().replace(/[^\d]/g, '')) || 0;
                    if (setNumA !== setNumB) {
                        return setNumA - setNumB;
                    }
                    
                    // Finally by name
                    return (a.name || '').localeCompare(b.name || '');
                });
            } else if (sortOrder === 'deck') {
                // Sort like deck overview: by type/element/evolution
                // Use the existing sortCardsByType logic but adapted for allCardsData structure
                
                const elementOrder = {
                    'G': 1,  // Grass
                    'R': 2,  // Fire
                    'W': 3,  // Water
                    'L': 4,  // Lightning
                    'P': 5,  // Psychic
                    'F': 6,  // Fighting
                    'D': 7,  // Darkness
                    'M': 8,  // Metal
                    'N': 9,  // Dragon
                    'C': 10  // Colorless
                };
                
                const typeOrder = {
                    'Pokemon': 1,
                    'Supporter': 2,
                    'Item': 3,
                    'Tool': 4,
                    'Stadium': 5,
                    'Special Energy': 6,
                    'Basic Energy': 7,
                    'Energy': 7
                };
                
                cards.sort((a, b) => {
                    const typeA = a.type || '';
                    const typeB = b.type || '';
                    
                    // Determine category
                    const pokemonStages = ['Basic', 'Stage 1', 'Stage 2', 'VSTAR', 'VMAX', 'VUNION', 'V', 'GX', 'EX', 'ex', 'BREAK'];
                    const isPokemonA = pokemonStages.some(pt => typeA === pt || typeA.includes(pt)) && !['Item', 'Supporter', 'Stadium', 'Tool', 'Energy'].some(t => typeA.includes(t));
                    const isPokemonB = pokemonStages.some(pt => typeB === pt || typeB.includes(pt)) && !['Item', 'Supporter', 'Stadium', 'Tool', 'Energy'].some(t => typeB.includes(t));
                    
                    let categoryA, categoryB;
                    if (isPokemonA) {
                        categoryA = 'Pokemon';
                    } else if (typeA.includes('Supporter')) {
                        categoryA = 'Supporter';
                    } else if (typeA.includes('Tool')) {
                        categoryA = 'Tool';
                    } else if (typeA.includes('Item')) {
                        categoryA = 'Item';
                    } else if (typeA.includes('Stadium')) {
                        categoryA = 'Stadium';
                    } else if (typeA.includes('Special Energy')) {
                        categoryA = 'Special Energy';
                    } else if (typeA.includes('Energy')) {
                        categoryA = 'Energy';
                    } else {
                        categoryA = 'Pokemon'; // Default
                    }
                    
                    if (isPokemonB) {
                        categoryB = 'Pokemon';
                    } else if (typeB.includes('Supporter')) {
                        categoryB = 'Supporter';
                    } else if (typeB.includes('Tool')) {
                        categoryB = 'Tool';
                    } else if (typeB.includes('Item')) {
                        categoryB = 'Item';
                    } else if (typeB.includes('Stadium')) {
                        categoryB = 'Stadium';
                    } else if (typeB.includes('Special Energy')) {
                        categoryB = 'Special Energy';
                    } else if (typeB.includes('Energy')) {
                        categoryB = 'Energy';
                    } else {
                        categoryB = 'Pokemon'; // Default
                    }
                    
                    const orderA = typeOrder[categoryA] || 99;
                    const orderB = typeOrder[categoryB] || 99;
                    
                    // Sort by category first
                    if (orderA !== orderB) {
                        return orderA - orderB;
                    }
                    
                    // For Pokemon: sort by element
                    if (categoryA === 'Pokemon' && categoryB === 'Pokemon') {
                        const elementA = typeA.charAt(0);
                        const elementB = typeB.charAt(0);
                        const elemOrderA = elementOrder[elementA] || 99;
                        const elemOrderB = elementOrder[elementB] || 99;
                        
                        if (elemOrderA !== elemOrderB) {
                            return elemOrderA - elemOrderB;
                        }
                    }
                    
                    // Finally by name
                    return (a.name || '').localeCompare(b.name || '');
                });
            } else if (sortOrder === 'coverage') {
                /* Sort by deck coverage (highest first).
                   VP-06 (22.12.2026): der Anteil haengt nur am Namen, wurde aber
                   in JEDEM Vergleich neu gerechnet — gemessen 148 s, die Seite
                   stand. Jetzt einmal je Name. */
                const anteile = new Map();
                const anteil = (c) => {
                    const n = String(c.name || '').toLowerCase();
                    if (!anteile.has(n)) anteile.set(n, (calculateDynamicCoverage(n) || {}).percentage || 0);
                    return anteile.get(n);
                };
                cards.sort((a, b) => {
                    const coverageA = anteil(a);
                    const coverageB = anteil(b);
                    
                    // Sort by coverage descending
                    if (coverageB !== coverageA) {
                        return coverageB - coverageA;
                    }
                    
                    // Then by name
                    return (a.name || '').localeCompare(b.name || '');
                });
            } else if (sortOrder === 'price') {
                /* UI-94 (Hausi 07.10.2026): nach Cardmarket-Trend, teuerste zuerst;
                   Karten ohne Preis ans Ende (nicht als 0 € einsortiert). */
                const preis = c => {
                    const p = parseLocaleNumber(c && c.eur_price, 0);
                    return (c && c.eur_price && p > 0) ? p : -1;
                };
                cards.sort((a, b) => (preis(b) - preis(a)) || (a.name || '').localeCompare(b.name || ''));
            } else if (sortOrder === 'pokedex') {
                // Sort by National Pokédex number
                // Non-Pokémon cards (Supporter/Item/Stadium/Tool/Energy) sort to the end
                const NON_POKEMON = new Set(['supporter','item','stadium','tool','special energy','energy']);

                function getBasePokemonName(cardName) {
                    let n = (cardName || '').toLowerCase().trim();
                    // Strip possessive trainer prefix ("erika's ", "team rocket's ",
                    // "n's ", …) via the shared helper (handles curly apostrophes too).
                    if (typeof window !== 'undefined' && window.stripTrainerOwnerPrefix) {
                        n = window.stripTrainerOwnerPrefix(n).base;
                    }
                    // Strip variant/form prefixes that map to same species
                    n = n.replace(/^(mega|alolan|galarian|hisuian|paldean|primal|shadow|dark|light|ancient|future|origin|blade|shield|hero of many battles )\s+/, '');
                    // Strip common card type suffixes (order matters: longest first)
                    n = n.replace(/\s+(vstar|vmax|vunion|v-union|ex|gx|v\b|lv\.x|legend|sp|lvl\.\s*x|breaking|star|prime|restored|radiant|ancient|future)$/i, '').trim();
                    // Strip leftover trailing suffixes like " ex" again in case of double
                    n = n.replace(/\s+ex$/i, '').trim();
                    // Strip Mega form suffixes: "charizard x" → "charizard", "mewtwo y" → "mewtwo"
                    n = n.replace(/\s+[xyz]$/i, '').trim();
                    return n;
                }

                function getDexNumber(card) {
                    const typeLower = (card.type || '').toLowerCase();
                    // Check if it's a non-Pokémon card type
                    if (NON_POKEMON.has(typeLower) || typeLower.includes('supporter') ||
                        typeLower.includes('item') || typeLower.includes('stadium') ||
                        typeLower.includes('tool') || typeLower.includes('energy')) {
                        return Infinity;
                    }
                    const base = getBasePokemonName(card.name);
                    // Try exact match first
                    if (pokedexNumbers[base] !== undefined) return pokedexNumbers[base];
                    // Try with hyphen instead of space
                    const hyphened = base.replace(/\s+/g, '-');
                    if (pokedexNumbers[hyphened] !== undefined) return pokedexNumbers[hyphened];
                    // Try stripping form suffixes like " (origin)", " (blade)"
                    const stripped = base.replace(/\s*\(.*\)\s*$/, '').trim();
                    if (pokedexNumbers[stripped] !== undefined) return pokedexNumbers[stripped];
                    // Not found — keep Pokémon cards together after known entries
                    return 9000 + (card.name || '').codePointAt(0);
                }

                cards.sort((a, b) => {
                    const dexA = getDexNumber(a);
                    const dexB = getDexNumber(b);
                    if (dexA !== dexB) return dexA - dexB;
                    // Same species: sort by name (handles forms) then by set
                    const nameComp = (a.name || '').localeCompare(b.name || '');
                    if (nameComp !== 0) return nameComp;
                    return (a.set || '').localeCompare(b.set || '');
                });
            }
        }
        
        function renderCardDatabase(cards, options = {}) {
            const content = document.getElementById('cardsContent');
            const resultsInfo = document.getElementById('cardResultsInfo');
            const shouldScrollToTop = options.scrollToTop !== false;

            // Wishlist/Collection updates: only refresh button states, don't rebuild grid
            if (options.wishlistUpdate === true) {
                _updateCardButtonStates();
                return;
            }

            destroyCardsVirtualGrid();
            
            const _cdbLang = (typeof getLang === 'function' ? getLang() : 'en');
            const _cdbLocale = _cdbLang === 'de' ? 'de-DE' : 'en-US';
            const _cdbT = (key, fallback) => {
                if (typeof t === 'function') {
                    const v = t(key);
                    if (v && v !== key) return v;
                }
                return fallback;
            };
            /* Der Grund, warum "Standard-Druck" gerade nicht zusammenlegt.
               Der Knopf bleibt hervorgehoben, also muss der Satz es sagen —
               sonst sieht es aus, als taete der Knopf nichts. (F6.16b)

               BEFUND 07.09.2026: der Satz stand ERST hinter dem
               Leerzustand, der vorher mit `return` aussteigt. Eine Suche
               mit "Standard-Druck" und null Treffern nannte den Grund
               deshalb nicht — also genau der Fall, in dem er am meisten
               fehlt. Er wird jetzt VOR dem Leerzustand gebildet und in
               beiden Ausgaengen angehaengt. */
            const druckSatz = (typeof window !== 'undefined' && window._cdbDruckHinweis)
                ? ((typeof getLang === 'function' && getLang() === 'de')
                    ? ' \u00b7 Bei aktiver Suche zeigen beide Ansichten alle Prints, damit die gesuchte Karte nicht wegf\u00e4llt.'
                    : ' \u00b7 While a search is active both views show every print, so the searched card is not hidden.')
                : '';

            if (cards.length === 0) {
                let emptyTitle = _cdbT('cdb.noCardsFound', 'No Cards Found');
                let emptyDesc = _cdbT('cdb.adjustFilters', 'Try adjusting your filter settings');
                const zeroLabel = _cdbT('cdb.zeroCardsFound', '0 cards found');
                /* Ein leeres Ergebnis muss seinen Grund nennen. Bei
                   "Nur City League" ist der Grund bekannt und benannt:
                   die Quelldatei traegt nur ihre Kopfzeile, weil die
                   japanische City League zwischen zwei Set-Rotationen
                   pausiert. Wortlaut wie in js/app-city-league.js. */
                /* N-22 (07.10.2026): bei aktiver Suche ohne Treffer ein Tipp statt
                   des allgemeinen Filtersatzes. */
                const _suchFeld = document.getElementById('cardSearch');
                if (_suchFeld && _suchFeld.value.trim()) {
                    emptyDesc = _cdbT('cdb.suchTipp', 'Try the English or German name, without the set code.');
                }
                if (window._cdbLeerGrund === 'city-league-saisonpause') {
                    emptyTitle = _cdbLang === 'de' ? 'Noch kein Turnier im neuen Format' : 'No tournament in the new format yet';
                    emptyDesc = _cdbLang === 'de'
                        ? 'Nach dem Set-Wechsel steht noch kein City-League-Turnier in den Daten. Sobald das erste '
                          + 'Turnier im neuen Format gescrapt ist, stehen die Karten hier wieder. '
                          + 'Kein Filter fehlt \u2014 es fehlen die Daten.'
                        : 'After the set change no City League tournament is in the data yet. Cards return here as soon '
                          + 'as the first tournament in the new format has been scraped. '
                          + 'No filter is missing \u2014 the data is.';
                }
                content.innerHTML = `<div style="text-align: center; padding: 40px; color: var(--ink-2);"><h2>${escapeHtml(emptyTitle)}</h2><p style="font-weight: 500;">${escapeHtml(emptyDesc)}</p></div>`;
                resultsInfo.textContent = zeroLabel + druckSatz;
                return;
            }

            // Der "{n} cards found"-Zaehler muss dieselbe Menge meinen wie
            // "Copy Names" (kopiert window.filteredCardsData, nur echte Karten).
            // Die Prize-Pack-Augmentierung unten fuegt ~116 synthetische
            // Kacheln (Duplikate echter Karten als gestempelte Prints) ein;
            // frueher zaehlte der Zaehler DIESE mit (4.403), Copy aber nur die
            // echten (4.287). Der Zaehler stuetzt sich daher auf die echten
            // Karten VOR der Augmentierung (Audit 2, F08, gemessen 21.08.2026).
            const realCardsCount = cards.filter(c => !c || !c.__prizePack).length;

            // Augment the list with official Prize Pack (stamped) prints: for every
            // shown print that has one, insert a read-only stamped tile right after
            // it. Guarded so a failure can never affect the normal grid.
            try {
                const ppsIdx = window.prizePackImagesIndex;
                if (ppsIdx && typeof ppsIdx === 'object') {
                    const augmented = [];
                    for (const c of cards) {
                        augmented.push(c);
                        if (c && c.set && c.number && !c.__prizePack) {
                            const s = String(c.set).toUpperCase();
                            const n = String(c.number).replace(/^0+/, '') || '0';
                            const e = ppsIdx[`${s}-${n}`];
                            const stamped = e && (e.en || e.de);
                            if (stamped) {
                                augmented.push(Object.assign({}, c, {
                                    __prizePack: true,
                                    __prizePackSeries: e.series,
                                    __baseSet: c.set,
                                    __baseNumber: c.number,
                                    __baseSetNumber: `${c.set} ${c.number}`,
                                    // Distinct Cardmarket-style identity so collection /
                                    // wishlist / tradelist track it independently.
                                    // The BASE SET is part of the id: a Prize Pack
                                    // series spans several sets, so "PPS9" + number
                                    // alone collided for 26 card pairs (ASC-150
                                    // Dratini vs JTG-150 Levincia). Shape matches
                                    // Cardmarket's slug: …-PPS9ASC-150.
                                    set: `PPS${e.series}${String(c.set).toUpperCase()}`,
                                    number: c.number,
                                    image_url: stamped,
                                    rarity: 'Prize Pack',
                                    eur_price: (typeof e.price === 'number') ? String(e.price) : '',
                                    cardmarket_url: e.market_url || '',
                                }));
                            }
                        }
                    }
                    cards = augmented;
                }
            } catch (ppsErr) {
                console.warn('[CardDB] prize-pack augment failed:', ppsErr);
            }

            // Calculate pagination
            let cardsToShow, totalPages, startIndex, endIndex;

            /* ── Zaehler und Nenner meinten zwei verschiedene Mengen ──
             *
             * BEFUND DER ABNAHME (02.09.2026): "14.990 Karten gefunden
             * (Seite 1 von 241)". 14.990 / 63 sind 238 Seiten, nicht
             * 241. Der Zaehler nimmt bewusst `realCardsCount` (die
             * echten Karten, damit er dieselbe Menge meint wie "Namen
             * kopieren"), die Seitenzahl rechnete mit `cards.length` —
             * also einschliesslich der 140 gestempelten
             * Prize-Pack-Kacheln, die weiter oben eingefuegt werden.
             * Nachgemessen: die letzte Seite trug 10 Kacheln,
             * 240 x 63 + 10 = 15.130.
             *
             * Beide Zahlen sind fuer sich richtig, und keine darf
             * weichen: der Zaehler haengt an "Namen kopieren", die
             * Seiten haengen an dem, was wirklich gezeichnet wird.
             * Falsch war nur, dass der Satz sie nebeneinanderstellte,
             * als waeren sie dieselbe Menge.
             *
             * Also steht die zweite Menge jetzt dabei — aber nur, wenn
             * es sie gibt. Ohne gestempelte Drucke bleibt der Satz so
             * kurz wie bisher. */
            const kachelZahl = cards.length;
            const zusatz = kachelZahl - realCardsCount;
            /* Einer ist kein Plural. Gemessen mit Filter "Pikachu":
               "185 tiles incl. 1 stamped Prize Pack prints". */
            const kachelSatz = zusatz > 0
                ? ' ' + _cdbT(zusatz === 1 ? 'cdb.kachelZusatz1' : 'cdb.kachelZusatz',
                              zusatz === 1 ? '· {k} tiles incl. 1 stamped Prize Pack print'
                                           : '· {k} tiles incl. {z} stamped Prize Pack prints')
                    .replace('{k}', kachelZahl.toLocaleString(_cdbLocale))
                    .replace('{z}', zusatz.toLocaleString(_cdbLocale))
                : '';

            if (showAllCards) {
                cardsToShow = cards;
                totalPages = 1;
                startIndex = 0;
                endIndex = cards.length;
                /* VP-26: „1 Karten gefunden“ — Einzahl eigener Schluessel. */
                const allShownTpl = realCardsCount === 1
                    ? _cdbT('cdb.cardFoundOne', '1 card found')
                    : _cdbT('cdb.cardsFoundAllShown', '{n} cards found (all shown)');
                resultsInfo.textContent = allShownTpl.replace('{n}', realCardsCount.toLocaleString(_cdbLocale))
                    + kachelSatz;
            } else {
                totalPages = Math.ceil(cards.length / cardsPerPage);
                startIndex = (currentCardsPage - 1) * cardsPerPage;
                endIndex = Math.min(startIndex + cardsPerPage, cards.length);
                cardsToShow = cards.slice(startIndex, endIndex);
                const pageTpl = (realCardsCount === 1 && totalPages <= 1)
                    ? _cdbT('cdb.cardFoundOne', '1 card found')
                    : _cdbT('cdb.cardsFoundPage', '{n} cards found (page {page} of {total})');
                resultsInfo.textContent = pageTpl
                    .replace('{n}', realCardsCount.toLocaleString(_cdbLocale))
                    .replace('{page}', String(currentCardsPage))
                    .replace('{total}', String(totalPages))
                    + kachelSatz;
            }
            
            /* Der Druck-Hinweis haengt an BEIDEN Zweigen, also einmal
               danach statt zweimal darin. */
            if (druckSatz) resultsInfo.textContent += druckSatz;

            // Create pagination controls
            const paginationTop = createPaginationControls(cards.length, totalPages);
            
            // Pre-build name→prints index for fast altPrint lookup (once per render, not per card)
            const namePrintsIndex = new Map();
            if (window.userCollectionCounts && window.allCardsData) {
                window.allCardsData.forEach(c => {
                    if (!c.name) return;
                    if (!namePrintsIndex.has(c.name)) namePrintsIndex.set(c.name, []);
                    namePrintsIndex.get(c.name).push(c);
                });
            }
            
            // Create card grid and virtualize heavy card nodes using IO placeholders
            const grid = document.createElement('div');
            grid.className = 'card-database-grid';
            mountVirtualCardsGrid(grid, cardsToShow, (card) => createCardDatabaseItem(card, namePrintsIndex));
            
            // Create pagination controls for bottom
            const paginationBottom = createPaginationControls(cards.length, totalPages);
            
            // Clear and add all elements
            content.innerHTML = '';
            content.appendChild(paginationTop);
            content.appendChild(grid);
            content.appendChild(paginationBottom);
            
            if (shouldScrollToTop) {
                // Scroll to top of cards section for filter/pagination changes.
                document.getElementById('cards').scrollIntoView({ behavior: (window.scrollVerhalten ? window.scrollVerhalten() : 'smooth'), block: 'start' });
            }
        }

        // Update only button states (wishlist/collection) without rebuilding the grid
        function _updateCardButtonStates() {
            const items = document.querySelectorAll('#cards .card-database-item[data-card-id]');
            items.forEach(item => {
                const cardId = item.getAttribute('data-card-id');
                if (!cardId) return;

                const owned = (window.userCollectionCounts && window.userCollectionCounts.get(cardId)) || 0;

                // UI-165: Bestandspille (Normal + Reverse) neu schreiben
                const pille = item.querySelector('.card-database-bestand');
                const karte = item._cardData || (item.parentElement && item.parentElement._cardData);
                if (pille && karte && !karte.__prizePack) {
                    const neu = document.createElement('div');
                    neu.innerHTML = bestandPilleHtml(karte, cardId, 0);
                    pille.replaceWith(neu.firstElementChild);
                } else if (pille) {
                    const n = pille.querySelector('.bestand-normal');
                    if (n) { n.textContent = `${owned}×`; n.classList.toggle('leer', owned === 0); }
                }

                // Wishlist button
                const inWishlist = window.userWishlist && window.userWishlist.has(cardId);
                const wishBtn = item.querySelector('[onclick*="toggleWishlistFromCardDbButton"]');
                if (wishBtn) {
                    wishBtn.style.background = inWishlist ? '#E91E63' : '#F48FB1';
                    wishBtn.style.borderColor = inWishlist ? '#E91E63' : '#F48FB1';
                    wishBtn.innerHTML = inWishlist ? '&#9829;' : '&#9825;';
                    wishBtn.title = t(inWishlist ? 'akt.removeWishlist' : 'akt.addWishlist');
                }

                // − in der Reverse-Ansicht ohne Reverse: nichts zu zaehlen
                const _k = item._cardData || (item.parentElement && item.parentElement._cardData);
                const _ohneRev = sammlungAnsicht === 'reverse' && _k && !_k.__prizePack && !kartenHatReverse(_k);
                item.querySelectorAll('[data-sammlung]').forEach(b => { b.disabled = _ohneRev; });
            });
        }

        function destroyCardsVirtualGrid() {
            if (cardsVirtualState.observer) {
                cardsVirtualState.observer.disconnect();
                cardsVirtualState.observer = null;
            }
            cardsVirtualState.slots = [];
            cardsVirtualState.renderedCount = 0;
        }

        function mountVirtualCardsGrid(grid, cards, createNode) {
            destroyCardsVirtualGrid();

            const fragment = document.createDocumentFragment();
            cardsVirtualState.slots = cards.map((card) => {
                const slot = document.createElement('div');
                slot.className = 'virtual-card-slot';
                slot.style.minHeight = `${cardsVirtualState.estimatedHeight}px`;
                slot.dataset.rendered = 'false';
                slot._cardData = card;
                fragment.appendChild(slot);
                return slot;
            });
            grid.appendChild(fragment);

            const renderSlot = (slot) => {
                if (!slot || slot.dataset.rendered === 'true') return;
                const node = createNode(slot._cardData);
                slot.textContent = '';
                if (node) {
                    slot.appendChild(node);
                    slot.dataset.rendered = 'true';
                    cardsVirtualState.renderedCount += 1;
                    requestAnimationFrame(() => {
                        const inner = slot.firstElementChild;
                        const measured = Math.round((inner ? inner.getBoundingClientRect().height : slot.getBoundingClientRect().height) || 0);
                        if (measured > 120) {
                            // Fix min-height to measured value instead of removing it
                            // This prevents layout-shifts when slots render
                            slot.style.minHeight = measured + 'px';
                            slot._measuredHeight = measured;
                            cardsVirtualState.estimatedHeight = Math.round((cardsVirtualState.estimatedHeight * 0.85) + (measured * 0.15));
                        }
                    });
                }
            };

            const unrenderSlot = (slot) => {
                if (!slot || slot.dataset.rendered !== 'true') return;
                const measured = Math.round(slot._measuredHeight || slot.getBoundingClientRect().height || cardsVirtualState.estimatedHeight);
                slot.textContent = '';
                slot.dataset.rendered = 'false';
                slot.style.minHeight = `${Math.max(120, measured)}px`;
                cardsVirtualState.renderedCount = Math.max(0, cardsVirtualState.renderedCount - 1);
            };

            const observer = new IntersectionObserver((entries) => {
                entries.forEach((entry) => {
                    const slot = entry.target;
                    if (entry.isIntersecting) {
                        renderSlot(slot);
                    } else {
                        unrenderSlot(slot);
                    }
                });
            }, {
                root: null,
                rootMargin: '1200px 0px 1200px 0px',
                threshold: 0.01
            });

            cardsVirtualState.observer = observer;
            cardsVirtualState.slots.forEach((slot, index) => {
                observer.observe(slot);
                if (index < 16) {
                    renderSlot(slot);
                }
            });
        }
        
        /* Kurzform von t() mit Rueckfalltext: die Kartendatenbank baut
           ihre Bedienelemente im Skript zusammen, dort greift kein
           data-i18n. Ohne Rueckfall stuende bei fehlendem Schluessel der
           Schluesselname im Knopf. */
        function _cdbLabel(key, fallback) {
            if (typeof t === 'function') {
                const v = t(key);
                if (v && v !== key) return v;
            }
            return fallback;
        }

        function createPaginationControls(totalCards, totalPages) {
            // Compact mode on phones: shorter prev/next labels and a
            // tighter page-number window so the whole bar fits in two
            // rows instead of wrapping into four-plus (390px regression
            // finding). Evaluated per render — the bar re-renders on
            // every page change, so rotation changes self-heal.
            const compactPager = typeof window.matchMedia === 'function'
                && window.matchMedia('(max-width: 600px)').matches;
            const container = document.createElement('div');
            container.className = 'pagination-controls';
            // Left side: Copy button
            const leftControls = document.createElement('div');
            leftControls.className = 'pagination-left-controls';
            
            // Befund E (30.08.2026): "Copy Names", "Copied!" und die
            // Fehlermeldung standen als englische Literale in der
            // Seitenleiste und blieben auch im deutschen Modus stehen.
            const copyBtn = document.createElement('button');
            copyBtn.type = 'button';
            copyBtn.textContent = _cdbLabel('cdb.copyNames', 'Copy Names');
            copyBtn.title = _cdbLabel('cdb.copyNamesTitle', 'Copy all filtered card names to clipboard');
            copyBtn.className = 'btn-green btn-outline btn-lg';
            copyBtn.onclick = () => {
                const cardNames = [...new Set(window.filteredCardsData.map(c => c.name))].join('\n');
                navigator.clipboard.writeText(cardNames).then(() => {
                    copyBtn.textContent = _cdbLabel('cdb.copied', 'Copied!');
                    copyBtn.classList.add('btn-success');
                    setTimeout(() => {
                        copyBtn.textContent = _cdbLabel('cdb.copyNames', 'Copy Names');
                        copyBtn.classList.remove('btn-success');
                    }, 2000);
                }).catch(err => {
                    console.error('Copy failed:', err);
                    showToast(_cdbLabel('cdb.copyFailed', 'Copy failed'), 'error');
                });
            };
            leftControls.appendChild(copyBtn);
            
            // Center: Pagination controls
            const centerControls = document.createElement('div');
            centerControls.className = 'pagination-center-controls';
            
            // Previous button
            const prevBtn = document.createElement('button');
            prevBtn.type = 'button';
            // Befund E (30.08.2026): auch die Blaetterknoepfe standen fest
            // auf Englisch — neben "Namen kopieren" wirkte das wie ein
            // halb uebersetzter Balken.
            prevBtn.textContent = compactPager ? '←' : _cdbLabel('cdb.prev', '← Previous');
            prevBtn.setAttribute('aria-label', _cdbLabel('cdb.prevAria', 'Previous page'));
            prevBtn.className = 'btn-blue btn-outline btn-lg';
            prevBtn.disabled = currentCardsPage === 1 || showAllCards;
            if (prevBtn.disabled) {
                prevBtn.classList.add('btn-disabled');
            }
            prevBtn.onclick = () => {
                if (currentCardsPage > 1 && !showAllCards) {
                    currentCardsPage--;
                    renderCardDatabase(window.filteredCardsData);
                }
            };
            
            // Page numbers
            const pageInfo = document.createElement('div');
            pageInfo.className = 'pagination-page-info';
            
            // Show first page, current page area, and last page
            const pagesToShow = [];
            
            // Always show first page
            pagesToShow.push(1);
            
            // Show pages around current page
            const range = compactPager ? 1 : 2; // pages shown either side of current
            for (let i = Math.max(2, currentCardsPage - range); i <= Math.min(totalPages - 1, currentCardsPage + range); i++) {
                if (!pagesToShow.includes(i)) {
                    pagesToShow.push(i);
                }
            }
            
            // Always show last page
            if (totalPages > 1 && !pagesToShow.includes(totalPages)) {
                pagesToShow.push(totalPages);
            }
            
            // Sort pages
            pagesToShow.sort((a, b) => a - b);
            
            // Create page buttons with ellipsis
            for (let i = 0; i < pagesToShow.length; i++) {
                const page = pagesToShow[i];
                
                // Add ellipsis if there's a gap
                if (i > 0 && page - pagesToShow[i-1] > 1) {
                    const ellipsis = document.createElement('span');
                    ellipsis.textContent = '\u2026';
                    ellipsis.className = 'pagination-ellipsis';
                    pageInfo.appendChild(ellipsis);
                }
                
                const pageBtn = document.createElement('button');
                pageBtn.type = 'button';
                pageBtn.textContent = page;
                pageBtn.className = 'btn-blue btn-outline btn-sm pagination-page-btn';
                if (page === currentCardsPage) {
                    pageBtn.classList.add('btn-active');
                }
                
                pageBtn.onclick = () => {
                    currentCardsPage = page;
                    renderCardDatabase(window.filteredCardsData);
                };
                
                pageInfo.appendChild(pageBtn);
            }
            
            // Next button
            const nextBtn = document.createElement('button');
            nextBtn.type = 'button';
            nextBtn.textContent = compactPager ? '→' : _cdbLabel('cdb.next', 'Next →');
            nextBtn.setAttribute('aria-label', _cdbLabel('cdb.nextAria', 'Next page'));
            nextBtn.className = 'btn-blue btn-outline btn-lg';
            nextBtn.disabled = currentCardsPage === totalPages || showAllCards;
            if (nextBtn.disabled) {
                nextBtn.classList.add('btn-disabled');
            }
            nextBtn.onclick = () => {
                if (currentCardsPage < totalPages && !showAllCards) {
                    currentCardsPage++;
                    renderCardDatabase(window.filteredCardsData);
                }
            };
            
            centerControls.appendChild(prevBtn);
            if (!showAllCards) {
                centerControls.appendChild(pageInfo);
            }
            centerControls.appendChild(nextBtn);
            
            // Right side: Show All / Show Paginated button
            const rightControls = document.createElement('div');
            rightControls.className = 'pagination-right-controls';
            
            const toggleShowAllBtn = document.createElement('button');
            toggleShowAllBtn.type = 'button';
            // Befund E (30.08.2026): "Show All" / "Paginated" wurden hart
            // gesetzt — im deutschen Modus stand englisch da, was die
            // Seitenzahl daneben ("Seite 1 von 14") schon deutsch sagte.
            toggleShowAllBtn.textContent = showAllCards
                ? _cdbLabel('cdb.showPaginated', 'Paginated')
                : _cdbLabel('cdb.showAll', 'Show All');
            toggleShowAllBtn.title = showAllCards
                ? _cdbLabel('cdb.showPaginatedTitle', 'Switch back to paginated view')
                : _cdbLabel('cdb.showAllTitle', 'Show all cards at once');
            toggleShowAllBtn.className = 'btn-purple btn-outline btn-lg';
            toggleShowAllBtn.onclick = () => {
                showAllCards = !showAllCards;
                if (!showAllCards) {
                    currentCardsPage = 1; // Reset to first page
                }
                renderCardDatabase(window.filteredCardsData);
            };
            rightControls.appendChild(toggleShowAllBtn);
            
            container.appendChild(leftControls);
            container.appendChild(centerControls);
            container.appendChild(rightControls);
            
            return container;
        }
        
        // Full tile for an official Play! Pokémon Prize Pack (stamped) print. Treated
        // like a normal card — market price + buy link, collection / wishlist /
        // tradelist / proxy — but keyed on a distinct "PPS{series}" identity so it
        // never collides with the base print, and Limitless points at the base print.
        function createPrizePackDatabaseItem(card) {
            const item = document.createElement('div');
            item.className = 'card-database-item card-database-prizepack';

            const displayName = escapeHtml(card.name || 'Unknown Card');
            const escapedName = escapeHtmlAttr(escapeJsStr(card.name || ''));
            const stamped = card.image_url || '';
            const escapedImg = escapeHtmlAttr(escapeJsStr(stamped));
            const series = String(card.__prizePackSeries || '');
            const baseSet = String(card.__baseSet || '');
            // Fall back to the SET-QUALIFIED shape, never the bare "PPS9":
            // a Prize Pack series spans several sets, so the bare form
            // collided for 26 card pairs (ASC-150 Dratini vs JTG-150
            // Levincia) and would re-create ids the migration exists to undo.
            const ppsSet = String(card.set || `PPS${series}${baseSet.toUpperCase()}`);
            const ppsNumber = String(card.number || '');
            const baseNumber = String(card.__baseNumber || '');
            const baseRef = escapeHtml(card.__baseSetNumber || `${baseSet} ${baseNumber}`);

            const cardId = `${card.name}|${ppsSet}|${ppsNumber}`;
            item.setAttribute('data-card-id', cardId);
            const safeCardId = escapeHtml(cardId);

            const ownedCount = window.userCollectionCounts ? (window.userCollectionCounts.get(cardId) || 0) : 0;
            const userWantsCard = window.userWishlist && window.userWishlist.has(cardId);
            const userTradesCard = window.userTradelist && window.userTradelist.has(cardId);

            // Price + buy link (Cardmarket search for the stamped print).
            const marketUrl = card.cardmarket_url || '';
            let priceButton;
            const price = parseLocaleNumber(card.eur_price, 0);
            if (card.eur_price && !isNaN(price) && price > 0 && marketUrl) {
                priceButton = `<a href="${escapeHtmlAttr(marketUrl)}" target="_blank" rel="noopener noreferrer" class="card-database-price-btn" title="Prize Pack price on Cardmarket">
                    <span class="card-database-price-value">Trend ${_zahlNachSprache(price, 2)} €</span>
                </a>`;
            } else {
                priceButton = `<div class="card-database-price-placeholder" title="No Cardmarket price found">No Price</div>`;
            }

            const ppsLabel = (typeof t === 'function' && t('rarity.prizePackPrint') !== 'rarity.prizePackPrint')
                ? t('rarity.prizePackPrint') : 'Prize Pack Print';
            const limitlessBtn = (baseSet && baseNumber)
                ? `<button type="button" onclick="openLimitlessCard('${escapeHtmlAttr(escapeJsStr(baseSet))}', '${escapeHtmlAttr(escapeJsStr(baseNumber))}')" class="btn-gradient-blue card-limitless-btn card-database-limitless-btn" title="View base print on Limitless">Limitless</button>`
                : '<div class="card-database-limitless-placeholder"></div>';

            item.innerHTML = `
                <div class="pos-rel card-database-image-wrap">
                    <img src="${escapeHtmlAttr(stamped)}" alt="${displayName} – Prize Pack" loading="lazy" decoding="async"
                         onclick="showImageView('${escapedImg}', '${escapedName}', '${escapeHtmlAttr(escapeJsStr(marketUrl))}', '${escapeHtmlAttr(escapeJsStr(ppsSet))}', '${escapeHtmlAttr(escapeJsStr(ppsNumber))}')" role="button" tabindex="0"
                         onkeydown="if(event.key==='Enter'||event.key===' '){event.preventDefault();showImageView('${escapedImg}', '${escapedName}', '${escapeHtmlAttr(escapeJsStr(marketUrl))}', '${escapeHtmlAttr(escapeJsStr(ppsSet))}', '${escapeHtmlAttr(escapeJsStr(ppsNumber))}');}"
                         aria-label="${(typeof getLang === 'function' && getLang() === 'en') ? `Open ${displayName} Prize Pack image in fullscreen` : `${displayName} (Prize Pack) im Vollbild öffnen`}">
                    <div class="card-database-bestand" title="${escapeHtml((typeof getLang === 'function' && getLang() === 'en') ? `Owned: ${ownedCount}×` : `Im Besitz: ${ownedCount}×`)}"><span class="bestand-normal${ownedCount ? '' : ' leer'} aktiv">${ownedCount}×</span></div>
                    <div class="pos-abs card-action-row-wide card-database-top-actions">
                        <button type="button" data-card-id="${safeCardId}" onclick="removeCollectionFromCardDbButton(this)" class="btn-red card-badge" title="${escapeHtml(t('akt.removeCollection').replace('{n}', ownedCount))}" aria-label="${(typeof getLang === 'function' && getLang() === 'en') ? `Remove ${displayName} Prize Pack from collection` : `${displayName} (Prize Pack) aus der Sammlung`}">−</button>
                        <button type="button" data-card-id="${safeCardId}" onclick="addCollectionFromCardDbButton(this)" class="btn-green card-badge" title="${escapeHtml(t('akt.addCollection').replace('{n}', ownedCount))}" aria-label="${(typeof getLang === 'function' && getLang() === 'en') ? `Add ${displayName} Prize Pack to collection` : `${displayName} (Prize Pack) in die Sammlung`}">+</button>
                    </div>
                </div>
                <div class="card-database-info">
                    <div class="card-database-name">${displayName}</div>
                    <div class="card-database-meta">
                        <span class="card-database-set">${escapeHtml(t('cards.prizePackSeries'))} ${escapeHtml(series)} · ${baseRef}</span>
                    </div>
                    <div class="card-database-button-row">
                        ${priceButton}
                        <div class="card-database-rarity-btn rarity-badge" data-card-name="${escapeHtml(card.name || '')}" data-card-set="${escapeHtml(baseSet)}" data-card-number="${escapeHtml(baseNumber)}" onclick="openRarityFromCardDbButton(this)" style="--rarity-btn-bg:#c0392b;" title="View all prints" role="button" tabindex="0">
                            ${escapeHtml(ppsLabel)}
                        </div>
                    </div>
                    <div class="card-database-secondary-row">
                        <button type="button" onclick="addCardToProxy('${escapedName}', '${escapeHtmlAttr(escapeJsStr(ppsSet))}', '${escapeHtmlAttr(escapeJsStr(ppsNumber))}', 1)" class="btn-gradient-red card-proxy-btn card-database-proxy-btn" title="Add stamped print to proxy queue" aria-label="${(typeof getLang === 'function' && getLang() === 'en') ? `Add ${displayName} Prize Pack to proxy queue` : `${displayName} (Prize Pack) in die Proxy-Warteschlange`}">Proxy</button>
                        ${limitlessBtn}
                    </div>
                    <div class="card-database-listen-row">
                        <button type="button" data-card-id="${safeCardId}" onclick="toggleWishlistFromCardDbButton(this)" class="btn-wishlist card-database-listen-btn" data-klein style="color:#16233a; background: ${userWantsCard ? '#F06292' : '#F48FB1'}; border: 2px solid ${userWantsCard ? '#F06292' : '#F48FB1'};" title="${escapeHtml(t(userWantsCard ? 'akt.removeWishlist' : 'akt.addWishlist'))}" aria-label="${escapeHtml(t('akt.toggleWishlist').replace('{n}', displayName))}">${userWantsCard ? '&#9829;' : '&#9825;'}</button>
                        <button type="button" data-card-id="${safeCardId}" onclick="toggleTradelistFromCardDbButton(this)" class="btn-tradelist card-database-listen-btn" data-klein style="color:#16233a; background: ${userTradesCard ? '#3fbfa4' : '#a3d9cd'}; border: 2px solid ${userTradesCard ? '#3fbfa4' : '#a3d9cd'};" title="${escapeHtml(t(userTradesCard ? 'akt.removeTradelist' : 'akt.addTradelist'))}" aria-label="${escapeHtml(t('akt.toggleTradelist').replace('{n}', displayName))}">&#8644;</button>
                    </div>
                </div>
            `;
            return item;
        }

        function createCardDatabaseItem(card, namePrintsIndex) {
            // Validate essential fields
            if (!card.name) {
                return null;
            }

            // Official Prize Pack stamped print → read-only visual tile.
            if (card.__prizePack) {
                try { return createPrizePackDatabaseItem(card); }
                catch (e) { console.warn('[CardDB] prize-pack tile failed:', e); return null; }
            }

            const item = document.createElement('div');
            item.className = 'card-database-item';
            item.setAttribute('data-card-id', `${card.name || ''}|${card.set || ''}|${card.number || ''}`);
            
            const rarityClass = getRarityClass(card.rarity);
            
            // Escape strings for HTML attributes
            const escapedName = escapeHtmlAttr(escapeJsStr(card.name || ''));
            // src="…" ist ein gewoehnliches Attribut und wird NIE als JS
            // gelesen — dort gehoert nur die HTML-Maske hin. Im onclick
            // daneben steht derselbe Wert als JS-Zeichenkette: erst JS-,
            // dann HTML-Maske, weil der HTML-Zerteiler zuerst laeuft.
            const attrImageUrl = escapeHtmlAttr(String(card.image_url || ''));
            const escapedImageUrl = escapeHtmlAttr(escapeJsStr(card.image_url || ''));
            const displayName = escapeHtml(card.name || 'Unknown Card');
            const displaySet = escapeHtml(card.set || '???');
            const displayNumber = escapeHtml(card.number || '?');
            const proxySetCode = card.set || '';
            const proxySetNumber = card.number || '';
            const displayType = escapeHtml(card.type || 'Unknown');
            const displayRarity = escapeHtml(card.rarity || 'Unknown');
            const rawCardMarketUrl = card.cardmarket_url || '';
            const displayCardMarketUrl = rawCardMarketUrl ? rawCardMarketUrl.split('?')[0] + '?sellerCountry=7&language=1,3' : '#';
            
            // Create unique card ID: name|set|number (tracks SPECIFIC print, not just card name)
            const cardId = `${card.name}|${displaySet}|${displayNumber}`;
            item.setAttribute('data-card-id', cardId);
            
            // Check if user owns THIS SPECIFIC PRINT
            const userOwnsCard = window.userCollection && window.userCollection.has(cardId);
            const ownedCount = window.userCollectionCounts ? (window.userCollectionCounts.get(cardId) || 0) : 0;
            const userWantsCard = window.userWishlist && window.userWishlist.has(cardId);
            const userTradesCard = window.userTradelist && window.userTradelist.has(cardId);

            // Show other-print ownership strictly from the card's international_prints family.
            const altPrintOwnedCount = ownedCount === 0
                ? getOtherInternationalPrintOwnedCount(displaySet, displayNumber, window.userCollectionCounts)
                : 0;
            
            // Format price button
            let priceButton = '';
            const _hatReverse = kartenHatReverse(card);
            const _de165 = !(typeof getLang === 'function' && getLang() === 'en');
            if (sammlungAnsicht === 'reverse') {
                // UI-165: in der Reverse-Ansicht steht der Reverse-Holo-Trend auf der Kachel.
                priceButton = _hatReverse
                    ? `<a href="${displayCardMarketUrl}" target="_blank" rel="noopener noreferrer" class="card-database-price-btn card-database-price-reverse" title="${_de165 ? 'Cardmarket-Trendpreis Reverse Holo' : 'Cardmarket trend price, reverse holo'}" aria-label="${_de165 ? `${displayName} Reverse Holo bei Cardmarket ansehen (neuer Tab)` : `View ${displayName} reverse holo on CardMarket (opens in new tab)`}">
                        <span class="card-database-price-value">Trend ✦ ${_zahlNachSprache(reversePreisZahl(card), 2)} €</span>
                    </a>`
                    : `<div class="card-database-price-placeholder card-database-kein-reverse" title="${_de165 ? 'Diese Karte gibt es nicht als Reverse Holo' : 'This card has no reverse holo'}">${_de165 ? 'kein Reverse' : 'no reverse'}</div>`;
            } else if (card.eur_price && card.eur_price !== '' && card.eur_price !== '0' && card.eur_price !== 'N/A') {
                const price = parseLocaleNumber(card.eur_price, 0);
                if (!isNaN(price)) {
                    // Das Vertrauenszeichen hing bis zum 20.08.2026 allein an
                    // der Wunschlisten-Kachel — die Kartendatenbank, in der
                    // die meisten Preise gelesen werden, zeigte 1.343
                    // Positionsheuristik-Zeilen (gemessene Fehlerquote 17,5 %)
                    // und 3.015 Zeilen ohne jede Zuordnung ohne ein Wort dazu.
                    const trust = (typeof window.priceTrustBadge === 'function')
                        ? window.priceTrustBadge(card, displayCardMarketUrl) : '';
                    priceButton = `<a href="${displayCardMarketUrl}" target="_blank" rel="noopener noreferrer" class="card-database-price-btn" title="${(typeof getLang === 'function' && getLang() === 'en') ? 'Cardmarket trend price' : 'Cardmarket-Trendpreis'}" aria-label="${(typeof getLang === 'function' && getLang() === 'en') ? `View ${displayName} on CardMarket (opens in new tab)` : `${displayName} bei Cardmarket ansehen (neuer Tab)`}">
                        <span class="card-database-price-value">Trend ${_zahlNachSprache(price, 2)} €</span>
                    </a>${trust}`;
                }
            }
            if (!priceButton) {
                priceButton = `<div class="card-database-price-placeholder" title="No CardMarket price found">No Price</div>`;
            }
            
            // Calculate DYNAMIC Deck Coverage based on active filters
            let coverageDisplay = '';
            const coverageStats = calculateDynamicCoverage(card.name);
            if (coverageStats && coverageStats.totalDecks > 0) {
                const percentage = coverageStats.percentage || 0;
                const deckCount = coverageStats.deckCount || 0;
                const archetypeCount = coverageStats.archetypeCount || 0;
                const maxCount = coverageStats.maxCount || 0;
                /* 29.08.2026: die fuenf Stufen trugen weisse Schrift auf
                   der jeweiligen Flat-UI-Farbe — gemessen 2,56:1 auf dem
                   Grau, 62-mal je Seite die haeufigste Einzelstelle der
                   ganzen Anwendung. Jetzt dieselben fuenf Stufen, aber
                   soweit abgedunkelt, dass weiss darauf 5,0:1 erreicht.
                   Gelb bleibt Gelb: dort traegt die Flaeche die Bedeutung
                   und der Text --ink (siehe .card-database-coverage). */
                let coverageColor = 'var(--solid-neutral)'; // Grau < 50%
                let coverageIcon = '\u{1F4CA}'; // bar chart
                if (percentage >= 99.5) {
                    coverageColor = 'var(--solid-bad)'; // Rot 100%
                    coverageIcon = '\uD83D\uDD25'; // fire
                } else if (percentage >= 90) {
                    coverageColor = '#aa5a13'; // Orange >=90%
                    coverageIcon = '\u26A1'; // lightning
                } else if (percentage >= 70) {
                    coverageColor = '#9c6308'; // Gelb >=70%
                    coverageIcon = '\u2B50'; // star
                } else if (percentage >= 50) {
                    coverageColor = 'var(--solid-info)'; // Blau >=50%
                    coverageIcon = '\u{1F4CA}'; // bar chart
                }
                // Format the display with max count
                const maxCountText = maxCount > 0 ? ` · Max: ${maxCount}x` : '';
                /* BEFUND (Schlussabnahme 30.08.2026): "1.9% Coverage" mit
                   Punkt, waehrend der Preis zwei Zeilen darueber das
                   Komma richtig setzt. Auf einer Seite 60-mal. */
                /* Dieselbe Funktion wie beim Preis daneben — siehe die
                   Notiz an _zahlNachSprache am Dateiende. */
                const coveragePctLabel = (percentage > 0 && percentage < 0.1)
                    ? _zahlNachSprache(0.1, 1).replace(/^/, '<')
                    : _zahlNachSprache(percentage, 1);
                /* BEFUND (07.09.2026, gegen die echten Dateien in der
                   Live-Konfiguration gemessen): die Plakette zeigte Anteile,
                   die in keiner Quelle standen — 243 von 948 Karte-Archetyp-
                   Paaren lagen UEBER jeder Einzelerhebung, 12 darunter, und
                   in der Spitze stand 270,0 %. Ursache war das Summieren
                   ueber drei Erhebungen, die auf denselben Formatschluessel
                   fallen (Einzelheiten an window.erhebungen).

                   Gerechnet wird jetzt in EINER Erhebung, und die Plakette
                   schreibt hin, in welcher und gegen welchen Nenner. Wo
                   weitere Erhebungen dieselbe Karte anders melden, werden
                   sie beim Namen genannt: eine Marke wuerde nur andeuten,
                   dass etwas nicht stimmt, und offenlassen, was. */
                const _covDe = (typeof getLang === 'function' && getLang() === 'de');
                const _erhebung = (typeof erhebungAnzeige === 'function') ? erhebungAnzeige(coverageStats.erhebung) : (coverageStats.erhebung || '');
                const _nenner = coverageStats.totalDecks || 0;
                const _weitere = Array.isArray(coverageStats.weitereErhebungen)
                    ? coverageStats.weitereErhebungen : [];
                /* Der Bruch steht SICHTBAR auf der Plakette: eine Prozentzahl
                   ohne Nenner laesst "1 von 1 Deck" wie eine Verbreitung von
                   100 % aussehen. */
                const herkunftZeile = (_erhebung
                    ? `${deckCount}/${_nenner} · ${_erhebung}`
                    : `${deckCount}/${_nenner}`) + maxCountText;
                const _weitereSatz = _weitere.length > 0
                    ? (_covDe ? ' · Weitere Erhebungen: ' : ' · Other surveys: ')
                      + _weitere.map(w => `${w.name} ${w.deckCount}/${w.totalDecks}`
                          + ` (${_zahlNachSprache(w.percentage, 1)} %)`).join(', ')
                    : '';
                /* Die Marke steht NUR fuer den einen Fall, in dem der Wert
                   nachweislich eine Obergrenze ist: die Summe ueber die
                   Drucke derselben Karte uebersteigt in DIESER Erhebung die
                   Archetypgroesse, ein Deck spielt also mehrere Drucke. */
                const obergrenzeMarke = coverageStats.gedeckelt ? '\u2264\u2009' : '';
                const obergrenzeSatz = coverageStats.gedeckelt
                    ? (_covDe
                        ? ' · Mehrere Prints dieser Karte wurden zusammengezählt und ergeben '
                          + 'mehr Decks, als der Archetyp hat: mindestens ein Deck spielt zwei '
                          + 'Prints. Angezeigt ist die Obergrenze.'
                        : ' · Several prints of this card were added up and exceed the '
                          + 'archetype size: at least one deck plays two prints. The value '
                          + 'shown is an upper bound.')
                    : '';
                const herkunftSatz = _erhebung
                    ? (_covDe
                        ? `Erhebung: ${_erhebung} — ${deckCount} von ${_nenner} Decks`
                        : `Survey: ${_erhebung} — ${deckCount} of ${_nenner} decks`)
                    : `${deckCount} / ${_nenner} Decks`;
                coverageDisplay = `<div class="card-database-coverage" style="background: ${coverageColor};" title="${escapeHtml(herkunftSatz)} · ${archetypeCount} Archetypes${maxCount > 0 ? ' · Max: ' + maxCount + 'x copies per deck' : ''}${escapeHtml(obergrenzeSatz)}${escapeHtml(_weitereSatz)}">
                    ${coverageIcon} ${obergrenzeMarke}${coveragePctLabel}% Coverage
                    <span class="card-database-coverage-quelle">${escapeHtml(herkunftZeile)}</span>
                </div>`;
            }
            const limitlessButton = (card.set && card.number)
                ? `<button type="button" onclick="openLimitlessCard('${escapeHtmlAttr(escapeJsStr(card.set))}', '${escapeHtmlAttr(escapeJsStr(card.number))}')" class="btn-gradient-blue card-limitless-btn card-database-limitless-btn" title="${getLang()==='de' ? 'Bei Limitless ansehen' : 'View on Limitless'}" aria-label="${(typeof getLang === 'function' && getLang() === 'en') ? `Open ${displayName} on Limitless` : `${displayName} bei Limitless ansehen`}">Limitless</button>`
                : '<div class="card-database-limitless-placeholder"></div>';
            
            item.innerHTML = `
                <div class="pos-rel card-database-image-wrap">
                    <img src="${attrImageUrl}" alt="${displayName}" loading="lazy" decoding="async" onclick="showImageView('${escapedImageUrl}', '${escapedName}', '${escapeHtmlAttr(escapeJsStr(rawCardMarketUrl))}', '${escapeHtmlAttr(escapeJsStr(proxySetCode))}', '${escapeHtmlAttr(escapeJsStr(proxySetNumber))}')" role="button" tabindex="0" onkeydown="if(event.key==='Enter'||event.key===' '){event.preventDefault();showImageView('${escapedImageUrl}', '${escapedName}', '${escapeHtmlAttr(escapeJsStr(rawCardMarketUrl))}', '${escapeHtmlAttr(escapeJsStr(proxySetCode))}', '${escapeHtmlAttr(escapeJsStr(proxySetNumber))}');}" aria-label="${(typeof getLang === 'function' && getLang() === 'en') ? `Open ${displayName} image in fullscreen` : `${displayName} im Vollbild öffnen`}">
                    ${bestandPilleHtml(card, cardId, altPrintOwnedCount)}
                    <div class="pos-abs card-action-row-wide card-database-top-actions">
                        <button type="button" data-card-id="${escapeHtml(cardId)}" onclick="sammlungMinusAusDb(this)" data-sammlung="minus" ${sammlungAnsicht === 'reverse' && !_hatReverse ? 'disabled' : ''} class="btn-red card-badge" title="${escapeHtml(t('akt.removeCollection').replace('{n}', ownedCount))}" aria-label="${(typeof getLang === 'function' && getLang() === 'en') ? `Remove ${displayName} from collection` : `${displayName} aus der Sammlung`}">−</button>
                        <button type="button" data-card-id="${escapeHtml(cardId)}" onclick="sammlungPlusAusDb(this)" data-sammlung="plus" ${sammlungAnsicht === 'reverse' && !_hatReverse ? 'disabled' : ''} class="btn-green card-badge" title="${escapeHtml(t('akt.addCollection').replace('{n}', ownedCount))}" aria-label="${(typeof getLang === 'function' && getLang() === 'en') ? `Add ${displayName} to collection` : `${displayName} in die Sammlung`}">+</button>
                    </div>
                </div>
                <div class="card-database-info">
                    <div class="card-database-name">${displayName}</div>
                    <div class="card-database-meta">
                        <span class="card-database-set">${displaySet} ${displayNumber}</span>
                        <span class="card-database-type" title="${displayType}">${escapeHtml(typKurz(card.type || 'Unknown'))}</span>
                    </div>
                    <div class="card-database-button-row">
                        ${priceButton}
                        <div class="card-database-rarity-btn ${rarityClass} rarity-badge" data-card-name="${escapeHtml(card.name || '')}" data-card-set="${escapeHtml(displaySet)}" data-card-number="${escapeHtml(displayNumber)}" onclick="openRarityFromCardDbButton(this)" onkeydown="if(event.key==='Enter'||event.key===' '){event.preventDefault();openRarityFromCardDbButton(this);}" style="--rarity-btn-bg: #888;" title="View all prints for ${displayRarity}" role="button" tabindex="0" aria-label="${(typeof getLang === 'function' && getLang() === 'en') ? `Open print variants for ${displayName}` : `Prints von ${displayName} zeigen`}">
                            ${displayRarity}
                        </div>
                    </div>
                    <div class="card-database-secondary-row">
                        <button type="button" onclick="addCardToProxy('${escapedName}', '${escapeHtmlAttr(escapeJsStr(proxySetCode))}', '${escapeHtmlAttr(escapeJsStr(proxySetNumber))}', 1)" class="btn-gradient-red card-proxy-btn card-database-proxy-btn" title="${escapeHtml(t('akt.addProxyQueue'))}" aria-label="${(typeof getLang === 'function' && getLang() === 'en') ? `Add ${displayName} to proxy queue` : `${displayName} in die Proxy-Warteschlange`}">Proxy</button>
                        ${limitlessButton}
                    </div>
                    <div class="card-database-listen-row">
                        <button type="button" data-card-id="${escapeHtml(cardId)}" onclick="toggleWishlistFromCardDbButton(this)" class="btn-wishlist card-database-listen-btn" data-klein style="color:#16233a; background: ${userWantsCard ? '#F06292' : '#F48FB1'}; border: 2px solid ${userWantsCard ? '#F06292' : '#F48FB1'};" title="${escapeHtml(t(userWantsCard ? 'akt.removeWishlist' : 'akt.addWishlist'))}" aria-label="${escapeHtml(t(userWantsCard ? 'akt.removeWishlist' : 'akt.addWishlist') + ' — ' + displayName)}">${userWantsCard ? '&#9829;' : '&#9825;'}</button>
                        <button type="button" data-card-id="${escapeHtml(cardId)}" onclick="toggleTradelistFromCardDbButton(this)" class="btn-tradelist card-database-listen-btn" data-klein style="color:#16233a; background: ${userTradesCard ? '#3fbfa4' : '#a3d9cd'}; border: 2px solid ${userTradesCard ? '#3fbfa4' : '#a3d9cd'};" title="${escapeHtml(t(userTradesCard ? 'akt.removeTradelist' : 'akt.addTradelist'))}" aria-label="${escapeHtml(t(userTradesCard ? 'akt.removeTradelist' : 'akt.addTradelist') + ' — ' + displayName)}">${userTradesCard ? '&#8644;' : '&#8644;'}</button>
                    </div>
                    ${coverageDisplay}
                </div>
            `;
            
            return item;
        }

        function addCollectionFromCardDbButton(buttonEl) {
            const cardId = buttonEl?.getAttribute('data-card-id') || '';
            if (!cardId) return;
            addToCollection(cardId);
        }

        function removeCollectionFromCardDbButton(buttonEl) {
            const cardId = buttonEl?.getAttribute('data-card-id') || '';
            if (!cardId) return;
            removeFromCollection(cardId);
        }

        function toggleWishlistFromCardDbButton(buttonEl) {
            const cardId = buttonEl?.getAttribute('data-card-id') || '';
            if (!cardId) return;
            toggleWishlist(cardId);
        }

        /* UI-179 (26.12.2026): bis VP-34 schrieb der Binder die Wunschliste unter
           seinem Familienschluessel („intl:SSP-32|PRE-40"). Solche Herzen zaehlten
           mit, liessen sich aber nicht mehr abwaehlen. Gibt die Kennung zurueck,
           unter der die Karte wirklich auf der Liste steht — oder ''. */
        function wunschKennung(cardId, altId) {
            const liste = window.userWishlist;
            if (!liste) return '';
            return [cardId, altId].find(id => id && liste.has(id)) || '';
        }
        window.wunschKennung = wunschKennung;

        // Meta Binder wishlist toggle: adds missing qty on first click, removes on second
        function toggleWishlistMetaBinder(buttonEl) {
            const cardId = buttonEl?.getAttribute('data-card-id') || '';
            if (!cardId) return;
            const gewuenscht = wunschKennung(cardId, buttonEl.getAttribute('data-alt-id'));
            if (gewuenscht) {
                removeFromWishlist(gewuenscht);
            } else {
                // Live-recalculate missing count from current collection state
                let missingNow;
                const cardEl = buttonEl.closest('.meta-binder-card');
                if (cardEl) {
                    const needEl = cardEl.querySelector('.meta-binder-card-need');
                    const maxCount = needEl ? (parseInt(needEl.textContent, 10) || 1) : 1;
                    const owned = (window.userCollectionCounts && window.userCollectionCounts.get(cardId)) || 0;
                    missingNow = Math.max(0, maxCount - owned);
                } else {
                    missingNow = parseInt(buttonEl?.getAttribute('data-missing') || '1', 10);
                }
                const qty = Math.max(1, missingNow);
                if (typeof addToWishlistWithCount === 'function') {
                    addToWishlistWithCount(cardId, qty);
                } else {
                    addToWishlist(cardId);
                }
            }
        }
        window.toggleWishlistMetaBinder = toggleWishlistMetaBinder;

        function openRarityFromCardDbButton(buttonEl) {
            const cardName = buttonEl?.getAttribute('data-card-name') || '';
            const cardSet = buttonEl?.getAttribute('data-card-set') || '';
            const cardNumber = buttonEl?.getAttribute('data-card-number') || '';
            if (!cardName) return;
            openRaritySwitcherFromDB(cardName, cardSet, cardNumber);
        }
        
        function getRarityClass(rarity) {
            if (!rarity) return '';
            const r = rarity.toLowerCase();
            if (r.includes('common')) return 'rarity-common';
            if (r.includes('uncommon')) return 'rarity-uncommon';
            if (r === 'rare') return 'rarity-rare';
            if (r.includes('holo rare')) return 'rarity-holo';
            if (r.includes('double rare')) return 'rarity-double';
            if (r.includes('triple rare')) return 'rarity-triple';
            if (r.includes('ultra rare')) return 'rarity-ultra';
            if (r.includes('secret rare')) return 'rarity-secret';
            if (r.includes('rainbow rare')) return 'rarity-rainbow';
            if (r === 'art rare') return 'rarity-art';
            if (r.includes('special art')) return 'rarity-special-art';
            if (r.includes('character holo')) return 'rarity-char-holo';
            if (r.includes('character super')) return 'rarity-char-super';
            if (r.includes('radiant')) return 'rarity-radiant';
            if (r === 'shiny rare') return 'rarity-shiny';
            if (r.includes('shiny ultra')) return 'rarity-shiny-ultra';
            if (r.includes('promo')) return 'rarity-promo';
            return '';
        }

        function parseTournamentDate(dateStr) {
            /**
             * Parse tournament date string (e.g., "13th February 2026") to Date object
             * Returns null if parsing fails
             */
            if (!dateStr || dateStr.trim() === '') return null;
            
            try {
                // Remove ordinal suffixes (st, nd, rd, th)
                const cleaned = dateStr.replace(/(\d+)(st|nd|rd|th)/, '$1');
                const parsed = new Date(cleaned);
                return isNaN(parsed.getTime()) ? null : parsed;
            } catch (e) {
                return null;
            }
        }
        
        function getCardReleaseDate(cardStats) {
            /**
             * Get the release date of a card based on its set code
             * Returns Date object or null if not determinable
             */
            if (!cardStats || !cardStats.setCode) {
                // If no set code, try to find earliest tournament date
                if (cardStats && cardStats.tournamentDates && cardStats.tournamentDates.size > 0) {
                    const dates = Array.from(cardStats.tournamentDates)
                        .map(d => parseTournamentDate(d))
                        .filter(d => d !== null);
                    if (dates.length > 0) {
                        return new Date(Math.min(...dates));
                    }
                }
                return null;
            }
            
            const setCode = cardStats.setCode;
            const releaseDateStr = window.SET_RELEASE_DATES[setCode] || window.SET_RELEASE_DATES['DEFAULT'];
            return new Date(releaseDateStr);
        }

        /* ── Die Abdeckung einer Karte ───────────────────────────────────
         *
         * WELCHE ERHEBUNG GEZEIGT WIRD — und warum.
         *
         * Auf denselben Formatschluessel fallen live drei Erhebungen
         * (Tournament / TEF-PBL, Current Meta / Meta Live, Current Meta /
         * Meta Play!; Einzelheiten an window.erhebungen). "Die des
         * laufenden Formats" unterscheidet sie nicht: alle drei tragen
         * TEF-PBL. Gezeigt wird deshalb die GROESSTE — die mit den
         * meisten Decks unter den gerade betrachteten Archetypen. Drei
         * Gruende:
         *
         *   1. Sie ist die breiteste Stichprobe (live 1.187 Decks gegen
         *      253 und 143), also der belastbarste Anteil.
         *   2. Zaehler und Nenner stammen dadurch garantiert aus
         *      derselben Auswertung. Genau das war vorher nicht so.
         *   3. Die Wahl haengt NUR an den Filtern, nicht an der Karte.
         *      Alle Plaketten einer Seite stammen dadurch aus derselben
         *      Erhebung; wuerde je Karte die Erhebung gewaehlt, in der
         *      sie am besten dasteht, waere die Seite systematisch zu
         *      hoch. Bei Gleichstand entscheidet die Einfuegereihenfolge,
         *      also die Reihenfolge der Quellen — stabil ueber Neuladen.
         *
         * Die anderen Erhebungen verschwinden nicht — sie stehen als
         * `weitereErhebungen` im Ergebnis und werden an der Plakette
         * genannt (Name und Bruch), damit ein abweichender Wert
         * sichtbar bleibt, statt von einer Marke angedeutet zu werden.
         */
        function calculateDynamicCoverage(cardName) {
            if (!window.cardDeckCoverageMap || !window.archetypeDeckCounts) {
                return null;
            }
            
            const cardNameLower = normalizeCardName(cardName);
            const cardStats = window.cardDeckCoverageMap.get(cardNameLower);
            
            if (!cardStats) {
                return null;
            }
            
            // Get card release date for temporal filtering
            const cardReleaseDate = getCardReleaseDate(cardStats);
            
            // Get active filters
            const selectedMainPokemons = Array.from(document.querySelectorAll('#mainPokemonList input:checked')).map(cb => cb.value);
            const selectedArchetypes = Array.from(document.querySelectorAll('#archetypeList input:checked')).map(cb => cb.value);
            const selectedMetaFilters = Array.from(document.querySelectorAll('#metaFormatOptions input:checked')).filter(cb => cb.value.startsWith('meta:')).map(cb => cb.value.replace('meta:', ''));
            
            // Get ALL actually existing archetype keys from the data
            const allExistingArchetypeKeys = Array.from(window.archetypeDeckCounts.keys());
            
            let decksFilteredByDate = 0; // Track how many decks were filtered out by date

            // Filter archetype keys based on active filters
            const filteredArchetypeKeys = allExistingArchetypeKeys.filter(archetypeKey => {
                // archetypeKey format: "meta|archetype"
                const [meta, archetype] = archetypeKey.split('|');
                
                // Check meta filter
                if (selectedMetaFilters.length > 0) {
                    if (!selectedMetaFilters.includes(meta)) {
                        return false;
                    }
                }
                
                // Check archetype filter
                if (selectedArchetypes.length > 0) {
                    if (!selectedArchetypes.includes(archetype)) {
                        return false;
                    }
                }
                
                // Check main pokemon filter
                if (selectedMainPokemons.length > 0) {
                    const mainPokemon = hauptPokemonAusArchetyp(archetype);
                    if (!selectedMainPokemons.includes(mainPokemon)) {
                        return false;
                    }
                    
                    // IMPORTANT: When filtering by Main Pokemon, only count archetypes
                    // that have AT LEAST ONE card matching the main pokemon name
                    // This filters out incomplete data where the main pokemon cards weren't scraped
                    const hasMainPokemonCard = Array.from(window.cardDeckCoverageMap.keys()).some(kartenName => {
                        const andereKarte = window.cardDeckCoverageMap.get(kartenName);
                        // Check if this card name contains the main pokemon name
                        // AND this archetype has this card
                        return kartenName.includes(mainPokemon.toLowerCase()) &&
                               andereKarte.archetypesWithCard.has(archetypeKey);
                    });
                    
                    if (!hasMainPokemonCard) {
                        return false; // Skip archetypes with no main pokemon cards
                    }
                }
                
                return true;
            });
            
            if (filteredArchetypeKeys.length === 0) {
                return null;
            }

            const erhebungen = window.erhebungen instanceof Map ? window.erhebungen : new Map();
            if (erhebungen.size === 0) {
                // Ohne Erhebungen laesst sich kein Anteil belegen. Keine Zahl
                // ist hier richtiger als eine hingeschriebene.
                return null;
            }

            /* Eine Erhebung ausrechnen: Zaehler, Nenner, Archetypen —
             * ausschliesslich aus ihren eigenen Zeilen. */
            function rechne(erhebung) {
                /* Kennt diese Erhebung die Karte gar nicht, ist das KEIN
                 * fehlender Wert, sondern eine gemessene Null: in beiden
                 * Quelldateien steht keine einzige Zeile mit 0 Decks
                 * (gemessen 07.09.2026: 0 von 879 und 0 von 4.484). Eine
                 * nicht gespielte Karte wird schlicht nicht aufgefuehrt.
                 * Die Erhebung bleibt deshalb waehlbar und liefert 0. */
                const kartenZeilen = (cardStats.proErhebung instanceof Map
                    ? cardStats.proErhebung.get(erhebung.id)
                    : null) || new Map();

                let nenner = 0;
                let zaehler = 0;
                let maxCount = 0;
                let gedeckelt = false;
                const archetypen = new Set();
                const proArchetyp = new Map();   // UI-94 „Gespielt in“: Decks je Archetyp

                filteredArchetypeKeys.forEach(archetypeKey => {
                    const groesse = erhebung.archetypen.get(archetypeKey);
                    if (!groesse) return; // Diese Erhebung kennt den Archetyp nicht.
                    nenner += groesse;

                    const eintrag = kartenZeilen.get(archetypeKey);
                    if (!eintrag) return;

                    const tournamentDate = parseTournamentDate(eintrag.tournamentDate || null);
                    const entrySetCode = eintrag.setCode || cardStats.setCode;
                    const entryReleaseDateStr = window.SET_RELEASE_DATES[entrySetCode] || window.SET_RELEASE_DATES['DEFAULT'];
                    const entryReleaseDate = entrySetCode ? new Date(entryReleaseDateStr) : cardReleaseDate;
                    // Temporal filtering: only when BOTH dates are known.
                    // City League rows carry no tournament_date and count as current.
                    if (entryReleaseDate && tournamentDate && tournamentDate < entryReleaseDate) {
                        decksFilteredByDate++;
                        return;
                    }

                    /* Mehrere DRUCKE derselben Karte werden zusammengezaehlt
                     * (gewollt: wer die Karte in irgendeinem Druck spielt,
                     * zaehlt). Spielt ein Deck zwei Drucke, zaehlt es dabei
                     * zweimal — dann steht die Summe ueber der Archetypgroesse.
                     * Gemessen 07.09.2026: 9 von 5.351 Erhebung-Karte-Archetyp-
                     * Faellen, alle in "Tournament / TEF-PBL" (z. B. Slowking /
                     * slowpoke 12 bei 11 Decks). Mehr Decks als der Archetyp hat
                     * gibt es nicht; der wahre Wert liegt zwischen dem groessten
                     * Einzeldruck und der Archetypgroesse. Angezeigt wird die
                     * Obergrenze, und die Plakette sagt genau das. */
                    const roh = eintrag.deckCount || 0;
                    if (roh > groesse) {
                        gedeckelt = true;
                        zaehler += groesse;
                    } else {
                        zaehler += roh;
                    }
                    maxCount = Math.max(maxCount, eintrag.maxCount || 0);
                    const archetype = archetypeKey.split('|')[1];
                    if (archetype) {
                        archetypen.add(archetype);
                        const pa = proArchetyp.get(archetype) || { decks: 0, groesse: 0 };
                        pa.decks += Math.min(roh, groesse);
                        pa.groesse += groesse;
                        proArchetyp.set(archetype, pa);
                    }
                });

                if (nenner <= 0) return null;
                return {
                    erhebung: erhebung,
                    nenner: nenner,
                    zaehler: zaehler,
                    maxCount: maxCount,
                    gedeckelt: gedeckelt,
                    archetypen: archetypen,
                    proArchetyp: proArchetyp,
                    prozent: (zaehler / nenner) * 100
                };
            }

            const kandidaten = [];
            erhebungen.forEach(erhebung => {
                const r = rechne(erhebung);
                if (r) kandidaten.push(r);
            });
            if (kandidaten.length === 0) return null;

            // Groesste Erhebung = meiste Decks unter den gefilterten Archetypen.
            // Bei Gleichstand bleibt die zuerst gelesene stehen (stabil).
            let gewaehlt = kandidaten[0];
            for (const k of kandidaten) {
                if (k.nenner > gewaehlt.nenner) gewaehlt = k;
            }

            /* Genannt werden die anderen Erhebungen nur dort, wo sie
             * ABWEICHEN — auf die Stelle genau, die die Plakette zeigt.
             * Drei Erhebungen unter jeder Karte aufzuzaehlen, die alle
             * dasselbe sagen, macht die Abweichung unsichtbar. */
            const _stelle = (p) => Math.round(p * 10);
            const weitereErhebungen = kandidaten
                .filter(k => k !== gewaehlt && _stelle(k.prozent) !== _stelle(gewaehlt.prozent))
                .map(k => ({
                    name: k.erhebung.id,
                    deckCount: k.zaehler,
                    totalDecks: k.nenner,
                    percentage: k.prozent
                }));

            const percentage = gewaehlt.prozent;

            // Enhanced debug logging with temporal filtering info
            if (cardNameLower.includes('dragapult') || cardNameLower.includes('poke pad')) {
                let debugMsg = `[Coverage Debug] ${cardName}: ${gewaehlt.zaehler}/${gewaehlt.nenner} decks = ${percentage.toFixed(1)}%`
                    + ` | Erhebung: ${gewaehlt.erhebung.id} | Archetypes: ${gewaehlt.archetypen.size}/${filteredArchetypeKeys.length}`;
                if (cardReleaseDate) {
                    debugMsg += ` | Release: ${cardReleaseDate.toISOString().split('T')[0]}`;
                }
                if (decksFilteredByDate > 0) {
                    debugMsg += ` | Filtered (before release): ${decksFilteredByDate}`;
                }
                if (weitereErhebungen.length > 0) {
                    debugMsg += ` | weitere: ` + weitereErhebungen
                        .map(w => `${w.name} ${w.deckCount}/${w.totalDecks}`).join(', ');
                }
                devLog(debugMsg);
            }
            
            return {
                percentage: percentage,
                deckCount: gewaehlt.zaehler,
                archetypeCount: gewaehlt.archetypen.size,
                totalDecks: gewaehlt.nenner,
                maxCount: gewaehlt.maxCount,
                /* Woher die Zahl stammt — die Plakette schreibt es hin. */
                erhebung: gewaehlt.erhebung.id,
                erhebungQuelle: gewaehlt.erhebung.quelle,
                erhebungLabel: gewaehlt.erhebung.label,
                weitereErhebungen: weitereErhebungen,
                /* true genau dann, wenn innerhalb DIESER Erhebung die Summe
                 * ueber die Drucke die Archetypgroesse ueberstieg. Dann und
                 * nur dann ist der Wert eine Obergrenze. */
                gedeckelt: gewaehlt.gedeckelt,
                /* UI-94 (Hausi 07.10.2026): „Gespielt in“ — je Archetyp Decks mit der Karte
                 * und Archetypgroesse, groesster Anteil zuerst. Gleiche Erhebung und Filter
                 * wie die Plakette. */
                gespieltIn: (typeof kartenGespieltInListe === 'function') ? kartenGespieltInListe(gewaehlt.proArchetyp) : []
            };
        }

        /* UI-100 N2-08 (07.10.2026): die Erhebung heisst „Quelle / Format“; wo
           beide gleich sind, stand „City League / City League“. Einmal genuegt. */
        function erhebungAnzeige(id) {
            const teile = String(id || '').split(' / ').map(t => t.trim()).filter(Boolean);
            return teile.filter((t, i) => teile.indexOf(t) === i).join(' / ');
        }
        window.erhebungAnzeige = erhebungAnzeige;

/** Ein Suchwort der Mehrwort-Suche: Zahl = Kartennummer (ohne fuehrende
           Nullen), sonst Teilstring im Heuhaufen bzw. Pokédex-Nummer. */
        function kartenSucheTokenPasst(t, haystack, cardNum, dexNum, setCode, setKuerzel) {
            /* VP-11 (05.11.2026): „30C 6“ fand 0 Karten — „30c“ sah aus wie eine
             * Kartennummer mit Buchstabe; „PFL 86“ fand POR 86, weil „pfl“ in
             * „Wachsende Pflanzen-Energie“ steckt. Ein Wort, das genau ein
             * bekanntes Set-Kuerzel ist, meint in der Mehrwortsuche das SET. */
            if (setKuerzel && setKuerzel.has(t)) {
                return String(setCode || '').toLowerCase() === t;
            }
            if (/^\d+[a-z]?$/.test(t)) {
                return String(cardNum || '').replace(/^0+/, '') === t.replace(/^0+/, '');
            }
            return haystack.includes(t)
                || (dexNum !== '' && (dexNum === t || (t.length >= 3 && dexNum.includes(t))));
        }
        window.kartenSucheTokenPasst = kartenSucheTokenPasst;

        function kartenGespieltInListe(proArchetyp) {
            const liste = [];
            (proArchetyp instanceof Map ? proArchetyp : new Map()).forEach(function (v, name) {
                if (!v || !v.groesse) return;
                liste.push({ archetyp: name, decks: v.decks, groesse: v.groesse, prozent: v.decks / v.groesse * 100 });
            });
            /* Gemessen 07.10. (Ultra Ball): nach Prozent sortiert standen oben acht Archetypen mit
               3–6 Decks und 100 % — die grossen Decks erst unter „+ 167 weitere“. Deshalb zuerst
               die Zahl der Decks mit der Karte, dann der Anteil. */
            return liste.sort(function (a, b) { return (b.decks - a.decks) || (b.prozent - a.prozent) || a.archetyp.localeCompare(b.archetyp); });
        }
        window.kartenGespieltInListe = kartenGespieltInListe;

        /** Fuer das Kartendetail: „Gespielt in“ als HTML (leer, wenn nichts bekannt). */
        function kartenGespieltInHtml(cardName) {
            const st = calculateDynamicCoverage(cardName);
            const liste = (st && st.gespieltIn) || [];
            if (!liste.length) return '';
            const de = (typeof getLang !== 'function') || getLang() === 'de';
            const zeilen = liste.slice(0, 8).map(function (e) {
                return '<li><span>' + escapeHtml(e.archetyp) + '</span><span class="zahl">'
                    + _zahlNachSprache(e.prozent, 0) + ' % <small>(' + e.decks + '/' + e.groesse + ')</small></span></li>';
            }).join('');
            const mehr = liste.length > 8 ? '<li class="kgi-mehr">' + (de ? '+ ' + (liste.length - 8) + ' weitere' : '+ ' + (liste.length - 8) + ' more') + '</li>' : '';
            return '<div class="karten-gespielt-in" onclick="event.stopPropagation()"><div class="kgi-titel">'
                + (de ? 'Gespielt in' : 'Played in') + ' <small>' + escapeHtml(erhebungAnzeige(st.erhebung)) + '</small></div><ul>' + zeilen + mehr + '</ul></div>';
        }
        window.kartenGespieltInHtml = kartenGespieltInHtml;

        function openRaritySwitcherFromDB(cardName, set, number, anzeigeZiel) {
            // Create a deckKey format that openRaritySwitcher expects
            const deckKey = `${cardName} (${set} ${number})`;
            openRaritySwitcher(cardName, deckKey, '', anzeigeZiel || '');
        }
        
        function filterCards() {
            // This function is called from the old search box, now handled by filterAndRenderCards
            filterAndRenderCards();
        }
        
        // Rarity Switcher Functions
        let currentRaritySwitcherCard = null;

        function hasLoadedCardDatabaseForRaritySwitcher() {
            return Array.isArray(window.allCardsDatabase) && window.allCardsDatabase.length > 0;
        }

        async function ensureCardDatabaseReadyForRaritySwitcher(options = {}) {
            const maxWaitMs = Number(options.maxWaitMs) > 0 ? Number(options.maxWaitMs) : 5000;
            const pollIntervalMs = Number(options.pollIntervalMs) > 0 ? Number(options.pollIntervalMs) : 100;

            if (hasLoadedCardDatabaseForRaritySwitcher()) return true;

            if (typeof loadAllCardsDatabase === 'function') {
                try {
                    await Promise.resolve(loadAllCardsDatabase());
                } catch (err) {
                    devWarn('[RaritySwitch][ready] loadAllCardsDatabase failed', err);
                }
            }

            if (hasLoadedCardDatabaseForRaritySwitcher()) return true;

            const startedAt = Date.now();
            while ((Date.now() - startedAt) < maxWaitMs) {
                await new Promise(resolve => setTimeout(resolve, pollIntervalMs));
                if (hasLoadedCardDatabaseForRaritySwitcher()) return true;
            }

            return false;
        }

        function resolveRaritySwitchTarget(cardName, deckKey, sourceHint = '') {
            const normalizedActualName = normalizeCardName(cardName || '');
            const parsedMatch = String(deckKey || '').match(/^(.+?)\s*\(([A-Z0-9-]+)\s+([A-Z0-9-]+)\)$/);
            const parsedSet = parsedMatch ? String(parsedMatch[2] || '').toUpperCase() : '';
            const parsedNumber = parsedMatch ? String(parsedMatch[3] || '').toUpperCase() : '';

            const profileHintMatch = String(sourceHint || '').match(/^profile\|(.+)$/);
            if (profileHintMatch) {
                const profileDeckId = profileHintMatch[1];
                const profileDeck = (window.userDecks || []).find(d => String(d && d.id) === String(profileDeckId));
                const profileCards = profileDeck && profileDeck.cards && typeof profileDeck.cards === 'object'
                    ? profileDeck.cards
                    : null;

                if (profileCards) {
                    const directCount = parseInt(profileCards[deckKey], 10) || 0;
                    if (directCount > 0) {
                        return { source: 'profile', oldKey: deckKey, count: directCount, profileDeckId };
                    }

                    let bySetNumberMatch = null;
                    let byNameMatch = null;
                    for (const [key, qty] of Object.entries(profileCards)) {
                        const keyQty = parseInt(qty, 10) || 0;
                        if (keyQty <= 0) continue;
                        const keyMatch = String(key).match(/^(.+?)\s*\(([A-Z0-9-]+)\s+([A-Z0-9-]+)\)$/);
                        const keyName = keyMatch ? keyMatch[1] : key;
                        const keySet = keyMatch ? String(keyMatch[2] || '').toUpperCase() : '';
                        const keyNumber = keyMatch ? String(keyMatch[3] || '').toUpperCase() : '';

                        if (parsedSet && parsedNumber && keySet === parsedSet && keyNumber === parsedNumber) {
                            bySetNumberMatch = { source: 'profile', oldKey: key, count: keyQty, profileDeckId };
                            break;
                        }

                        if (!byNameMatch && normalizeCardName(keyName) === normalizedActualName) {
                            byNameMatch = { source: 'profile', oldKey: key, count: keyQty, profileDeckId };
                        }
                    }

                    if (bySetNumberMatch) return bySetNumberMatch;
                    if (byNameMatch) return byNameMatch;
                }
            }

            const deckContexts = {
                cityLeague: window.cityLeagueDeck || {},
                currentMeta: window.currentMetaDeck || {},
                pastMeta: window.pastMetaDeck || {}
            };

            const orderedSources = [];
            if (sourceHint && deckContexts[sourceHint]) orderedSources.push(sourceHint);
            ['cityLeague', 'currentMeta', 'pastMeta'].forEach(src => {
                if (!orderedSources.includes(src)) orderedSources.push(src);
            });

            for (const source of orderedSources) {
                const deck = deckContexts[source];
                if (!deck || typeof deck !== 'object') continue;

                const directCount = parseInt(deck[deckKey], 10) || 0;
                if (directCount > 0) {
                    return { source, oldKey: deckKey, count: directCount };
                }

                let bySetNumberMatch = null;
                let byNameMatch = null;
                for (const [key, qty] of Object.entries(deck)) {
                    const keyQty = parseInt(qty, 10) || 0;
                    if (keyQty <= 0) continue;
                    const keyMatch = String(key).match(/^(.+?)\s*\(([A-Z0-9-]+)\s+([A-Z0-9-]+)\)$/);
                    const keyName = keyMatch ? keyMatch[1] : key;
                    const keySet = keyMatch ? String(keyMatch[2] || '').toUpperCase() : '';
                    const keyNumber = keyMatch ? String(keyMatch[3] || '').toUpperCase() : '';

                    if (parsedSet && parsedNumber && keySet === parsedSet && keyNumber === parsedNumber) {
                        bySetNumberMatch = { source, oldKey: key, count: keyQty };
                        break;
                    }

                    if (!byNameMatch && normalizeCardName(keyName) === normalizedActualName) {
                        byNameMatch = { source, oldKey: key, count: keyQty };
                    }
                }

                if (bySetNumberMatch) return bySetNumberMatch;
                if (byNameMatch) return byNameMatch;
            }

            devWarn('[RaritySwitch][resolve] target not found', {
                cardName,
                deckKey,
                sourceHint,
                parsedSet,
                parsedNumber,
                orderedSources
            });
            return { source: sourceHint || '', oldKey: deckKey, count: 0 };
        }

        function getRaritySwitcherDeckContext(source, profileDeckId = '') {
            if (profileDeckId) {
                const profileDeck = (window.userDecks || []).find(d => String(d && d.id) === String(profileDeckId));
                const profileCards = profileDeck && profileDeck.cards && typeof profileDeck.cards === 'object'
                    ? profileDeck.cards
                    : null;
                if (!profileDeck || !profileCards) return null;
                return {
                    type: 'profile',
                    source: 'profile',
                    profileDeckId,
                    deck: profileCards,
                    profileDeck
                };
            }

            const deckContexts = {
                cityLeague: { deck: window.cityLeagueDeck || {}, orderKey: 'cityLeagueDeckOrder' },
                currentMeta: { deck: window.currentMetaDeck || {}, orderKey: 'currentMetaDeckOrder' },
                pastMeta: { deck: window.pastMetaDeck || {}, orderKey: 'pastMetaDeckOrder' }
            };
            if (!deckContexts[source]) return null;
            return {
                type: 'temporary',
                source,
                deck: deckContexts[source].deck,
                orderKey: deckContexts[source].orderKey
            };
        }

        function getDeckDistributionForCard(deckObj, cardName) {
            const distribution = new Map();
            let total = 0;
            const wanted = normalizeCardName(cardName);
            Object.entries(deckObj || {}).forEach(([key, qty]) => {
                const count = parseInt(qty, 10) || 0;
                if (count <= 0) return;
                const match = String(key).match(/^(.+?)\s*\(([A-Z0-9-]+)\s+([A-Z0-9-]+)\)$/);
                const keyName = match ? match[1] : key;
                if (normalizeCardName(keyName) !== wanted) return;
                total += count;
                if (match) {
                    const set = String(match[2] || '').toUpperCase();
                    const number = String(match[3] || '').toUpperCase();
                    distribution.set(`${set}-${number}`, count);
                }
            });
            return { distribution, total };
        }

        /* ── Drucke einer Karte sammeln ─────────────────────────────────
         *
         * Der Block lag bis hierher mitten in openRaritySwitcher(). Er
         * beantwortet eine Frage, die nicht am Deck haengt: welche
         * Drucke gibt es von dieser Karte? Die Format-Staples brauchen
         * dieselbe Antwort, ohne dass ein Deck im Spiel ist — darum
         * steht er jetzt fuer sich. Reine Verschiebung, keine
         * geaenderte Auswahl.
         *
         * Rueckgabe: { currentCard, isPokemonCard, versions }.
         * versions ist leer, wenn nichts Vollstaendiges gefunden wurde;
         * der Aufrufer entscheidet, was er dann sagt.
         */
        /* WANN IST EIN DRUCK WAEHLBAR?
         *
         * BEFUND (Betreiber, 25.09.2026, Bildschirmfoto „Meine Decks"):
         * „bei den Metal Energien sind SVE 24 nicht zur Auswahl dabei".
         * Angeboten wurden SFA 99, CRZ 159, EVS 237, SUM 163, EVO 98,
         * GEN 82, XY 139, BLW 112, CL 87, CL 95 — keine einzige
         * SVE-Energie. Dabei ist SVE der Druck, den heute jedes Deck
         * spielt.
         *
         * URSACHE: der Filter verlangte neben dem Bild auch eine
         * RARITY. Die Kartendatenbank fuehrt fuer 167 englische
         * Trainer- und Energiekarten keine — darunter ALLE 24
         * SVE-Basis-Energien (gemessen 25.09.2026 ueber
         * data/cards_chunk_*.json). Die Karten sind vollstaendig
         * vorhanden, nur eine Spalte ist leer.
         *
         * Die Rarity wird an der Kachel ohnehin schon als fehlend
         * behandelt („Rarity: N/A", Abzeichen „Unknown"). Eine leere
         * Anzeigespalte darf einen echten Druck nicht aus der Auswahl
         * werfen; was der Druck wirklich braucht, ist ein Bild — sonst
         * waere die Kachel leer und der Proxy-Druck weiss.
         */
        function druckIstWaehlbar(version) {
            if (!version) return false;
            const direkt = version.image_url && String(version.image_url).trim() !== '';
            if (direkt) return true;
            return !!(typeof getUnifiedCardImage === 'function'
                && getUnifiedCardImage(version.set, version.number));
        }
        window.druckIstWaehlbar = druckIstWaehlbar;

        function collectCardPrints(cardName, set, number) {
            const actualCardName = String(cardName || '');
            const normalizedActualCardName = normalizeCardName(actualCardName);
            const currentSet = String(set || '').toUpperCase();
            const currentNumber = String(number || '').toUpperCase();

            const cardMatchesActualName = (candidate) => {
                if (!candidate) return false;
                const candidateName = normalizeCardName(candidate.name || '');
                const candidateNameEn = normalizeCardName(candidate.name_en || '');
                return candidateName === normalizedActualCardName || candidateNameEn === normalizedActualCardName;
            };

            // Find current card's data
            let currentCard = null;
            if (currentSet && currentNumber) {
                currentCard = (window.cardsBySetNumberMap || {})[`${currentSet}-${currentNumber}`] || null;
            }
            
            // Fallback: If no SET/NUMBER available, find the card with HIGHEST RARITY and MOST international_prints
            // This ensures we get the complete list AND prefer special versions (e.g., MEP Promos over Common prints)
            if (!currentCard && window.allCardsDatabase) {
                const candidateCards = window.allCardsDatabase.filter(c => 
                    cardMatchesActualName(c) && c.type && c.type.trim() !== '' && c.international_prints
                );
                
                if (candidateCards.length > 0) {
                    // Sort by rarity (descending), then by number of international_prints (descending)
                    candidateCards.sort((a, b) => {
                        // First: Compare rarity (higher rarity = better)
                        const rarityDiff = getRarityRank(b.rarity) - getRarityRank(a.rarity);
                        if (rarityDiff !== 0) {
                            return rarityDiff;
                        }
                        
                        // Second: Compare number of international_prints (more prints = more complete data)
                        const aCount = (a.international_prints || '').split(',').length;
                        const bCount = (b.international_prints || '').split(',').length;
                        return bCount - aCount;
                    });
                    
                    currentCard = candidateCards[0];
                    const intPrintCount = (currentCard.international_prints || '').split(',').length;
                    devLog(`[openRaritySwitcher] Using card with HIGHEST RARITY as reference: ${currentCard.set}-${currentCard.number} (${currentCard.rarity}, ${intPrintCount} prints)`);
                } else {
                    // Fallback to any card with this name (for type detection)
                    let fallbackCard = (window.cardIndexMap && window.cardIndexMap.get(actualCardName)) || null;
                    if (!fallbackCard) {
                        fallbackCard = window.allCardsDatabase.find(c => cardMatchesActualName(c)) || null;
                    }
                    if (fallbackCard) {
                        currentCard = fallbackCard;
                        devLog(`[openRaritySwitcher] Using fallback card for type detection: ${fallbackCard.set}-${fallbackCard.number} (${fallbackCard.type})`);
                    }
                }
            }
            
            // Determine if this is a Pokemon card or Trainer/Energy card
            // Trainer/Energy types: Supporter, Item, Stadium, Tool, Energy, Special Energy, Basic Energy
            const trainerEnergyTypes = ['Supporter', 'Item', 'Stadium', 'Tool', 'Energy', 'Special Energy', 'Basic Energy'];
            const isPokemonCard = currentCard && currentCard.type && !trainerEnergyTypes.includes(currentCard.type);
            
            // Find all versions based on card type
            let versions = [];
            
            if (isPokemonCard) {
                // POKEMON CARDS: Use international_prints from Limitless "Int. Prints" table
                // This is THE definitive source - shows ALL functionally identical cards
                // regardless of artwork, illustrator, or set
                if (currentCard && currentCard.international_prints) {
                    // Build transitive closure of international_prints starting
                    // from the current card.  Two cards are "connected" when their
                    // int-print lists overlap.  This correctly groups reprints
                    // (e.g. MEP-33 ↔ MEG-77) without merging functionally
                    // different cards that happen to share the same name
                    // (e.g. Riolu ASC-112 vs Riolu PRE-50).

                    // Seed: int-prints of the current card
                    const seedIds = new Set(
                        currentCard.international_prints.split(',').map(s => s.trim()).filter(Boolean)
                    );

                    // Collect every card with the same name that has int-prints
                    const allMatchingCards = window.allCardsDatabase.filter(c => cardMatchesActualName(c) && c.international_prints);

                    // Iteratively grow the set until stable (transitive closure)
                    let changed = true;
                    while (changed) {
                        changed = false;
                        for (const c of allMatchingCards) {
                            const ids = c.international_prints.split(',').map(s => s.trim()).filter(Boolean);
                            const overlaps = ids.some(id => seedIds.has(id));
                            if (overlaps) {
                                for (const id of ids) {
                                    if (!seedIds.has(id)) {
                                        seedIds.add(id);
                                        changed = true;
                                    }
                                }
                            }
                        }
                    }

                    // Find all DB cards that belong to this closure
                    versions = window.allCardsDatabase.filter(card => {
                        const cardId = `${card.set}-${card.number}`;
                        return seedIds.has(cardId);
                    });

                    // Prefer exact/normalized name matches when available.
                    const nameMatchedVersions = versions.filter(card => cardMatchesActualName(card));
                    if (nameMatchedVersions.length > 0) {
                        versions = nameMatchedVersions;
                    }
                    
                    devLog(`[Pokemon Card] Found ${versions.length} international prints (transitive closure)`);
                    devLog(`[Pokemon Card] Closure IDs:`, [...seedIds]);
                } else {
                    // No international_prints data available - show only current card
                    versions = currentCard ? [currentCard] : [];
                    console.warn(`[Pokemon Card] No international_prints data available, showing only current version`);
                }
            } else {
                // TRAINER/ENERGY CARDS: Use name-based matching
                // All versions with same name are functionally identical (reprints)
                if (window.cardsByNameMap && window.cardsByNameMap[actualCardName]) {
                    versions = window.cardsByNameMap[actualCardName].slice();
                    devLog(`[Trainer/Energy] Found ${versions.length} reprints via name matching`);
                } else if (window.allCardsDatabase) {
                    versions = window.allCardsDatabase.filter(card => cardMatchesActualName(card));
                    devLog(`[Trainer/Energy] Found ${versions.length} reprints via direct search`);
                } else {
                    versions = currentCard ? [currentCard] : [];
                }
            }
            
            // Filter to English/international sets only.
            // Japanese-only sets (image_url contains _JP_LG) are excluded –
            // they are only useful for Deck Analysis Japan previews.
            const JAPANESE_SET_PATTERN = /\/(M[0-9]+)\//i;
            const isJapaneseCard = (card) => {
                const imgUrl = card.image_url || '';
                if (imgUrl.includes('_JP_LG.') || imgUrl.includes('/tpc/')) return true;
                if (JAPANESE_SET_PATTERN.test(imgUrl) && !imgUrl.includes('/tpci/')) return true;
                return false;
            };
            const beforeJpFilter = versions.length;
            versions = versions.filter(v => !isJapaneseCard(v));
            if (beforeJpFilter > versions.length) {
                devLog(`[openRaritySwitcher] Removed ${beforeJpFilter - versions.length} Japanese-only versions`);
            }

            if (!isPokemonCard && window.englishSetCodes && window.englishSetCodes.size > 0) {
                const beforeEnglishFilter = versions.length;
                versions = versions.filter(version => window.englishSetCodes.has(version.set));
                devLog(`[openRaritySwitcher] English filter: ${beforeEnglishFilter} → ${versions.length} versions (Trainer/Energy only)`);
            }
            
            // Filter to only show cards with COMPLETE data
            // Special handling: Pokemon cards found via international_prints are trusted (Limitless data is reliable)
            // For Trainer/Energy (name-based matching), apply lighter filter - we only need rarity + image_url
            const beforeCompleteFilter = versions.length;
            if (!isPokemonCard) {
                // TRAINER/ENERGY: der Druck braucht ein BILD — sonst nichts.
                // Note: international_prints not required for Trainer/Energy (all same name = functionally identical)
                versions = versions.filter(druckIstWaehlbar);
                if (beforeCompleteFilter > versions.length) {
                    devLog(`[Trainer/Energy Filter] Filtered out ${beforeCompleteFilter - versions.length} incomplete cards`);
                    devLog(`[openRaritySwitcher] After complete data filter: ${versions.length} versions`);
                }
            } else {
                // POKEMON: Trust international_prints data from Limitless - show all versions even if rarity/image missing
                // These are functionally identical cards validated by Limitless TCG database
                devLog(`[Pokemon Filter] Showing all ${versions.length} international prints (trusted Limitless data)`);
            }

            return { currentCard, isPokemonCard, versions };
        }

        /* anzeigeZiel: leer = der gewohnte Deck-Tausch. 'staples' = der
         * Schalter wurde aus den Format-Staples geoeffnet, wo es kein Deck
         * gibt. Dort waehlt ein Klick nur, welcher Druck angezeigt wird —
         * bis hierher lief genau dieser Weg in "Diese Karte wurde im
         * aktuellen Deck nicht gefunden", weil er nach einem Deck suchte,
         * das es nie gab. */
        /* UI-165 (Hausi 24.11.2026): „ueber den Rarity-Switcher eine andere
         * Raritaet ZUSAETZLICH auf die Wunschliste“. Ein Knopf je Print, der
         * genau diesen Print (Name|Set|Nummer) setzt oder entfernt. */
        function raritySwitcherWunschKnopf(cardId) {
            const drauf = !!(window.userWishlist && window.userWishlist.has(cardId));
            return `<button type="button" class="rarity-option-wunsch${drauf ? ' ist-gewuenscht' : ''}"
                        data-card-id="${escapeHtmlAttr(cardId)}" aria-pressed="${drauf ? 'true' : 'false'}"
                        onclick="event.stopPropagation(); raritySwitcherWunsch(this)">${t(drauf ? 'rarity.wunschDrauf' : 'rarity.wunschAdd')}</button>`;
        }
        async function raritySwitcherWunsch(btn) {
            const id = btn && btn.getAttribute('data-card-id');
            if (!id || typeof toggleWishlist !== 'function') return;
            await toggleWishlist(id);
            const drauf = !!(window.userWishlist && window.userWishlist.has(id));
            btn.classList.toggle('ist-gewuenscht', drauf);
            btn.setAttribute('aria-pressed', drauf ? 'true' : 'false');
            btn.textContent = t(drauf ? 'rarity.wunschDrauf' : 'rarity.wunschAdd');
            if (typeof window.staplesHerzenAbgleichen === 'function') window.staplesHerzenAbgleichen();
        }
        window.raritySwitcherWunsch = raritySwitcherWunsch;

        async function openRaritySwitcher(cardName, deckKey, sourceHint = '', anzeigeZiel = '') {
            const isReady = await ensureCardDatabaseReadyForRaritySwitcher();
            if (!isReady) {
                showToast(t('toast.cardsNotLoaded'), 'info');
                return;
            }

            const safeDeckKey = String(deckKey || '');

            // Extract card name from deckKey if needed (handle "CardName (SET NUM)" format)
            const baseNameMatch = safeDeckKey.match(/^(.+?)\s*\(/);
            const actualCardName = baseNameMatch ? baseNameMatch[1] : cardName;
            /* Namensvergleich und Druckliste stehen jetzt in
             * collectCardPrints() — hier wird nur noch danach gefragt. */

            // Extract set and number from deckKey (e.g., "Boss's Orders (RCL 189)" -> set="RCL", number="189")
            const setNumMatch = safeDeckKey.match(/\(([A-Z0-9-]+)\s+([A-Z0-9-]+)\)/);
            let currentSet = '';
            let currentNumber = '';
            if (setNumMatch) {
                currentSet = setNumMatch[1];
                currentNumber = setNumMatch[2];
            }
            
            devLog(`[openRaritySwitcher] cardName: ${cardName}, deckKey: ${safeDeckKey}, actualCardName: ${actualCardName}`);

            const resolvedTarget = resolveRaritySwitchTarget(actualCardName, safeDeckKey, sourceHint);
            currentRaritySwitcherCard = {
                cardName: actualCardName,
                deckKey: safeDeckKey,
                source: resolvedTarget.source || sourceHint || '',
                resolvedOldKey: resolvedTarget.oldKey || safeDeckKey,
                resolvedCount: resolvedTarget.count || 0,
                profileDeckId: resolvedTarget.profileDeckId || (String(sourceHint || '').startsWith('profile|') ? String(sourceHint).slice('profile|'.length) : '')
            };

            const activeDeckContext = getRaritySwitcherDeckContext(
                currentRaritySwitcherCard.source,
                currentRaritySwitcherCard.profileDeckId
            );
            const activeDistribution = activeDeckContext
                ? getDeckDistributionForCard(activeDeckContext.deck, actualCardName)
                : { distribution: new Map(), total: 0 };
            currentRaritySwitcherCard.totalCopies = activeDistribution.total;

            /* Zwei Wege durch dasselbe Fenster. Mit Deck: Stueckzahlen
             * verteilen, Drucke tauschen — wie bisher. Ohne Deck: nur
             * waehlen, welcher Druck angezeigt wird. Der zweite Fall
             * entstand nicht neu, er lief bis hierher in eine
             * Fehlermeldung ("Diese Karte wurde im aktuellen Deck nicht
             * gefunden"), weil das Fenster nach einem Deck suchte, das
             * es an dieser Stelle nie gab. */
            const nurAnzeige = anzeigeZiel === 'staples' || anzeigeZiel === 'wunschliste' || !activeDeckContext;
            // Aus der Wunschliste geoeffnet gibt es nichts „anzuzeigen“ — dort zaehlt nur ♡ je Print.
            const ohneZeigen = anzeigeZiel === 'wunschliste';
            devLog('[RaritySwitch][open] resolved target', {
                input: { cardName, deckKey: safeDeckKey, sourceHint },
                resolved: currentRaritySwitcherCard
            });
            
            const printInfo = collectCardPrints(actualCardName, currentSet, currentNumber);
            const currentCard = printInfo.currentCard;
            const isPokemonCard = printInfo.isPokemonCard;
            let versions = printInfo.versions;
            
            if (versions.length === 0) {
                showToast(t('toast.noCompleteVersions').replace('{n}', actualCardName), 'warning', 5000);
                console.error(`[openRaritySwitcher] No complete versions found for "${actualCardName}".`);
                return;
            }

            // Build rarity options
            const optionsList = document.getElementById('rarityOptionsList');
            if (!optionsList) {
                console.error('[openRaritySwitcher] #rarityOptionsList not found in DOM');
                showToast(t('toast.rarityUiMissing'), 'warning', 4000);
                return;
            }
            optionsList.innerHTML = '';

            versions.forEach(version => {
                const optionDiv = document.createElement('div');
                optionDiv.className = 'rarity-option-card';
                
                // Check if this is the current version
                const versionKey = `${actualCardName} (${version.set} ${version.number})`;
                if (safeDeckKey === versionKey) {
                    optionDiv.classList.add('selected');
                }
                
                let imageHtml = '';
                const imageUrl = getUnifiedCardImage(version.set, version.number) || version.image_url || '';

                // Collection count badge for this exact print
                const _rsCollId = `${actualCardName}|${version.set}|${version.number}`;
                const _rsOwnedQty = (window.userCollectionCounts && window.userCollectionCounts.get(_rsCollId)) || 0;
                const _rsOwnedBadge = _rsOwnedQty > 0
                    ? `<div class="card-database-owned-badge-alt">${_rsOwnedQty}×</div>`
                    : '';
                imageHtml = `<div style="position:relative;display:block;"><img src="${imageUrl}" alt="${actualCardName} - ${version.rarity}" loading="lazy">${_rsOwnedBadge}</div>`;
                
                const rarityBadgeColor = getRarityColor(version.rarity);
                
                // Get price and Cardmarket URL
                const eurPrice = version.eur_price || '';
                const cardmarketUrl = version.cardmarket_url || '';
                const priceDisplay = eurPrice || 'Preis N/A';
                const cardmarketBtnClass = eurPrice ? 'btn-cardmarket rarity-option-cardmarket' : 'btn-cardmarket rarity-option-cardmarket no-price';

                const _rsOwnedLine = _rsOwnedQty > 0
                    ? `<div class="card-database-owned-line">&#10003; ${_rsOwnedQty}x ${t('rarity.inCollection')}</div>`
                    : `<div class="card-database-not-owned-line">${t('rarity.notInCollection')}</div>`;

                let _rsOtherPrintsQty = 0;
                if (window.userCollectionCounts instanceof Map && window.userCollectionCounts.size > 0) {
                    const normalizedCurrentName = normalizeCardName(actualCardName);
                    const normalizedSet = String(version.set || '').toUpperCase();
                    const normalizedNumber = String(version.number || '').toUpperCase();
                    window.userCollectionCounts.forEach((qty, collKey) => {
                        const ownedQty = parseInt(qty, 10) || 0;
                        if (ownedQty <= 0) return;
                        const parts = String(collKey || '').split('|');
                        if (parts.length < 3) return;
                        const keyName = parts[0];
                        const keySet = String(parts[1] || '').toUpperCase();
                        const keyNumber = String(parts[2] || '').toUpperCase();
                        if (normalizeCardName(keyName) !== normalizedCurrentName) return;
                        if (keySet === normalizedSet && keyNumber === normalizedNumber) return;
                        _rsOtherPrintsQty += ownedQty;
                    });
                }
                const _rsOtherPrintLine = _rsOtherPrintsQty > 0
                    ? `<div class="card-database-other-prints-line">${t('rarity.otherPrints')}: ${_rsOtherPrintsQty}x</div>`
                    : '';

                const optionSet = String(version.set || '').toUpperCase();
                const optionNumber = String(version.number || '').toUpperCase();
                const optionDistributionKey = `${optionSet}-${optionNumber}`;
                const assignedQty = activeDistribution.distribution.get(optionDistributionKey) || 0;
                const safeOptionCardName = escapeHtmlAttr(escapeJsStr(actualCardName));
                
                optionDiv.innerHTML = `
                    ${imageHtml}
                    <div class="rarity-option-info">
                        <div><strong>${version.set} ${version.number}</strong></div>
                        <div class="rarity-option-rarity">Rarity: ${version.rarity || 'N/A'}</div>
                        ${_rsOwnedLine}
                        ${_rsOtherPrintLine}
                    </div>
                    ${nurAnzeige ? '' : `
                    <div class="rarity-option-qty-wrap">
                        <label class="rarity-option-qty-label">Deck Qty</label>
                        <input
                            type="number"
                            class="rarity-option-qty-input"
                            min="0"
                            max="60"
                            step="1"
                            value="${assignedQty}"
                            data-set="${escapeHtmlAttr(optionSet)}"
                            data-number="${escapeHtmlAttr(optionNumber)}"
                            onclick="event.stopPropagation();"
                            oninput="this.value = Math.max(0, Math.min(60, parseInt(this.value || '0', 10) || 0));"
                        >
                    </div>`}
                    <div class="rarity-badge" style="--rarity-badge-bg: ${rarityBadgeColor};">
                        ${version.rarity || 'Unknown'}
                    </div>
                    ${nurAnzeige ? (ohneZeigen ? '' : `
                    <button class="btn btn-primary rarity-option-swap-all-btn"
                            onclick="event.stopPropagation(); waehleAnzeigeDruck('${safeOptionCardName}', '${escapeHtmlAttr(escapeJsStr(currentSet))}', '${escapeHtmlAttr(escapeJsStr(currentNumber))}', '${escapeHtmlAttr(escapeJsStr(optionSet))}', '${escapeHtmlAttr(escapeJsStr(optionNumber))}')"
                            title="${t('rarity.showThisPrint')}">
                        ${t('rarity.showThisPrint')}
                    </button>`) : `
                    <button class="btn btn-primary rarity-option-swap-all-btn"
                            onclick="event.stopPropagation(); selectRarityVersion('${escapeHtmlAttr(escapeJsStr(optionSet))}', '${escapeHtmlAttr(escapeJsStr(optionNumber))}', '${escapeHtmlAttr(escapeJsStr(safeDeckKey))}', '${safeOptionCardName}', '${escapeHtmlAttr(escapeJsStr((currentRaritySwitcherCard && currentRaritySwitcherCard.source) || ''))}')"
                            title="${t('rarity.swapAll')}">
                        ${t('rarity.swapAll')}
                    </button>`}
                    ${raritySwitcherWunschKnopf(_rsCollId)}
                    ${cardmarketUrl ? `
                        <button class="${cardmarketBtnClass} card-database-price-btn" 
                                onclick="event.stopPropagation(); openCardmarket('${escapeHtmlAttr(escapeJsStr(cardmarketUrl))}', '');" 
                                title="${t('rarity.buyCardmarket')} ${priceDisplay}">
                            ${priceDisplay}
                        </button>
                    ` : ''}
                `;
                
                optionsList.appendChild(optionDiv);
            });

            // ── Official Play! Pokémon Prize Pack (stamped) prints ───────────
            // Show the stamped variant as an alternative print for any version of
            // this card that has one. Read-only tiles (no Deck-Qty input / swap),
            // so the deck-distribution math is untouched. Image click enlarges the
            // stamped art. Keyed by the print's set+number (matches the card DB).
            try {
                const ppsIdx = window.prizePackImagesIndex;
                if (ppsIdx && typeof ppsIdx === 'object') {
                    const seenPps = new Set();
                    versions.forEach(v => {
                        const s = String(v.set || '').toUpperCase();
                        const nStripped = String(v.number || '').replace(/^0+/, '') || '0';
                        const e = ppsIdx[`${s}-${nStripped}`];
                        if (!e) return;
                        const stampedUrl = e.en || e.de || '';
                        if (!stampedUrl || seenPps.has(stampedUrl)) return;
                        seenPps.add(stampedUrl);

                        const tile = document.createElement('div');
                        tile.className = 'rarity-option-card rarity-option-prizepack';
                        const safeName = escapeHtmlAttr(escapeJsStr(actualCardName));
                        const safeUrl = escapeHtmlAttr(escapeJsStr(stampedUrl));
                        tile.innerHTML = `
                            <div style="position:relative;display:block;cursor:zoom-in;"
                                 onclick="if(typeof showImageView==='function')showImageView('${safeUrl}','${safeName}','','','')">
                                <img src="${escapeHtmlAttr(stampedUrl)}" alt="${escapeHtmlAttr(actualCardName)} – Prize Pack" loading="lazy">
                            </div>
                            <div class="rarity-option-info">
                                <div><strong>${t('rarity.prizePackPrint')}</strong></div>
                                <div class="rarity-option-rarity">${escapeHtml(t('cards.prizePackSeries'))} ${e.series} · ${v.set} ${v.number}</div>
                            </div>
                            <div class="rarity-badge" style="--rarity-badge-bg:#c0392b;">Prize Pack</div>
                        `;
                        optionsList.appendChild(tile);
                    });
                }
            } catch (ppsErr) {
                console.warn('[RaritySwitch] prize-pack tiles failed:', ppsErr);
            }

            const controlsHost = document.getElementById('raritySwitcherDistributionControls');
            const totalCopies = currentRaritySwitcherCard.totalCopies || 0;
            /* Ohne Deck gibt es keine Stueckzahlen zu verteilen — dann
             * bleibt unten nur das Schliessen stehen, statt eine Rechnung
             * anzubieten, die ins Leere greift. */
            const controlsHtml = nurAnzeige ? `
                <div class="rarity-switcher-modal-buttons" id="raritySwitcherDistributionControls">
                    <div class="rarity-distribution-summary">${t('rarity.displayOnlyHint')}</div>
                    <button class="btn btn-secondary" onclick="closeRaritySwitcher()">Close</button>
                </div>
            ` : `
                <div class="rarity-switcher-modal-buttons" id="raritySwitcherDistributionControls">
                    <div class="rarity-distribution-summary">${t('rarity.deckCopies')}: <strong>${totalCopies}</strong>. ${t('rarity.sumMustMatch')}</div>
                    <button class="btn btn-primary" onclick="applyRarityDistribution()">Apply Quantities</button>
                    <button class="btn btn-secondary" onclick="closeRaritySwitcher()">Close</button>
                </div>
            `;
            if (controlsHost) {
                controlsHost.outerHTML = controlsHtml;
            } else {
                optionsList.insertAdjacentHTML('afterend', controlsHtml);
            }

            document.getElementById('raritySwitcherTitle').textContent = `${actualCardName} – ${(typeof getLang === 'function' && getLang() === 'en') ? 'Rarity Switcher' : 'Print wählen'}`;
            const modal = document.getElementById('raritySwitcherModal');
            if (!modal) {
                console.error('[openRaritySwitcher] #raritySwitcherModal not found in DOM');
                showToast(t('toast.rarityModalMissing'), 'warning', 4000);
                return;
            }
            modal.classList.add('show');
            if (window.HintergrundSperre) window.HintergrundSperre.sperren('seltenheitswaehler');
        }

        async function selectRarityVersion(setCode, setNumber, oldDeckKey, cardName, sourceHint = '') {
            const match = String(oldDeckKey || '').match(/^(.+?)\s*\(/);
            const actualCardName = cardName || (match ? match[1] : oldDeckKey);
            const newKey = `${actualCardName} (${setCode} ${setNumber})`;
            const normalizedActualName = normalizeCardName(actualCardName);

            const profileDeckId = (currentRaritySwitcherCard && currentRaritySwitcherCard.profileDeckId)
                || ((String(sourceHint || '').startsWith('profile|')) ? String(sourceHint).slice('profile|'.length) : '');
            if (profileDeckId) {
                const profileDeck = (window.userDecks || []).find(d => String(d && d.id) === String(profileDeckId));
                const profileCards = profileDeck && profileDeck.cards && typeof profileDeck.cards === 'object'
                    ? profileDeck.cards
                    : null;

                if (!profileDeck || !profileCards) {
                    showToast(t('cardsDb.savedDeckLoadError'), 'warning');
                    closeRaritySwitcher();
                    return;
                }

                let resolvedOldKey = '';
                let resolvedCount = 0;

                const preOldKey = currentRaritySwitcherCard && currentRaritySwitcherCard.resolvedOldKey;
                if (preOldKey) {
                    const preCount = parseInt(profileCards[preOldKey], 10) || 0;
                    if (preCount > 0) {
                        resolvedOldKey = preOldKey;
                        resolvedCount = preCount;
                    }
                }

                if (!resolvedOldKey) {
                    const directCount = parseInt(profileCards[oldDeckKey], 10) || 0;
                    if (directCount > 0) {
                        resolvedOldKey = oldDeckKey;
                        resolvedCount = directCount;
                    }
                }

                if (!resolvedOldKey) {
                    for (const [key, qty] of Object.entries(profileCards)) {
                        const keyQty = parseInt(qty, 10) || 0;
                        if (keyQty <= 0) continue;
                        const keyMatch = String(key).match(/^(.+?)\s*\(/);
                        const keyName = keyMatch ? keyMatch[1] : key;
                        if (normalizeCardName(keyName) === normalizedActualName) {
                            resolvedOldKey = key;
                            resolvedCount = keyQty;
                            break;
                        }
                    }
                }

                if (!resolvedOldKey || resolvedCount <= 0) {
                    showToast(t('cardsDb.cardNotInSavedDeck'), 'warning');
                    closeRaritySwitcher();
                    return;
                }

                delete profileCards[resolvedOldKey];
                profileCards[newKey] = (parseInt(profileCards[newKey], 10) || 0) + resolvedCount;

                const totalCards = Object.values(profileCards).reduce((sum, qty) => sum + (parseInt(qty, 10) || 0), 0);
                const updatedProfileDeck = {
                    ...profileDeck,
                    cards: profileCards,
                    totalCards
                };

                setRarityPreference(actualCardName, { mode: 'specific', set: setCode, number: setNumber, vonHand: true });

                if (typeof saveDeck === 'function') {
                    await saveDeck(updatedProfileDeck);
                } else {
                    throw new Error('saveDeck function is not available');
                }

                /* Das bearbeitete Deck bleibt offen.
                 *
                 * BEFUND (Betreiber, 25.09.2026): „wenn ich in my decks
                 * eine Karte den Rarity Switcher nutze, klappt sich das
                 * Deck wieder ein … ich will, dass ich mein Deck
                 * bearbeiten kann und es aufgeklappt bleibt." Plus und
                 * Minus in „Meine Decks" machen das laengst; nur dieser
                 * Weg zeichnete die Liste neu und liess sie zugeklappt. */
                if (typeof updateDecksUI === 'function') {
                    updateDecksUI(profileDeckId);
                }

                closeRaritySwitcher();
                return;
            }

            const deckContexts = {
                cityLeague: { deck: window.cityLeagueDeck || {}, orderKey: 'cityLeagueDeckOrder' },
                currentMeta: { deck: window.currentMetaDeck || {}, orderKey: 'currentMetaDeckOrder' },
                pastMeta: { deck: window.pastMetaDeck || {}, orderKey: 'pastMetaDeckOrder' }
            };

            const orderedSources = [];
            if (sourceHint && deckContexts[sourceHint]) orderedSources.push(sourceHint);
            ['cityLeague', 'currentMeta', 'pastMeta'].forEach(src => {
                if (!orderedSources.includes(src)) orderedSources.push(src);
            });

            let resolvedSource = '';
            let resolvedOldKey = '';
            let resolvedCount = 0;

            if (currentRaritySwitcherCard) {
                const preSource = currentRaritySwitcherCard.source || '';
                const preOldKey = currentRaritySwitcherCard.resolvedOldKey || '';
                if (preSource && deckContexts[preSource]) {
                    const preDeck = deckContexts[preSource].deck;
                    const preCount = parseInt(preDeck[preOldKey], 10) || 0;
                    if (preCount > 0) {
                        resolvedSource = preSource;
                        resolvedOldKey = preOldKey;
                        resolvedCount = preCount;
                    }
                }
            }

            for (const source of orderedSources) {
                if (resolvedCount > 0) break;
                const ctx = deckContexts[source];
                const deck = ctx.deck;
                if (!deck || typeof deck !== 'object') continue;

                const directCount = parseInt(deck[oldDeckKey], 10) || 0;
                if (directCount > 0) {
                    resolvedSource = source;
                    resolvedOldKey = oldDeckKey;
                    resolvedCount = directCount;
                    break;
                }

                // Fallback: find matching card-name key in that deck.
                for (const [key, qty] of Object.entries(deck)) {
                    const keyQty = parseInt(qty, 10) || 0;
                    if (keyQty <= 0) continue;
                    const keyMatch = String(key).match(/^(.+?)\s*\(/);
                    const keyName = keyMatch ? keyMatch[1] : key;
                    if (normalizeCardName(keyName) === normalizedActualName) {
                        resolvedSource = source;
                        resolvedOldKey = key;
                        resolvedCount = keyQty;
                        break;
                    }
                }
                if (resolvedCount > 0) break;
            }

            if (!resolvedSource || resolvedCount <= 0) {
                devWarn('[RaritySwitch][select] replacement failed - card not found in deck', {
                    setCode,
                    setNumber,
                    oldDeckKey,
                    actualCardName,
                    sourceHint,
                    preResolved: currentRaritySwitcherCard || null
                });
                showToast(t('cardsDb.cardNotInCurrentDeck'), 'warning');
                closeRaritySwitcher();
                return;
            }

            const ctx = deckContexts[resolvedSource];
            const deck = ctx.deck;
            delete deck[resolvedOldKey];
            deck[newKey] = (parseInt(deck[newKey], 10) || 0) + resolvedCount;

            const order = Array.isArray(window[ctx.orderKey]) ? window[ctx.orderKey] : [];
            const oldKeyIndex = order.indexOf(resolvedOldKey);
            if (oldKeyIndex !== -1) {
                order[oldKeyIndex] = newKey;
            } else if (!order.includes(newKey)) {
                order.push(newKey);
            }
            // De-duplicate order entries after replacement.
            window[ctx.orderKey] = order.filter((value, index, arr) => arr.indexOf(value) === index);

            // Save preference and refresh complete deck UI/persistence.
            setRarityPreference(actualCardName, { mode: 'specific', set: setCode, number: setNumber, vonHand: true });
            devLog('[RaritySwitch][select] replacement success', {
                source: resolvedSource,
                oldKey: resolvedOldKey,
                newKey,
                movedCount: resolvedCount
            });
            updateDeckDisplay(resolvedSource);

            closeRaritySwitcher();
        }

        async function applyRarityDistribution() {
            if (!currentRaritySwitcherCard) {
                showToast(t('toast.noRaritySelection'), 'warning');
                return;
            }

            const cardName = currentRaritySwitcherCard.cardName || '';
            const expectedTotal = parseInt(currentRaritySwitcherCard.totalCopies, 10) || 0;
            if (expectedTotal <= 0) {
                showToast(t('toast.cardNotInDeck'), 'warning');
                return;
            }

            const qtyInputs = Array.from(document.querySelectorAll('#rarityOptionsList .rarity-option-qty-input'));
            if (qtyInputs.length === 0) {
                showToast(t('toast.noPrintOptions'), 'warning');
                return;
            }

            const desiredEntries = [];
            let desiredTotal = 0;
            qtyInputs.forEach(input => {
                const setCode = String(input.dataset.set || '').toUpperCase();
                const setNumber = String(input.dataset.number || '').toUpperCase();
                const qty = Math.max(0, parseInt(input.value || '0', 10) || 0);
                if (!setCode || !setNumber || qty <= 0) return;
                desiredEntries.push({ setCode, setNumber, qty, key: `${cardName} (${setCode} ${setNumber})` });
                desiredTotal += qty;
            });

            if (desiredTotal !== expectedTotal) {
                showToast(t('toast.qtyMismatch').replace('{soll}', expectedTotal).replace('{ist}', desiredTotal), 'warning', 4500);
                return;
            }

            const deckContext = getRaritySwitcherDeckContext(
                currentRaritySwitcherCard.source,
                currentRaritySwitcherCard.profileDeckId
            );
            if (!deckContext || !deckContext.deck) {
                showToast(t('toast.noActiveDeck'), 'warning');
                return;
            }

            const wantedName = normalizeCardName(cardName);
            const keysToRemove = Object.keys(deckContext.deck).filter(key => {
                const keyMatch = String(key).match(/^(.+?)\s*\(/);
                const keyName = keyMatch ? keyMatch[1] : key;
                return normalizeCardName(keyName) === wantedName;
            });

            keysToRemove.forEach(key => delete deckContext.deck[key]);
            desiredEntries.forEach(entry => {
                deckContext.deck[entry.key] = entry.qty;
            });

            if (deckContext.type === 'profile') {
                const profileDeck = deckContext.profileDeck;
                const updatedProfileDeck = {
                    ...profileDeck,
                    cards: deckContext.deck,
                    totalCards: Object.values(deckContext.deck).reduce((sum, qty) => sum + (parseInt(qty, 10) || 0), 0)
                };
                if (typeof saveDeck === 'function') {
                    await saveDeck(updatedProfileDeck);
                }
                if (typeof updateDecksUI === 'function') {
                    updateDecksUI();
                }
            } else {
                const order = Array.isArray(window[deckContext.orderKey]) ? window[deckContext.orderKey] : [];
                const cleanedOrder = order.filter(key => {
                    const keyMatch = String(key).match(/^(.+?)\s*\(/);
                    const keyName = keyMatch ? keyMatch[1] : key;
                    return normalizeCardName(keyName) !== wantedName;
                });
                desiredEntries.forEach(entry => cleanedOrder.push(entry.key));
                window[deckContext.orderKey] = cleanedOrder;
                updateDeckDisplay(deckContext.source);
            }

            const firstPrint = desiredEntries[0];
            if (firstPrint) {
                setRarityPreference(cardName, { mode: 'specific', set: firstPrint.setCode, number: firstPrint.setNumber, vonHand: true });
            }

            showToast(t('toast.printQtyUpdated'), 'success');
            closeRaritySwitcher();
        }

        function closeRaritySwitcher() {
            const modal = document.getElementById('raritySwitcherModal');
            modal.classList.remove('show');
            currentRaritySwitcherCard = null;
            if (window.HintergrundSperre) window.HintergrundSperre.freigeben('seltenheitswaehler');
        }

        /* Einen Druck nur fuer die Anzeige waehlen.
         *
         * Bewusst NICHT setRarityPreference(): dieser Speicher haengt am
         * blossen Kartennamen und wird von der Deckansicht, dem
         * Auto-Bauen, dem Binder und dem Proxy-Druck gelesen. Wer sich
         * hier ein goldenes Artwork fuers Bild aussucht, haette sonst
         * anschliessend in jedem eigenen Deck dasselbe Gold stehen. Der
         * Anzeige-Speicher haengt dagegen an Set und Nummer des
         * urspruenglichen Drucks — vier Karten desselben Namens bleiben
         * vier Karten.
         */
        const ANZEIGE_DRUCK_KEY = 'anzeigeDruck_v1';

        /* DIE ARTWORK-WAHL HAELT BIS ZUM NEULADEN, NICHT LAENGER (02.09.2026).
         *
         * Auftrag: "den print beim neu laden bitte immer wieder auf den
         * aktuellsten low rarity print setzen."
         *
         * Vorher lag die Wahl in localStorage und ueberlebte alles. Wer
         * einmal aus Neugier das Gold-Artwork angesehen hatte, bekam es
         * Monate spaeter immer noch — auf den Kacheln UND im erzeugten
         * Bild, wo die Karte fuer andere gedacht ist.
         *
         * Der Standard war nie das Problem: STAPLES_DRUCK steht auf 'min',
         * und getPreferredVersionForCard sortiert nach Seltenheit
         * aufsteigend, dann Set absteigend — also genau "neuester Druck der
         * niedrigsten Seltenheit". Ihn hat nur der gespeicherte Stern
         * uebersteuert.
         *
         * Also: ein Objekt im Modul, kein Speicher. Die Wahl wirkt sofort
         * und fuer diese Sitzung; nach F5 liefert anzeigeDruckFuer() null
         * und staplesDruckFuer() nimmt wieder den Standard-Zweig.
         * sessionStorage waere hier falsch — das ueberlebt F5 im selben
         * Tab und wuerde die Bitte nur zur Haelfte erfuellen. */
        let _anzeigeDrucke = {};

        // Einmalig aufraeumen: wer die alte Fassung benutzt hat, traegt die
        // Wahl sonst weiter mit sich herum, ohne dass sie noch gelesen wird.
        try { localStorage.removeItem(ANZEIGE_DRUCK_KEY); } catch (_e) { /* egal */ }

        function ladeAnzeigeDrucke() {
            return _anzeigeDrucke;
        }

        function anzeigeDruckFuer(set, number) {
            const schluessel = `${String(set || '').toUpperCase()}|${String(number || '').toUpperCase()}`;
            const treffer = ladeAnzeigeDrucke()[schluessel];
            return (treffer && treffer.set && treffer.number) ? treffer : null;
        }

        function waehleAnzeigeDruck(cardName, altSet, altNummer, neuSet, neuNummer) {
            const schluessel = `${String(altSet || '').toUpperCase()}|${String(altNummer || '').toUpperCase()}`;
            if (schluessel === '|') { closeRaritySwitcher(); return; }
            _anzeigeDrucke[schluessel] = {
                set: String(neuSet || '').toUpperCase(),
                number: String(neuNummer || '').toUpperCase(),
            };
            try {
                document.dispatchEvent(new CustomEvent('ds:anzeigedruck', {
                    detail: { name: cardName, set: neuSet, number: neuNummer }
                }));
            } catch (_e) { /* egal */ }
            closeRaritySwitcher();
        }

        // Explicit exports for inline onclick handlers across all tabs.
        window.waehleAnzeigeDruck = waehleAnzeigeDruck;
        window.anzeigeDruckFuer = anzeigeDruckFuer;
        window.collectCardPrints = collectCardPrints;
        window.getRaritySwitcherDeckContext = getRaritySwitcherDeckContext;
        window.getRarityRank = getRarityRank;
        window.ensureCardDatabaseReady = ensureCardDatabaseReadyForRaritySwitcher;
        window.openRaritySwitcher = openRaritySwitcher;
        window.closeRaritySwitcher = closeRaritySwitcher;
        window.selectRarityVersion = selectRarityVersion;
        window.applyRarityDistribution = applyRarityDistribution;
        window.openRaritySwitcherFromDB = openRaritySwitcherFromDB;
        
        // Add ESC key handler for Rarity Switcher
        document.addEventListener('keydown', function(e) {
            if (e.key === 'Escape') {
                const modal = document.getElementById('raritySwitcherModal');
                if (modal && modal.classList.contains('show')) {
                    closeRaritySwitcher();
                }
            }
        });

        // ── Global click-outside-to-close for overlay modals ───────────
        window.addEventListener('click', function(e) {
            const target = e.target;
            // Rarity Switcher Modal
            const rarityModal = document.getElementById('raritySwitcherModal');
            if (rarityModal && target === rarityModal && rarityModal.classList.contains('show')) {
                closeRaritySwitcher();
                return;
            }
            // Fullscreen Card Modal
            const fsModal = document.getElementById('fullscreenCardModal');
            if (fsModal && target === fsModal && fsModal.classList.contains('active')) {
                closeFullscreenCard();
                return;
            }
            // Image View Modal
            const imgModal = document.getElementById('imageViewModal');
            if (imgModal && target === imgModal && !imgModal.classList.contains('d-none')) {
                if (typeof closeImageView === 'function') closeImageView();
                return;
            }
            // Deck Compare Modal
            const dcModal = document.getElementById('deckCompareModal');
            if (dcModal && target === dcModal && dcModal.style.display !== 'none') {
                if (typeof closeDeckCompare === 'function') closeDeckCompare();
                return;
            }
        });

        function showImageView(imageUrl, cardName, cardmarketUrl, setCode, setNumber) {
            // Delegate to showSingleCard so users always see the action panel.
            // Pass through the card's identity + Cardmarket URL so the enlarged
            // view's € button opens the right page (the card grid only knows the
            // image + name, so without this the Cardmarket link resolves empty).
            // FE-101 (Hausi 17.12.2026, Vergleich FE-97): mit Set und Nummer oeffnet
            // der Klick gleich das Sammlungsfenster — Zahlen direkt, ohne Umweg
            // ueber „Sammlung bearbeiten“. Ein Prize-Pack-Druck (PPS<n><SET>) oeffnet
            // seine Grundkarte; der Stempel steht dort als eigene Zeile.
            const _basisSet = String(setCode || '').replace(/^PPS\d+/i, '');
            if (window.ArchetypBox && typeof window.ArchetypBox.sammlungOeffnen === 'function' && _basisSet && setNumber) {
                window.ArchetypBox.sammlungOeffnen(_basisSet, String(setNumber), cardName);
                return;
            }
            if (typeof showSingleCard === 'function') {
                const cardData = (cardmarketUrl || setCode || setNumber) ? {
                    card_name: cardName,
                    image_url: imageUrl,
                    set_code: setCode || '',
                    set_number: setNumber || '',
                    cardmarket_url: cardmarketUrl || ''
                } : null;
                showSingleCard(imageUrl, cardName, cardData);
                return;
            }
            const modal = document.getElementById('fullscreenCardModal');
            const img = document.getElementById('fullscreenCardImage');
            
            if (!modal || !img) {
                console.error('Fullscreen modal elements not found');
                return;
            }
            
            img.src = imageUrl;
            img.alt = cardName;
            modal.classList.add('active');
            if (window.HintergrundSperre) window.HintergrundSperre.sperren('kartenvollbild');
            
            // Close on ESC key
            const escapeHandler = (e) => {
                if (e.key === 'Escape') {
                    closeFullscreenCard();
                    document.removeEventListener('keydown', escapeHandler);
                }
            };
            document.addEventListener('keydown', escapeHandler);
        }

        function closeFullscreenCard() {
            const modal = document.getElementById('fullscreenCardModal');
            if (modal) {
                modal.classList.remove('active');
            }
            if (window.HintergrundSperre) window.HintergrundSperre.freigeben('kartenvollbild');
        }

        function openCardmarket(cardmarketUrl, cardName, plain) {
            if (!cardmarketUrl || cardmarketUrl.trim() === '') {
                showToast(t('toast.noCardmarketLink').replace('{n}', cardName), 'warning');
                return;
            }

            // Strip Limitless tracking params.
            const cleanUrl = cardmarketUrl.split('?')[0];
            // plain=true -> open the standard Cardmarket product page (no seller/
            // language pre-filter) so the user sees the cheapest offer regardless of
            // origin country or card language. Used by the enlarged single-card view.
            // Otherwise keep the German seller + EN/DE language pre-filter used by the
            // small grid / other-print buttons.
            if (plain) {
                window.open(cleanUrl, '_blank');
                return;
            }
            window.open(cleanUrl + '?sellerCountry=7&language=1,3', '_blank');
        }

        function openLimitlessCard(setCode, setNumber) {
            if (!setCode || !setNumber) return;
            // Map promo set codes to Limitless format
            const limitlessSetMap = {
                'SVP': 'PR-SV', 'SVPEN': 'PR-SV',
                'SWSHP': 'PR-SW', 'SWP': 'PR-SW',
                'SMP': 'PR-SM', 'SMPRO': 'PR-SM',
                'XYP': 'PR-XY', 'BWP': 'PR-BW'
            };
            const mappedSet = limitlessSetMap[setCode.toUpperCase()] || setCode;
            const url = `https://limitlesstcg.com/cards/${encodeURIComponent(mappedSet)}/${encodeURIComponent(setNumber)}`;
            window.open(url, '_blank');
        }

        function getRarityColor(rarity) {
            const colors = {
                'Common': '#A0A0A0',
                'Uncommon': '#6B8E23',
                'Rare': '#DAA520',
                'Holo Rare': '#FFD700',
                'Double Rare': '#FF6B9D',
                'Double Rare Holo': '#FF1493',
                'Secret Rare': '#8B008B',
                'Secret Rare Gold': '#FF8C00'
            };
            return colors[rarity] || '#CCCCCC';
        }

        function getRarityRank(rarity) {
            // Modern SV-era apex is Special Illustration/Art Rare (full-card alt-art), not Secret Rare.
            // Promo is a true reprint of a regular-rarity card with foil treatment, so it sits above Common/Uncommon but below Rare.
            const rarityHierarchy = {
                'Common':                   1,
                'Uncommon':                 2,
                'Promo':                    3,
                'Rare':                     4,
                'Holo Rare':                5,
                'Rare Holo':                5,
                'Character Holo Rare':      6,
                'Radiant Rare':             7,
                'Amazing Rare':             7,
                'Double Rare':              8,
                'Triple Rare':              9,
                'Art Rare':                10,
                'Illustration Rare':       10,
                'Ultra Rare':              11,
                'Shiny Rare':              12,
                'Character Super Rare':    13,
                'Rainbow Rare':            14,
                'Shiny Ultra Rare':        15,
                'Secret Rare':             16,
                'Secret Rare Gold':        17,
                'Hyper Rare':              18,
                'Special Art Rare':        19,
                'Special Illustration Rare':19,
            };
            return rarityHierarchy[rarity] || 0;
        }

        function hideAppLoadingOverlay() {
            const overlay = document.getElementById('loadingOverlay')
                || document.getElementById('loading-overlay')
                || document.getElementById('appLoadingOverlay')
                || document.getElementById('app-loading');
            if (overlay) {
                overlay.remove();
            }

            const spinnerSelectors = [
                '.loading-spinner',
                '.spinner',
                '.spinning',
                '[data-loading-spinner="true"]'
            ];
            document.querySelectorAll(spinnerSelectors.join(',')).forEach(el => {
                el.remove();
            });
        }

        function runAppLoadingWatchdog(delayMs = 25000) {
            window.setTimeout(() => {
                const staleSelectors = [
                    '#loadingOverlay',
                    '#loading-overlay',
                    '#appLoadingOverlay',
                    '#app-loading',
                    '.loading-spinner',
                    '.spinner',
                    '.spinning',
                    '[data-loading-spinner="true"]'
                ];

                const staleNodes = Array.from(document.querySelectorAll(staleSelectors.join(',')));

                // Catch custom loaders that still animate infinitely even without standard class names.
                const infiniteAnimatedNodes = Array.from(document.querySelectorAll('body *')).filter(el => {
                    const style = window.getComputedStyle(el);
                    const iterations = style.animationIterationCount || '';
                    const animationName = (style.animationName || '').toLowerCase();
                    if (!animationName || animationName === 'none') return false;
                    return iterations === 'infinite' && animationName.includes('spin');
                });

                const nodesToRemove = new Set([...staleNodes, ...infiniteAnimatedNodes]);
                if (nodesToRemove.size > 0) {
                    nodesToRemove.forEach(node => node.remove());
                    devLog(`[Init] Loading watchdog removed ${nodesToRemove.size} stale loading node(s).`);
                }
            }, delayMs);
        }

        // Initialize

/* Sprachwechsel zeichnet die Kartendatenbank neu.
 *
 * URSACHE (gemessen 30.08.2026): renderCardDatabase() baut Kacheln,
 * Trefferzeile und Seitenleiste im Skript zusammen. switchLanguage()
 * ruft nur updateTranslationsInDOM(), und das erreicht ausschliesslich
 * Elemente mit data-i18n — die gebauten Knoten tragen keins. FOLGE:
 * nach einem Sprachwechsel standen "Alle anzeigen", "Namen kopieren"
 * und "14.990 Karten gefunden (Seite 1 von 241)" weiter in der alten
 * Sprache, bis der Nutzer einen Filter anfasste. Nachgemessen am
 * 30.08.2026: nach switchLanguage('en') stand in der Trefferzeile
 * sogar wieder "Loading cards...".
 *
 * Nur neu zeichnen, wenn die Ansicht ueberhaupt schon gezeichnet ist —
 * sonst fuellt ein Sprachwechsel auf einer anderen Seite still einen
 * verborgenen Reiter. Vorbild: js/app-quellen.js.
 */
document.addEventListener('languageChanged', () => {
    const content = document.getElementById('cardsContent');
    if (!content || !content.children.length) return;
    if (!Array.isArray(window.filteredCardsData)) return;
    try {
        renderCardDatabase(window.filteredCardsData, { scrollToTop: false });
    } catch (err) {
        console.warn('[i18n] Kartendatenbank konnte nicht neu gezeichnet werden:', err);
    }
});


/* ── Eine Zahl, eine Sprache ────────────────────────────────────────
 *
 * BEFUND DER ABNAHME (02.09.2026): auf DERSELBEN Kachel standen im
 * englischen Modus "Ø 322,40 €" (Komma) und "1.0% Coverage" (Punkt).
 * Der Preis wurde bedingungslos eingedeutscht
 * (`toFixed(2).replace('.', ',')`), die Deckungsangabe fuenfzig Zeilen
 * weiter fragte nach der Sprache. Der Kommentar dort beschreibt genau
 * diesen Fehler — die Korrektur war nur an einer der beiden Stellen
 * angebracht worden.
 *
 * Jetzt fragt EINE Funktion, und beide benutzen sie.
 */
function _zahlNachSprache(wert, stellen) {
    const txt = Number(wert || 0).toFixed(stellen);
    const en = (typeof getLang === 'function' && getLang() === 'en');
    return en ? txt : txt.replace('.', ',');
}
