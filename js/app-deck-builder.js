// app-deck-builder.js — extracted from app.js
// Part of Hausi's Pokemon TCG Analysis

/* V2-17 (UI-94, F-18 d): Am Handy blendet css/styles.css die Beschriftung der
   Knoepfe im Kartendetail aus (.sc-action-label), uebrig bleiben ♡ + ★ ◈ L P €.
   Jeder Knopf bekommt deshalb seine Beschriftung als title und aria-label. */
window.scAktionenBenennen = function (panel) {
    if (!panel || !panel.querySelectorAll) return 0;
    let n = 0;
    panel.querySelectorAll('.sc-action-btn').forEach(function (b) {
        const l = b.querySelector('.sc-action-label');
        const text = l ? String(l.textContent || '').trim() : '';
        if (!text) return;
        b.setAttribute('title', text);
        b.setAttribute('aria-label', text);
        n++;
    });
    return n;
};

// Bootstrap pending autosave payload from localStorage for optional restore flows.
(function() {
    try {
        const savedAutosave = localStorage.getItem('autosave_deck');
        if (!savedAutosave) return;

        const parsedAutosave = JSON.parse(savedAutosave);
        if (!parsedAutosave || typeof parsedAutosave !== 'object') return;

        const sources = ['cityLeague', 'currentMeta', 'pastMeta'];
        const hasAnyDeckCards = sources.some((source) => {
            const section = parsedAutosave[source];
            if (!section || typeof section !== 'object') return false;
            const deck = section.deck;
            if (!deck || typeof deck !== 'object' || Array.isArray(deck)) return false;
            return Object.keys(deck).length > 0;
        });

        if (hasAnyDeckCards) {
            window._pendingAutosave = parsedAutosave;
        }
    } catch (_) {
        // Ignore malformed autosave payloads.
    }
})();

// On reload we intentionally start fresh for temporary deck-builder state.
try { localStorage.removeItem('autosave_deck'); } catch (_) {}

/* UI-82 (03.10.2026, Tiefenanalyse N-12): Neuladen verwirft das Deck im
   Baukasten (Absicht, s. o.) — bisher ohne jede Warnung. Wer nach
   „Max Consistency" und eigenen Aenderungen F5 drueckt oder den Tab
   schliesst, verlor das Deck still. Gewarnt wird nur, wenn ein Deck
   Karten hat UND nicht genau so gespeichert wurde
   (window.__deckZuletztGespeichert setzt saveCurrentDeckToProfile). */
/* F2-04 (04.10.2026, Nachpruefung): die Warnung blieb nach dem Speichern
   an, weil der Vergleich an der Reihenfolge der Schluessel und am geteilten
   Objekt (F2-01) hing. Verglichen wird jetzt ein Fingerabdruck (sortierte
   Schluessel, nur Anzahl > 0) — gegen den zuletzt gespeicherten Stand UND
   gegen jedes Deck in Meine Decks. */
function _deckFingerabdruck(deck) {
    if (!deck || typeof deck !== 'object') return '';
    return Object.keys(deck).filter(function (k) { return (Number(deck[k]) || 0) > 0; })
        .sort().map(function (k) { return k + '=' + Number(deck[k]); }).join('|');
}
window._deckFingerabdruck = _deckFingerabdruck;
function _ungespeicherteDecks(w) {
    const gespeichert = (w && w.__deckZuletztGespeichert) || {};
    const meine = new Set(((w && Array.isArray(w.userDecks)) ? w.userDecks : [])
        .map(function (d) { return _deckFingerabdruck(d && d.cards); }));
    const quellen = [['cityLeague', 'cityLeagueDeck'], ['currentMeta', 'currentMetaDeck'], ['pastMeta', 'pastMetaDeck']];
    return quellen.filter(function (q) {
        const deck = w && w[q[1]];
        if (!deck || typeof deck !== 'object') return false;
        const karten = Object.keys(deck).reduce(function (n, k) { return n + (Number(deck[k]) || 0); }, 0);
        if (karten <= 0) return false;
        const abdruck = _deckFingerabdruck(deck);
        if (meine.has(abdruck)) return false;
        return gespeichert[q[0]] !== abdruck;
    }).map(function (q) { return q[0]; });
}
window._ungespeicherteDecks = _ungespeicherteDecks;

/* UI-74 (03.10.2026) hatte hier „Als mein Deck speichern" unter der
   Archetyp-Wahl: baute die typische Liste und oeffnete den Speichern-Dialog.
   Weg seit UI-141 (Hausi 15.10.2026: „Das kann weg"), Festlegung A —
   speichern geht ueber „Speichern" im Panel „Dein Deck". */
if (typeof window.addEventListener === 'function') {
    window.addEventListener('beforeunload', function (e) {
        if (!_ungespeicherteDecks(window).length) return;
        e.preventDefault();
        e.returnValue = '';
    });
}
        localStorage.removeItem('cityLeagueDeck');
        localStorage.removeItem('currentMetaDeck');
        localStorage.removeItem('pastMetaDeck');
        window.cityLeagueDeck = {};
        window.cityLeagueDeckOrder = [];
        window.currentCityLeagueArchetype = null;
        window.currentMetaDeck = {};
        window.currentMetaDeckOrder = [];
        window.currentMetaArchetype = null;
        window.pastMetaDeck = {};
        window.pastMetaDeckOrder = [];
        window.pastMetaCurrentArchetype = null;
        // Pinned cards — per source, set of normalized card names that the
        // user wants in every regenerated deck regardless of the
        // consistency-score gates. Count + best print are still chosen by
        // the algorithm (see Stage 0 in autoCompleteConsistency). State is
        // kept here as Sets and mirrored to localStorage by the
        // save*Deck() functions so pins survive Consistency-Generate
        // runs but get wiped on full page reload, same lifecycle as the
        // deck itself.
        window.pinnedCards = {
            cityLeague: new Set(),
            currentMeta: new Set(),
            pastMeta: new Set(),
        };

        // Mirror of pinnedCards for the opposite intent: cards the user
        // never wants in the next regenerated deck. Mutually exclusive
        // with pins — toggling exclude clears any matching pin and vice
        // versa. Excluded cards are filtered out of the candidate pool
        // at the top of autoCompleteConsistency so neither the algorithm
        // nor Stage 0 can re-introduce them.
        window.excludedCards = {
            cityLeague: new Set(),
            currentMeta: new Set(),
            pastMeta: new Set(),
        };

        function isExcludedCard(source, cardName) {
            const bucket = (window.excludedCards || {})[source];
            if (!bucket || !bucket.has) return false;
            return bucket.has(_pinKey(cardName));
        }
        window.isExcludedCard = isExcludedCard;

        function getExcludedCardNames(source) {
            const bucket = (window.excludedCards || {})[source];
            if (!bucket) return new Set();
            return new Set(bucket);
        }
        window.getExcludedCardNames = getExcludedCardNames;

        function toggleExcludeCard(source, cardName) {
            if (source !== 'cityLeague' && source !== 'currentMeta' && source !== 'pastMeta') return;
            const excludeBucket = window.excludedCards[source];
            const pinBucket     = window.pinnedCards[source];
            if (!excludeBucket || !pinBucket) return;
            const key = _pinKey(cardName);
            if (!key) return;
            const nowExcluded = !excludeBucket.has(key);
            if (nowExcluded) {
                excludeBucket.add(key);
                pinBucket.delete(key); // mutual exclusivity: can't both pin and exclude
            } else {
                excludeBucket.delete(key);
            }
            try {
                if (source === 'cityLeague' && typeof saveCityLeagueDeck === 'function') saveCityLeagueDeck();
                else if (source === 'currentMeta' && typeof saveCurrentMetaDeck === 'function') saveCurrentMetaDeck();
                else if (source === 'pastMeta' && typeof savePastMetaDeck === 'function') savePastMetaDeck();
            } catch (_) { /* swallow — UI redraw still happens */ }
            if (typeof updateDeckDisplay === 'function') updateDeckDisplay(source);
            if (typeof showToast === 'function') {
                if (nowExcluded) {
                    const tpl = t('deck.excludeAdded') || 'Excluded "{n}" — will not be added on next Consistency Generate.';
                    showToast(tpl.replace('{n}', cardName), 'info', 2500);
                } else {
                    const tpl = t('deck.excludeRemoved') || 'Un-excluded "{n}".';
                    showToast(tpl.replace('{n}', cardName), 'info', 2000);
                }
            }
        }
        window.toggleExcludeCard = toggleExcludeCard;

        window.excludedCardsToArray = function(source) {
            const bucket = (window.excludedCards || {})[source];
            return bucket ? Array.from(bucket) : [];
        };
        window.excludedCardsFromArray = function(source, arr) {
            if (!window.excludedCards) return;
            const list = Array.isArray(arr) ? arr : [];
            window.excludedCards[source] = new Set(list.map(_pinKey).filter(Boolean));
        };

        function _pinKey(name) {
            if (typeof normalizeCardName === 'function') return normalizeCardName(name || '');
            return String(name || '').toLowerCase().trim();
        }

        function isPinnedCard(source, cardName) {
            const bucket = (window.pinnedCards || {})[source];
            if (!bucket || !bucket.has) return false;
            return bucket.has(_pinKey(cardName));
        }
        window.isPinnedCard = isPinnedCard;

        function getPinnedCardNames(source) {
            const bucket = (window.pinnedCards || {})[source];
            if (!bucket) return new Set();
            return new Set(bucket);
        }
        window.getPinnedCardNames = getPinnedCardNames;

        function togglePinCard(source, cardName) {
            if (source !== 'cityLeague' && source !== 'currentMeta' && source !== 'pastMeta') return;
            const bucket = window.pinnedCards[source];
            if (!bucket) return;
            const key = _pinKey(cardName);
            if (!key) return;
            const nowPinned = !bucket.has(key);
            if (nowPinned) {
                bucket.add(key);
                // Mutual exclusivity with the exclude list — pinning a
                // previously-excluded card automatically un-excludes it.
                const excludeBucket = (window.excludedCards || {})[source];
                if (excludeBucket && excludeBucket.has(key)) excludeBucket.delete(key);
            } else {
                bucket.delete(key);
            }
            // Persist alongside the deck so the pin survives regen.
            try {
                if (source === 'cityLeague' && typeof saveCityLeagueDeck === 'function') saveCityLeagueDeck();
                else if (source === 'currentMeta' && typeof saveCurrentMetaDeck === 'function') saveCurrentMetaDeck();
                else if (source === 'pastMeta' && typeof savePastMetaDeck === 'function') savePastMetaDeck();
            } catch (_) { /* swallow — UI redraw still happens */ }
            if (typeof updateDeckDisplay === 'function') updateDeckDisplay(source);
            if (typeof showToast === 'function') {
                if (nowPinned) {
                    const tpl = t('deck.pinAdded') || 'Pinned "{n}" — will stay through Consistency Generate.';
                    showToast(tpl.replace('{n}', cardName), 'success', 2500);
                } else {
                    const tpl = t('deck.pinRemoved') || 'Unpinned "{n}".';
                    showToast(tpl.replace('{n}', cardName), 'info', 2000);
                }
            }
        }
        window.togglePinCard = togglePinCard;

        // localStorage round-trip helpers — called from save/load*Deck
        // wrappers in app-current-meta.js / app-city-league.js. Stored as
        // a plain Array so JSON.stringify works.
        window.pinnedCardsToArray = function(source) {
            const bucket = (window.pinnedCards || {})[source];
            return bucket ? Array.from(bucket) : [];
        };
        window.pinnedCardsFromArray = function(source, arr) {
            if (!window.pinnedCards) return;
            const list = Array.isArray(arr) ? arr : [];
            window.pinnedCards[source] = new Set(list.map(_pinKey).filter(Boolean));
        };

        // Tech-Slot state — separate bucket from pinnedCards so the UX
        // can show the user "your 10 chosen tech cards" without polluting
        // the regular pin list (heart icons in the deck grid). At build
        // time they fold into the same Stage-0 pin pipeline so the
        // algorithm sees one merged set of forced inclusions.
        //
        // Max 10 per source. Stored as ordered Array (not Set) so the
        // UI can render the slot tiles in the order the user picked
        // them. Persisted alongside the deck via the save/load wrappers.
        const TECH_SLOTS_MAX = 10;
        window.TECH_SLOTS_MAX = TECH_SLOTS_MAX;
        window.techSlots = {
            cityLeague: [],
            currentMeta: [],
            pastMeta: [],
        };

        function getTechSlotNames(source) {
            const bucket = (window.techSlots || {})[source];
            return Array.isArray(bucket) ? bucket.slice() : [];
        }
        window.getTechSlotNames = getTechSlotNames;

        function _hasTechSlot(source, cardName) {
            const bucket = (window.techSlots || {})[source];
            if (!Array.isArray(bucket)) return false;
            const key = _pinKey(cardName);
            return bucket.some(n => _pinKey(n) === key);
        }
        window.hasTechSlot = _hasTechSlot;

        function addTechSlot(source, cardName) {
            if (source !== 'cityLeague' && source !== 'currentMeta' && source !== 'pastMeta') return false;
            const bucket = window.techSlots[source];
            if (!Array.isArray(bucket)) return false;
            const trimmed = String(cardName || '').trim();
            if (!trimmed) return false;
            if (bucket.length >= TECH_SLOTS_MAX) {
                if (typeof showToast === 'function') {
                    const tpl = t('techSlots.full') || 'Tech slots full (max {n}).';
                    showToast(tpl.replace('{n}', TECH_SLOTS_MAX), 'warning', 2500);
                }
                return false;
            }
            if (_hasTechSlot(source, trimmed)) {
                if (typeof showToast === 'function') {
                    const tpl = t('techSlots.duplicate') || '"{n}" is already in your tech slots.';
                    showToast(tpl.replace('{n}', trimmed), 'info', 2000);
                }
                return false;
            }
            bucket.push(trimmed);
            try {
                if (source === 'cityLeague' && typeof saveCityLeagueDeck === 'function') saveCityLeagueDeck();
                else if (source === 'currentMeta' && typeof saveCurrentMetaDeck === 'function') saveCurrentMetaDeck();
                else if (source === 'pastMeta' && typeof savePastMetaDeck === 'function') savePastMetaDeck();
            } catch (_) { /* swallow */ }
            if (typeof renderTechSlotsUI === 'function') renderTechSlotsUI(source);
            return true;
        }
        window.addTechSlot = addTechSlot;

        function removeTechSlot(source, cardName) {
            if (source !== 'cityLeague' && source !== 'currentMeta' && source !== 'pastMeta') return false;
            const bucket = window.techSlots[source];
            if (!Array.isArray(bucket)) return false;
            const key = _pinKey(cardName);
            const idx = bucket.findIndex(n => _pinKey(n) === key);
            if (idx < 0) return false;
            bucket.splice(idx, 1);
            try {
                if (source === 'cityLeague' && typeof saveCityLeagueDeck === 'function') saveCityLeagueDeck();
                else if (source === 'currentMeta' && typeof saveCurrentMetaDeck === 'function') saveCurrentMetaDeck();
                else if (source === 'pastMeta' && typeof savePastMetaDeck === 'function') savePastMetaDeck();
            } catch (_) { /* swallow */ }
            if (typeof renderTechSlotsUI === 'function') renderTechSlotsUI(source);
            return true;
        }
        window.removeTechSlot = removeTechSlot;

        function clearTechSlots(source) {
            if (source !== 'cityLeague' && source !== 'currentMeta' && source !== 'pastMeta') return;
            window.techSlots[source] = [];
            try {
                if (source === 'cityLeague' && typeof saveCityLeagueDeck === 'function') saveCityLeagueDeck();
                else if (source === 'currentMeta' && typeof saveCurrentMetaDeck === 'function') saveCurrentMetaDeck();
                else if (source === 'pastMeta' && typeof savePastMetaDeck === 'function') savePastMetaDeck();
            } catch (_) { /* swallow */ }
            if (typeof renderTechSlotsUI === 'function') renderTechSlotsUI(source);
            if (typeof showToast === 'function') {
                showToast(t('techSlots.cleared') || 'Tech slots cleared.', 'info', 1800);
            }
        }
        window.clearTechSlots = clearTechSlots;

        window.techSlotsToArray = function(source) {
            const bucket = (window.techSlots || {})[source];
            return Array.isArray(bucket) ? bucket.slice() : [];
        };
        window.techSlotsFromArray = function(source, arr) {
            if (!window.techSlots) return;
            const list = Array.isArray(arr) ? arr.slice(0, TECH_SLOTS_MAX) : [];
            window.techSlots[source] = list.filter(n => typeof n === 'string' && n.trim().length > 0);
        };

        // ────────────────────────────────────────────────────────────
        // TECH-SLOT UI — renders 10 tiles (filled or empty) plus a
        // typeahead picker. Re-rendered whenever the slots change.
        // The picker reuses the deckBuilderShowAutocomplete pattern:
        // input.length >= 2 triggers a dropdown of card-DB suggestions.
        // ────────────────────────────────────────────────────────────
        function _tsEscapeHtml(s) {
            return String(s == null ? '' : s)
                .replace(/&/g, '&amp;')
                .replace(/</g, '&lt;')
                .replace(/>/g, '&gt;')
                .replace(/"/g, '&quot;')
                .replace(/'/g, '&#39;');
        }
        function _tsEscapeJs(s) {
            return String(s == null ? '' : s).replace(/\\/g, '\\\\').replace(/'/g, "\\'");
        }

        function renderTechSlotsUI(source) {
            if (source !== 'cityLeague' && source !== 'currentMeta' && source !== 'pastMeta') return;
            const grid = document.getElementById(source + 'TechSlotsGrid');
            const countEl = document.getElementById(source + 'TechSlotsCount');
            if (!grid) return;
            const names = getTechSlotNames(source);
            grid.innerHTML = '';
            for (let i = 0; i < TECH_SLOTS_MAX; i++) {
                const tile = document.createElement('div');
                const name = names[i];
                if (name) {
                    tile.className = 'tech-slot-tile tech-slot-filled';
                    const safeName = _tsEscapeHtml(name);
                    const jsName = _tsEscapeJs(name);
                    tile.innerHTML =
                        '<span class="tech-slot-name" title="' + safeName + '">' + safeName + '</span>' +
                        '<button class="tech-slot-remove" type="button" ' +
                        'onclick="removeTechSlot(\'' + source + '\', \'' + jsName + '\')" ' +
                        'aria-label="' + ((typeof getLang === 'function' && getLang() === 'en') ? 'Remove tech card' : 'Tech-Karte entfernen') + '" title="' + ((typeof getLang === 'function' && getLang() === 'en') ? 'Remove' : 'Entfernen') + '">×</button>';
                } else {
                    tile.className = 'tech-slot-tile tech-slot-empty';
                    tile.setAttribute('role', 'button');
                    tile.setAttribute('tabindex', '0');
                    tile.innerHTML = '<span class="tech-slot-plus">+</span>';
                    tile.addEventListener('click', () => showTechSlotPicker(source));
                    tile.addEventListener('keydown', (e) => {
                        if (e.key === 'Enter' || e.key === ' ') {
                            e.preventDefault();
                            showTechSlotPicker(source);
                        }
                    });
                }
                grid.appendChild(tile);
            }
            if (countEl) countEl.textContent = names.length + '/' + TECH_SLOTS_MAX;
        }
        window.renderTechSlotsUI = renderTechSlotsUI;

        function showTechSlotPicker(source) {
            if (getTechSlotNames(source).length >= TECH_SLOTS_MAX) {
                if (typeof showToast === 'function') {
                    const tpl = t('techSlots.full') || 'Tech slots full (max {n}).';
                    showToast(tpl.replace('{n}', TECH_SLOTS_MAX), 'warning', 2500);
                }
                return;
            }
            const picker = document.getElementById(source + 'TechSlotPicker');
            const input = document.getElementById(source + 'TechSlotInput');
            const dropdown = document.getElementById(source + 'TechSlotDropdown');
            if (!picker || !input) return;
            picker.classList.remove('d-none');
            input.value = '';
            if (dropdown) dropdown.innerHTML = '';
            try { input.focus(); } catch (_) { /* swallow */ }
        }
        window.showTechSlotPicker = showTechSlotPicker;

        function hideTechSlotPicker(source) {
            const picker = document.getElementById(source + 'TechSlotPicker');
            if (picker) picker.classList.add('d-none');
        }
        window.hideTechSlotPicker = hideTechSlotPicker;

        function techSlotSearch(inputEl, source) {
            const dropdown = document.getElementById(source + 'TechSlotDropdown');
            if (!dropdown) return;
            const searchTerm = String(inputEl.value || '').trim().toLowerCase();
            const cardsDb = window.allCardsDatabase || window.allCardsData || [];
            if (cardsDb.length === 0 || searchTerm.length < 2) {
                dropdown.innerHTML = '';
                return;
            }
            const matches = [];
            const seen = new Set();
            for (const card of cardsDb) {
                if (!card.name || seen.has(card.name)) continue;
                if (_hasTechSlot(source, card.name)) continue;
                const nameEn = (card.name || '').toLowerCase();
                const nameDe = (card.name_de || card.german_name || '').toLowerCase();
                if (nameEn.includes(searchTerm) || nameDe.includes(searchTerm)) {
                    matches.push(card);
                    seen.add(card.name);
                    if (matches.length >= 12) break;
                }
            }
            if (matches.length === 0) {
                dropdown.innerHTML = '<div class="tech-slot-suggestion tech-slot-suggestion-empty">' +
                    _tsEscapeHtml(t('techSlots.noMatches') || 'No matches.') + '</div>';
                return;
            }
            dropdown.innerHTML = matches.map(c => {
                const safeName = _tsEscapeHtml(c.name);
                const jsName = _tsEscapeJs(c.name);
                const meta = [(c.set || ''), (c.number || '')].filter(Boolean).join(' ');
                // mousedown (not click) so the suggestion fires BEFORE the
                // input's blur tears the picker down.
                return '<div class="tech-slot-suggestion" ' +
                    'onmousedown="event.preventDefault(); addTechSlot(\'' + source + '\', \'' + jsName + '\'); hideTechSlotPicker(\'' + source + '\');">' +
                    '<span class="tech-slot-suggestion-name">' + safeName + '</span>' +
                    '<span class="tech-slot-suggestion-meta">' + _tsEscapeHtml(meta) + '</span>' +
                    '</div>';
            }).join('');
        }
        window.techSlotSearch = techSlotSearch;

        // Auto-render on init for any source whose UI is already in DOM.
        // Initial state is just 10 empty tiles — no slots picked yet.
        setTimeout(function() {
            ['cityLeague', 'currentMeta', 'pastMeta'].forEach(src => {
                try { renderTechSlotsUI(src); } catch (_) { /* swallow */ }
                try { renderTechVsNormalPanel(src); } catch (_) { /* swallow */ }
            });
        }, 50);

        // ────────────────────────────────────────────────────────────
        // TECH-VS-NORMAL COMPARE PANEL — page-bottom diff between the
        // last Vanilla build (lastVanillaDeck[source]) and the last
        // Tech build (lastTechDeck[source]). Hidden unless BOTH
        // snapshots exist for the source. Shows card-level diff
        // (added / removed / count changed) + total consistency-score
        // delta from the algorithm. Only renders the diff for the
        // source whose tab the user is currently looking at; the JS
        // is cheap enough that we re-render all 3 on every call.
        // ────────────────────────────────────────────────────────────
        function _humanTimeAgo(ts) {
            if (!ts || !Number.isFinite(ts)) return '';
            const secs = Math.max(0, Math.round((Date.now() - ts) / 1000));
            if (secs < 60) return secs + 's ago';
            const mins = Math.round(secs / 60);
            if (mins < 60) return mins + 'm ago';
            const hrs = Math.round(mins / 60);
            if (hrs < 24) return hrs + 'h ago';
            const days = Math.round(hrs / 24);
            return days + 'd ago';
        }

        function _tvnDiff(vanilla, tech) {
            // Both baselines are { cardName: count, __key: ... }. Filter
            // out the __keys then bucket cards into added / removed /
            // count-changed lists vs the vanilla baseline.
            const vMap = new Map();
            Object.entries(vanilla || {}).forEach(([k, v]) => {
                if (k.startsWith('__')) return;
                vMap.set(k, Number(v) || 0);
            });
            const tMap = new Map();
            Object.entries(tech || {}).forEach(([k, v]) => {
                if (k.startsWith('__')) return;
                tMap.set(k, Number(v) || 0);
            });
            const added = [], removed = [], changed = [];
            tMap.forEach((tc, name) => {
                const vc = vMap.get(name) || 0;
                if (vc === 0) added.push({ name, count: tc });
                else if (tc !== vc) changed.push({ name, vc, tc, delta: tc - vc });
            });
            vMap.forEach((vc, name) => {
                if (!tMap.has(name)) removed.push({ name, count: vc });
            });
            added.sort((a, b) => b.count - a.count || a.name.localeCompare(b.name));
            removed.sort((a, b) => b.count - a.count || a.name.localeCompare(b.name));
            changed.sort((a, b) => Math.abs(b.delta) - Math.abs(a.delta) || a.name.localeCompare(b.name));
            return { added, removed, changed };
        }

        function renderTechVsNormalPanel(source) {
            if (source !== 'cityLeague' && source !== 'currentMeta' && source !== 'pastMeta') return;
            const section = document.getElementById(source + 'TechVsNormalSection');
            const body = document.getElementById(source + 'TechVsNormalBody');
            if (!section || !body) return;

            const vanilla = (window.lastVanillaDeck || {})[source];
            const tech = (window.lastTechDeck || {})[source];

            if (!vanilla || !tech) {
                section.classList.add('d-none');
                body.innerHTML = '';
                return;
            }
            section.classList.remove('d-none');

            const diff = _tvnDiff(vanilla, tech);
            const vScore = Number(vanilla.__totalConsistencyScore) || 0;
            const tScore = Number(tech.__totalConsistencyScore) || 0;
            const dScore = tScore - vScore;
            const dScoreText = (dScore >= 0 ? '+' : '') + dScore.toFixed(0);
            const dScoreClass = dScore >= 0 ? 'tvn-delta-positive' : 'tvn-delta-negative';

            const vAgo = _humanTimeAgo(vanilla.__capturedAt);
            const tAgo = _humanTimeAgo(tech.__capturedAt);
            const target = tech.__antiTechTarget ? _tsEscapeHtml(tech.__antiTechTarget) : '';
            const techHeadingTpl = target
                ? ((t('techVsNormal.techHeadingVs') || 'Tech Build vs {target}').replace('{target}', target))
                : (t('techVsNormal.techHeading') || 'Tech Build');

            const noChangesMsg = t('techVsNormal.noChanges') || 'No card differences between the two builds.';
            const addedLabel = t('techVsNormal.added') || 'Added for Tech';
            const removedLabel = t('techVsNormal.removed') || 'Cut for Tech';
            const changedLabel = t('techVsNormal.changed') || 'Count changes';
            const scoreLabel = t('techVsNormal.score') || 'Total consistency score';
            const deltaLabel = t('techVsNormal.delta') || 'Δ vs Normal';
            const normalHeadingLabel = t('techVsNormal.normalHeading') || 'Normal Build';

            const renderList = (items, fmt) => items.length === 0
                ? '<li class="tvn-diff-empty">—</li>'
                : items.map(fmt).join('');

            const hasDiff = diff.added.length || diff.removed.length || diff.changed.length;

            body.innerHTML = `
                <div class="tech-vs-normal-snapshots">
                    <div class="tvn-snapshot tvn-vanilla">
                        <h4 class="tvn-snapshot-title">${_tsEscapeHtml(normalHeadingLabel)}</h4>
                        <span class="tvn-snapshot-meta">${_tsEscapeHtml(vAgo)}</span>
                        <span class="tvn-snapshot-score">${_tsEscapeHtml(scoreLabel)}: <strong>${vScore.toFixed(0)}</strong></span>
                    </div>
                    <div class="tvn-snapshot tvn-tech">
                        <h4 class="tvn-snapshot-title">${techHeadingTpl}</h4>
                        <span class="tvn-snapshot-meta">${_tsEscapeHtml(tAgo)}</span>
                        <span class="tvn-snapshot-score">${_tsEscapeHtml(scoreLabel)}: <strong>${tScore.toFixed(0)}</strong> <span class="tvn-delta ${dScoreClass}">${_tsEscapeHtml(deltaLabel)} ${dScoreText}</span></span>
                    </div>
                </div>
                ${hasDiff ? `
                <div class="tech-vs-normal-diff">
                    <div class="tvn-diff-col tvn-col-added">
                        <h5 class="tvn-diff-heading">${_tsEscapeHtml(addedLabel)} <span class="tvn-diff-count">(${diff.added.length})</span></h5>
                        <ul class="tvn-diff-list">${renderList(diff.added, x => `<li><span class="tvn-card-count">${x.count}×</span> ${_tsEscapeHtml(x.name)}</li>`)}</ul>
                    </div>
                    <div class="tvn-diff-col tvn-col-removed">
                        <h5 class="tvn-diff-heading">${_tsEscapeHtml(removedLabel)} <span class="tvn-diff-count">(${diff.removed.length})</span></h5>
                        <ul class="tvn-diff-list">${renderList(diff.removed, x => `<li><span class="tvn-card-count">${x.count}×</span> ${_tsEscapeHtml(x.name)}</li>`)}</ul>
                    </div>
                    <div class="tvn-diff-col tvn-col-changed">
                        <h5 class="tvn-diff-heading">${_tsEscapeHtml(changedLabel)} <span class="tvn-diff-count">(${diff.changed.length})</span></h5>
                        <ul class="tvn-diff-list">${renderList(diff.changed, x => `<li>${_tsEscapeHtml(x.name)}: <span class="tvn-card-count">${x.vc}→${x.tc}</span> <span class="tvn-delta ${x.delta >= 0 ? 'tvn-delta-positive' : 'tvn-delta-negative'}">${x.delta >= 0 ? '+' : ''}${x.delta}</span></li>`)}</ul>
                    </div>
                </div>` : `<div class="tech-vs-normal-empty">${_tsEscapeHtml(noChangesMsg)}</div>`}
            `;
        }
        window.renderTechVsNormalPanel = renderTechVsNormalPanel;

        function refreshTechVsNormalPanel(source) {
            if (source) {
                try { renderTechVsNormalPanel(source); } catch (_) { /* swallow */ }
                return;
            }
            ['cityLeague', 'currentMeta', 'pastMeta'].forEach(src => {
                try { renderTechVsNormalPanel(src); } catch (_) { /* swallow */ }
            });
        }
        window.refreshTechVsNormalPanel = refreshTechVsNormalPanel;

        devLog('[Init] Starting with empty deck (localStorage cleared on page load)');
        // Check for a shared deck in the URL – runs after clearing so it wins
        setTimeout(function() { if (typeof importDeckFromUrl === 'function') importDeckFromUrl(); }, 100);
        
        // ---------------------------------------------------------------
        // BATCH ADD FUNCTION - For Auto-Generate Performance
        // ---------------------------------------------------------------
        // This version adds cards WITHOUT triggering display updates
        // Use this for bulk operations, then call updateDeckDisplay() once at the end
        
        /* FE-119 (Hausi 18.12.2026: „manchmal spielt man bewusst unterschiedliche Varianten“):
           ein Deck haelt mehrere Drucke eines Namens nebeneinander (Glumanda PAF 7 + PFL 11).
           Umgeschrieben wird ein vorhandener Eintrag nur auf einen Druck DERSELBEN Karte
           (Nachdruck/Seltenheit); die 4er-Grenze zaehlt ueber alle Drucke eines Namens. */
        /**
         * FE-119: verteilt `anzahl` Kopien einer zusammengefassten Namensgruppe auf ihre
         * verschiedenen Karten (Schluessel je Karte), nach total_count, Rest nach groesstem
         * Bruchteil. Eine Gruppe aus nur einer Karte bleibt unveraendert.
         */
        function druckeAufteilen(card, anzahl) {
            const n = Math.max(0, Math.round(Number(anzahl) || 0));
            const glieder = Array.isArray(card && card._drucke) ? card._drucke : null;
            if (!glieder || glieder.length < 2 || n === 0) return [{ card: card, n: n }];
            const schl = (typeof kartenZeilenSchluessel === 'function') ? kartenZeilenSchluessel : (c => c.card_name);
            const jeKarte = new Map();
            glieder.forEach(g => {
                const k = schl(g) || g.card_name;
                const w = parseLocaleNumber(g.total_count || 0, 0);
                if (!jeKarte.has(k)) jeKarte.set(k, { card: g, w: 0 });
                const e = jeKarte.get(k);
                e.w += w;
                if (w > parseLocaleNumber(e.card.total_count || 0, 0)) e.card = g;
            });
            const liste = Array.from(jeKarte.values());
            if (liste.length < 2) return [{ card: card, n: n }];
            const summe = liste.reduce((a, x) => a + x.w, 0);
            if (!(summe > 0)) return [{ card: card, n: n }];
            liste.forEach(x => { x.roh = n * x.w / summe; x.n = Math.floor(x.roh); });
            let rest = n - liste.reduce((a, x) => a + x.n, 0);
            liste.slice().sort((a, b) => (b.roh - b.n) - (a.roh - a.n) || b.w - a.w).forEach(x => {
                if (rest > 0) { x.n++; rest--; }
            });
            return liste.filter(x => x.n > 0).map(x => ({ card: x.card, n: x.n }));
        }
        window.druckeAufteilen = druckeAufteilen;

        function _deckKeyTeile(key) {
            const m = String(key || '').match(/^(.*) \(([A-Z0-9-]+) ([A-Z0-9-]+)\)$/i);
            return m ? { name: m[1], set: m[2], nr: m[3] } : { name: String(key || ''), set: '', nr: '' };
        }
        function _deckGleicheKarte(key, cardName, setCode, setNumber) {
            const t = _deckKeyTeile(key);
            if (!t.set || !setCode || !setNumber || typeof kartenSchluesselJeKarte !== 'function') return true;
            return kartenSchluesselJeKarte(t.name, t.set, t.nr) === kartenSchluesselJeKarte(cardName, setCode, setNumber);
        }
        function _deckAnzahlName(deck, cardName) {
            const n = normalizeCardName(_deckKeyTeile(cardName).name);
            let summe = 0;
            Object.keys(deck || {}).forEach(function (k) {
                if (normalizeCardName(_deckKeyTeile(k).name) === n) summe += Number(deck[k]) || 0;
            });
            return summe;
        }
        window._deckAnzahlName = _deckAnzahlName;

        function addCardToDeckBatch(source, cardName, setCode, setNumber) {
            if (source !== 'cityLeague' && source !== 'currentMeta' && source !== 'pastMeta') return false;
            
            let deck, deckOrderKey;
            if (source === 'cityLeague') {
                deck = window.cityLeagueDeck;
                deckOrderKey = 'cityLeagueDeckOrder';
            } else if (source === 'currentMeta') {
                deck = window.currentMetaDeck;
                deckOrderKey = 'currentMetaDeckOrder';
            } else if (source === 'pastMeta') {
                deck = window.pastMetaDeck;
                deckOrderKey = 'pastMetaDeckOrder';
            }
            
            // Initialize deck order array if not exists
            if (!window[deckOrderKey]) {
                window[deckOrderKey] = [];
            }

            // UI-161: die zwei Haelften eines Legendary-Stadions sind getrennte Karten (je hoechstens 2)
            // mit demselben Namen — nie ueber den Namen zusammenlegen, keine Namens-Vorliebe setzen.
            const legendaryHaelfte = typeof istLegendaryStadion === 'function' && istLegendaryStadion(setCode, setNumber);

            // When auto-generating, save version preference
            if (setCode && setNumber && !legendaryHaelfte) {
                merkeDruckAutomatisch(cardName, setCode, setNumber);
            }
            
            let deckKey = getCanonicalDeckKey(cardName, setCode, setNumber);
            
            // Check if there's already an entry for this card
            let existingKey = null;
            if (deck[deckKey]) {
                existingKey = deckKey;
            } else if (legendaryHaelfte) {
                existingKey = null;
            } else if (deck[cardName]) {
                existingKey = cardName;
            } else {
                for (const key in deck) {
                    if ((key === cardName || key.startsWith(cardName + ' (')) && _deckGleicheKarte(key, cardName, setCode, setNumber)) {
                        existingKey = key;
                        break;
                    }
                }
            }
            
            // Migrate key if needed
            if (existingKey && existingKey !== deckKey && setCode && setNumber) {
                deck[deckKey] = deck[existingKey];
                delete deck[existingKey];
                if (window[deckOrderKey]) {
                    const oldKeyIndex = window[deckOrderKey].indexOf(existingKey);
                    if (oldKeyIndex !== -1) {
                        window[deckOrderKey][oldKeyIndex] = deckKey;
                    }
                }
            } else if (existingKey) {
                deckKey = existingKey;
            }
            
            if (!deck[deckKey]) {
                deck[deckKey] = 0;
            }
            
            const currentTotal = Object.values(deck).reduce((sum, count) => sum + count, 0);
            if (currentTotal >= 70) {
                return false; // Silent fail for batch operations
            }
            
            // Check card limits
            let cardsKey, cards;
            if (source === 'cityLeague') {
                cardsKey = 'currentCityLeagueDeckCards';
                cards = window[cardsKey] || [];
            } else if (source === 'currentMeta') {
                cardsKey = 'currentCurrentMetaDeckCards';
                cards = window[cardsKey] || [];
            } else if (source === 'pastMeta') {
                cards = pastMetaFilteredCards || [];
            }
            let cardData = cards.find(c => (c.card_name || c.full_card_name) === cardName);
            if (!cardData && setCode && setNumber) {
                cardData = getIndexedCardBySetNumber(setCode, setNumber) || (window.cardsBySetNumberMap || {})[`${setCode}-${setNumber}`] || null;
            }
            const isBaseEnergy = isBasicEnergyCardEntry(cardData || { card_name: cardName, name: cardName });
            const isAceSpecCard = isAceSpec(cardName);
            
            // Check limits (silent fail for batch)
            if (legendaryHaelfte && deck[deckKey] >= 2) {
                return false;
            }
            if (!isBaseEnergy && !isAceSpecCard && _deckAnzahlName(deck, cardName) >= 4) {
                return false;
            }
            if (isAceSpecCard && deck[deckKey] >= 1) {
                return false;
            }
            // Deck-wide Ace Spec limit
            if (isAceSpecCard && getTotalAceSpecCopiesInDeck(deck) >= 1) {
                return false;
            }
            // Radiant Pokémon limits
            if (isRadiantPokemon(cardName)) {
                if (deck[deckKey] >= 1) return false;
                if (getTotalRadiantCopiesInDeck(deck) >= 1) return false;
            }
            
            deck[deckKey]++;
            
            // Track insertion order
            if (!window[deckOrderKey].includes(deckKey)) {
                window[deckOrderKey].push(deckKey);
            }
            
            return true; // Success
        }

        function getDeckRefBySource(source) {
            if (source === 'cityLeague') return window.cityLeagueDeck;
            if (source === 'currentMeta') return window.currentMetaDeck;
            if (source === 'pastMeta') return window.pastMetaDeck;
            return null;
        }

        function getDeckTotalCards(deck) {
            return Object.values(deck || {}).reduce((sum, count) => sum + (parseInt(count, 10) || 0), 0);
        }

        function isBasicEnergyName(cardName) {
            const name = String(cardName || '').toLowerCase().trim();
            return name === 'grass energy'
                || name === 'fire energy'
                || name === 'water energy'
                || name === 'lightning energy'
                || name === 'psychic energy'
                || name === 'fighting energy'
                || name === 'darkness energy'
                || name === 'metal energy';
        }

        function normalizeGeneratedDeckTo60(source, plannedCards, fallbackCards) {
            const deck = getDeckRefBySource(source);
            if (!deck) return 0;

            let total = getDeckTotalCards(deck);
            if (total >= 60) return total;

            const byName = new Map();
            const ingest = (card) => {
                if (!card || !card.card_name) return;
                const key = String(card.card_name).trim().toLowerCase();
                if (!key) return;
                if (!byName.has(key)) byName.set(key, card);
            };

            (plannedCards || []).forEach(ingest);
            (fallbackCards || []).forEach(ingest);

            const candidates = Array.from(byName.values()).sort((a, b) => {
                const shareA = parseLocaleNumber(a.sharePercent || a.percentage_in_archetype || 0, 0);
                const shareB = parseLocaleNumber(b.sharePercent || b.percentage_in_archetype || 0, 0);
                return shareB - shareA;
            });

            let guard = 0;
            while (total < 60 && guard < 180) {
                guard++;
                let added = false;

                for (const card of candidates) {
                    const cardName = String(card.card_name || '').trim();
                    if (!cardName) continue;

                    const originalSetCode = card.set_code || '';
                    const originalSetNumber = card.set_number || '';
                    const preferredVersion = getPreferredVersionForCard(cardName, originalSetCode, originalSetNumber);
                    const setCode = preferredVersion ? preferredVersion.set : originalSetCode;
                    const setNumber = preferredVersion ? preferredVersion.number : originalSetNumber;

                    const success = addCardToDeckBatch(source, cardName, setCode, setNumber);
                    if (success) {
                        total++;
                        added = true;
                        if (total >= 60) break;
                    }
                }

                // Absolute fallback: try adding basic energy if normal candidates are blocked by limits.
                if (!added) {
                    const basicEnergy = candidates.find(card => isBasicEnergyName(card.card_name));
                    if (basicEnergy) {
                        const success = addCardToDeckBatch(source, basicEnergy.card_name, basicEnergy.set_code || '', basicEnergy.set_number || '');
                        if (success) {
                            total++;
                            added = true;
                        }
                    }
                }

                if (!added) break;
            }

            if (total < 60) {
                console.warn(`[DeckBuilder] Could not normalize deck to 60 for ${source}. Current total: ${total}`);
            }

            return total;
        }
        
        // ---------------------------------------------------------------
        // SINGLE ADD FUNCTION - For Manual Card Addition
        // ---------------------------------------------------------------
        
        function addCardToDeck(source, cardName, setCode, setNumber) {
            if (source !== 'cityLeague' && source !== 'currentMeta' && source !== 'pastMeta') return;
            
            let deck, deckOrderKey;
            if (source === 'cityLeague') {
                deck = window.cityLeagueDeck;
                deckOrderKey = 'cityLeagueDeckOrder';
            } else if (source === 'currentMeta') {
                deck = window.currentMetaDeck;
                deckOrderKey = 'currentMetaDeckOrder';
            } else if (source === 'pastMeta') {
                deck = window.pastMetaDeck;
                deckOrderKey = 'pastMetaDeckOrder';
            }
            
            // Initialize deck order array if not exists
            if (!window[deckOrderKey]) {
                window[deckOrderKey] = [];
            }

            // CRITICAL FIX: When user manually adds a card with specific version, save it as preference
            // This ensures the exact version shows up in the deck (not auto-swapped to low rarity)
            // UI-161: Legendary-Haelften getrennt halten (siehe addCardToDeckBatch).
            const legendaryHaelfte = typeof istLegendaryStadion === 'function' && istLegendaryStadion(setCode, setNumber);
            if (setCode && setNumber && !legendaryHaelfte) {
                merkeDruckAutomatisch(cardName, setCode, setNumber);
                devLog(`[addCardToDeck] Saved specific version preference for ${cardName}: ${setCode} ${setNumber}`);
            }
            
            // CRITICAL FIX: Check if card already exists with a different key format
            // If card exists as "CardName" but we're adding "CardName (SET NUM)", update the existing key
            let deckKey = getCanonicalDeckKey(cardName, setCode, setNumber);
            
            // Check if there's already an entry for this card (with or without version info)
            let existingKey = null;
            if (deck[deckKey]) {
                existingKey = deckKey; // Exact match
            } else if (legendaryHaelfte) {
                existingKey = null;
            } else if (deck[cardName]) {
                existingKey = cardName; // Card exists without version
            } else {
                // Check if any key starts with this card name
                for (const key in deck) {
                    if ((key === cardName || key.startsWith(cardName + ' (')) && _deckGleicheKarte(key, cardName, setCode, setNumber)) {
                        existingKey = key;
                        break;
                    }
                }
            }
            
            // If we found an existing key and it's different from our new key, migrate it
            if (existingKey && existingKey !== deckKey && setCode && setNumber) {
                devLog(`Migrating deck entry from "${existingKey}" to "${deckKey}"`);
                deck[deckKey] = deck[existingKey];
                delete deck[existingKey];
                
                // Update order array when migrating key
                if (window[deckOrderKey]) {
                    const oldKeyIndex = window[deckOrderKey].indexOf(existingKey);
                    if (oldKeyIndex !== -1) {
                        window[deckOrderKey][oldKeyIndex] = deckKey;
                        devLog(`Updated deck order during migration: ${existingKey} -> ${deckKey} at position ${oldKeyIndex}`);
                    }
                }
            } else if (existingKey) {
                deckKey = existingKey; // Use the existing key
            }
            
            if (!deck[deckKey]) {
                deck[deckKey] = 0;
            }
            
            const currentTotal = Object.values(deck).reduce((sum, count) => sum + count, 0);
            if (currentTotal >= 70) {
                showToast(t('deck.maxReached'), 'warning');
                return;
            }
            
            // Check if card is a base energy or Ace Spec (no 4-copy limit for these)
            let cardsKey, cards;
            if (source === 'cityLeague') {
                cardsKey = 'currentCityLeagueDeckCards';
                cards = window[cardsKey] || [];
            } else if (source === 'currentMeta') {
                cardsKey = 'currentCurrentMetaDeckCards';
                cards = window[cardsKey] || [];
            } else if (source === 'pastMeta') {
                cards = pastMetaFilteredCards || [];
            }
            let cardData = cards.find(c => (c.card_name || c.full_card_name) === cardName);
            if (!cardData && setCode && setNumber) {
                cardData = getIndexedCardBySetNumber(setCode, setNumber) || (window.cardsBySetNumberMap || {})[`${setCode}-${setNumber}`] || null;
            }
            const isBaseEnergy = isBasicEnergyCardEntry(cardData || { card_name: cardName, name: cardName });
            const isAceSpecCard = isAceSpec(cardName);
            
            // Check if card already has 4 copies (only applies to non-energy, non-ace-spec cards)
            if (legendaryHaelfte && deck[deckKey] >= 2) {
                showToast(t('deck.maxCopies'), 'warning');
                return;
            }
            if (!isBaseEnergy && !isAceSpecCard && _deckAnzahlName(deck, cardName) >= 4) {
                showToast(t('deck.maxCopies'), 'warning');
                return;
            }
            
            // Ace Spec cards can only have 1 copy in deck
            if (isAceSpecCard && deck[deckKey] >= 1) {
                showToast(t('deck.aceSpecOnce'), 'warning');
                return;
            }
            
            // DECK-WIDE Ace Spec limit: only 1 Ace Spec card total in entire deck
            if (isAceSpecCard && getTotalAceSpecCopiesInDeck(deck) >= 1) {
                showToast(t('deck.aceSpecLimit'), 'warning');
                return;
            }
            
            // Radiant Pokémon: max 1 copy, and only 1 Radiant total in deck
            if (isRadiantPokemon(cardName)) {
                if (deck[deckKey] >= 1) {
                    showToast(t('deck.radiantOnce'), 'warning');
                    return;
                }
                if (getTotalRadiantCopiesInDeck(deck) >= 1) {
                    showToast(t('deck.radiantLimit'), 'warning');
                    return;
                }
            }
            
            deck[deckKey]++;
            
            // Track insertion order
            if (!window[deckOrderKey].includes(deckKey)) {
                window[deckOrderKey].push(deckKey);
            }
            
            devLog(`Added card to deck: ${deckKey} -> ${deck[deckKey]}`);
            
            // Save to localStorage
            if (source === 'cityLeague') {
                saveCityLeagueDeck();
            } else if (source === 'currentMeta') {
                saveCurrentMetaDeck();
            } else if (source === 'pastMeta') {
                savePastMetaDeck();
            }
            
            updateDeckDisplay(source);
        }

        // ---------------------------------------------------------------
        // Deck Builder Inline Autocomplete (Add Card via search field)
        // ---------------------------------------------------------------
        function deckBuilderShowAutocomplete(inputEl, source) {
            const dropdownId = source + 'DeckAutocomplete';
            const dropdown = document.getElementById(dropdownId);
            if (!dropdown) return;

            const searchTerm = (inputEl.value || '').trim().toLowerCase();
            if (searchTerm.length < 2) {
                dropdown.classList.add('d-none');
                return;
            }

            const cardsDb = window.allCardsDatabase || window.allCardsData || [];
            if (cardsDb.length === 0) {
                dropdown.classList.add('d-none');
                return;
            }

            // Find matching cards — unique by name, max 10
            const matches = [];
            const seen = new Set();
            for (const card of cardsDb) {
                if (!card.name || seen.has(card.name)) continue;
                const nameEn = (card.name || '').toLowerCase();
                const nameDe = (card.name_de || card.german_name || '').toLowerCase();
                const setCode = (card.set || '').toLowerCase();
                const cardNum = (card.number || '').toLowerCase();
                const dexNum = (card.pokedex_number || '').toString();
                const setNumCombo = setCode + ' ' + cardNum;
                if (nameEn.includes(searchTerm) || nameDe.includes(searchTerm) ||
                    setNumCombo.includes(searchTerm) || (dexNum && dexNum === searchTerm)) {
                    matches.push(card);
                    seen.add(card.name);
                    if (matches.length >= 10) break;
                }
            }

            if (matches.length === 0) {
                dropdown.classList.add('d-none');
                return;
            }

            // Get current deck counts
            const deck = source === 'cityLeague' ? (window.cityLeagueDeck || {})
                       : source === 'currentMeta' ? (window.currentMetaDeck || {})
                       : (window.pastMetaDeck || {});

            dropdown.innerHTML = matches.map(card => {
                const safeNameJs = (card.name || '').replace(/\\/g, '\\\\').replace(/'/g, "\\'");
                const safeSet = (card.set || '').replace(/'/g, "\\'");
                const safeNum = (card.number || '').replace(/'/g, "\\'");
                const safeNameHtml = (card.name || '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
                const imgUrl = card.image_url || (card.set && card.number ? getUnifiedCardImage(card.set, card.number) : '');
                const typeBadge = card.type ? '<span style="font-size:0.65em;color:#888;margin-left:4px;">' + (card.type || '').replace(/&/g, '&amp;').replace(/</g, '&lt;') + '</span>' : '';
                // Count how many of this card are already in deck
                let deckCount = 0;
                for (const key in deck) {
                    if (key === card.name || key.startsWith(card.name + ' (')) {
                        deckCount += deck[key] || 0;
                    }
                }
                const countBadge = deckCount > 0 ? '<span style="background:var(--solid-info);color:#fff;padding:1px 7px;border-radius:10px;font-size:0.75em;font-weight:700;margin-left:auto;">' + deckCount + 'x</span>' : '';

                return '<div onclick="addCardToDeck(\'' + source + '\', \'' + safeNameJs + '\', \'' + safeSet + '\', \'' + safeNum + '\'); deckBuilderShowAutocomplete(document.getElementById(\'' + source + 'DeckGridSearch\'), \'' + source + '\')" ' +
                    'style="display:flex;align-items:center;gap:8px;padding:6px 10px;cursor:pointer;border-bottom:1px solid #f0f0f0;transition:background 0.15s;" ' +
                    'onmouseover="this.style.background=\'#f0f4ff\'" onmouseout="this.style.background=\'white\'">' +
                    (imgUrl ? '<img src="' + imgUrl.replace(/"/g, '&quot;') + '" style="width:32px;height:45px;object-fit:cover;border-radius:3px;" loading="lazy" onerror="this.style.display=\'none\'">' : '') +
                    '<div style="flex:1;min-width:0;">' +
                    '<div style="font-size:0.85em;font-weight:600;color:#2c3e50;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;">' + safeNameHtml + typeBadge + '</div>' +
                    '<div style="font-size:0.7em;color:#999;">' + (card.set || '') + ' ' + (card.number || '') + '</div>' +
                    '</div>' +
                    countBadge +
                    '</div>';
            }).join('');
            dropdown.classList.remove('d-none');
        }

        function deckBuilderHideAutocomplete(source) {
            const dropdown = document.getElementById(source + 'DeckAutocomplete');
            if (dropdown) dropdown.classList.add('d-none');
        }

        function removeCardFromDeck(source, deckKey) {
            if (source !== 'cityLeague' && source !== 'currentMeta' && source !== 'pastMeta') return;
            
            let deck, deckOrderKey;
            if (source === 'cityLeague') {
                deck = window.cityLeagueDeck;
                deckOrderKey = 'cityLeagueDeckOrder';
            } else if (source === 'currentMeta') {
                deck = window.currentMetaDeck;
                deckOrderKey = 'currentMetaDeckOrder';
            } else if (source === 'pastMeta') {
                deck = window.pastMetaDeck;
                deckOrderKey = 'pastMetaDeckOrder';
            }
            
            // CRITICAL FIX: Find the actual key in deck
            // If deckKey is just "CardName" but deck has "CardName (SET NUM)", find it
            let actualKey = deckKey;
            if (!deck[deckKey] || deck[deckKey] <= 0) {
                // Search for alternative keys (with set info)
                for (const key in deck) {
                    if (key === deckKey || key.startsWith(deckKey + ' (')) {
                        if (deck[key] > 0) {
                            actualKey = key;
                            break;
                        }
                    }
                }
            }
            
            if (deck[actualKey] && deck[actualKey] > 0) {
                deck[actualKey]--;
                if (deck[actualKey] === 0) {
                    delete deck[actualKey];
                    // Remove from order tracking
                    if (window[deckOrderKey]) {
                        const idx = window[deckOrderKey].indexOf(actualKey);
                        if (idx !== -1) {
                            window[deckOrderKey].splice(idx, 1);
                        }
                    }
                }
                
                // Save to localStorage
                if (source === 'cityLeague') {
                    saveCityLeagueDeck();
                } else if (source === 'currentMeta') {
                    saveCurrentMetaDeck();
                } else if (source === 'pastMeta') {
                    savePastMetaDeck();
                }
                
                updateDeckDisplay(source);
            }
        }

        const pendingDeckRefreshBySource = {};
        const pendingDeckRefreshTimeoutBySource = {};
        const pendingDeckDisplayUpdateBySource = {};

        function scheduleDeckDisplayUpdate(source) {
            if (source !== 'cityLeague' && source !== 'currentMeta' && source !== 'pastMeta') return;

            if (pendingDeckDisplayUpdateBySource[source]) {
                return;
            }

            pendingDeckDisplayUpdateBySource[source] = requestAnimationFrame(() => {
                pendingDeckDisplayUpdateBySource[source] = null;
                updateDeckDisplay(source);
            });
        }

        /* ── DER ZAEHLER UND DAS RASTER MUESSEN DASSELBE SAGEN ──
         *
         * BEFUND 07.09.2026, live nachgemessen (QA-C, FEHLER-3, Mega
         * Excadrill im Reiter "Aktuelles Meta"):
         *
         *   Suchfeld "Ultra" getippt  -> 1 Kachel sichtbar, "1 Karten".
         *   Danach "Max Consistency"  -> 50 Kacheln sichtbar,
         *                                "50 Karten" — das Suchfeld
         *                                trug weiterhin "Ultra".
         *
         * Zwei Schreiber, die nichts voneinander wissen:
         * `updateCurrentMetaCardCounts` (app-current-meta-analysis.js)
         * schreibt die DATENzahl der gefilterten Kartenliste,
         * `uebersichtKachelnFiltern` (deck-analysis-shared.js) schreibt
         * die Zahl der SICHTBAREN Kacheln. Jede Neuzeichnung durch den
         * Deckbauer setzt den ersten Wert und laesst Suche und
         * Typfilter fallen; der naechste Tastendruck im Suchfeld setzt
         * den zweiten. Deshalb bleibt nach dem Leeren des Suchfelds die
         * typgefilterte Zahl stehen, und deshalb steht nach einem Bau
         * eine Zahl da, die zum Suchfeld daneben nicht passt.
         *
         * Behoben wird der Ausloeser, der diesem Modul gehoert: nach
         * JEDER Neuzeichnung, die der Deckbauer anstoesst, wird der
         * Uebersichtsfilter nachgezogen. Danach zaehlt und zeigt die
         * Uebersicht wieder dasselbe, und zwar das, was im Suchfeld und
         * an den Typknoepfen steht.
         *
         * WARUM GEWARTET WIRD: zwei der drei Raster zeichnen in Schueben
         * von 12 Kacheln je Frame (app-past-meta.js Z. ~1585,
         * app-current-meta-analysis.js Z. ~4195 fuer "alle
         * Archetypen"). Ein Filterlauf mitten im Schub zaehlt nur die
         * bereits eingehaengten Kacheln — genau die "0 Karten, aber 24
         * im Raster", die QA-C gemeldet hat. Also wird gewartet, bis die
         * Kachelzahl zwei Messungen lang gleich bleibt, und erst dann
         * gefiltert. Gewartet wird ueber setTimeout und NICHT ueber
         * requestAnimationFrame: die Schuebe haengen selbst an rAF —
         * bleibt der Frame aus (B1), waechst das Raster nicht mehr, und
         * eine rAF-Kette wuerde mit ihm einschlafen. */
        const UEBERSICHT_GITTER = {
            cityLeague:  'cityLeagueDeckGrid',
            currentMeta: 'currentMetaDeckGrid',
            pastMeta:    'pastMetaDeckGrid'
        };
        const UEBERSICHT_FILTER = {
            cityLeague:  'filterOverviewCards',
            currentMeta: 'filterCurrentMetaOverviewCards',
            pastMeta:    'filterPastMetaOverviewCards'
        };

        function _uebersichtFilterNachziehen(source, _versuche, _zuletzt) {
            const gitterId = UEBERSICHT_GITTER[source];
            const filterName = UEBERSICHT_FILTER[source];
            if (!gitterId || !filterName) return;
            const filter = (typeof window !== 'undefined') ? window[filterName] : null;
            if (typeof filter !== 'function') return;

            const gitter = document.getElementById(gitterId);
            if (!gitter) return;
            const jetzt = gitter.querySelectorAll('.card-item').length;
            const rest = (typeof _versuche === 'number') ? _versuche : 12;

            // Waechst das Raster noch, wird nicht gezaehlt — sonst steht
            // die Zahl des ersten Schubs da.
            if (rest > 0 && jetzt !== _zuletzt) {
                setTimeout(function () {
                    _uebersichtFilterNachziehen(source, rest - 1, jetzt);
                }, 20);
                return;
            }
            try { filter(); } catch (e) { devLog('[Uebersichtsfilter] nicht nachgezogen:', e); }
        }

        function scheduleDeckDependentRefresh(source) {
            if (pendingDeckRefreshBySource[source]) {
                cancelAnimationFrame(pendingDeckRefreshBySource[source]);
            }

            if (pendingDeckRefreshTimeoutBySource[source]) {
                clearTimeout(pendingDeckRefreshTimeoutBySource[source]);
            }

            // Debounce expensive overview rerenders while user is rapidly tapping +/-.
            pendingDeckRefreshTimeoutBySource[source] = setTimeout(() => {
                pendingDeckRefreshTimeoutBySource[source] = null;

                pendingDeckRefreshBySource[source] = requestAnimationFrame(() => {
                    pendingDeckRefreshBySource[source] = null;

                    // Preserve scroll position across re-render to prevent page jumping
                    const scrollY = window.scrollY;

                    if (source === 'cityLeague') {
                        applyCityLeagueFilter();
                    } else if (source === 'currentMeta') {
                        applyCurrentMetaFilter();
                    } else if (source === 'pastMeta') {
                        renderPastMetaCards();
                    }

                    // Die Neuzeichnung oben wirft das Raster weg und baut
                    // es neu — OHNE die Suche und den Typfilter, die der
                    // Nutzer stehen hat. Ohne das Nachziehen unten
                    // widersprechen sich Zaehler und Inhalt (B2).
                    _uebersichtFilterNachziehen(source);

                    updateOpeningHandStats(source);

                    // Restore scroll position if it shifted due to layout changes
                    if (Math.abs(window.scrollY - scrollY) > 2) {
                        window.scrollTo({ top: scrollY, behavior: 'instant' });
                    }
                });
            }, 140);
        }
        
        /* ── Deck leeren: Befund C1 / F16.31 ────────────────────────────
         *
         * GEMESSEN am 07.09.2026 (tests/unit/test-deckbau-leeren.js, das
         * echte clearDeck() im Sandkasten ausgefuehrt):
         *
         *   confirm() => false   nichts passiert. Kein Aufruf, kein
         *                        Fehler, das Deck bleibt vollstaendig
         *                        stehen. Genau das Bild "Leeren tut
         *                        nichts".
         *   confirm() => true    das Deck wird geleert, ABER die
         *                        Neuzeichnung schlug den Reiter unter
         *                        der Kennung "current-meta-tab" nach
         *                        — und DIESE KENNUNG GIBT ES IM MARKUP
         *                        NICHT. Gezaehlt in index.html:
         *                        'city-league-tab' 0x, 'current-meta-tab'
         *                        0x, 'past-meta-tab' 0x. Die Reiter
         *                        heissen 'city-league', 'current-meta',
         *                        'past-meta'. Der ganze Block war tot,
         *                        fuer ALLE drei Quellen — und im
         *                        pastMeta-Zweig haette er ohnehin das
         *                        Current-Meta-Raster gezeichnet.
         *
         * Im Zeichenpfad selbst steckt also KEIN Einfrieren: clearDeck
         * lief im Sandkasten ohne Ausnahme und ohne Schleife durch. Das
         * einzige blockierende Element in dieser Funktion war das
         * native confirm(). Es haelt den Seitenlauf an, bis der Dialog
         * beantwortet ist — und solange sieht der Reiter tot aus.
         *
         * Einen fertigen, nicht blockierenden Bestaetigungsweg gibt es
         * im Projekt nicht (gesucht ueber js/: 26 Fundstellen confirm(),
         * kein Dialog-Baustein). Was es gibt, ist showToast(). Also
         * zwei Schritte statt eines Dialogs: der erste Klick macht
         * scharf und sagt es an, der zweite leert. Das blockiert nichts
         * und laesst sich messen.
         */
        const DECK_REITER = {
            cityLeague:  'city-league',
            currentMeta: 'current-meta',
            pastMeta:    'past-meta'
        };

        /** Wie lange der erste Klick scharf bleibt. */
        const DECK_LEEREN_FRIST_MS = 6000;

        /* BEFUND B1 (Pruefagent, 07.09.2026) — DATENVERLUST DURCH DOPPELKLICK.
         *
         * Gemessen: zwei Aufrufe von clearDeck('pastMeta') im Abstand von
         * 0 ms leerten das Deck und fuehrten
         * localStorage.removeItem('pastMetaDeck') aus. Die Zwei-Schritt-
         * Bestaetigung hatte weder eine Mindestwartezeit noch eine
         * Entprellung — ein gewoehnlicher Doppelklick auf "Leeren" hat
         * also unwiederbringlich geloescht, und genau davor sollte die
         * Bestaetigung schuetzen.
         *
         * WARUM 400 ms. Ein Doppelklick liegt in den Voreinstellungen der
         * gaengigen Systeme bei 500 ms (Windows), macOS und die
         * Zeigereinstellungen von GNOME/KDE liegen im selben Bereich;
         * ein UNBEABSICHTIGTER zweiter Klick trifft praktisch immer
         * innerhalb dieser Spanne. 400 ms liegen darueber, was ein
         * versehentlicher Doppelklick erreicht, und weit unter dem, was
         * ein Mensch braucht, um eine Frage zu LESEN und dann bewusst
         * noch einmal zu tippen. Die Zahl ist eine Setzung, keine
         * Messung — sie steht hier, damit sie sich nachlesen und
         * aendern laesst, statt in einer Bedingung zu verschwinden.
         *
         * Zwei Sperren, nicht eine:
         *   MINDEST  der zweite Klick zaehlt erst ab dieser Zeit,
         *   PRELL    zwei Klicks auf DENSELBEN Knopf innerhalb dieser
         *            Zeit gelten als EIN Klick — damit macht ein
         *            Doppelklick auch nicht versehentlich scharf und
         *            entschaerft gleich wieder.
         */
        const DECK_LEEREN_MINDEST_MS = 400;
        const DECK_LEEREN_PRELL_MS = 400;

        /** { source, ab, bis } oder null. Auch auf window, damit Tests es sehen. */
        let _deckLeerenScharf = null;
        let _deckLeerenUhr = null;
        /** { source, zeit } des zuletzt angenommenen Klicks — fuer die Entprellung. */
        let _deckLeerenLetzterKlick = null;
        /** Wann zuletzt "zu schnell" angesagt wurde — eine Ansage je Klickfolge. */
        let _deckLeerenZuFruehGemeldet = null;

        function _deckLeerenDe() {
            return (typeof getLang === 'function' && getLang() === 'de');
        }

        /** Der Knopf, der clearDeck(source) ausloest — alle drei tragen
         *  in index.html die Klasse .deck-builder-clear-btn. */
        function _deckLeerenKnopf(source) {
            try {
                return document.querySelector(
                    '.deck-builder-clear-btn[onclick*="clearDeck(\'' + source + '\')"]');
            } catch (e) { return null; }
        }

        /* BEFUND B2 (Pruefagent, 07.09.2026): ein Sprachwechsel INNERHALB
         * der Bestaetigungsfrist setzte die Knopfbeschriftung auf
         * "Leeren" zurueck, waehrend der scharfe Zustand blieb — ein
         * harmlos beschrifteter Knopf, der beim naechsten Tippen loescht.
         * Ausloeser ist nicht nur switchLanguage(): auch
         * js/app-cards-db.js ruft updateTranslationsInDOM() zweimal OHNE
         * languageChanged-Ereignis auf (Z. 194 und 1102). Ein Horcher auf
         * das Ereignis allein haette diese beiden Wege nicht gefangen.
         *
         * Deshalb wird dem Knopf fuer die Dauer der Frist sein data-i18n
         * ABGENOMMEN: updateTranslationsInDOM() geht nur ueber
         * [data-i18n], also kann kein Uebersetzungslauf die Warnung mehr
         * ueberschreiben — egal, wer ihn ausloest. Beim Entschaerfen
         * bekommt der Knopf sein data-i18n zurueck.
         */
        function _deckLeerenWarnungSchreiben(knopf) {
            if (!knopf) return;
            knopf.textContent = _deckLeerenDe() ? 'Wirklich leeren?' : 'Really clear?';
        }

        function _deckLeerenEntschaerfen() {
            if (_deckLeerenUhr) { clearTimeout(_deckLeerenUhr); _deckLeerenUhr = null; }
            const alt = _deckLeerenScharf;
            _deckLeerenScharf = null;
            if (typeof window !== 'undefined') window.__deckLeerenScharf = null;
            if (!alt) return;
            const knopf = _deckLeerenKnopf(alt.source);
            if (!knopf || !knopf.dataset) return;
            /* BEFUND B3: hier wurde die vor dem Sprachwechsel GEMERKTE
               Beschriftung zurueckgeschrieben — nach einem Wechsel also
               die alte Sprache. Steht ein data-i18n-Schluessel bereit,
               gilt die frische Uebersetzung; die gemerkte Beschriftung
               ist nur noch der Rueckfall. */
            let neuerText = null;
            if (knopf.dataset.leerenI18n !== undefined) {
                const schluessel = knopf.dataset.leerenI18n;
                if (schluessel) knopf.setAttribute('data-i18n', schluessel);
                delete knopf.dataset.leerenI18n;
                if (schluessel && typeof t === 'function') {
                    const uebersetzt = t(schluessel);
                    // t() gibt bei fehlendem Schluessel den Schluessel
                    // zurueck — der gehoert nicht auf einen Knopf.
                    if (uebersetzt && uebersetzt !== schluessel) neuerText = uebersetzt;
                }
            }
            if (neuerText === null && knopf.dataset.leerenLabel !== undefined) {
                neuerText = knopf.dataset.leerenLabel;
            }
            if (neuerText !== null) knopf.textContent = neuerText;
            delete knopf.dataset.leerenLabel;
        }

        function _deckLeerenScharfMachen(source) {
            _deckLeerenEntschaerfen();
            const jetzt = Date.now();
            _deckLeerenScharf = {
                source: source,
                // Vor `ab` zaehlt der zweite Klick NICHT — siehe B1.
                ab: jetzt + DECK_LEEREN_MINDEST_MS,
                bis: jetzt + DECK_LEEREN_FRIST_MS
            };
            if (typeof window !== 'undefined') window.__deckLeerenScharf = _deckLeerenScharf;

            const sek = Math.round(DECK_LEEREN_FRIST_MS / 1000);
            const knopf = _deckLeerenKnopf(source);
            if (knopf) {
                if (knopf.dataset && knopf.dataset.leerenLabel === undefined) {
                    knopf.dataset.leerenLabel = knopf.textContent;
                }
                if (knopf.dataset && typeof knopf.hasAttribute === 'function'
                    && knopf.hasAttribute('data-i18n')) {
                    knopf.dataset.leerenI18n = knopf.getAttribute('data-i18n');
                    knopf.removeAttribute('data-i18n');
                }
                _deckLeerenWarnungSchreiben(knopf);
            }
            if (typeof showToast === 'function') {
                // Die Frage selbst bleibt der uebersetzte Satz, der bis
                // heute im confirm() stand (i18n-Schluessel deck.clearConfirm)
                // — nur die Antwort ist jetzt ein zweiter Klick statt
                // eines Dialogs, der die Seite anhaelt.
                const frage = (typeof t === 'function' && t('deck.clearConfirm')) || '';
                showToast(frage + ' ' + (_deckLeerenDe()
                    ? 'Noch einmal auf \u201eLeeren\u201c tippen (' + sek + ' Sekunden).'
                    : 'Tap \u201cClear\u201d again (' + sek + ' seconds).'),
                    'warning', DECK_LEEREN_FRIST_MS);
            }
            _deckLeerenUhr = setTimeout(function () {
                _deckLeerenUhr = null;
                if (!_deckLeerenScharf || _deckLeerenScharf.source !== source) return;
                _deckLeerenEntschaerfen();
                if (typeof showToast === 'function') {
                    showToast(_deckLeerenDe()
                        ? 'Leeren abgebrochen \u2014 das Deck ist unveraendert.'
                        : 'Clearing cancelled \u2014 the deck is unchanged.', 'info', 2000);
                }
            }, DECK_LEEREN_FRIST_MS);
        }

        /** Nach dem Leeren die Uebersicht des EIGENEN Reiters neu zeichnen. */
        function _deckLeerenUebersichtNeu(source) {
            const reiterId = DECK_REITER[source];
            const reiter = document.getElementById(reiterId);
            if (!reiter) {
                // Kein stiller Ausfall: wenn die Kennung nicht mehr
                // stimmt, steht der Grund im Protokoll und gezeichnet
                // wird trotzdem — sonst blieben die Abzeichen stehen.
                devLog('[clearDeck] Reiter "' + reiterId + '" nicht gefunden \u2014 es wird trotzdem neu gezeichnet');
            } else if (!reiter.classList.contains('active')) {
                return;
            }
            try {
                if (source === 'cityLeague') {
                    renderCityLeagueDeckGrid(cityLeagueCardsFiltered, cityLeagueOverviewRarityMode);
                } else if (source === 'currentMeta') {
                    renderCurrentMetaDeckGrid(currentMetaCardsFiltered, currentMetaOverviewRarityMode);
                } else {
                    renderPastMetaCards();
                }
            } catch (e) {
                console.error('[clearDeck] Uebersicht nicht neu gezeichnet:', e);
                if (typeof showToast === 'function') {
                    showToast(_deckLeerenDe()
                        ? 'Das Deck ist geleert, die Kartenuebersicht konnte nicht neu gezeichnet werden: ' + (e && e.message ? e.message : e)
                        : 'The deck is cleared, but the card overview could not be redrawn: ' + (e && e.message ? e.message : e),
                        'warning', 5000);
                }
            }
        }

        /* Sprachwechsel bei scharfem Knopf: die Warnung wird in der neuen
           Sprache NEU geschrieben. Ohne das stuende nach dem Wechsel die
           alte Sprache auf einem scharfen Knopf (Befund B2/B3). */
        if (typeof document !== 'undefined' && document.addEventListener) {
            document.addEventListener('languageChanged', function () {
                if (!_deckLeerenScharf) return;
                _deckLeerenWarnungSchreiben(_deckLeerenKnopf(_deckLeerenScharf.source));
            });
        }

        /** "Iono (PAL 185)" -> "Iono". Die Seltenheitseinstellungen haengen
         *  am blanken Kartennamen (js/app-core.js, setRarityPreference). */
        function _deckLeerenBasisname(deckSchluessel) {
            return String(deckSchluessel).replace(/\s*\([^()]*\)\s*$/, '').trim();
        }

        /* FE-58 (T3-01, 05.10.2026): „Max Consistency“/„Generieren“ hat hier
         * `rarityPreferences = {}` gesetzt und gespeichert — EIN Speicher fuer
         * ALLE Decks und Quellen. Gemessen: 25 -> 22 Eintraege, 19 Vorlieben
         * anderer Decks (Dragapult ex ASC 160, Poke Pad 30C 126 …) still weg.
         * Geleert wird jetzt nur, was das Generieren selbst neu waehlt: die
         * Kartennamen des gewaehlten Archetyps. Alles andere bleibt. */
        function _seltenheitFuerGenerierenLeeren(cards) {
            if (typeof rarityPreferences !== 'object' || !rarityPreferences) return [];
            const namen = new Set();
            (cards || []).forEach(function (c) {
                const n = c && (c.card_name || c.full_card_name || c.name);
                if (n) namen.add(_deckLeerenBasisname(n));
            });
            const weg = [];
            Object.keys(rarityPreferences).forEach(function (k) {
                if (namen.has(_deckLeerenBasisname(k))) { delete rarityPreferences[k]; weg.push(k); }
            });
            if (weg.length && typeof saveRarityPreferences === 'function') saveRarityPreferences();
            return weg;
        }
        window._seltenheitFuerGenerierenLeeren = _seltenheitFuerGenerierenLeeren;

        /* BEFUND B1 (Teil b): hier stand `rarityPreferences = {}` gefolgt
         * von saveRarityPreferences(). Das ist EIN Speicher fuer ALLE DREI
         * Quellen — wer sein Past-Meta-Deck leerte, verlor auch die
         * Druckauswahl seiner City-League- und Current-Meta-Karten, und
         * zwar dauerhaft in localStorage. Geleert wird jetzt nur, was zu
         * den Karten der geleerten Quelle gehoert, und auch das nur, wenn
         * derselbe Kartenname in keinem der beiden anderen Decks mehr
         * liegt (sonst nimmt man dem anderen Deck seine Auswahl weg).
         */
        function _deckLeerenSeltenheitAufraeumen(source, geleertesDeck) {
            if (typeof rarityPreferences !== 'object' || !rarityPreferences) return [];
            const bleibt = new Set();
            [['cityLeague', window.cityLeagueDeck],
             ['currentMeta', window.currentMetaDeck],
             ['pastMeta', window.pastMetaDeck]].forEach(function (paar) {
                if (paar[0] === source || !paar[1]) return;
                Object.keys(paar[1]).forEach(function (k) {
                    if (paar[1][k] > 0) bleibt.add(_deckLeerenBasisname(k));
                });
            });
            const weg = [];
            Object.keys(geleertesDeck || {}).forEach(function (k) {
                const name = _deckLeerenBasisname(k);
                if (!name || bleibt.has(name)) return;
                if (Object.prototype.hasOwnProperty.call(rarityPreferences, name)
                    && !(rarityPreferences[name] && rarityPreferences[name].vonHand)) {   // VP-36
                    delete rarityPreferences[name];
                    weg.push(name);
                }
            });
            if (weg.length && typeof saveRarityPreferences === 'function') saveRarityPreferences();
            return weg;
        }

        function clearDeck(source) {
            if (source !== 'cityLeague' && source !== 'currentMeta' && source !== 'pastMeta') return;

            const jetzt = Date.now();
            const scharf = _deckLeerenScharf;
            const istScharf = !!(scharf && scharf.source === source && jetzt <= scharf.bis);

            if (!istScharf) {
                /* Entprellung (Befund B1, Teil a): zwei Klicks auf
                   denselben Knopf innerhalb von DECK_LEEREN_PRELL_MS sind
                   EIN Klick. Sonst koennte ein Doppelklick auf einen
                   abgelaufenen Knopf neu scharf machen UND gleich
                   bestaetigen. */
                if (_deckLeerenLetzterKlick && _deckLeerenLetzterKlick.source === source
                    && (jetzt - _deckLeerenLetzterKlick.zeit) < DECK_LEEREN_PRELL_MS) {
                    devLog('[clearDeck] zweiter Klick nach '
                        + (jetzt - _deckLeerenLetzterKlick.zeit) + ' ms verworfen (Entprellung)');
                    return;
                }
                _deckLeerenLetzterKlick = { source: source, zeit: jetzt };
                // Erster Klick: scharf machen und ansagen. Kein Dialog,
                // der die Seite anhaelt.
                _deckLeerenScharfMachen(source);
                return;
            }

            /* Mindestwartezeit (Befund B1, Teil a): der Knopf ist scharf,
               aber der Klick kommt so schnell, dass er kein bewusster
               zweiter Klick sein kann — genau der gemessene Doppelklick.
               Der Knopf BLEIBT scharf, der Klick zaehlt nur nicht als
               Bestaetigung. */
            if (jetzt < scharf.ab) {
                devLog('[clearDeck] Bestaetigung '
                    + (scharf.ab - jetzt) + ' ms zu frueh \u2014 das Deck bleibt stehen');
                // Eine Ansage je Klickfolge, nicht eine je Klick.
                if (typeof showToast === 'function'
                    && (_deckLeerenZuFruehGemeldet === null
                        || (jetzt - _deckLeerenZuFruehGemeldet) >= DECK_LEEREN_PRELL_MS)) {
                    _deckLeerenZuFruehGemeldet = jetzt;
                    showToast(_deckLeerenDe()
                        ? 'Zu schnell \u2014 lies bitte kurz und tippe dann noch einmal auf \u201eLeeren\u201c.'
                        : 'Too fast \u2014 please read, then tap \u201cClear\u201d again.', 'warning', 2000);
                }
                return;
            }
            _deckLeerenEntschaerfen();
            const _geleertesDeck = Object.assign({}, (source === 'cityLeague') ? window.cityLeagueDeck
                : (source === 'currentMeta') ? window.currentMetaDeck : window.pastMetaDeck);

            /* VP-39 (22.12.2026): geleert wird das DECK, nicht die Auswahl. Der
               Archetyp steht weiter im Dropdown; ihn hier auf null zu setzen
               liess den 3-Wege-Vergleich „Erst ein Archetyp …" melden und
               Speichern unter „Custom" ablegen. */
            if (source === 'cityLeague') {
                window.cityLeagueDeck = {};
                window.cityLeagueDeckOrder = [];
                // CRITICAL: Remove from localStorage completely
                localStorage.removeItem('cityLeagueDeck');
                devLog('[clearDeck] City League deck cleared and removed from localStorage');
            } else if (source === 'currentMeta') {
                window.currentMetaDeck = {};
                window.currentMetaDeckOrder = [];
                // CRITICAL: Remove from localStorage completely
                localStorage.removeItem('currentMetaDeck');
                devLog('[clearDeck] Current Meta deck cleared and removed from localStorage');
            } else if (source === 'pastMeta') {
                window.pastMetaDeck = {};
                window.pastMetaDeckOrder = [];
                // CRITICAL: Remove from localStorage completely
                localStorage.removeItem('pastMetaDeck');
                devLog('[clearDeck] Past Meta deck cleared and removed from localStorage');
            }
            
            // Nur die Seltenheitseinstellungen DIESER Quelle (Befund B1b).
            const _wegSeltenheit = _deckLeerenSeltenheitAufraeumen(source, _geleertesDeck);
            devLog('[clearDeck] Seltenheitseinstellungen entfernt: ' + _wegSeltenheit.length);

            updateDeckDisplay(source);

            // Abzeichen aus der Uebersicht nehmen — im EIGENEN Reiter.
            _deckLeerenUebersichtNeu(source);

            if (typeof showToast === 'function') {
                showToast(_deckLeerenDe() ? 'Deck geleert.' : 'Deck cleared.', 'success', 2000);
            }
        }
        
        function updateDeckDisplay(source) {
            if (source !== 'cityLeague' && source !== 'currentMeta' && source !== 'pastMeta') return;

            const normalized = normalizeDeckEntries(source);
            if (normalized) {
                if (source === 'cityLeague') saveCityLeagueDeck();
                else if (source === 'currentMeta') saveCurrentMetaDeck();
                else if (source === 'pastMeta') savePastMetaDeck();
            }
            
            let deck;
            if (source === 'cityLeague') {
                deck = window.cityLeagueDeck;
            } else if (source === 'currentMeta') {
                deck = window.currentMetaDeck;
            } else if (source === 'pastMeta') {
                deck = window.pastMetaDeck;
            }
            const total = Object.values(deck).reduce((sum, count) => sum + count, 0);
            const unique = Object.keys(deck).filter(k => deck[k] > 0).length;
            
            let countElId, uniqueElId;
            if (source === 'cityLeague') {
                countElId = 'cityLeagueDeckCount';
                uniqueElId = 'cityLeagueDeckCountUnique';
            } else if (source === 'currentMeta') {
                countElId = 'currentMetaDeckCount';
                uniqueElId = 'currentMetaDeckCountUnique';
            } else if (source === 'pastMeta') {
                countElId = 'pastMetaDeckCount';
                uniqueElId = 'pastMetaDeckCountUnique';
            }
            
            const countEl = document.getElementById(countElId);
            const uniqueEl = document.getElementById(uniqueElId);
            
            if (countEl) {
                countEl.textContent = total;
                // Highlight in red if over 60 cards
                if (total > 60) {
                    countEl.classList.add('color-red');
                    countEl.parentElement.classList.add('color-red');
                } else {
                    countEl.classList.remove('color-red');
                    countEl.parentElement.classList.remove('color-red');
                }
            }
            if (uniqueEl) uniqueEl.textContent = `(${unique} ${t('deck.uniqueLabel')})`;

            // --- Price calculation ---
            let priceElId;
            if (source === 'cityLeague')  priceElId = 'cityLeagueDeckPrice';
            else if (source === 'currentMeta') priceElId = 'currentMetaDeckPrice';
            else if (source === 'pastMeta')    priceElId = 'pastMetaDeckPrice';
            const priceEl = document.getElementById(priceElId);
            if (priceEl) {
                let totalPrice = 0;
                let hasAnyPrice = false;
                for (const [deckKey, count] of Object.entries(deck)) {
                    if (!count || count <= 0) continue;
                    let cardData = null;
                    const setMatch = deckKey.match(/^(.+?)\s+\(([A-Z0-9-]+)\s+([A-Z0-9-]+)\)$/);
                    if (setMatch) {
                        const key = `${setMatch[2]}-${setMatch[3]}`;
                        cardData = getIndexedCardBySetNumber(setMatch[2], setMatch[3]);
                        if (!cardData && cardsBySetNumberMap) cardData = cardsBySetNumberMap[key] || null;
                    } else {
                        cardData = (cardIndexMap && cardIndexMap.get(deckKey)) || null;
                    }
                    if (cardData && cardData.eur_price && cardData.eur_price !== '' && cardData.eur_price !== 'N/A') {
                        const p = parseLocaleNumber(cardData.eur_price, 0);
                        if (!isNaN(p)) { totalPrice += p * (parseInt(count) || 0); hasAnyPrice = true; }
                    }
                }
                /* BEFUND (Abnahmerunde 30.08.2026): der Deckpreis stand mit
                   Punkt da — "1.69 €" statt "1,69 €". Jede andere Zahl der
                   Seite traegt ein Komma; hier ging toFixed(2) roh in die
                   Anzeige. */
                priceEl.textContent = hasAnyPrice
                    ? (typeof zahlLokal === 'function'
                        ? zahlLokal(isNaN(totalPrice) ? 0 : totalPrice, 2)
                        : (isNaN(totalPrice) ? '0.00' : totalPrice.toFixed(2))) + ' \u20ac'
                    : t('deck.priceNA');
            }

            // Add visual warning to deck container if over 60 cards
            let deckVisualId;
            if (source === 'cityLeague') {
                deckVisualId = 'cityLeagueMyDeckVisual';
            } else if (source === 'currentMeta') {
                deckVisualId = 'currentMetaMyDeckVisual';
            } else if (source === 'pastMeta') {
                deckVisualId = 'pastMetaMyDeckVisual';
            }
            const deckVisualEl = document.getElementById(deckVisualId);
            if (deckVisualEl) {
                if (total > 60) {
                    deckVisualEl.classList.add('border-3-red', 'bg-red-light');
                } else {
                    deckVisualEl.classList.remove('border-3-red', 'bg-red-light');
                    deckVisualEl.classList.add('bg-grey-light');
                }
            }
            
            // Update the My Deck grid immediately for responsive button feedback.
            renderMyDeckGrid(source);

            // Auto-save deck to localStorage for crash recovery
            try {
                const allDecks = {
                    cityLeague:  { deck: window.cityLeagueDeck  || {}, order: window.cityLeagueDeckOrder  || [], archetype: window.currentCityLeagueArchetype  || null },
                    currentMeta: { deck: window.currentMetaDeck || {}, order: window.currentMetaDeckOrder || [], archetype: window.currentMetaArchetype || null },
                    pastMeta:    { deck: window.pastMetaDeck    || {}, order: window.pastMetaDeckOrder    || [], archetype: window.pastMetaCurrentArchetype    || null },
                    timestamp: new Date().toISOString()
                };
                const totalCards = Object.values(allDecks.cityLeague.deck).reduce((s,c)=>s+c,0)
                               + Object.values(allDecks.currentMeta.deck).reduce((s,c)=>s+c,0)
                               + Object.values(allDecks.pastMeta.deck).reduce((s,c)=>s+c,0);
                if (totalCards > 0) {
                    localStorage.setItem('autosave_deck', JSON.stringify(allDecks));
                }
                /* BEFUND B1 (Teil c): hier stand ein
                   localStorage.removeItem('autosave_deck'), sobald alle
                   drei Decks leer waren — also genau in dem Moment, in dem
                   die drei Einzelschluessel schon entfernt sind und diese
                   Aufnahme die LETZTE Kopie ist.

                   GEMESSEN, bevor entschieden wurde: der einzige Leser der
                   Aufnahme steht am Kopf dieser Datei (Z. 5-27) und legt
                   sie nach window._pendingAutosave. Ueber js/ und
                   index.html gesucht hat window._pendingAutosave NULL
                   Leser — es gibt in dieser Anwendung KEINE
                   Wiederherstellung. Eine zu erfinden ist nicht Teil
                   dieser Aufgabe.

                   Damit ist das Loeschen ohne jeden Nutzen und mit genau
                   einem Nachteil: es vernichtet die letzte Kopie. Also
                   bleibt die Aufnahme stehen. Ueberschrieben wird sie
                   nur von einem Stand, der wirklich Karten enthaelt;
                   beim naechsten vollstaendigen Laden raeumt sie
                   ohnehin app-init.js (Z. 8) weg. Angesagt werden muss
                   dem Nutzer nichts, weil ihm nichts genommen wird. */
            } catch(e) { /* ignore autosave errors */ }

            // Refresh overview badges and opening hand stats on the next frame.
            scheduleDeckDependentRefresh(source);

            // Refresh the Meta-Call-weighted "Your Build vs Vanilla"
            // panel whenever the current-meta deck mutates so the
            // tech-counter bonus reflects the latest card list.
            if (source === 'currentMeta' && typeof window.refreshUserVsVanillaPanel === 'function') {
                try { window.refreshUserVsVanillaPanel(); }
                catch (e) { /* swallow — panel is best-effort */ }
            }
        }
        
        function renderMyDeckGrid(source) {
            if (source !== 'cityLeague' && source !== 'currentMeta' && source !== 'pastMeta') return;
            
            let deck, deckOrderKey, currentCardsKey, gridContainerId;
            if (source === 'cityLeague') {
                deck = window.cityLeagueDeck;
                deckOrderKey = 'cityLeagueDeckOrder';
                currentCardsKey = 'currentCityLeagueDeckCards';
                gridContainerId = 'cityLeagueMyDeckGrid';
            } else if (source === 'currentMeta') {
                deck = window.currentMetaDeck;
                deckOrderKey = 'currentMetaDeckOrder';
                currentCardsKey = 'currentCurrentMetaDeckCards';
                gridContainerId = 'currentMetaMyDeckGrid';
            } else if (source === 'pastMeta') {
                deck = window.pastMetaDeck;
                deckOrderKey = 'pastMetaDeckOrder';
                currentCardsKey = null; // Past Meta uses different data source
                gridContainerId = 'pastMetaMyDeckGrid';
            }
            
            const allCards = currentCardsKey ? (window[currentCardsKey] || []) : (pastMetaFilteredCards || []);
            const dbCache = getMyDeckRenderDbCache();

            const getDeckBuilderEmptyStateHtml = (scope) => {
                const generateAction = `autoCompleteConsistency('${scope}', 'min')`;
                const testDrawAction = `openDrawSimulator('${scope}')`;
                const emptyText = t('deck.emptyPlaceholder');
                return `
                    <div class="deck-builder-empty-state" role="status" aria-live="polite">
                        <div class="deck-builder-empty-icon" aria-hidden="true">
                            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="4" width="18" height="16" rx="2"></rect><path d="M8 8h8"></path><path d="M8 12h8"></path><path d="M8 16h5"></path></svg>
                        </div>
                        <h4 class="deck-builder-empty-title">Your deck is empty</h4>
                        <p class="deck-builder-empty-text">${emptyText}</p>
                        <div class="deck-builder-empty-actions">
                            <button class="btn-modern primary" onclick="${generateAction}">Generate Deck</button>
                            <button class="btn-modern" onclick="${testDrawAction}">Open Test Draw</button>
                        </div>
                    </div>
                `;
            };
            
            // Build card data maps: by name and by name+set+number
            const cardDataByName = Object.create((dbCache && dbCache.cardDataByName) || null);
            const cardDataByKey = Object.create((dbCache && dbCache.cardDataByKey) || null);
            const cardStatsByNormalizedName = {};
            const cardStatsBySetNumber = {};
            
            // Initialize deck order array if not exists
            if (!window[deckOrderKey]) {
                window[deckOrderKey] = Object.keys(deck).filter(k => deck[k] > 0);
            }
            
            // First, add cards from current deck cards
            allCards.forEach(card => {
                // Handle both 'card_name' (cityLeague/currentMeta) and 'full_card_name' (pastMeta)
                const cardName = card.card_name || card.full_card_name;
                if (cardName) {
                    cardDataByName[cardName] = card;

                    const normalizedName = normalizeCardName(cardName);
                    if (normalizedName) {
                        const prev = cardStatsByNormalizedName[normalizedName];
                        const prevShare = parseLocaleNumber(prev?.percentage_in_archetype || prev?.share || 0, 0);
                        const currentShare = parseLocaleNumber(card.percentage_in_archetype || card.share || 0, 0);
                        if (!prev || currentShare >= prevShare) {
                            cardStatsByNormalizedName[normalizedName] = card;
                        }
                    }

                    const setCode = String(card.set_code || card.set || '').toUpperCase().trim();
                    const setNumberRaw = String(card.set_number || card.number || '').trim();
                    if (setCode && setNumberRaw) {
                        const normalizedNumber = setNumberRaw.replace(/^0+/, '') || '0';
                        cardStatsBySetNumber[`${setCode}-${setNumberRaw}`] = card;
                        cardStatsBySetNumber[`${setCode}-${normalizedNumber}`] = card;
                        cardStatsBySetNumber[`${setCode}-${normalizedNumber.padStart(3, '0')}`] = card;
                    }
                }
            });
            
            // Convert deck to array with card data
            const deckCards = [];
            for (const [deckKey, count] of Object.entries(deck)) {
                if (count <= 0) continue;
                
                // Try exact match first (with SET NUM), then fallback to name only
                let cardData = cardDataByKey[deckKey] || cardDataByName[deckKey];
                
                // If still not found, extract card name from "CardName (SET NUM)" format
                if (!cardData) {
                    const baseNameMatch = deckKey.match(/^(.+?)\s*\(/);
                    if (baseNameMatch) {
                        const baseName = baseNameMatch[1];
                        const setMatch = deckKey.match(/\(([A-Z0-9]+)\s+([A-Z0-9]+)\)$/);
                        
                        if (setMatch) {
                            const setCode = setMatch[1];
                            const setNumber = setMatch[2];
                            
                            // Fast lookup using index instead of find()
                            const key = `${setCode}-${setNumber}`;
                            const exactCard = cardsBySetNumberMap ? cardsBySetNumberMap[key] : null;
                            
                            if (exactCard) {
                                const imageUrl = getUnifiedCardImage(exactCard.set, exactCard.number) || exactCard.image_url || '';
                                cardData = {
                                    card_name: exactCard.name,
                                    image_url: imageUrl,
                                    percentage_in_archetype: 0,
                                    type: exactCard.type || 'Unknown',
                                    card_type: exactCard.type || 'Unknown',
                                    set_code: exactCard.set,
                                    set_number: exactCard.number,
                                    rarity: exactCard.rarity,
                                    pokedex_number: exactCard.pokedex_number || ''
                                };
                            } else {
                                const baseCardData = cardDataByName[baseName];
                                if (baseCardData) {
                                    cardData = {
                                        ...baseCardData,
                                        set_code: setCode,
                                        set_number: setNumber
                                    };
                                }
                            }
                        } else {
                            cardData = cardDataByName[baseName];
                        }
                    }
                }
                
                if (!cardData) continue;

                const baseNameMatch = deckKey.match(/^(.+?)\s*\(/);
                const baseName = baseNameMatch ? baseNameMatch[1] : (cardData.card_name || deckKey);
                const normalizedBaseName = normalizeCardName(baseName);

                const setMatch = deckKey.match(/\(([A-Z0-9]+)\s+([A-Z0-9]+)\)$/);
                const originalSet = setMatch ? setMatch[1] : cardData.set_code;
                const originalNumber = setMatch ? setMatch[2] : cardData.set_number;

                const cardSetForStats = String(cardData.set_code || cardData.set || originalSet || '').toUpperCase().trim();
                const cardNumberForStatsRaw = String(cardData.set_number || cardData.number || originalNumber || '').trim();
                const cardNumberForStatsNormalized = cardNumberForStatsRaw.replace(/^0+/, '') || '0';
                const setNumberKeyExact = cardSetForStats && cardNumberForStatsRaw ? `${cardSetForStats}-${cardNumberForStatsRaw}` : '';
                const setNumberKeyNormalized = cardSetForStats && cardNumberForStatsNormalized ? `${cardSetForStats}-${cardNumberForStatsNormalized}` : '';

                const archetypeData =
                    (setNumberKeyExact && cardStatsBySetNumber[setNumberKeyExact]) ||
                    (setNumberKeyNormalized && cardStatsBySetNumber[setNumberKeyNormalized]) ||
                    cardDataByName[baseName] ||
                    cardStatsByNormalizedName[normalizedBaseName];
                if (archetypeData) {
                    cardData = {
                        ...cardData,
                        percentage_in_archetype: archetypeData.percentage_in_archetype || cardData.percentage_in_archetype,
                        total_count: archetypeData.total_count || archetypeData.card_count || cardData.total_count,
                        card_count: archetypeData.card_count || cardData.card_count,
                        deck_count: archetypeData.deck_count || archetypeData.deck_inclusion_count || cardData.deck_count,
                        deck_inclusion_count: archetypeData.deck_inclusion_count || archetypeData.deck_count || cardData.deck_inclusion_count,
                        total_decks_in_archetype: archetypeData.total_decks_in_archetype || archetypeData.decklist_count || archetypeData.total_decks || cardData.total_decks_in_archetype,
                        average_count: archetypeData.average_count || archetypeData.avg_count || cardData.average_count,
                        avg_count: archetypeData.avg_count || archetypeData.average_count || cardData.avg_count,
                        average_count_overall: archetypeData.average_count_overall || archetypeData.avg_count_overall || archetypeData.card_count || cardData.average_count_overall,
                        card_type: archetypeData.card_type || archetypeData.type || cardData.card_type,
                        type: archetypeData.type || archetypeData.card_type || cardData.type
                    };
                }

                const globalPref = getGlobalRarityPreference();
                const pref = getRarityPreference(baseName);
                
                // Only apply rarity preference when deck key does NOT already
                // carry an explicit set/number (i.e. user assigned via rarity switcher).
                const deckKeyHasExplicitPrint = !!setMatch;

                if (!deckKeyHasExplicitPrint && pref && pref.mode === 'specific' && pref.set && pref.number) {
                    const key = `${pref.set}-${pref.number}`;
                    const specificCard = cardsBySetNumberMap ? cardsBySetNumberMap[key] : null;
                    if (specificCard && specificCard.image_url && specificCard.name === baseName) {
                        cardData.image_url = specificCard.image_url;
                        cardData.set_code = specificCard.set;
                        cardData.set_number = specificCard.number;
                        cardData.rarity = specificCard.rarity;
                    }
                }
                else if (!deckKeyHasExplicitPrint && (globalPref === 'max' || globalPref === 'min')) {
                    if (originalSet && originalNumber) {
                        const preferredVersion = getPreferredVersionForCard(baseName, originalSet, originalNumber);
                        if (preferredVersion) {
                            const key = `${preferredVersion.set}-${preferredVersion.number}`;
                            const preferredCard = cardsBySetNumberMap ? cardsBySetNumberMap[key] : null;
                            if (preferredCard && preferredCard.image_url && preferredCard.name === baseName) {
                                cardData.image_url = preferredCard.image_url;
                                cardData.set_code = preferredCard.set;
                                cardData.set_number = preferredCard.number;
                                cardData.rarity = preferredCard.rarity;
                            }
                        }
                    }
                }
                
                // Ensure image_url is never empty before adding to deck
                if (!cardData.image_url || cardData.image_url.trim() === '') {
                    const setCode = originalSet || cardData.set_code;
                    const setNumber = originalNumber || cardData.set_number;
                    if (setCode && setNumber) {
                        cardData.image_url = getUnifiedCardImage(setCode, setNumber);
                    }
                }
                
                deckCards.push({
                    ...cardData, 
                    deck_count_in_selected: count, 
                    deck_key: deckKey,
                    original_set_code: originalSet,
                    original_set_number: originalNumber
                });
            }
            
            const sortedDeckCards = sortCardsByType(deckCards);
            
            // Build grid from deck
            let html = '';
            sortedDeckCards.forEach(card => {
                const deckKeyNameMatch = typeof card.deck_key === 'string' ? card.deck_key.match(/^(.+?)\s*\(/) : null;
                const fallbackDeckName = deckKeyNameMatch ? deckKeyNameMatch[1] : '';
                const safeCardName = (typeof card.card_name === 'string' && card.card_name.trim())
                    ? card.card_name
                    : (fallbackDeckName || 'Unknown Card');
                const setCode = card.set_code || '';
                const setNumber = card.set_number || '';
                
                // Safe image fallback chain for inconsistent M3/M4 card objects
                const cardImg = card.image || card.imageUrl || (card.images && card.images.small) || card.image_url || '';
                const safeImg = typeof cardImg === 'string' ? cardImg.replace('original', 'small') : '';

                let imageUrl = '';
                if (setCode && setNumber && cardsBySetNumberMap) {
                    imageUrl = getUnifiedCardImage(setCode, setNumber);
                    if (!imageUrl && safeImg) {
                        imageUrl = safeImg;
                    }
                } else if (safeImg) {
                    imageUrl = safeImg;
                } else {
                    imageUrl = getUnifiedCardImage(setCode, setNumber);
                }

                if (typeof imageUrl !== 'string' || imageUrl.trim() === '') {
                    imageUrl = buildCardImageUrl(setCode, setNumber, card.rarity || 'C');
                }

                imageUrl = getBestCardImage({
                    ...card,
                    card_name: safeCardName,
                    image_url: imageUrl,
                    set_code: setCode,
                    set_number: setNumber
                });
                
                const percentage = parseFloat(card.percentage_in_archetype || 0).toFixed(1);
                const count = card.deck_count_in_selected || 1;
                const cardNameEscaped = escapeHtmlAttr(escapeJsStr(safeCardName));
                const deckKeyEscaped = escapeHtmlAttr(escapeJsStr(card.deck_key || safeCardName));
                
                // Fast price lookup using index
                let eurPrice = '';
                let cardmarketUrl = '';
                if (setCode && setNumber && cardsBySetNumberMap) {
                    const key = `${setCode}-${setNumber}`;
                    const priceCard = cardsBySetNumberMap[key];
                    if (priceCard) {
                        eurPrice = priceCard.eur_price || '';
                        cardmarketUrl = priceCard.cardmarket_url || '';
                    }
                }
                const priceDisplay = eurPrice || '0,00€';
                const priceClass = eurPrice ? 'btn-cardmarket' : 'btn-cardmarket no-price';
                const priceBackground = eurPrice ? 'linear-gradient(135deg, #ff6b35 0%, #ff8c42 100%)' : 'linear-gradient(135deg, #777 0%, #999 100%)';
                const cardmarketUrlEscaped = escapeHtmlAttr(escapeJsStr(cardmarketUrl || ''));
                
                const baseName = safeCardName;
                const baseCardData =
                    (setCode && setNumber && (cardStatsBySetNumber[`${String(setCode).toUpperCase()}-${String(setNumber).trim()}`] || cardStatsBySetNumber[`${String(setCode).toUpperCase()}-${(String(setNumber).trim().replace(/^0+/, '') || '0')}`])) ||
                    cardDataByName[baseName] ||
                    cardStatsByNormalizedName[normalizeCardName(baseName)] ||
                    card;
                const totalCount = parseLocaleNumber(baseCardData.total_count || 0, 0);
                const cardCountOverallRaw = parseLocaleNumber(baseCardData.card_count || 0, 0);
                const decksWithCard = parseLocaleNumber(baseCardData.deck_count || baseCardData.deck_inclusion_count || baseCardData.decks_with_card || 0, 0);
                const totalDecksInArchetype = parseLocaleNumber(baseCardData.total_decks_in_archetype || baseCardData.decklist_count || baseCardData.total_decks || 0, 0);
                const shareFromDataRaw = parseLocaleNumber(
                    baseCardData.percentage_in_archetype ||
                    baseCardData.share ||
                    baseCardData.share_percent ||
                    baseCardData.meta_share ||
                    baseCardData.metaShare ||
                    percentage ||
                    0
                , 0);
                const computedShareRaw = totalDecksInArchetype > 0 && decksWithCard > 0 ? (decksWithCard / totalDecksInArchetype) * 100 : 0;
                const fallbackShareValue = Number.isFinite(shareFromDataRaw) && shareFromDataRaw > 0 ? shareFromDataRaw : computedShareRaw;

                const avgWhenUsedRaw = parseLocaleNumber(baseCardData.average_count || baseCardData.avg_count || baseCardData.avgCountWhenUsed || 0, 0);
                const avgOverallRaw = parseLocaleNumber(baseCardData.average_count_overall || baseCardData.avg_count_overall || baseCardData.avgCount || baseCardData.card_count || 0, 0);

                // Only derive averages from totals when totals are truly available.
                // Some datasets provide card_count as an average already (not as total_count).
                const computedAvgWhenUsedRaw = (decksWithCard > 0 && totalCount > 0)
                    ? (totalCount / decksWithCard)
                    : (avgOverallRaw > 0 && totalDecksInArchetype > 0 && decksWithCard > 0
                        ? (avgOverallRaw * totalDecksInArchetype) / decksWithCard
                        : 0);
                const computedAvgOverallRaw = (totalDecksInArchetype > 0 && totalCount > 0)
                    ? (totalCount / totalDecksInArchetype)
                    : cardCountOverallRaw;
                const fallbackAvgValue = Number.isFinite(avgWhenUsedRaw) && avgWhenUsedRaw > 0
                    ? avgWhenUsedRaw
                    : (Number.isFinite(computedAvgWhenUsedRaw) && computedAvgWhenUsedRaw > 0
                        ? computedAvgWhenUsedRaw
                        : (Number.isFinite(avgOverallRaw) && avgOverallRaw > 0 ? avgOverallRaw : computedAvgOverallRaw));

                const fallbackShare = zahlKomma(Math.max(0, fallbackShareValue));
                const fallbackAvg = Math.max(0, fallbackAvgValue).toFixed(2).replace('.', ',');

                const isM3Special = ((setCode || '').toUpperCase() === 'M3')
                    || ((card.original_set_code || '').toUpperCase() === 'M3')
                    || (typeof imageUrl === 'string' && /\/M3\//i.test(imageUrl));

                /* UI-42 (28.09.2026): Anteil und Ø als zwei Teile statt
                   einer Zeile mit „|“. Passt beides nicht nebeneinander,
                   bricht der Ø-Teil in die zweite Zeile, statt mit „…“
                   abgeschnitten zu werden — gemessen vorher bei 1280 und
                   1920 px auf 26 von 26 Kacheln (92 px Platz, 105 px Text). */
                const kennzahlTeile = `<span class="deck-card-overlay-teil">${fallbackShare}%</span> `
                    + `<span class="deck-card-overlay-teil">Ø ${fallbackAvg}x</span>`;
                let overlayText = '';
                if (fallbackShareValue > 0 || fallbackAvgValue > 0) {
                    overlayText = kennzahlTeile;
                } else if (isM3Special) {
                    overlayText = t('deck.m3Exclusive');
                } else {
                    overlayText = kennzahlTeile;
                }
                
                // Check if user owns this card (specific print)
                const cardId = `${safeCardName}|${setCode}|${setNumber}`;
                const isOwned = window.userCollection && window.userCollection.has(cardId);
                const ownedBadge = isOwned ? '<div style="position: absolute; top: 5px; left: 5px; background: #377e39; color: white; width: 25px; height: 25px; border-radius: 50%; display: flex; align-items: center; justify-content: center; font-size: 14px; font-weight: bold; box-shadow: 0 2px 8px rgba(0,0,0,0.5); z-index: 4;">✓</div>' : '';

                html += `
                    <div class="deck-card pos-rel" title="${safeCardName} (${count}x) - ${percentage}%">
                        <img src="${imageUrl}" alt="${safeCardName}" loading="lazy" class="card-img-std cursor-zoom" onerror="handleCardImageError(this, '${setCode}', '${setNumber}')" onclick="showSingleCard(this.src, '${cardNameEscaped} (${setCode} ${setNumber})')">
                        ${ownedBadge}
                        ${typeof getWishlistBadgeHtml === 'function' ? getWishlistBadgeHtml(safeCardName, setCode, setNumber) : ''}
                        <div class="card-max-count">${count}</div>
                        <div class="deck-card-actions">
                            <div class="deck-card-overlay">${overlayText}</div>
                            <div class="deck-card-action-row" style="grid-template-columns: 1fr 1fr 1fr;">
                                <button onclick="removeCardFromDeck('${source}', '${deckKeyEscaped}')" class="city-league-card-action-btn city-league-card-remove-btn" title="${escapeHtml(t('cl.removeFromDeck'))}">-</button>
                                <button onclick="openRaritySwitcher('${cardNameEscaped}', '${deckKeyEscaped}')" class="city-league-card-action-btn city-league-card-rarity-btn" title="${escapeHtml(t('cl.switchPrint'))}">★</button>
                                <button onclick="addCardToDeck('${source}', '${cardNameEscaped}', '${setCode}', '${setNumber}')" class="city-league-card-action-btn city-league-card-add-btn" title="${escapeHtml(t('cl.addToDeck'))}">+</button>
                            </div>
                            <div class="deck-card-action-row" style="grid-template-columns: 1fr 1fr 2fr;">
                                ${setCode && setNumber ? `<button onclick="openLimitlessCard('${setCode}', '${setNumber}')" class="city-league-card-action-btn city-league-card-limitless-btn" title="${t('deck.openLimitless')}">L</button>` : '<span></span>'}
                                <button onclick="addCardToProxy('${cardNameEscaped}', '${setCode}', '${setNumber}', 1)" class="city-league-card-action-btn city-league-card-proxy-btn" title="${t('deck.addToProxy')}">P</button>
                                <button class="city-league-card-action-btn city-league-card-market-btn" onclick="openCardmarket('${cardmarketUrlEscaped}', '${cardNameEscaped}')" data-market-bg="${priceBackground}" data-market-cursor="${eurPrice ? 'pointer' : 'not-allowed'}" title="${eurPrice ? t('deck.buyCardmarket') + ' ' + eurPrice : t('deck.priceUnavailable')}">${priceDisplay}</button>
                            </div>
                        </div>
                    </div>
                `;
            });
            
            const gridContainer = document.getElementById(gridContainerId);
            if (gridContainer) {
                gridContainer.innerHTML = html || getDeckBuilderEmptyStateHtml(source);
            }
        }
        
        // Filter deck grid based on search input
        function filterDeckGrid(source) {
            if (source !== 'cityLeague' && source !== 'currentMeta' && source !== 'pastMeta') return;
            
            let searchInputId, gridContainerId;
            if (source === 'cityLeague') {
                searchInputId = 'cityLeagueDeckGridSearch';
                gridContainerId = 'cityLeagueMyDeckGrid';
            } else if (source === 'currentMeta') {
                searchInputId = 'currentMetaDeckGridSearch';
                gridContainerId = 'currentMetaMyDeckGrid';
            } else if (source === 'pastMeta') {
                searchInputId = 'pastMetaDeckGridSearch';
                gridContainerId = 'pastMetaMyDeckGrid';
            }
            
            const searchInput = document.getElementById(searchInputId);
            if (!searchInput) return;
            
            const searchTerm = searchInput.value.toLowerCase().trim();
            const gridContainer = document.getElementById(gridContainerId);
            if (!gridContainer) return;
            
            const cards = gridContainer.querySelectorAll('.deck-card');
            cards.forEach(card => {
                const cardTitle = (card.getAttribute('title') || '').toLowerCase();
                if (searchTerm === '' || cardTitle.includes(searchTerm)) {
                    card.style.display = '';
                } else {
                    card.style.display = 'none';
                }
            });
        }
        
        // ========== CARD SORTING & ORGANIZATION FUNCTIONS ==========
        
        function getCardTypeCategory(cardType) {
            /**
             * Determines the category of a card based on the type field
             * type format: "GBasic", "WBasic", "PStage1", "PStage2", "Supporter", "Item", "Tool", "Stadium", "Special Energy", "Energy"
             */
            if (!cardType) return 'Pokemon';
            
            // IMPORTANT: Check Special Energy BEFORE generic energy check,
            // so that Special Energy gets its own sort category (before Basic Energy).
            const typeLower = cardType.toLowerCase();
            if (typeLower.includes('special energy')) return 'Special Energy';
            if (typeLower.includes('energy')) return 'Basic Energy';
            
            // Check if it's a Pokemon (type starts with element letter)
            if (cardType.charAt(0).match(/[GRWLPFDMNC]/)) {
                return 'Pokemon';
            }
            
            // Check exact matches for trainer types
            if (cardType === 'Supporter') return 'Supporter';
            if (cardType === 'Item') return 'Item';
            if (cardType === 'Tool') return 'Tool';
            if (cardType === 'Stadium') return 'Stadium';
            if (cardType === 'Trainer') return 'Item';
            
            // Fallback to Pokemon
            return 'Pokemon';
        }
        
        /* FE-83 (Hausi 08.12.2026, Vergangenes Meta, Doublade Las Vegas:
           „Karten nicht in der korrekten Reihenfolge“). Die Turnierdateien
           fuehren die Basis-Energie-Drucke MEE 9–16 OHNE Kartenart — die Drucke
           stehen nicht in der Kartendatenbank. getCardTypeCategory('') heisst
           'Pokemon', also standen Metal und Psychic Energy zwischen den
           Pokemon und den Unterstuetzern. Ohne Kartenart wird eine Basis-
           Energie jetzt am Namen erkannt (dieselbe Regel wie FE-78). */
        function sortCardsByType(cards) {
            const _SORT_BASIS_ENERGIE = /^(basic\s+)?(grass|fire|water|lightning|psychic|fighting|darkness|metal|fairy)\s+energy$/i;
            function _sortierTyp(c) {
                const typ = (c && (c.type || c.card_type)) || '';
                if (typ) return typ;
                const name = String((c && (c.card_name || c.name || c.full_card_name)) || '').replace(/\s*\([^)]*\)\s*$/, '').trim();
                return _SORT_BASIS_ENERGIE.test(name) ? 'Energy' : '';
            }
            /**
             * Sort cards:
             * 1. By Category (Pokemon, Supporter, Item, etc.)
             * 2. By Element (for Pokemon: G, R, W, L, P, F, D, M, N, C)
             * 3. By PERCENTAGE (highest first!)
             * 4. By Evolution Chain (keep together: Basic, Stage1, Stage2)
             * 5. By Set Number
             */
            
            // Pokemon Evolution Chains (from pokemondb.net/evolution)
            const evolutionChains = {
                'Bulbasaur': ['Bulbasaur', 'Ivysaur', 'Venusaur'],
                'Ivysaur': ['Bulbasaur', 'Ivysaur', 'Venusaur'],
                'Venusaur': ['Bulbasaur', 'Ivysaur', 'Venusaur'],
                'Charmander': ['Charmander', 'Charmeleon', 'Charizard'],
                'Charmeleon': ['Charmander', 'Charmeleon', 'Charizard'],
                'Charizard': ['Charmander', 'Charmeleon', 'Charizard'],
                'Squirtle': ['Squirtle', 'Wartortle', 'Blastoise'],
                'Wartortle': ['Squirtle', 'Wartortle', 'Blastoise'],
                'Blastoise': ['Squirtle', 'Wartortle', 'Blastoise'],
                'Pichu': ['Pichu', 'Pikachu', 'Raichu'],
                'Pikachu': ['Pichu', 'Pikachu', 'Raichu'],
                'Raichu': ['Pichu', 'Pikachu', 'Raichu'],
                'Riolu': ['Riolu', 'Lucario', 'Mega Lucario ex'],
                'Lucario': ['Riolu', 'Lucario', 'Mega Lucario ex'],
                'Mega Lucario ex': ['Riolu', 'Lucario', 'Mega Lucario ex'],
                'Eevee': ['Eevee', 'Vaporeon', 'Jolteon', 'Flareon', 'Espeon', 'Umbreon', 'Leafeon', 'Glaceon', 'Sylveon'],
                'Vaporeon': ['Eevee', 'Vaporeon', 'Jolteon', 'Flareon', 'Espeon', 'Umbreon', 'Leafeon', 'Glaceon', 'Sylveon'],
                'Jolteon': ['Eevee', 'Vaporeon', 'Jolteon', 'Flareon', 'Espeon', 'Umbreon', 'Leafeon', 'Glaceon', 'Sylveon'],
                'Flareon': ['Eevee', 'Vaporeon', 'Jolteon', 'Flareon', 'Espeon', 'Umbreon', 'Leafeon', 'Glaceon', 'Sylveon'],
                'Espeon': ['Eevee', 'Vaporeon', 'Jolteon', 'Flareon', 'Espeon', 'Umbreon', 'Leafeon', 'Glaceon', 'Sylveon'],
                'Umbreon': ['Eevee', 'Vaporeon', 'Jolteon', 'Flareon', 'Espeon', 'Umbreon', 'Leafeon', 'Glaceon', 'Sylveon'],
                'Leafeon': ['Eevee', 'Vaporeon', 'Jolteon', 'Flareon', 'Espeon', 'Umbreon', 'Leafeon', 'Glaceon', 'Sylveon'],
                'Glaceon': ['Eevee', 'Vaporeon', 'Jolteon', 'Flareon', 'Espeon', 'Umbreon', 'Leafeon', 'Glaceon', 'Sylveon'],
                'Sylveon': ['Eevee', 'Vaporeon', 'Jolteon', 'Flareon', 'Espeon', 'Umbreon', 'Leafeon', 'Glaceon', 'Sylveon'],
                'Shaymin': ['Shaymin'],
                'Dialga': ['Dialga'],
                'Palkia': ['Palkia'],
                'Kyogre': ['Kyogre'],
                'Groudon': ['Groudon'],
                'Rayquaza': ['Rayquaza'],
                'Jirachi': ['Jirachi'],
                'Deoxys': ['Deoxys'],
                'Budew': ['Budew', 'Roserade'],
                'Roserade': ['Budew', 'Roserade'],
                'Chimecho': ['Chimecho', 'Chimchar', 'Monferno', 'Infernape'],
                'Chimchar': ['Chimecho', 'Chimchar', 'Monferno', 'Infernape'],
                'Monferno': ['Chimecho', 'Chimchar', 'Monferno', 'Infernape'],
                'Infernape': ['Chimecho', 'Chimchar', 'Monferno', 'Infernape'],
                'Piplup': ['Piplup', 'Prinplup', 'Empoleon'],
                'Prinplup': ['Piplup', 'Prinplup', 'Empoleon'],
                'Empoleon': ['Piplup', 'Prinplup', 'Empoleon'],
                'Turtwig': ['Turtwig', 'Grotle', 'Torterra'],
                'Grotle': ['Turtwig', 'Grotle', 'Torterra'],
                'Torterra': ['Turtwig', 'Grotle', 'Torterra'],
                'Makuhita': ['Makuhita', 'Hariyama'],
                'Hariyama': ['Makuhita', 'Hariyama'],
                'Lunatone': ['Lunatone'],
                'Solrock': ['Solrock'],
                'Cornerstone Mask Oger': ['Cornerstone Mask Oger'],
                'Ting-Lu': ['Ting-Lu'],
                'Oricorio': ['Oricorio'],
                'Drilbur': ['Drilbur', 'Excadrill'],
                'Excadrill': ['Drilbur', 'Excadrill'],
                'Hawlucha': ['Rowlet', 'Dartrix', 'Decidueye', 'Hawlucha'],
                'Rowlet': ['Rowlet', 'Dartrix', 'Decidueye', 'Hawlucha'],
                'Dartrix': ['Rowlet', 'Dartrix', 'Decidueye', 'Hawlucha'],
                'Decidueye': ['Rowlet', 'Dartrix', 'Decidueye', 'Hawlucha'],
                'Ethan\'s Sudowoodo': ['Ethan\'s Sudowoodo'],
                'Fezandipiti ex': ['Fezandipiti ex'],
                'Mega Zygarde ex': ['Mega Zygarde ex'],
                'Escadrill': ['Escadrill'],
                'Psyduck': ['Psyduck', 'Golduck'],
                'Golduck': ['Psyduck', 'Golduck'],
                'Flutter Mane': ['Flutter Mane'],
                'Lillie\'s Certainty ex': ['Lillie\'s Certainty ex'],
                'Munkidori': ['Munkidori'],
                'Togepi': ['Togepi', 'Togetic', 'Togekiss'],
                'Togetic': ['Togepi', 'Togetic', 'Togekiss'],
                'Togekiss': ['Togepi', 'Togetic', 'Togekiss']
            };
            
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
            
            const evolutionOrder = {
                'Basic': 1,
                'Stage1': 2,
                'Stage2': 3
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
            
            // Helper: resolve Pokedex number from card data or global map.
            //
            // Card-name shapes we need to handle:
            //   "Garchomp ex"                 → garchomp
            //   "Cynthia's Garchomp ex"       → garchomp (trainer-possessive)
            //   "Hop's Trevenant"             → trevenant
            //   "Bloodmoon Ursaluna ex"       → ursaluna (form prefix)
            //   "Hisuian Zoroark"             → zoroark (regional)
            //   "Hisui Goomy"                 → goomy
            //   "Paldean Tauros"              → tauros
            //   "Galarian Slowking"           → slowking
            //   "Alolan Vulpix"               → vulpix
            //   "Origin Forme Dialga"         → dialga
            //   "Dusk Mane Necrozma"          → necrozma
            //   "Dawn Wings Necrozma"         → necrozma
            //   "Iron Hands ex"               → iron hands  (no prefix to strip)
            //
            // pokemon_dex_numbers.json keys cards by bare base name only,
            // so the regional/form prefixes MUST come off before the
            // lookup or the card falls to 99999 and lands in the wrong
            // pokedex position.
            function _getDexNum(card) {
                const direct = parseInt(card.pokedex_number || card.pokedex || card.dex_number, 10);
                if (!isNaN(direct) && direct > 0) return direct;
                const dexMap = window.pokedexNumbers || {};
                const rawName = String(card.card_name || card.name || '').trim().toLowerCase();
                return _getDexNumFromName(rawName, dexMap);
            }

            // Lookup-only variant — same multi-stage fallback as
            // _getDexNum (direct → trainer-prefix-strip → form-prefix-
            // strip → ex/vmax/... suffix-strip → first-word-strip)
            // but takes a name string instead of a card object.
            // Used by _getFamilyBaseDex when walking up the
            // evolution chain.
            function _getDexNumFromName(rawName, dexMap) {
                dexMap = dexMap || window.pokedexNumbers || {};
                const direct = parseInt(dexMap[rawName], 10);
                if (!isNaN(direct) && direct > 0) return direct;
                // Strip trainer-possessive prefixes ("Cynthia's Gible" →
                // "gible", "Hop's Trevenant" → "trevenant", "Team Rocket's
                // Mewtwo" → "mewtwo") via the shared helper.
                const trainerStripped = (typeof window !== 'undefined' && window.stripTrainerOwnerPrefix)
                    ? window.stripTrainerOwnerPrefix(rawName).base.trim()
                    : rawName.replace(/^[a-zäöüß]+'s\s+/, '').trim();
                if (trainerStripped !== rawName) {
                    const stripMap = parseInt(dexMap[trainerStripped], 10);
                    if (!isNaN(stripMap) && stripMap > 0) return stripMap;
                }
                // Strip form / regional prefixes that the dex map doesn't
                // index ("Bloodmoon Ursaluna ex" → "ursaluna ex"). The
                // ex / vmax / etc. suffix strip below then drops the
                // tail and leaves the bare base name.
                const formStripped = trainerStripped
                    .replace(/^(?:bloodmoon|origin\s+forme|origin|dusk\s+mane|dawn\s+wings|crowned\s+sword|crowned\s+shield|crowned|hisuian|hisui|paldean|paldea|galarian|galar|alolan|alola)\s+/, '')
                    .trim();
                if (formStripped !== trainerStripped) {
                    const formMap = parseInt(dexMap[formStripped], 10);
                    if (!isNaN(formMap) && formMap > 0) return formMap;
                }
                const baseName = formStripped
                    .replace(/\b(ex|vmax|vstar|v-union|v|gx|radiant|mega)\b/g, '')
                    .replace(/[^a-z0-9\s-]/g, ' ').replace(/\s+/g, ' ').trim();
                const baseMap = parseInt(dexMap[baseName], 10);
                if (!isNaN(baseMap) && baseMap > 0) return baseMap;
                // Final fallback for unknown form prefixes not in the
                // explicit list — drop the first word and try again.
                // Compound species (Iron Thorns, Raging Bolt) resolve
                // directly via baseMap above and never reach this branch.
                const words = baseName.split(/\s+/).filter(Boolean);
                if (words.length >= 2) {
                    const stripped = words.slice(1).join(' ');
                    const formMap = parseInt(dexMap[stripped], 10);
                    if (!isNaN(formMap) && formMap > 0) return formMap;
                }
                return 99999;
            }

            // Family-line grouping — walks up the evolution chain via
            // pokemon_card_effects.json's "Evolves from X" card_type
            // text and returns the dex of the BASE species. With this,
            // Dusknoir (#477) sorts alongside Dusclops (#356) and
            // Duskull (#355) under the family base dex 355 instead of
            // landing 122 numbers later in strict pokédex order. User
            // flagged: "duskull, dusclops und Dusknoir stehen immer
            // noch nicht nebeneinander" — TCG convention is to group
            // evolution lines together, not split them by Gen.
            //
            // Falls back to plain _getDexNum when card-effects isn't
            // loaded yet (e.g. the index is lazy-loaded during
            // autoCompleteConsistency; on a fresh page load before any
            // build, sort runs without it). Walk depth capped at 4 to
            // protect against malformed cycles.
            function _getFamilyBaseDex(card) {
                const idx = (typeof window !== 'undefined') && window._cardEffectsIndex;
                if (!idx || !idx.byName || idx.byName.size === 0) return _getDexNum(card);
                let currentName = String(card.card_name || card.name || '').toLowerCase().trim();
                const dexMap = window.pokedexNumbers || {};
                for (let depth = 0; depth < 4; depth++) {
                    const eff = idx.byName.get(currentName);
                    if (!eff) break;
                    const cardType = String(eff.card_type || '').toLowerCase().trim();
                    const m = /^evolves from\s+(.+)$/.exec(cardType);
                    if (!m) break;
                    currentName = m[1].trim();
                }
                return _getDexNumFromName(currentName, dexMap);
            }


            /* FE-9 (27.09.2026, Hausi): innerhalb der Kategorien nach Karten-Share,
               „damit die meistgenutzten Karten des Decks zuerst stehen". Bei den
               Pokémon zaehlt dafuer die FAMILIE: ihr hoechster Anteil stellt die
               ganze Entwicklungslinie nach vorn, innerhalb der Linie bleibt
               Basic → Phase 1 → Phase 2. So steht Abra (100 %) mit Kadabra und
               Alakazam vor Psyduck (38 %), ohne dass die Linie zerreisst — der
               Fehler aus 410cebd („share% zuerst“ zerriss die Linien) kommt
               nicht zurueck. */
            /* Rutsch-10-Abnahme (28.09.2026, live gemessen): die Karten des
               gebauten Decks tragen den Typ OHNE Elementbuchstaben — „Basic",
               „Stage 1", „Stage 2", nicht „PBasic". Der alte Zugriff
               `charAt(0)` / `substring(1)` fand dort weder Element noch Stufe
               (alles 99), und innerhalb der Linie entschied das Alphabet:
               Abra, Alakazam, Kadabra. Beide Formen werden jetzt gelesen;
               das Element kommt sonst aus energy_type. */
            const _elementNamen = { grass: 'G', fire: 'R', water: 'W', lightning: 'L', psychic: 'P',
                fighting: 'F', darkness: 'D', metal: 'M', dragon: 'N', colorless: 'C' };
            function _element(card, typ) {
                if (/^[GRWLPFDMNC](Basic|Stage)/.test(typ)) return typ.charAt(0);
                const e = String(card.energy_type || card.element || '').trim().toLowerCase();
                return _elementNamen[e] || (/^[GRWLPFDMNC]$/i.test(e) ? e.toUpperCase() : '');
            }
            function _stufe(typ) {
                const t = String(typ || '').replace(/\s+/g, '').toLowerCase();
                if (/stage2$/.test(t)) return evolutionOrder.Stage2;
                if (/stage1$/.test(t)) return evolutionOrder.Stage1;
                if (/basic$/.test(t)) return evolutionOrder.Basic;
                return 99;
            }

            const _famAnteil = new Map();
            const _famKey = new Map();
            cards.forEach(c => {
                const typ = _sortierTyp(c);
                if (getCardTypeCategory(typ) !== 'Pokemon') return;
                const key = _getFamilyBaseDex(c);
                _famKey.set(c, key);
                const p = parseLocaleNumber(c.percentage_in_archetype || '0', 0) || 0;
                if (!_famAnteil.has(key) || p > _famAnteil.get(key)) _famAnteil.set(key, p);
            });

            const sorted = cards.sort((a, b) => {
                const cardTypeA = _sortierTyp(a);
                const cardTypeB = _sortierTyp(b);
                
                const categoryA = getCardTypeCategory(cardTypeA);
                const categoryB = getCardTypeCategory(cardTypeB);
                
                const orderA = typeOrder[categoryA] || 99;
                const orderB = typeOrder[categoryB] || 99;
                
                // FIRST: Sort by main category (Pokemon, Supporter, etc.)
                if (orderA !== orderB) {
                    return orderA - orderB;
                }
                
                // Parse percentage once for both cards
                const percA = parseLocaleNumber(a.percentage_in_archetype || '0', 0) || 0;
                const percB = parseLocaleNumber(b.percentage_in_archetype || '0', 0) || 0;
                
                // For Pokemon: sort by element type → family-base Pokedex →
                // evolution stage → share%.
                //
                // Pokedex MUST come before share% so evolution lines stay together
                // (Dreepy 885 → Drakloak 886 → Dragapult 887; Dusclops 356 → Dusknoir 477).
                // Sorting by share% first scrambles the column visually because the
                // pre-evolutions almost always carry a lower share than the final
                // form — Dusknoir (100%) would jump above Dusclops (~70%) when in
                // pokedex order Dusclops comes first. This regressed in commit
                // 410cebd ("element > share% desc > pokedex"); the share-first order
                // was the bug, not the intent.
                //
                // Family-base lookup (via card-effects "Evolves from X" walk)
                // additionally groups Dusknoir (#477) under its base species
                // Duskull (#355) so the whole Duskull → Dusclops → Dusknoir
                // line stays adjacent instead of split by Gen.
                if (categoryA === 'Pokemon' && categoryB === 'Pokemon') {
                    // FE-9: die meistgespielte Familie zuerst (s. oben).
                    const famA = _famAnteil.get(_famKey.get(a)) || 0;
                    const famB = _famAnteil.get(_famKey.get(b)) || 0;
                    if (famA !== famB) {
                        return famB - famA;
                    }

                    const elementA = _element(a, cardTypeA);
                    const elementB = _element(b, cardTypeB);

                    const elemOrderA = elementOrder[elementA] || 99;
                    const elemOrderB = elementOrder[elementB] || 99;

                    if (elemOrderA !== elemOrderB) {
                        return elemOrderA - elemOrderB;
                    }

                    // SAME ELEMENT: family-base Pokedex FIRST so evolution
                    // lines stay grouped (and late-Gen evolutions like
                    // Dusknoir #477 sort with Duskull #355).
                    const dexA = _famKey.get(a);
                    const dexB = _famKey.get(b);
                    if (dexA !== dexB) {
                        return dexA - dexB;
                    }

                    // Same Pokedex: evolution stage (Basic → Stage1 → Stage2).
                    const evolOrderA = _stufe(cardTypeA);
                    const evolOrderB = _stufe(cardTypeB);
                    if (evolOrderA !== evolOrderB) {
                        return evolOrderA - evolOrderB;
                    }

                    // Same dex + same stage (regional forms, alternate prints):
                    // share% descending picks the more-played variant first.
                    if (percA !== percB) {
                        return percB - percA;
                    }

                    // Final tiebreak: name alphabetical.
                    const nameA = a.card_name || a.name || '';
                    const nameB = b.card_name || b.name || '';
                    return nameA.localeCompare(nameB);
                }
                
                // For non-Pokemon cards: Sort by share% descending first
                if (percA !== percB) {
                    return percB - percA;
                }
                
                // Same share: sort by count/quantity (highest first)
                const countA = a.deck_count_in_selected || a.total_count || a.card_count || 0;
                const countB = b.deck_count_in_selected || b.total_count || b.card_count || 0;
                if (countA !== countB) {
                    return countB - countA;
                }
                
                // Finally by name
                const nameA = a.card_name || a.name || '';
                const nameB = b.card_name || b.name || '';
                return nameA.localeCompare(nameB);
            });

            // ── Post-pass: group different prints of the same card together ──
            //
            // The main sort above ranks cards by category → element → % → etc.
            // But different prints of the same card (e.g. 3 prints of Lillie's
            // Determination) can end up scattered if their per-print data
            // differs (counts, set numbers, etc.). A secondary grouping makes
            // sure all prints of a given card name appear adjacent.
            //
            // Algorithm preserves the overall sort order: each name group is
            // placed at the position of its first-occurring print in `sorted`.
            // Within each group, prints are sub-sorted by set code → number.
            const firstIdx = new Map();
            const groups   = new Map();
            sorted.forEach((card, idx) => {
                const rawName = card.card_name || card.name || card.name_en || '';
                const key = String(rawName).trim().toLowerCase();
                if (!groups.has(key)) {
                    groups.set(key, []);
                    firstIdx.set(key, idx);
                }
                groups.get(key).push(card);
            });
            const orderedKeys = Array.from(firstIdx.entries())
                .sort((a, b) => a[1] - b[1])
                .map(([k]) => k);
            const grouped = [];
            orderedKeys.forEach(key => {
                const list = groups.get(key);
                if (list.length > 1) {
                    list.sort((a, b) => {
                        const sa = String(a.set_code || a.set || '').toUpperCase();
                        const sb = String(b.set_code || b.set || '').toUpperCase();
                        if (sa !== sb) return sa.localeCompare(sb);
                        const na = parseInt(a.set_number || a.number, 10) || 0;
                        const nb = parseInt(b.set_number || b.number, 10) || 0;
                        return na - nb;
                    });
                }
                grouped.push(...list);
            });
            return grouped;
        }

        function deduplicateCards(cards) {
            /**
             * Fuer jede Karte (gleicher Name) nur die neueste low-rarity Version behalten.
             *
             * Reads the dynamic setOrderMap (sourced from data/sets.json
             * via app-core.js' loadSetOrderMap) so brand-new sets like
             * CRI rank correctly without a code edit. Hardcoded fallback
             * is the pre-2026-06 snapshot so the sort stays sensible
             * even when sets.json hasn't loaded yet.
             */
            const setOrder = (typeof window !== 'undefined' && window.setOrderMap) || {
                // Kept in the snapshot's own numbering (relative order is all
                // that matters here); the live window.setOrderMap from data/sets.json
                // supersedes this as soon as it loads.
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
            
            const rarityOrder = {
                'Common': 1,
                'Uncommon': 2,
                'Rare': 3,
                'Holo Rare': 4,
                'Ultra Rare': 5,
                'Secret Rare': 6,
                'Hyper Rare': 7,
                'Special Rare': 8,
                'Illustration Rare': 9,
                'Promo': 10
            };

            function getCardAggregationKey(card) {
                const rawName = card?.card_name || card?.name || '';
                const nameKey = (typeof normalizeCardName === 'function')
                    ? normalizeCardName(rawName)
                    : String(rawName || '').toLowerCase().trim();
                /* UI-161: die zwei Haelften eines Legendary-Stadions tragen denselben Namen, sind aber zwei
                   Karten — ueber den Namen dedupliziert verschwand M6 75 aus der Kartenuebersicht. */
                const setCode = card?.set_code || card?.set || '';
                const setNumber = card?.set_number || card?.number || '';
                if (typeof istLegendaryStadion === 'function' && istLegendaryStadion(setCode, setNumber)) {
                    return nameKey + '|' + String(setCode).trim().toUpperCase() + ' ' + String(setNumber).trim().replace(/^0+(?=\d)/, '');
                }
                // FE-119: Pokémon je Karte (Druck + Nachdrucke), Trainer/Energie je Name.
                if (typeof kartenZeilenSchluessel === 'function') return kartenZeilenSchluessel(card) || nameKey;
                return nameKey;
            }

            function getCanonicalDisplayName(card) {
                const rawName = card?.card_name || card?.name || '';
                const setCode = card?.set_code || card?.set || '';
                const setNumber = card?.set_number || card?.number || '';

                if (typeof getDisplayCardName === 'function') {
                    return getDisplayCardName(rawName, setCode, setNumber) || rawName;
                }

                return rawName;
            }

            function applyRepresentativePrint(target, source) {
                if (!target || !source) return;

                if (source.image_url) target.image_url = source.image_url;
                if (source.set_code) target.set_code = source.set_code;
                if (source.rarity) target.rarity = source.rarity;
                if (source.set_number) target.set_number = source.set_number;

                const canonicalName = getCanonicalDisplayName(source);
                if (canonicalName) {
                    target.card_name = canonicalName;
                    if (Object.prototype.hasOwnProperty.call(target, 'name')) {
                        target.name = canonicalName;
                    }
                }
            }
            
            const cardMap = new Map();
            
            cards.forEach(card => {
                const cardName = getCardAggregationKey(card);
                if (!cardName) return;
                if (!cardMap.has(cardName)) {
                    const entry = { ...card };
                    const canonicalName = getCanonicalDisplayName(card);
                    if (canonicalName) {
                        entry.card_name = canonicalName;
                        if (Object.prototype.hasOwnProperty.call(entry, 'name')) {
                            entry.name = canonicalName;
                        }
                    }
                    cardMap.set(cardName, entry);
                } else {
                    const existing = cardMap.get(cardName);
                    const existingSetPriority = setOrder[existing.set_code] || 0;
                    const newSetPriority = setOrder[card.set_code] || 0;
                    const existingRarityPriority = rarityOrder[existing.rarity] || 99;
                    const newRarityPriority = rarityOrder[card.rarity] || 99;
                    // Bevorzuge: 1. Low Rarity (Common/Uncommon), 2. Neuestes Set
                    if (newRarityPriority < existingRarityPriority) {
                        applyRepresentativePrint(existing, card);
                    } else if (newRarityPriority === existingRarityPriority && newSetPriority > existingSetPriority) {
                        applyRepresentativePrint(existing, card);
                    }
                    // Aggregiere max_count (höchsten Wert behalten)
                    existing.max_count = Math.max(parseInt(existing.max_count || 0), parseInt(card.max_count || 0));
                    if (!existing.set_code && existing.image_url) {
                        if (existing.image_url.includes('/M3/')) {
                            existing.set_code = 'M3';
                            devLog(`Set code M3 extracted from URL for: ${existing.card_name}`);
                        }
                    }
                }
            });
            
            // Debug: Count cards with set_code after deduplication
            const result = Array.from(cardMap.values());
            const m3Cards = result.filter(c => c.set_code === 'M3' || (c.image_url && c.image_url.includes('/M3/')));
            if (m3Cards.length > 0) {
                devLog(`After deduplicateCards: ${m3Cards.length} M3 cards. First 3:`, 
                    m3Cards.slice(0, 3).map(c => ({ name: c.card_name, set_code: c.set_code, url: c.image_url }))
                );
            }
            
            return result;
        }
        
        // ========== DECK OVERVIEW RENDERING FUNCTIONS ==========

        const deckOverviewVirtualState = {
            observer: null,
            slots: [],
            estimatedHeight: 360
        };

        function destroyDeckOverviewVirtualGrid() {
            if (deckOverviewVirtualState.observer) {
                deckOverviewVirtualState.observer.disconnect();
                deckOverviewVirtualState.observer = null;
            }
            deckOverviewVirtualState.slots = [];
        }

        function mountDeckOverviewVirtualGrid(container, cards, createNode) {
            destroyDeckOverviewVirtualGrid();
            container.textContent = '';

            const fragment = document.createDocumentFragment();
            deckOverviewVirtualState.slots = cards.map((card) => {
                const slot = document.createElement('div');
                slot.className = 'virtual-card-slot';
                slot.style.minHeight = `${deckOverviewVirtualState.estimatedHeight}px`;
                slot.dataset.rendered = 'false';
                slot._cardData = card;
                fragment.appendChild(slot);
                return slot;
            });
            container.appendChild(fragment);

            const renderSlot = (slot) => {
                if (!slot || slot.dataset.rendered === 'true') return;
                const node = createNode(slot._cardData);
                slot.textContent = '';
                if (node) {
                    slot.appendChild(node);
                    slot.dataset.rendered = 'true';
                    requestAnimationFrame(() => {
                        const measured = Math.round(slot.getBoundingClientRect().height || 0);
                        if (measured > 100) {
                            slot.style.minHeight = `${measured}px`;
                            deckOverviewVirtualState.estimatedHeight = Math.round((deckOverviewVirtualState.estimatedHeight * 0.85) + (measured * 0.15));
                        }
                    });
                }
            };

            const unrenderSlot = (slot) => {
                if (!slot || slot.dataset.rendered !== 'true') return;
                const measured = Math.round(slot.getBoundingClientRect().height || deckOverviewVirtualState.estimatedHeight);
                slot.textContent = '';
                slot.dataset.rendered = 'false';
                slot.style.minHeight = `${Math.max(100, measured)}px`;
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
                rootMargin: '600px 0px 600px 0px',
                threshold: 0.01
            });

            deckOverviewVirtualState.observer = observer;
            deckOverviewVirtualState.slots.forEach((slot, index) => {
                observer.observe(slot);
                if (index < 20) {
                    renderSlot(slot);
                }
            });
        }
        
        function renderOverviewCards(cards) {
            /**
             * Renders deck overview for City League Analysis
             * Shows cards in a responsive grid with:
             * - Card image
             * - Red circle (top-right): max_count
             * - Green circle (top-left): deck_count (how many in selected deck - starts at 0)
             * - Card name
             * - Percentage and average count
             */
            // Karten sind bereits in loadCityLeagueDeckData() dedupliziert
            const sortedCards = sortCardsByType([...cards]);
            
            // Get current deck state
            const deck = window.cityLeagueDeck || {};
            
            // Log for debugging
            devLog('RENDERED OVERVIEW CARDS - Sorted by type:');
            sortedCards.slice(0, 10).forEach((card, idx) => {
                devLog(`${idx + 1}. ${card.card_name} (${card.type || card.card_type || 'UNKNOWN'}) - ${getCardTypeCategory(card.type || card.card_type || '')}`);
            });
            
            const overviewContainer = document.getElementById('cityLeagueDeckOverview');
            if (!overviewContainer) return;

            mountDeckOverviewVirtualGrid(overviewContainer, sortedCards, (card) => {
                const imageUrl = getBestCardImage(card);
                // Konvertiere Komma zu Punkt fuer parseFloat (CSV verwendet Komma als Dezimaltrennzeichen)
                const percentageStr = (card.percentage_in_archetype || '0').toString().replace(',', '.');
                let percentage = parseFloat(percentageStr);
                // FIX: Zuerst Durchschnitt berechnen, dann Max-Wert absichern
                // totalCount already declared above, do not redeclare here.
                const decksWithCard = parseLocaleNumber(card.deck_count || card.deck_inclusion_count || 0, 0);
                const avgCountFromRow = parseLocaleNumber(card.average_count || card.avg_count || '', 0);
                const avgCountValue = Number.isFinite(avgCountFromRow) && avgCountFromRow > 0
                    ? avgCountFromRow
                    : (decksWithCard > 0 ? (totalCount / decksWithCard) : 0);
                const avgCount = Math.max(0, avgCountValue).toFixed(2).replace('.', ',');
                // Max Count sichern (darf nicht kleiner sein als gerundeter Durchschnitt)
                const rawMaxCount = parseInt(card.max_count) || 0;
                const roundedAvg = Math.round(avgCountValue);
                const maxCount = Math.max(rawMaxCount, roundedAvg) || '-';
                
                // Get actual deck count from window.cityLeagueDeck
                // Try both: card name only AND "CardName (SET NUM)" format
                let deckCount = deck[card.card_name] || 0;
                if (deckCount === 0 && card.set_code && card.set_number) {
                    const versionKey = `${card.card_name} (${card.set_code} ${card.set_number})`;
                    deckCount = deck[versionKey] || 0;
                }
                // Also check all deck keys that start with the card name
                if (deckCount === 0) {
                    for (const key in deck) {
                        if (key.startsWith(card.card_name + ' (')) {
                            deckCount += deck[key];
                        }
                    }
                }
                
                // Prefer "average in decks that use this card" for UI consistency.
                // totalCount already declared above, do not redeclare here.
                // decksWithCard already declared above, do not redeclare here.
                // avgCountFromRow already declared above, do not redeclare here.
                // ...existing code...
                
                // Card image or placeholder
                let imgHtml = '';
                if (imageUrl && imageUrl.trim() !== '') {
                    imgHtml = `<img src="${imageUrl}" alt="${card.card_name}" loading="lazy" referrerpolicy="no-referrer" style="width: 100%; aspect-ratio: 2.5/3.5; object-fit: cover; cursor: zoom-in;" onerror="handleCardImageError(this, '${card.set_code || ''}', '${card.set_number || ''}')" onclick="if (typeof event !== 'undefined' && event) event.stopPropagation(); showSingleCard(this.src, '${escapeHtmlAttr(escapeJsStr(card.card_name))} (${card.set_code || ''} ${card.set_number || ''})');">`;
                } else {
                    imgHtml = `<div style="width: 100%; aspect-ratio: 2.5/3.5; background: linear-gradient(135deg, var(--solid-info) 0%, #764ba2 100%); display: flex; align-items: center; justify-content: center; color: white; font-size: 2em;"></div>`;
                }

                const html = `
                    <div class="card-item card-item-shadow">
                        <div class="pos-rel w-100">
                            ${imgHtml}
                            <!-- Red badge: Max Count (top-right) -->
                            <div class="card-badge card-badge-red pos-abs top-right">${maxCount}</div>
                            ${typeof getWishlistBadgeHtml === 'function' ? getWishlistBadgeHtml(card.card_name, card.set_code || '', card.set_number || '') : ''}
                            <!-- Green badge: Deck Count (top-left) - only show if > 0 -->
                            ${deckCount > 0 ? `<div class="card-badge card-badge-green pos-abs top-left">${deckCount}</div>` : ''}
                        </div>
                        
                        <!-- Card info section -->
                        <div style="padding: 8px; background: white; font-size: 0.75em; text-align: center; min-height: 60px; display: flex; flex-direction: column; justify-content: space-between;">
                            <div>
                                <div style="white-space: nowrap; overflow: hidden; text-overflow: ellipsis; font-weight: 600; margin-bottom: 3px; color: #333; font-size: 0.9em;">
                                    ${card.card_name}
                                </div>
                                <div style="color: #333; font-size: 0.75em; margin-bottom: 3px; font-weight: 600;">
                                    ${card.set_code || ''} ${card.set_number || ''}
                                </div>
                                <div style="color: #333; font-size: 0.85em; font-weight: 600;">
                                    ${percentage.toFixed(2).replace('.', ',')}% | Ø ${avgCount}x
                                </div>
                            </div>
                            
                            <!-- Add button -->
                            <button class="btn btn-success" style="padding: 4px 8px; font-size: 0.75em; background: #1f8035; color: white; border: none; border-radius: 4px; cursor: pointer; transition: all 0.2s; margin-top: 8px; width: 100%;" onclick="addCardToDeck('cityLeague', '${escapeHtmlAttr(escapeJsStr(card.card_name))}', '${card.set_code || ''}', '${card.set_number || ''}')" title="${t('deck.addToDeck')}">${t('deck.addToDeck')}</button>
                        </div>
                    </div>
                `;
                const wrapper = document.createElement('div');
                wrapper.innerHTML = html;
                return wrapper.firstElementChild;
            });
        }
        
        function generateDeckGrid(source) {
            if (source !== 'cityLeague' && source !== 'currentMeta' && source !== 'pastMeta') return;
            
            let deck, currentCardsKey;
            if (source === 'cityLeague') {
                deck = window.cityLeagueDeck;
                currentCardsKey = 'currentCityLeagueDeckCards';
            } else if (source === 'currentMeta') {
                deck = window.currentMetaDeck;
                currentCardsKey = 'currentCurrentMetaDeckCards';
            } else if (source === 'pastMeta') {
                deck = window.pastMetaDeck;
                currentCardsKey = null; // Past Meta uses different data source
            }
            
            if (!deck || Object.keys(deck).length === 0) {
                showToast(t('deck.empty'), 'warning');
                return;
            }
            
            const modal = document.getElementById('imageViewModal');
            const grid = document.getElementById('compactCardGrid');
            const allCards = currentCardsKey ? (window[currentCardsKey] || []) : (pastMetaFilteredCards || []);
            const allCardsDb = window.allCardsDatabase || [];
            
            // PERFORMANCE: Build map for O(1) lookups
            const cardDataMap = new Map();
            allCards.forEach(card => {
                const cardName = card.card_name || card.full_card_name;
                if (cardName) {
                    cardDataMap.set(cardName, card);
                }
            });
            
            // PERFORMANCE: Pre-build allCardsDb Map by name for O(1) lookup
            const allCardsDbMap = new Map();
            allCardsDb.forEach(card => {
                if (card.name) {
                    allCardsDbMap.set(card.name, card);
                }
            });
            
            // Convert deck to array with card data
            const deckCards = [];
            for (const [deckKey, count] of Object.entries(deck)) {
                if (count <= 0) continue;
                
                // Extract card name from deckKey (handle "CardName (SET NUM)" format)
                const baseNameMatch = deckKey.match(/^(.+?)\s*\(/);
                const cardName = baseNameMatch ? baseNameMatch[1] : deckKey;

                // Extract explicit set/number from deck key so we honour
                // the print the user picked in the Rarity Switcher.
                const setMatch = deckKey.match(/\(([A-Z0-9-]+)\s+([A-Z0-9-]+)\)$/);
                const explicitSet = setMatch ? setMatch[1] : '';
                const explicitNumber = setMatch ? setMatch[2] : '';
                
                let cardData = cardDataMap.get(cardName) || cardDataMap.get(deckKey);
                
                // If not found in analysis data, try cardsBySetNumberMap for image/type
                if (!cardData && explicitSet && explicitNumber) {
                    const dbCard = (window.cardsBySetNumberMap || {})[`${explicitSet}-${explicitNumber}`];
                    if (dbCard) {
                        cardData = {
                            card_name: dbCard.name || cardName,
                            image_url: dbCard.image_url || '',
                            type: dbCard.type || 'Unknown',
                            set_code: dbCard.set,
                            set_number: dbCard.number,
                            rarity: dbCard.rarity
                        };
                    }
                }
                
                if (!cardData) continue;

                // Override set_code / set_number so the image resolves to the
                // exact print shown in the deck builder.
                if (explicitSet && explicitNumber) {
                    cardData = { ...cardData, set_code: explicitSet, set_number: explicitNumber };
                }
                
                deckCards.push({...cardData, deck_count_in_selected: count, card_name: cardName});
            }
            
            // Sort cards using the standard sorting function
            const sortedCards = sortCardsByType(deckCards);
            
            // Check if mobile device
            const isMobile = window.innerWidth <= 768;
            
            // Build grid HTML
            grid.innerHTML = sortedCards.map(card => {
                const imageUrl = getBestCardImage(card);
                const count = card.deck_count_in_selected || 1;
                const cardName = card.card_name || '';
                const cardNameEscaped = escapeHtmlAttr(escapeJsStr(cardName || ''));
                
                if (imageUrl && imageUrl.trim() !== '') {
                    return `
                        <div class="compact-card" title="${cardName} (${count}x)" style="cursor: zoom-in;" onclick="showSingleCard(this.querySelector('img').src, '${cardNameEscaped} (${card.set_code || ''} ${card.set_number || ''})')">
                            <img src="${imageUrl}" 
                                 alt="${cardName}" 
                                 loading="lazy"
                                 referrerpolicy="no-referrer"
                                 onerror="handleCardImageError(this, '${card.set_code || ''}', '${card.set_number || ''}')">
                            <div class="compact-badge">${count}</div>
                        </div>
                    `;
                } else {
                    return `
                        <div class="compact-card" style="display: flex; align-items: center; justify-content: center; background: linear-gradient(135deg, var(--solid-info) 0%, #764ba2 100%); color: white;">
                            <div style="text-align: center;">
                                <div style="font-size: 0.8em; margin-bottom: 5px;">${cardName.substring(0, 15)}</div>
                                <div class="compact-badge" style="position: static;">${count}</div>
                            </div>
                        </div>
                    `;
                }
            }).join('');
            
            // Add mobile-specific class for compact layout
            if (isMobile) {
                grid.classList.add('mobile-compact-grid');
            } else {
                grid.classList.remove('mobile-compact-grid');
            }
            
            modal.classList.add('show');
            if (window.HintergrundSperre) window.HintergrundSperre.sperren('deckbild');
            
            // Close on ESC key
            const escapeHandler = (e) => {
                if (e.key === 'Escape') {
                    closeImageView();
                    document.removeEventListener('keydown', escapeHandler);
                }
            };
            document.addEventListener('keydown', escapeHandler);
        }
        
        function closeImageView() {
            const modal = document.getElementById('imageViewModal');
            modal.classList.remove('show');
            if (window.HintergrundSperre) window.HintergrundSperre.freigeben('deckbild');
        }

        // ========== DECK IMAGE EXPORT (Screenshot) ==========

        /**
         * Renders the current grid view (compactCardGrid or a saved deck's card grid)
         * onto a <canvas>, then offers download / native share.
         *
         * @param {HTMLElement} gridEl  – the container whose .compact-card / card-image
         *                                children should be captured.
         * @param {string}      title   – deck name shown at the top of the image.
         */
        async function _buildDeckCanvas(gridEl, title) {
            if (!gridEl) return null;

            const cards = gridEl.querySelectorAll('.compact-card, [data-export-card]');
            if (!cards.length) return null;

            // --- Layout constants ---
            const COLS       = Math.min(cards.length, 10);
            const CARD_W     = 245;
            const CARD_H     = 342;
            const GAP        = 8;
            const PAD        = 24;
            const HEADER_H   = 56;
            const FOOTER_H   = 36;
            // Badge sized so the count is readable at thumbnail size —
            // the previous radius of 18 px (~7 % of card width) became
            // illegible when the export got resized down for chat
            // sharing.  Bumped twice now (18 → 36 → 44) so the badge has
            // the same visual weight as Limitless's deck-overview
            // screenshots — ~36 % of card width once the white stroke
            // is included, which is the threshold the user accepted as
            // "kräftig genug".
            const BADGE_R       = 44;
            const BADGE_FONT    = 'bold 40px sans-serif';
            const BADGE_STROKE  = 5;
            // Same scarlet as Limitless's deck-overview badges and the
            // .compact-badge gradient anchor in styles.css.
            const BADGE_FILL = '#e74c3c';

            const rows   = Math.ceil(cards.length / COLS);
            const canvasW = PAD * 2 + COLS * CARD_W + (COLS - 1) * GAP;
            const canvasH = PAD + HEADER_H + rows * CARD_H + (rows - 1) * GAP + FOOTER_H + PAD;

            const canvas = document.createElement('canvas');
            canvas.width  = canvasW;
            canvas.height = canvasH;
            const ctx = canvas.getContext('2d');

            // roundRect polyfill for older browsers
            if (!ctx.roundRect) {
                ctx.roundRect = function(x, y, w, h, r) {
                    if (typeof r === 'number') r = [r, r, r, r];
                    this.moveTo(x + r[0], y);
                    this.lineTo(x + w - r[1], y);
                    this.quadraticCurveTo(x + w, y, x + w, y + r[1]);
                    this.lineTo(x + w, y + h - r[2]);
                    this.quadraticCurveTo(x + w, y + h, x + w - r[2], y + h);
                    this.lineTo(x + r[3], y + h);
                    this.quadraticCurveTo(x, y + h, x, y + h - r[3]);
                    this.lineTo(x, y + r[0]);
                    this.quadraticCurveTo(x, y, x + r[0], y);
                    this.closePath();
                };
            }

            // Background gradient
            const grad = ctx.createLinearGradient(0, 0, canvasW, canvasH);
            grad.addColorStop(0, '#1a1a2e');
            grad.addColorStop(1, '#16213e');
            ctx.fillStyle = grad;
            ctx.fillRect(0, 0, canvasW, canvasH);

            // Header
            ctx.fillStyle = '#ffffff';
            ctx.font = 'bold 28px system-ui, -apple-system, sans-serif';
            ctx.textBaseline = 'middle';
            ctx.fillText(title || 'Deck Overview', PAD, PAD + HEADER_H / 2);

            // Card count pill
            const countText = `${cards.length} cards`;
            ctx.font = '16px system-ui, sans-serif';
            const countW = ctx.measureText(countText).width + 20;
            const pillX = canvasW - PAD - countW;
            const pillY = PAD + HEADER_H / 2 - 14;
            ctx.fillStyle = 'rgba(255,255,255,0.15)';
            ctx.beginPath();
            ctx.roundRect(pillX, pillY, countW, 28, 14);
            ctx.fill();
            ctx.fillStyle = '#ffffff';
            ctx.fillText(countText, pillX + 10, PAD + HEADER_H / 2);

            // Pre-load all card images via CORS-friendly proxy to avoid canvas tainting.
            // The Limitless CDN does NOT send Access-Control-Allow-Origin headers,
            // so we route through images.weserv.nl which proxies with CORS enabled.
            function _toCorsUrl(originalUrl) {
                if (!originalUrl || originalUrl.startsWith('data:') || originalUrl.startsWith('blob:')) return originalUrl;
                // Already CORS-friendly (same-origin, blob, data URI)
                try {
                    const u = new URL(originalUrl);
                    if (u.origin === location.origin) return originalUrl;
                } catch (_) { return originalUrl; }
                // Route external images through weserv.nl proxy (adds CORS headers)
                return 'https://images.weserv.nl/?url=' + encodeURIComponent(originalUrl);
            }

            // Per-image timeout. Without one, a hanging fetch (the
            // weserv.nl CORS proxy occasionally stalls on iOS standalone
            // PWA — user reported the export sitting on "Creating
            // image…" forever) blocks Promise.all indefinitely. 10 s is
            // long enough for slow mobile networks; cards whose images
            // didn't load get the "?" placeholder so the export still
            // ships.
            const IMAGE_LOAD_TIMEOUT_MS = 10000;
            function _loadImageWithTimeout(src, useCrossOrigin) {
                return new Promise((resolve) => {
                    let settled = false;
                    const image = new Image();
                    if (useCrossOrigin) image.crossOrigin = 'anonymous';
                    const timer = setTimeout(() => {
                        if (settled) return;
                        settled = true;
                        console.warn('[ExportImage] image load timeout (' + IMAGE_LOAD_TIMEOUT_MS + 'ms): ' + src);
                        resolve(null);
                    }, IMAGE_LOAD_TIMEOUT_MS);
                    image.onload = () => {
                        if (settled) return;
                        settled = true;
                        clearTimeout(timer);
                        resolve(image);
                    };
                    image.onerror = () => {
                        if (settled) return;
                        settled = true;
                        clearTimeout(timer);
                        resolve(null);
                    };
                    image.src = src;
                });
            }

            const imgPromises = Array.from(cards).map(async (cardEl) => {
                const imgEl = cardEl.querySelector('img');
                const src = imgEl ? (imgEl.currentSrc || imgEl.src) : '';
                if (!src) return null;
                if (src.startsWith('data:')) {
                    if (imgEl && imgEl.complete && imgEl.naturalWidth > 0) return imgEl;
                    return null;
                }

                const corsUrl = _toCorsUrl(src);

                // Load image via CORS proxy
                const corsImg = await _loadImageWithTimeout(corsUrl, true);
                if (corsImg) return corsImg;

                // Fallback: fetch via proxy as blob. Same timeout +
                // settled guard so a stalled fetch can't keep the
                // whole canvas build pinned.
                try {
                    const fetchPromise = fetch(corsUrl, { mode: 'cors' }).catch(() => null);
                    const resp = await Promise.race([
                        fetchPromise,
                        new Promise(r => setTimeout(() => r(null), IMAGE_LOAD_TIMEOUT_MS)),
                    ]);
                    if (resp && resp.ok) {
                        const blob = await resp.blob();
                        const blobUrl = URL.createObjectURL(blob);
                        const img = await _loadImageWithTimeout(blobUrl, false);
                        URL.revokeObjectURL(blobUrl);
                        if (img) return img;
                    }
                } catch (_) { /* ignore */ }

                return null;
            });

            const images = await Promise.all(imgPromises);

            // Draw cards
            const startY = PAD + HEADER_H;
            images.forEach((img, i) => {
                const col = i % COLS;
                const row = Math.floor(i / COLS);
                const x   = PAD + col * (CARD_W + GAP);
                const y   = startY + row * (CARD_H + GAP);

                // Card shadow
                ctx.fillStyle = 'rgba(0,0,0,0.35)';
                ctx.beginPath();
                ctx.roundRect(x + 3, y + 3, CARD_W, CARD_H, 8);
                ctx.fill();

                // Card background
                ctx.fillStyle = '#2a2a3e';
                ctx.beginPath();
                ctx.roundRect(x, y, CARD_W, CARD_H, 8);
                ctx.fill();

                if (img) {
                    ctx.save();
                    ctx.beginPath();
                    ctx.roundRect(x, y, CARD_W, CARD_H, 8);
                    ctx.clip();
                    ctx.drawImage(img, x, y, CARD_W, CARD_H);
                    // UI-184: der Stempel der Fassung liegt als eigenes Bild auf der Karte
                    const stempel = cards[i].querySelector('.ks-st');
                    if (stempel && window.KartenStempel) window.KartenStempel.malen(ctx, stempel, x, y, CARD_W, CARD_H);
                    ctx.restore();
                } else {
                    // Placeholder
                    ctx.fillStyle = '#555';
                    ctx.font = 'bold 16px sans-serif';
                    ctx.textAlign = 'center';
                    ctx.fillText('?', x + CARD_W / 2, y + CARD_H / 2);
                    ctx.textAlign = 'start';
                }

                // Badge (count) — drawn for every card including 1-of so
                // the export tells the same story as the Limitless meta
                // screenshots: glance at the thumbnail, see how many of
                // each card the deck runs.  Previously the 1-of badge
                // was suppressed and counts ≥2 used a tiny purple dot.
                const cardEl = cards[i];
                const badge = cardEl.querySelector('.compact-badge, .card-max-count');
                const badgeText = badge ? badge.textContent.trim() : '';
                if (badgeText) {
                    const bx = x + CARD_W - BADGE_R - 6;
                    const by = y + BADGE_R + 6;
                    // Soft drop-shadow so the badge stays readable on
                    // light card backgrounds (basic energies, item cards).
                    ctx.save();
                    ctx.shadowColor = 'rgba(0,0,0,0.45)';
                    ctx.shadowBlur = 8;
                    ctx.shadowOffsetY = 2;
                    ctx.fillStyle = BADGE_FILL;
                    ctx.beginPath();
                    ctx.arc(bx, by, BADGE_R, 0, Math.PI * 2);
                    ctx.fill();
                    ctx.restore();
                    ctx.strokeStyle = '#fff';
                    ctx.lineWidth = BADGE_STROKE;
                    ctx.beginPath();
                    ctx.arc(bx, by, BADGE_R, 0, Math.PI * 2);
                    ctx.stroke();
                    ctx.fillStyle = '#fff';
                    ctx.font = BADGE_FONT;
                    ctx.textAlign = 'center';
                    ctx.textBaseline = 'middle';
                    ctx.fillText(badgeText, bx, by);
                    ctx.textAlign = 'start';
                    ctx.textBaseline = 'alphabetic';
                }

                // Soft-budget price strip (bottom-left). Used by both
                // wishlist (data-max-price, purple) and tradelist
                // (data-min-price, teal). Label reads "ca …" (circa)
                // because the export usually lands in WhatsApp /
                // Telegram where leaving negotiation room matters —
                // matches the in-app modal change shipped in PR #252.
                //
                // Font was 12 px on a 245 px-wide card (~5 % of card
                // width), which got squashed below legibility once
                // the export was resized down for chat sharing —
                // exactly what the user reported (Wishlist screenshot
                // with unreadable price strips on iOS). Bumped to 26 px
                // bold so it has roughly the same visual weight as
                // the quantity badge and stays readable after a
                // 50 %-ish downsize in a Telegram chat preview.
                const PRICE_FONT      = 'bold 26px sans-serif';
                const PRICE_STRIP_H   = 34;
                const PRICE_STRIP_PAD = 6;
                const maxPriceAttr = cardEl.dataset.maxPrice;
                const minPriceAttr = cardEl.dataset.minPrice;
                if (maxPriceAttr || minPriceAttr) {
                    const isWishlist = !!maxPriceAttr;
                    const value = isWishlist ? maxPriceAttr : minPriceAttr;
                    const pText = 'ca ' + parseFloat(value).toFixed(2).replace('.', ',') + ' €';
                    ctx.font = PRICE_FONT;
                    const tw = ctx.measureText(pText).width + PRICE_STRIP_PAD * 2;
                    const ph = PRICE_STRIP_H;
                    const px = x + 4;
                    const py = y + CARD_H - ph - 4;
                    ctx.fillStyle = isWishlist
                        ? 'rgba(142,68,173,0.9)'   // wishlist purple
                        : 'rgba(22,160,133,0.9)';  // tradelist teal
                    ctx.beginPath();
                    ctx.roundRect(px, py, tw, ph, 6);
                    ctx.fill();
                    ctx.fillStyle = '#fff';
                    ctx.textBaseline = 'middle';
                    ctx.textAlign = 'left';
                    ctx.fillText(pText, px + PRICE_STRIP_PAD, py + ph / 2);
                    ctx.textBaseline = 'alphabetic';
                }
            });

            // Footer
            ctx.fillStyle = 'rgba(255,255,255,0.35)';
            ctx.font = '13px system-ui, sans-serif';
            ctx.textBaseline = 'bottom';
            ctx.fillText("Hausi's Pokemon TCG Analysis", PAD, canvasH - PAD / 2);

            return canvas;
        }

        async function exportDeckAsImage(gridEl, title) {
            if (!gridEl) return;

            const cards = gridEl.querySelectorAll('.compact-card, [data-export-card]');
            if (!cards.length) {
                showToast(t('deck.empty') || 'No cards to export', 'warning');
                return;
            }

            showToast(getLang() === 'de' ? 'Bild wird erstellt...' : 'Creating image...', 'info');

            const canvas = await _buildDeckCanvas(gridEl, title);
            if (!canvas) {
                showToast(getLang() === 'de' ? 'Bild-Export fehlgeschlagen' : 'Image export failed', 'error');
                return;
            }

            // --- Export ---
            try {
                const blob = await new Promise((resolve) => canvas.toBlob(resolve, 'image/png'));
                if (!blob) {
                    showToast(getLang() === 'de' ? 'Bild-Export fehlgeschlagen' : 'Image export failed', 'error');
                    return;
                }

                const safeName = (title || 'deck').replace(/[^a-zA-Z0-9äöüÄÖÜß _-]/g, '').replace(/\s+/g, '_');
                const fileName = `${safeName}_${heuteOrt()}.png`;
                const file = new File([blob], fileName, { type: 'image/png' });

                // Mobile: native Share API → opens the OS share sheet
                // ("Save Image" → Photos, AirDrop, WhatsApp, …). We try
                // navigator.share() any time it exists rather than gating
                // on canShare({files: [file]}): on iOS standalone PWA the
                // capability probe sometimes reports false even though
                // share() with files actually works, and the result was
                // that the user got the "Save as / Files / Drive" file-
                // picker dialog instead of the share sheet (no way to
                // land the image in Photos or WhatsApp). The try/catch
                // catches the real "unsupported" rejection and falls
                // through to the download path; AbortError on user
                // cancel exits cleanly without a fallback download.
                if (typeof navigator.share === 'function') {
                    try {
                        await navigator.share({ files: [file], title: title || 'Deck' });
                        showToast(getLang() === 'de' ? 'Bild geteilt!' : 'Image shared!', 'success');
                        return;
                    } catch (e) {
                        if (e.name === 'AbortError') return; // User cancelled
                        console.warn('[ExportImage] navigator.share failed, falling back to download:', e && e.message);
                        // fall through to download
                    }
                }

                // PC / Fallback: direct download to Downloads folder
                const url = URL.createObjectURL(blob);
                const a = document.createElement('a');
                a.href = url;
                a.download = fileName;
                document.body.appendChild(a);
                a.click();
                document.body.removeChild(a);
                URL.revokeObjectURL(url);
                showToast(getLang() === 'de' ? 'Bild heruntergeladen!' : 'Image downloaded!', 'success');
            } catch (e) {
                console.error('Image export error:', e);
                showToast(getLang() === 'de' ? 'Bild-Export fehlgeschlagen' : 'Image export failed', 'error');
            }
        }

        // ========== SHARE IMAGE MODAL ==========

        /** State for the Share Image Modal */
        let _shareImageBlob = null;
        let _shareImageTitle = '';

        /** Open Share Image Modal with preview of the current deck grid */
        async function openShareImageModal() {
            const grid = document.getElementById('compactCardGrid');
            const deckName = _getActiveGridDeckName();

            if (!grid || !grid.querySelectorAll('.compact-card, [data-export-card]').length) {
                showToast(getLang() === 'de' ? 'Kein Deck zum Teilen' : 'No deck to share', 'warning');
                return;
            }

            const modal = document.getElementById('shareImageModal');
            const preview = document.getElementById('shareImagePreview');
            const titleEl = document.getElementById('shareImageTitle');
            const shareBtn = document.getElementById('shareImageShareBtn');

            titleEl.textContent = (deckName || 'Deck');
            preview.innerHTML = '<p style="color:#888; font-size:1.1em;">' + (getLang() === 'de' ? 'Bild wird erstellt...' : 'Generating image…') + '</p>';
            _shareImageBlob = null;
            _shareImageTitle = deckName || 'Deck';

            modal.classList.add('show');
            if (window.HintergrundSperre) window.HintergrundSperre.sperren('deck-teilen');

            // Show native share button only if supported
            const testBlob = new Blob(['test'], { type: 'image/png' });
            const testFile = new File([testBlob], 'test.png', { type: 'image/png' });
            shareBtn.style.display = (navigator.canShare && navigator.canShare({ files: [testFile] })) ? '' : 'none';

            // ESC handler
            const escHandler = (e) => {
                if (e.key === 'Escape') { closeShareImageModal(); document.removeEventListener('keydown', escHandler); }
            };
            document.addEventListener('keydown', escHandler);

            // Render canvas
            const canvas = await _buildDeckCanvas(grid, deckName);
            if (!canvas) {
                preview.innerHTML = '<p style="color:var(--tint-bad-ink);">' + (getLang() === 'de' ? 'Bild konnte nicht erstellt werden' : 'Could not generate image') + '</p>';
                return;
            }

            _shareImageBlob = await new Promise((resolve) => canvas.toBlob(resolve, 'image/png'));

            if (!_shareImageBlob) {
                preview.innerHTML = '<p style="color:var(--tint-bad-ink);">' + (getLang() === 'de' ? 'Bild konnte nicht erstellt werden (Canvas tainted?)' : 'Could not generate image (canvas tainted?)') + '</p>';
                return;
            }

            // Show preview as <img>. Don't revoke the object URL inside
            // onload — once revoked the browser can't re-decode if the
            // img is detached/reattached or the modal repaints, leaving
            // a broken-image icon. Track the URL on the modal element
            // and revoke when the modal closes (or the next preview
            // overwrites it).
            preview.innerHTML = '';
            if (_sharePreviewObjectUrl) {
                URL.revokeObjectURL(_sharePreviewObjectUrl);
                _sharePreviewObjectUrl = null;
            }
            const img = document.createElement('img');
            _sharePreviewObjectUrl = URL.createObjectURL(_shareImageBlob);
            img.src = _sharePreviewObjectUrl;
            img.alt = deckName;
            img.style.cssText = 'max-width:100%; border-radius:8px; box-shadow:0 4px 20px rgba(0,0,0,0.3);';
            preview.appendChild(img);
        }

        // Outlives a single openShareImageModal() call so closeShareImageModal
        // can revoke it after the user's done viewing — see openShareImageModal.
        let _sharePreviewObjectUrl = null;

        function closeShareImageModal() {
            const modal = document.getElementById('shareImageModal');
            modal.classList.remove('show');
            if (window.HintergrundSperre) window.HintergrundSperre.freigeben('deck-teilen');
            _shareImageBlob = null;
            if (_sharePreviewObjectUrl) {
                URL.revokeObjectURL(_sharePreviewObjectUrl);
                _sharePreviewObjectUrl = null;
            }
        }

        async function shareImageDownload() {
            if (!_shareImageBlob) {
                showToast(getLang() === 'de' ? 'Bild noch nicht bereit' : 'Image not ready yet', 'warning');
                return;
            }
            const safeName = (_shareImageTitle || 'deck').replace(/[^a-zA-Z0-9äöüÄÖÜß _-]/g, '').replace(/\s+/g, '_');
            const fileName = `${safeName}_${heuteOrt()}.png`;
            const url = URL.createObjectURL(_shareImageBlob);
            const a = document.createElement('a');
            a.href = url;
            a.download = fileName;
            document.body.appendChild(a);
            a.click();
            document.body.removeChild(a);
            URL.revokeObjectURL(url);
            showToast(getLang() === 'de' ? 'Bild gespeichert!' : 'Image saved!', 'success');
        }

        async function shareImageNative() {
            if (!_shareImageBlob) {
                showToast(getLang() === 'de' ? 'Bild noch nicht bereit' : 'Image not ready yet', 'warning');
                return;
            }
            const safeName = (_shareImageTitle || 'deck').replace(/[^a-zA-Z0-9äöüÄÖÜß _-]/g, '').replace(/\s+/g, '_');
            const fileName = `${safeName}_${heuteOrt()}.png`;
            const file = new File([_shareImageBlob], fileName, { type: 'image/png' });
            try {
                await navigator.share({ files: [file], title: _shareImageTitle || 'Deck' });
                showToast(getLang() === 'de' ? 'Bild geteilt!' : 'Image shared!', 'success');
            } catch (e) {
                if (e.name !== 'AbortError') {
                    showToast(getLang() === 'de' ? 'Teilen fehlgeschlagen' : 'Share failed', 'error');
                }
            }
        }

        window.openShareImageModal = openShareImageModal;
        // FE-125: die Hall of Fame baut ihr Listenbild mit demselben Raster-Bildbauer.
        window._buildDeckCanvas = _buildDeckCanvas;
        window.exportDeckAsImage = exportDeckAsImage;
        window.closeShareImageModal = closeShareImageModal;
        window.shareImageDownload = shareImageDownload;
        window.shareImageNative = shareImageNative;

        /** Export the current Grid Modal as image. */
        function exportGridModalAsImage() {
            const grid = document.getElementById('compactCardGrid');
            const deckName = _getActiveGridDeckName();
            exportDeckAsImage(grid, deckName);
        }

        /** Determine a human-readable name for the currently open grid modal deck.
         *  Tab-active check is the primary path (deck-builder workflow) but
         *  imageViewModal can also be opened from My Decks via
         *  exportSavedDeckAsImage, in which case _currentPreviewDeckIndex
         *  points at the saved deck. As a final fallback, read the
         *  imageViewModal's <h3> if a caller stamped a deck name there
         *  directly. */
        function _getActiveGridDeckName() {
            /* Dieselben erfundenen Reiter-Kennungen wie in clearDeck
               (Befund C1, 07.09.2026): 'city-league-tab' & Co. stehen
               nirgends in index.html, alle drei Abfragen lieferten
               immer null, und der Bildkopf fiel still auf "Deck"
               zurueck. Die Reiter heissen wie in DECK_REITER. */
            const clTab = document.getElementById(DECK_REITER.cityLeague);
            const cmTab = document.getElementById(DECK_REITER.currentMeta);
            const pmTab = document.getElementById(DECK_REITER.pastMeta);

            if (clTab && clTab.classList.contains('active')) {
                return (window.cityLeagueArchetypName ? window.cityLeagueArchetypName(window.currentCityLeagueArchetype) : window.currentCityLeagueArchetype) || 'City League Deck';
            }
            if (cmTab && cmTab.classList.contains('active')) {
                return window.currentMetaArchetype || 'Current Meta Deck';
            }
            if (pmTab && pmTab.classList.contains('active')) {
                return window.pastMetaCurrentArchetype || 'Past Meta Deck';
            }

            // Saved-deck path — exportSavedDeckAsImage stashes the index
            // it just opened on _currentPreviewDeckIndex. Resolve that
            // back to the user's deck name so the share image header
            // shows "MyCoolDeck" instead of the generic "Deck" fallback.
            if (typeof _currentPreviewDeckIndex !== 'undefined' && _currentPreviewDeckIndex >= 0) {
                const decks = window.userDecks || [];
                const d = decks[_currentPreviewDeckIndex];
                if (d) return d.name || d.archetype || 'Saved Deck';
            }

            // Last resort — pick up whatever the parent imageViewModal's
            // <h3> already says (callers like generateDeckGrid sometimes
            // set it to the archetype name even when their tab isn't
            // .active for whatever reason).
            const ivmTitle = document.querySelector('#imageViewModal .image-view-header h3');
            const titleText = (ivmTitle && ivmTitle.textContent || '').trim();
            if (titleText && titleText !== 'Deck Cards Overview' && titleText !== 'Deck') {
                return titleText;
            }
            return 'Deck';
        }

        // ── Deck Grid Preview Modal ──────────────────────────────────
        let _currentPreviewDeckIndex = -1;

        /* ── DER POST ZUM DECK (25.09.2026) ─────────────────────────
         *
         * BESTELLT: „ich haette in My Decks gerne direkt eine Posts
         * Option, damit ich es bei Instagram posten kann in meinem
         * festgelegten Design … weil aktuell kann ich nur ein Bild
         * generieren."
         *
         * Das Bild daneben (exportSavedDeckAsImage) bleibt, was es ist:
         * ein Abzug der Vorschau zum Nachschlagen. Der Post ist das
         * Instagram-Format der Seite — 1080x1350, Marke, Kopf, Fuss —
         * und wird von js/ds-share.js gemalt, derselben Datei, die schon
         * den Staples- und den Turnierpost macht.
         *
         * VEROEFFENTLICHT WIRD NICHTS. Eine Seite ohne Server und ohne
         * Instagram-Business-Konto kann das nicht; der Weg ist Bild ->
         * Teilen-Dialog des Geraets -> Instagram. Genau deshalb zeigt
         * ds-bildvorschau.js das Bild erst an. */
        function postSavedDeck(deckIndex) {
            const decks = window.userDecks || [];
            const deck = decks[deckIndex];
            if (!deck) return;
            if (!window.DsShare || typeof window.DsShare.shareDeckPost !== 'function') {
                showToast(getLang() === 'de'
                    ? 'Das Bildmodul ist nicht geladen. Seite neu laden.'
                    : 'Image module not loaded — reload the page.', 'warning');
                return;
            }
            window.DsShare.shareDeckPost(deck);
        }
        window.postSavedDeck = postSavedDeck;

        /* Derselbe Inhalt, der andere Weg: auf der Post-Seite lassen
         * sich Ueberschrift, Text und Hashtags noch aendern. Uebergeben
         * wird ueber den lokalen Speicher, nicht ueber die Adresse —
         * eine Deckliste in der URL stuende in jedem Verlauf (siehe
         * js/ds-post-uebergabe.js). */
        function postSavedDeckAufPostSeite(deckIndex) {
            const decks = window.userDecks || [];
            const deck = decks[deckIndex];
            if (!deck) return;
            const U = window.DsPostUebergabe;
            if (!U || typeof U.oeffnen !== 'function') {
                showToast(getLang() === 'de'
                    ? 'Die Uebergabe ist nicht geladen. Seite neu laden.'
                    : 'Handover module not loaded — reload the page.', 'warning');
                return;
            }
            const daten = U.ausDeck(deck);
            if (!daten) {
                showToast(getLang() === 'de' ? 'Keine Karten im Deck' : 'No cards in deck', 'warning');
                return;
            }
            /* ALLE DECKS GEHEN MIT (26.09.2026).
             *
             * BESTELLT: „Wenn ich also auf Decks, dann sollte danach die
             * naechste Option My Decks sein. Dann zeigt er mir im
             * naechsten Filter genau meine Decks an, aus denen ich
             * waehlen kann."
             *
             * Ohne diese Zeile haette die Auswahlliste drueben genau
             * einen Eintrag — das angeklickte Deck —, und fuer das
             * zweite Deck muesste er hierher zurueck. Das angeklickte
             * bleibt der Vorschlag; die anderen stehen daneben.
             *
             * Decks ohne Karten fallen weg: `ausDeck` gibt dafuer null,
             * und ein leerer Eintrag in der Liste waere ein Angebot, das
             * beim Klick bricht. Das gewaehlte zuerst — gekuerzt wird
             * von hinten (siehe ds-post-uebergabe.js). */
            const bestandListe = [{ titel: daten.titel, daten: daten }];
            decks.forEach((d, i) => {
                if (i === deckIndex) return;
                let x = null;
                try { x = U.ausDeck(d); } catch (e) { x = null; }
                if (x) bestandListe.push({ titel: x.titel, daten: x });
            });
            const erg = (typeof U.oeffnenMitBestand === 'function')
                ? U.oeffnenMitBestand('deck', daten.titel, daten, bestandListe)
                : U.oeffnen('deck', daten.titel, daten);
            if (!erg.ok) {
                showToast(getLang() === 'de'
                    ? 'Die Uebergabe hat nicht geklappt (' + erg.grund + ').'
                    : 'Handover failed (' + erg.grund + ').', 'error');
                return;
            }
            if (!erg.fenster) {
                /* Pop-up geblockt: die Uebergabe liegt trotzdem. */
                showToast(getLang() === 'de'
                    ? 'Deck uebergeben. Post-Seite von Hand oeffnen: ' + erg.adresse
                    : 'Deck handed over. Open the posts page manually: ' + erg.adresse,
                    'info', 8000);
            }
        }
        window.postSavedDeckAufPostSeite = postSavedDeckAufPostSeite;

        /** Export a saved deck (My Decks): opens grid preview modal first. */
        function exportSavedDeckAsImage(deckIndex) {
            const decks = window.userDecks || [];
            if (deckIndex < 0 || deckIndex >= decks.length) return;

            const deck = decks[deckIndex];
            const deckName = deck.name || deck.archetype || 'Saved Deck';
            const cards = deck.cards || {};

            if (!Object.keys(cards).length) {
                showToast(getLang() === 'de' ? 'Keine Karten im Deck' : 'No cards in deck', 'warning');
                return;
            }

            _currentPreviewDeckIndex = deckIndex;

            // Set title
            document.getElementById('deckGridPreviewTitle').textContent = deckName;

            // Build sorted card entries
            const sortedEntries = sortCardsByType(
                Object.entries(cards)
                    .filter(([, count]) => count > 0)
                    .map(([deckKey, count]) => {
                        const baseMatch = deckKey.match(/^(.+?)\s*\(([A-Z0-9-]+)\s+([A-Z0-9-]+)\)$/);
                        const cardName = baseMatch ? baseMatch[1] : deckKey;
                        const setCode  = baseMatch ? baseMatch[2] : '';
                        const setNumber = baseMatch ? baseMatch[3] : '';

                        let imageUrl = '';
                        if (setCode && setNumber) {
                            imageUrl = getUnifiedCardImage(setCode, setNumber);
                            if (!imageUrl && window.cardsBySetNumberMap) {
                                const dbCard = window.cardsBySetNumberMap[`${setCode}-${setNumber}`];
                                if (dbCard) imageUrl = dbCard.image_url || '';
                            }
                        }

                        return {
                            card_name: cardName,
                            set_code: setCode,
                            set_number: setNumber,
                            image_url: imageUrl,
                            type: _lookupCardType(cardName, setCode, setNumber),
                            deck_count_in_selected: count
                        };
                    })
            );

            // Consolidate international prints (same card name, different sets)
            const consolidated = [];
            const nameMap = new Map();
            sortedEntries.forEach(card => {
                const key = (card.card_name || '').trim().toLowerCase();
                if (nameMap.has(key)) {
                    const existing = nameMap.get(key);
                    existing.deck_count_in_selected = (existing.deck_count_in_selected || 1) + (card.deck_count_in_selected || 1);
                } else {
                    const entry = Object.assign({}, card);
                    nameMap.set(key, entry);
                    consolidated.push(entry);
                }
            });

            // Render card grid — one cell per unique card with count badge
            const gridContainer = document.getElementById('deckGridPreviewCards');
            gridContainer.innerHTML = '';

            const totalCards = consolidated.reduce((s, c) => s + (c.deck_count_in_selected || 1), 0);
            document.getElementById('deckGridPreviewCount').textContent = `${totalCards} ${getLang() === 'de' ? 'Karten' : 'Cards'}`;

            consolidated.forEach(card => {
                const count = card.deck_count_in_selected || 1;
                const wrapper = document.createElement('div');
                wrapper.style.cssText = 'position:relative;';

                const img = document.createElement('img');
                img.src = getBestCardImage(card);
                img.alt = card.card_name || '';
                img.style.cssText = 'width:100%; border-radius:6px; aspect-ratio:63/88; object-fit:cover; display:block;';
                img.loading = 'lazy';
                img.onerror = function() { this.src = 'images/card-back.png'; };
                wrapper.appendChild(img);

                const badge = document.createElement('div');
                badge.className = 'compact-badge';
                badge.textContent = String(count);
                wrapper.appendChild(badge);

                gridContainer.appendChild(wrapper);
            });

            // Show modal
            document.getElementById('deckGridPreviewModal').style.display = 'flex';
            if (window.HintergrundSperre) window.HintergrundSperre.sperren('deckraster-vorschau');
        }

        function closeDeckGridPreview() {
            document.getElementById('deckGridPreviewModal').style.display = 'none';
            if (window.HintergrundSperre) window.HintergrundSperre.freigeben('deckraster-vorschau');
            _currentPreviewDeckIndex = -1;
        }

        /** Called by the save button inside the grid preview modal. */
        function saveDeckGridAsImage() {
            if (_currentPreviewDeckIndex < 0) return;
            const decks = window.userDecks || [];
            const deck = decks[_currentPreviewDeckIndex];
            if (!deck) return;

            const deckName = deck.name || deck.archetype || 'Saved Deck';
            const cards = deck.cards || {};

            showToast(getLang() === 'de' ? 'Bild wird erstellt...' : 'Creating image...', 'info');

            // Build temp off-screen grid for canvas export
            const sortedEntries = sortCardsByType(
                Object.entries(cards)
                    .filter(([, count]) => count > 0)
                    .map(([deckKey, count]) => {
                        const baseMatch = deckKey.match(/^(.+?)\s*\(([A-Z0-9-]+)\s+([A-Z0-9-]+)\)$/);
                        const cardName = baseMatch ? baseMatch[1] : deckKey;
                        const setCode  = baseMatch ? baseMatch[2] : '';
                        const setNumber = baseMatch ? baseMatch[3] : '';
                        let imageUrl = '';
                        if (setCode && setNumber) {
                            imageUrl = getUnifiedCardImage(setCode, setNumber);
                            if (!imageUrl && window.cardsBySetNumberMap) {
                                const dbCard = window.cardsBySetNumberMap[`${setCode}-${setNumber}`];
                                if (dbCard) imageUrl = dbCard.image_url || '';
                            }
                        }
                        return {
                            card_name: cardName, set_code: setCode, set_number: setNumber,
                            image_url: imageUrl,
                            type: _lookupCardType(cardName, setCode, setNumber),
                            deck_count_in_selected: count
                        };
                    })
            );

            const tempGrid = document.createElement('div');
            tempGrid.style.cssText = 'position:absolute;left:-9999px;top:-9999px;';
            sortedEntries.forEach(card => {
                const div = document.createElement('div');
                div.className = 'compact-card';
                div.setAttribute('data-export-card', '1');
                const img = document.createElement('img');
                img.src = getBestCardImage(card);
                img.alt = card.card_name || card.full_card_name || 'Card';
                div.appendChild(img);
                const badge = document.createElement('div');
                badge.className = 'compact-badge';
                badge.textContent = String(card.deck_count_in_selected || 1);
                div.appendChild(badge);
                tempGrid.appendChild(div);
            });
            document.body.appendChild(tempGrid);

            exportDeckAsImage(tempGrid, deckName).finally(() => {
                document.body.removeChild(tempGrid);
            });
        }

        /** Helper: look up card type from available indexes. */
        function _lookupCardType(cardName, setCode, setNumber) {
            if (setCode && setNumber && window.cardsBySetNumberMap) {
                const db = window.cardsBySetNumberMap[`${setCode}-${setNumber}`];
                if (db && db.type) return db.type;
            }
            if (window.cardIndexMap) {
                const c = window.cardIndexMap.get(cardName);
                if (c && c.type) return c.type;
            }
            return '';
        }
        
        function copyDeck(source) {
            devLog('[copyDeck] Called with source:', source);

            if (source === 'cityLeague') {
                copyDeckOverview();
            } else if (source === 'currentMeta') {
                copyCurrentMetaDeckOverview();
            } else if (source === 'pastMeta') {
                copyPastMetaDeckOverview();
            } else {
                devLog('[copyDeck] Unsupported source:', source);
                showToast(t('deck.notAvailable'), 'warning');
            }
        }

        /**
         * Show the "ⓘ Build Info" modal — explains why each card landed
         * in the deck after autoCompleteConsistency ran. Reads the
         * structured report we persist on window.lastConsistencyBuild
         * (keyed by source) and renders it as a styled list with the
         * algorithm header + per-card reasoning badges.
         *
         * Silently no-ops with a toast hint when no build has run yet
         * for the requested source — the user just hasn't pressed
         * "Max Consistency" on this tab in the current session.
         */
        /* ── BEFUND B1 (07.09.2026): ZWEI SKALEN, EIN WORT "score" ──
         *
         * Der Warum?-Kasten schrieb an jede Karte `score 87`. Diese Zahl
         * kommt aus ZWEI Rechnungen, je nachdem, welcher Pfad gebaut hat
         * — und nichts auf dem Bildschirm sagte, welche:
         *
         *   Y.2 (MostConsistencyBuilder). `consistency_score =
         *       round(weightedShare · 100)`, siehe die Berichtszeilen in
         *       _runMostConsistencyBuilderPath. Das IST der
         *       erfolgsgewichtete Anteil der ausgewerteten Tag-2-Listen,
         *       in Prozent — dieselbe Zahl, die daneben schon als
         *       "N% share" steht, nur gerundet. Obergrenze 100.
         *
         *   Legacy-Stufen. `consistency_score = round(consistencyScore)`
         *       mit consistencyScore = Anteil · (1 + metaBoost), gekappt
         *       auf 0..120, danach +18 fuer den gewaehlten Tech-Konter,
         *       -20 fuer die verdraengten, und ein Deckel bei 24 fuer
         *       Karten, die im letzten Major fehlen. Das ist KEIN Anteil
         *       mehr, sondern die Ordnungsgroesse, gegen die die Stufen
         *       ihre Schwellen halten (75 Kern, 40 erweitert, 25 Tech).
         *       Obergrenze 120.
         *
         * NACHGEMESSEN AM 07.09.2026 mit dem echten Modul unter node
         * (data/tournament_decklists_per_player.csv, Formattor minDate =
         * in_person_legal_date = 2026-07-31 aus data/format_window.json):
         * von 1.201 Listen bleiben 143 im Fenster, verteilt auf 27
         * Archetypen. 12 davon erreichen MIN_WEIGHTED_LISTS und bauen
         * ueber Y.2 (Dragapult 22 Listen bis Clefairy Ogerpon 3), die
         * uebrigen 15 stehen auf einer oder zwei Listen und fallen auf
         * die Legacy-Stufen zurueck. Also: 15 von 27 Archetypen zeigen
         * die 0..120-Skala, 12 die 0..100-Skala, unter demselben Wort.
         *
         * WARUM NICHT VEREINHEITLICHT. Die beiden Zahlen bedeuten
         * Verschiedenes. Die eine ist ein gemessener Anteil, die andere
         * eine Rangfolge mit eingebauten Zu- und Abschlaegen, an der
         * Schwellen haengen. Eine Umrechnung zwischen ihnen gibt es
         * nicht — sie waere erfunden, und die Schwellen 75/40/25 wuerden
         * ihre Bedeutung verlieren. Also bleibt jede Zahl, wie sie ist,
         * und SAGT, welche Skala sie traegt. Kein angezeigter Wert
         * aendert sich dadurch; es kommt nur der Nenner dazu.
         *
         * Kein neuer i18n-Schluessel: js/i18n.js gehoert einem anderen
         * Arbeitspaket. Zweisprachig inline ueber getLang(). */
        const BUILD_SCORE_SKALEN = {
            y2_anteil:     { id: 'y2_anteil',     max: 100 },
            legacy_punkte: { id: 'legacy_punkte', max: 120 },
        };

        /**
         * Welche Skala traegt `report.cards[].consistency_score`?
         * Vorrang hat das ausdrueckliche Feld `score_scale`; ein Bericht
         * ohne dieses Feld wird ueber `layers.phase_y2` zugeordnet, denn
         * genau daran haengt der Pfad.
         */
        function _buildScoreSkala(report) {
            const id = report && report.score_scale;
            if (id && BUILD_SCORE_SKALEN[id]) return BUILD_SCORE_SKALEN[id];
            const y2 = !!(report && report.layers && report.layers.phase_y2);
            return y2 ? BUILD_SCORE_SKALEN.y2_anteil : BUILD_SCORE_SKALEN.legacy_punkte;
        }

        /** Der Satz, der die Skala benennt — zweisprachig, ohne i18n. */
        function _buildScoreSkalaSatz(report) {
            const skala = _buildScoreSkala(report);
            const de = (typeof getLang === 'function' && getLang() === 'de');
            if (skala.id === 'y2_anteil') {
                return de
                    ? 'Skala „score“: 0–100. Der Wert IST der erfolgsgewichtete Share '
                    + 'der ausgewerteten Day-2-Listen in Prozent — dieselbe Zahl wie '
                    + 'das „% share“ daneben, nur gerundet.'
                    : 'Scale of "score": 0–100. The value IS the success-weighted share '
                    + 'of the analysed Day 2 lists, in percent — the same figure as the '
                    + '"% share" badge next to it, only rounded.';
            }
            return de
                ? 'Skala „score“: 0–120. Der Wert ist KEIN Share, sondern die '
                + 'Ordnungsgröße der Stufen: Share × (1 + Meta-Boost), gedeckelt bei '
                + '120, dazu +18 für den gewählten Tech-Counter, −20 für verdrängte '
                + 'Counter und ein Deckel bei 24 für Karten, die im letzten Major '
                + 'fehlen. Die Schwellen 75 (Kern), 40 (erweitert) und 25 (Tech) '
                + 'beziehen sich auf diese Skala.'
                : 'Scale of "score": 0–120. The value is NOT a share but the ordering '
                + 'figure the stages gate on: share × (1 + meta boost), capped at 120, '
                + 'plus +18 for the chosen tech counter, −20 for displaced counters and '
                + 'a cap of 24 for cards absent from the latest major. The 75 (core), '
                + '40 (extended) and 25 (tech) thresholds refer to this scale.';
        }
        if (typeof window !== 'undefined') {
            window._buildScoreSkala     = _buildScoreSkala;
            window._buildScoreSkalaSatz = _buildScoreSkalaSatz;
        }

        function showConsistencyBuildInfo(source) {
            const all = window.lastConsistencyBuild || {};
            const report = all[source];
            if (!report || !Array.isArray(report.cards) || report.cards.length === 0) {
                showToast(t('buildInfo.noBuildYet') || 'Run "Max Consistency" first to see build reasoning.', 'info');
                return;
            }

            const overlay = document.createElement('div');
            overlay.className = 'modal-overlay';
            const modal = document.createElement('div');
            modal.className = 'modal-dialog build-info-modal';

            // Title
            const title = document.createElement('h3');
            const archLabel = report.archetype ? ` — ${window.cityLeagueArchetypName ? window.cityLeagueArchetypName(report.archetype) : report.archetype}` : '';
            title.textContent = (t('buildInfo.title') || 'Why this deck?') + archLabel + ` (${report.deck_size}/60)`;
            modal.appendChild(title);

            // Algo desc + active layers as pills
            const algoLine = document.createElement('p');
            algoLine.className = 'build-info-algo';
            algoLine.textContent = report.algo_desc || '';
            modal.appendChild(algoLine);

            const layers = report.layers || {};
            const pillRow = document.createElement('div');
            pillRow.className = 'build-info-pills';
            const addPill = (label, active) => {
                if (!active) return;
                const span = document.createElement('span');
                span.className = 'build-info-pill';
                span.textContent = label;
                pillRow.appendChild(span);
            };
            addPill('+Meta Boost', layers.meta_boost);
            addPill('+Time-Decay (last 7d full weight, decay to 21d)', layers.time_decay);
            if (layers.latest_major_anchor) {
                addPill('+Latest Major' + (layers.latest_major_date ? ` (${layers.latest_major_date})` : ''), true);
            }
            const techCats = Array.isArray(layers.tech_audit_active_categories) ? layers.tech_audit_active_categories : [];
            if (techCats.length > 0) addPill(`+Tech Audit (${techCats.join(', ')})`, true);
            if (pillRow.childElementCount > 0) modal.appendChild(pillRow);

            // Build Quality Audit — doctrine-level findings (energy
            // economy, Stadium bump for colorless engines, Mega-ex prize
            // math, opening-hand hypergeometric, ACE-SPEC prize backup).
            // Renders before the per-card list because it answers the
            // "is this build structurally sound?" question first.
            const audit = report.quality_audit || { findings: [] };
            if (Array.isArray(audit.findings) && audit.findings.length > 0) {
                const auditWrap = document.createElement('div');
                auditWrap.className = 'build-info-audit';
                const auditTitle = document.createElement('h4');
                // t() returns the literal key when no translation exists,
                // which is truthy and would defeat the `||` fallback.
                // Strip the broken-translation case explicitly.
                const _auditT = t('buildInfo.auditTitle');
                auditTitle.textContent = (_auditT && _auditT !== 'buildInfo.auditTitle')
                    ? _auditT
                    : 'Build Quality Audit';
                auditWrap.appendChild(auditTitle);
                audit.findings.forEach(f => {
                    const row = document.createElement('div');
                    row.className = `build-info-audit-row build-info-audit-${f.level || 'info'}`;
                    const icon = document.createElement('span');
                    icon.className = 'build-info-audit-icon';
                    icon.textContent = f.level === 'crit' ? '✗' : (f.level === 'warn' ? '⚠' : '✓');
                    const txt = document.createElement('div');
                    txt.className = 'build-info-audit-text';
                    const msg = document.createElement('div');
                    msg.className = 'build-info-audit-msg';
                    msg.textContent = f.message || '';
                    txt.appendChild(msg);
                    if (f.hint) {
                        const hint = document.createElement('div');
                        hint.className = 'build-info-audit-hint';
                        hint.textContent = f.hint;
                        txt.appendChild(hint);
                    }
                    row.appendChild(icon);
                    row.appendChild(txt);
                    auditWrap.appendChild(row);
                });
                modal.appendChild(auditWrap);
            }

            // ACE-SPEC pick rationale — explains why this archetype's
            // ACE-SPEC slot went to the chosen card. Latest-Major share
            // dominates picks within ~14 days of a Major (decays linear
            // to 0 by day 28); this section surfaces the actual numbers
            // so a user staring at "Secret Box at 16% archetype share"
            // can see that Secret Box won because of its 31.6% Major
            // share, not its overall popularity. Copy is plain English
            // (no t() — the modal mixes English headers with German
            // audit body and adding broken translation keys to the
            // chrome would only make it worse).
            const acePick = report.ace_spec_pick;
            if (acePick && acePick.chosen && Array.isArray(acePick.candidates) && acePick.candidates.length > 0) {
                const aceWrap = document.createElement('div');
                aceWrap.className = 'build-info-ace-pick';
                const aceTitle = document.createElement('h4');
                aceTitle.textContent = `ACE-SPEC pick — why ${acePick.chosen}?`;
                aceWrap.appendChild(aceTitle);

                const summary = document.createElement('p');
                summary.className = 'build-info-ace-summary';
                const weight = (typeof acePick.major_weight === 'number') ? acePick.major_weight : 0;
                /* Der Y.2-Pfad rechnet auf einer anderen Datenlage als
                   der Alt-Pfad: er hat echte Praesenzlisten statt
                   Aggregat-Anteile, und deshalb kein `major_share` je
                   Kandidat. Er liefert seinen Satz selbst mit — sonst
                   stuende hier eine Erklaerung mit lauter Strichen.
                   (05.09.2026) */
                if (acePick.quelle_text) {
                    summary.textContent = acePick.quelle_text;
                } else if (acePick.has_major_anchor && weight > 0) {
                    const winner = acePick.candidates[0];
                    const winnerShare = (winner && winner.major_share != null) ? `${winner.major_share}%` : '—';
                    const winnerDecks = (winner && winner.major_deck_count > 0 && acePick.major_total_decks > 0)
                        ? `${winner.major_deck_count} of ${acePick.major_total_decks} decks`
                        : '';
                    const dateLabel = acePick.major_date || 'the latest Major';
                    const ageLabel = (acePick.major_age_days != null) ? `${acePick.major_age_days} days ago` : 'recent';
                    summary.textContent =
                        `At the latest Major (${dateLabel} · ${ageLabel}), ${acePick.chosen} was the most-played ACE-SPEC` +
                        (winnerDecks ? ` — ${winnerDecks} (${winnerShare}). ` : ` (${winnerShare}). `) +
                        `Within 14 days of a Major the picker weights it at ${Math.round(weight * 100)}% — fresh tournament results outweigh older cross-tournament Online data because they reflect what the meta is settling on right now. The Online archetype share (cross-tournament aggregate) is shown next to each candidate so you can sanity-check the gap.`;
                } else {
                    summary.textContent =
                        `No recent Major in scope — ${acePick.chosen} was picked from the highest cross-tournament Online aggregate. ` +
                        `(Major-anchor weight kicks in once an archetype shows up at a Major within the last 28 days, ` +
                        `at which point Major data overtakes Online aggregate because it's a more recent snapshot of the meta.)`;
                }
                aceWrap.appendChild(summary);

                // Candidate table — chosen highlighted, alternatives
                // listed with their Major share + deck count and the
                // online consistency score so the delta is visible at
                // a glance. We deliberately skip the blended-score
                // column (the section's prose already explains the
                // blend rule).
                const table = document.createElement('div');
                table.className = 'build-info-ace-table';
                acePick.candidates.forEach((c, i) => {
                    const row = document.createElement('div');
                    row.className = 'build-info-ace-row' + (i === 0 ? ' build-info-ace-chosen' : '');
                    const nameCell = document.createElement('span');
                    nameCell.className = 'build-info-ace-name';
                    nameCell.textContent = (i === 0 ? '✓ ' : '· ') + c.card_name;
                    row.appendChild(nameCell);

                    const statCell = document.createElement('span');
                    statCell.className = 'build-info-ace-stats';
                    const parts = [];
                    /* "MAJOR: NOT PLAYED" DIREKT UNTER "STEHT IN 86,7 %
                       DER PRÄSENZLISTEN" (05.09.2026, Abnahme).

                       Der Y.2-Pfad rechnet auf echten Praesenzlisten und
                       hat deshalb kein `major_share` je Kandidat — die
                       Zeile fiel damit in den Else-Zweig und behauptete
                       "Major: not played" fuer genau die Karte, die der
                       Satz darueber in 86,7 % der Praesenzlisten
                       verortet. Dieselbe Zahl einmal als Praesenz-,
                       einmal als Online-Anteil beschriftet.

                       Traegt der Bau seinen eigenen Erklaertext
                       (`quelle_text`), beschriftet die Zeile ihre Zahl
                       als das, was sie ist: der Anteil an den
                       ausgewerteten Praesenzlisten. */
                    const _y2 = !!acePick.quelle_text;
                    if (_y2) {
                        const n = acePick.major_total_decks > 0
                            ? ` von ${acePick.major_total_decks} Listen` : '';
                        parts.push(`Major ${c.archetype_share != null ? c.archetype_share + ' %' : '—'}${n}`);
                    } else if (c.major_share != null) {
                        const fraction = (c.major_deck_count > 0 && acePick.major_total_decks > 0)
                            ? `${c.major_deck_count}/${acePick.major_total_decks}`
                            : '—';
                        parts.push(`Major ${fraction} (${c.major_share}%)`);
                    } else if (acePick.has_major_anchor) {
                        parts.push('Major: not played');
                    }
                    // Online archetype share + score side by side. The
                    // share% lets users compare to the Major fraction
                    // (e.g. "Major 31.6% but only Online 16%" makes the
                    // Major-vs-Online gap visible without reading the
                    // per-card row below).
                    const onlinePieces = [];
                    if (c.archetype_share != null) onlinePieces.push(`${c.archetype_share}% share`);
                    /* B1: auch hier der Nenner. Diese Zeile erscheint nur
                       auf dem Legacy-Pfad (`if (!_y2)` unten), also immer
                       auf der 0-120-Skala; sie wird trotzdem aus derselben
                       Quelle beschriftet statt fest verdrahtet. */
                    onlinePieces.push(`score ${c.consistency_score}/${_buildScoreSkala(report).max}`);
                    // Auf dem Y.2-Pfad ist die Zahl NICHT der
                    // Online-Aggregatanteil — sie steht schon vorn und
                    // waere hier ein zweites Mal, falsch beschriftet.
                    if (!_y2) parts.push(`Online ${onlinePieces.join(', ')}`);
                    statCell.textContent = parts.join('  ·  ');
                    row.appendChild(statCell);
                    table.appendChild(row);
                });
                aceWrap.appendChild(table);
                modal.appendChild(aceWrap);
            }

            // Alternative-count suggestions (Phase 4.5 / 2nd Prüfstand).
            // Non-blocking: the builder kept its naive Math.round but
            // the plurality of the evaluated day-2 lists plays a different
            // count AND places
            // clearly better. Surfaces here so the user can decide
            // whether to tweak the deck manually.
            const altSuggestions = Array.isArray(report.alt_suggestions)
                ? report.alt_suggestions : [];
            if (altSuggestions.length > 0) {
                const altWrap = document.createElement('div');
                altWrap.className = 'build-info-alt-suggestions';
                const altTitle = document.createElement('h4');
                const _altT = t('buildInfo.altSuggestionsTitle');
                altTitle.textContent = (_altT && _altT !== 'buildInfo.altSuggestionsTitle')
                    ? _altT
                    : 'Alternative Anzahl basierend auf Performance';
                altWrap.appendChild(altTitle);

                const altIntro = document.createElement('p');
                altIntro.className = 'build-info-alt-intro';
                const _altI = t('buildInfo.altSuggestionsIntro');
                altIntro.textContent = (_altI && _altI !== 'buildInfo.altSuggestionsIntro')
                    ? _altI
                    // Wortlaut am 08.09.2026 nachgezogen. Der i18n-Schluessel
                    // sagte bis dahin "Mehrheit des Metas"; gerechnet wird die
                    // Mehrheit der ausgewerteten Tag-2-Listen (bei Mega Excadrill
                    // acht Stueck), nicht die von 32 Piloten. Der Schluessel wurde
                    // korrigiert, dieser Ersatztext blieb stehen — er greift nur,
                    // wenn der Schluessel fehlt, traegt dann aber die alte
                    // Falschaussage weiter.
                    : 'Bei diesen Karten spielt die Mehrheit der ausgewerteten Day-2-Listen eine andere Anzahl als die naive Math.round-Rundung — UND diese Mehrheit platziert sich besser, als der Zufall erklärt (Zufallstest, p < 0,001). Das ist eine Aussage über die veröffentlichten Listen, nicht über alle Spieler. Der Builder hat NICHT automatisch angepasst, du kannst manuell überlegen ob du den Vorschlag übernimmst.';
                altWrap.appendChild(altIntro);

                altSuggestions
                    .slice()
                    .sort((a, b) => (b.placement_gap || 0) - (a.placement_gap || 0))
                    .forEach(s => {
                        const row = document.createElement('div');
                        row.className = `build-info-alt-row build-info-alt-${s.direction || 'up'}`;
                        const arrow = s.direction === 'up' ? '↑' : '↓';
                        const card = document.createElement('div');
                        card.className = 'build-info-alt-card';
                        card.textContent = `${s.builder_count}× → ${arrow} ${s.suggested_count}× ${s.card_name}`;
                        const detail = document.createElement('div');
                        detail.className = 'build-info-alt-detail';
                        const shareP = Math.round((s.plurality_share || 0) * 100);
                        const totN = (s.plurality_n || 0) + (s.naive_n || 0);
                        detail.textContent =
                            `${s.plurality_n}/${totN} Listen spielen ${s.suggested_count}× ` +
                            `(${shareP}%) · median Platz P.${Math.round(s.plurality_median)} ` +
                            `vs P.${Math.round(s.naive_median)} (Δ ${Math.round(s.placement_gap)} besser, p = ${s.p_value == null ? '–' : s.p_value.toFixed(4).replace('.', ',')}) · ` +
                            `Ø ${(s.weighted_avg || 0).toFixed(2)}`;
                        row.appendChild(card);
                        row.appendChild(detail);
                        altWrap.appendChild(row);
                    });

                modal.appendChild(altWrap);
            }

            /* "vom 2026-05-15" in einem deutschen Satz liest sich wie ein
           durchgereichter Datenbankwert, weil es einer ist. Die
           Oberflaeche spricht die Sprache des Lesers, auch bei Datumen.
           Englisch bleibt das ISO-Format stehen — dort ist es die
           uebliche Schreibweise fuer eine Versionsangabe. */
        function _ideenDatum(iso) {
            const s = String(iso || '').trim();
            const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(s);
            if (!m) return s || '?';
            const de = (typeof getLang === 'function' ? getLang() : 'de') === 'de';
            return de ? `${m[3]}.${m[2]}.${m[1]}` : s;
        }

        /* ── KARTENART UND ENERGIE IN DER SPRACHE DES LESERS ────
         *
         * BEFUND beim Ansehen des gerenderten Blocks am 06.09.2026:
         * "Crustle (Evolves from Dwebble · Grass)" stand mitten in
         * einem sonst durchgehend deutschen Absatz. Genau derselbe
         * Fehler wie am 30.08.2026 im Kartenfilter, wo die
         * Energietypen als einzige Liste englisch blieben — und
         * derselbe wie beim ISO-Datum eine Zeile weiter unten: ein
         * durchgereichter Datenbankwert, weil es einer ist.
         *
         * `card_type` ist KEINE saubere Aufzaehlung, sondern traegt
         * bei Entwicklungen den Namen der Vorstufe ("Evolves from
         * Dwebble"). Diese Angabe ist wertvoll — sie sagt dem Leser,
         * dass die Karte eine Vorstufe braucht — also wird sie NICHT
         * weggeworfen, sondern nur ihr Vorspann uebersetzt. Der
         * Pokemon-Name bleibt stehen, wie er auf der Karte steht.
         *
         * Was nicht erkannt wird, bleibt unveraendert stehen. Lieber
         * ein englischer Rest als eine erfundene Uebersetzung. */
        function _ideenArt(v) {
            const de = (typeof getLang === 'function' ? getLang() : 'de') === 'de';
            const teile = [];
            const art = String(v.art || '').trim();
            if (art) {
                const m = /^Evolves from\s+(.+)$/.exec(art);
                if (m) {
                    teile.push(t('buildInfo.techIdeenEntwickelt').replace('{name}', m[1]));
                } else if (art === 'Basic') {
                    teile.push(t('buildInfo.techIdeenBasis'));
                } else if (art === 'Basic Energy') {
                    teile.push(t('buildInfo.techIdeenBasisEnergie'));
                } else {
                    teile.push(art);
                }
            }
            const e = String(v.energie || '').trim();
            if (e) {
                /* Die Energietypen haben laengst deutsche Namen im
                   Wortschatz — sie stehen so auf den Karten. */
                const schluessel = 'cards.energy' + e;
                const wort = t(schluessel);
                teile.push((de && wort && wort !== schluessel) ? wort : e);
            }
            return teile.join(' · ');
        }

        /* ── WORAUF EINE IDEE BERUHT, STEHT AN DER IDEE ──────────
         *
         * ENTSCHEIDUNG DES BETREIBERS (07.09.2026), woertlich:
         * "Empfehlungen auf das begrenzen, was belegt ist, Rest offen
         * als 'keine Daten' anschreiben."
         *
         * GEMESSENE LAGE: jede Zeile dieses Blocks kommt aus einer
         * Paarung in data/card_capability_interactions.json — Version
         * 0.1 vom 15.05.2026, FUENF Paarungen. Die Paarung ist
         * benannt und nachschlagbar; die Karte selbst hat in diesem
         * Archetyp keine einzige Partie hinter sich. Beides gehoert
         * an die Zeile, und zwar sichtbar und nicht im Titel-Attribut:
         * was im Tooltip steht, liest auf dem Telefon niemand.
         *
         * `t()` mit Rueckfall, weil js/i18n.js in diesem Durchgang
         * einem anderen Arbeitsgang gehoert — dasselbe Muster wie bei
         * buildInfo.nearMissTitle ein Stueck weiter unten. */
        function _ideenText(key, de) {
            const v = (typeof t === 'function') ? t(key) : null;
            return (v && v !== key) ? v : de;
        }

        /* WAS HIER GERECHNET WIRD, DARF NICHT KONSTANT SEIN.
         *
         * BEFUND DER ABNAHME (07.09.2026): diese Funktion las `v.beleg`
         * ueberhaupt nicht. Mit `{karte:'X', beleg:'heuristik',
         * partien:358}` kam trotzdem "belegt · …" heraus, und ganz ohne
         * `beleg`-Feld ebenso. Richtig war die Ausgabe nur zufaellig,
         * weil js/tech-ideen.js heute ausnahmslos `beleg: 'paarung'`
         * setzt. Eine Kennzeichnung, die sich nicht aendern KANN, ist
         * keine Kennzeichnung, sondern eine Beschriftung — und beim
         * naechsten Vorschlag aus einer duenneren Quelle waere sie
         * eine falsche Angabe.
         *
         * Die drei Grade sind dieselben wie im Build-vs-Assistenten
         * (js/app-anti-tech.js), damit derselbe Sachverhalt an beiden
         * Stellen gleich heisst. */
        function _ideenBelegSatz(v, stand) {
            const grad = String((v && v.beleg) || '').trim();
            if (grad === 'nutzer') {
                return _ideenText('buildInfo.belegNutzer', 'vom Nutzer eingetragen')
                    + ' · '
                    + _ideenText('buildInfo.belegNutzerSatz', 'nicht an Matches gemessen');
            }
            if (grad !== 'paarung') {
                /* Die vorsichtige Richtung: wer keine benannte Paarung
                   mitbringt, wird nicht zum Beleg erklaert — auch dann
                   nicht, wenn eine Partienzahl danebensteht. Die Zahl
                   gehoert zum Matchup, nicht zur Karte. */
                return _ideenText('buildInfo.belegNein', 'unbelegt')
                    + ' · '
                    + _ideenText('buildInfo.belegHeuristik',
                        'aus dem Kartentext abgeleitet, nicht an Matches gemessen');
            }
            const st = stand || {};
            const quelle = String((v && v.quelleDatei) || 'data/card_capability_interactions.json')
                .replace(/^data\//, '');
            const teile = [_ideenText('buildInfo.belegJa', 'belegt')];
            teile.push(quelle + (st.version ? ' v' + st.version : ''));
            teile.push(_ideenText('buildInfo.belegStand', 'Stand') + ' ' + _ideenDatum(st.datum));
            const n = Number(v && v.partien) || 0;
            teile.push(n > 0
                ? _ideenText('buildInfo.belegPartien', 'Matchup aus {n} Matches').replace('{n}', String(n))
                : _ideenText('buildInfo.belegOhnePartien', 'Matchzahl des Matchups nicht bekannt'));
            return teile.join(' · ');
        }

        /* Die Klasse sagt dasselbe wie der Satz — sie war bis zum
           07.09.2026 fest auf "-ja" verdrahtet und haette eine
           unbelegte Zeile als belegt eingefaerbt. */
        function _ideenBelegKlasse(v) {
            const grad = String((v && v.beleg) || '').trim();
            if (grad === 'paarung') return 'build-info-beleg-ja';
            if (grad === 'nutzer')  return 'build-info-beleg-nutzer';
            return 'build-info-beleg-nein';
        }

        /* Zeichnet den Ideen-Block. Getrennt von der Dialogfunktion,
           weil er asynchron nachlädt und der Dialog schon steht. */
        async function _maleTechIdeen(wrap, report) {
            let erg = null, stand = null;
            try {
                stand = await window.TechIdeen.datenstand();
                erg = await window.TechIdeen.ideen({
                    archetyp: window.cityLeagueArchetypName ? window.cityLeagueArchetypName(report.archetype) : report.archetype,
                    eigeneKarten: (report.deck || []).map(c => ({
                        key: c.card_identifier || c.key || '',
                        name: c.name || c.card_name || ''
                    })),
                    lang: (typeof getLang === 'function' ? getLang() : 'de')
                });
            } catch (e) {
                devLog('[TechIdeen] nicht gerechnet:', e);
                return;
            }
            /* DIE LÜCKE ZUERST — sie gilt auch dann, wenn Ideen gefunden
               wurden.

               BEFUND (Agententeam B, 06.09.2026). Für Mega Excadrill
               zeigte der Baustein genau einen Gegner: Toucannon, 2,55 %
               des Feldes. Nicht gezeigt wurden Alakazam Dudunsparce
               (25,6 % auf 743 Partien), Slowking (37,3 %) und Dragapult
               Blaziken (38,7 %) — zusammen 17,1 % des Feldes. Der
               ehrliche Satz dafür existierte, wurde aber nur bei einem
               GANZ leeren Ergebnis gezeigt. Toucannon hat ihn
               unterdrückt: die Warnung verschwand genau dann, wenn sie
               gebraucht wurde. */
            const _ohne = (erg && Array.isArray(erg.ohneIdee)) ? erg.ohneIdee : [];
            const _maleLuecke = () => {
                /* Die Schranke bleibt, wie sie am 06.09.2026 gesetzt
                   wurde (bezeugt in test-spielersicht-luecken.js): ohne
                   bekannten Datenstand wird die Luecke NICHT behauptet.
                   Der Satz nennt Zahl und Datum der Paarungen — beides
                   ohne gelesene Regelbasis hinzuschreiben waere eine
                   erfundene Angabe, und die ist schlimmer als keine.
                   Neu ist am 07.09.2026 nur der Vorspann: die Lage
                   heisst beim Namen "keine Daten". */
                if (!_ohne.length || !stand || !stand.interaktionen) return;
                /* DIE QUOTEN IN DIESEM SATZ TRUGEN KEINEN NAMEN
                   (BEFUND W2, 08.09.2026). „Alakazam Dudunsparce
                   (25,0 %, 743 Partien)" — 25,0 % wovon? `g.quote` ist
                   `_zahl(z.win_rate)` aus js/tech-ideen.js, und die
                   Spalte win_rate kommt aus
                   data/limitless_online_decks_matchups.csv. Ueber alle
                   1.716 Zeilen dieser Datei gegen `record` gerechnet
                   trifft dort S/(S+N) auf 0,005 Punkte genau; die
                   beiden anderen Konventionen treffen sie nicht (siehe
                   tests/unit/test-w2-quellen-konventionen.js). Also
                   OHNE_UNENTSCHIEDEN.

                   Der Name steht EINMAL am Ende der Aufzaehlung statt
                   fuenfmal vor jeder Zahl, die Formel haengt als
                   Hinweis am Absatz. Beides kommt zur Laufzeit aus
                   js/win-rate-konvention.js; ohne das Modul bleibt der
                   Satz, wie er war — ein erfundener Name waere
                   schlimmer als keiner. */
                const _wkLuecke = (typeof window !== 'undefined')
                    ? window.WinRateKonvention : null;
                const _konvName = _wkLuecke ? _wkLuecke.kurz('mitUnentschieden') : '';
                const _konvHinweis = _wkLuecke ? _wkLuecke.hinweis('mitUnentschieden') : '';
                const liste = _ohne.slice(0, 5).map(g =>
                    t('buildInfo.techIdeenOhneEintrag')
                        .replace('{name}', g.name)
                        .replace('{wr}', zahlKomma((Number(g.quote) || 0)) + ' %')
                        .replace('{n}', String(Number(g.partien) || 0))
                ).join(', ');
                const p = document.createElement('p');
                p.className = 'build-info-alt-detail build-info-tech-luecke';
                const kopf = _ideenText('buildInfo.belegKeine', 'keine Daten') + ': ';
                p.textContent = kopf + t('buildInfo.techIdeenOhne')
                    .replace('{liste}', liste)
                    .replace('{n}', stand.interaktionen)
                    .replace('{datum}', _ideenDatum(stand.datum))
                    + (_konvName ? ' — ' + _konvName + '.' : '');
                if (_konvHinweis) p.title = _konvHinweis;
                wrap.appendChild(p);
            };

            if (!erg || !erg.gegner || !erg.gegner.length) {
                /* AUCH DAS LEERE ERGEBNIS BEKOMMT EINEN SATZ — aber nur,
                   wenn wir den Datenstand kennen. "Nichts gefunden" und
                   "nichts gesucht" sind zwei verschiedene Aussagen, und
                   die Regelbasis ist mit fünf Paarungen aus dem Mai so
                   dünn, dass der Unterschied zählt. */
                if (stand && stand.interaktionen) {
                    const p = document.createElement('p');
                    p.className = 'build-info-alt-detail';
                    p.textContent = t('buildInfo.techIdeenLeer')
                        .replace('{n}', stand.interaktionen)
                        .replace('{datum}', _ideenDatum(stand.datum));
                    wrap.appendChild(p);
                }
                return;
            }

            const h = document.createElement('h4');
            h.textContent = t('buildInfo.techIdeenTitel');
            wrap.appendChild(h);

            const intro = document.createElement('p');
            intro.className = 'build-info-alt-intro';
            intro.textContent = t('buildInfo.techIdeenIntro');
            wrap.appendChild(intro);

            erg.gegner.forEach(g => {
                const kopf = document.createElement('div');
                kopf.className = 'build-info-ideen-gegner';
                kopf.textContent = t('buildInfo.techIdeenGegner')
                    .replace('{deck}', g.name)
                    .replace('{quote}', String(Math.round(g.quote * 10) / 10).replace('.', ','))
                    .replace('{n}', String(g.partien));
                wrap.appendChild(kopf);

                /* ── EIN GRUND, EINMAL ────────────────────────────
                 *
                 * BEFUND beim Hinsehen am 06.09.2026, direkt nach dem
                 * Ausliefern: gegen Toucannon standen drei Zeilen
                 * untereinander, und alle drei sagten dasselbe —
                 * "Crustle ignoriert Pikachu exs Resolute Heart …",
                 * "Dudunsparce ex ignoriert Pikachu exs Resolute Heart
                 * …", "Iron Crown ex ignoriert Pikachu exs Resolute
                 * Heart …". Drei Karten, EINE Regel. Der Leser liest
                 * denselben Satz dreimal und haelt den Block fuer
                 * Fuellmaterial, obwohl der Inhalt richtig ist: es sind
                 * drei Traeger derselben Wirkung, und er soll sich
                 * einen aussuchen.
                 *
                 * Also: Karten nebeneinander, Grund darunter, einmal.
                 * Gruppiert wird an dem, was der Satz OHNE den
                 * fuehrenden Kartennamen sagt — das ist der Teil, der
                 * aus der Regel kommt und nicht aus dem Traeger.
                 * Beginnt ein Satz nicht mit dem Kartennamen (andere
                 * Regelform, andere Sprache), bleibt er ungekuerzt und
                 * die Karte steht fuer sich. Es wird nichts
                 * umformuliert und nichts weggelassen — nur nicht
                 * wiederholt. */
                const grosz = (x) => x ? x.charAt(0).toUpperCase() + x.slice(1) : x;
                const gruppen = [];
                g.vorschlaege.forEach(v => {
                    const satz = String(v.satz || '');
                    const rest = satz.startsWith(v.karte + ' ')
                        ? grosz(satz.slice(v.karte.length + 1))
                        : null;
                    const schluessel = (rest === null)
                        ? '\u0000einzeln:' + v.karte
                        : rest + '|' + v.sicherheit;
                    let gr = gruppen.find(x => x.schluessel === schluessel);
                    if (!gr) {
                        gr = { schluessel, grund: rest === null ? satz : rest,
                               sicherheit: v.sicherheit, karten: [] };
                        gruppen.push(gr);
                    }
                    gr.karten.push(v);
                });

                gruppen.forEach(gr => {
                    const row = document.createElement('div');
                    row.className = 'build-info-alt-row build-info-ideen-row';
                    const karte = document.createElement('div');
                    karte.className = 'build-info-alt-card';
                    /* EINE KARTE JE ZEILE. Nebeneinander mit Trennpunkt
                       gesetzt (erster Versuch, 06.09.2026) brach die
                       Zeile mitten in einer Klammer um — "Evolves from
                       Dunsparce ·" / "Colorless)". Drei Traeger sind
                       eine Liste, keine Aufzaehlung im Fliesstext.

                       Kartenart dazu, sonst liest sich "Crustle" wie
                       eine Tech-Karte und ist ein ganzer Angreifer. */
                    gr.karten.forEach(v => {
                        const zeile = document.createElement('div');
                        zeile.className = 'build-info-ideen-karte';
                        const art = _ideenArt(v);
                        zeile.textContent = v.karte + (art ? '  (' + art + ')' : '');
                        karte.appendChild(zeile);
                    });
                    const detail = document.createElement('div');
                    detail.className = 'build-info-alt-detail';
                    /* Der Satz kommt aus der Regelbasis und nennt beide
                       Karten. Dahinter die Sicherheit — sie ist die
                       einzige Zahlangabe, die hier hingehört, weil sie
                       eine Aussage ÜBER DIE ABLEITUNG ist und nicht
                       über die Karte. */
                    detail.textContent = gr.grund + ' · '
                        + t('buildInfo.techIdeenSicherheit' + (
                            gr.sicherheit === 'high' ? 'Hoch'
                          : gr.sicherheit === 'medium' ? 'Mittel' : 'Niedrig'));
                    /* Die Einordnung steht UNTER dem Grund, in eigener
                       Zeile — sie gehoert zur Empfehlung, nicht zum
                       Satz aus der Regelbasis. */
                    const beleg = document.createElement('div');
                    beleg.className = 'build-info-alt-detail build-info-beleg '
                        + _ideenBelegKlasse(gr.karten[0]);
                    beleg.textContent = _ideenBelegSatz(gr.karten[0], stand);
                    detail.appendChild(beleg);
                    row.appendChild(karte);
                    row.appendChild(detail);
                    wrap.appendChild(row);
                });
            });

            /* Und zum Schluss, was NICHT gefunden wurde. Unter den
               Ideen, nicht statt ihrer. */
            _maleLuecke();

            const fuss = document.createElement('p');
            fuss.className = 'build-info-alt-detail build-info-ideen-fuss';
            fuss.textContent = t('buildInfo.techIdeenFuss')
                .replace('{n}', String((stand && stand.interaktionen) || 0))
                .replace('{datum}', _ideenDatum(stand && stand.datum));
            wrap.appendChild(fuss);
        }

        /* KNAPP DANEBEN — die Karten, die es nicht mehr in die
               Tech-Slots geschafft haben. Diese Liste ist der ehrlichste
               Teil des Berichts: sie zeigt, wo der Bauer eine Entscheidung
               getroffen hat, die genauso gut anders haette ausfallen
               koennen. Nur die obersten fuenf, sonst liest sie niemand —
               darunter stehen ohnehin Karten mit Anteilen um 12 %. */
            const nearMisses = Array.isArray(report.near_misses) ? report.near_misses : [];
            const gleichFaelle = Array.isArray(report.gleichstaende) ? report.gleichstaende : [];
            if (nearMisses.length > 0) {
                const nmWrap = document.createElement('div');
                nmWrap.className = 'build-info-near-misses';
                const nmTitle = document.createElement('h4');
                const _nmT = t('buildInfo.nearMissTitle');
                nmTitle.textContent = (_nmT && _nmT !== 'buildInfo.nearMissTitle')
                    ? _nmT : 'Knapp nicht hineingepasst';
                nmWrap.appendChild(nmTitle);

                const nmIntro = document.createElement('p');
                nmIntro.className = 'build-info-alt-intro';
                const _nmI = t('buildInfo.nearMissIntro');
                nmIntro.textContent = (_nmI && _nmI !== 'buildInfo.nearMissIntro')
                    ? _nmI
                    : 'Diese Karten standen im Kandidatenfeld, die Tech-Slots waren aber voll. '
                    + 'Wer die Liste mit echten Decklisten vergleicht, findet hier die Abweichung — '
                    + 'und kann von Hand tauschen.';
                nmWrap.appendChild(nmIntro);

                nearMisses.slice(0, 5).forEach(k => {
                    const row = document.createElement('div');
                    row.className = 'build-info-alt-row build-info-near-miss-row';
                    const card = document.createElement('div');
                    card.className = 'build-info-alt-card';
                    card.textContent = `${k.wunschAnzahl}× ${k.name}`;
                    const detail = document.createElement('div');
                    detail.className = 'build-info-alt-detail';
                    const pct = Math.round((k.share || 0) * 100);
                    detail.textContent = `in ${pct} % der gewichteten Listen · ${k.grund || ''}`;
                    row.appendChild(card);
                    row.appendChild(detail);
                    nmWrap.appendChild(row);
                });

                // Gleichstand ausdruecklich benennen: wer hier draussen
                // steht, ist NICHT schlechter belegt als wer drin steht.
                gleichFaelle.slice(0, 2).forEach(f => {
                    const row = document.createElement('div');
                    row.className = 'build-info-alt-detail build-info-gleichstand';
                    row.textContent =
                        `Gleichstand bei ${Math.round((f.share || 0) * 100)} %: `
                        + `${(f.drin || []).join(', ')} kam hinein, `
                        + `${(f.raus || []).join(', ')} nicht — bei identischem Share `
                        + `entscheidet die Reihenfolge, nicht die Qualität. `
                        + `Diese Karten lohnt es, von Hand gegeneinander abzuwägen.`;
                    nmWrap.appendChild(row);
                });

                modal.appendChild(nmWrap);
            }

            /* ── ZWEITER BLOCK: IDEE, NICHT BELEG ────────────────────
             *
             * Betreiber am 05.09.2026: "naja wenn es nichts gibt dann
             * gibt es nichts aber vorschlagen kann man ja trotzdem
             * Karten weil vll kommt man ja so auf Ideen für eine Deck
             * Anpassung" — und auf die Rückfrage nach der Reichweite:
             * "Auch formatweit vorschlagen".
             *
             * Der Block darüber ("Knapp nicht hineingepasst") ist
             * BELEG: Karten, die andere in diesem Archetyp auf einem
             * Major gespielt haben, mit Anteil. Dieser hier ist IDEE:
             * Karten, die im Archetyp niemand spielt und für die es
             * folglich keinen Anteil gibt.
             *
             * Die Trennung ist der ganze Punkt, und sie wird an drei
             * Stellen gehalten:
             *   — eigene Überschrift, eigener Rahmen, eigene Farbe;
             *   — der Einleitungssatz sagt ausdrücklich "kein Beleg";
             *   — es steht KEINE Zahl an den Vorschlägen. Ein Anteil
             *     oder eine Siegquote daneben würde genau die
             *     Belegkraft vortäuschen, die fehlt.
             *
             * Nachgeladen wird das asynchron: der Dialog soll nicht auf
             * zwei CSV-Dateien und die Musterbibliothek warten. Kommt
             * nichts zurück, bleibt der Block weg — eine Überschrift
             * über einer leeren Liste ist schlimmer als kein Block. */
            if (window.TechIdeen && report && report.archetype) {
                const ideenWrap = document.createElement('div');
                ideenWrap.className = 'build-info-tech-ideen';
                modal.appendChild(ideenWrap);
                _maleTechIdeen(ideenWrap, report);
            }

            // Card reasoning list — one row per card, badges explain
            // which layer(s) contributed.
            //
            // B1 (07.09.2026): welche Skala die Spalte "score" traegt,
            // haengt am Baupfad und stand bis heute nur in der Konsole.
            // Sie wird hier EINMAL bestimmt und steht danach an jeder
            // Zahl (als Nenner) und einmal als Satz unter der Liste.
            const _skala = _buildScoreSkala(report);
            const list = document.createElement('div');
            list.className = 'build-info-cards';
            const cards = report.cards.slice().sort((a, b) =>
                (b.consistency_score || 0) - (a.consistency_score || 0) ||
                a.card_name.localeCompare(b.card_name)
            );
            cards.forEach(c => {
                const row = document.createElement('div');
                row.className = 'build-info-card-row';
                const left = document.createElement('div');
                left.className = 'build-info-card-name';
                left.textContent = `${c.addCount}× ${c.card_name}`;
                const mid = document.createElement('div');
                mid.className = 'build-info-card-badges';
                const addBadge = (txt, cls) => {
                    if (!txt) return;
                    const b = document.createElement('span');
                    b.className = `build-info-badge ${cls || ''}`.trim();
                    b.textContent = txt;
                    mid.appendChild(b);
                };
                addBadge(`${c.share_percent}% share`, 'neutral');
                if (c.meta_share > 0) addBadge(`meta ${Math.round(c.meta_share)}%`, 'meta');
                // Time-decay shift badge: weighted_share - baseline share.
                // Only shown when the swing is >5pp so the modal isn't
                // cluttered by ±2% noise.
                const shift = parseFloat(c.weighted_share_shift || 0);
                if (Number.isFinite(shift) && Math.abs(shift) > 5) {
                    const arrow = shift > 0 ? '↑' : '↓';
                    addBadge(`recency:${arrow}${Math.abs(Math.round(shift))}%`, shift > 0 ? 'rec-up' : 'rec-down');
                }
                if (c.latest_major_anchored) addBadge('Major staple', 'major');
                if (c.latest_major_absent) addBadge('Major-absent', 'major-absent');
                if (Array.isArray(c.tech_counter_for) && c.tech_counter_for.length > 0) {
                    addBadge(`counters: ${c.tech_counter_for.join(', ')}`, 'tech');
                }
                // ACE-SPEC-conditional avg shift badge — surfaces when the
                // build re-priced this card because the chosen ACE-SPEC
                // implies a different count (e.g. Cynthia + Neo Upper →
                // 4 Fighting; Cynthia + Unfair Stamp → 5 Fighting).
                if (c.ace_spec_conditional_shift != null && c.ace_spec_conditional_base != null) {
                    const arrow = c.ace_spec_conditional_shift > 0 ? '↑' : '↓';
                    addBadge(`ACE-cond:${arrow}${c.ace_spec_conditional_base.toFixed(2)}→${c.ace_spec_conditional_avg.toFixed(2)}`, c.ace_spec_conditional_shift > 0 ? 'rec-up' : 'rec-down');
                }
                // Function-tier badge — surfaces whether the build
                // treated this card as CORE consistency, MID role, or
                // TECH (match-up-dependent). Helps the user see at a
                // glance why a 1× supporter made it in (or didn't).
                if (c.card_function && c.card_function !== 'unknown') {
                    const tier = c.card_function_tier || 'MID';
                    const tierClass = tier === 'CORE' ? 'rec-up' : (tier === 'TECH' ? 'major-absent' : 'neutral');
                    addBadge(`fn:${c.card_function}`, tierClass);
                }
                const right = document.createElement('div');
                right.className = 'build-info-card-score';
                /* B1: die Zahl traegt ihren Nenner. Ohne ihn stehen 0-100
                   und 0-120 unter demselben Wort (siehe
                   _buildScoreSkalaSatz). */
                right.textContent = `score ${c.consistency_score}/${_skala.max}`;
                row.appendChild(left);
                row.appendChild(mid);
                row.appendChild(right);
                list.appendChild(row);
            });
            modal.appendChild(list);

            // B1: der Satz zur Skala, direkt unter den Zahlen, die er
            // erklaert. Eigener Absatz, damit er nicht in der Legende
            // untergeht.
            const skalaNote = document.createElement('p');
            skalaNote.className = 'build-info-notes build-info-score-scale';
            skalaNote.textContent = _buildScoreSkalaSatz(report);
            modal.appendChild(skalaNote);

            // Notes — short legend so the badges aren't cryptic
            const notes = document.createElement('p');
            notes.className = 'build-info-notes';
            notes.textContent = t('buildInfo.notes') ||
                'Cards are picked from the archetype\'s actual data. "Major staple" = present in the most recent Major; "counters" = boosted because the deck already runs a counter to a currently-active meta threat. Nothing is auto-injected — only existing cards are re-prioritised.';
            modal.appendChild(notes);

            // Buttons
            const btnRow = document.createElement('div');
            btnRow.className = 'modal-btn-row';
            const closeBtn = document.createElement('button');
            closeBtn.textContent = t('btn.close') || 'Close';
            closeBtn.className = 'modal-btn-ok';
            const bauZu = () => {
                overlay.remove();
                if (window.HintergrundSperre) window.HintergrundSperre.freigeben('bau-erklaerung');
            };
            closeBtn.onclick = bauZu;
            btnRow.appendChild(closeBtn);
            modal.appendChild(btnRow);

            overlay.onclick = e => { if (e.target === overlay) bauZu(); };
            document.addEventListener('keydown', function escListener(e) {
                if (e.key === 'Escape') {
                    bauZu();
                    document.removeEventListener('keydown', escListener);
                }
            });

            overlay.appendChild(modal);
            document.body.appendChild(overlay);
            if (window.HintergrundSperre) window.HintergrundSperre.sperren('bau-erklaerung');
        }


        // Toggle the enlarged card image between its standard art and the official
        // Play! Pokémon Prize Pack (stamped) print. Purely visual — swaps the <img>
        // src and flips the button label. No collection/deck/version-state changes.
        function togglePrizePackPrint(btn) {
            try {
                if (!btn) return;
                const overlay = document.getElementById('fullCardOverlay') || document.getElementById('singleCardModal');
                const img = overlay?.querySelector('img') || document.getElementById('singleCardImage');
                if (!img) return;
                const toPps = btn.dataset.state !== 'pps';
                const url = toPps ? btn.dataset.pps : btn.dataset.normal;
                if (!url) return;
                img.src = url;
                btn.dataset.state = toPps ? 'pps' : 'normal';
                btn.classList.toggle('active', toPps);
                const label = btn.querySelector('.sc-action-label');
                if (label) label.textContent = toPps ? t('action.prizePackBack') : t('action.prizePack');
            } catch (e) { /* non-fatal cosmetic toggle */ }
        }
        window.togglePrizePackPrint = togglePrizePackPrint;

        function showSingleCard(imageUrl, cardName, cardData = null) {
            const overlay = document.getElementById('fullCardOverlay') || document.getElementById('singleCardModal');
            const img = overlay?.querySelector('img') || document.getElementById('singleCardImage');
            const title = document.getElementById('singleCardTitle');

            if (!overlay || !img) return;

            const parseIdentityFromInput = () => {
                let inferredSet = '';
                let inferredNumber = '';

                const nameMatch = String(cardName || '').match(/\(([A-Z0-9]+)\s+([A-Z0-9]+)\)$/);
                if (nameMatch) {
                    inferredSet = nameMatch[1];
                    inferredNumber = nameMatch[2];
                }

                if (!inferredSet || !inferredNumber) {
                    const proxyMatch = String(imageUrl || '').match(/pokemonproxies\.com\/images\/([a-z0-9]+)\/([^/.]+)\.png/i);
                    if (proxyMatch) {
                        inferredSet = inferredSet || proxyMatch[1].toUpperCase();
                        inferredNumber = inferredNumber || proxyMatch[2];
                    }
                }

                if (!inferredSet || !inferredNumber) {
                    const limitlessMatch = String(imageUrl || '').match(/\/(M[34])\/\1_0*([A-Z0-9]+)_/i);
                    if (limitlessMatch) {
                        inferredSet = inferredSet || limitlessMatch[1].toUpperCase();
                        inferredNumber = inferredNumber || limitlessMatch[2];
                    }
                }

                return { inferredSet, inferredNumber };
            };

            const { inferredSet, inferredNumber } = parseIdentityFromInput();
            const normalizedCardData = (cardData && typeof cardData === 'object')
                ? cardData
                : {
                    card_name: String(cardName || '').replace(/\s*\([A-Z0-9]+\s+[A-Z0-9]+\)$/, ''),
                    image_url: imageUrl,
                    set_code: inferredSet,
                    set_number: inferredNumber
                };

            const resolvedImage = getBestCardImage(normalizedCardData) || imageUrl;

            img.src = resolvedImage;
            img.alt = cardName;
            img.onerror = function() {
                handleCardImageError(img, inferredSet || normalizedCardData.set_code || '', inferredNumber || normalizedCardData.set_number || '');
            };
            if (title) {
                title.textContent = cardName;
            }

            // Limitless link in zoom modal
            const modalContent = overlay.querySelector('.single-card-modal-content');
            // Remove previous action panel
            const existingPanel = overlay.querySelector('#singleCardActionsPanel');
            if (existingPanel) existingPanel.remove();
            const existingLimitlessBtn = overlay.querySelector('#singleCardLimitlessBtn');
            if (existingLimitlessBtn) existingLimitlessBtn.remove();

            const resolvedSet = inferredSet || normalizedCardData.set_code || '';
            const resolvedNum = inferredNumber || normalizedCardData.set_number || '';
            const resolvedName = String(cardName || '').replace(/\s*\([A-Z0-9]+\s+[A-Z0-9]+\)$/, '');
            const cardId = `${resolvedName}|${resolvedSet}|${resolvedNum}`;

            if (modalContent) {
                const panel = document.createElement('div');
                panel.id = 'singleCardActionsPanel';
                panel.className = 'single-card-actions-panel';
                panel.onclick = function(e) { e.stopPropagation(); };

                const isW = window.userWishlist && window.userWishlist.has(cardId);
                const isOwned = window.userCollection && window.userCollection.has(cardId);
                const ownedCount = window.userCollectionCounts ? (window.userCollectionCounts.get(cardId) || 0) : 0;
                const safeCardId = cardId.replace(/'/g, "\\'");
                const safeCardName = resolvedName.replace(/'/g, "\\'");

                // Resolve the Cardmarket URL for this card so the "Open Cardmarket"
                // button actually opens a page. Prefer a url carried on the card
                // object, otherwise look it up in the price index (same set/number
                // normalisation the deck/meta card buttons use: padded + stripped).
                let scCardmarketUrl = (normalizedCardData && normalizedCardData.cardmarket_url) || '';
                if (!scCardmarketUrl && resolvedSet && resolvedNum && window.cardsBySetNumberMap) {
                    const setNorm = String(resolvedSet).trim().toUpperCase();
                    const numPadded = String(resolvedNum).trim();
                    const numStripped = numPadded.replace(/^0+/, '') || '0';
                    const priceCard = window.cardsBySetNumberMap[`${setNorm}-${numStripped}`]
                                   || window.cardsBySetNumberMap[`${setNorm}-${numPadded}`]
                                   || window.cardsBySetNumberMap[`${resolvedSet}-${numStripped}`]
                                   || window.cardsBySetNumberMap[`${resolvedSet}-${numPadded}`]
                                   || null;
                    if (priceCard) scCardmarketUrl = priceCard.cardmarket_url || '';
                }
                const scCardmarketUrlEscaped = String(scCardmarketUrl).replace(/'/g, "\\'");

                // Official Play! Pokémon Prize Pack (stamped) print — offered as a
                // selectable international print. Keyed by the card's original
                // set+number (stripped number, matching the card index). EN image
                // preferred (tournament/Limitless context); DE as fallback. Purely
                // visual: toggles the displayed image, no deck/collection impact.
                let ppsImgUrl = '';
                if (window.prizePackImagesIndex && resolvedSet && resolvedNum) {
                    const _ppsNum = String(resolvedNum).replace(/^0+/, '') || '0';
                    const _ppsEntry = window.prizePackImagesIndex[`${String(resolvedSet).toUpperCase()}-${_ppsNum}`];
                    if (_ppsEntry) ppsImgUrl = _ppsEntry.en || _ppsEntry.de || '';
                }

                let btns = '';
                // Wishlist
                btns += `<button class="sc-action-btn sc-action-wishlist${isW ? ' active' : ''}" onclick="toggleWishlist('${safeCardId}'); setTimeout(()=>{const p=document.getElementById('singleCardActionsPanel'); if(p){const b=p.querySelector('.sc-action-wishlist'); const w=window.userWishlist&&window.userWishlist.has('${safeCardId}'); b.classList.toggle('active',w); b.querySelector('.sc-action-icon').textContent=w?'♥':'♡'; b.querySelector('.sc-action-label').textContent=w?t('action.wishlistActive'):t('action.wishlist'); if(window.scAktionenBenennen)window.scAktionenBenennen(p);}},200);">
                    <span class="sc-action-icon">${isW ? '♥' : '♡'}</span>
                    <span class="sc-action-label">${isW ? t('action.wishlistActive') : t('action.wishlist')}</span>
                </button>`;
                // Collection +
                // FE-97: mit Archetyp-Box oeffnet der Knopf das Sammlungsfenster (alle Prints, alle Varianten, Zahlenfeld).
                if (window.ArchetypBox && typeof window.ArchetypBox.sammlungOeffnen === 'function' && resolvedSet && resolvedNum) {
                    const _sammelN = window.ArchetypBox.sammlungsZahl(resolvedSet, resolvedNum);
                    btns += `<button class="sc-action-btn sc-action-collect" onclick="ArchetypBox.sammlungOeffnen('${escapeHtmlAttr(escapeJsStr(String(resolvedSet)))}','${escapeHtmlAttr(escapeJsStr(String(resolvedNum)))}','${safeCardName}')">
                    <span class="sc-action-icon">✎</span>
                    <span class="sc-action-label">${escapeHtml(t('action.sammlungBearbeiten').replace('{n}', _sammelN))}</span>
                </button>`;
                } else {
                btns += `<button class="sc-action-btn sc-action-collect" onclick="if(typeof toggleCollection==='function')toggleCollection('${safeCardId}')">
                    <span class="sc-action-icon">+</span>
                    <span class="sc-action-label">${t('action.collection')}${ownedCount ? ' (' + ownedCount + 'x)' : ''}</span>
                </button>`;
                }
                // Rarity / Print
                btns += `<button class="sc-action-btn sc-action-rarity" onclick="if(typeof openRaritySwitcher==='function')openRaritySwitcher('${safeCardName}','${safeCardName} (${resolvedSet} ${resolvedNum})')">
                    <span class="sc-action-icon">★</span>
                    <span class="sc-action-label">${t('action.otherPrint')}</span>
                </button>`;
                // Prize Pack stamped print (selectable international print) — only
                // shown for the ~225 cards that have an official Play! Pokémon
                // Prize Pack image. Toggles the enlarged image; no other effect.
                if (ppsImgUrl) {
                    btns += `<button class="sc-action-btn sc-action-prizepack" data-normal="${escapeHtmlAttr(resolvedImage)}" data-pps="${escapeHtmlAttr(ppsImgUrl)}" data-state="normal" onclick="togglePrizePackPrint(this)">
                        <span class="sc-action-icon">◈</span>
                        <span class="sc-action-label">${t('action.prizePack')}</span>
                    </button>`;
                }
                // Limitless
                if (resolvedSet && resolvedNum) {
                    btns += `<a class="sc-action-btn sc-action-limitless" href="https://limitlesstcg.com/cards/${encodeURIComponent(resolvedSet)}/${encodeURIComponent(resolvedNum)}" target="_blank" rel="noopener noreferrer">
                        <span class="sc-action-icon">L</span>
                        <span class="sc-action-label">${t('action.openLimitless')}</span>
                    </a>`;
                }
                // Proxy
                btns += `<button class="sc-action-btn sc-action-proxy" onclick="if(typeof addCardToProxy==='function')addCardToProxy('${safeCardName}','${resolvedSet}','${resolvedNum}',1)">
                    <span class="sc-action-icon">P</span>
                    <span class="sc-action-label">${t('action.printProxy')}</span>
                </button>`;
                // Cardmarket — enlarged view opens the standard product page (plain,
                // no seller/language pre-filter) so the cheapest overall offer shows,
                // regardless of card origin/language.
                btns += `<button class="sc-action-btn sc-action-market" onclick="if(typeof openCardmarket==='function')openCardmarket('${scCardmarketUrlEscaped}','${safeCardName}', true)">
                    <span class="sc-action-icon">€</span>
                    <span class="sc-action-label">${t('action.cardmarket')}</span>
                </button>`;

                panel.innerHTML = btns;
                if (typeof window.scAktionenBenennen === 'function') window.scAktionenBenennen(panel);
                modalContent.appendChild(panel);
                // UI-94: in der Kartendatenbank zeigt das Kartendetail, in welchen Decks die Karte steckt.
                const _alt = overlay.querySelector('.karten-gespielt-in');
                if (_alt) _alt.remove();
                const _aktiv = document.querySelector('.tab-content.active');
                if (_aktiv && _aktiv.id === 'cards' && typeof window.kartenGespieltInHtml === 'function') {
                    const _html = window.kartenGespieltInHtml(resolvedName);
                    if (_html) panel.insertAdjacentHTML('afterend', _html);
                }
            }

            if (window.HintergrundSperre) window.HintergrundSperre.sperren('einzelkarte');

            // Cancel any pending hide-timeout from a previous close
            if (overlay._hideTimeout) {
                clearTimeout(overlay._hideTimeout);
                overlay._hideTimeout = null;
            }
            overlay._closing = false;

            overlay.style.removeProperty('display');
            overlay.classList.remove('d-none');
            // Force reflow before adding animation class
            overlay.classList.add('active');
            overlay.classList.add('show');
            void overlay.offsetWidth;
            img.classList.add('active');

            if (window._singleCardOverlayClickHandler) {
                overlay.removeEventListener('click', window._singleCardOverlayClickHandler);
            }
            window._singleCardOverlayClickHandler = function(e) {
                if (e.target === overlay) hideSingleCard();
            };
            overlay.addEventListener('click', window._singleCardOverlayClickHandler);
            img.onclick = function(e) { e.stopPropagation(); };

            // Escape-Taste schließt das Modal
            if (window._singleCardEscHandler) {
                document.removeEventListener('keydown', window._singleCardEscHandler);
            }
            window._singleCardEscHandler = (e) => {
                if (e.key === 'Escape') {
                    hideSingleCard();
                    document.removeEventListener('keydown', window._singleCardEscHandler);
                    window._singleCardEscHandler = null;
                }
            };
            document.addEventListener('keydown', window._singleCardEscHandler);
        }

        function hideSingleCard() {
            const overlay = document.getElementById('fullCardOverlay') || document.getElementById('singleCardModal');
            if (!overlay) return;
            // Re-entrancy guard: prevent double-close from duplicate handlers
            if (overlay._closing) return;
            overlay._closing = true;

            const img = overlay.querySelector('img') || document.getElementById('singleCardImage');
            overlay.classList.remove('active');
            overlay.classList.remove('show');
            if (img) {
                img.classList.remove('active');
            }

            if (window._singleCardOverlayClickHandler) {
                overlay.removeEventListener('click', window._singleCardOverlayClickHandler);
                window._singleCardOverlayClickHandler = null;
            }

            if (window.HintergrundSperre) window.HintergrundSperre.freigeben('einzelkarte');

            if (window._singleCardEscHandler) {
                document.removeEventListener('keydown', window._singleCardEscHandler);
                window._singleCardEscHandler = null;
            }

            // CSS uses display:none !important on :not(.active):not(.show),
            // so removing those classes already hides the modal instantly.
            // Clean up inline display and d-none for consistency.
            overlay.style.removeProperty('display');
            overlay.classList.remove('d-flex');
            overlay.classList.add('d-none');

            // Allow reopen after brief delay
            if (overlay._hideTimeout) clearTimeout(overlay._hideTimeout);
            overlay._hideTimeout = setTimeout(() => {
                overlay._hideTimeout = null;
                overlay._closing = false;
            }, 100);
        }

        // Backward compatibility for existing inline handlers.
        function closeSingleCard() {
            hideSingleCard();
        }

        // Sicherungsnetz gegen eine haengende Sperre: steht die Sperre noch,
        // obwohl das Einzelkarten-Fenster gar nicht sichtbar ist, wird sie
        // geloest. Frueher wurde dafuer `body.style.overflow` geprueft — das
        // war der Griff, der auf dieser Seite nie gewirkt hat (siehe
        // js/hintergrund-sperre.js). Seit die Sperre den Body auf
        // `position: fixed` legt, ist ein Haenger nicht mehr harmlos: die
        // Seite waere dann gar nicht mehr zu bewegen. Also wird jetzt der
        // echte Sperrhalter geprueft.
        if (!window.__overflowSafetyBound) {
            setInterval(() => {
                const s = window.HintergrundSperre;
                if (!s || s.halter().indexOf('einzelkarte') < 0) return;
                const singleModal = document.getElementById('singleCardModal') || document.getElementById('fullCardOverlay');
                const isVisible = singleModal && (singleModal.classList.contains('active') || singleModal.classList.contains('show'));
                if (!isVisible) {
                    s.freigeben('einzelkarte');
                }
            }, 2000);
            window.__overflowSafetyBound = true;
        }

        // One-shot bulk rarity swap: walks the active deck and replaces
        // each card's print with the highest- OR lowest-rarity print
        // available in the global card database. Drives the "↑ Max
        // Rarity" / "↓ Low Rarity" toggle in the deck-builder action
        // row — replaces the old Low / Max regenerate buttons that
        // nobody used. Counts and the deck-order array are preserved:
        // if a deck has 2× Poké Pad (SVI 042) + 2× Poké Pad (PAF 187),
        // they collapse to 4× Poké Pad on whichever print wins.
        //
        // `direction` is either 'max' (highest-rank print) or 'min'
        // (lowest-rank print). The two public wrappers below preserve
        // the legacy one-way entrypoints used elsewhere.
        function _swapDeckRarity(source, direction) {
            const dir = direction === 'min' ? 'min' : 'max';
            let deck, orderKey, saveFn;
            if (source === 'cityLeague') {
                deck = window.cityLeagueDeck;
                orderKey = 'cityLeagueDeckOrder';
                saveFn = typeof saveCityLeagueDeck === 'function' ? saveCityLeagueDeck : null;
            } else if (source === 'currentMeta') {
                deck = window.currentMetaDeck;
                orderKey = 'currentMetaDeckOrder';
                saveFn = typeof saveCurrentMetaDeck === 'function' ? saveCurrentMetaDeck : null;
            } else if (source === 'pastMeta') {
                deck = window.pastMetaDeck;
                orderKey = 'pastMetaDeckOrder';
                saveFn = typeof savePastMetaDeck === 'function' ? savePastMetaDeck : null;
            } else {
                return 0;
            }
            if (!deck || Object.keys(deck).filter(k => deck[k] > 0).length === 0) {
                if (typeof showToast === 'function') showToast(t('deck.noCardsToAdd'), 'warning');
                return 0;
            }
            if (!window.allCardsDatabase || !window.allCardsDatabase.length) {
                if (typeof showToast === 'function') showToast(t('cards.notLoadedYet') || t('toast.cardsNotLoaded'), 'warning');
                return 0;
            }

            const rank = typeof getRarityRank === 'function' ? getRarityRank : (() => 0);
            const norm = typeof normalizeCardName === 'function' ? normalizeCardName : (s => String(s || '').toLowerCase().trim());

            const newDeck = {};
            const order = Array.isArray(window[orderKey]) ? window[orderKey].slice() : Object.keys(deck);
            const newOrder = [];
            let swaps = 0;

            const seenInOrder = new Set();
            const pushKey = (key, count) => {
                if (!key || count <= 0) return;
                newDeck[key] = (newDeck[key] || 0) + count;
                if (!seenInOrder.has(key)) {
                    newOrder.push(key);
                    seenInOrder.add(key);
                }
            };

            const keys = order.length ? order : Object.keys(deck);
            const allKeys = new Set(keys);
            Object.keys(deck).forEach(k => allKeys.add(k));

            allKeys.forEach(key => {
                const count = deck[key] || 0;
                if (count <= 0) return;
                const m = String(key).match(/^(.+?)\s*\(([A-Z0-9-]+)\s+([A-Z0-9-]+)\)$/);
                if (!m) { pushKey(key, count); return; }
                const cardName = m[1];
                const currentSet = m[2];
                const currentNumber = m[3];
                const wantedName = norm(cardName);

                // Name-only match collapses 16 different Yveltal prints (different attacks) into one pool; international_prints lists true reprints across sets.
                const sourceCard = (window.allCardsDatabase || []).find(c =>
                    c && c.set && String(c.set).toUpperCase() === String(currentSet).toUpperCase() &&
                    String(c.number).toUpperCase() === String(currentNumber).toUpperCase()
                );
                const intlRaw = (sourceCard && sourceCard.international_prints) || '';
                const intlSet = new Set(String(intlRaw).split(',').map(s => s.trim()).filter(Boolean).map(s => s.toUpperCase()));
                intlSet.add(`${String(currentSet).toUpperCase()}-${String(currentNumber).toUpperCase()}`);

                const prints = (window.allCardsDatabase || []).filter(c => {
                    if (!c || !c.type || !String(c.type).trim()) return false;
                    if (!c.set || !c.number) return false;
                    const id = `${String(c.set).toUpperCase()}-${String(c.number).toUpperCase()}`;
                    if (!intlSet.has(id)) return false;
                    return norm(c.name || '') === wantedName || norm(c.name_en || '') === wantedName;
                });
                if (!prints.length) { pushKey(key, count); return; }

                // Pick the print the user actually wants. Three-tier
                // comparator so the result is deterministic and matches
                // the button label literally:
                //   1. Effective rarity — Max picks the highest, Low
                //      the lowest. The default getRarityRank chart
                //      places Promo (3) below plain Rare (4), but in
                //      practice Promos out of dedicated promo sets
                //      (MEP, SVP, SP, SMP, …) are stamped-foil reprints
                //      and are the premium collectible version of the
                //      card. Lunatone case: ASC 105 Rare + MEG 74 Rare
                //      + MEP 4 Promo — Max should pick MEP 4. We bump
                //      the rank of those Promos above Rare so the
                //      collector hierarchy lines up.
                //   2. Set release date — among same-rank prints, Max
                //      AND Low both prefer the newer set so the
                //      printed card looks current at the table. This
                //      is the fix for "low rarity should be the latest
                //      print": Poké Pad PFL 042 (2026-01) wins over
                //      PAR 042 (2023-11) when both are Common.
                //   3. Price — final tiebreaker among prints in the
                //      same set with identical rank. Max picks the
                //      pricier (likely reverse-holo / special), Low
                //      picks the cheapest.
                const PROMO_SET_CODES = new Set([
                    'MEP', 'SVP', 'SP', 'SMP', 'XYP', 'BWP', 'HSP', 'DPP', 'NP', 'WP',
                ]);
                // Promo Premium tier — sits between Triple Rare (9)
                // and Art Rare (10) so it beats plain Rare (4) and
                // every common/uncommon, but stays below the modern
                // alt-art tier where the truly premium prints live.
                const PROMO_PREMIUM_RANK = 10;
                const effectiveRank = (c) => {
                    const base   = rank(c && c.rarity);
                    const code   = String(c && c.set || '').toUpperCase();
                    const isPromo = String(c && c.rarity || '').toLowerCase() === 'promo';
                    if (isPromo && PROMO_SET_CODES.has(code)) {
                        return Math.max(base, PROMO_PREMIUM_RANK);
                    }
                    return base;
                };
                const priceVal = (c) => {
                    const raw = c && c.eur_price;
                    if (!raw) return null;
                    const n = parseFloat(String(raw).replace(/[^0-9,.\-]/g, '').replace(',', '.'));
                    return isFinite(n) && n > 0 ? n : null;
                };
                const releaseTs = (c) => {
                    const code = String(c && c.set || '').toUpperCase();
                    const map = (typeof window !== 'undefined' && window.SET_RELEASE_DATES) || {};
                    const iso = map[code] || map.DEFAULT || '2000-01-01';
                    const t  = Date.parse(iso);
                    return isFinite(t) ? t : 0;
                };
                const isBetter = (cand, current) => {
                    // 1. Effective rarity rank — direction-aware.
                    const cr = effectiveRank(cand);
                    const br = effectiveRank(current);
                    if (cr !== br) {
                        return dir === 'max' ? cr > br : cr < br;
                    }
                    // 2. Set release date — newer wins regardless of
                    //    direction; both Max and Low want a current print.
                    const ct = releaseTs(cand);
                    const bt = releaseTs(current);
                    if (ct !== bt) return ct > bt;

                    // 3. Price — direction-aware.
                    const cp = priceVal(cand);
                    const bp = priceVal(current);
                    if (cp != null && bp != null && cp !== bp) {
                        return dir === 'max' ? cp > bp : cp < bp;
                    }
                    // Same set + same rank + same/missing price: prefer
                    // the one that has a price at all (signals a real,
                    // traded print rather than a data-gap entry).
                    return cp != null && bp == null;
                };
                let best = prints[0];
                for (let i = 1; i < prints.length; i++) {
                    if (isBetter(prints[i], best)) best = prints[i];
                }
                const bestSet = String(best.set || '').toUpperCase();
                const bestNum = String(best.number || '').toUpperCase();
                if (bestSet === String(currentSet).toUpperCase() && bestNum === String(currentNumber).toUpperCase()) {
                    pushKey(key, count);
                    return;
                }
                const newKey = `${cardName} (${bestSet} ${bestNum})`;
                pushKey(newKey, count);
                swaps++;
            });

            if (source === 'cityLeague') window.cityLeagueDeck = newDeck;
            else if (source === 'currentMeta') window.currentMetaDeck = newDeck;
            else if (source === 'pastMeta') window.pastMetaDeck = newDeck;
            window[orderKey] = newOrder;

            if (saveFn) { try { saveFn(); } catch (_e) { /* swallow — re-render still happens */ } }
            if (typeof updateDeckDisplay === 'function') updateDeckDisplay(source);

            if (typeof showToast === 'function') {
                if (swaps === 0) {
                    const noneKey = dir === 'max' ? 'deck.upgradeRarityNone' : 'deck.downgradeRarityNone';
                    const noneFallback = dir === 'max' ? 'All cards already at highest rarity.' : 'All cards already at lowest rarity.';
                    const tpl = t(noneKey);
                    showToast(tpl && tpl !== noneKey ? tpl : noneFallback, 'info');
                } else {
                    // Separate singular / plural keys so each language can
                    // pluralise naturally (EN: card → cards, DE: Karte →
                    // Karten) without a one-letter suffix hack.
                    const base = dir === 'max' ? 'deck.upgradeRarity' : 'deck.downgradeRarity';
                    const key = base + (swaps === 1 ? '1' : 'N');
                    const fallback = dir === 'max'
                        ? (swaps === 1 ? '1 card upgraded to max rarity.' : '{n} cards upgraded to max rarity.')
                        : (swaps === 1 ? '1 card reverted to low rarity.' : '{n} cards reverted to low rarity.');
                    const tpl = t(key);
                    const msg = (tpl && tpl !== key ? tpl : fallback).replace('{n}', swaps);
                    showToast(msg, 'success');
                }
            }
            return swaps;
        }

        function upgradeDeckToMaxRarity(source) { return _swapDeckRarity(source, 'max'); }
        function downgradeDeckToLowRarity(source) { return _swapDeckRarity(source, 'min'); }

        // Stateful toggle for the "↑ Max Rarity" / "↓ Low Rarity"
        // button in the deck-builder action row. Reads `data-mode`
        // off the button to know which direction the NEXT click
        // should swap, flips it post-swap, and re-labels via the
        // i18n keys above. data-mode="max" means the next click
        // upgrades; data-mode="min" means the next click downgrades.
        // A fresh deck always starts at low rarity, so HTML sets
        // data-mode="max" initially.
        function toggleDeckRarity(source, buttonEl) {
            const direction = (buttonEl && buttonEl.dataset && buttonEl.dataset.mode === 'min') ? 'min' : 'max';
            _swapDeckRarity(source, direction);
            if (buttonEl) {
                const next = direction === 'max' ? 'min' : 'max';
                buttonEl.dataset.mode = next;
                const labelKey = next === 'max' ? 'deck.upgradeRarity' : 'deck.downgradeRarity';
                const titleKey = next === 'max' ? 'deck.upgradeRarityTitle' : 'deck.downgradeRarityTitle';
                const labelFallback = next === 'max' ? '↑ Max Rarity' : '↓ Low Rarity';
                const titleFallback = next === 'max'
                    ? 'Swap every card in the current deck to its highest-rarity print'
                    : 'Swap every card in the current deck back to its lowest-rarity print';
                const labelTpl = t(labelKey);
                const titleTpl = t(titleKey);
                buttonEl.textContent = labelTpl && labelTpl !== labelKey ? labelTpl : labelFallback;
                buttonEl.setAttribute('title', titleTpl && titleTpl !== titleKey ? titleTpl : titleFallback);
                buttonEl.setAttribute('data-i18n', labelKey);
                buttonEl.setAttribute('data-i18n-title', titleKey);
            }
        }

        // Reset a deck-rarity toggle button back to its "next click
        // upgrades" baseline. Called after Auto-Generate so the label
        // tracks the freshly-built (low-rarity) deck.
        function resetDeckRarityToggle(source) {
            try {
                const btn = document.querySelector('button[data-rarity-toggle="' + source + '"]');
                if (!btn) return;
                btn.dataset.mode = 'max';
                const labelTpl = t('deck.upgradeRarity');
                const titleTpl = t('deck.upgradeRarityTitle');
                btn.textContent = labelTpl && labelTpl !== 'deck.upgradeRarity' ? labelTpl : '↑ Max Rarity';
                btn.setAttribute('title', titleTpl && titleTpl !== 'deck.upgradeRarityTitle' ? titleTpl : 'Swap every card in the current deck to its highest-rarity print');
                btn.setAttribute('data-i18n', 'deck.upgradeRarity');
                btn.setAttribute('data-i18n-title', 'deck.upgradeRarityTitle');
            } catch (_e) { /* swallow — toggle is cosmetic */ }
        }

        window.upgradeDeckToMaxRarity = upgradeDeckToMaxRarity;
        window.downgradeDeckToLowRarity = downgradeDeckToLowRarity;
        window.toggleDeckRarity = toggleDeckRarity;
        window.resetDeckRarityToggle = resetDeckRarityToggle;

        function autoComplete(source, rarityMode) {
            if (source !== 'cityLeague' && source !== 'currentMeta' && source !== 'pastMeta') return;
            
            // Set global rarity preference based on button clicked
            if (rarityMode) {
                globalRarityPreference = rarityMode;
            }
            
            let cardsKey, cards;
            if (source === 'cityLeague') {
                cardsKey = 'currentCityLeagueDeckCards';
                cards = window[cardsKey];
            } else if (source === 'currentMeta') {
                cardsKey = 'currentCurrentMetaDeckCards';
                cards = window[cardsKey];
            } else if (source === 'pastMeta') {
                cards = pastMetaCurrentCards; // Use the currently selected deck cards
            }
            // FE-58: nur die Vorlieben dieses Archetyps leeren, damit der
            // gewaehlte Modus (min/max) greift — nie den ganzen Speicher.
            _seltenheitFuerGenerierenLeeren(cards);
            
            if (!cards || cards.length === 0) {
                showToast(t('deck.noCardsToAdd'), 'warning');
                return;
            }
            
            devLog('[autoComplete] Starting autoComplete for', source);
            devLog('[autoComplete] Total available cards:', cards.length);
            
            // ===================================================================
            // CRITICAL FIX: Always clear deck when generating
            // This ensures we build a fresh deck from scratch, not add to existing
            // ===================================================================
            devLog('[autoComplete] Clearing existing deck to build fresh...');
            if (source === 'cityLeague') {
                window.cityLeagueDeck = {};
                window.cityLeagueDeckOrder = [];
                saveCityLeagueDeck();
            } else if (source === 'currentMeta') {
                window.currentMetaDeck = {};
                window.currentMetaDeckOrder = [];
                saveCurrentMetaDeck();
            } else if (source === 'pastMeta') {
                window.pastMetaDeck = {};
                window.pastMetaDeckOrder = [];
                savePastMetaDeck();
            }
            
            // Get current archetype (for saving later)
            let currentArchetype;
            if (source === 'cityLeague') {
                currentArchetype = window.currentCityLeagueArchetype;
            } else if (source === 'currentMeta') {
                currentArchetype = window.currentMetaArchetype;
            } else if (source === 'pastMeta') {
                currentArchetype = window.pastMetaCurrentArchetype;
            }
            devLog('[autoComplete] Building deck for archetype:', currentArchetype);
            
            // Get deck reference and initialize card counter
            let deck;
            if (source === 'cityLeague') {
                deck = window.cityLeagueDeck;
            } else if (source === 'currentMeta') {
                deck = window.currentMetaDeck;
            } else if (source === 'pastMeta') {
                deck = window.pastMetaDeck;
            }
            let currentTotal = 0; // Start from 0 since we just cleared the deck
            
            // Step 1: Aggregate cards by card_name (sum deck_count across all tournaments)
            const uniqueCards = {};
            for (const card of cards) {
                // FE-119: je Karte, nicht je Name — sonst fallen Glumanda PAF 7 und OBF 26 zusammen.
                const cardName = (typeof kartenZeilenSchluessel === 'function' && kartenZeilenSchluessel(card)) || card.card_name;
                
                if (!uniqueCards[cardName]) {
                    uniqueCards[cardName] = {
                        ...card,
                        deck_count: parseInt(card.deck_count || 0),
                        total_count: parseFloat(card.total_count || 0),
                        max_count: parseInt(card.max_count || 0)
                    };
                } else {
                    uniqueCards[cardName].deck_count += parseInt(card.deck_count || 0);
                    uniqueCards[cardName].total_count += parseFloat(card.total_count || 0);
                    uniqueCards[cardName].max_count = Math.max(
                        parseInt(uniqueCards[cardName].max_count || 0),
                        parseInt(card.max_count || 0)
                    );
                }
            }
            
            const resolvedTotalDecks = resolveBuilderTotalDecks(source, currentArchetype, cards, uniqueCards);

            // Recalculate percentage_in_archetype for each card based on aggregated deck_count
            // Cap total_count at legal maximum (Ace Spec/Radiant = 1, Basic Energy = 59, else = 4)
            for (const cardName in uniqueCards) {
                const card = uniqueCards[cardName];
                const legalMaxCopies = getLegalMaxCopies(card.card_name, card);
                card.total_count = Math.min(card.total_count, card.deck_count * legalMaxCopies);
                const deckCount = card.deck_count;
                const percentage = Math.min(100, Math.max(0, (deckCount / resolvedTotalDecks) * 100));
                card.total_decks_in_archetype = resolvedTotalDecks;
                card.percentage_in_archetype = percentage.toFixed(2).replace('.', ',');
            }
            
            // ===================================================================
            // COMBINED VARIANTS: Group by strict base name, merge set prints,
            // and use mathematically correct recommendedCount.
            // ===================================================================
            const variantGroups = {};
            for (const cardName in uniqueCards) {
                const baseName = getStrictBaseCardName(uniqueCards[cardName].card_name);
                if (!variantGroups[baseName]) variantGroups[baseName] = [];
                variantGroups[baseName].push(uniqueCards[cardName]);
            }

            const mergedUniqueCards = {};
            for (const baseName in variantGroups) {
                const group = variantGroups[baseName];
                if (group.length === 1) {
                    // Single print — keep as-is
                    mergedUniqueCards[baseName] = group[0];
                } else {
                    // Multiple prints — merge via Combined Variant Stats
                    const stats = calculateCombinedVariantStats(group, resolvedTotalDecks);
                    // Pick the variant with the highest deck_count as representative
                    const bestVariant = group.reduce((best, v) =>
                        (parseFloat(v.deck_count || 0) > parseFloat(best.deck_count || 0)) ? v : best, group[0]);
                    mergedUniqueCards[baseName] = {
                        ...bestVariant,
                        card_name: stats.baseName || bestVariant.card_name,
                        percentage_in_archetype: stats.combinedShare.toFixed(2).replace('.', ','),
                        sharePercent: stats.combinedShare,
                        avgCountWhenUsed: stats.combinedAvgWhenUsed,
                        _recommendedCount: stats.recommendedCount,
                        _legalMax: stats.legalMax,
                        _isMerged: group.length > 1,
                        _drucke: group   // FE-119: die Menge wird beim Einlegen auf die Karten verteilt
                    };
                    devLog(`[autoComplete][CombinedVariants] Merged ${group.length} prints of "${baseName}" → share=${stats.combinedShare}%, avg=${stats.combinedAvgWhenUsed}, rec=${stats.recommendedCount}`);
                }
            }
            
            let deckCards = Object.values(mergedUniqueCards);
            devLog('[autoComplete] After aggregation:', deckCards.length, 'unique cards');
            
            // Debug: Log all card types to understand structure
            const typeSet = new Set();
            deckCards.forEach(card => {
                const type = card.type || card.card_type || '';
                typeSet.add(type);
            });
            devLog('[autoComplete] Card types found:', Array.from(typeSet));
            
            // Step 2: Sort by percentage (descending)
            deckCards.sort((a, b) => {
                const percentageA = parseLocaleNumber(a.percentage_in_archetype || '0', 0);
                const percentageB = parseLocaleNumber(b.percentage_in_archetype || '0', 0);
                return percentageB - percentageA;
            });
            
            let cardsToAdd = [];
            const addedNames = new Set(Object.keys(deck).filter(name => deck[name] > 0));
            
            // ===================================================================
            // CRITICAL: Step 3 - Add Ace Spec FIRST (highest percentage, max 1x)
            // ===================================================================
            // Find all Ace Spec cards and sort by percentage
            const aceSpecCards = deckCards.filter(card => isAceSpec(card));
            aceSpecCards.sort((a, b) => {
                const percentageA = parseLocaleNumber(a.percentage_in_archetype || '0', 0);
                const percentageB = parseLocaleNumber(b.percentage_in_archetype || '0', 0);
                return percentageB - percentageA; // Sort descending by percentage
            });
            
            // Add the MOST USED Ace Spec (highest percentage) - exactly 1 copy
            let bestAceSpec = null;
            if (aceSpecCards.length > 0) {
                bestAceSpec = aceSpecCards[0]; // First one = highest percentage
                const acePercentage = parseLocaleNumber(bestAceSpec.percentage_in_archetype || '0', 0);
                devLog('[autoComplete] ACE SPEC SELECTED:', bestAceSpec.card_name, `(${acePercentage}%)`);
                
                if (!addedNames.has(bestAceSpec.card_name)) {
                    cardsToAdd.push({ ...bestAceSpec, addCount: 1 });
                    addedNames.add(bestAceSpec.card_name);
                    currentTotal += 1;
                    devLog('[autoComplete] Added Ace Spec (1x):', bestAceSpec.card_name);
                } else {
                    devLog('[autoComplete] Ace Spec already in deck:', bestAceSpec.card_name);
                }
            } else {
                devLog('[autoComplete] WARNING: No Ace Spec found in deck list!');
            }
            
            
            // ===================================================================
            // Step 4: Add remaining cards from 100% downwards until deck is full
            // ===================================================================
            devLog('[autoComplete] Building deck from highest percentage downwards...');
            
            let radiantAdded = false; // Deck-wide: max 1 Radiant Pokémon total
            
            // Cards are already sorted by percentage (descending) from Step 2
            for (const card of deckCards) {
                if (currentTotal >= 60) {
                    devLog('[autoComplete] Deck complete (60 cards) - stopping');
                    break;
                }
                const cardName = card.card_name;
                if (addedNames.has(cardName)) continue;
                if (isAceSpec(card)) { devLog('[autoComplete] Skipping Ace Spec (already added):', cardName); continue; }
                if (isRadiantPokemon(cardName)) { if (radiantAdded) { devLog('[autoComplete] Skipping Radiant (deck already has one):', cardName); continue; } radiantAdded = true; }
                const percentage = parseLocaleNumber(card.percentage_in_archetype || '0', 0);
                // --- LARGEST REMAINDER METHOD ---
                let addCount;
                let exactAvg = 0;
                if (card._recommendedCount != null) {
                    addCount = card._recommendedCount;
                    exactAvg = card.avgCountWhenUsed || card._recommendedCount;
                } else {
                    const totalCount = parseFloat(card.total_count) || 0;
                    const decksWithCard = parseFloat(card.deck_count || card.deck_inclusion_count) || 0;
                    const avgCountFromRow = parseLocaleNumber(card.average_count || card.avg_count || '', 0);
                    const avgWhenUsed = Number.isFinite(avgCountFromRow) && avgCountFromRow > 0 ? avgCountFromRow : (decksWithCard > 0 ? (totalCount / decksWithCard) : 1);
                    exactAvg = avgWhenUsed;
                    addCount = Math.round(avgWhenUsed);
                }
                const legalMax = card._legalMax || getLegalMaxCopies(cardName, card);
                if (!isBasicEnergy(cardName)) {
                    addCount = Math.max(1, Math.min(addCount, legalMax));
                } else {
                    addCount = Math.max(1, addCount);
                }
                addCount = Math.min(addCount, 60 - currentTotal);
                if (addCount > 0) {
                    cardsToAdd.push({ ...card, addCount: addCount, exactAvg: exactAvg });
                    addedNames.add(cardName);
                    currentTotal += addCount;
                }
            }
            // --- FEHLENDE KARTEN INTELLIGENT AUFFÜLLEN ---
            // ===================================================================
            // FIX: FALLBACK - Deck auf exakt 60 Karten auffüllen
            // ===================================================================
            if (currentTotal < 60) {
                devLog(`[autoComplete] Deck has only ${currentTotal} cards. Filling up to 60...`);
                // 1. Priorität: Largest Remainder (Nachkommastelle) für Trainer/Pokémon
                cardsToAdd.sort((a, b) => {
                    const remA = (a.exactAvg || 0) % 1;
                    const remB = (b.exactAvg || 0) % 1;
                    return remB - remA;
                });
                for (let i = 0; i < cardsToAdd.length && currentTotal < 60; i++) {
                    const cardToAdd = cardsToAdd[i];
                    const legalMax = cardToAdd._legalMax || getLegalMaxCopies(cardToAdd.card_name, cardToAdd);
                    if (cardToAdd.addCount < legalMax || isBasicEnergy(cardToAdd.card_name)) {
                        cardToAdd.addCount++;
                        currentTotal++;
                    }
                }
                // 2. absolute Notfall-Priorität: Basis-Energie reindrücken
                if (currentTotal < 60) {
                    const topBasicEnergy = deckCards.find(c => {
                        const typeStr = String(c.type || c.card_type || '').toLowerCase();
                        const nameStr = String(c.card_name || '').toLowerCase();
                        return typeStr.includes('basis-energie') || typeStr === 'basic energy' || nameStr.includes('energy');
                    });
                    if (topBasicEnergy) {
                        const spaceLeft = 60 - currentTotal;
                        const existing = cardsToAdd.find(c => c.card_name === topBasicEnergy.card_name);
                        if (existing) {
                            existing.addCount += spaceLeft;
                        } else {
                            cardsToAdd.push({ ...topBasicEnergy, addCount: spaceLeft });
                            addedNames.add(topBasicEnergy.card_name);
                        }
                        currentTotal += spaceLeft;
                        devLog(`[autoComplete] Fallback: Added ${spaceLeft}x ${topBasicEnergy.card_name} to reach 60`);
                    }
                }
            }
            // --- ENDE FIX ---
            
            
            devLog('[autoComplete] Total cards to add:', currentTotal, 'in', cardsToAdd.length, 'unique entries');
            
            // Show summary grouped by type
            let summary = `${t('deck.autoCompleteHeader')} ${currentTotal} ${t('deck.cards')}:\n\n`;
            let pokemon = [], trainer = [], energy = [];
            
            cardsToAdd.forEach(card => {
                const cardType = card.type || card.card_type || '';
                const category = getCardTypeCategory(cardType);
                const line = `${card.addCount}x ${card.card_name}`;
                
                if (category === 'Pokemon') pokemon.push(line);
                else if (category === 'Basic Energy' || category === 'Special Energy') energy.push(line);
                else trainer.push(line);
            });
            
            if (pokemon.length > 0) summary += `${t('deck.pokemon')}\n${pokemon.join('\n')}\n\n`;
            if (trainer.length > 0) summary += `${t('deck.trainer')}\n${trainer.join('\n')}\n\n`;
            if (energy.length > 0) summary += `${t('deck.energy')}\n${energy.join('\n')}`;
            
            devLog('[autoComplete] Summary:', summary);
            {
                // Add all cards to deck using PREFERRED versions (newest low-rarity)
                // FE-119: eine zusammengefasste Namensgruppe (Glumanda PAF 7 + OBF 26 …) wird
                // nach ihrem Gewicht auf die einzelnen Karten verteilt.
                cardsToAdd = cardsToAdd.flatMap(card => druckeAufteilen(card, card.addCount)
                    .map(x => ({ ...x.card, addCount: x.n })));
                cardsToAdd.forEach(card => {
                    // CRITICAL: Get preferred version for this card to match Grid View display
                    const originalSetCode = card.set_code || '';
                    const originalSetNumber = card.set_number || '';
                    const preferredVersion = getPreferredVersionForCard(card.card_name, originalSetCode, originalSetNumber);
                    
                    let setCode, setNumber;
                    if (preferredVersion) {
                        setCode = preferredVersion.set;
                        setNumber = preferredVersion.number;
                        devLog(`[autoComplete] Using PREFERRED version for ${card.card_name}: ${setCode} ${setNumber} (${preferredVersion.rarity})`);
                    } else {
                        // Fallback to original if no preferred version found
                        setCode = originalSetCode;
                        setNumber = originalSetNumber;
                        devLog(`[autoComplete] No preferred version for ${card.card_name}, using original: ${setCode} ${setNumber}`);
                    }
                    
                    // PERFORMANCE: Use batch add (no display updates per card)
                    for (let i = 0; i < card.addCount; i++) {
                        addCardToDeckBatch(source, card.card_name, setCode, setNumber);
                    }
                });

                const normalizedTotal = normalizeGeneratedDeckTo60(source, cardsToAdd, deckCards);
                devLog(`[autoComplete] Final normalized deck size: ${normalizedTotal}`);
                devLog('[autoComplete] Deck completed with rarity mode:', globalRarityPreference);
                
                // Save deck to localStorage
                if (source === 'cityLeague') {
                    saveCityLeagueDeck();
                } else if (source === 'currentMeta') {
                    saveCurrentMetaDeck();
                } else if (source === 'pastMeta') {
                    savePastMetaDeck();
                }
                
                // PERFORMANCE: Update display ONCE at the end (not 60 times!)
                scheduleDeckDisplayUpdate(source);
                if (typeof resetDeckRarityToggle === 'function') resetDeckRarityToggle(source);
            }
        }

        /**
         * Auto-Complete with Max Consistency Algorithm
         * Based on Justin Basil's Professional Deck Building Guide:
         * - Deck Skeleton: 20 Pokemon, 30 Trainer, 10 Energy (+-3 deviation normal)
         * - Opening Hand Probabilities: 4x = 40%, 3x = 32%, 2x = 22%, 1x = 12%
         * - Consistency Score = (Share %) * (Avg Count) * (Reliability Factor) * (Meta Relevance Factor)
         * - Meta Relevance: Cards with high meta-share are prioritized (tech cards against meta)
         * - Smart Copy Counts based on usage patterns and probability math
         */
        
        // Helper: Get meta share for a card (if meta analysis is loaded)
        function getMetaShareForCard(cardName, source) {
            const metaData = source === 'cityLeague' ? metaCardData.cityLeague : 
                           source === 'currentMeta' ? metaCardData.currentMeta : null;
            
            if (!metaData || metaData.length === 0) return 0;
            
            const metaCard = metaData.find(c => c.card_name === cardName);
            return metaCard ? metaCard.metaShare : 0;
        }

        function resolveBuilderTotalDecks(source, currentArchetype, rawCards, uniqueCards) {
            const explicitTotals = (rawCards || [])
                .map(card => parseInt(card.total_decks_in_archetype || card.total_decks || 0, 10))
                .filter(value => Number.isFinite(value) && value > 0);

            const inferredDeckCount = Object.values(uniqueCards || {}).reduce((maxValue, card) => {
                const deckCount = parseInt(card.deck_count || card.deck_inclusion_count || 0, 10) || 0;
                return Math.max(maxValue, deckCount);
            }, 0);

            const cityLeagueFallback = source === 'cityLeague'
                ? getCityLeagueDeckCountFallback(currentArchetype)
                : 0;

            return Math.max(1, cityLeagueFallback, inferredDeckCount, ...explicitTotals);
        }

        // W3 Phase 0 — Online tournament attendance signal.
        //
        // Each row carries `total_players` (parsed upstream from the
        // "Nth of TOTAL" text in the per-deck history row — free signal,
        // no extra HTTP fetch). Phase 0 only PLUMBS the field through;
        // Phase 1 consumes it as a per-bucket attendance weight
        // (≥ threshold → 0.8, < threshold → 0.2) so small online events
        // still contribute (rogue-deck detection) but with reduced
        // influence.
        //
        // Threshold is settable via window so tests / dev can override.
        // Reference: docs/audit/deck-builder-consistency/08-w3-refactor-plan.md
        if (typeof window.ONLINE_ATTENDANCE_TIER_THRESHOLD === 'undefined') {
            window.ONLINE_ATTENDANCE_TIER_THRESHOLD = 250;
        }
        function _onlineAttendanceWeight(totalPlayers) {
            const threshold = Number(window.ONLINE_ATTENDANCE_TIER_THRESHOLD) || 250;
            const tp = parseInt(totalPlayers, 10) || 0;
            // 0 = unknown (pre-Phase-0 scrapes) → treated as small, the
            // conservative-low bucket. Once the scraper re-runs and
            // populates total_players, real values dominate.
            return tp >= threshold ? 0.8 : 0.2;
        }
        if (typeof window !== 'undefined') {
            window._onlineAttendanceWeight = _onlineAttendanceWeight;
        }

        // Lazy-load Limitless dated tournament rows (per-tournament breakdown
        // of the same Online events that current_meta_card_data.csv aggregates
        // by `meta` bucket). Cached on window after first call.  Used by the
        // currentMeta recency-scoring path: aggregate rows have no dates, so
        // the recency block can only produce signal once we feed in this
        // per-tournament source.
        async function loadOnlineTournamentDatedRows() {
            if (Array.isArray(window.onlineTournamentDatedRows)) {
                return window.onlineTournamentDatedRows;
            }
            if (window._onlineTournamentDatedPromise) {
                return await window._onlineTournamentDatedPromise;
            }
            window._onlineTournamentDatedPromise = (async () => {
                try {
                    const rows = await loadCSV('online_tournament_dated_cards.csv');
                    // Phase 0 — load all rows, no drop-filter. Attendance
                    // weighting is applied at the per-bucket aggregation
                    // step in Phase 1 (so small online events still
                    // contribute to rogue-deck detection at reduced
                    // weight, instead of being silently excluded).
                    window.onlineTournamentDatedRows = Array.isArray(rows) ? rows : [];
                } catch (e) {
                    devLog('[OnlineTournamentDated] Could not load dated CSV:', e);
                    window.onlineTournamentDatedRows = [];
                }
                return window.onlineTournamentDatedRows;
            })();
            return await window._onlineTournamentDatedPromise;
        }

        // Smooth time-decay weight for tournament age (days since today).
        // Replaces the binary 14-day cutoff.
        //   0–7d   = 1.0   (last 7 days carry full weight — Regional-Day-0
        //                   should dominate for one cycle)
        //   7–21d  = linear 1.0 → 0.4   (Online players adapting their lists)
        //   21–42d = linear 0.4 → 0.1   (3-week relevance horizon)
        //   > 42d  = 0.05               (background residue, not 0 so very
        //                                old archetypes still emit fallback
        //                                signal instead of producing NaN)
        function _recencyWeight(ageDays) {
            if (!Number.isFinite(ageDays) || ageDays < 0) return 1.0;
            if (ageDays <= 7) return 1.0;
            if (ageDays <= 21) return 1.0 - ((ageDays - 7) / 14) * 0.6;
            if (ageDays <= 42) return 0.4 - ((ageDays - 21) / 21) * 0.3;
            return 0.05;
        }
        if (typeof window !== 'undefined') window._recencyWeight = _recencyWeight;

        // ────────────────────────────────────────────────────────────
        // CARD FUNCTION CLASSIFIER — turns the raw text rules from
        // pokemon_card_effects.json into a small set of consistency-
        // relevant function tags so the builder can tell a 4× search
        // item ("structurally important", same role every game) apart
        // from a 1× damage-buff supporter ("tech sprinkle", only useful
        // in specific match-ups). Without this, Black Belt's Training
        // ("attacks do 40 more damage to opponent's ex Pokémon") and
        // Poké Pad ("search your deck for a Pokémon") look identical
        // to the score-based gate — both are Supporter/Item-level
        // cards with similar archetype share — and the build can pick
        // a 1-of tech over a 4th copy of a core search engine.
        //
        // Function tiers used downstream:
        //   CORE  — core-draw, search-pokemon, search-energy,
        //           search-trainer, draw, pokemon-engine.
        //           These are the deck's consistency layer; LRM and
        //           Stage 2 favour them.
        //   MID   — pivot, gust, energy-recovery, attacker, stadium,
        //           energy. Default; no priority adjustment.
        //   TECH  — damage-buff, healing, defense-tool, disruption.
        //           Match-up-dependent. Stage 2 raises the threshold
        //           and LRM lowers their effective remainder so a
        //           consistency-leaning build emerges.
        //
        // Pure helper: no DOM, no network. Takes a card object plus an
        // optional effects record (the value out of
        // pokemon_card_effects.json keyed by `SET|number`) and returns
        // one of the function tags above (or 'unknown' when there is
        // genuinely nothing to go on).
        // ────────────────────────────────────────────────────────────
        function _classifyCardFunction(card, effects) {
            const cardType = String(
                (card && (card.type || card.card_type))
                || (effects && effects.card_type)
                || ''
            ).toLowerCase();

            // Energy first — covers basic + special; most reliable signal.
            if (/\b(basic|special)\s*energy\b/.test(cardType)) return 'energy';
            if (cardType.includes('basis-energie')) return 'energy';

            // Stadium next.
            if (cardType.includes('stadium')) return 'stadium';

            // Pull effect text from rules (Trainers) or abilities + attacks
            // (Pokémon). Concatenate so a single regex pass can hit any.
            const rulesText = (effects && Array.isArray(effects.rules))
                ? effects.rules.join(' ').toLowerCase() : '';
            const abilitiesText = (effects && Array.isArray(effects.abilities))
                ? effects.abilities.map(a => `${a.name || ''} ${a.text || ''}`).join(' ').toLowerCase()
                : '';

            // Pokémon — classify by ABILITY text (the consistency-relevant
            // surface). Drakloak ("Recon Directive — look at top 2"),
            // Dudunsparce ("Run Away Draw"), Fezandipiti ex ("Flip the
            // Script"), Meowth ex ("Last-Ditch Catch"), Noctowl all
            // surface here as 'pokemon-engine'. Plain attackers fall
            // through to 'attacker'.
            if (cardType.includes('basic') || cardType.includes('stage 1') || cardType.includes('stage 2') || cardType.includes('evolves from')) {
                if (/\b(draw \d+|draw cards|until you have \d+ cards|search your deck|put.*into your hand|look at the top)\b/.test(abilitiesText)) {
                    return 'pokemon-engine';
                }
                return 'attacker';
            }

            // Trainer (Item / Supporter / Tool) — read the rules text.
            const text = rulesText;

            // Tools. Damage-boost tools (Maximum Belt, Choice Band) are
            // TECH. Defense tools (Hero's Cape, Lillie's Sunny Smile,
            // Cynthia's Power Weight) get +HP / can't be KO'd → TECH
            // (defense-tool). Mobility tools (Air Balloon — retreat
            // reduction) are MID — they're structural movement aids,
            // not match-up sprinkles.
            if (cardType.includes('tool')) {
                if (/\b\d+\s*more\s*damage\b/.test(text) || /damage to your opponent's active pok/.test(text) || /damage from this pok[eé]mon/.test(text)) {
                    return 'damage-buff';
                }
                // Retreat-cost reduction → mobility tool (Air Balloon,
                // Float Stone). Treat as 'pivot' so LRM weights it
                // alongside Switch / Switch Cart instead of as TECH.
                if (/retreat cost.*(?:less|\bis\b)\s*\[?\s*c\s*\]?\s*\[?\s*c\s*\]?/.test(text) || /no retreat cost/.test(text)) {
                    return 'pivot';
                }
                // Defense tools — both "+N HP" (Hero's Cape, Power
                // Weight) and "HP +N" wording, plus the OHKO-block
                // and damage-reduction families.
                if (/\+\s*\d+\s*hp\b/.test(text) || /\bhp\b[^.]{0,40}\+\s*\d+/.test(text)
                    || /can't be knocked out/.test(text) || /prevent.*knocked/.test(text)
                    || /reduce.*damage/.test(text) || /takes\s*\d+\s*less\s*damage/.test(text)) {
                    return 'defense-tool';
                }
                return 'tech';
            }

            // Search items / supporters. Order matters: check
            // "search ... pok[eé]mon" first so the broader branch
            // doesn't catch energy-only searches. Fighting Gong
            // ("search a Basic [F] Energy OR a Basic [F] Pokémon")
            // hits the pokemon branch; that's the right tier
            // (broader strategic role).
            if (/search your deck for[^.]*pok[eé]mon/.test(text)) return 'search-pokemon';
            // Energy search: only check the "search ... energy" clause,
            // not the whole text. Crispin reads "Search your deck for
            // ... 2 Basic Energy cards ... Attach the other to 1 of
            // your Pokémon" — the second clause mentions Pokémon for
            // ATTACH context, not search context. Restrict the
            // pokemon-exclusion to just the search clause itself.
            const energySearchMatch = text.match(/search your deck for[^.]*energy[^.]*/);
            if (energySearchMatch && !/pok[eé]mon/.test(energySearchMatch[0])) return 'search-energy';
            // Supporter search — "search your deck for ... Supporter",
            // OR Pokégear-style "look at the top N cards of your deck.
            // You may reveal a Supporter card".
            if (/search your deck for[^.]*supporter/.test(text)) return 'search-trainer';
            if (/look at the top \d+ cards.*supporter card/.test(text)) return 'search-trainer';

            // Energy recovery (basic energy from discard → attach).
            if (/\b(attach|put|move).*basic.*energy.*(?:discard|to)\b/.test(text)) return 'energy-recovery';
            if (/take a (basic )?energy.*from your discard/.test(text)) return 'energy-recovery';

            // Pivot vs Gust — the same "switch" verb but on different
            // sides of the table.
            if (/switch.*opponent['']s benched/.test(text) || /switch.*opponent['']s active.*with.*opponent['']s/.test(text)) return 'gust';
            if (/switch your active/.test(text)) return 'pivot';

            // Healing — both numeric ("heal 30 damage") and the
            // "heal all damage from..." pattern (Wally's Compassion,
            // Super Potion).
            if (/\bheal \d+ damage\b/.test(text)) return 'healing';
            if (/heal all damage/.test(text)) return 'healing';

            // Damage buff supporters (Black Belt's Training, Premium
            // Power Pro, Calamitous Wasteland). Must come BEFORE the
            // disruption check — Black Belt's Training mentions "ex
            // Pokémon" but isn't disruption.
            if (/\b\d+\s*more\s*damage\b/.test(text) || /attacks.*do additional .*\d+ damage/.test(text) || /\d+ more damage to your opponent's active pok/.test(text)) {
                return 'damage-buff';
            }

            // Core draw — the Lillie's Determination / Iono / Roxanne
            // mould (shuffle hand into deck, then draw N).
            if (/shuffle your hand.*into your deck.*draw/.test(text)) return 'core-draw';

            // Disruption — opponent hand reset / deck shuffle.
            if (/each player shuffles? their hand into their deck/.test(text)) return 'disruption';
            if (/your opponent shuffles? their hand/.test(text)) return 'disruption';
            if (/(?:put|reveal).*opponent['']s.*deck/.test(text)) return 'disruption';

            // Generic draw (Pokégear-style "search for a Supporter" is
            // already caught above; this is the residual "draw N").
            if (/\bdraw \d+ cards?\b/.test(text) || /\bdraw cards until\b/.test(text)) return 'draw';

            return 'unknown';
        }
        if (typeof window !== 'undefined') window._classifyCardFunction = _classifyCardFunction;

        // Map card-function tags to a tier (CORE / MID / TECH) the
        // builder uses for Stage-2 gating + LRM remainder weighting.
        const _CARD_FUNCTION_TIERS = {
            'core-draw': 'CORE',
            'search-pokemon': 'CORE',
            'search-energy': 'CORE',
            'search-trainer': 'CORE',
            'draw': 'CORE',
            'pokemon-engine': 'CORE',
            'pivot': 'MID',
            'gust': 'MID',
            'energy-recovery': 'MID',
            'attacker': 'MID',
            'stadium': 'MID',
            'energy': 'MID',
            'damage-buff': 'TECH',
            'healing': 'TECH',
            'defense-tool': 'TECH',
            'disruption': 'TECH',
            'tech': 'TECH',
            'unknown': 'MID',
        };
        function _functionTier(fn) {
            return _CARD_FUNCTION_TIERS[fn] || 'MID';
        }
        if (typeof window !== 'undefined') {
            window._CARD_FUNCTION_TIERS = _CARD_FUNCTION_TIERS;
            window._functionTier = _functionTier;
        }

        // Energy multiplier — how many "Energy attachments" a single
        // copy of the card provides when attached. Most basic and
        // special energies provide 1 (multiplier 1). A few "double"
        // energies provide 2 (multiplier 2):
        //   - Neo Upper Energy (TEF 162): "provides only 2 Energy at a
        //     time" when attached to a Stage 2 Pokémon.
        //   - Legacy Energy (PFL 86): "provides 2 [C] Energy".
        //   - Double Turbo Energy (BRS 151): "provides 2 [C] Energy"
        //     (legality-dependent).
        //
        // The deck-card-count of energies stays the same (1 card per
        // copy) — but the doctrine-relevant "effective energy supply"
        // is 2× for double-energy cards. Energy Floor enforcement
        // uses the multiplier to compute the right per-card contribution
        // when checking whether a deck has enough effective energy.
        function _energyProvides(card, effects) {
            if (!effects) return 1;
            const rules = (Array.isArray(effects.rules) ? effects.rules.join(' ') : '').toLowerCase();
            // "provides 2 Energy" / "provides only 2 Energy" / "provides
            // 2 [C] Energy" — all match the same intent.
            if (/provides[^.]*?\b2\s*(?:\[\s*[a-z]\s*\])?\s*energy/.test(rules)) return 2;
            if (/provides[^.]*?\b3\s*(?:\[\s*[a-z]\s*\])?\s*energy/.test(rules)) return 3;
            return 1;
        }
        if (typeof window !== 'undefined') window._energyProvides = _energyProvides;

        // ────────────────────────────────────────────────────────────
        // CARD DEPENDENCY DETECTOR — surfaces hard prerequisites that
        // a card's ability/attack text expresses. Without these, a
        // card's value is structurally compromised:
        //
        //   needs-tool      — ability fires only "If this Pokémon has
        //                     a Pokémon Tool attached" (Genesect SFA's
        //                     ACE Nullifier is the user-flagged case).
        //                     Including the Pokémon without a Tool
        //                     leaves the slot stranded.
        //
        // Returned as a Set of dependency tags. Empty Set = no hard
        // prerequisites detected. The post-build resolution pass
        // (`_resolveCardDependencies`) demotes stranded cards whose
        // tags can't be satisfied by the rest of the deck.
        //
        // The set of tags is intentionally small — only patterns we
        // CAN detect reliably AND CAN check downstream. Match-state-
        // dependent texts ("If your opponent has 2 Prize cards
        // remaining") are out of scope: the builder doesn't model
        // game state.
        // ────────────────────────────────────────────────────────────
        function _detectCardDependencies(card, effects) {
            const deps = new Set();
            if (!effects) return deps;
            const abilitiesText = (Array.isArray(effects.abilities) ? effects.abilities : [])
                .map(a => `${a.name || ''} ${a.text || ''}`).join(' ').toLowerCase();
            const attacksText = (Array.isArray(effects.attacks) ? effects.attacks : [])
                .map(a => `${a.name || ''} ${a.text || ''}`).join(' ').toLowerCase();
            const rulesText = (Array.isArray(effects.rules) ? effects.rules : []).join(' ').toLowerCase();
            const text = abilitiesText + ' ' + attacksText + ' ' + rulesText;

            // "If this Pokémon has a Pokémon Tool attached" / "if a
            // Pokémon Tool is attached to this Pokémon" / "this
            // Pokémon has a Pokémon Tool attached".
            // Excludes "tool from this pokémon" (discard tool wording).
            if (/(if|while)[^.]{0,40}pok[eé]mon tool[^.]{0,40}attach/.test(text)) {
                deps.add('needs-tool');
            }
            if (/has a pok[eé]mon tool attached/.test(text)) {
                deps.add('needs-tool');
            }

            return deps;
        }
        if (typeof window !== 'undefined') window._detectCardDependencies = _detectCardDependencies;

        // ──────────────────────────────────────────────────────────
        // Co-occurrence detection
        //
        // Builds a per-card synergy map from per-tournament rows. Two
        // cards "synergy-bind" each other when they appear together in
        // ≥ minProb of decks (default 90 %) with sample size ≥ minSample
        // (default 5).
        //
        // When archetypeKey is null/falsy, aggregates ACROSS ALL
        // archetypes — meta-wide synergies (e.g. Neo Upper Energy ↔
        // Dragapult ex regardless of which deck plays them). When set,
        // restricts to the named archetype.
        //
        // User-flagged Mega Starmie regression: Major data classifies
        // the same physical decks as "Starmie Dusknoir" / "Starmie
        // Froslass" — the per-archetype slice for "Mega Starmie" is
        // empty, so per-archetype co-occurrence misses obvious
        // pairings. Cross-archetype aggregation fixes that.
        //
        // Returns:
        //   Map<cardLower, {
        //     partners: [{ card, prob, sample, isAnchor }, ...],
        //     presence: int
        //   }>
        // The `isAnchor` flag flags partner cards likely to be
        // archetype-defining win-conditions — Pokémon ex / VMAX /
        // VSTAR / V-Union. The synergy filter only counts anchor
        // partners as "satisfying" requirements (Dreepy alone in the
        // deck doesn't validate Neo Upper Energy when its actual
        // payoff Pokémon, Dragapult ex, is missing).
        // ──────────────────────────────────────────────────────────
        function _computeCardCoOccurrence(rows, archetypeKey, options) {
            const minProb   = (options && options.minProb)   != null ? options.minProb   : 0.90;
            const minSample = (options && options.minSample) != null ? options.minSample : 5;
            const minDecks  = (options && options.minDecks)  != null ? options.minDecks  : 10;
            const out = new Map();
            if (!Array.isArray(rows) || rows.length === 0) return out;
            const archLower = archetypeKey ? String(archetypeKey).trim().toLowerCase() : null;
            // Anchor pattern: card name ends in (or contains) the ex /
            // V / VMAX / VSTAR / V-Union suffix. Plain Mega lines (e.g.
            // "Mega Lucario ex") are caught by the " ex" branch.
            const _isAnchorName = (n) => {
                const s = String(n || '').toLowerCase();
                return / ex$/.test(s) || /\bvmax\b/.test(s) || /\bvstar\b/.test(s)
                    || /\bv-union\b/.test(s) || /\sv$/.test(s);
            };

            // Bucket rows by (tournament_id, archetype) → Set<cardLower>.
            const buckets = new Map();
            for (const r of rows) {
                if (!r) continue;
                const arch = String(r.archetype || '').trim().toLowerCase();
                if (archLower && arch !== archLower) continue;
                const tid = String(r.tournament_id || '').trim();
                const card = String(r.card_name || '').trim().toLowerCase();
                if (!tid || !card) continue;
                const key = `${tid}|${arch}`;
                let bucket = buckets.get(key);
                if (!bucket) { bucket = new Set(); buckets.set(key, bucket); }
                bucket.add(card);
            }
            const totalDecks = buckets.size;
            // Sample-size guard — small archetypes are noisy. Single-deck
            // co-occurrence can't be distinguished from coincidence.
            if (totalDecks < minDecks) return out;

            // Per-card presence count + per-pair count.
            const presence = new Map(); // card → count
            const pairCounts = new Map(); // card → Map<partner, count>
            for (const bucket of buckets.values()) {
                const cards = Array.from(bucket);
                for (const a of cards) {
                    presence.set(a, (presence.get(a) || 0) + 1);
                    let inner = pairCounts.get(a);
                    if (!inner) { inner = new Map(); pairCounts.set(a, inner); }
                    for (const b of cards) {
                        if (a === b) continue;
                        inner.set(b, (inner.get(b) || 0) + 1);
                    }
                }
            }

            for (const [card, count] of presence) {
                if (count < minSample) continue;
                const partners = [];
                const inner = pairCounts.get(card);
                if (inner) {
                    for (const [partner, both] of inner) {
                        const p = both / count;
                        if (p >= minProb) {
                            partners.push({
                                card: partner,
                                prob: p,
                                sample: count,
                                isAnchor: _isAnchorName(partner),
                            });
                        }
                    }
                }
                if (partners.length === 0) continue;
                partners.sort((a, b) => b.prob - a.prob);
                out.set(card, { partners, presence: count });
            }
            return out;
        }
        if (typeof window !== 'undefined') window._computeCardCoOccurrence = _computeCardCoOccurrence;

        // Stranded-card resolution. Iterates the finalized deck and
        // demotes cards whose `_dependencies` tags aren't satisfied
        // by the rest of the deck. The freed slot goes to the
        // highest-remainder eligible bump candidate (mirrors the
        // Energy Floor's reroute logic). ACE-SPEC and Stage-1
        // identity cards are protected (same guards as the other
        // post-allocation passes).
        function _resolveCardDependencies(entries, helpers) {
            if (!Array.isArray(entries) || entries.length === 0) {
                return { resolved: 0 };
            }
            const getLegalMax = (helpers && helpers.getLegalMax) || (() => 4);
            const isBasicEnergy = (helpers && helpers.isBasicEnergy) || (() => false);
            const log = (helpers && helpers.log) || (() => {});

            // Quick presence checks for each dependency tag.
            const presenceFns = {
                'needs-tool': () => entries.some(e => {
                    const t = String(e && e.card && (e.card.type || e.card.card_type) || '').toLowerCase();
                    return t.includes('tool');
                }),
            };

            let resolved = 0;
            // Iterate over a snapshot so we can splice without
            // mutating the active iterator.
            const snapshot = entries.slice();
            for (const entry of snapshot) {
                const card = entry && entry.card;
                if (!card) continue;
                if (card._isAceSpec) continue;
                if (card._isPinned) continue;
                if (card._isSkeletonLocked) continue;
                if (card._isEnergyBudgetAllocated) continue;
                if (card._isStadiumBudgetAllocated) continue;
                if (card._isPokemonLineLocked) continue;
                if ((card.consistencyScore || 0) >= 75) continue;
                const deps = card._dependencies;
                if (!deps || (deps.size != null ? deps.size === 0 : Object.keys(deps).length === 0)) continue;
                const unmet = [];
                for (const tag of deps) {
                    const fn = presenceFns[tag];
                    if (!fn) continue;
                    if (!fn()) unmet.push(tag);
                }
                if (unmet.length === 0) continue;

                // Demote 1 copy. If count drops to 0, remove from deck.
                entry.count -= 1;
                resolved += 1;
                log({ type: 'dep_demote', card: card.card_name, unmet });
                if (entry.count <= 0) {
                    const idx = entries.indexOf(entry);
                    if (idx >= 0) entries.splice(idx, 1);
                }

                // Re-route the freed slot to the highest-remainder
                // non-stranded card under its per-card target. CORE
                // tier first.
                const bumpCandidates = entries
                    .filter(e => e && e.card)
                    .filter(e => !e.card._isAceSpec && !e.card._isPinned && !e.card._isSkeletonLocked && !e.card._isEnergyBudgetAllocated && !e.card._isStadiumBudgetAllocated && !e.card._isPokemonLineLocked)
                    .filter(e => {
                        const eDeps = e.card._dependencies;
                        if (!eDeps) return true;
                        for (const tag of eDeps) {
                            const fn = presenceFns[tag];
                            if (fn && !fn()) return false; // also stranded
                        }
                        return true;
                    })
                    .filter(e => Number.isFinite(e.card._lrmRemainder) && e.card._lrmRemainder > 0)
                    .filter(e => {
                        const legalMax = e.card._legalMax || getLegalMax(e.card.card_name, e.card);
                        return isBasicEnergy(e.card) || e.count < legalMax;
                    })
                    .sort((a, b) => {
                        const tierOrder = { CORE: 0, MID: 1, TECH: 2 };
                        const ta = tierOrder[a.card._cardFunctionTier] != null ? tierOrder[a.card._cardFunctionTier] : 1;
                        const tb = tierOrder[b.card._cardFunctionTier] != null ? tierOrder[b.card._cardFunctionTier] : 1;
                        if (ta !== tb) return ta - tb;
                        return (b.card._lrmRemainder || 0) - (a.card._lrmRemainder || 0);
                    });
                if (bumpCandidates.length > 0) {
                    bumpCandidates[0].count += 1;
                    log({ type: 'dep_reroute', from: card.card_name, to: bumpCandidates[0].card.card_name });
                }
            }
            return { resolved };
        }
        if (typeof window !== 'undefined') window._resolveCardDependencies = _resolveCardDependencies;

        // ──────────────────────────────────────────────────────────
        // Synergy-based card resolution
        //
        // Demotes non-CORE / non-ACE-SPEC cards whose high-co-occurrence
        // partners are absent from the built deck. User-flagged Mega
        // Starmie regression: 3 Dreepy + 3 Drakloak + 2 Munkidori + 1
        // Neo Upper Energy made the cut without any Dragapult ex —
        // structurally dead in the actual deck. Co-occurrence data
        // says these all appear in ≈ 100 % of decks alongside Dragapult
        // ex; without the partner the slots are wasted.
        //
        // Same demote-and-reroute pattern as _resolveCardDependencies.
        // Stage-1 / CORE / ACE-SPEC cards are protected so a deck's
        // identity line never gets demoted by synergy analysis alone.
        // ──────────────────────────────────────────────────────────
        function _resolveCardSynergyMissing(entries, cooccurrenceMap, helpers) {
            if (!Array.isArray(entries) || entries.length === 0) return { resolved: 0 };
            if (!cooccurrenceMap || cooccurrenceMap.size === 0) return { resolved: 0 };
            const getLegalMax  = (helpers && helpers.getLegalMax)  || (() => 4);
            const isBasicEnergy = (helpers && helpers.isBasicEnergy) || (() => false);
            const log          = (helpers && helpers.log)          || (() => {});

            // Index deck cards by lowercased name with their counts so the
            // partner-presence check is O(1).
            const deckIndex = new Map();
            for (const e of entries) {
                if (!e || !e.card) continue;
                const nm = String(e.card.card_name || '').trim().toLowerCase();
                if (nm) deckIndex.set(nm, e);
            }

            let resolved = 0;
            const snapshot = entries.slice();
            for (const entry of snapshot) {
                const card = entry && entry.card;
                if (!card) continue;
                if (card._isAceSpec) continue;
                if (card._isPinned) continue;
                if (card._isSkeletonLocked) continue;
                if (card._isEnergyBudgetAllocated) continue;
                if (card._isStadiumBudgetAllocated) continue;
                if (card._isPokemonLineLocked) continue;
                if ((card.consistencyScore || 0) >= 75) continue;
                const nm = String(card.card_name || '').trim().toLowerCase();
                const synergy = cooccurrenceMap.get(nm);
                if (!synergy || !Array.isArray(synergy.partners) || synergy.partners.length === 0) continue;

                // Conservative scope: this pass targets TIGHT pairings only
                // (Genesect SFA → Pokémon Tool, Neo Upper Energy →
                // Cynthia's Garchomp ex, etc.). Cards with many partners
                // (≥ 4) belong to broad clusters where finding one
                // present partner doesn't really validate the cluster's
                // keystone — that's better handled by the ACE-SPEC
                // synergy pre-filter (which knows about the keystone
                // role) and by future sub-archetype detection.
                const TIGHT_PAIRING_MAX_PARTNERS = 3;
                if (synergy.partners.length > TIGHT_PAIRING_MAX_PARTNERS) continue;

                // For tight pairings: card is satisfied when AT LEAST ONE
                // partner is in the deck. With ≤ 3 partners, ANY of them
                // missing is meaningful.
                const satisfied = synergy.partners.some(p => deckIndex.has(p.card));
                if (satisfied) continue;

                // Demote one copy. If count drops to 0, splice out.
                entry.count -= 1;
                resolved += 1;
                const missing = synergy.partners.slice(0, 3).map(p => p.card);
                log({ type: 'synergy_demote', card: card.card_name, missing });
                if (entry.count <= 0) {
                    const idx = entries.indexOf(entry);
                    if (idx >= 0) entries.splice(idx, 1);
                    deckIndex.delete(nm);
                }

                // Re-route the freed slot to the highest-remainder
                // non-stranded card under its per-card target. CORE first,
                // then MID, then TECH. Skip cards with their own unmet
                // synergy (would just create another stranded card).
                const bumpCandidates = entries
                    .filter(e => e && e.card)
                    .filter(e => !e.card._isAceSpec && !e.card._isPinned && !e.card._isSkeletonLocked && !e.card._isEnergyBudgetAllocated && !e.card._isStadiumBudgetAllocated && !e.card._isPokemonLineLocked)
                    .filter(e => {
                        const otherNm = String(e.card.card_name || '').trim().toLowerCase();
                        const otherSyn = cooccurrenceMap.get(otherNm);
                        if (!otherSyn || !otherSyn.partners) return true;
                        return otherSyn.partners.some(p => deckIndex.has(p.card));
                    })
                    .filter(e => Number.isFinite(e.card._lrmRemainder) && e.card._lrmRemainder > 0)
                    .filter(e => {
                        const legalMax = e.card._legalMax || getLegalMax(e.card.card_name, e.card);
                        return isBasicEnergy(e.card) || e.count < legalMax;
                    })
                    .sort((a, b) => {
                        const tierOrder = { CORE: 0, MID: 1, TECH: 2 };
                        const ta = tierOrder[a.card._cardFunctionTier] != null ? tierOrder[a.card._cardFunctionTier] : 1;
                        const tb = tierOrder[b.card._cardFunctionTier] != null ? tierOrder[b.card._cardFunctionTier] : 1;
                        if (ta !== tb) return ta - tb;
                        return (b.card._lrmRemainder || 0) - (a.card._lrmRemainder || 0);
                    });
                if (bumpCandidates.length > 0) {
                    bumpCandidates[0].count += 1;
                    log({ type: 'synergy_reroute', from: card.card_name, to: bumpCandidates[0].card.card_name });
                }
            }
            return { resolved };
        }
        if (typeof window !== 'undefined') window._resolveCardSynergyMissing = _resolveCardSynergyMissing;

        // Lazy-loader for pokemon_card_effects.json. Returns an index
        // keyed by `SET|number` (uppercase set, trimmed number) plus a
        // name fallback (lowercased card name → first matching record).
        // The file is ~10 MB so this loads exactly once per session
        // and is cached on window. Returns { bySetNumber, byName,
        // size }; both maps may be empty if the file is unavailable.
        async function _loadCardEffectsIndex() {
            if (window._cardEffectsIndex) return window._cardEffectsIndex;
            if (window._cardEffectsPromise) return await window._cardEffectsPromise;
            window._cardEffectsPromise = (async () => {
                const empty = { bySetNumber: new Map(), byName: new Map(), size: 0 };
                try {
                    const resp = await fetch('./data/pokemon_card_effects.json');
                    if (!resp.ok) {
                        devLog('[CardEffects] HTTP', resp.status, '— effects index unavailable');
                        window._cardEffectsIndex = empty;
                        return empty;
                    }
                    const raw = await resp.json();
                    const bySetNumber = new Map();
                    const byName = new Map();
                    if (raw && typeof raw === 'object') {
                        for (const k of Object.keys(raw)) {
                            const v = raw[k];
                            if (!v) continue;
                            const upperKey = String(k).toUpperCase().trim();
                            bySetNumber.set(upperKey, v);
                            const nm = String(v.name || '').toLowerCase().trim();
                            if (nm && !byName.has(nm)) byName.set(nm, v);
                        }
                    }
                    const idx = { bySetNumber, byName, size: bySetNumber.size };
                    devLog(`[CardEffects] loaded ${idx.size} card-effect records`);
                    window._cardEffectsIndex = idx;
                    return idx;
                } catch (e) {
                    devLog('[CardEffects] load failed:', e);
                    window._cardEffectsIndex = empty;
                    return empty;
                }
            })();
            return await window._cardEffectsPromise;
        }
        if (typeof window !== 'undefined') window._loadCardEffectsIndex = _loadCardEffectsIndex;

        // Look up a card's effects record from the index. Tries
        // SET|number first (most reliable — exactly identifies the
        // card print), falls back to lowercased card-name (works for
        // canonical-named cards even when the print is unknown).
        function _findCardEffects(card, index) {
            if (!card || !index) return null;
            const sc = String(card.set_code || '').toUpperCase().trim();
            const sn = String(card.set_number || card.set_num || '').trim();
            if (sc && sn) {
                const k = `${sc}|${sn}`;
                if (index.bySetNumber.has(k)) return index.bySetNumber.get(k);
            }
            const nm = String(card.card_name || card.name || '').toLowerCase().trim();
            if (nm && index.byName.has(nm)) return index.byName.get(nm);
            return null;
        }
        if (typeof window !== 'undefined') window._findCardEffects = _findCardEffects;

        // Largest-Remainder Method: distribute remaining slots up to
        // ``targetTotal`` to cards with the largest fractional remainders
        // on ``card._lrmRemainder``. Respects legal-max + tech-counter caps.
        // Mutates ``entries[i].count`` in place; returns # slots added.
        //
        // Each entry has shape ``{ card, count }`` (the consistencyDeck
        // shape used in autoCompleteConsistency). ``card._lrmRemainder``
        // is the leftover fraction from Math.floor(avgCountWhenUsed) and
        // is set during the Stage 1/2 floor-allocation pass.
        function _redistributeByLargestRemainder(entries, currentTotal, targetTotal, helpers) {
            const getLegalMax = (helpers && helpers.getLegalMax) || (() => 4);
            const isBasicEnergy = (helpers && helpers.isBasicEnergy) || (() => false);
            const log = (helpers && helpers.log) || (() => {});
            if (!Array.isArray(entries) || currentTotal >= targetTotal) return 0;

            // Function-aware LRM weighting: when the consistency builder
            // tagged each card with _cardFunctionTier (CORE / MID /
            // TECH), bias the sort so search items / core draws / pokemon
            // engines (CORE) win bump-ties over match-up tech (TECH).
            // Without this, a TECH card with a slightly higher remainder
            // (e.g. 0.78) can steal a slot from a CORE card with a
            // slightly lower remainder (e.g. 0.72), even though the CORE
            // card's role is structurally more important to the deck's
            // game-plan stability. Multipliers are conservative on
            // purpose so pure-remainder ordering still dominates when
            // tiers match — tier just becomes the tie-breaker (and a
            // 0.15-shift swing for clear cross-tier mismatches).
            const _tierMultiplier = (tier) => {
                if (tier === 'CORE') return 1.15;
                if (tier === 'TECH') return 0.85;
                return 1.0; // MID / unknown
            };
            const _effectiveRemainder = (entry) => {
                const baseRem = (entry && entry.card && entry.card._lrmRemainder) || 0;
                const tier = entry && entry.card && entry.card._cardFunctionTier;
                return baseRem * _tierMultiplier(tier);
            };

            const sorted = entries
                .filter(e => e && e.card && Number.isFinite(e.card._lrmRemainder) && e.card._lrmRemainder > 0)
                // W3 Phase 6 — defense-in-depth: locks should never be
                // bumped, even if a lock flag and _lrmRemainder somehow
                // both end up set (Stage 0 pins do set _lrmRemainder).
                .filter(e => !e.card._isAceSpec
                    && !e.card._isSkeletonLocked
                    && !e.card._isEnergyBudgetAllocated
                    && !e.card._isStadiumBudgetAllocated
                    && !e.card._isPokemonLineLocked)
                .slice()
                .sort((a, b) => _effectiveRemainder(b) - _effectiveRemainder(a));

            let added = 0;
            for (const entry of sorted) {
                if (currentTotal + added >= targetTotal) break;
                const card = entry.card;
                const legalMax = card._legalMax || getLegalMax(card.card_name, card);
                const isBasic = isBasicEnergy(card);
                if (!isBasic && entry.count >= legalMax) continue;
                if (card._techCounterMaxCount != null && entry.count >= card._techCounterMaxCount) continue;
                entry.count += 1;
                added += 1;
                log(card, entry);
            }
            return added;
        }
        if (typeof window !== 'undefined') window._redistributeByLargestRemainder = _redistributeByLargestRemainder;

        // ────────────────────────────────────────────────────────────
        // REVERSE-LRM TRIM — paired with _redistributeByLargestRemainder
        // for the round-based generator. When Stage 1+2 round each
        // card's avg, the sum can land ABOVE 60 (cards rounded UP).
        // Trim slots from cards with the smallest / most-negative
        // remainder first, biased so CORE-tier cards keep their slots
        // and TECH-tier cards eat the cut. Pinned cards exempt — the
        // user explicitly requested them. Each card stays at >= 1 so
        // we never silently remove a deck entry.
        //
        // Mirror of _redistributeByLargestRemainder: same entries
        // shape ({card, count}), same tier-multiplier weighting. The
        // multiplier is INVERTED for trim — CORE (1.15) gets a bigger
        // remainder magnitude, pushing it later in the ascending sort
        // (i.e. less likely to be picked first for trimming).
        // ────────────────────────────────────────────────────────────
        function _trimByReverseLrm(entries, currentTotal, targetTotal, helpers) {
            const log = (helpers && helpers.log) || (() => {});
            if (!Array.isArray(entries) || currentTotal <= targetTotal) return 0;

            const _tierMultiplier = (tier) => {
                if (tier === 'CORE') return 1.15;
                if (tier === 'TECH') return 0.85;
                return 1.0;
            };
            const _effectiveRemainder = (entry) => {
                const baseRem = (entry && entry.card && entry.card._lrmRemainder) || 0;
                const tier = entry && entry.card && entry.card._cardFunctionTier;
                return baseRem * _tierMultiplier(tier);
            };

            // Ascending: most-negative remainder first (these are the
            // cards we over-allocated by rounding up the most).
            const sorted = entries
                .filter(e => {
                    if (!e || !e.card) return false;
                    if (e.card._isPinned) return false;
                    if (e.card._isSkeletonLocked) return false;
                    if (e.card._isEnergyBudgetAllocated) return false;
                    if (e.card._isStadiumBudgetAllocated) return false;
                    if (e.card._isPokemonLineLocked) return false;
                    if (!(e.count > 1)) return false; // keep at least 1 copy
                    return Number.isFinite(e.card._lrmRemainder);
                })
                .slice()
                .sort((a, b) => _effectiveRemainder(a) - _effectiveRemainder(b));

            let trimmed = 0;
            for (const entry of sorted) {
                if (currentTotal - trimmed <= targetTotal) break;
                entry.count -= 1;
                trimmed += 1;
                log(entry.card, entry);
            }
            return trimmed;
        }
        if (typeof window !== 'undefined') window._trimByReverseLrm = _trimByReverseLrm;

        // ────────────────────────────────────────────────────────────
        // BIDIRECTIONAL LRM SWAP — runs after the standard add-only LRM
        // pass. When the deck is at the target size (60) but contains
        // TECH-tier 1-of cards while CORE-tier cards have un-bumped
        // remainder, swap a TECH slot for a CORE bump.
        //
        // Use case: Stage 2 admits Black Belt's Training (score 36,
        // TECH) before the threshold lift, taking a slot that LRM
        // could otherwise have given to Poké Pad (CORE, remainder
        // 0.70). Add-only LRM can't reach Pad once the deck is full;
        // the swap pass demotes the TECH card by 1 (often removing it
        // entirely if count was 1) and bumps the CORE card. Net deck
        // size unchanged; CORE tier maximised.
        //
        // Guards:
        //   - TECH count must be > 0; if count goes to 0, the entry
        //     is removed from the deck array.
        //   - Tech-CHOSEN counters (active-threats audit picked them)
        //     are exempt — they're not "incidental tech", they're
        //     budgeted threat coverage.
        //   - Stage-1 cards (score ≥ 75) protected from demotion
        //     below 1 — those are the deck's identity cards.
        //   - Maximum 5 swap iterations to bound runtime.
        //
        // Pure helper: takes a deck array (consistencyDeck shape) and
        // mutates it in place; returns the number of swaps applied.
        // ────────────────────────────────────────────────────────────
        function _bidirectionalLrmSwap(entries, helpers) {
            if (!Array.isArray(entries) || entries.length === 0) return 0;
            const getLegalMax = (helpers && helpers.getLegalMax) || (() => 4);
            const isBasicEnergy = (helpers && helpers.isBasicEnergy) || (() => false);
            const log = (helpers && helpers.log) || (() => {});

            let swaps = 0;
            const maxIterations = 5;

            for (let iter = 0; iter < maxIterations; iter++) {
                // TECH demote candidates: TECH-tier, count ≥ 1, NOT a
                // chosen tech-counter (those are budgeted), NOT
                // Stage-1 (score < 75 OK to demote, score ≥ 75 are
                // identity cards), NOT an ACE-SPEC (single-of by
                // format rule — demoting would void the deck's
                // ACE-SPEC pick entirely).
                const techCandidates = entries
                    .filter(e => e && e.card)
                    .filter(e => e.card._cardFunctionTier === 'TECH')
                    .filter(e => e.count >= 1)
                    .filter(e => e.card._techCounterMaxCount == null)
                    .filter(e => (e.card.consistencyScore || 0) < 75)
                    .filter(e => !e.card._isAceSpec && !e.card._isPinned && !e.card._isSkeletonLocked && !e.card._isEnergyBudgetAllocated && !e.card._isStadiumBudgetAllocated && !e.card._isPokemonLineLocked)
                    .sort((a, b) => (a.card._lrmRemainder || 0) - (b.card._lrmRemainder || 0));

                // CORE bump candidates: CORE-tier, has positive remainder,
                // not at legal max (or basic energy which has no legal cap).
                const coreCandidates = entries
                    .filter(e => e && e.card)
                    .filter(e => e.card._cardFunctionTier === 'CORE')
                    .filter(e => Number.isFinite(e.card._lrmRemainder) && e.card._lrmRemainder > 0)
                    .filter(e => {
                        const legalMax = e.card._legalMax || getLegalMax(e.card.card_name, e.card);
                        return isBasicEnergy(e.card) || e.count < legalMax;
                    })
                    .sort((a, b) => (b.card._lrmRemainder || 0) - (a.card._lrmRemainder || 0));

                if (techCandidates.length === 0 || coreCandidates.length === 0) break;

                const tech = techCandidates[0];
                const core = coreCandidates[0];
                const techRem = tech.card._lrmRemainder || 0;
                const coreRem = core.card._lrmRemainder || 0;

                // Only swap if CORE remainder is meaningfully higher.
                // 0.05 buffer prevents flip-flopping on near-ties.
                if (coreRem <= techRem + 0.05) break;

                tech.count -= 1;
                core.count += 1;
                swaps += 1;
                log({
                    type: 'swap',
                    tech: tech.card.card_name,
                    core: core.card.card_name,
                    techRem,
                    coreRem,
                });

                // If TECH demoted to 0 copies, remove from the deck array.
                if (tech.count <= 0) {
                    const idx = entries.indexOf(tech);
                    if (idx >= 0) entries.splice(idx, 1);
                }
            }
            return swaps;
        }
        if (typeof window !== 'undefined') window._bidirectionalLrmSwap = _bidirectionalLrmSwap;

        // ────────────────────────────────────────────────────────────
        // ACE-SPEC-AWARE ENERGY FLOOR — enforces a minimum total energy
        // count derived from the ACE-SPEC-conditional aggregate.
        //
        // The doctrine reference says "modern decks run 7–11 energies"
        // but the exact target inside that window depends on the
        // ACE-SPEC. Cynthia's Garchomp + Neo Upper Energy: 7 fighting +
        // 1 Neo Upper = 8 total (Neo Upper substitutes one energy per
        // attack so fewer raw energies are needed). Cynthia's Garchomp
        // + Unfair Stamp: 8 raw fighting (no substitution). Same
        // archetype, different energy floor.
        //
        // After Stage 1 / 2 / LRM / swap, this helper:
        //   1. Computes target = round(sum of conditional avg energy
        //      counts in matching ACE-SPEC buckets), capped to the
        //      doctrine 7–11 corridor.
        //   2. Counts actual energies in the deck.
        //   3. If actual < target, demotes the lowest-remainder non-
        //      energy non-Stage-1 card and adds 1 to the highest-
        //      remainder energy. Repeats until the floor is met or
        //      no demotion candidate remains.
        //
        // Non-ACE-SPEC builds skip the floor (we only have a robust
        // target when a conditional bucket exists). Pure helper.
        // ────────────────────────────────────────────────────────────
        function _enforceEnergyFloor(entries, conditionalAvgs, helpers) {
            if (!Array.isArray(entries) || !conditionalAvgs || conditionalAvgs.size === 0) {
                return { added: 0, target: 0, before: 0, after: 0 };
            }
            const isBasicEnergy = (helpers && helpers.isBasicEnergy) || (() => false);
            const isEnergyEntry = (helpers && helpers.isEnergyEntry) || (e => isBasicEnergy(e && e.card));
            const getLegalMax = (helpers && helpers.getLegalMax) || (() => 4);
            const log = (helpers && helpers.log) || (() => {});

            // Per-card target = round(conditional_avg). Sum those for
            // the deck's energy-card target. Reason for rounding per
            // card instead of round(sum): the user-flagged Cynthia +
            // Unfair Stamp build had recency-weighted Fighting 4.89 +
            // Rocky 3.55 = 8.44 cards. round(8.44) = 8, but
            // round(4.89) + round(3.55) = 5 + 4 = 9 — and 5 + 4 is what
            // recent meta lists actually run. Rounding per card matches
            // the Floor's stage 1/2 floor+LRM allocation behaviour.
            //
            // Skip cards with presence < 3 (small-sample noise).
            let energyTargetCards = 0;
            let energyTargetRaw = 0;
            for (const entry of entries) {
                if (!entry || !entry.card) continue;
                if (!isEnergyEntry(entry)) continue;
                const cn = String(entry.card.card_name || '').toLowerCase().trim();
                const stat = conditionalAvgs.get(cn);
                if (stat && Number.isFinite(stat.avg) && stat.presence >= 3) {
                    energyTargetCards += Math.max(0, Math.round(stat.avg));
                    energyTargetRaw += stat.avg;
                }
            }
            // Doctrine corridor: 7–11 modern energies. Don't enforce a
            // floor outside that window; below 7 means the data is
            // incomplete, above 11 means the deck is doctrinally
            // already over-energy (a different audit warning catches
            // it).
            const target = Math.max(7, Math.min(11, energyTargetCards));
            const before = entries
                .filter(e => isEnergyEntry(e))
                .reduce((s, e) => s + (e.count || 0), 0);
            if (before >= target) {
                return { added: 0, target, before, after: before };
            }
            if (energyTargetRaw < 6.5) {
                // Conditional aggregate is too thin to trust; skip
                // (avoid forcing 7 energies into a deck whose data
                // genuinely supports 5–6).
                return { added: 0, target, before, after: before };
            }

            let added = 0;
            const maxIter = (target - before) + 2;
            for (let iter = 0; iter < maxIter; iter++) {
                const currentEnergies = entries
                    .filter(e => isEnergyEntry(e))
                    .reduce((s, e) => s + (e.count || 0), 0);
                if (currentEnergies >= target) break;

                // Pick the highest-remainder energy that's not at legal max
                // AND not yet at its own per-card conditional target. Per-
                // card cap mirrors the Ceiling: don't push Darkness Energy
                // to 8 if its conditional target is 7 — that just feeds
                // the Ceiling's trim → bump-cascade and over-allocates a
                // non-energy card downstream.
                const energyBumps = entries
                    .filter(e => isEnergyEntry(e))
                    .filter(e => Number.isFinite(e.card._lrmRemainder) && e.card._lrmRemainder > 0)
                    .filter(e => {
                        const legalMax = e.card._legalMax || getLegalMax(e.card.card_name, e.card);
                        return isBasicEnergy(e.card) || e.count < legalMax;
                    })
                    .filter(e => {
                        const cn = String(e.card.card_name || '').toLowerCase().trim();
                        const stat = conditionalAvgs.get(cn);
                        if (!stat || stat.presence < 3) return true;
                        const perCardTarget = Math.max(1, Math.round(stat.avg));
                        return e.count < perCardTarget;
                    })
                    .sort((a, b) => (b.card._lrmRemainder || 0) - (a.card._lrmRemainder || 0));
                if (energyBumps.length === 0) break;

                // Demote the lowest-priority non-energy non-Stage-1
                // card. Prefer TECH first (any count); fall back to MID
                // with count > 1 (don't drop below 1 for non-Stage-1
                // MID either — those are deck-shape cards). ACE-SPEC
                // cards excluded — single-of by format rule.
                const demoteCandidates = entries
                    .filter(e => !isEnergyEntry(e))
                    .filter(e => (e.card.consistencyScore || 0) < 75)
                    .filter(e => e.card._techCounterMaxCount == null)
                    .filter(e => !e.card._isAceSpec && !e.card._isPinned && !e.card._isSkeletonLocked && !e.card._isEnergyBudgetAllocated && !e.card._isStadiumBudgetAllocated && !e.card._isPokemonLineLocked)
                    .filter(e => e.count >= 1)
                    .sort((a, b) => {
                        // TECH first (lower tier order), then by remainder asc.
                        const tierOrder = { TECH: 0, MID: 1, CORE: 2 };
                        const ta = tierOrder[a.card._cardFunctionTier] != null ? tierOrder[a.card._cardFunctionTier] : 1;
                        const tb = tierOrder[b.card._cardFunctionTier] != null ? tierOrder[b.card._cardFunctionTier] : 1;
                        if (ta !== tb) return ta - tb;
                        return (a.card._lrmRemainder || 0) - (b.card._lrmRemainder || 0);
                    });
                if (demoteCandidates.length === 0) break;
                const demote = demoteCandidates[0];
                const bump = energyBumps[0];

                demote.count -= 1;
                bump.count += 1;
                added += 1;
                log({
                    type: 'energy_floor',
                    demoted: demote.card.card_name,
                    bumped: bump.card.card_name,
                    target,
                });
                if (demote.count <= 0) {
                    const idx = entries.indexOf(demote);
                    if (idx >= 0) entries.splice(idx, 1);
                }
            }

            const after = entries
                .filter(e => isEnergyEntry(e))
                .reduce((s, e) => s + (e.count || 0), 0);
            return { added, target, before, after };
        }
        if (typeof window !== 'undefined') window._enforceEnergyFloor = _enforceEnergyFloor;

        // ────────────────────────────────────────────────────────────
        // ENERGY CEILING — mirror of the Energy Floor that prevents
        // OVER-allocation when LRM accidentally bumps an energy past
        // the ACE-SPEC-conditional target. User-flagged regression in
        // Cynthia's Garchomp + Neo Upper Energy: target was 4 Fighting
        // + 3 Rocky + 1 Neo Upper = 8 cards, but the build delivered
        // 4 Fighting + 4 Rocky + 1 Neo Upper = 9 cards. The extra
        // Rocky came from an LRM bump that should have gone to
        // Team Rocket's Petrel (rem 0.62) instead, but a downstream
        // data path made Petrel's effective remainder smaller than
        // Rocky's (0.20).
        //
        // Rather than chasing the data-path bug (which depends on
        // CSV column mapping and would need careful trace-debugging),
        // the Ceiling enforces the doctrine-correct outcome
        // architecturally: if the deck has MORE energies than the
        // ACE-SPEC-conditional target says, demote the lowest-rem
        // energy and bump the highest-rem non-energy non-Stage-1
        // card. Repeats until at target.
        //
        // Doctrine corridor (7-11) still applies — Ceiling never
        // pushes below 7 (over-trimming would risk an energy-starved
        // build).
        // ────────────────────────────────────────────────────────────
        function _enforceEnergyCeiling(entries, conditionalAvgs, helpers) {
            if (!Array.isArray(entries) || !conditionalAvgs || conditionalAvgs.size === 0) {
                return { removed: 0, target: 0, before: 0, after: 0 };
            }
            const isBasicEnergy = (helpers && helpers.isBasicEnergy) || (() => false);
            const isEnergyEntry = (helpers && helpers.isEnergyEntry) || (e => isBasicEnergy(e && e.card));
            const log = (helpers && helpers.log) || (() => {});

            // Compute target = sum-of-rounded for the cards present in
            // the deck (matches Energy Floor logic).
            let energyTargetCards = 0;
            let energyTargetRaw = 0;
            for (const entry of entries) {
                if (!entry || !entry.card) continue;
                if (!isEnergyEntry(entry)) continue;
                const cn = String(entry.card.card_name || '').toLowerCase().trim();
                const stat = conditionalAvgs.get(cn);
                if (stat && Number.isFinite(stat.avg) && stat.presence >= 3) {
                    energyTargetCards += Math.max(0, Math.round(stat.avg));
                    energyTargetRaw += stat.avg;
                }
            }
            const target = Math.max(7, Math.min(11, energyTargetCards));
            const before = entries
                .filter(e => isEnergyEntry(e))
                .reduce((s, e) => s + (e.count || 0), 0);
            if (before <= target) {
                return { removed: 0, target, before, after: before };
            }
            if (energyTargetRaw < 6.5) {
                // Conditional aggregate too thin to trust — leave
                // existing allocation alone.
                return { removed: 0, target, before, after: before };
            }

            let removed = 0;
            const maxIter = (before - target) + 2;
            for (let iter = 0; iter < maxIter; iter++) {
                const currentEnergies = entries
                    .filter(e => isEnergyEntry(e))
                    .reduce((s, e) => s + (e.count || 0), 0);
                if (currentEnergies <= target) break;

                // Demote the energy entry whose CURRENT count exceeds
                // its conditional rounded target the most. (Energy
                // entries that are at-or-below their per-card target
                // shouldn't be touched.) ACE-SPEC energies (Neo Upper,
                // Legacy Energy) are excluded — they're single-of by
                // format rule and shape the deck's energy economy.
                const energyDemoteCandidates = entries
                    .filter(e => isEnergyEntry(e))
                    .filter(e => !e.card._isAceSpec && !e.card._isPinned && !e.card._isSkeletonLocked && !e.card._isEnergyBudgetAllocated && !e.card._isStadiumBudgetAllocated && !e.card._isPokemonLineLocked)
                    .filter(e => {
                        const cn = String(e.card.card_name || '').toLowerCase().trim();
                        const stat = conditionalAvgs.get(cn);
                        if (!stat || stat.presence < 3) return e.count > 1; // unknown energy: keep at 1+
                        const perCardTarget = Math.max(0, Math.round(stat.avg));
                        return e.count > perCardTarget;
                    })
                    .sort((a, b) => {
                        // Prefer demoting energies that are MOST over
                        // their per-card target (largest excess first).
                        const aStat = conditionalAvgs.get(String(a.card.card_name || '').toLowerCase().trim());
                        const bStat = conditionalAvgs.get(String(b.card.card_name || '').toLowerCase().trim());
                        const aExcess = (a.count || 0) - (aStat ? Math.round(aStat.avg) : 0);
                        const bExcess = (b.count || 0) - (bStat ? Math.round(bStat.avg) : 0);
                        return bExcess - aExcess;
                    });
                if (energyDemoteCandidates.length === 0) break;

                // Find a non-energy non-Stage-1 card that could
                // accept a bump. Prefer high-remainder un-bumped
                // cards (TECH last via reverse sort). Per-card cap:
                // a card at-or-above its own conditional target
                // (round(avg)) shouldn't be pushed further — N's
                // Zoroark + Unfair Stamp regression had Ceiling
                // bumping Ultra Ball 2→3 even though Ultra Ball's
                // own conditional avg is 1.88 → target 2.
                const bumpCandidates = entries
                    .filter(e => !isEnergyEntry(e))
                    .filter(e => Number.isFinite(e.card._lrmRemainder) && e.card._lrmRemainder > 0)
                    .filter(e => (e.card.consistencyScore || 0) >= 25)  // viable cards only
                    .filter(e => {
                        const legalMax = e.card._legalMax || (helpers && helpers.getLegalMax ? helpers.getLegalMax(e.card.card_name, e.card) : 4);
                        return e.count < legalMax;
                    })
                    .filter(e => {
                        const cn = String(e.card.card_name || '').toLowerCase().trim();
                        const stat = conditionalAvgs.get(cn);
                        if (!stat || stat.presence < 3) return true; // unknown card — no per-card cap
                        const perCardTarget = Math.max(1, Math.round(stat.avg));
                        return e.count < perCardTarget;
                    })
                    .sort((a, b) => {
                        // Tier order: CORE first, then MID, then TECH.
                        const tierOrder = { CORE: 0, MID: 1, TECH: 2 };
                        const ta = tierOrder[a.card._cardFunctionTier] != null ? tierOrder[a.card._cardFunctionTier] : 1;
                        const tb = tierOrder[b.card._cardFunctionTier] != null ? tierOrder[b.card._cardFunctionTier] : 1;
                        if (ta !== tb) return ta - tb;
                        return (b.card._lrmRemainder || 0) - (a.card._lrmRemainder || 0);
                    });

                const demote = energyDemoteCandidates[0];
                if (bumpCandidates.length === 0) {
                    // No bump target — just trim the energy without a
                    // replacement. Total deck size will drop; an outer
                    // safety net should re-fill.
                    demote.count -= 1;
                    removed += 1;
                    log({ type: 'energy_ceiling_trim', demoted: demote.card.card_name, target });
                    if (demote.count <= 0) {
                        const idx = entries.indexOf(demote);
                        if (idx >= 0) entries.splice(idx, 1);
                    }
                    continue;
                }
                const bump = bumpCandidates[0];
                demote.count -= 1;
                bump.count += 1;
                removed += 1;
                log({
                    type: 'energy_ceiling',
                    demoted: demote.card.card_name,
                    bumped: bump.card.card_name,
                    target,
                });
                if (demote.count <= 0) {
                    const idx = entries.indexOf(demote);
                    if (idx >= 0) entries.splice(idx, 1);
                }
            }

            const after = entries
                .filter(e => isEnergyEntry(e))
                .reduce((s, e) => s + (e.count || 0), 0);
            return { removed, target, before, after };
        }
        if (typeof window !== 'undefined') window._enforceEnergyCeiling = _enforceEnergyCeiling;

        // ────────────────────────────────────────────────────────────
        // BUILD QUALITY AUDIT — surfaces the principles from the
        // "Most Consistency List" doctrine to the user. Doesn't change
        // the build; produces structured findings (severity, message)
        // that the build-info modal renders so the user can see whether
        // the produced list lines up with the doctrine on:
        //
        //   • Energy economy  (modern norm 7–11 cards; flagged if outside)
        //   • Stadium bump    (decks running Colorless ability engines —
        //                     Drakloak, Dudunsparce, Fezandipiti, Meowth ex,
        //                     Noctowl — must run their own stadium to
        //                     "bump" Team Rocket's Watchtower; without
        //                     one their entire draw engine collapses if
        //                     Watchtower hits the table)
        //   • Mega-ex prizing (3-prize attackers like Mega Lucario / Zygarde
        //                     / Starmie / Charizard X make any KO twice as
        //                     punishing — flag the Hero's Cape ACE-SPEC as
        //                     a recommended defensive tech)
        //   • Opening hand    (hypergeometric P(≥1 basic) and P(at least
        //                     one core attacker) — sub-60% should bump
        //                     the basic count up)
        //
        // Pure helper: takes a finalized deck (consistencyDeck-shape:
        // [{ card, count }, ...]). Returns { findings: [{level, message,
        // hint}] }. No DOM, no network, fully testable.
        // ────────────────────────────────────────────────────────────
        const _COLORLESS_ABILITY_ENGINES = new Set([
            "drakloak",        // Recon Directive — top-2 filter draw
            "dudunsparce",     // Run Away Draw — refresh + cycle
            "dudunsparce ex",
            "fezandipiti ex",  // Flip the Script — revenge draw
            "meowth ex",       // Last-Ditch Catch — supporter tutor
            "noctowl",         // Item tutor lines
            "bibarel",         // Industrious Incisors — legacy draw
        ]);
        const _MEGA_EX_PATTERN = /^mega\s+.+\s+ex$/i;
        const _STADIUM_TYPE_PATTERN = /\bstadium\b/i;
        const _BASIC_POKEMON_PATTERN = /\bbasic\b/i;
        const _BASIC_ENERGY_PATTERN = /\b(basis-energie|basic energy)\b/i;
        const _SPECIAL_ENERGY_PATTERN = /\bspecial energy\b/i;
        const _ENERGY_TYPE_PATTERN = /\benergy\b/i;

        function _binomialChoose(n, k) {
            // n choose k as an exact integer-valued float; n,k assumed
            // small enough (≤60) that no overflow happens.
            if (k < 0 || k > n) return 0;
            if (k === 0 || k === n) return 1;
            k = Math.min(k, n - k);
            let acc = 1;
            for (let i = 0; i < k; i++) acc = acc * (n - i) / (i + 1);
            return acc;
        }

        function _probAtLeastOneInOpening(deckSize, copies, handSize) {
            // Hypergeometric P(X ≥ 1) = 1 - C(deck-copies, hand) / C(deck, hand).
            // Returns 0 when copies==0 or copies > deck-hand+0 (>= guaranteed).
            if (deckSize <= 0 || copies <= 0 || handSize <= 0) return 0;
            if (copies + handSize > deckSize) return 1;
            return 1 - _binomialChoose(deckSize - copies, handSize) / _binomialChoose(deckSize, handSize);
        }

        function _isBasicPokemonEntry(entry) {
            const c = entry && entry.card;
            if (!c) return false;
            const t = String(c.type || c.card_type || '').toLowerCase();
            // Type field for basic Pokémon usually contains "Basic" without
            // "Energy" (Basic energies show as "Basis-Energie" / "Basic Energy").
            if (!_BASIC_POKEMON_PATTERN.test(t)) return false;
            if (_ENERGY_TYPE_PATTERN.test(t)) return false;
            return true;
        }

        function _isEnergyEntry(entry) {
            const c = entry && entry.card;
            if (!c) return false;
            const t = String(c.type || c.card_type || '').toLowerCase();
            return _BASIC_ENERGY_PATTERN.test(t) || _SPECIAL_ENERGY_PATTERN.test(t);
        }

        function _isStadiumEntry(entry) {
            const c = entry && entry.card;
            if (!c) return false;
            const t = String(c.type || c.card_type || '').toLowerCase();
            return _STADIUM_TYPE_PATTERN.test(t);
        }

        /* BEFUND B5 (07.09.2026): DER RUECKFALL DARF NICHT STUMM SEIN.
         *
         * Erreicht ein Archetyp die Stichprobenuntergrenze des
         * MostConsistencyBuilder nicht (MIN_WEIGHTED_LISTS, Stand 3),
         * lehnt der Y.2-Pfad ab und die Legacy-Stufen bauen weiter. Das
         * Ergebnis ist ein vollstaendiges 60-Karten-Deck — und bis heute
         * stand nirgends, dass es NICHT auf den Praesenzlisten steht,
         * fuer die der Nutzer den Archetyp gewaehlt hat.
         *
         * Gemessen am 07.09.2026 (siehe die Notiz an der Ablehnung in
         * _runMostConsistencyBuilderPath): das betrifft 15 der 27
         * Archetypen, die ueberhaupt Listen im Formatfenster haben.
         *
         * Die Schwelle wird NICHT angefasst. Der Bau bleibt, wie er ist.
         * Dazu kommt nur dieser Befund, mit der TATSAECHLICHEN
         * Listenzahl — eine Warnung ohne Nenner waere wieder nur ein
         * Gefuehl.
         *
         * Kein i18n-Schluessel (js/i18n.js gehoert einem anderen
         * Arbeitspaket): zweisprachig inline ueber getLang().
         *
         * @param {{archetyp:string, n_lists:number, schwelle:number|null}} mv
         * @returns {{level:string,key:string,message:string,hint:string}|null}
         */
        function _duenneBasisBefund(mv) {
            if (!mv) return null;

            /* BEFUND B2 (07.09.2026, Nachpruefung): DIE ZAHL WAR ABGESCHRIEBEN.
             *
             * Im Kommentar an der Ablehnung stand "elf mit EINER Liste, vier
             * mit zweien". Nachgezaehlt an data/tournament_decklists_per_player.csv
             * (Feld deck_archetype, Fenstergrenze ueber Feld tournament_date
             * gegen in_person_legal_date = 2026-07-31 aus
             * data/format_window.json) sind es ZEHN und FUENF: von 1.201
             * Listen bleiben 143 im Fenster, verteilt auf 27 Archetypen, 15
             * davon unter MIN_WEIGHTED_LISTS = 3.
             *
             * Die Zahl war nie falsch gerechnet — sie war einmal gemessen und
             * danach stehen geblieben, waehrend der Wochenlauf die Verteilung
             * verschoben hat. Genau deshalb steht sie jetzt NICHT mehr im
             * Text, sondern wird zur Laufzeit gezaehlt
             * (MostConsistencyBuilder.bestandsLage, js/deck-builder-consistency.js)
             * und der Satz nennt die Datei, aus der sie kommt. Veralten kann
             * er damit nicht mehr; fehlt die Messung, faellt der Satz weg,
             * statt eine alte Zahl zu behaupten.
             *
             * @param {object|null} lage  Rueckgabe von bestandsLage()
             * @param {boolean} de
             * @returns {string} '' wenn nichts gemessen wurde
             */
            function _bestandsLageSatz(lage, de) {
                if (!lage || !(Number(lage.archetypen) > 0)) return '';
                const v = lage.verteilung || {};
                const teile = Object.keys(v)
                    .map(Number)
                    .filter(k => Number.isFinite(k) && k > 0)
                    .sort((a, b) => a - b)
                    .map(k => de
                        ? `${v[k]} auf ${k === 1 ? 'einer Liste' : k + ' Listen'}`
                        : `${v[k]} on ${k === 1 ? 'one list' : k + ' lists'}`);
                const aufteilung = teile.length ? ` (${teile.join(', ')})` : '';
                const fenster = lage.min_date
                    ? (de ? `im Formatfenster ab ${lage.min_date}`
                          : `in the format window from ${lage.min_date}`)
                    : (de ? 'im gesamten Listenbestand' : 'across the whole stock of lists');
                const felder = (lage.felder || []).join(', ');
                const grenze = lage.min_date
                    ? (de ? ', Fenstergrenze in_person_legal_date aus data/format_window.json'
                          : ', window bound in_person_legal_date from data/format_window.json')
                    : '';
                return de
                    ? `Das betrifft nicht nur diesen Archetyp: ${fenster} liegen `
                      + `${lage.listen_im_fenster} von ${lage.listen_gesamt} Day-2-Listen `
                      + `auf ${lage.archetypen} Archetypen, ${lage.unter_schwelle} davon `
                      + `unter der Schwelle${aufteilung}. Zur Laufzeit gezählt aus `
                      + `${lage.quelle} (Felder ${felder})${grenze}.`
                    : `This is not limited to this archetype: ${fenster} there are `
                      + `${lage.listen_im_fenster} of ${lage.listen_gesamt} Day 2 lists `
                      + `across ${lage.archetypen} archetypes, ${lage.unter_schwelle} of them `
                      + `below the threshold${aufteilung}. Counted at runtime from `
                      + `${lage.quelle} (fields ${felder})${grenze}.`;
            }

            const n = Number(mv.n_lists || 0);
            /* BEFUND B3 (07.09.2026, Nachpruefung): hier stand
               `Number.isFinite(Number(mv.schwelle))`. `Number(null)` ist 0
               und `Number.isFinite(0)` ist wahr — eine FEHLENDE Schwelle
               kam damit als Zahl durch, und auf dem Bildschirm stand
               "nötig sind 0". Das liest sich wie eine Aussage ueber den
               Bau ("null Listen haetten gereicht"), ist aber nur eine
               Luecke in den Daten.

               Geprueft wird deshalb der WERT, nicht sein
               Number()-Schatten: null, undefined und der leere String
               (auch mit Leerzeichen) sind keine Schwelle, und eine
               Schwelle von 0 oder darunter ist keine — unter ihr koennte
               der Bau gar nicht erst abgelehnt worden sein. In allen
               diesen Faellen sagt der Text, dass die Schwelle fehlt,
               statt eine 0 hinzuschreiben. */
            const _rohSchwelle = mv.schwelle;
            const _leerString = typeof _rohSchwelle === 'string'
                && _rohSchwelle.trim() === '';
            const schwelle = (_rohSchwelle === null || _rohSchwelle === undefined
                || _leerString || typeof _rohSchwelle === 'boolean'
                || !Number.isFinite(Number(_rohSchwelle))
                || Number(_rohSchwelle) <= 0)
                ? null : Number(_rohSchwelle);
            const de = (typeof getLang === 'function' && getLang() === 'de');
            const arch = String(mv.archetyp || '').trim();
            const listen = de
                ? (n === 1 ? '1 Day-2-Liste' : `${n} Day-2-Listen`)
                : (n === 1 ? '1 Day 2 list' : `${n} Day 2 lists`);
            const wer = arch ? (de ? ` für „${arch}“` : ` for "${arch}"`) : '';
            const lageSatz = _bestandsLageSatz(mv.lage, de);
            return {
                level: 'warn',
                key:   'praesenzbasis_unter_mindestzahl',
                message: de
                    ? `Gebaut, ohne dass die Mindestzahl erreicht war: im Formatfenster liegen`
                      + `${wer} nur ${listen}`
                      + (schwelle != null
                            ? `, nötig sind ${schwelle}`
                            : ', keine Schwelle hinterlegt')
                      + '.'
                    : `Built without reaching the minimum sample: the format window holds`
                      + `${wer} only ${listen}`
                      + (schwelle != null
                            ? `, ${schwelle} are required`
                            : ', no threshold on record')
                      + '.',
                hint: (de
                    ? 'Dieser Bau kommt deshalb NICHT aus den Decklisten vor Ort, sondern '
                      + 'aus den aggregierten Archetyp-Shares (Legacy-Stufen). Die '
                      + 'Schwelle bleibt unverändert — sie ist eine '
                      + 'Stichprobenuntergrenze, keine Aussage über das Deck.'
                    : 'This build therefore does NOT come from the in-person decklists but '
                      + 'from the aggregated archetype shares (legacy stages). The '
                      + 'threshold is unchanged — it is a sample-size floor, not a '
                      + 'statement about the deck.')
                    + (lageSatz ? ' ' + lageSatz : ''),
            };
        }
        if (typeof window !== 'undefined') window._duenneBasisBefund = _duenneBasisBefund;

        function _buildQualityAudit(consistencyDeck) {
            const findings = [];
            if (!Array.isArray(consistencyDeck) || consistencyDeck.length === 0) {
                return { findings };
            }

            const deckSize = consistencyDeck.reduce((s, e) => s + (e.count || 0), 0);

            // 1. Energy economy — modern norm 7–11.
            const totalEnergies = consistencyDeck
                .filter(_isEnergyEntry)
                .reduce((s, e) => s + (e.count || 0), 0);
            if (totalEnergies < 7) {
                findings.push({
                    level: 'warn',
                    key: 'energy_low',
                    message: t('audit.energyRange').replace('{n}', String(totalEnergies)),
                    hint: t('audit.energyLowHint'),
                });
            } else if (totalEnergies > 11) {
                findings.push({
                    level: 'warn',
                    key: 'energy_high',
                    message: t('audit.energyRange').replace('{n}', String(totalEnergies)),
                    hint: t('audit.energyHighHint'),
                });
            } else {
                findings.push({
                    level: 'info',
                    key: 'energy_ok',
                    message: t('audit.energyOk').replace('{n}', String(totalEnergies)),
                });
            }

            // 2. Stadium bump — colorless ability engines need own stadium.
            const colorlessEngineNames = consistencyDeck
                .map(e => String(e.card && e.card.card_name || '').trim().toLowerCase())
                .filter(n => _COLORLESS_ABILITY_ENGINES.has(n));
            const hasOwnStadium = consistencyDeck.some(_isStadiumEntry);
            if (colorlessEngineNames.length > 0 && !hasOwnStadium) {
                findings.push({
                    level: 'warn',
                    key: 'stadium_missing',
                    message: t('audit.stadiumMissing')
                        .replace('{names}', [...new Set(colorlessEngineNames)].join(', ')),
                    hint: t('audit.stadiumMissingHint'),
                });
            }

            // 3. Mega-ex prize math.
            const megaEx = consistencyDeck.find(e => _MEGA_EX_PATTERN.test(String(e.card && e.card.card_name || '').trim()));
            if (megaEx) {
                const heroCape = consistencyDeck.some(e => /^hero'?s cape$/i.test(String(e.card && e.card.card_name || '').trim()));
                findings.push({
                    level: heroCape ? 'info' : 'warn',
                    key: 'mega_ex_prizing',
                    message: t('audit.megaExPrizing').replace('{name}', megaEx.card.card_name),
                    hint: heroCape ? t('audit.megaExWithCape') : t('audit.megaExNoCape'),
                });
            }

            // 4. Opening-hand probability — hypergeometric P(≥1 basic in 7).
            // Counts ALL basic Pokémon (any type) in the deck.
            const totalBasics = consistencyDeck
                .filter(_isBasicPokemonEntry)
                .reduce((s, e) => s + (e.count || 0), 0);
            const pBasic = _probAtLeastOneInOpening(deckSize || 60, totalBasics, 7);
            const pctBasic = Math.round(pBasic * 100);
            // Doctrine: 7–11 Basics → ~60–80% Keep-Rate is the modern
            // optimum. Anything ≥70% is healthy; 50–69% means too many
            // Mulligans (gives the opponent free cards every game);
            // <50% is a structural defect.
            findings.push({
                level: pctBasic >= 70 ? 'info' : (pctBasic >= 50 ? 'warn' : 'crit'),
                key: 'opening_basic_prob',
                message: t('audit.openingBasic')
                    .replace('{pct}', String(pctBasic))
                    .replace('{n}', String(totalBasics)),
                hint: pctBasic < 70 ? t('audit.openingBasicHint') : undefined,
            });

            // 5. Single-of irreplaceables → Exchange Ticket recommendation.
            // ACE-SPECs are inherently 1-of; if Exchange Ticket isn't in the
            // deck, the build is one bad prize away from collapse.
            const aceSpecEntry = consistencyDeck.find(e => {
                const r = String(e.card && e.card.rarity || '').toUpperCase();
                if (r.includes('ACE SPEC')) return true;
                if (Array.isArray(e.card && e.card.rules)) {
                    return e.card.rules.some(rl => String(rl).toUpperCase().includes('ACE SPEC'));
                }
                return false;
            });
            const hasExchangeTicket = consistencyDeck.some(e => /^exchange ticket$/i.test(String(e.card && e.card.card_name || '').trim()));
            if (aceSpecEntry && !hasExchangeTicket) {
                findings.push({
                    level: 'info',
                    key: 'exchange_ticket_missing',
                    message: t('audit.singleOfRisk').replace('{name}', aceSpecEntry.card.card_name),
                    hint: t('audit.singleOfRiskHint'),
                });
            }

            return { findings };
        }
        if (typeof window !== 'undefined') window._buildQualityAudit = _buildQualityAudit;

        // Parse any tournament_date format used across sources:
        //   - ISO "YYYY-MM-DD"                  → online_tournament_dated_cards
        //   - English ordinal "25th April 2026" → tournament_cards_data_cards (Major)
        //   - German numeric "02.05.2026"       → city_league_analysis (JP)
        // Returns Date (UTC) or null.
        //
        // Implementation note: all three formats are handled by
        // parseJapaneseDate (it strips ordinal suffixes, then splits on
        // [.\s] and looks up English+German month names). Calling
        // parseEnglishTournamentDate first would mis-parse the German
        // dot-format because new Date("02.05.2026") interprets it as
        // MM.DD/YYYY → Feb 5 instead of May 2.
        function _parseAnyTournamentDate(rawDate) {
            if (!rawDate) return null;
            const s = String(rawDate).trim();
            if (!s) return null;
            if (typeof parseJapaneseDate === 'function') {
                const iso = parseJapaneseDate(s);
                if (iso) {
                    const d = new Date(iso + 'T00:00:00Z');
                    return isNaN(d.getTime()) ? null : d;
                }
            }
            return null;
        }

        // Aggregate one date-tagged tournament source into per-card weighted
        // numerator + a shared denominator. Returns null when the source has
        // no usable rows for this archetype, so the caller can fall back to
        // baseline share.
        //
        // mode='aggregate' (default):
        //   Each row is already an archetype-aggregate at the tournament —
        //   total_decks_in_archetype is the real per-tournament total and
        //   deck_inclusion_count is "of those N decks, how many ran this
        //   card". Used by online_tournament_dated_cards.csv and the JP
        //   city_league_analysis rows.
        //
        // mode='snapshot':
        //   Each row's `archetype` field is a unique-per-deck identifier
        //   (Major source uses a price-tag suffix like
        //   "Cynthia's Garchomp27.91$22.10€"; same archetype + same
        //   tournament with different prices = different deck snapshots,
        //   each carrying total_decks_in_archetype=1). The real
        //   per-tournament total is the count of distinct (tid, archRaw)
        //   pairs, and a card's inclusion count is the number of those
        //   pairs whose row-set contains the card. Without this branch
        //   every card present in any snapshot collapses to 100 % share
        //   (the dec-2026 build regression).
        //
        // archetypeFieldNormalizer is for stripping snapshot-specific
        // suffixes (price-tag for Major) before the archetype matcher runs;
        // Online + JP rows pass through clean.
        function _aggregateWeightedSource(rows, archetypeKey, sourceWeight, todayMs, archetypeFieldNormalizer, mode, attendanceWeightFn) {
            if (!Array.isArray(rows) || rows.length === 0) return null;
            const matcher = (typeof window.normalizeArchetypeForMatch === 'function')
                ? window.normalizeArchetypeForMatch
                : (s) => (s || '').toLowerCase().trim();
            // DA-109: „GROUP:A|B“ sind mehrere japanische Fassungen mit demselben Namen. Jede zaehlt je Turnier
            // mit ihrer eigenen Listenzahl; der Schluessel traegt dann den Namen mit.
            const istGruppe = /^GROUP:/.test(String(archetypeKey || ''));
            const targetKeys = new Set(String(archetypeKey || '').replace(/^GROUP:/, '').split('|').map(matcher).filter(Boolean));
            if (!targetKeys.size) return null;
            const aggregationMode = (mode === 'snapshot') ? 'snapshot' : 'aggregate';
            // W3 Phase 1 — per-tournament attendance weight multiplier.
            // Online sources pass `_onlineAttendanceWeight` so events with
            // ≥ ONLINE_ATTENDANCE_TIER_THRESHOLD players (default 250)
            // count at 0.8× while smaller events count at 0.2× — keeps
            // small-event signal for rogue-deck detection without letting
            // them dominate per-card averages. Major + City League pass
            // undefined (no per-event attendance modulation; their source
            // weights already encode quality).
            const _attWeight = typeof attendanceWeightFn === 'function' ? attendanceWeightFn : null;

            if (aggregationMode === 'snapshot') {
                // (tid, archRaw) — one entry per distinct deck snapshot.
                const deckMeta = new Map();        // deckKey → { weight, ageDays, tid }
                const cardDecks = new Map();       // cardName_lower → Set<deckKey>

                rows.forEach(row => {
                    const archRaw = row.archetype || '';
                    const archForMatch = archetypeFieldNormalizer
                        ? archetypeFieldNormalizer(archRaw)
                        : archRaw;
                    if (!targetKeys.has(matcher(archForMatch))) return;

                    const tid = String(row.tournament_id || row.tournament_name || '').trim();
                    if (!tid) return;
                    const deckKey = tid + '||' + archRaw;

                    if (!deckMeta.has(deckKey)) {
                        const d = _parseAnyTournamentDate(row.tournament_date || row.date || '');
                        if (!d) return;
                        const ageDays = Math.max(0, (todayMs - d.getTime()) / 86400000);
                        const attMult = _attWeight ? _attWeight(row.total_players) : 1.0;
                        const weight = _recencyWeight(ageDays) * (sourceWeight || 1.0) * attMult;
                        deckMeta.set(deckKey, { weight, ageDays, tid });
                    }

                    const cardName = (row.card_name || row.full_card_name || '').toString().trim().toLowerCase();
                    if (!cardName) return;
                    const inclusion = parseInt(row.deck_inclusion_count || row.deck_count || 0, 10) || 0;
                    if (inclusion <= 0) return;

                    if (!cardDecks.has(cardName)) cardDecks.set(cardName, new Set());
                    cardDecks.get(cardName).add(deckKey);
                });

                if (deckMeta.size === 0) return null;
                let weightedDenominator = 0;
                const tournamentSet = new Set();
                deckMeta.forEach(m => { weightedDenominator += m.weight; tournamentSet.add(m.tid); });
                if (weightedDenominator <= 0) return null;

                const weightedNumerators = new Map();
                cardDecks.forEach((deckKeys, cardName) => {
                    let num = 0;
                    deckKeys.forEach(deckKey => {
                        const m = deckMeta.get(deckKey);
                        if (m) num += m.weight;
                    });
                    weightedNumerators.set(cardName, num);
                });

                return {
                    weightedNumerators,
                    weightedDenominator,
                    tournamentCount: tournamentSet.size,
                    deckCount: deckMeta.size,
                };
            }

            // aggregate mode (default)
            const tournamentMeta = new Map();      // tid → { weight, archetypeTotal, ageDays }
            const cardByTournament = new Map();    // cardName_lower → Map<tid, inclusionSum>

            rows.forEach(row => {
                const archRaw = archetypeFieldNormalizer
                    ? archetypeFieldNormalizer(row.archetype || '')
                    : (row.archetype || '');
                if (!targetKeys.has(matcher(archRaw))) return;

                const turnier = String(row.tournament_id || row.tournament_name || '').trim();
                if (!turnier) return;
                const tid = istGruppe ? turnier + '||' + archRaw : turnier;
                const cardName = (row.card_name || row.full_card_name || '').toString().trim().toLowerCase();
                if (!cardName) return;

                if (!tournamentMeta.has(tid)) {
                    const d = _parseAnyTournamentDate(row.tournament_date || row.date || '');
                    if (!d) return;
                    const ageDays = Math.max(0, (todayMs - d.getTime()) / 86400000);
                    const archTotal = parseInt(row.total_decks_in_archetype || 0, 10) || 0;
                    if (archTotal <= 0) return;
                    const attMult = _attWeight ? _attWeight(row.total_players) : 1.0;
                    const weight = _recencyWeight(ageDays) * (sourceWeight || 1.0) * attMult;
                    tournamentMeta.set(tid, { weight, archetypeTotal: archTotal, ageDays, turnier });
                }

                const inclusion = parseInt(row.deck_inclusion_count || row.deck_count || 0, 10) || 0;
                if (inclusion <= 0) return;
                if (!cardByTournament.has(cardName)) cardByTournament.set(cardName, new Map());
                const tidMap = cardByTournament.get(cardName);
                tidMap.set(tid, (tidMap.get(tid) || 0) + inclusion);
            });

            if (tournamentMeta.size === 0) return null;

            let weightedDenominator = 0;
            let aggregateDeckCount = 0;
            tournamentMeta.forEach(meta => {
                weightedDenominator += meta.archetypeTotal * meta.weight;
                aggregateDeckCount += meta.archetypeTotal;
            });
            if (weightedDenominator <= 0) return null;

            const weightedNumerators = new Map();
            cardByTournament.forEach((tidMap, cardName) => {
                let num = 0;
                tidMap.forEach((inclusion, tid) => {
                    const meta = tournamentMeta.get(tid);
                    if (!meta) return;
                    const safeInclusion = Math.min(inclusion, meta.archetypeTotal);
                    num += safeInclusion * meta.weight;
                });
                weightedNumerators.set(cardName, num);
            });

            return {
                weightedNumerators,
                weightedDenominator,
                tournamentCount: new Set([...tournamentMeta.values()].map(m => m.turnier)).size,
                deckCount: aggregateDeckCount,
            };
        }
        if (typeof window !== 'undefined') {
            window._aggregateWeightedSource = _aggregateWeightedSource;
            window._parseAnyTournamentDate = _parseAnyTournamentDate;
        }

        // ────────────────────────────────────────────────────────────
        // ACE-SPEC CO-OCCURRENCE — conditional avgCountWhenUsed per ACE-SPEC.
        //
        // Pokémon TCG decks are not a flat distribution: the ACE-SPEC
        // choice meaningfully shifts the rest of the list. Cynthia's
        // Garchomp ex is the textbook case — Neo Upper Energy lists run
        // ~4 Basic Fighting + ~3 Rocky (Neo Upper covers a 1-energy
        // attack), while Unfair Stamp lists run ~5 Basic + ~3 Rocky
        // (no energy substitution available, so more raw energies).
        // The global avgCountWhenUsed (4.55 Fighting across ALL Cynthia
        // decks) papers over this and biases the build toward the wrong
        // count for whichever ACE-SPEC was actually picked.
        //
        // This helper buckets the dated CSV by (tournament_id, archetype)
        // — each bucket = one deck — finds the buckets that ran the
        // chosen ACE-SPEC, and computes a per-card "avg copies when used"
        // conditional on that ACE-SPEC. Caller decides whether to swap
        // it in (we do, with a small-sample guard + shift threshold so
        // the override only fires on signals strong enough to matter).
        // ────────────────────────────────────────────────────────────
        function _aceSpecConditionalAvgs(rows, archetypeKey, aceSpecLower, archetypeFieldNormalizer, todayMs) {
            const empty = { conditionalAvgs: new Map(), bucketCount: 0 };
            if (!Array.isArray(rows) || !archetypeKey || !aceSpecLower) return empty;
            const archKey = String(archetypeKey).trim().toLowerCase();
            const aceSpec = String(aceSpecLower).trim().toLowerCase();
            const useRecency = Number.isFinite(todayMs) && todayMs > 0;

            // Bucket rows by (tournament_id, archetype). Each bucket
            // models one deck. Track the bucket's date so we can apply
            // recency-weighting at aggregation time — without it, an old
            // 2-Rocky-Energy deck (April 1) and a recent 4-Rocky-Energy
            // deck (May 5) average to ~3 Rocky, hiding the real meta
            // shift the recent decks already encoded.
            const buckets = new Map();
            const bucketDates = new Map();
            for (const r of rows) {
                if (!r) continue;
                const archRaw = String(r.archetype || '');
                const archNorm = archetypeFieldNormalizer ? archetypeFieldNormalizer(archRaw) : archRaw;
                if (archNorm.trim().toLowerCase() !== archKey) continue;
                const tid = r.tournament_id || '';
                const cn = String(r.card_name || '').trim().toLowerCase();
                if (!tid || !cn) continue;
                const avgRaw = parseLocaleNumber(r.average_count || '0', 0);
                if (!Number.isFinite(avgRaw) || avgRaw <= 0) continue;
                const k = `${tid}|${archNorm}`;
                if (!buckets.has(k)) buckets.set(k, new Map());
                buckets.get(k).set(cn, avgRaw);
                if (!bucketDates.has(k)) {
                    const dateRaw = r.tournament_date || '';
                    const parsed = dateRaw ? Date.parse(dateRaw) : NaN;
                    if (Number.isFinite(parsed)) bucketDates.set(k, parsed);
                }
            }

            // Find buckets that contain the chosen ACE-SPEC, paired with
            // their date for recency weighting.
            const matching = [];
            for (const [k, cards] of buckets.entries()) {
                if (!cards.has(aceSpec)) continue;
                matching.push({ cards, dateMs: bucketDates.get(k) });
            }
            if (matching.length === 0) return empty;

            // Per-card avg "when used", recency-weighted by tournament age.
            // sum_w(card) = Σ(avg × weight) over buckets containing card
            // weight_sum(card) = Σ(weight) over those same buckets
            // conditional_avg = sum_w / weight_sum
            // Without todayMs we fall back to uniform weights (legacy
            // behaviour preserved for tests that exercise the helper
            // without a clock).
            const sums = new Map();
            const weights = new Map();
            const presence = new Map();
            for (const { cards, dateMs } of matching) {
                let weight = 1.0;
                if (useRecency && Number.isFinite(dateMs)) {
                    const ageDays = Math.max(0, Math.floor((todayMs - dateMs) / 86400000));
                    weight = _recencyWeight(ageDays);
                }
                for (const [cn, avg] of cards) {
                    sums.set(cn, (sums.get(cn) || 0) + avg * weight);
                    weights.set(cn, (weights.get(cn) || 0) + weight);
                    presence.set(cn, (presence.get(cn) || 0) + 1);
                }
            }

            const conditionalAvgs = new Map();
            for (const [cn, sum] of sums) {
                const w = weights.get(cn) || 1;
                conditionalAvgs.set(cn, { avg: sum / w, presence: presence.get(cn) || 0 });
            }
            return { conditionalAvgs, bucketCount: matching.length };
        }
        if (typeof window !== 'undefined') window._aceSpecConditionalAvgs = _aceSpecConditionalAvgs;

        // Multi-source variant: merge ACE-conditional aggregates across
        // Online + Major data with a per-source weight.  Audit Phase 6
        // PR2 (Fix C) requires Major data to dominate the conditional
        // avg — the previous single-source version ignored Major
        // entirely and let a 5-deck Online-Max-Belt subset (where 4 of
        // 5 happened to run 2× Wally's Compassion) push the
        // conditional avg to 1.92, overriding the cross-source baseline
        // of 1.26 even though Major decks consistently played 1.0-1.27
        // copies.
        //
        // ``sources`` shape:
        //   [{ rows, sourceWeight, archetypeFieldNormalizer? }, ...]
        // The weight is applied AS A MULTIPLIER on top of the recency
        // decay, so a Major bucket at age 7 (recency 1.0, source 1.5)
        // contributes 1.5× as much as an Online bucket at the same
        // recency. Falls back to single-source behavior when only one
        // source has data.
        function _aceSpecConditionalAvgsMulti(sources, archetypeKey, aceSpecLower, todayMs) {
            const empty = { conditionalAvgs: new Map(), bucketCount: 0 };
            if (!Array.isArray(sources) || sources.length === 0 || !archetypeKey || !aceSpecLower) return empty;
            const archKey = String(archetypeKey).trim().toLowerCase();
            const aceSpec = String(aceSpecLower).trim().toLowerCase();
            const useRecency = Number.isFinite(todayMs) && todayMs > 0;

            // Per-bucket card-avg map AND per-bucket effective weight
            // (source-weight × attendance-weight, computed at bucket build
            // time so the recency loop just multiplies in recency last).
            const buckets = new Map();
            const bucketDates = new Map();
            const bucketEffectiveWeight = new Map();
            for (const src of sources) {
                if (!src || !Array.isArray(src.rows) || src.rows.length === 0) continue;
                const sourceWeight = Number.isFinite(src.sourceWeight) && src.sourceWeight > 0
                    ? src.sourceWeight : 1.0;
                const normalizer = src.archetypeFieldNormalizer;
                // W3 Phase 1 — Per-source attendance weighting toggle.
                // When `applyAttendanceWeight=true`, each bucket's effective
                // weight gets multiplied by _onlineAttendanceWeight(total_players),
                // so small Online events (<250 players) contribute at 0.2×
                // while big events count at 0.8×. Major sources omit this
                // flag — their source-weight (3.0×) already encodes quality
                // and all regionals are >1000 players anyway.
                const applyAttendance = Boolean(src.applyAttendanceWeight)
                    && typeof window !== 'undefined'
                    && typeof window._onlineAttendanceWeight === 'function';
                for (const r of src.rows) {
                    if (!r) continue;
                    const archRaw = String(r.archetype || '');
                    const archNorm = normalizer ? normalizer(archRaw) : archRaw;
                    if (archNorm.trim().toLowerCase() !== archKey) continue;
                    const tid = r.tournament_id || '';
                    const cn = String(r.card_name || '').trim().toLowerCase();
                    if (!tid || !cn) continue;
                    const avgRaw = parseLocaleNumber(r.average_count || '0', 0);
                    if (!Number.isFinite(avgRaw) || avgRaw <= 0) continue;
                    // Bucket key namespaced by source-weight so the same
                    // tournament_id appearing in both sources (unlikely
                    // but possible if Major + Online share IDs) doesn't
                    // collapse to one bucket.
                    const k = `${sourceWeight}|${tid}|${archNorm}`;
                    if (!buckets.has(k)) buckets.set(k, new Map());
                    buckets.get(k).set(cn, avgRaw);
                    if (!bucketDates.has(k)) {
                        const dateRaw = r.tournament_date || '';
                        const parsed = dateRaw ? Date.parse(dateRaw) : NaN;
                        if (Number.isFinite(parsed)) bucketDates.set(k, parsed);
                    }
                    if (!bucketEffectiveWeight.has(k)) {
                        const attMult = applyAttendance
                            ? window._onlineAttendanceWeight(r.total_players)
                            : 1.0;
                        bucketEffectiveWeight.set(k, sourceWeight * attMult);
                    }
                }
            }

            // Find buckets that contain the chosen ACE-SPEC.
            const matching = [];
            for (const [k, cards] of buckets.entries()) {
                if (!cards.has(aceSpec)) continue;
                matching.push({
                    cards,
                    dateMs: bucketDates.get(k),
                    effectiveWeight: bucketEffectiveWeight.get(k) || 1.0,
                });
            }
            if (matching.length === 0) return empty;

            const sums = new Map();
            const weights = new Map();
            const presence = new Map();
            for (const { cards, dateMs, effectiveWeight } of matching) {
                let recency = 1.0;
                if (useRecency && Number.isFinite(dateMs)) {
                    const ageDays = Math.max(0, Math.floor((todayMs - dateMs) / 86400000));
                    recency = _recencyWeight(ageDays);
                }
                const w = recency * effectiveWeight;
                for (const [cn, avg] of cards) {
                    sums.set(cn, (sums.get(cn) || 0) + avg * w);
                    weights.set(cn, (weights.get(cn) || 0) + w);
                    presence.set(cn, (presence.get(cn) || 0) + 1);
                }
            }

            const conditionalAvgs = new Map();
            for (const [cn, sum] of sums) {
                const w = weights.get(cn) || 1;
                conditionalAvgs.set(cn, { avg: sum / w, presence: presence.get(cn) || 0 });
            }
            return { conditionalAvgs, bucketCount: matching.length };
        }
        if (typeof window !== 'undefined') window._aceSpecConditionalAvgsMulti = _aceSpecConditionalAvgsMulti;

        // ────────────────────────────────────────────────────────────
        // W3 Phase 2 — STRUCTURAL SKELETON DETECTION
        //
        // Computes the "structural skeleton" of an archetype + ACE-SPEC
        // combination: cards that appear in ≥SKELETON_INCLUSION of all
        // Major Day-2 buckets with avg-when-used ≥SKELETON_AVG copies.
        // These are the cards every list runs at near-maximum count
        // (Riolu, Ultra Ball, Lillie's Determination for Lucario+MaxBelt;
        // Fighting Energy at 9.5 avg too). Stage 0 pins them at 4-of so
        // downstream demote / trim / LRM passes can't accidentally drop
        // them below 4 — same protection pattern as _isAceSpec /
        // _isPinned, but driven by data instead of user input.
        //
        // Major-ONLY by design: Online's small-event tail is too noisy
        // for a 90% inclusion threshold to mean anything (5-deck Wally
        // subset of 20 Online Lucario lists isn't representative).
        // Major-gated: returns empty Set when no current-format Major
        // chunk exists (no-op for first ~2 weeks after rotation).
        //
        // Sample-size guard: needs ≥SKELETON_MIN_BUCKETS matching
        // buckets before any card qualifies. With 3 buckets the 90%
        // threshold effectively means "all 3" (since 2/3 = 67%). With
        // 4 Majors (current EN season) it also means "all 4". The
        // threshold only loosens once we have ≥10 majors.
        // ────────────────────────────────────────────────────────────
        const SKELETON_INCLUSION = 0.90;
        const SKELETON_AVG = 3.5;
        const SKELETON_MIN_BUCKETS = 3;
        function _detectStructuralSkeleton(majorRows, archetypeKey, aceSpecLower, todayMs, archetypeFieldNormalizer) {
            const skeleton = new Set();
            if (!Array.isArray(majorRows) || majorRows.length === 0) return skeleton;
            if (!archetypeKey || !aceSpecLower) return skeleton;
            const archKey = String(archetypeKey).trim().toLowerCase();
            const aceSpec = String(aceSpecLower).trim().toLowerCase();
            const normalizer = typeof archetypeFieldNormalizer === 'function'
                ? archetypeFieldNormalizer
                : (s => s);

            // Build per-(tournament_id, archetype) buckets — one bucket
            // per distinct Major Day-2 deck snapshot. Energy-type rows
            // (basic + special) and Stadium rows are EXCLUDED at the
            // row level — energies go through Phase 3's Energy-Budget,
            // stadiums through Phase 4's Stadium-Budget. Phase 2 owns
            // structural Pokémon and consistent trainer counts only.
            const buckets = new Map();
            for (const r of majorRows) {
                if (!r) continue;
                const archRaw = String(r.archetype || '');
                const archNorm = normalizer(archRaw);
                if (archNorm.trim().toLowerCase() !== archKey) continue;
                const tid = r.tournament_id || '';
                const cn = String(r.card_name || '').trim().toLowerCase();
                if (!tid || !cn) continue;
                const typeRaw = String(r.type || '').toLowerCase().trim();
                if (/\b(basic|special)\s*energy\b/.test(typeRaw)) continue;
                if (/\bstadium\b/.test(typeRaw)) continue;
                const avgRaw = parseLocaleNumber(r.average_count || '0', 0);
                if (!Number.isFinite(avgRaw) || avgRaw <= 0) continue;
                const k = `${tid}|${archNorm}`;
                if (!buckets.has(k)) {
                    const dateRaw = r.tournament_date || '';
                    const parsed = dateRaw ? Date.parse(dateRaw) : NaN;
                    buckets.set(k, {
                        cards: new Map(),
                        dateMs: Number.isFinite(parsed) ? parsed : null,
                    });
                }
                buckets.get(k).cards.set(cn, avgRaw);
            }

            // Filter to buckets containing the chosen ACE-SPEC — same
            // bucketing logic as _aceSpecConditionalAvgsMulti so the
            // skeleton is conditional on the build's ACE-SPEC pick.
            const matching = [];
            for (const b of buckets.values()) {
                if (b.cards.has(aceSpec)) matching.push(b);
            }
            if (matching.length < SKELETON_MIN_BUCKETS) return skeleton;

            // Recency-weighted inclusion rate + avg per card. Recency
            // weighting matches the rest of the pipeline — newer Majors
            // count more than older ones.
            const cardStats = new Map();
            let totalWeight = 0;
            const useRecency = Number.isFinite(todayMs) && todayMs > 0;
            for (const b of matching) {
                let recency = 1.0;
                if (useRecency && Number.isFinite(b.dateMs)) {
                    const ageDays = Math.max(0, Math.floor((todayMs - b.dateMs) / 86400000));
                    recency = _recencyWeight(ageDays);
                }
                totalWeight += recency;
                for (const [cn, avg] of b.cards) {
                    if (cn === aceSpec) continue; // ACE-SPEC slot picker handles its own card
                    if (!cardStats.has(cn)) cardStats.set(cn, { presenceWeight: 0, sumAvgWeight: 0 });
                    const s = cardStats.get(cn);
                    s.presenceWeight += recency;
                    s.sumAvgWeight += avg * recency;
                }
            }
            if (totalWeight === 0) return skeleton;

            for (const [cn, s] of cardStats) {
                const inclusionRate = s.presenceWeight / totalWeight;
                const avgWhenUsed = s.sumAvgWeight / s.presenceWeight;
                if (inclusionRate >= SKELETON_INCLUSION && avgWhenUsed >= SKELETON_AVG) {
                    skeleton.add(cn);
                }
            }
            return skeleton;
        }
        if (typeof window !== 'undefined') window._detectStructuralSkeleton = _detectStructuralSkeleton;

        // ────────────────────────────────────────────────────────────
        // W3 Phase 3 — ENERGY-BUDGET (replaces per-energy rounding)
        //
        // Allocates basic + special energy counts via TOTAL-budget LRM
        // distribution instead of per-card Math.round(avg). The old
        // per-card approach under-allocated when several energies had
        // avgs just below .5 — the audit's canonical regression was:
        //
        //   Fighting 4.44 + Rocky 3.43 = 7.87 total avg
        //   per-card round: 4 + 3 = 7  ← deck-doctrine corridor minimum
        //                              ← but the data says 8
        //   round(sum) + LRM:
        //     budget = clamp(round(7.87), 7, 11) = 8
        //     floor:  Fighting 4, Rocky 3 → baseline 7
        //     fracs:  Fighting 0.44, Rocky 0.43
        //     +1 to Fighting (largest frac)
        //     result: Fighting 5 + Rocky 3 = 8  ✓ matches recent meta lists
        //
        // For Lucario+MaxBelt (TEF-POR data):
        //   Fighting 9.50 + Rocky 1.95 = 11.45
        //   budget = clamp(round(11.45), 7, 11) = 11
        //   floor: 9 + 1 = 10, remaining = 1
        //   +1 to Rocky (0.95 > 0.50 frac)
        //   result: Fighting 9 + Rocky 2 = 11  ✓
        //
        // Doctrine corridor [7, 11] still applies — Phase 3 just makes
        // the rounding inside that window deterministic and
        // total-correct. Below 7 we cap at 7 (modern minimum); above
        // 11 we cap at 11 (over-energy audit elsewhere catches that).
        //
        // Pre-conditions for Phase 3 to fire:
        //   - condResult.bucketCount >= 3   (need ACE-SPEC matched buckets)
        //   - At least one energy card has a conditional avg with
        //     presence >= 3
        //   - Sum of qualifying avgs >= 6.5  (= same "data too thin"
        //     guard that EnergyFloor uses)
        // When any guard fails, returns null and Stage 1 / EnergyFloor
        // fall back to per-card rounding (existing behavior).
        // ────────────────────────────────────────────────────────────
        const ENERGY_CORRIDOR_MIN = 7;
        const ENERGY_CORRIDOR_MAX = 11;
        const ENERGY_DATA_FLOOR = 6.5;
        /* FE-89 (15.12.2026, Hausi): Mindestanteil einer Energie im Budget.
           Der Durchschnitt ist „Anzahl, WENN gespielt“ — ohne Anteil kam
           eine Energie aus wenigen Listen mit ihrer vollen Zahl ins Deck.
           Gemessen Japan, Metagross Mega Lucario-Z (113 Listen): Psycho-
           Energie in 5 Listen (4,4 %, nur mit Mega Absol Z) → 5 Stück im
           Consistency-Deck, dazu Magnetic Metal (4 %) → 1. Gilt fuer die
           ganze Energie-Rechnung, nicht nur Japan: im aktuellen Meta
           aendert die Grenze 5 von 88 Archetypen, in Japan 11 von 44, und
           alle Wegfaelle lagen unter 15 % (Simulation 15.12.2026). */
        const ENERGY_MIN_SHARE_PERCENT = 15;
        function _allocateEnergyBudget(deckCards, conditionalAvgs, isEnergyCardEntry, options) {
            options = options || {};
            // useCorridor: clamp the budget to the doctrine corridor
            // [ENERGY_CORRIDOR_MIN, ENERGY_CORRIDOR_MAX]. Default true to
            // preserve the original behaviour when called with ACE-SPEC-
            // conditioned avgs. The raw-avgs fallback path (when no
            // ACE-SPEC bucket meets the >=3 gate) passes useCorridor=false
            // because the empirical totalAvg from card stats already
            // IS the true target — clamping to 11 would arbitrarily
            // trim high-energy decks (Slowking averages ~16 energies
            // empirically).
            const useCorridor = options.useCorridor !== false;
            if (!Array.isArray(deckCards) || deckCards.length === 0) return null;
            if (!conditionalAvgs || typeof conditionalAvgs.get !== 'function') return null;
            const isEnergy = typeof isEnergyCardEntry === 'function'
                ? isEnergyCardEntry
                : () => false;

            // Collect candidate energies — basic + special. Dedupe by
            // card_name so variant prints (different set codes) don't
            // double-count. Keep the highest-score variant per name
            // since downstream pushCard expects one entry per logical
            // card.
            const byName = new Map();
            for (const c of deckCards) {
                if (!c || !isEnergy(c)) continue;
                const cn = String(c.card_name || '').trim().toLowerCase();
                if (!cn) continue;
                const stat = conditionalAvgs.get(cn);
                if (!stat || !Number.isFinite(stat.avg) || stat.avg <= 0) continue;
                if (stat.presence < 3) continue;  // small-sample guard
                // FE-89: Energien aus zu wenigen Listen bleiben draussen.
                const anteil = Number(c.sharePercent);
                if (Number.isFinite(anteil) && anteil < ENERGY_MIN_SHARE_PERCENT) continue;
                const existing = byName.get(cn);
                if (!existing || (c.consistencyScore || 0) > (existing.card.consistencyScore || 0)) {
                    byName.set(cn, { card: c, avg: stat.avg, count: 0, frac: 0 });
                }
            }
            const items = Array.from(byName.values());
            if (items.length === 0) return null;

            const totalAvg = items.reduce((s, it) => s + it.avg, 0);
            if (totalAvg < ENERGY_DATA_FLOOR) return null;  // data too thin

            // budget = round(totalAvg), optionally clamped to the doctrine
            // corridor. When useCorridor=false (raw-avgs fallback), respect
            // the empirical sum — that's what the decklists actually run.
            const rawBudget = Math.round(totalAvg);
            const budget = useCorridor
                ? Math.max(ENERGY_CORRIDOR_MIN, Math.min(ENERGY_CORRIDOR_MAX, rawBudget))
                : rawBudget;

            // baseline = sum of floor(avg) per item
            let baseline = 0;
            for (const it of items) {
                it.count = Math.floor(it.avg);
                it.frac = it.avg - it.count;
                baseline += it.count;
            }
            let remaining = budget - baseline;

            // Negative remaining = budget < baseline (e.g. very-high
            // total like 12 → clamp to 11 < 12 baseline). Trim from
            // smallest-frac first (least confident in the rounded-up
            // count).
            if (remaining < 0) {
                const sortedAsc = items.slice().sort((a, b) => a.frac - b.frac);
                for (let i = 0; i < -remaining && i < sortedAsc.length; i++) {
                    if (sortedAsc[i].count > 0) {
                        sortedAsc[i].count -= 1;
                    }
                }
            } else if (remaining > 0) {
                // LRM redistribution: largest fractional remainder first
                const sortedDesc = items.slice().sort((a, b) => b.frac - a.frac);
                for (let i = 0; i < remaining && i < sortedDesc.length; i++) {
                    sortedDesc[i].count += 1;
                }
            }

            return {
                placements: items.map(it => ({ card: it.card, count: it.count })),
                totalAvg,
                budget,
            };
        }
        if (typeof window !== 'undefined') window._allocateEnergyBudget = _allocateEnergyBudget;

        /* DA-110 (29.12.2026, Hausi: „Warum ist die Feuer-Energie dabei?"): Eine Basis-Energie bleibt nur,
           wenn eine Karte im FERTIGEN Deck sie nach ihrem Kartentext braucht. Das Budget sieht nur den
           Anteil: Japan, Basic Box — Feuer in 33 von 195 Listen (16,9 %, fuer Paldean Tauros SSP 18),
           knapp ueber ENERGY_MIN_SHARE_PERCENT; Tauros kam nicht ins Deck, die Energie schon.
           Spielen drei Viertel der Listen sie, bleibt sie auch ohne erkannten Bedarf: dann haben die
           Listen einen Grund, den der Text nicht hergibt. (50 % reichte nicht: Mega Kangaskhan Meowth
           spielt Feuer zu 55 %, aber fuer Tauros 49 % und Koraidon 51 %, die beide nicht ins Deck kamen.) */
        const ENERGY_OHNE_BEDARF_BLEIBT_AB = 75;
        const _ENERGIE_ZEICHEN = { grass: 'G', fire: 'R', water: 'W', lightning: 'L', psychic: 'P', fighting: 'F', darkness: 'D', metal: 'M', fairy: 'Y' };
        function _energieZeichen(name) {
            const m = String(name || '').trim().toLowerCase().match(/^(?:basic\s+)?([a-z]+)\s+energy$/);
            return (m && _ENERGIE_ZEICHEN[m[1]]) || null;
        }
        /** Energie-Typen, die ein Kartentext braucht: Angriffskosten und Nennungen, ohne Schwaeche/Resistenz. */
        function _energieBedarfAusText(text) {
            const bedarf = new Set();
            const t = String(text || '').split(/\|\|\s*Weakness:/)[0];
            t.split('||').forEach(teil => {
                const kosten = teil.trim().match(/^([GRWLPFDMYC]+)\s+\S/);
                if (kosten) for (const z of kosten[1]) if (z !== 'C') bedarf.add(z);
            });
            for (const m of t.matchAll(/\[\s*([GRWLPFDMY])\s*\]\s*(?:and\s*\[\s*([GRWLPFDMY])\s*\]\s*)?Energy/g)) { bedarf.add(m[1]); if (m[2]) bedarf.add(m[2]); }
            for (const m of t.matchAll(/\b(Grass|Fire|Water|Lightning|Psychic|Fighting|Darkness|Metal|Fairy) Energy/g)) bedarf.add(_ENERGIE_ZEICHEN[m[1].toLowerCase()]);
            return bedarf;
        }
        /** Eintraege der Basis-Energien, die nichts im Deck braucht. Fehlt ein Pokémon-Text, wird nichts behauptet: []. */
        function _basisEnergienOhneBedarf(eintraege, h) {
            const bedarf = new Set();
            let zweiTypen = false;  // Crispin sucht zwei Energien VERSCHIEDENER Typen
            for (const e of eintraege) {
                if (!e || !e.card || !(e.count > 0) || h.istBasisEnergie(e.card)) continue;
                const text = h.textVon(e.card);
                if (!text) { if (h.istPokemon(e.card)) return []; continue; }
                // Karten, die Energien VERSCHIEDENER Typen zaehlen, brauchen jede.
                if (h.istPokemon(e.card) && /different types? of (?:basic )?energy|types? of (?:basic )?energy attached/i.test(text)) return [];
                if (/different types/i.test(text)) zweiTypen = true;
                _energieBedarfAusText(text).forEach(z => bedarf.add(z));
            }
            const energien = eintraege.filter(e => e && e.card && e.count > 0 && h.istBasisEnergie(e.card) && _energieZeichen(e.card.card_name));
            const weg = energien.filter(e => !e.card._isPinned && !bedarf.has(_energieZeichen(e.card.card_name))
                && Number(e.card.sharePercent) < ENERGY_OHNE_BEDARF_BLEIBT_AB);
            const mindestens = zweiTypen ? Math.min(2, energien.length) : 1;
            weg.sort((a, b) => a.card.sharePercent - b.card.sharePercent);
            return weg.slice(0, Math.max(0, energien.length - mindestens));
        }
        /**
         * Nimmt die Energien ohne Bedarf heraus und gibt jeden Platz der Karte, die am weitesten unter dem
         * Schnitt ALLER Listen liegt (Anteil × Anzahl). Karten der Mehrheit zuerst, sonst jede im Deck.
         * h.ausPool: Karten, die auch NEU ins Deck duerfen (Trainer der Mehrheit, die leer ausgingen).
         */
        function _energienOhneBedarfErsetzen(eintraege, h) {
            const weg = _basisEnergienOhneBedarf(eintraege, h), protokoll = [];
            for (const w of weg) {
                const n = w.count;
                eintraege.splice(eintraege.indexOf(w), 1);
                for (let i = 0; i < n; i++) {
                    const fehlt = (e) => (Number(e.card.sharePercent) || 0) / 100 * (Number(e.card.avgCountWhenUsed) || 0) - e.count;
                    const drin = new Set(eintraege.map(e => String((e.card && e.card.card_name) || '').toLowerCase()));
                    const neu = (h.ausPool || []).filter(c => (Number(c.sharePercent) || 0) >= 50 && !drin.has(String(c.card_name || '').toLowerCase()))
                        .map(c => ({ card: c, count: 0 }));
                    const frei = eintraege.concat(neu).filter(e => e.card && !e.card._isAceSpec && !h.istBasisEnergie(e.card) && e.count < h.hoechstens(e.card))
                        .sort((a, b) => fehlt(b) - fehlt(a));
                    const ziel = frei.find(e => (Number(e.card.sharePercent) || 0) >= 50) || frei[0];
                    if (ziel) ziel.count += 1;
                    if (ziel && !eintraege.includes(ziel)) eintraege.push(ziel);
                    protokoll.push({ energie: w.card.card_name, statt: ziel ? ziel.card.card_name : null });
                }
            }
            return protokoll;
        }
        if (typeof window !== 'undefined') window._energienOhneBedarfErsetzen = _energienOhneBedarfErsetzen;

        // ────────────────────────────────────────────────────────────
        // W3 Phase 4 — STADIUM-BUDGET
        //
        // Parallel to Phase 3's Energy-Budget but for Stadium cards,
        // with corridor [0, 3] instead of [7, 11]. Modern competitive
        // lists run 0–3 stadium copies total; rounding the SUM (not
        // per-card) keeps multi-stadium decks honest when each individual
        // stadium's avg is sub-1.0 but the deck genuinely runs a stadium
        // line.
        //
        // Example — Lucario+MaxBelt (TEF-POR data):
        //   Gravity Mountain 1.55 + Team Rocket's Watchtower 1.00 = 2.55
        //   budget = clamp(round(2.55), 0, 3) = 3
        //   floor: 1 + 1 = 2, remaining = 1
        //   LRM: Gravity frac 0.55 > Watchtower frac 0.00
        //   result: Gravity 2 + Watchtower 1 = 3
        //
        // Example — single stadium deck:
        //   Gravity Mountain 1.55 alone → budget = clamp(round(1.55), 0, 3) = 2
        //   → 2 copies (matches per-card round; budget is a no-op
        //     simplification when there's only one stadium card).
        //
        // No data-floor guard like Phase 3's 6.5 — corridor min is 0
        // (some decks run no stadium at all). If totalAvg rounds to 0,
        // we return null so Stage 1 doesn't push 0-count entries.
        // ────────────────────────────────────────────────────────────
        const STADIUM_CORRIDOR_MIN = 0;
        const STADIUM_CORRIDOR_MAX = 3;
        function _allocateStadiumBudget(deckCards, conditionalAvgs, isStadiumCardEntry) {
            if (!Array.isArray(deckCards) || deckCards.length === 0) return null;
            if (!conditionalAvgs || typeof conditionalAvgs.get !== 'function') return null;
            const isStadium = typeof isStadiumCardEntry === 'function'
                ? isStadiumCardEntry
                : () => false;

            const byName = new Map();
            for (const c of deckCards) {
                if (!c || !isStadium(c)) continue;
                const cn = String(c.card_name || '').trim().toLowerCase();
                if (!cn) continue;
                const stat = conditionalAvgs.get(cn);
                if (!stat || !Number.isFinite(stat.avg) || stat.avg <= 0) continue;
                if (stat.presence < 3) continue;
                const existing = byName.get(cn);
                if (!existing || (c.consistencyScore || 0) > (existing.card.consistencyScore || 0)) {
                    byName.set(cn, { card: c, avg: stat.avg, count: 0, frac: 0 });
                }
            }
            const items = Array.from(byName.values());
            if (items.length === 0) return null;

            const totalAvg = items.reduce((s, it) => s + it.avg, 0);
            if (totalAvg <= 0) return null;
            const budget = Math.max(STADIUM_CORRIDOR_MIN,
                Math.min(STADIUM_CORRIDOR_MAX, Math.round(totalAvg)));
            if (budget === 0) return null;  // round(0.4) = 0 → don't push 0-count cards

            let baseline = 0;
            for (const it of items) {
                it.count = Math.floor(it.avg);
                it.frac = it.avg - it.count;
                baseline += it.count;
            }
            let remaining = budget - baseline;

            if (remaining < 0) {
                const asc = items.slice().sort((a, b) => a.frac - b.frac);
                for (let i = 0; i < -remaining && i < asc.length; i++) {
                    if (asc[i].count > 0) asc[i].count -= 1;
                }
            } else if (remaining > 0) {
                const desc = items.slice().sort((a, b) => b.frac - a.frac);
                for (let i = 0; i < remaining && i < desc.length; i++) {
                    desc[i].count += 1;
                }
            }

            // Strip 0-count placements so the caller doesn't pushCard(card, 0).
            const placements = items
                .filter(it => it.count > 0)
                .map(it => ({ card: it.card, count: it.count }));

            return { placements, totalAvg, budget };
        }
        if (typeof window !== 'undefined') window._allocateStadiumBudget = _allocateStadiumBudget;

        // ────────────────────────────────────────────────────────────
        // W3 Phase 5 — POKEMON-LINE-LOCK
        //
        // Locks per-Pokémon counts to round(conditional_avg) for cards
        // with sufficient bucket presence in the Major Day-2 aggregate.
        // The "evolution line ratio" emerges naturally: if Riolu avg=4
        // and Lucario ex avg=3, both get locked to those counts and
        // downstream LRM trims/Stage-1 bumps can't disturb the 4-3 line.
        //
        // Soft vs Phase 2 skeleton:
        //   - Phase 2 catches structural staples (≥90% inclusion AND
        //     avg ≥3.5) and pins at 4-of regardless of conditional avg.
        //   - Phase 5 catches every Pokémon with presence ≥ 3 and
        //     locks at round(conditional_avg) — even fractional
        //     evolutions like Mega Lucario ex avg=3.02 → 3 copies.
        //
        // Examples — Lucario+MaxBelt (TEF-POR data):
        //   Riolu          3.55 → 4 copies  (already Phase 2 skeleton)
        //   Mega Lucario   3.02 → 3 copies  (Phase 5 picks up — below 3.5 skel threshold)
        //   Solrock        2.71 → 3 copies  (Phase 5)
        //   Lunatone       2.00 → 2 copies  (Phase 5)
        //   Makuhita       2.00 → 2 copies  (Phase 5)
        //   Hariyama       2.00 → 2 copies  (Phase 5)
        //   Meowth ex      1.00 → 1 copy    (Phase 5)
        //   → 4-3 Riolu/Mega line + 3-2 Solrock/Lunatone + 2-2 Makuhita/Hariyama
        //     + 1 Meowth all locked.
        //
        // Pre-conditions:
        //   - Card has type matching POKEMON_TYPE_RE
        //   - Card has conditional-avg presence >= 3
        //   - round(avg) >= 1 (skip 0-rounded entries)
        //   - Card not already placed by Stage 0/0b/0c/0d
        // ────────────────────────────────────────────────────────────
        // Negative lookahead on "basic" so "Basic" (Pokémon) matches
        // but "Basic Energy" / "Basic energy" does not — both share the
        // same word prefix. Stadium type is also excluded for the same
        // reason (Stadium-Budget owns those).
        const POKEMON_TYPE_RE = /^(basic(?!\s+energy)|stage [12]|mega|v[-\s]?union|vstar|vmax|tera)\b/i;
        const NON_POKEMON_TYPE_RE = /\b(special\s*energy|stadium|supporter|item|tool)\b/i;
        function _lockPokemonLines(deckCards, conditionalAvgs) {
            if (!Array.isArray(deckCards) || deckCards.length === 0) return null;
            if (!conditionalAvgs || typeof conditionalAvgs.get !== 'function') return null;

            // Dedupe by card_name across variant prints. Keep the
            // highest-score variant per name so pushCard picks a
            // sensible print.
            const byName = new Map();
            for (const c of deckCards) {
                if (!c) continue;
                const t = String(c.type || c.card_type || '').trim();
                if (!POKEMON_TYPE_RE.test(t)) continue;
                if (NON_POKEMON_TYPE_RE.test(t)) continue;
                const cn = String(c.card_name || '').trim().toLowerCase();
                if (!cn) continue;
                const stat = conditionalAvgs.get(cn);
                if (!stat || !Number.isFinite(stat.avg) || stat.avg <= 0) continue;
                if (stat.presence < 3) continue;
                const count = Math.round(stat.avg);
                if (count < 1) continue;
                const existing = byName.get(cn);
                if (!existing || (c.consistencyScore || 0) > (existing.card.consistencyScore || 0)) {
                    byName.set(cn, { card: c, avg: stat.avg, count });
                }
            }
            const placements = Array.from(byName.values());
            if (placements.length === 0) return null;
            return { placements };
        }
        if (typeof window !== 'undefined') window._lockPokemonLines = _lockPokemonLines;

        // ── Phase Y.2: Most-Consistency runner ──────────────────────
        //
        // Wraps window.MostConsistencyBuilder.build() with the live
        // deck-builder's source-routing and apply-to-UI plumbing.
        //
        // Returns:
        //   { applied: true }                 — built + applied to UI
        //   { applied: false, reason: '…' }   — caller falls back to legacy
        /**
         * Ausschluss, Anheftung und Tech-Slots auf ein fertiges
         * Builder-Ergebnis anwenden. Aendert `result.deck` an Ort und
         * Stelle und haelt die 60 ein.
         *
         * Reihenfolge und Begruendung:
         *   1. AUSSCHLUSS zuerst — eine ausgeschlossene Karte darf auch
         *      dann nicht drin sein, wenn sie zugleich angeheftet ist
         *      (die Oberflaeche schliesst das aus, aber ein alter
         *      localStorage-Stand kann beides tragen).
         *   2. ANHEFTUNG und TECH-SLOTS danach, jeweils mit einer Kopie,
         *      wenn die Karte fehlt. Mehr als eine waere geraten.
         *   3. AUFFUELLEN/TRIMMEN auf 60 ueber die schwaechsten
         *      Tech-Slots. Kernkarten und die Ace Spec bleiben
         *      unangetastet — sie sind der Teil, der belegt ist.
         *
         * Was NICHT passiert: es wird nichts erfunden. Eine angeheftete
         * Karte, die im Archetyp gar nicht vorkommt, hat keine
         * Kartendaten (Set, Nummer) — die kann dieser Pfad nicht
         * setzen, und sie wird als nicht anwendbar protokolliert statt
         * halb eingebaut.
         */
        function _nutzerwuensche(source, result) {
            const protokoll = [];
            const schluessel = (n) => String(n || '').toLowerCase().trim();
            const deck = Array.isArray(result && result.deck) ? result.deck : null;
            if (!deck) return { geaendert: false, protokoll };

            const nameVon = (e) => (e && e.card && e.card.name) || '';
            const zaehle  = () => deck.reduce((a, e) => a + (e.count || 0), 0);

            const ausgeschlossen = new Set((typeof getExcludedCardNames === 'function')
                ? getExcludedCardNames(source) : []);
            const angeheftet = new Set((typeof getPinnedCardNames === 'function')
                ? getPinnedCardNames(source) : []);
            /* FE-77: die Karten der Variante sind gesetzt — „mit“ wie
               angeheftet, „ohne“ wie ausgeschlossen. */
            if (source === 'currentMeta' && window.DeckVariante
                && window.DeckVariante.aktiv(window.currentMetaArchetype)) {
                window.DeckVariante.zustand().karten.forEach(v => {
                    (v.art === 'ohne' ? ausgeschlossen : angeheftet).add(schluessel(v.name));
                });
            }
            const techNamen = (typeof getTechSlotNames === 'function')
                ? getTechSlotNames(source) : [];

            let geaendert = false;

            // 1. Ausschluss
            if (ausgeschlossen && ausgeschlossen.size > 0) {
                for (let i = deck.length - 1; i >= 0; i--) {
                    if (ausgeschlossen.has(schluessel(nameVon(deck[i])))) {
                        protokoll.push('raus: ' + nameVon(deck[i]) + ' x' + (deck[i].count || 0));
                        deck.splice(i, 1);
                        geaendert = true;
                    }
                }
            }

            // 2. Anheftung und Tech-Slots — je eine Kopie, falls sie fehlen.
            //    Die Kartendaten kommen aus scoredCards; ohne sie kann
            //    diese Stelle die Karte nicht bauen und sagt das.
            const nachSchluessel = new Map();
            for (const c of (result.scoredCards || [])) {
                const k = schluessel(c && c.name);
                if (k && !nachSchluessel.has(k)) nachSchluessel.set(k, c);
            }
            const gewuenscht = [];
            angeheftet.forEach(k => gewuenscht.push(k));
            for (const n of techNamen) {
                const k = schluessel(n);
                if (k && gewuenscht.indexOf(k) === -1) gewuenscht.push(k);
            }
            for (const k of gewuenscht) {
                if (!k) continue;
                if (ausgeschlossen && ausgeschlossen.has(k)) continue;
                if (deck.some(e => schluessel(nameVon(e)) === k)) continue;
                const karte = nachSchluessel.get(k);
                if (!karte) {
                    protokoll.push('nicht anwendbar (keine Kartendaten im Archetyp): ' + k);
                    continue;
                }
                deck.push({ card: karte, count: 1, slotType: 'tech' });
                protokoll.push('rein: ' + (karte.name || k) + ' x1');
                geaendert = true;
            }

            if (!geaendert) return { geaendert: false, protokoll };

            // 3. Auf 60 bringen. Geschnitten und aufgefuellt wird nur an
            //    den Tech-Slots, und dort an den schwaechsten zuerst.
            const staerke = (e) => Number(e && e.card && e.card.weightedShare) || 0;
            const istFrei = (e) => {
                if (!e) return false;
                if (e.slotType === 'core' || e.slotType === 'ace_spec') return false;
                if (angeheftet.has(schluessel(nameVon(e)))) return false;
                if (techNamen.some(n => schluessel(n) === schluessel(nameVon(e)))) return false;
                return true;
            };
            let wache = 0;
            while (zaehle() > 60 && wache++ < 200) {
                const frei = deck.filter(istFrei).sort((a, b) => staerke(a) - staerke(b));
                if (frei.length === 0) break;
                const ziel = frei[0];
                ziel.count -= 1;
                if (ziel.count <= 0) deck.splice(deck.indexOf(ziel), 1);
            }
            while (zaehle() < 60 && wache++ < 200) {
                // Auffuellen ueber die staerkste Karte, die noch unter
                // ihrem gemessenen Schnitt liegt — nicht ueber
                // irgendeine. Findet sich keine, bleibt das Deck unter
                // 60 und der Zaehler sagt es.
                const kandidaten = deck
                    .filter(e => e.slotType !== 'ace_spec')
                    .filter(e => {
                        const max = (e.card && e.card.is_basic_energy) ? 59 : 4;
                        return (e.count || 0) < max;
                    })
                    .sort((a, b) => staerke(b) - staerke(a));
                if (kandidaten.length === 0) break;
                kandidaten[0].count += 1;
            }
            protokoll.push('Summe ' + zaehle());
            return { geaendert: true, protokoll };
        }

        /* Schreibt nach einem Bau ueber den Y.2-Pfad denselben
           Schnappschuss, den die Legacy-Stufen am Ende schreiben, und
           stoesst dieselben zwei Bloecke an. Absichtlich EIGENSTAENDIG:
           der Legacy-Block lebt von Ortsvariablen (`consistencyDeck`,
           `currentArchetype`, `_techSlotNames`), die es hier nicht gibt.
           Die Punktzahl kommt aus dem Bericht, den der Y.2-Pfad ohnehin
           nach `window.lastConsistencyBuild` schreibt.

           Warum nicht den Legacy-Block herausloesen und teilen: er
           haengt an fuenf Ortsvariablen aus vier verschiedenen Stufen.
           Ein gemeinsamer Aufrufer waere die groessere Aenderung, und
           die gehoert nicht in einen Fehlerfix, der eine Zeile Anzeige
           reparieren soll. Steht dieselbe Rechnung damit zweimal da?
           Ja — und deshalb prueft `test-y2-schnappschuss.js`, dass
           beide Fassungen dieselbe Grundlinie erzeugen. */
        function _schnappBauSchnappschuss(source, antiTechTarget) {
            const lebendDeck =
                source === 'cityLeague' ? window.cityLeagueDeck :
                source === 'currentMeta' ? window.currentMetaDeck :
                source === 'pastMeta' ? window.pastMetaDeck : null;
            if (!lebendDeck) return;

            const bericht = (window.lastConsistencyBuild || {})[source] || null;

            /* Kartenname OHNE Set-Klammer — genau wie im Legacy-Block,
               weil der Vergleichsblock auf Namen zusammenfuehrt. */
            const grundlinie = {};
            Object.entries(lebendDeck).forEach(([schluessel, anzahl]) => {
                if ((anzahl || 0) <= 0) return;
                const m = String(schluessel).match(/^(.+?)\s*\(/);
                const name = (m ? m[1] : schluessel).trim();
                if (!name) return;
                grundlinie[name] = (grundlinie[name] || 0) + anzahl;
            });

            grundlinie.__archetype  = (bericht && bericht.archetype) || null;
            grundlinie.__capturedAt = Date.now();

            /* Gesamtpunktzahl wie im Legacy-Block: Punkt je Karte mal
               Anzahl. Der Y.2-Bericht fuehrt `consistency_score` je
               Karte, also wird daraus nachgeschlagen statt geraten.
               Fehlt der Bericht, bleibt das Feld weg — eine erfundene
               Null waere im Vergleichsblock eine Aussage. */
            if (bericht && Array.isArray(bericht.cards)) {
                const punkte = new Map();
                bericht.cards.forEach(k => {
                    const nm = String((k && k.card_name) || '').trim().toLowerCase();
                    if (!nm) return;
                    punkte.set(nm, Number(k.consistency_score) || 0);
                });
                let summe = 0;
                Object.entries(grundlinie).forEach(([nm, anzahl]) => {
                    if (nm.startsWith('__')) return;
                    summe += (punkte.get(String(nm).toLowerCase()) || 0) * (Number(anzahl) || 0);
                });
                grundlinie.__totalConsistencyScore = summe;
            }

            /* Ein Tech-Bau darf den Vanilla-Eimer NICHT ueberschreiben —
               das ist die Grundlinie, gegen die verglichen wird. */
            const techNamen = (typeof getTechSlotNames === 'function')
                ? (getTechSlotNames(source) || []) : [];
            const warTechBau = !!antiTechTarget || techNamen.length > 0;
            grundlinie.__wasTechBuild   = warTechBau;
            grundlinie.__antiTechTarget = antiTechTarget || null;

            if (warTechBau) {
                if (!window.lastTechDeck) window.lastTechDeck = {};
                window.lastTechDeck[source] = grundlinie;
            } else {
                if (!window.lastVanillaDeck) window.lastVanillaDeck = {};
                window.lastVanillaDeck[source] = grundlinie;
            }

            if (source === 'currentMeta' && typeof window.refreshUserVsVanillaPanel === 'function') {
                try { window.refreshUserVsVanillaPanel(); }
                catch (e) { /* Panel ist best-effort */ }
            }
            if (typeof window.refreshTechVsNormalPanel === 'function') {
                try { window.refreshTechVsNormalPanel(source); }
                catch (e) { /* dito */ }
            }
        }

        async function _runMostConsistencyBuilderPath(source, archetype) {
            const builder = window.MostConsistencyBuilder;
            if (!builder || typeof builder.build !== 'function') {
                return { applied: false, reason: 'builder-not-loaded' };
            }
            /* FE-137 (26.12.2026): die Einzellisten sind internationale Listen (Majors,
               Online). In Japan wird nur EIN Spiel je Runde gespielt und ein anderes Set;
               „Max Consistency" baute dort trotzdem aus unseren Listen. Aus Japan gibt es
               keine Einzellisten, nur die Kartenanteile der City Leagues — aus denen bauen
               die Stufen darunter. */
            if (source === 'cityLeague') return { applied: false, reason: 'japan-ohne-einzellisten' };
            /* DA-97: ein vergangenes Format baut aus SEINEN Listen. „Multi-Format" hat kein
               einzelnes Format und nimmt die Kartenanteile der Auswahl. */
            let _format = null;
            if (source === 'pastMeta') {
                const _wahl = document.getElementById('pastMetaFormatFilter');
                _format = _wahl && _wahl.value && _wahl.value !== 'all' ? _wahl.value : null;
                if (!_format) return { applied: false, reason: 'mehrere-formate' };
            }

            // Format gate for the per-decklist CSV: after a set rotation
            // that file is 100% previous-format until the first current-
            // format Major is scraped (e.g. TEF-PBL week 2: every row was
            // Turin/NAIC, TEF-CRI). Without minDate this path would win
            // (≥3 lists) and rebuild the OLD format's deck — bypassing
            // the legacy stages' Major gate entirely. With all lists
            // gated away the builder declines and the legacy path (which
            // uses current online data) takes over.
            /* DAS TOR STAND NUR AUF EINEM REITER (05.09.2026).
               Der Kommentar direkt darueber begruendet, warum ohne
               minDate "the OLD format's deck" gebaut wird — und genau
               das passierte auf City League und Vergangenes Meta, weil
               die Bedingung `source === 'currentMeta'` lautete.

               Nachgemessen an data/tournament_decklists_per_player.csv
               (Grenze in_person_legal_date = 2026-07-31 aus
               data/format_window.json):

                 Dragapult Blaziken, City League : 55 Listen, davon 44
                     aus TEF-CRI (Turin 06.06. + NAIC 10.06.) = 80 %
                 Alakazam Dudunsparce, Past Meta : 75 Listen, davon 61
                     aus TEF-CRI = 81 %
                 Dragapult, Current Meta         : 22 Listen, 0 Vorformat

               City League: seit FE-137 kein Bau aus Einzellisten mehr
               (oben). Vergangenes Meta: seit DA-97 nur die Listen des
               gewaehlten Formats, deshalb ohne die Grenze des heutigen. */
            const _fw = (source === 'currentMeta')
                ? await _loadFormatWindowForBuilder() : null;
            let result;
            try {
                /* FE-77: die Variante der Deck-Analyse (nur Global). */
                const _var = (source === 'currentMeta' && window.DeckVariante
                    && window.DeckVariante.aktiv(archetype)) ? window.DeckVariante.zustand().karten : null;
                result = await builder.build(archetype, {
                    minDate: (_fw && _fw.in_person_legal_date) || null,
                    variante: _var,
                    format: _format,
                });
            } catch (err) {
                return { applied: false, reason: 'build-threw: ' + (err && err.message) };
            }
            if (!result) return { applied: false, reason: 'build-returned-null' };

            // Phase 6 inside the builder already flags data quality.
            // We DECLINE the new path when:
            //   • dataQuality.sufficient === false (per maintainer rule
            //     10: no estimates, no extrapolation — better to fall
            //     back to the legacy stages that can use aggregated
            //     archetype stats than to show a hand-wavy build)
            //   • the produced deck is < 10 cards (something went
            //     wrong, legacy path probably handles it better)
            if (!result.dataQuality || !result.dataQuality.sufficient) {
                /* BEFUND B5 (07.09.2026): DIESER RUECKFALL WAR STUMM.
                   Der Aufrufer schrieb `reason` in die Konsole und baute
                   ueber die Legacy-Stufen weiter — auf dem Bildschirm
                   stand danach ein fertiges 60-Karten-Deck ohne ein Wort
                   dazu, dass die Praesenzlisten dafuer nicht gereicht
                   haben.

                   NACHGEMESSEN mit dem echten Modul unter node
                   (data/tournament_decklists_per_player.csv, Feld
                   deck_archetype, Fenstergrenze ueber Feld
                   tournament_date gegen in_person_legal_date =
                   2026-07-31 aus data/format_window.json): von 1.201
                   Listen bleiben 143 im Fenster, auf 27 Archetypen. 15
                   davon liegen unter MIN_WEIGHTED_LISTS = 3 — also fuer
                   mehr als die Haelfte der waehlbaren Archetypen.

                   DIE AUFTEILUNG STAND HIER FALSCH (07.09.2026,
                   Nachpruefung). Es hiess "elf mit EINER Liste, vier mit
                   zweien"; nachgezaehlt sind es ZEHN mit einer und FUENF
                   mit zwei Listen. Die Zahl war einmal gemessen und
                   danach stehen geblieben. Sie steht deshalb nicht mehr
                   im angezeigten Text: `lage` wird bei jeder Ablehnung
                   frisch gezaehlt (MostConsistencyBuilder.bestandsLage)
                   und der Warum?-Kasten nennt die Datei dazu. Auch die
                   Zahlen in diesem Kommentar sind damit nur noch
                   Zeitstempel, keine Quelle.

                   Die Schwelle bleibt, wo sie ist (sie ist nicht
                   geprueft, und sie zu verschieben waere geraten). Was
                   sich aendert: die Messung faehrt mit, damit der
                   Warum?-Kasten sie hinschreiben kann. */
                const _dqThin  = result.dataQuality || {};
                const _thinTr  = (result.trace || []).find(
                    e => e.phase === 6 && e.decision === 'data_too_thin');
                const _schwelle = (_thinTr && Number.isFinite(_thinTr.threshold))
                    ? _thinTr.threshold
                    : (Number.isFinite(builder.MIN_WEIGHTED_LISTS)
                        ? builder.MIN_WEIGHTED_LISTS : null);
                return {
                    applied: false,
                    reason: 'data-too-thin (' + (_dqThin.warning || 'no warning') + ')',
                    duennerBestand: {
                        archetyp: archetype || '',
                        n_lists:  Number(_dqThin.n_lists || 0),
                        schwelle: _schwelle,
                        /* Zur Laufzeit gezaehlt statt im Text verdrahtet
                           (B2). Kann das Modul es nicht, bleibt das Feld
                           null und der Satz faellt weg. */
                        lage: (!_format && typeof builder.bestandsLage === 'function')
                            ? builder.bestandsLage((_fw && _fw.in_person_legal_date) || null)
                            : null,
                    },
                };
            }
            if (!Array.isArray(result.deck) || result.deck.length < 10) {
                return { applied: false, reason: `deck-too-small (${result.deck?.length || 0})` };
            }

            // Surface the algorithm trace so the maintainer can see WHY
            // each card landed in / out of the deck. The per-phase
            // events were the whole reason for the rebuild — exposing
            // them in the live console keeps the algorithm honest.
            console.group(`[MostConsistencyBuilder] ${archetype} · trace`);
            console.info(`Core threshold used: ${(result.coreThreshold * 100).toFixed(0)} %  ·  Data quality: ${result.dataQuality.n_lists} lists (weight ${result.dataQuality.total_weight?.toFixed(2)})`);
            for (const event of result.trace) {
                console.info(`  Phase ${event.phase}: ${event.decision}`, event);
            }
            console.groupEnd();

            /* ═══════════════════════════════════════════════════════
               VIER BEDIENELEMENTE WAREN STUMM (05.09.2026, live gemessen)

               Sobald MostConsistencyBuilder greift, kehrt dieser Pfad
               mit `return` zurueck — und alles, was in den Alt-Stufen
               darunter steht, laeuft nie. Darunter stehen aber die
               Einspeisung der Tech-Slots (getTechSlotNames) und der
               Ausschlussfilter (_excludedSet). `_runMostConsistencyBuilderPath`
               las weder getTechSlotNames noch pinnedCards noch
               excludedCards — grep ueber den ganzen Funktionskoerper:
               null Treffer.

               Gemessen an der Live-Seite, Archetyp Dragapult:
                 techSlots.currentMeta = ["Rabsca","Rellor","Shaymin"]
                   -> keine davon im Deck
                 isExcludedCard('currentMeta','Crushing Hammer') = true
                   -> 4x Crushing Hammer im Deck
                 isPinnedCard('currentMeta','Judge') = true
                   -> kein Judge im Deck
               Und die Oberflaeche meldete dazu "Build complete".

               Ein Ursachenknoten, der vier Bedienelemente ohne
               Fehlermeldung abschaltet — mit einer Erfolgsmeldung
               obendrauf. Jetzt werden Ausschluss, Anheftung und
               Tech-Slots NACH dem Bau auf das Ergebnis angewandt,
               bevor es in die Oberflaeche geht. Der Bau selbst bleibt
               unangetastet; das ist Absicht: er soll die
               Referenzliste liefern, und der Nutzer entscheidet
               darueber.
               ═══════════════════════════════════════════════════════ */
            const _wunsch = _nutzerwuensche(source, result);
            if (_wunsch.geaendert) {
                console.info('[MostConsistencyBuilder] Nutzerwünsche angewandt:',
                    _wunsch.protokoll.join(' · '));
            }

            // Apply to the live UI. Mirrors the legacy path's clear →
            // populate → save pattern. The UI re-renders off the
            // window.*Deck object so each addCardToDeckBatch call
            // immediately surfaces in the deck panel.
            if (source === 'cityLeague') {
                window.cityLeagueDeck = {};
                window.cityLeagueDeckOrder = [];
                saveCityLeagueDeck();
            } else if (source === 'currentMeta') {
                window.currentMetaDeck = {};
                window.currentMetaDeckOrder = [];
                saveCurrentMetaDeck();
            } else if (source === 'pastMeta') {
                window.pastMetaDeck = {};
                window.pastMetaDeckOrder = [];
                savePastMetaDeck();
            }

            // Resolve to the printed set version the user actually has
            // (rarity preferences live in window.rarityPreferences and
            // getPreferredVersionForCard wraps the lookup). We don't
            // run normalizeGeneratedDeckTo60 here — the new builder
            // ALREADY produces a 60-card deck via its Phase 5 trim;
            // running another trim on top would risk yanking slots
            // the algorithm just defended.
            let totalApplied = 0;
            // UI-161 auch hier: ein Legendary-Stadion steht im Bau als EINE Karte und wird als zwei
            // Haelften eingelegt. Vorher blieben von vier Pyroduct zwei (Mega Rayquaza: 57 Karten).
            let _einzulegen = result.deck;
            if (typeof legendaryHaelftenImDeck === 'function') {
                _einzulegen = legendaryHaelftenImDeck(result.deck.map(e => {
                    const v = (e.card && (e.card.best_variant || e.card)) || {};
                    return { _e: e, card_name: v.name || (e.card && e.card.name) || '', set_code: v.set_code || '',
                        set_number: v.set_number || '', addCount: e.count, consistencyScore: Number(e.card && e.card.weightedShare) || 0 };
                })).map(z => (Number(z.addCount) > 0 ? (istLegendaryStadion(z.set_code, z.set_number)
                    ? { count: z.addCount, legendary: true, card: { name: z.card_name, best_variant: { name: z.card_name, set_code: z.set_code, set_number: z.set_number } } }
                    : { ...z._e, count: z.addCount }) : null)).filter(Boolean);
            }
            for (const entry of _einzulegen) {
                const card = entry.card?.best_variant || entry.card || {};
                const rawName = (card.name || entry.card?.name || '').toString().trim();
                if (!rawName) continue;
                const fixedName = typeof fixCardNameEncoding === 'function'
                    ? fixCardNameEncoding(rawName)
                    : rawName;
                const origSet = card.set_code || '';
                const origNum = card.set_number || '';
                let setCode = origSet, setNumber = origNum;
                if (!entry.legendary && typeof getPreferredVersionForCard === 'function') {
                    const pref = getPreferredVersionForCard(fixedName, origSet, origNum);
                    if (pref) { setCode = pref.set; setNumber = pref.number; }
                }
                const copies = Math.max(1, parseInt(entry.count, 10) || 0);
                // FE-119: werden mehrere Karten dieses Namens gespielt, die Kopien nach ihrem
                // Gewicht in den Listen auf die Karten verteilen (Glumanda PAF 7 + OBF 26).
                const _dr = (entry.card && Array.isArray(entry.card.drucke)) ? entry.card.drucke : [];
                const _teile = _dr.length > 1
                    ? druckeAufteilen({ _drucke: _dr.map(d => ({ ...d.variant, card_name: fixedName,
                        total_count: d.gewicht })) }, copies)
                    : [];
                if (_teile.length > 1) {
                    _teile.forEach(t => {
                        let s2 = t.card.set_code || '', n2 = t.card.set_number || '';
                        const p2 = typeof getPreferredVersionForCard === 'function' ? getPreferredVersionForCard(fixedName, s2, n2) : null;
                        if (p2) { s2 = p2.set; n2 = p2.number; }
                        for (let i = 0; i < t.n; i++) addCardToDeckBatch(source, fixedName, s2, n2);
                    });
                } else {
                    for (let i = 0; i < copies; i++) {
                        addCardToDeckBatch(source, fixedName, setCode, setNumber);
                    }
                }
                totalApplied += copies;
            }

            // Persist the freshly built deck.
            if (source === 'cityLeague')      saveCityLeagueDeck();
            else if (source === 'currentMeta') saveCurrentMetaDeck();
            else if (source === 'pastMeta')   savePastMetaDeck();

            /* ── DIE ANZEIGE DARF NICHT AN EINEM FRAME HAENGEN ──
             *
             * BEFUND 07.09.2026, live nachgemessen (QA-A, F3.28/F4.51):
             * nach "Consistency Generate" bzw. "Max Consistency" meldete
             * der Toast "60/60 Karten", `window.currentMetaDeck` trug 60
             * Karten und der Autospeicher hatte sie — aber der Zaehler
             * `#currentMetaDeckCount` stand weiter auf "0" und die Karte
             * "Dein Deck" behielt `d-none`. Erst ein beliebiger
             * +/--Klick liess das Deck erscheinen.
             *
             * Die Ursache ist DIESE Stelle. `scheduleDeckDisplayUpdate`
             * ist ein Umweg ueber `requestAnimationFrame`, und der
             * ganze Abschluss des Baus haengt an diesem einen Frame:
             * NUR `updateDeckDisplay` schreibt den Zaehler, und NUR
             * diese Schrift blendet ueber den Beobachter in
             * index.html (Z. 963-979 / 1011-1043) "Dein Deck" und die
             * Kennzahlenleiste ein. Bleibt der Frame aus — verdecktes
             * oder gedrosseltes Dokument, verworfener Frame —, bleibt
             * die ganze Turniervorbereitung unsichtbar, obwohl das Deck
             * fertig im Speicher liegt.
             *
             * Falsifizierbare Probe: mit einem `requestAnimationFrame`,
             * das den Rueckruf nie aufruft, ist der gemessene Zustand
             * exakt der gemeldete (Zaehler "0", `d-none` an
             * #cityLeagueMyDeckVisual, Deck 60 Karten im Speicher).
             * Mit dem direkten Aufruf hier steht der Zaehler auf 60,
             * ohne dass ein einziger Frame gelaufen ist.
             *
             * Also: direkt aufrufen. Der Bau laeuft einmal pro Klick —
             * die Entprellung ueber rAF ist fuer schnelle +/--Folgen
             * gedacht, nicht fuer den Abschluss eines Baus. */
            if (typeof updateDeckDisplay === 'function') {
                updateDeckDisplay(source);
            } else if (typeof scheduleDeckDisplayUpdate === 'function') {
                scheduleDeckDisplayUpdate(source);  // Rueckfall
            }

            // Verify the deck actually populated (silent fails inside
            // addCardToDeckBatch — over-70 cap, 4-copy limit, etc. —
            // can leave the deck under-built without throwing). Log
            // the gap so the maintainer sees what the apply lost.
            const liveDeck =
                source === 'cityLeague' ? window.cityLeagueDeck :
                source === 'currentMeta' ? window.currentMetaDeck :
                window.pastMetaDeck;
            const liveTotal = liveDeck
                ? Object.values(liveDeck).reduce((s, n) => s + (n || 0), 0)
                : 0;
            if (liveTotal !== totalApplied) {
                console.warn(`[MostConsistencyBuilder] apply gap: tried ${totalApplied}, deck has ${liveTotal} — some addCardToDeckBatch calls silently failed (over-cap or set-code mismatch).`);
            }

            // Populate window.lastConsistencyBuild so the existing "Why?"
            // modal (showConsistencyBuildInfo) can render the new
            // builder's reasoning. Without this, the algo-hint bar's
            // "Click Why? for per-card breakdown" would lead the user
            // either to a "Run Max Consistency first" toast or to stale
            // legacy-builder data — both bad. We map the new builder's
            // output to the legacy report schema field-for-field so the
            // modal's render code keeps working unchanged.
            try {
                const _aceTraceEntry = (result.trace || []).find(e => e.phase === 1);
                const _coreEntry     = (result.trace || []).find(e => e.phase === 2 && e.decision === 'core_built');
                const _techEntry     = (result.trace || []).find(e => e.phase === 4 && e.decision === 'tech_filled');
                const _dqEntry       = (result.trace || []).find(e => e.phase === 6);

                // Per-card report rows. The legacy modal expects
                // share_percent (0-100), addCount, consistency_score.
                // We synthesize consistency_score = round(share*100) so
                // the modal's sort-by-score still produces a sensible
                // ordering (highest-share cards float to the top).
                const reportCards = (result.deck || []).map(entry => {
                    const card  = entry.card || {};
                    const share = Number(card.weightedShare || 0);
                    return {
                        card_name:        card.name || '',
                        set_code:         (card.best_variant && card.best_variant.set_code) || '',
                        set_number:       (card.best_variant && card.best_variant.set_number) || '',
                        addCount:         entry.count || 0,
                        share_percent:    +(share * 100).toFixed(1),
                        weighted_share:   +(share * 100).toFixed(2),
                        weighted_share_shift: 0,  // new builder is already success-weighted
                        meta_share:       0,
                        consistency_score: Math.round(share * 100),
                        latest_major_anchored: false,
                        latest_major_absent:   false,
                        tech_counter_for:      [],
                        card_function:         entry.slotType || '',
                        card_function_tier:    entry.slotType === 'core' ? 'CORE'
                                              : entry.slotType === 'ace_spec' ? 'CORE'
                                              : entry.slotType === 'tech' ? 'TECH' : 'MID',
                        _phase_y2:        true,
                    };
                });

                // ACE-SPEC pick block — populated only when Phase 1
                // actually picked one. The modal's renderer requires
                // ace_spec_pick.candidates[] to render the explainer.
                let acePick = null;
                if (_aceTraceEntry && (_aceTraceEntry.chosen || (_aceTraceEntry.candidates && _aceTraceEntry.candidates.length > 0))) {
                    const cands = Array.isArray(_aceTraceEntry.candidates)
                        ? _aceTraceEntry.candidates
                        : [{ name: _aceTraceEntry.chosen, weightedShare: _aceTraceEntry.weightedShare, topCutFreq: _aceTraceEntry.topCutFreq }];
                    /* "NO RECENT MAJOR IN SCOPE" STAND IMMER DA
                       (05.09.2026). `has_major_anchor` war hier fest
                       auf false verdrahtet, also nahm der Renderer
                       (js/app-deck-builder.js, ACE-SPEC-Abschnitt)
                       unter allen Umstaenden den Else-Zweig — und
                       beschriftete Major-Daten als "Online".

                       Live gegengerechnet: die 8 ausgewerteten
                       Dragapult-Listen sind ausschliesslich
                       Worlds-2026-Listen vom 28.08.2026 — acht Tage vor
                       dem Prüftag, mitten in dem 28-Tage-Fenster, das
                       der Satz selbst nennt. Auf demselben Bildschirm
                       stand darueber "USED IN TOP 256 22× · World
                       Championships 2026 (28th August 2026)".

                       Die Listen dieses Pfades kommen ausnahmslos aus
                       data/tournament_decklists_per_player.csv, also aus
                       Praesenzturnieren. Der Anker ist damit genau
                       dann da, wenn das juengste ausgewertete Turnier
                       im Fenster liegt. */
                    const _dqA = result.dataQuality || {};
                    const _ankerDatum = String(_dqA.juengstes_turnier || '').slice(0, 10);
                    let _ankerAlter = null;
                    if (/^\d{4}-\d{2}-\d{2}$/.test(_ankerDatum)) {
                        const _ms = Date.now() - Date.parse(_ankerDatum + 'T00:00:00Z');
                        if (Number.isFinite(_ms)) _ankerAlter = Math.floor(_ms / 86400000);
                    }
                    const _hatAnker = _ankerAlter != null && _ankerAlter >= 0 && _ankerAlter <= 28;
                    acePick = {
                        chosen:              _aceTraceEntry.chosen || (cands[0] && cands[0].name) || '',
                        has_major_anchor:    _hatAnker,
                        major_weight:        _hatAnker ? Number(_dqA.total_weight || 0) : 0,
                        major_total_decks:   _hatAnker ? Number(_dqA.n_lists || 0) : 0,
                        major_date:          _hatAnker ? _ankerDatum : '',
                        major_age_days:      _ankerAlter,
                        quelle_text: (function () {
                            const _n = Number(_dqA.n_lists || 0);
                            const _t = Number(_dqA.n_turniere || 0);
                            const _nm = (_dqA.turniere && _dqA.turniere[0]) ? _dqA.turniere[0] : '';
                            /* Auch hier der Nenner: "aus 8 Listen" ist
                               "aus 8 Tag-2-Listen von 32 Piloten (Feld
                               797)". Der Halbsatz kommt aus derselben
                               Quelle wie Toast und Audit-Zeile. */
                            const _mcbQ = window.MostConsistencyBuilder;
                            const _basisQ = (_mcbQ && typeof _mcbQ.datenbasisSatz === 'function')
                                ? _mcbQ.datenbasisSatz(Object.assign({}, _dqA, { n_lists: _n }))
                                : `${_n} Day-2-Listen`;
                            const _wo = _t === 1
                                ? `aus ${_basisQ} eines einzigen Turniers${_nm ? ` (${_nm}` : ''}${_ankerDatum ? `${_nm ? ', ' : ' ('}${_ankerDatum}` : ''}${_nm || _ankerDatum ? ')' : ''}`
                                : `aus ${_basisQ} von ${_t} Turnieren${_ankerDatum ? `, zuletzt ${_ankerDatum}` : ''}`;
                            const _alt = (cands.length > 1)
                                ? ` Die nächste Wahl war ${cands[1].name || '—'} mit `
                                  + `${zahlKomma(Number(((cands[1].weightedShare || 0) * 100)))} %.`
                                : '';
                            return `${_aceTraceEntry.chosen || ''} steht in `
                                 + `${zahlKomma(Number(((cands[0] && cands[0].weightedShare || 0) * 100)))} % `
                                 + `der ausgewerteten Day-2-Listen vor Ort — ${_wo}.`
                                 + (_ankerAlter != null ? ` Das ist ${_ankerAlter} Tage her.` : '')
                                 + _alt;
                        })(),
                        candidates: cands.map(c => ({
                            card_name:        c.name || '',
                            archetype_share:  Number(((c.weightedShare || 0) * 100).toFixed(1)),
                            consistency_score: Math.round((c.weightedShare || 0) * 100),
                            major_share:      null,
                            major_deck_count: 0,
                        })),
                    };
                }

                // Quality audit — surface the data-quality summary as
                // a single info row so the user sees how many decklists
                // backed the build.
                const auditFindings = [];
                if (_dqEntry) {
                    /* EIN GRUENER HAKEN WAR DIE FALSCHE ANTWORT
                       (05.09.2026). Hier stand "✓ Data quality: 8
                       decklists analyzed (weight 0.40)" auf
                       `level: info` unter der Ueberschrift
                       "BUILD-QUALITÄTS-CHECK". Acht Listen sind keine
                       bestandene Pruefung, sondern die Warnung selbst —
                       und dass sie ALLE aus EINEM Turnier stammen
                       (Worlds 28.08., Plaetze 37-122), stand nirgends.

                       Der Bau ist deswegen nicht falsch: 47 der 60
                       Karten bewegen sich in keinem Szenario. Aber die
                       letzten Tech-Plaetze sind eine Momentaufnahme,
                       und wer das nicht weiss, faehrt mit einem
                       falschen Gefuehl von Sicherheit zum Turnier. */
                    const _dqq = result.dataQuality || {};
                    const _nT  = Number(_dqq.n_turniere || 0);
                    const _nL  = Number(_dqEntry.n_lists || _dqq.n_lists || 0);
                    /* 07.09.2026: "Datenbasis: 8 Listen" nannte den
                       Zaehler ohne den Nenner. Die Quelle fuehrt nur
                       Tag-2-Listen, also sind es 8 von 32 Piloten bei
                       797 Spielern im Feld. Beide Zusatzzahlen kommen
                       aus dataQuality (Quelle: labs_tournament_decks.csv,
                       `player_count` und `total_players`); fehlt eine,
                       faellt sie weg — geraten wird nichts. */
                    const _mcbA = window.MostConsistencyBuilder;
                    const _basisSatz = (_mcbA && typeof _mcbA.datenbasisSatz === 'function')
                        ? _mcbA.datenbasisSatz(Object.assign({}, _dqq, { n_lists: _nL }))
                        : `${_nL} Day-2-Listen`;
                    const _basisHinweis = (_mcbA && typeof _mcbA.datenbasisHinweis === 'function')
                        ? _mcbA.datenbasisHinweis(Object.assign({}, _dqq, { n_lists: _nL }))
                        : '';
                    const _teile = [];
                    if (_nT === 1) {
                        _teile.push('alle aus EINEM Turnier'
                            + (_dqq.turniere && _dqq.turniere[0] ? ` (${_dqq.turniere[0]})` : '')
                            + (_dqq.juengstes_turnier ? `, ${_dqq.juengstes_turnier}` : ''));
                    } else if (_nT > 1) {
                        _teile.push(`aus ${_nT} Turnieren`
                            + (_dqq.juengstes_turnier ? `, zuletzt ${_dqq.juengstes_turnier}` : ''));
                    }
                    if (_dqq.platz_von != null && _dqq.platz_bis != null) {
                        _teile.push(`Plätze ${_dqq.platz_von}–${_dqq.platz_bis}`);
                    }
                    // Duenn ist: zu wenige Listen ODER alles aus einem Turnier.
                    const _duenn = _dqEntry.decision === 'data_too_thin' || _nT === 1 || _nL < 12;
                    auditFindings.push({
                        level:   _duenn ? 'warn' : 'info',
                        message: `Datenbasis: ${_basisSatz}`
                               + (_teile.length ? ' — ' + _teile.join(' · ') : '')
                               + (_dqq.total_weight != null ? ` (Gewicht ${Number(_dqq.total_weight).toFixed(2)})` : ''),
                        hint:    (_basisHinweis ? _basisHinweis + ' ' : '')
                               + (_duenn
                                    ? 'Eine Stichprobe dieser Größe trägt die Kernkarten, '
                                      + 'nicht die letzten Tech-Plätze — die sind hier eine '
                                      + 'Momentaufnahme, keine Empfehlung. '
                                    : '')
                               + (_coreEntry
                                    ? `Kern-Schwelle bei ${(result.coreThreshold * 100).toFixed(0)} % — `
                                      + `${_coreEntry.slots ? _coreEntry.slots.length : 0} Karten sind Kern.`
                                    : ''),
                    });
                }

                /* WO DER BAU UND DAS AGGREGAT AUSEINANDERGEHEN.
                 *
                 * Der Betreiber sah "18 von 28 Decks spielen ein Stadion"
                 * und im Bau kein einziges. Beide Zahlen stimmten — sie
                 * zaehlen nur Verschiedenes: der Bau die Praesenzlisten
                 * (Worlds, n = 8), das Aggregat auch die Online-Listen.
                 * Ohne diese Zeile sieht das aus wie ein Fehler.
                 *
                 * Nur ab 15 Prozentpunkten Abweichung, sonst steht bei
                 * jedem Deck siebenmal dasselbe. Gemessen trifft das
                 * 5 von 63 Zellen, im Schnitt 0,6 Zeilen je Bau —
                 * angefuehrt von genau dem Fall, der den Anstoss gab.
                 *
                 * Die Online-Zahl ist eine NAEHERUNG und sagt das auch:
                 * online liegen nur Aggregate vor, keine Listen. Wer
                 * zwei verschiedene Stadien spielt, wird zweimal
                 * gezaehlt. Die Praesenzzahl ist exakt — dort gibt es
                 * echte Listen. */
                const katAudit = [];
                try {
                    const kats = result.kategorien || {};
                    const onlineRows = Array.isArray(window.currentCurrentMetaDeckCards)
                        ? window.currentCurrentMetaDeckCards : [];
                    const onlineJeKat = {};
                    let onlineListen = 0;
                    for (const r of onlineRows) {
                        const k = getCardTypeCategory(r.type || '');
                        const drin = parseInt(r.deck_inclusion_count || '0', 10) || 0;
                        const ges  = parseInt(r.total_decks_in_archetype || '0', 10) || 0;
                        if (ges > onlineListen) onlineListen = ges;
                        onlineJeKat[k] = (onlineJeKat[k] || 0) + drin;
                    }
                    /* Wenn die Typaufloesung nichts geliefert hat, ist die
                       Kategorie-Deckung keine Aussage — dann steht das da,
                       statt einer Zeile, die "Pokemon 8/8" behauptet.
                       (05.09.2026: bis dahin lieferte _kategorieDeckung
                       genau diesen einen Eintrag, weil die Spalte `type`
                       in allen 30.459 CSV-Zeilen leer ist.) */
                    if (kats._unbestimmt) {
                        katAudit.push({
                            level: 'info',
                            message: 'Kategorie-Deckung nicht bestimmbar — '
                                   + 'zu den Karten dieser Listen liegt kein Kartentyp vor.',
                            hint: 'Die Spalte `type` der Listen-Datei ist leer; die '
                                + 'Typen kommen sonst aus der Kartendatenbank. Ist der '
                                + 'Reiter Karten in dieser Sitzung noch nicht geladen '
                                + 'worden, fehlt die Zuordnung.',
                        });
                    }
                    for (const k of Object.keys(kats)) {
                        if (k === '_unbestimmt') continue;
                        const e = kats[k];
                        if (!e || !e.listen) continue;
                        const pMajor = (e.listenMit / e.listen) * 100;
                        if (!onlineListen) continue;
                        // Gedeckelt: die Summe kann ueber die Listenzahl
                        // hinauslaufen, wenn ein Deck zwei Karten der
                        // Kategorie spielt. Mehr als "alle" gibt es nicht.
                        const roh = onlineJeKat[k] || 0;
                        const mit = Math.min(roh, onlineListen);
                        const pOnline = (mit / onlineListen) * 100;
                        if (Math.abs(pOnline - pMajor) < 15) continue;
                        katAudit.push({
                            level: e.gebaut === 0 && pOnline >= 50 ? 'warn' : 'info',
                            message: `${k}: vor Ort ${e.listenMit}/${e.listen} `
                                   + `(${pMajor.toFixed(0)} %) · online ~${mit}/${onlineListen} `
                                   + `(${pOnline.toFixed(0)} %) — gebaut: ${e.gebaut}`,
                            hint: 'Gebaut wird aus den Listen vor Ort. Die Online-Zahl '
                                + 'ist eine Näherung: online liegen nur Aggregate vor, '
                                + 'keine Listen — wer zwei Karten dieser Kategorie '
                                + 'spielt, ist doppelt gezählt.',
                        });
                    }
                } catch (_e) { /* die Zeile ist Zusatz, nie Voraussetzung */ }
                auditFindings.push(...katAudit);

                // Phase 4.5 alternative-count suggestions — non-blocking
                // diagnostic. Each event tells the user "the builder
                // kept N copies but the day-2 list plurality plays M and
                // places clearly better; consider M". Rendered as a
                // standalone section in the Why? modal so the user
                // can decide whether to manually adjust the count.
                const altSuggestions = (result.trace || [])
                    .filter(ev => ev.phase === 4.5 && ev.decision === 'alternative_count_suggestion')
                    .map(ev => ({
                        card_name:        ev.card,
                        slotType:         ev.slotType,
                        builder_count:    ev.naive_count,
                        suggested_count:  ev.suggested_count,
                        plurality_share:  ev.plurality_share,
                        plurality_n:      ev.plurality_n,
                        naive_n:          ev.naive_n,
                        plurality_median: ev.plurality_median,
                        naive_median:     ev.naive_median,
                        placement_gap:    ev.placement_gap,
                        p_value:          ev.p_value,
                        weighted_avg:     ev.weighted_avg,
                        direction:        ev.direction,
                    }));

                window.lastConsistencyBuild = window.lastConsistencyBuild || {};
                window.lastConsistencyBuild[source] = {
                    source,
                    archetype:    archetype || '',
                    generated_at: new Date().toISOString(),
                    deck_size:    liveTotal,
                    // "lists analyzed" ohne Nenner las sich wie "so viele
                    // Leute spielen das Deck". Die Quelle fuehrt nur
                    // Tag-2-Listen — derselbe Satz wie im Toast, nur
                    // englisch, weil dieser Bericht englisch ist.
                    algo_desc:    `MostConsistencyBuilder (Phase Y.2) — 6-phase per-decklist success-weighted build · Core @ ${(result.coreThreshold * 100).toFixed(0)}% · `
                                + ((window.MostConsistencyBuilder && typeof window.MostConsistencyBuilder.datenbasisSatz === 'function')
                                    ? window.MostConsistencyBuilder.datenbasisSatz(result.dataQuality, 'en')
                                    : `${result.dataQuality.n_lists || 0} Day 2 lists`)
                                + ' analyzed.',
                    layers: {
                        meta_boost:       false,
                        time_decay:       false,
                        latest_major_anchor: false,
                        tech_audit_active_categories: [],
                        phase_y2:         true,
                    },
                    /* B1 (07.09.2026): welche Skala `cards[].consistency_score`
                       traegt. Hier ist es der erfolgsgewichtete Anteil in
                       Prozent (0-100) — siehe reportCards oben. Der
                       Warum?-Kasten liest das Feld und schreibt den Nenner
                       an jede Zahl. */
                    score_scale:      'y2_anteil',
                    cards:            reportCards,
                    ace_spec_pick:    acePick,
                    quality_audit:    { findings: auditFindings },
                    alt_suggestions:  altSuggestions,
                    /* WAS KNAPP NICHT HINEINPASSTE (05.09.2026).
                       Bis heute endete die Tech-Auswahl mit einem `break`,
                       sobald die Slots voll waren — ohne Spur. Der Bericht
                       nannte, was gewaehlt wurde, nie was daneben lag.
                       Genau danach fragt aber jeder, der die gebaute Liste
                       mit echten Decklisten vergleicht: bei Mega Excadrill
                       faellt so Brock's Scouting heraus, das 5 von 8
                       Worlds-Listen mit im Schnitt 2,8 Kopien spielen. */
                    near_misses: (result.trace || [])
                        .filter(ev => ev.phase === 4 && ev.decision === 'tech_nicht_platziert')
                        .flatMap(ev => ev.karten || []),
                    gleichstaende: (result.trace || [])
                        .filter(ev => ev.phase === 4 && ev.decision === 'tech_gleichstand')
                        .flatMap(ev => ev.faelle || []),
                    // Raw trace stashed for power-users / dev tools —
                    // not rendered by the modal but invaluable in
                    // console when debugging "why did THIS land?"
                    _phase_y2_trace:  result.trace || [],
                };

                // Swap-candidate bench: the build's own scoring minus the
                // final deck. best_variant carries set_code/set_number
                // (NOT set/number — mixing those up yields undefined keys).
                const _deckKeys = new Set((result.deck || [])
                    .map(e => e && e.card && e.card.key).filter(Boolean));
                const _benchRaw = (result.scoredCards || [])
                    .filter(c => c && !_deckKeys.has(c.key) && !c.is_basic_energy)
                    .map(c => ({
                        name: c.name,
                        set: (c.best_variant && c.best_variant.set_code) || '',
                        number: (c.best_variant && c.best_variant.set_number) || '',
                        usagePct: (c.weightedShare || 0) * 100,
                        avgCount: c.weightedAvgCount || 0,
                        // Die zwei Zahlen der Bank stehen auf VERSCHIEDENEN
                        // Nennern: usagePct/weightedShare teilt durch ALLE
                        // Listen des Archetyps, avgCount/weightedAvgCount nur
                        // durch die Listen MIT der Karte. Bis zum 08.09.2026
                        // standen sie unbeschriftet nebeneinander ("38 % ·
                        // Ø 2,8"), und ein Leser nahm beide auf demselben
                        // Nenner. Die Rohzahlen liegen hier bereit — sie
                        // wurden nur nicht mitgenommen.
                        nListsWith: c.n_lists_with || 0,
                        nListsTotal: c.n_lists_total || 0,
                        isAceSpec: !!c.is_ace_spec,
                        type: c.type || '',
                    }));
                const _benchMore = (result.deck || [])
                    .filter(e => e && e.card && !e.card.is_basic_energy)
                    .map(e => ({
                        name: fixCardNameEncoding(String(e.card.name || '').trim()),
                        inDeck: e.count || 0,
                        avgCount: e.card.weightedAvgCount || 0,
                    }));
                _finalizeDeckBench(source, _benchRaw, _benchMore);
            } catch (err) {
                console.warn('[MostConsistencyBuilder] failed to populate Why? report:', err);
            }

            if (typeof showToast === 'function') {
                /* "8 Listen ausgewertet" war die halbe Zahl (07.09.2026).
                   Die Quelle fuehrt nur Tag-2-Listen; bei Mega Excadrill
                   sind das 8 von 32 Piloten in einem Feld von 797. Der
                   Satz kommt aus MostConsistencyBuilder.datenbasisSatz(),
                   damit alle vier Anzeigen dieselbe Formulierung tragen
                   und keine den Hinweis einzeln verlieren kann. */
                const _mcb = window.MostConsistencyBuilder;
                const _basis = (_mcb && typeof _mcb.datenbasisSatz === 'function')
                    ? _mcb.datenbasisSatz(result.dataQuality)
                    : `${result.dataQuality.n_lists} Day-2-Listen`;
                showToast(
                    `✓ ${archetype}: ${liveTotal}/60 Karten · `
                    + `${(typeof getLang === 'function' && getLang() === 'en') ? 'Core cards from' : 'Kernkarten ab'} ${(result.coreThreshold * 100).toFixed(0)} % · `
                    + `${_basis}`,
                    'success', 4000
                );
            }
            return { applied: true };
        }


        // ────────────────────────────────────────────────────────────
        // Major-anchor FORMAT GATE.
        //
        // Every structural Major mechanism in the consistency builder —
        // the absent-from-Major hard cap, the 4-of skeleton lock, the
        // conditional-avg count locks, the co-occurrence map — anchors on
        // "the latest Major chunk" and is documented to stay dormant
        // after a set rotation until the first current-format Major
        // chunk exists.
        //
        // The chunk loader (app-core.js _loadTournamentCardsChunked) is
        // itself format-aware and returns [] when no chunk matches
        // format_window.current_set — but it reads format_window.json
        // WITHOUT cache-busting, so a stale cached window (as during the
        // 2026-07-17→21 config lag) can still hand previous-format rows
        // to this function. Observed result then (Alakazam Dudunsparce,
        // TEF-PBL week 2): anchored on NAIC (TEF-CRI, 46 decks), the
        // Toucannon line (80% of current online decks — PBL cards that
        // could not exist at NAIC) was hard-capped to 24, Nighttime Mine
        // (71.7% at NAIC, 35% now) skeleton-locked at 4-of over Battle
        // Cage (30.4% at NAIC, 80% now).
        //
        // This gate is the defense-in-depth for that path: it drops
        // Major rows dated before format_window.in_person_legal_date,
        // restoring the dormant state everywhere at once, and un-gates
        // by itself the moment the first current-format Major chunk
        // appears. The same format window also feeds the Phase Y.2
        // per-decklist builder via opts.minDate (see
        // _runMostConsistencyBuilderPath). No set codes in code. On a
        // failed format_window fetch the gate stays OPEN for that build
        // (silently changing builds on a network hiccup would be worse
        // than one stale build) — but the failure is NOT cached, so the
        // next build retries the fetch.
        // ────────────────────────────────────────────────────────────
        let _builderFwPromise = null;
        function _loadFormatWindowForBuilder() {
            if (!_builderFwPromise) {
                _builderFwPromise = fetch('data/format_window.json?t=' + Date.now())
                    .then(r => {
                        if (!r.ok) throw new Error('format_window HTTP ' + r.status);
                        return r.json();
                    })
                    .catch(() => { _builderFwPromise = null; return null; });
            }
            return _builderFwPromise;
        }

        function _filterMajorRowsToCurrentFormat(rows, fw) {
            if (!Array.isArray(rows) || rows.length === 0) return { rows: rows || [], dropped: 0 };
            // in_person_legal_date is ISO → Date.parse gives UTC midnight,
            // matching _parseAnyTournamentDate's "Returns Date (UTC)" — a
            // Major held ON the first legal day must be kept, and a local-
            // midnight parser would drop it for every UTC+x visitor.
            const legal = fw && fw.in_person_legal_date ? Date.parse(String(fw.in_person_legal_date)) : NaN;
            if (!Number.isFinite(legal)) return { rows, dropped: 0 };
            const kept = rows.filter(r => {
                const d = _parseAnyTournamentDate(r.tournament_date);
                // Undated rows are kept: dropping data we cannot date would
                // be a silent repair.
                if (!d) return true;
                return d.getTime() >= legal;
            });
            return { rows: kept, dropped: rows.length - kept.length };
        }
        if (typeof window !== 'undefined') {
            window._filterMajorRowsToCurrentFormat = _filterMajorRowsToCurrentFormat;
        }

        // ────────────────────────────────────────────────────────────
        // Swap-candidate bench ("Tausch-Kandidaten — die nächsten 15").
        //
        // After a Max-Consistency build, the cards the build ALMOST took:
        // for tournament testing the user packs the 60 + these, and swaps
        // between rounds. Fed from the build's own scoring (never re-derived
        // from separate meta stats — the numbers must match the build).
        // v1 is deliberately read-only: the per-card add path writes global
        // print preferences (setRarityPreference) and would leave the deck
        // at 61/60 — package actions only (proxy print list / copy list).
        // ────────────────────────────────────────────────────────────
        const DECK_BENCH_SHOW = 15;
        const DECK_BENCH_MAX = 25;

        function _benchPackCount(row) {
            if (row.isAceSpec) return 1;
            const c = Math.ceil(row.avgCount || 0);
            return Math.min(4, Math.max(1, c || 1));
        }

        // Category top-up: a bench of 15 same-type fillers is useless at the
        // table — if a Stadium/Supporter/Tool alternative exists among the
        // candidates but not in the top slice, pull the best one in.
        function _benchTopUp(sorted) {
            const top = sorted.slice(0, DECK_BENCH_SHOW);
            const rest = sorted.slice(DECK_BENCH_SHOW, DECK_BENCH_MAX + 10);
            for (const cat of ['Stadium', 'Supporter', 'Tool']) {
                if (top.some(r => (r.type || '').includes(cat))) continue;
                const idx = rest.findIndex(r => (r.type || '').includes(cat));
                if (idx === -1) continue;
                const pulled = rest.splice(idx, 1)[0];
                // Replace the weakest top row that isn't itself a sole
                // category representative.
                for (let i = top.length - 1; i >= 0; i--) {
                    const t = top[i].type || '';
                    const cat2 = ['Stadium', 'Supporter', 'Tool'].find(c2 => t.includes(c2));
                    if (!cat2 || top.filter(r => (r.type || '').includes(cat2)).length > 1) {
                        rest.unshift(top.splice(i, 1)[0]);
                        break;
                    }
                }
                top.push(pulled);
            }
            top.sort((a, b) => b.usagePct - a.usagePct);
            return top.concat(rest).slice(0, DECK_BENCH_MAX);
        }

        function _finalizeDeckBench(source, benchRaw, moreCopies) {
            const rows = benchRaw
                .filter(r => r && r.name && (r.usagePct || 0) > 0)
                .sort((a, b) => (b.usagePct || 0) - (a.usagePct || 0))
                .slice(0, DECK_BENCH_MAX + 15);
            const finalRows = _benchTopUp(rows).map(r => {
                const name = fixCardNameEncoding(String(r.name || '').trim());
                let set = r.set || '', number = r.number || '';
                try {
                    const pref = getPreferredVersionForCard(name, set, number);
                    if (pref) { set = pref.set; number = pref.number; }
                } catch (_) { /* keep the original set/number */ }
                return { ...r, name, set, number, packCount: _benchPackCount(r) };
            });
            const more = (moreCopies || [])
                .filter(r => r && r.avgCount > 0 && Math.round(r.avgCount) > r.inDeck)
                .map(r => ({ ...r, addCount: Math.round(r.avgCount) - r.inDeck }))
                .sort((a, b) => (b.avgCount - b.inDeck) - (a.avgCount - a.inDeck))
                .slice(0, 5);
            window.lastConsistencyBuild = window.lastConsistencyBuild || {};
            const report = window.lastConsistencyBuild[source] =
                window.lastConsistencyBuild[source] || { source };
            report.bench = finalRows;
            report.bench_more_copies = more;
            renderDeckBench(source);
        }

        function renderDeckBench(source) {
            const el = document.getElementById(`${source}BenchSection`);
            if (!el) return;
            const report = (window.lastConsistencyBuild || {})[source];
            const rows = (report && report.bench) || [];
            if (rows.length === 0) {
                el.classList.add('d-none');
                el.innerHTML = '';
                return;
            }
            const shown = rows.slice(0, DECK_BENCH_SHOW);
            const extra = rows.slice(DECK_BENCH_SHOW);
            const totalCopies = rows.reduce((s, r) => s + r.packCount, 0);
            const rowHtml = (r) => {
                const img = (typeof getCardImageSource === 'function' && getCardImageSource(r.name, r.set, r.number)) || '';
                const pct = Math.round(r.usagePct);
                return `
                <div class="deck-bench-row">
                    ${img ? `<img class="deck-bench-thumb" style="width:44px;height:61px" loading="lazy" src="${escapeHtml(img)}" alt="" onerror="this.style.visibility='hidden'">` : '<span class="deck-bench-thumb"></span>'}
                    <div class="deck-bench-main">
                        <span class="deck-bench-name">${escapeHtml(r.name)}</span>
                        <span class="deck-bench-set">${escapeHtml(r.set)} ${escapeHtml(String(r.number))}${r.isAceSpec ? ` · <span class="deck-bench-ace">${t('bench.aceSwap') || 'ACE SPEC — tauscht deinen ACE SPEC'}</span>` : ''}</span>
                        <span class="deck-bench-bar"><span style="width:${Math.min(100, pct)}%"></span></span>
                    </div>
                    <div class="deck-bench-nums">
                        <span class="deck-bench-pct" title="${r.nListsTotal ? `in ${r.nListsWith} von ${r.nListsTotal} Listen (erfolgsgewichtet)` : ''}">${pct}%</span>
                        <span class="deck-bench-count">${r.nListsTotal ? `dort ` : ''}Ø ${zahlKomma((r.avgCount || 0))} → ${r.packCount}×</span>
                    </div>
                </div>`;
            };
            const moreRows = (report.bench_more_copies || []).map(r =>
                `<div class="deck-bench-more-row">${escapeHtml(r.name)}: ${r.inDeck}× ${t('bench.inDeck') || 'im Deck'}, Ø ${zahlKomma((r.avgCount))} → +${r.addCount} ${t('bench.copies') || 'Kopie(n) einpacken'}</div>`
            ).join('');
            el.innerHTML = `
            <details class="deck-bench">
                <summary>🔄 ${t('bench.title') || 'Tausch-Kandidaten — die nächsten'} ${shown.length}
                    <span class="deck-bench-sub">(${totalCopies} ${t('bench.copiesTotal') || 'Karten zum Einpacken'})</span>
                </summary>
                <p class="deck-bench-hint">${t('bench.hint') || 'Nicht im Deck, aber knapp dahinter. Fürs Testing: 60 + diese Karten einpacken und zwischen den Runden tauschen. Zum Übernehmen die Karte oben regulär ins Deck holen — und eine dafür raus.'}</p>
                <div class="deck-bench-actions">
                    <button type="button" class="btn btn-outline btn-sm" onclick="deckBenchToProxy('${source}')">${t('bench.toProxy') || 'Alle → Proxy-Druckliste'} (${totalCopies})</button>
                    <button type="button" class="btn btn-outline btn-sm" onclick="deckBenchCopy('${source}')">${t('bench.copy') || 'Als Liste kopieren'}</button>
                </div>
                <div class="deck-bench-rows">${shown.map(rowHtml).join('')}</div>
                ${extra.length > 0 ? `<details class="deck-bench-extra"><summary>${t('bench.showMore') || 'Weitere anzeigen'} (${extra.length})</summary>${extra.map(rowHtml).join('')}</details>` : ''}
                ${moreRows ? `<div class="deck-bench-more"><h5>${t('bench.moreCopies') || 'Mehr Kopien testen'}</h5>${moreRows}</div>` : ''}
            </details>`;
            el.classList.remove('d-none');
        }

        function deckBenchToProxy(source) {
            const report = (window.lastConsistencyBuild || {})[source];
            const rows = (report && report.bench) || [];
            if (rows.length === 0 || typeof addCardToProxy !== 'function') return;
            let copies = 0;
            rows.forEach(r => {
                addCardToProxy(r.name, r.set, r.number, r.packCount, true);
                copies += r.packCount;
            });
            if (typeof renderProxyQueue === 'function') renderProxyQueue();
            if (typeof showToast === 'function') {
                showToast((t('bench.proxyDone') || '{n} Karten zur Proxy-Druckliste hinzugefügt').replace('{n}', String(copies)), 'success');
            }
        }

        function deckBenchCopy(source) {
            const report = (window.lastConsistencyBuild || {})[source];
            const rows = (report && report.bench) || [];
            if (rows.length === 0) return;
            const text = rows.map(r => `${r.packCount} ${r.name} ${r.set} ${r.number}`).join('\n');
            const done = () => { if (typeof showToast === 'function') showToast(t('bench.copied') || 'Liste kopiert', 'success'); };
            if (navigator.clipboard && navigator.clipboard.writeText) {
                navigator.clipboard.writeText(text).then(done).catch(() => { /* clipboard blocked */ });
            }
        }

        if (typeof window !== 'undefined') {
            window.renderDeckBench = renderDeckBench;
            window.deckBenchToProxy = deckBenchToProxy;
            window.deckBenchCopy = deckBenchCopy;
        }

        async function autoCompleteConsistency(source, rarityMode, options) {
            // ─────────────────────────────────────────────────────────────
            // TABLE OF CONTENTS (2,620-line function — navigation aid added
            // 2026-06-11 audit Punkt 3). Search for the SECTION markers
            // below to jump to a phase:
            //
            //   §0   Input validation + source resolution     L7017
            //   §1   Phase Y.2 hook (new builder fast-path)   L7097
            //   §2   Aggregate cards by name                  L7177
            //   §3   Combined variants (per-print rollup)     L7220
            //   §4   Per-card statistics + meta boost         L7271
            //   §5   Stage 0: ACE-SPEC pick                   ~L8011
            //   §5b  Stage 0: User-pinned cards               ~L8044
            //   §5c  Stage 0b: Skeleton lock                  ~L8516
            //   §5d  Stage 0c: Energy budget                  ~L8608
            //   §5e  Stage 0d: Stadium budget                 ~L8684
            //   §5f  Stage 0e: Pokémon line lock              ~L8779
            //   §6   Stage 1: Core cards (score ≥ 75)         ~L8867
            //   §7   Stage 2: Extended cards (score ≥ 40)     ~L8943
            //   §8   Largest-Remainder redistribution         ~L9003
            //   §9   Bidirectional LRM swap                   ~L9028
            //   §10  Basic-energy fallback fill               ~L9050
            //   §11  Quality audit + apply to deck            ~L9300+
            //
            // The big stages (§5–§10) all read from `consistencyDeck` +
            // `deckCards` mutable closures and share helper lambdas
            // (`isBasicEnergyCardEntry`, `_isEnergyCardEntry`, etc.)
            // defined at the head of §5. Extracting a phase requires
            // either passing those helpers in or hoisting them to
            // module scope — high-regression-risk without screenshot
            // diffing, so the work is currently incremental: extracted
            // helpers (`_redistributeByLargestRemainder`,
            // `_trimByReverseLrm`, `_bidirectionalLrmSwap`) live at
            // module scope and are called from §8/§9 above.
            // ─────────────────────────────────────────────────────────────

            // §0 — Diagnostic trace — when the user reports "button does nothing"
            // these console lines pinpoint which step bails. The Surface-Audit
            // 2026-05-27 found this handler had four distinct silent-return
            // paths with no user feedback. Logs are info-level so they
            // surface in normal console + Safari Web Inspector.
            console.info('[autoCompleteConsistency] CLICK', { source: source, rarityMode: rarityMode });

            if (source !== 'cityLeague' && source !== 'currentMeta' && source !== 'pastMeta') {
                console.warn('[autoCompleteConsistency] aborted: invalid source', source);
                if (typeof showToast === 'function') {
                    showToast('Interner Fehler: ungültige Deck-Quelle "' + source + '"', 'warning');
                }
                return;
            }

            // Anti-Tech build mode — caller hands a single target
            // archetype name + aggression preset; the TechAudit pass
            // below switches from "weighted meta field" to "this one
            // opponent" when these are set. Passed in instead of read
            // from window state so unit tests / future callers can
            // drive the algo without UI plumbing.
            const _opts = options || {};
            const _antiTechTarget = (_opts.antiTechTarget || '').toString().trim() || null;
            const _antiTechAggression = (_opts.antiTechAggression || 'standard').toString();

            // Major-anchor format gate (see _filterMajorRowsToCurrentFormat).
            // Resolved once per build — but only after the cheap input
            // validation below, so a fetch can't delay the error toasts.
            // _gateMajorRows is used at EVERY read of
            // window.currentMetaTournamentCardsData inside this function
            // so no Major mechanism can see previous-format rows.
            let _builderFw = null;
            let _majorGateDropped = 0;
            const _gateMajorRows = (rows) => {
                const res = _filterMajorRowsToCurrentFormat(rows || [], _builderFw);
                if (res.dropped > 0 && res.rows.length === 0 && _majorGateDropped === 0) {
                    _majorGateDropped = res.dropped;
                    devLog(`[Consistency][MajorGate] ${res.dropped} previous-format Major row(s) ignored `
                        + `(before in_person_legal_date ${_builderFw && _builderFw.in_person_legal_date}) — `
                        + `Major anchor dormant until the first current-format Major.`);
                }
                return res.rows;
            };

            // Set global rarity preference
            if (rarityMode) {
                globalRarityPreference = rarityMode;
            }
            
            let cardsKey, cards;
            if (source === 'cityLeague') {
                cardsKey = 'currentCityLeagueDeckCards';
                cards = window[cardsKey];
            } else if (source === 'currentMeta') {
                cardsKey = 'currentCurrentMetaDeckCards';
                cards = window[cardsKey];
            } else if (source === 'pastMeta') {
                cards = pastMetaCurrentCards;
            }
            // FE-58: nur die Vorlieben dieses Archetyps leeren (s. o.).
            _seltenheitFuerGenerierenLeeren(cards);

            console.info('[autoCompleteConsistency] cards loaded', {
                source: source,
                cardsKey: cardsKey || '(pastMetaCurrentCards)',
                cardsLength: (cards && cards.length) || 0,
                archetype: source === 'cityLeague' ? window.currentCityLeagueArchetype
                         : source === 'currentMeta' ? window.currentMetaArchetype
                         : window.pastMetaCurrentArchetype
            });

            // Differentiate "no archetype selected" from "archetype loaded
            // but card list is empty" so the user knows what to do next.
            if (!cards || cards.length === 0) {
                let _arch;
                if (source === 'cityLeague') _arch = window.currentCityLeagueArchetype;
                else if (source === 'currentMeta') _arch = window.currentMetaArchetype;
                else _arch = window.pastMetaCurrentArchetype;
                console.warn('[autoCompleteConsistency] aborted: no cards available', {
                    source: source,
                    archetype: _arch || null,
                    cardsLength: (cards && cards.length) || 0,
                    cardsType: typeof cards
                });
                if (!_arch) {
                    showToast(t('deck.noArchetypeSelected') || 'Bitte wähle erst einen Archetyp aus', 'warning');
                } else {
                    showToast(t('deck.noCardsToAdd'), 'warning');
                }
                return;
            }
            
            devLog('[autoCompleteConsistency] Starting CONSISTENCY-based deck generation');
            devLog('[autoCompleteConsistency] Total available cards:', cards.length);
            console.info('[autoCompleteConsistency] PROCEEDING with', cards.length, 'cards');

            // Validation passed — now resolve the format window (cached
            // across builds; a failed fetch retries next build).
            if (source === 'currentMeta') {
                _builderFw = await _loadFormatWindowForBuilder();
            }

            // ==========================================
            // Phase Y.2 — New Most-Consistency builder hook.
            //
            // When js/deck-builder-consistency.js has loaded the
            // per-decklist CSV AND the selected archetype has a
            // record in that data, run the rebuilt 6-phase
            // algorithm (ACE-SPEC → Core → Tech-packages → trim).
            // The new path consumes REAL per-decklist data with
            // success-weighted scoring per the maintainer's 10-rule
            // spec — much more accurate than the aggregated stats
            // the legacy stages below can see.
            //
            // Falls back to the legacy path (Stage 0/0c/1/2/LRM/
            // EnergyFloor/EnergyCeiling/FinalFill) when:
            //   • MostConsistencyBuilder isn't loaded yet (still
            //     fetching the CSV), OR
            //   • the archetype label has no per-decklist data
            //     (newer archetype, JP-only, etc.), OR
            //   • the build returns a sub-10-card deck (data too
            //     thin — Phase 6 already flagged it).
            //
            // The legacy stages stay intact below this branch so
            // any regression in the new builder degrades gracefully
            // instead of breaking the whole feature.
            /* B5 (07.09.2026): traegt die Messung des abgelehnten
               Y.2-Pfades bis zum Legacy-Bericht durch. `null`, solange
               nichts abgelehnt wurde. */
            let _mindestzahlVerfehlt = null;
            const _archetypeForNewBuilder =
                source === 'cityLeague' ? window.currentCityLeagueArchetype :
                source === 'currentMeta' ? window.currentMetaArchetype :
                window.pastMetaCurrentArchetype;
            if (window.MostConsistencyBuilder
                && typeof window.MostConsistencyBuilder.build === 'function'
                && _archetypeForNewBuilder) {
                try {
                    const _newPath = await _runMostConsistencyBuilderPath(
                        source, _archetypeForNewBuilder
                    );
                    if (_newPath && _newPath.applied) {
                        console.info('[autoCompleteConsistency] ✓ Phase Y.2 (MostConsistencyBuilder) used — legacy stages bypassed.');
                        /* ── DIESES `return` SPRINGT UEBER DEN ABSCHLUSS ──
                         *
                         * BEFUND 06.09.2026, live nachgemessen: nach
                         * einem Y.2-Bau stand im Block "Dein Build vs
                         * Vanilla" weiterhin "Kein Deck geladen" —
                         * obwohl `_userDeckCardNames()` 21 Namen fand
                         * und `window.currentMetaDeck` gefuellt war.
                         * Ein Aufruf von Hand
                         * (`window.refreshUserVsVanillaPanel()`) malte
                         * den Block sofort richtig.
                         *
                         * Die Ursache ist dieses `return`. Der
                         * Abschlussblock der Legacy-Stufen (Z. ~10611
                         * bis ~10676) macht ZWEI Dinge, die der
                         * Y.2-Pfad nie erreicht:
                         *
                         *   1. Er schreibt den Vanilla-Schnappschuss
                         *      (`window.lastVanillaDeck[source]`).
                         *      Ohne ihn sagt der Karten-Diff dauerhaft
                         *      "erst Consistency Generate laufen
                         *      lassen" — direkt NACH dem Bau.
                         *      Nachgeprueft: `window.lastVanillaDeck`
                         *      war `undefined`, obwohl der Bau lief.
                         *   2. Er stoesst den Vergleichsblock an.
                         *
                         * Ohne beides haengt der Block allein an der
                         * rAF-Kette ueber `updateDeckDisplay`
                         * (`scheduleDeckDisplayUpdate` → Z. ~1307).
                         * Die feuert manchmal frueh genug und manchmal
                         * nicht — daher sah es wie ein Wettlauf aus.
                         * Es ist keiner: der direkte Aufruf fehlt
                         * schlicht.
                         *
                         * Der Schnappschuss steht hier statt in
                         * `_runMostConsistencyBuilderPath`, weil
                         * `_antiTechTarget` eine Ortsvariable DIESER
                         * Funktion ist. Ein Tech-Bau darf den
                         * Vanilla-Eimer nicht ueberschreiben — das
                         * waere genau die Grundlinie, gegen die der
                         * Nutzer vergleichen will. */
                        try { _schnappBauSchnappschuss(source, _antiTechTarget); }
                        catch (e) { devLog('[autoCompleteConsistency] Y.2-Schnappschuss fehlgeschlagen:', e); }
                        return;
                    }
                    /* B5: nicht nur in die Konsole. Der Rueckfall wegen zu
                       duenner Praesenzdaten muss im Warum?-Kasten stehen —
                       siehe die Notiz an der Rueckgabe in
                       _runMostConsistencyBuilderPath. */
                    if (_newPath && _newPath.duennerBestand) {
                        _mindestzahlVerfehlt = _newPath.duennerBestand;
                    }
                    console.info('[autoCompleteConsistency] Phase Y.2 declined, falling back to legacy stages:', _newPath?.reason);
                    /* FE-77: unter einer Variante NICHT auf das ganze Deck
                       zurueckfallen — das waere ein Bau, der die Variante
                       still ignoriert. Stattdessen sagen, woran es liegt. */
                    if (source === 'currentMeta' && window.DeckVariante
                        && window.DeckVariante.aktiv(_archetypeForNewBuilder)) {
                        const _nV = window.DeckVariante.listenDerVariante(_archetypeForNewBuilder).length;
                        const _txt = window.DeckVariante.texte(typeof getLang === 'function' && getLang() === 'en' ? 'en' : 'de').bauLeer
                            .replace('{n}', String(_nV));
                        if (typeof showToast === 'function') showToast(_txt, 'warning', 6000);
                        console.info('[autoCompleteConsistency] Variante aktiv, kein Rueckfall:', _newPath?.reason);
                        return;
                    }
                } catch (err) {
                    console.warn('[autoCompleteConsistency] Phase Y.2 threw, falling back to legacy:', err && err.message);
                }
            }

            // Catch silent exceptions that would otherwise become unhandled
            // promise rejections (some browsers swallow these without a
            // visible error). Wrapping the heavy lifting lets the user see
            // a toast + a console error so the failure isn't invisible.
            try {

            // Clear existing deck
            devLog('[autoCompleteConsistency] Clearing existing deck...');
            if (source === 'cityLeague') {
                window.cityLeagueDeck = {};
                window.cityLeagueDeckOrder = [];
                saveCityLeagueDeck();
            } else if (source === 'currentMeta') {
                window.currentMetaDeck = {};
                window.currentMetaDeckOrder = [];
                saveCurrentMetaDeck();
            } else if (source === 'pastMeta') {
                window.pastMetaDeck = {};
                window.pastMetaDeckOrder = [];
                savePastMetaDeck();
            }
            
            // Get current archetype
            let currentArchetype;
            if (source === 'cityLeague') {
                currentArchetype = window.currentCityLeagueArchetype;
            } else if (source === 'currentMeta') {
                currentArchetype = window.currentMetaArchetype;
            } else if (source === 'pastMeta') {
                currentArchetype = window.pastMetaCurrentArchetype;
            }
            devLog('[autoCompleteConsistency] Building consistency deck for:', currentArchetype);
            
            // ==========================================
            // 1. AGGREGATE CARDS BY CARD_NAME
            // ==========================================
            const uniqueCards = {};
            for (const card of cards) {
                const echterName = fixCardNameEncoding((card.card_name || card.full_card_name || card.name || '').toString().trim());
                if (!echterName) continue;
                // FE-119: je Karte (Pokémon-Druck + Nachdrucke), nicht je Name.
                const cardName = (typeof kartenZeilenSchluessel === 'function'
                    && kartenZeilenSchluessel({ ...card, card_name: echterName })) || echterName;

                const deckCountValue = parseInt(card.deck_count || card.deck_inclusion_count || 0) || 0;
                const totalCountValue = parseFloat(card.total_count || 0) || 0;
                const avgCountValue = parseLocaleNumber(card.average_count || card.avg_count || 0, 0);

                if (!uniqueCards[cardName]) {
                    uniqueCards[cardName] = { 
                        ...card, card_name: echterName, deck_count: deckCountValue, total_count: totalCountValue,
                        sum_avg_count: avgCountValue, count_entries: 1,
                        max_count: parseInt(card.max_count || 0)
                    };
                } else if (typeof istLegendaryStadion === 'function'
                    && istLegendaryStadion(card.set_code, card.set_number)
                    && istLegendaryStadion(uniqueCards[cardName].set_code, uniqueCards[cardName].set_number)
                    && String(card.set_number).trim() !== String(uniqueCards[cardName].set_number).trim()) {
                    /* UI-161: zweite Haelfte desselben Legendary-Stadions. Dieselben Listen spielen BEIDE
                       Haelften: die Listenzahl bleibt, Menge, Schnitt und Hoechstzahl addieren sich (2 + 2 = 4
                       je Name). Verteilt wird nach dem Bau wieder auf beide Nummern (siehe unten). */
                    uniqueCards[cardName].deck_count = Math.max(uniqueCards[cardName].deck_count, deckCountValue);
                    uniqueCards[cardName].total_count += totalCountValue;
                    uniqueCards[cardName].sum_avg_count += avgCountValue;
                    uniqueCards[cardName].max_count = parseInt(uniqueCards[cardName].max_count || 0) + parseInt(card.max_count || 0);
                } else {
                    uniqueCards[cardName].deck_count += deckCountValue;
                    uniqueCards[cardName].total_count += totalCountValue;
                    uniqueCards[cardName].sum_avg_count += avgCountValue;
                    uniqueCards[cardName].count_entries += 1;
                    uniqueCards[cardName].max_count = Math.max(
                        parseInt(uniqueCards[cardName].max_count || 0),
                        parseInt(card.max_count || 0)
                    );
                }
            }
            
            const resolvedTotalDecks = resolveBuilderTotalDecks(source, currentArchetype, cards, uniqueCards);

            // Cap total_count at legal maximum (Ace Spec/Radiant = 1, Basic Energy = 59, else = 4)
            for (const cardName in uniqueCards) {
                const card = uniqueCards[cardName];
                const legalMaxCopies = getLegalMaxCopies(card.card_name, card);
                card.total_count = Math.min(card.total_count, card.deck_count * legalMaxCopies);
                const percentage = Math.min(100, Math.max(0, (card.deck_count / resolvedTotalDecks) * 100));
                card.total_decks_in_archetype = resolvedTotalDecks;
                card.percentage_in_archetype = percentage.toFixed(2).replace('.', ',');
            }
            
            let deckCards = Object.values(uniqueCards);
            devLog('[autoCompleteConsistency] After aggregation:', deckCards.length, 'unique cards');
            
            // ==========================================
            // COMBINED VARIANTS: Group by strict base name, merge set prints
            // ==========================================
            const variantGroups = {};
            for (const card of deckCards) {
                const baseName = getStrictBaseCardName(card.card_name);
                if (!variantGroups[baseName]) variantGroups[baseName] = [];
                variantGroups[baseName].push(card);
            }

            const mergedDeckCards = [];
            for (const baseName in variantGroups) {
                const group = variantGroups[baseName];
                if (group.length === 1) {
                    mergedDeckCards.push(group[0]);
                } else {
                    const stats = calculateCombinedVariantStats(group, resolvedTotalDecks);
                    const bestVariant = group.reduce((best, v) =>
                        (parseFloat(v.deck_count || 0) > parseFloat(best.deck_count || 0)) ? v : best, group[0]);
                    mergedDeckCards.push({
                        ...bestVariant,
                        card_name: stats.baseName || bestVariant.card_name,
                        percentage_in_archetype: stats.combinedShare.toFixed(2).replace('.', ','),
                        _recommendedCount: stats.recommendedCount,
                        _legalMax: stats.legalMax,
                        _isMerged: true,
                        _drucke: group   // FE-119
                    });
                    devLog(`[autoCompleteConsistency][CombinedVariants] Merged ${group.length} prints of "${baseName}" → share=${stats.combinedShare}%, rec=${stats.recommendedCount}`);
                }
            }
            deckCards = mergedDeckCards;
            devLog('[autoCompleteConsistency] After Combined Variants merge:', deckCards.length, 'unique cards');

            // User-excluded cards are stripped from the candidate pool
            // before any allocation pass runs. Stage 0 (pins, tech-slots,
            // Ace-Spec) and Stages 1-3 (core/staple/utility) see them as
            // if they didn't exist in the archetype, so neither the
            // forced-include path nor the score-based picks can put them
            // back into the deck. Empty filter = no excluded cards.
            const _excludedSet = (typeof getExcludedCardNames === 'function')
                ? getExcludedCardNames(source)
                : new Set();
            if (_excludedSet.size > 0) {
                const _normName = typeof normalizeCardName === 'function'
                    ? normalizeCardName
                    : (s => String(s || '').toLowerCase().trim());
                const beforeLen = deckCards.length;
                deckCards = deckCards.filter(card => !_excludedSet.has(_normName(card.card_name)));
                devLog('[autoCompleteConsistency] Excluded cards filter:', beforeLen, '→', deckCards.length, '(removed', beforeLen - deckCards.length, 'excluded)');
            }
            
            // ==========================================
            // 2. COMPUTE PER-CARD STATISTICS + META BOOST + RECENCY
            // ==========================================

            // ── 2a. Meta Card Boost ──
            // Cards that are heavily played across the Top 10 meta decks get a
            // bonus.  If a card already appears in this archetype AND is a
            // meta-staple, it is objectively more important for consistency.
            const metaCards = (typeof metaCardData !== 'undefined' && metaCardData)
                ? (metaCardData[source === 'pastMeta' ? 'cityLeague' : source] || [])
                : [];
            const metaShareMap = new Map();
            metaCards.forEach(mc => {
                const name = (mc.card_name || '').trim().toLowerCase();
                if (name && mc.metaShare > 0) metaShareMap.set(name, mc.metaShare);
            });
            devLog(`[Consistency][Meta] Loaded ${metaShareMap.size} meta card entries for boost`);

            // ── 2b. Recency Scoring (smooth time-decay across two sources) ──
            // Replaces the previous binary 14-day cutoff with a continuous
            // decay function (see _recencyWeight): 0–7d full weight, 1.0→0.4
            // through 21d, 0.4→0.1 through 42d, then 0.05 residue.
            //
            // Two date-tagged sources feed the decay:
            //   1. Major  – tournament_cards_data_cards.csv  (source weight 1.5×)
            //              curated tournament-tested signal that pulls Online
            //              players onto its lists; we trust it more.
            //   2. Online – online_tournament_dated_cards.csv (source weight 1.0×)
            //              broader sample, weekly cadence.
            //
            //   weighted_share[card] = Σ (inclusion × weight) /
            //                          Σ (archetype_total × weight)
            //
            // The result REPLACES baseline share in the consistency-score
            // formula.  Display values in the deck grid still come from
            // baseline (additive Online+Major from PR #49) — only the
            // build-time score uses the time-weighted form.
            //
            // Edge cases:
            //   - archetype with no dated rows in either source → fallback
            //     to baselineShare (no decay applied).
            //   - both CSVs empty                             → fallback to baselineShare.
            //   - card present in deckCards but not in either source  → keeps baselineShare.
            const todayMs = Date.now();
            // W3 Phase 1 — Major regional source weight raised from 1.5×
            // to 3.0× so Day-2 lists from real majors dominate over
            // Online tournament data (which is much noisier and contains
            // many small-event lists). Online is unchanged at 1.0× as
            // baseline; per-event attendance weight (0.8 / 0.2) further
            // modulates Online buckets in _aceSpecConditionalAvgsMulti
            // and _aggregateWeightedSource.
            const SOURCE_WEIGHT_MAJOR = 3.0;
            const SOURCE_WEIGHT_ONLINE = 1.0;
            const _stripPriceTag = (s) => String(s || '')
                .replace(/\d+(?:[.,]\d+)?\$\d+(?:[.,]\d+)?€.*$/u, '')
                .trim();

            let majorAgg = null;
            let onlineAgg = null;
            // Held at function scope so the ACE-SPEC-conditional pass
            // (after the ACE-SPEC pick) can reuse the same rows the
            // recency aggregator just consumed — no second load.
            let onlineRowsRaw = null;

            if (currentArchetype) {
                if (source === 'currentMeta') {
                    // Load Major FIRST so we know whether to gate the
                    // Online attendance weight. In the first ~2 weeks
                    // after a set rotation, the format-aware chunk loader
                    // returns [] (no Major chunk for the new set yet),
                    // and attendance weighting should NOT fire — every
                    // bucket is precious in a sparse Online-only dataset.
                    if (!window.currentMetaTournamentCardsData && typeof loadCSV === 'function') {
                        try {
                            const rawTournament = await loadCSV('tournament_cards_data_cards.csv', { latestChunkOnly: true });
                            if (rawTournament && rawTournament.length) {
                                window.currentMetaTournamentCardsDataRaw = rawTournament;
                                window.currentMetaTournamentCardsData = rawTournament;
                            }
                        } catch (e) {
                            devLog('[Consistency][Recency] Major source load failed:', e);
                        }
                    }
                    const majorRows = _gateMajorRows(window.currentMetaTournamentCardsData);
                    const _hasMajorData = Array.isArray(majorRows) && majorRows.length > 0;

                    // Online dated CSV — lazy-load once, cached on window.
                    // Apply the user's "data window from" date filter so
                    // every downstream pass (recency scoring, ACE-cond,
                    // Major-blend) sees the same date-windowed row set.
                    try {
                        onlineRowsRaw = await loadOnlineTournamentDatedRows();
                        const _windowFrom = (typeof window !== 'undefined') ? window.currentMetaDateFrom : null;
                        if (_windowFrom && typeof window !== 'undefined' && typeof window.filterRowsByDateFrom === 'function') {
                            const beforeN = onlineRowsRaw.length;
                            onlineRowsRaw = window.filterRowsByDateFrom(onlineRowsRaw, _windowFrom);
                            devLog(`[Consistency][DateWindow] Online rows ${beforeN} → ${onlineRowsRaw.length} (cutoff ${_windowFrom})`);
                        }
                        // Attendance weighting (0.8/0.2 based on
                        // total_players ≥ 250) is GATED on Major data
                        // existing for the current format. Without Major
                        // ground-truth, penalizing small Online events
                        // at 0.2× over-restricts the only dataset we
                        // have during the first weeks of a new format —
                        // user-confirmed 2026-05-24. Once the first
                        // CRI-format major lands, this flips on
                        // automatically (no config change needed).
                        const _attFn = _hasMajorData ? window._onlineAttendanceWeight : undefined;
                        if (!_hasMajorData) {
                            devLog('[Consistency][Recency] No current-format Major data — Online attendance weighting OFF (every event counts equally)');
                        }
                        onlineAgg = _aggregateWeightedSource(
                            onlineRowsRaw, currentArchetype, SOURCE_WEIGHT_ONLINE, todayMs, null,
                            undefined, _attFn
                        );
                    } catch (e) {
                        devLog('[Consistency][Recency] Online dated source failed:', e);
                    }

                    majorAgg = _aggregateWeightedSource(
                        majorRows, currentArchetype, SOURCE_WEIGHT_MAJOR, todayMs, _stripPriceTag, 'snapshot'
                    );
                } else if (source === 'cityLeague') {
                    // City League JP rows already in window.cityLeagueRawDeckCards
                    // — date-tagged per-tournament. Single-source decay (no Major).
                    const cityRows = window.cityLeagueRawDeckCards || [];
                    // Die Zeilen sind schon auf die Auswahl gefiltert; ihre Schreibweise weicht von der Auswahl ab
                    // („Mega Lucario Hariyama“ statt „Lucario Hariyama“), deshalb kommen die Namen aus ihnen selbst.
                    const fassungen = /^GROUP:/.test(currentArchetype)
                        ? 'GROUP:' + [...new Set(cityRows.map(r => r.archetype).filter(Boolean))].join('|') : currentArchetype;
                    onlineAgg = _aggregateWeightedSource(
                        cityRows, fassungen, SOURCE_WEIGHT_ONLINE, todayMs, null
                    );
                } else if (source === 'pastMeta') {
                    // pastMeta is intentionally a historical bucket; only
                    // apply decay if its rawRows happen to carry dates.
                    const pastRows = window.pastMetaRawDeckCards || [];
                    onlineAgg = _aggregateWeightedSource(
                        pastRows, currentArchetype, SOURCE_WEIGHT_ONLINE, todayMs, null
                    );
                }
            }

            // Combine numerators across sources; denominator is shared
            // (sum of weighted deck-counts from both sources). Result is a
            // per-card weighted_share in 0–100 % space.
            //
            // Small-sample guard: if the combined deck count across both
            // sources is below MIN_DECKS_FOR_DECAY, weighted_share is too
            // noisy to trust as a score input — a single outlier deck would
            // give a niche tech card a huge share. Fall back to baseline by
            // emitting an empty weightedShareMap.
            const MIN_DECKS_FOR_DECAY = 5;
            const majorDecks = majorAgg ? (majorAgg.deckCount || 0) : 0;
            const onlineDecks = onlineAgg ? (onlineAgg.deckCount || 0) : 0;
            const totalDecks = majorDecks + onlineDecks;

            const weightedShareMap = new Map();
            let combinedDenominator = 0;
            if (majorAgg) combinedDenominator += majorAgg.weightedDenominator;
            if (onlineAgg) combinedDenominator += onlineAgg.weightedDenominator;
            if (combinedDenominator > 0 && totalDecks >= MIN_DECKS_FOR_DECAY) {
                const combinedNumerator = new Map();
                [majorAgg, onlineAgg].forEach(agg => {
                    if (!agg) return;
                    agg.weightedNumerators.forEach((num, cardName) => {
                        combinedNumerator.set(cardName, (combinedNumerator.get(cardName) || 0) + num);
                    });
                });
                combinedNumerator.forEach((num, cardName) => {
                    weightedShareMap.set(cardName, (num / combinedDenominator) * 100);
                });
            }
            const hasTimeDecay = weightedShareMap.size > 0;
            const sampleStatus = (totalDecks < MIN_DECKS_FOR_DECAY)
                ? ` — sample below MIN_DECKS_FOR_DECAY=${MIN_DECKS_FOR_DECAY}, falling back to baseline`
                : '';
            devLog(`[Consistency][Recency] Major=${majorDecks} decks (${majorAgg ? majorAgg.tournamentCount : 0} tournaments), Online=${onlineDecks} decks (${onlineAgg ? onlineAgg.tournamentCount : 0} tournaments), decay window=42d → ${weightedShareMap.size} cards with weighted_share${sampleStatus}`);

            // ── 2b2. Latest-Major Anchor (currentMeta) ──
            // The Major-anchor data is loaded for ALL currentMeta filters
            // (not just 'all') because the ACE SPEC slot picker below
            // wants to know what tournament-tested decks actually played
            // even when the user is on the Online-only filter — the ace
            // spec is a deck-defining 1-of, and the Online aggregate is
            // noisy enough that a less-popular but tactically-correct
            // pick (Neo Upper Energy for Cynthia's Garchomp) loses to a
            // more-popular but less-correct one (Unfair Stamp).
            //
            // Score *re-baselining* (using Major share/avg as the score
            // input for every card) still only fires on filter='all' —
            // see the gate further down. Without that gate the Online
            // and Major filter modes would converge.
            const latestMajorStats = new Map(); // cardName_lower → { share, avg }
            let hasLatestMajorAnchor = false;
            let latestMajorDate = '';
            let latestMajorAgeDays = null;       // days between today and latest Major
            let latestMajorTotalDecks = 0;       // bucket size of the latest Major
            const _filter = (typeof currentMetaFormatFilter !== 'undefined' ? currentMetaFormatFilter : 'all');
            if (source === 'currentMeta') {
                if (!window.currentMetaTournamentCardsData && typeof loadCSV === 'function') {
                    try {
                        const rawTournament = await loadCSV('tournament_cards_data_cards.csv', { latestChunkOnly: true });
                        if (rawTournament && rawTournament.length) {
                            window.currentMetaTournamentCardsDataRaw = rawTournament;
                            window.currentMetaTournamentCardsData = rawTournament;
                        }
                    } catch (e) {
                        devLog('[Consistency][LatestMajorAnchor] Could not load tournament data:', e);
                    }
                }
                let tournamentRows = _gateMajorRows(window.currentMetaTournamentCardsData);
                // Apply the user's "data window from" date filter — when
                // set, the Major-anchor only considers rows on or after
                // the cutoff. With a fresh cutoff this lets the user say
                // "anchor on the last Regional only", "exclude the SCR
                // pre-release wave", etc.
                const _majorWindowFrom = (typeof window !== 'undefined') ? window.currentMetaDateFrom : null;
                if (_majorWindowFrom && typeof window !== 'undefined' && typeof window.filterRowsByDateFrom === 'function') {
                    const beforeN = tournamentRows.length;
                    tournamentRows = window.filterRowsByDateFrom(tournamentRows, _majorWindowFrom);
                    devLog(`[Consistency][DateWindow] Major rows ${beforeN} → ${tournamentRows.length} (cutoff ${_majorWindowFrom})`);
                }
                if (Array.isArray(tournamentRows) && tournamentRows.length > 0 && currentArchetype) {
                    // tournament_cards_data tags each placement with a price
                    // suffix (e.g. "Cynthia's Garchomp27.91$22.10€"); strip
                    // those before matching. Also strip " Ex".
                    const stripPriceTag = (s) => String(s || '')
                        .replace(/\d+(?:[.,]\d+)?\$\d+(?:[.,]\d+)?€.*$/u, '')
                        .trim();
                    const stripEx = (typeof stripExSuffix === 'function')
                        ? (s) => stripExSuffix(s || '')
                        : (s) => String(s || '').replace(/\s+ex$/i, '');
                    const archLower = stripEx(currentArchetype).toLowerCase();
                    const archetypeRows = tournamentRows.filter(r => {
                        const cleaned = stripEx(stripPriceTag(r.archetype || '')).toLowerCase();
                        return cleaned && cleaned === archLower;
                    });
                    if (archetypeRows.length > 0) {
                        // tournament_date is "25th April 2026" — parse properly
                        // because lexicographic compare reorders months wrongly.
                        const dateParser = (typeof parseEnglishTournamentDate === 'function')
                            ? parseEnglishTournamentDate
                            : (s) => { const d = new Date(String(s || '').replace(/(\d+)(st|nd|rd|th)/, '$1')); return isNaN(d.getTime()) ? null : d; };
                        let latestTs = -Infinity;
                        let latestRaw = '';
                        archetypeRows.forEach(r => {
                            const raw = String(r.tournament_date || '').trim();
                            if (!raw) return;
                            const d = dateParser(raw);
                            if (d && d.getTime() > latestTs) {
                                latestTs = d.getTime();
                                latestRaw = raw;
                            }
                        });
                        if (latestRaw) {
                            // Aggregate per-card stats from the latest Major
                            // rows. Each row of tournament_cards_data is a
                            // single price-tagged archetype-deck-snapshot at
                            // the tournament; total_decks_in_archetype is
                            // 1-2 per snapshot, so the bucket total is the
                            // sum across distinct (price-tagged) archetypes.
                            const latestRows = archetypeRows.filter(r => String(r.tournament_date || '').trim() === latestRaw);
                            const archTotalsByTag = new Map();
                            const cardAgg = new Map(); // cardName_lower → { deckCount, totalCount }
                            latestRows.forEach(r => {
                                const tag = String(r.archetype || '').trim();
                                const archTotal = parseInt(r.total_decks_in_archetype || 0, 10) || 0;
                                if (tag && !archTotalsByTag.has(tag)) {
                                    archTotalsByTag.set(tag, archTotal);
                                }
                                const cn = String(r.card_name || '').trim().toLowerCase();
                                if (!cn) return;
                                const dc = parseInt(r.deck_inclusion_count || 0, 10) || 0;
                                const tc = parseLocaleNumber(r.total_count || 0, 0);
                                if (!cardAgg.has(cn)) cardAgg.set(cn, { deckCount: 0, totalCount: 0 });
                                const e = cardAgg.get(cn);
                                e.deckCount += dc;
                                e.totalCount += tc;
                            });
                            let majorTotalDecks = 0;
                            archTotalsByTag.forEach(v => { majorTotalDecks += v; });
                            // Require at least 4 placements to consider the
                            // anchor reliable — small-sample noise otherwise.
                            if (majorTotalDecks >= 4) {
                                cardAgg.forEach((stats, cn) => {
                                    const share = (stats.deckCount / majorTotalDecks) * 100;
                                    const avg = stats.deckCount > 0 ? (stats.totalCount / stats.deckCount) : 0;
                                    latestMajorStats.set(cn, { share, avg, deckCount: stats.deckCount });
                                });
                                latestMajorDate = latestRaw;
                                latestMajorTotalDecks = majorTotalDecks;
                                if (latestTs > 0 && Number.isFinite(latestTs)) {
                                    const ageMs = Date.now() - latestTs;
                                    latestMajorAgeDays = Math.max(0, Math.round(ageMs / 86400000));
                                }
                                hasLatestMajorAnchor = true;
                                devLog(`[Consistency][LatestMajorAnchor] Latest Major: ${latestRaw} (${latestMajorAgeDays}d ago) | ${majorTotalDecks} decks | ${latestMajorStats.size} cards aggregated`);
                            } else {
                                devLog(`[Consistency][LatestMajorAnchor] Latest Major has only ${majorTotalDecks} placements — anchor skipped (need ≥4).`);
                            }
                        }
                    }
                }
            }

            // ──────────────────────────────────────────────────────────
            // ACE SPEC checker — hoisted up here so the Tech-Audit
            // counter-allocation sort below can use it. Before commit
            // ffb4ad19 (06.05.2026, "fix(deck-builder): TDZ on
            // isAceSpecCard breaks autoCompleteConsistency") it lived in
            // the BUILD-DECK section (line ~4565)
            // and the tech-audit comparator hit a TDZ ReferenceError
            // when sort actually fired with ≥2 candidates per category
            // (the snapshot-mode aggregation surfaced more of those
            // candidates than the previous binary-cutoff path did).
            //
            // Hardcoded name list + rarity/rules check — NO csv
            // is_ace_spec, NO aceSpecsList.json (legacy paths that
            // produced false positives on rotation).
            // ──────────────────────────────────────────────────────────
            const aceSpecNames = [
                "Prime Catcher", "Unfair Stamp", "Master Ball", "Maximum Belt",
                "Hero's Cape", "Awakening Drum", "Reboot Pod", "Survival Brace",
                "Grand Tree", "Neutral Center", "Sparkling Crystal", "Dangerous Laser",
                "Scoop Up Cyclone", "Computer Search", "Dowsing Machine", "Rock Guard",
                "Life Dew", "Victory Star", "G Booster", "G Scope",
                "Rich Energy", "Legacy Energy", "Secret Box", "Hyper Aroma",
                "Neo Upper Energy", "Scramble Switch", "Deluxe Bomb", "Megaton Blower",
                "Amulet of Hope", "Poké Vital A"
            ];
            const aceSpecNamesLower = aceSpecNames.map(n => n.toLowerCase());

            const isAceSpecCard = (c) => {
                if (!c) return false;
                const name = String(c.card_name || c.name || '').trim().toLowerCase();
                if (aceSpecNamesLower.includes(name)) return true;
                const rarity = String(c.rarity || '').trim().toUpperCase();
                if (rarity.includes('ACE SPEC')) return true;
                if (Array.isArray(c.rules)) {
                    for (const rule of c.rules) {
                        if (String(rule).toUpperCase().includes('ACE SPEC')) return true;
                    }
                }
                return false;
            };

            // ── 2b3. Meta Tech Audit (currentMeta only) ──
            // Reads data/active_threats.json (built by Stage 2) and tags
            // cards in the user's archetype data that already serve as
            // counters to currently-active meta threats. The score loop
            // below boosts those cards instead of injecting new ones —
            // the user explicitly asked for "boost what's already in
            // the deck data, don't sinnlos eine Switch reinpacken".
            //
            // Boost magnitude (+18 flat) is calibrated so a card sitting
            // at ~10% archetype share crosses the Stage 2 (≥25) threshold
            // when it counters an active threat — enough to move it from
            // "occasional inclusion" to "core slot" if the meta calls for
            // it, but not enough to override genuine Stage 1 staples.
            // Counter lookup is by lower-case card NAME, not card_id —
            // a deck may run an older legal print (Switch MEG 130) while
            // the JSON only lists the newest legal print (Switch PFL 123).
            // Same card, same effect, same counter role.
            const techAuditCounterCats = new Map(); // nameLower → Set(threat-categories)
            const techAuditActiveThreats = new Map(); // category → {weighted_meta_share, sample_threat_card_names}
            const TECH_AUDIT_ACTIVE_FLOOR = 0.05; // 5 % of meta — lower bar
                                                  // than the JSON's own
                                                  // category_floor (2 %)
                                                  // to avoid boosting on
                                                  // very-niche threats.

            // Core draw engines are NEVER tech-cap-able. They're the
            // foundation of the deck's draw economy, not tech inclusions
            // — even if they happen to "counter" a threat as a side
            // effect (Lillie's Determination shuffles your hand back,
            // which undoes Iono/Marnie hand-disruption; that doesn't
            // make Lillie's a 1–2-of tech card, it's still 4× standard).
            // Excluding them here means they don't show up in the
            // counter pool, never get a tech-audit cap applied, and
            // never trigger the "redundant counter" -20 penalty.
            const CORE_DRAW_ENGINES_LOWER = new Set([
                "lillie's determination",
                "professor's research",
                "iono",
                "professor sycamore",
                "professor juniper",
                "marnie",
                "judge", // shuffles hand to 4 — also a draw/disruption staple
                "boss's orders", // gusting; classifier sometimes mis-tags
                "buddy-buddy poffin", // pokemon search staple
                "ultra ball",
                "poké pad",
                "poke pad",
                "crispin", // energy search staple
                "night stretcher", // resource recovery staple
            ]);

            if (source === 'currentMeta') {
                if (window._activeThreatsCache === undefined) {
                    try {
                        const resp = await fetch('data/active_threats.json', { cache: 'no-cache' });
                        window._activeThreatsCache = resp.ok ? await resp.json() : null;
                    } catch (e) {
                        devLog('[Consistency][TechAudit] active_threats.json unavailable:', e);
                        window._activeThreatsCache = null;
                    }
                }
                const intel = window._activeThreatsCache;
                if (intel && intel.threats && intel.counters) {
                    // Anti-Tech mode — restrict the "active category"
                    // set to threats this ONE target archetype actually
                    // runs. share_in_archetype gates noise: a 0.05-
                    // share threat in the opponent's list is too
                    // marginal to plan against.
                    const _antiTechShareFloor = _antiTechAggression === 'heavy' ? 0.10
                                            : _antiTechAggression === 'mild'  ? 0.25
                                            : 0.15;
                    const _antiTechTargetLower = (_antiTechTarget || '').toLowerCase();
                    const _antiTechMatchedAny = { v: false };

                    for (const [cat, info] of Object.entries(intel.threats)) {
                        let activeShare = 0; // effective weight used for slot budgeting
                        const sampleNames = (info.cards || [])
                            .slice(0, 3)
                            .map(c => c.card_name)
                            .filter(Boolean);

                        if (_antiTechTarget) {
                            // Pick the largest share_in_archetype among
                            // threat cards the target archetype runs.
                            // Treat that as the effective meta share so
                            // _outsTarget can still scale slots by it
                            // below, just relative to ONE deck.
                            let maxShare = 0;
                            (info.cards || []).forEach(threatCard => {
                                (threatCard.archetypes || []).forEach(a => {
                                    if (String(a.archetype || '').toLowerCase() !== _antiTechTargetLower) return;
                                    const s = parseFloat(a.share_in_archetype || 0) || 0;
                                    if (s > maxShare) maxShare = s;
                                });
                            });
                            if (maxShare < _antiTechShareFloor) continue;
                            activeShare = maxShare;
                            _antiTechMatchedAny.v = true;
                        } else {
                            const wms = parseFloat(info?.weighted_meta_share || 0) || 0;
                            if (wms < TECH_AUDIT_ACTIVE_FLOOR) continue;
                            activeShare = wms;
                        }

                        techAuditActiveThreats.set(cat, {
                            weighted_meta_share: activeShare,
                            sample_threat_card_names: sampleNames,
                            anti_tech_mode: !!_antiTechTarget,
                            anti_tech_aggression: _antiTechTarget ? _antiTechAggression : null,
                        });
                    }
                    if (_antiTechTarget && !_antiTechMatchedAny.v) {
                        devLog(`[Consistency][TechAudit][AntiTech] no threat categories matched target="${_antiTechTarget}" — falling back to weighted-meta TechAudit`);
                        // Repopulate with the standard weighted-meta
                        // logic so the deck still gets tech coverage.
                        // The user will see a toast at the end.
                        for (const [cat, info] of Object.entries(intel.threats)) {
                            const wms = parseFloat(info?.weighted_meta_share || 0) || 0;
                            if (wms < TECH_AUDIT_ACTIVE_FLOOR) continue;
                            const sampleNames = (info.cards || [])
                                .slice(0, 3)
                                .map(c => c.card_name)
                                .filter(Boolean);
                            techAuditActiveThreats.set(cat, {
                                weighted_meta_share: wms,
                                sample_threat_card_names: sampleNames,
                            });
                        }
                    }
                    // For every active category, index the counter card
                    // NAMES (lower-case) so we match every legal print of
                    // the same card.
                    techAuditActiveThreats.forEach((_meta, cat) => {
                        const counters = intel.counters[cat] || [];
                        counters.forEach(c => {
                            const nameLower = String(c.card_name || '').trim().toLowerCase();
                            if (!nameLower) return;
                            // Core draw engines are exempt — they're the
                            // deck's foundation, not a tech inclusion. See
                            // CORE_DRAW_ENGINES_LOWER above for rationale.
                            if (CORE_DRAW_ENGINES_LOWER.has(nameLower)) return;
                            const setOfCats = techAuditCounterCats.get(nameLower) || new Set();
                            setOfCats.add(cat);
                            techAuditCounterCats.set(nameLower, setOfCats);
                        });
                    });
                    if (techAuditActiveThreats.size > 0) {
                        devLog(`[Consistency][TechAudit] active categories: ${Array.from(techAuditActiveThreats.keys()).join(', ')} | counter cards indexed: ${techAuditCounterCats.size}`);
                    }
                }
            }

            // Per-category cap: pick AT MOST ONE counter card per active
            // threat category, even when the archetype's data carries
            // multiple. The user flagged Cynthia's Garchomp building with
            // BOTH Switch (1×) and Surfer (2×) for retreat-lock — three
            // tech slots for one threat is wasteful, especially when the
            // surplus eats energies the deck needs to keep attacking
            // through the lock.
            //
            // The chosen counter per category was previously the single
            // highest-share card. User feedback flagged that as too rigid:
            // when the meta runs the threat in >50% of matches, a single
            // out is too thin (you'll see retreat lock in 3-4 of a 7-round
            // bracket and one Switch reliably prized in the wrong game),
            // but at <30% one is plenty.
            //
            // Tier the budget on weighted_meta_share (from active_threats.json):
            //   < 30 %  →  1 out  (face threat in ~2 of 7 rounds)
            //   30-60 % →  2 outs (face in ~3-4 rounds)
            //   ≥ 60 %  →  3 outs (basically every match)
            //
            // Greedy-fill counter cards (sorted by archetype share desc)
            // until the budget is met. Each picked card carries a
            // _techCounterMaxCount cap that the Stage-1 / Stage-2 push
            // logic respects, so two counters whose natural addCounts
            // would sum past the budget get trimmed to fit.
            //
            // Tie-break inside a category: non-ace-spec preferred so the
            // deck's ace-spec slot stays free for its primary ace-spec
            // choice (Cynthia's Garchomp's Neo Upper Energy, for example).
            const techAuditChosenCounters = new Set(); // nameLower of card chosen for ANY cat
            const techAuditCategoryBudget = new Map(); // cat → { target, picked: [{name, alloc}] }
            if (techAuditActiveThreats.size > 0 && techAuditCounterCats.size > 0) {
                const _shareOf = (c) => {
                    const raw = (c.percentage_in_archetype || c.share_percent || '0').toString().replace(',', '.');
                    const v = parseFloat(raw);
                    return Number.isFinite(v) ? v : 0;
                };
                const _avgOf = (c) => {
                    if (c._recommendedCount != null && Number.isFinite(c._recommendedCount)) return c._recommendedCount;
                    if (Number.isFinite(c.avgCountWhenUsed) && c.avgCountWhenUsed > 0) return c.avgCountWhenUsed;
                    const parsed = parseLocaleNumber(c.average_count || c.avg_count || '', 0);
                    return Number.isFinite(parsed) && parsed > 0 ? parsed : 1;
                };
                const _outsTarget = (metaShare) => {
                    if (!Number.isFinite(metaShare) || metaShare < 0.30) return 1;
                    if (metaShare < 0.60) return 2;
                    return 3;
                };
                // Aggression presets — heavy lifts both slot count and
                // lowers the archetype-share floor so the algorithm can
                // reach for niche counters; standard adds a single slot
                // per category; mild matches the default weighted-meta
                // behaviour so users have an opt-out path.
                const _antiTechSlotBonus = !_antiTechTarget ? 0
                    : _antiTechAggression === 'heavy' ? 2
                    : _antiTechAggression === 'mild' ? 0
                    : 1;
                techAuditActiveThreats.forEach((info, cat) => {
                    const baseTarget = _outsTarget(info && info.weighted_meta_share);
                    const target = Math.min(4, baseTarget + _antiTechSlotBonus);
                    const candidates = deckCards.filter(card => {
                        const nm = (card.card_name || '').trim().toLowerCase();
                        const cats = techAuditCounterCats.get(nm);
                        return cats && cats.has(cat);
                    });
                    // Tech-audit floor — skip the category entirely if no
                    // candidate clears the archetype-share floor. User
                    // flagged Crustle building 1× Lacey at 5 % archetype
                    // share for hand_disruption: a 1-of slot only 1-in-20
                    // builds actually run is statistically marginal, and
                    // the boost crowded out a useful card (the user
                    // wanted a 2nd Rocky Energy in the slot). 15 % is
                    // strict enough to drop Lacey while still keeping
                    // genuine archetype counters (Cynthia's Surfer at
                    // 60 %, etc.). Anti-Tech Heavy drops the floor to
                    // 5 % so niche-but-targeted counters can land.
                    const TECH_AUDIT_MIN_ARCHETYPE_SHARE = (_antiTechTarget && _antiTechAggression === 'heavy') ? 5.0 : 15.0;
                    const topShare = candidates.reduce((max, c) => Math.max(max, _shareOf(c)), 0);
                    if (topShare < TECH_AUDIT_MIN_ARCHETYPE_SHARE) {
                        devLog(`[Consistency][TechAudit] category=${cat} skipped — best counter has only ${topShare.toFixed(1)}% archetype share (floor: ${TECH_AUDIT_MIN_ARCHETYPE_SHARE}%)`);
                        techAuditCategoryBudget.set(cat, { target, picked: [], skipped_low_share: true });
                        return;
                    }
                    candidates.sort((a, b) => {
                        const sa = _shareOf(a), sb = _shareOf(b);
                        if (sa !== sb) return sb - sa;
                        // ACE-SPEC deprioritisation: use the GLOBAL
                        // isAceSpec from app-core.js, NOT the local
                        // const isAceSpecCard declared further down in
                        // autoCompleteConsistency. The local const is
                        // hoisted into the enclosing function scope, so
                        // referencing it here triggers a Temporal Dead
                        // Zone error ("Cannot access … before
                        // initialization") in strict mode — even the
                        // typeof guard doesn't save you with let/const.
                        // The global isAceSpec is a function declaration
                        // (var-hoisted), so typeof is safe.
                        const aIsAce = (typeof isAceSpec === 'function') ? isAceSpec(a) : false;
                        const bIsAce = (typeof isAceSpec === 'function') ? isAceSpec(b) : false;
                        return (aIsAce ? 1 : 0) - (bIsAce ? 1 : 0);
                    });
                    let remaining = target;
                    const picked = [];
                    for (const c of candidates) {
                        if (remaining <= 0) break;
                        const naturalCount = Math.max(1, Math.round(_avgOf(c)));
                        const alloc = Math.min(naturalCount, remaining);
                        if (alloc <= 0) continue;
                        const nm = (c.card_name || '').trim().toLowerCase();
                        // Use the LARGER allowance when one card counters
                        // multiple categories (e.g. Iono covering both
                        // hand_disruption AND its symmetric refresh role).
                        const prevCap = c._techCounterMaxCount;
                        if (prevCap == null || alloc > prevCap) {
                            c._techCounterMaxCount = alloc;
                        }
                        techAuditChosenCounters.add(nm);
                        picked.push({ name: nm, alloc });
                        remaining -= alloc;
                    }
                    techAuditCategoryBudget.set(cat, { target, picked });
                    devLog(`[Consistency][TechAudit] category=${cat} weighted_meta_share=${(info?.weighted_meta_share || 0).toFixed(2)} target=${target} picked=${picked.map(p => `${p.name}×${p.alloc}`).join(', ') || '(none)'}`);
                });
            }

            // ── 2c. Compute final consistencyScore per card ──
            deckCards.forEach(card => {
                const sharePercent = Math.min(100, Math.max(0, parseLocaleNumber(card.percentage_in_archetype || '0', 0) || 0));

                let avgCountWhenUsed = 0;
                if (card.total_count > 0 && card.deck_count > 0) {
                    avgCountWhenUsed = card.total_count / card.deck_count;
                } else if (card.sum_avg_count > 0 && card.count_entries > 0) {
                    avgCountWhenUsed = card.sum_avg_count / card.count_entries;
                } else {
                    const parsedAvg = parseLocaleNumber(card.average_count || card.avg_count || '', 0);
                    if (Number.isFinite(parsedAvg) && parsedAvg > 0) avgCountWhenUsed = parsedAvg;
                }

                card.sharePercent = sharePercent;
                card.avgCountWhenUsed = avgCountWhenUsed;

                // Meta boost: 0 to 0.15 extra multiplier based on metaShare (0-100)
                const nameLower = (card.card_name || '').trim().toLowerCase();
                const metaShare = metaShareMap.get(nameLower) || 0;
                const metaBoost = (metaShare / 100) * 0.15; // max +15%
                card._metaShare = metaShare;

                // Time-decay weighted share — recent tournaments dominate
                // the score input. Cards present in the dated source get
                // their weighted_share substituted for baselineShare; cards
                // absent from the dated source keep baselineShare.  The
                // shift (weighted - baseline) is what the build-info modal
                // surfaces as the recency badge.
                const weightedShare = weightedShareMap.has(nameLower)
                    ? weightedShareMap.get(nameLower)
                    : null;
                card._weightedShare = weightedShare;
                card._weightedShareShift = (weightedShare != null)
                    ? (weightedShare - sharePercent)
                    : 0;

                // Latest-Major presence flags — used for explanation
                // badges in the build-info modal AND for the Stage-2
                // hard-cap below ("absent from latest Major" → don't
                // auto-add). We no longer re-baseline the share itself
                // because mergeOnlineMajorAdditive() in
                // app-current-meta-analysis.js already produces the
                // correct combined Online+Major share — re-baselining
                // here would replace that combined share with pure
                // Major and undo the additive math.
                let baselineShare = sharePercent;
                let baselineAvg = avgCountWhenUsed;
                if (hasLatestMajorAnchor) {
                    const major = latestMajorStats.get(nameLower);
                    if (major) {
                        card._latestMajorShare = major.share;
                        card._latestMajorAvg = major.avg;
                        card._latestMajorAnchored = true;
                    } else {
                        card._latestMajorAbsent = true;
                    }
                }

                // Final consistency score: weighted_share when available,
                // baseline otherwise. Drops the previous (1 + recencyBoost)
                // multiplier — time-decay is now baked into the share input.
                const scoreShare = (weightedShare != null && weightedShare >= 0)
                    ? weightedShare
                    : baselineShare;
                card._scoreShare = scoreShare;
                card.consistencyScore = scoreShare * (1 + metaBoost);
                card.consistencyScore = Math.min(120, Math.max(0, card.consistencyScore)); // cap at 120 for safety

                // Hard-cap absent-from-Major cards below auto-add threshold.
                if (card._latestMajorAbsent) {
                    card.consistencyScore = Math.min(card.consistencyScore, 24);
                }

                // Tech audit — only ONE card per active threat category
                // earns the boost (see per-category cap above). The
                // chosen counter gets +18, taking it from a borderline
                // Stage-2 candidate to a comfortable inclusion. Other
                // counters listed in the JSON for the same category get
                // the OPPOSITE treatment: a flat -20 penalty so they
                // don't ride their natural archetype share into the
                // build alongside the chosen counter (the user flagged
                // Cynthia's Garchomp building Switch 1× + Surfer 2× —
                // three retreat-lock slots is wasteful at the expense of
                // attacking-energy slots). Match by lower-case card
                // name so older legal prints (Switch MEG vs PFL) follow
                // the same rule.
                if (techAuditActiveThreats.size > 0) {
                    const cats = techAuditCounterCats.get(nameLower);
                    if (cats && cats.size > 0) {
                        const before = card.consistencyScore;
                        if (techAuditChosenCounters.has(nameLower)) {
                            card.consistencyScore = Math.min(120, card.consistencyScore + 18);
                            card._techCounterFor = Array.from(cats);
                            devLog(`[Consistency][TechAudit] BOOST ${card.card_name} counters [${card._techCounterFor.join(', ')}]: ${before.toFixed(1)} → ${card.consistencyScore.toFixed(1)}`);
                        } else {
                            // Redundant counter — already covered by the
                            // chosen pick. Penalise so the deck doesn't
                            // burn slots on a second copy of the same
                            // tech role.
                            card.consistencyScore = Math.max(0, card.consistencyScore - 20);
                            card._techCounterRedundant = Array.from(cats);
                            devLog(`[Consistency][TechAudit] REDUNDANT ${card.card_name} counters [${card._techCounterRedundant.join(', ')}]: ${before.toFixed(1)} → ${card.consistencyScore.toFixed(1)}`);
                        }
                    }
                }

                const shiftAbs = Math.abs(card._weightedShareShift || 0);
                if (metaBoost > 0 || shiftAbs > 1 || card._latestMajorAnchored || card._latestMajorAbsent || card._techCounterFor) {
                    const anchorTag = card._latestMajorAnchored ? ` [Major:${baselineShare.toFixed(0)}%]`
                                    : card._latestMajorAbsent ? ' [Major:absent]'
                                    : '';
                    const techTag = card._techCounterFor ? ` [Tech:${card._techCounterFor.join(',')}]` : '';
                    const recencyTag = (weightedShare != null)
                        ? ` weighted=${weightedShare.toFixed(1)}% (Δ${(card._weightedShareShift >= 0 ? '+' : '')}${card._weightedShareShift.toFixed(1)})`
                        : ' weighted=baseline';
                    devLog(`[Consistency][Score] ${card.card_name}: baseline=${baselineShare.toFixed(1)}%${recencyTag} × meta=${(1+metaBoost).toFixed(2)}${anchorTag}${techTag} → score=${card.consistencyScore.toFixed(1)}`);
                }
            });

            // ==========================================
            // 3. BUILD CONSISTENCY DECK
            // ==========================================
            let consistencyDeck = [];
            let currentTotal = 0;

            // aceSpecNames / aceSpecNamesLower / isAceSpecCard are
            // hoisted to before the Tech-Audit block (search for
            // "ACE SPEC checker — hoisted up here") so that block's
            // candidate sort can use isAceSpecCard without TDZing.
            const deckHasAceSpec = () => consistencyDeck.some(entry => isAceSpecCard(entry.card));

            const isBasicEnergyCardEntry = (c) => {
                if (!c) return false;
                const bNames = ['grass energy', 'fire energy', 'water energy', 'lightning energy', 'psychic energy', 'fighting energy', 'darkness energy', 'metal energy'];
                const n = String(c.card_name || c.name || '').trim().toLowerCase();
                return bNames.includes(n) || String(c.type || '').toLowerCase() === 'basis-energie';
            };

            const pushCard = (cardData, count, logPrefix = '') => {
                if (count <= 0 || currentTotal >= 60) return;
                
                const spaceLeft = 60 - currentTotal;
                const actualCount = Math.min(count, spaceLeft);
                
                consistencyDeck.push({ card: cardData, count: actualCount });
                currentTotal += actualCount;
                devLog(`${logPrefix} + ${actualCount}x ${cardData.card_name} (Share: ${cardData.sharePercent.toFixed(1)}%, Score: ${cardData.consistencyScore.toFixed(1)}, Avg: ${cardData.avgCountWhenUsed.toFixed(2)}x) -- Total: ${currentTotal}/60`);
            };

            // Sortiere Karten nach consistencyScore (absteigend)
            deckCards.sort((a, b) => b.consistencyScore - a.consistencyScore);

            let radiantAdded = false; // Deck-wide: max 1 Radiant Pokémon total

            // ==========================================
            // 1. ACE SPEC PRIORITY (Lokal)
            // ==========================================
            // Find THE ace spec for the archetype. The ace spec is a 1-of
            // and very deck-defining (Cynthia's Garchomp dumps 2 energy
            // for its strong attack → Neo Upper Energy literally pays
            // for that cost; Unfair Stamp doesn't help energy math at all).
            //
            // The signal we use depends on how recent the latest Major is:
            //   ≤ 14 days → Major share is the canonical reference
            //               (just-played, players haven't had time to drift).
            //   14–28 days → blend Major and consistencyScore 50/50
            //               (decay window — Online aggregate may have
            //               already shifted post-Major).
            //   > 28 days → fall back to consistencyScore
            //               (Major data is stale, trust Online aggregate).
            //
            // This replaces the earlier "always prefer Major" tie-break
            // which was correct for archetypes with a recent Major
            // appearance but would have wrongly favoured stale Major data
            // for archetypes that haven't shown up at a Major in months.
            const _aceSpecMajorWeight = (() => {
                if (latestMajorAgeDays == null) return 0;
                if (latestMajorAgeDays <= 14) return 1.0;
                if (latestMajorAgeDays <= 28) return 1.0 - ((latestMajorAgeDays - 14) / 14) * 0.5; // 1.0 → 0.5 linear
                return 0;
            })();
            const _aceSpecScoreOf = (card) => {
                const major = (latestMajorStats && latestMajorStats.size > 0)
                    ? latestMajorStats.get((card.card_name || '').trim().toLowerCase())
                    : null;
                const score = card.consistencyScore || 0;
                if (!major || _aceSpecMajorWeight <= 0) return score;
                return major.share * _aceSpecMajorWeight + score * (1 - _aceSpecMajorWeight);
            };
            // Co-occurrence map — meta-wide (NOT per-archetype). Major
            // data classifies the same physical decks under different
            // archetype names (e.g. "Mega Starmie" online aggregates as
            // "Starmie Dusknoir" / "Starmie Froslass" at major events),
            // so a per-archetype slice misses obvious cross-archetype
            // synergies. The cross-archetype view captures the real
            // pattern: Neo Upper Energy → Dragapult ex co-occurs in
            // 96 % of Major decks regardless of which deck slug the
            // scrape used.
            //
            // Combines two sources:
            //   • onlineRowsRaw (online_tournament_dated_cards.csv) —
            //     dated per-tournament rows, archetype unmodified.
            //   • window.currentMetaTournamentCardsData
            //     (tournament_cards_data_cards.csv) — Major rows with
            //     price-tag-suffixed archetype names; stripped so each
            //     price variant counts as one deck under the canonical
            //     name.
            const _cooccurrenceRows = [];
            if (Array.isArray(onlineRowsRaw)) {
                for (const r of onlineRowsRaw) _cooccurrenceRows.push(r);
            }
            const _coocMajorRows = _gateMajorRows(typeof window !== 'undefined' ? window.currentMetaTournamentCardsData : []);
            if (Array.isArray(_coocMajorRows) && _coocMajorRows.length > 0) {
                const _stripPriceTag = (s) => String(s || '')
                    .replace(/\d+(?:[.,]\d+)?\$\d+(?:[.,]\d+)?€.*$/u, '')
                    .trim();
                for (const r of _coocMajorRows) {
                    if (!r) continue;
                    _cooccurrenceRows.push({
                        tournament_id: r.tournament_id,
                        archetype: _stripPriceTag(r.archetype || ''),
                        card_name: r.card_name,
                    });
                }
            }
            // archetypeKey = null → meta-wide aggregation.
            const _cooccurrenceMap = _cooccurrenceRows.length > 0
                ? _computeCardCoOccurrence(_cooccurrenceRows, null)
                : new Map();
            if (_cooccurrenceMap.size > 0) {
                devLog(`[Consistency][Synergy] cross-archetype co-occurrence map: ${_cooccurrenceMap.size} cards with synergy partners (${_cooccurrenceRows.length} rows)`);
            }

            const aceSpecCandidates = deckCards.filter(c => isAceSpecCard(c));

            // Synergy-aware ACE-SPEC pre-filter — user-flagged Mega
            // Starmie regression: builder picked Neo Upper Energy as
            // ACE-SPEC despite no Dragapult ex in deckCards above the
            // auto-add threshold. Cross-archetype Major data shows Neo
            // Upper Energy → Dragapult ex at 96 % co-occurrence; without
            // the payoff Pokémon ex the ACE-SPEC slot is wasted.
            //
            // Filter rule: only ANCHOR partners count (Pokémon ex /
            // VMAX / VSTAR / V-Union — name-pattern detected). Non-
            // anchor partners (Trainer staples like Iono / Boss's
            // Orders, or Basic precursors like Dreepy) ride along with
            // EVERY archetype and would always satisfy the filter,
            // masking the missing payoff. Anchor-only check forces the
            // filter to ask the right question: is the actual win
            // condition this card synergises with present?
            //
            // Threshold: anchor partner must be in deckCards with
            // consistencyScore ≥ 50 (Extended-tier — likely to make
            // the build).  Falls back to the unfiltered list when the
            // filter would empty the candidate pool.
            const _aceSpecCandidatesFiltered = aceSpecCandidates.filter(c => {
                const nm = String(c.card_name || '').trim().toLowerCase();
                const synergy = _cooccurrenceMap.get(nm);
                if (!synergy || !synergy.partners || synergy.partners.length === 0) return true;
                const anchorPartners = synergy.partners.filter(p => p.isAnchor);
                if (anchorPartners.length === 0) return true; // no anchor in synergy → no claim
                return anchorPartners.some(p => {
                    const partnerCard = deckCards.find(d => String(d.card_name || '').trim().toLowerCase() === p.card);
                    return partnerCard && (partnerCard.consistencyScore || 0) >= 50;
                });
            });
            const _aceSpecPool = _aceSpecCandidatesFiltered.length > 0
                ? _aceSpecCandidatesFiltered
                : aceSpecCandidates;
            if (_aceSpecCandidatesFiltered.length < aceSpecCandidates.length) {
                const dropped = aceSpecCandidates
                    .filter(c => !_aceSpecCandidatesFiltered.includes(c))
                    .map(c => c.card_name);
                devLog(`[Consistency][ACE-SPEC-Synergy] Skipped ${dropped.length} candidate(s) with missing partners: ${dropped.join(', ')}`);
            }

            _aceSpecPool.sort((a, b) => _aceSpecScoreOf(b) - _aceSpecScoreOf(a));
            // Replace the candidate list in-place so the rest of the
            // build (report capture, conditional re-pricing) sees the
            // synergy-filtered pool.
            aceSpecCandidates.length = 0;
            for (const c of _aceSpecPool) aceSpecCandidates.push(c);

            // PIN OVERRIDE for ACE-SPEC slot. Stage 0 below skips Ace
            // Specs (`if (isAceSpecCard(card)) return;`) so a user pin on
            // an Ace Spec card would otherwise be silently ignored — the
            // scoring algorithm would still pick whichever Ace Spec has
            // the highest consistency score (e.g. Max Belt at Ø 1.00),
            // dropping the pinned card (e.g. Scoop Up Cyclone). When the
            // user has pinned exactly one Ace Spec that's actually in
            // the candidate pool, honour that pin instead of the score.
            // Multiple pinned Ace Specs falls back to score-order — the
            // format rule "one Ace Spec per deck" means we can only
            // forcibly add one anyway.
            const _aceSpecPinBucket = (window.pinnedCards || {})[source];
            const _aceSpecPinNorm = (s) => (typeof normalizeCardName === 'function')
                ? normalizeCardName(s || '')
                : String(s || '').toLowerCase().trim();
            let _pinForcedAceSpec = null;
            if (_aceSpecPinBucket && _aceSpecPinBucket.size > 0) {
                _pinForcedAceSpec = aceSpecCandidates.find(c => _aceSpecPinBucket.has(_aceSpecPinNorm(c.card_name))) || null;
            }
            if (_pinForcedAceSpec) {
                devLog(`[Consistency][ACE-SPEC-PinOverride] Forced by user pin: ${_pinForcedAceSpec.card_name}`);
            }
            const aceSpecSlotCard = _pinForcedAceSpec || aceSpecCandidates[0] || null;
            // Expose the pin-forced Ace Spec name so Stage 0's missing-
            // pin diagnostic doesn't flag it as "pinned but not added".
            window.__pinForcedAceSpecName = _pinForcedAceSpec ? _aceSpecPinNorm(_pinForcedAceSpec.card_name) : null;
            // Capture the ACE-SPEC pick reasoning so the "Why?" modal can
            // explain it. Without this the user sees Secret Box instead of
            // Maximum Belt and has no way to tell that Secret Box won
            // because of higher Major share, not because of overall
            // popularity. Top-4 candidates so we can render the close
            // alternatives without flooding the modal.
            let _aceSpecPickReport = null;
            if (aceSpecSlotCard) {
                _aceSpecPickReport = {
                    chosen: aceSpecSlotCard.card_name,
                    major_weight: Math.round(_aceSpecMajorWeight * 100) / 100,
                    major_age_days: latestMajorAgeDays,
                    major_gated_previous_format: _majorGateDropped > 0,
                    major_date: latestMajorDate || '',
                    major_total_decks: latestMajorTotalDecks || 0,
                    has_major_anchor: !!hasLatestMajorAnchor,
                    candidates: aceSpecCandidates.slice(0, 4).map(c => {
                        const m = latestMajorStats && latestMajorStats.size > 0
                            ? latestMajorStats.get((c.card_name || '').trim().toLowerCase())
                            : null;
                        // Cross-tournament archetype share — the same
                        // figure shown in the per-card score row's
                        // "16% share" badge. Surfacing it next to the
                        // online consistency score lets users see at a
                        // glance how often the card actually shows up
                        // in builds of this archetype, separate from
                        // its score (which folds in meta boost +
                        // recency + Major anchor).
                        const archShareRaw = parseFloat(
                            String(c.percentage_in_archetype || c.sharePercent || '0').replace(',', '.')
                        );
                        return {
                            card_name: c.card_name,
                            consistency_score: Math.round(c.consistencyScore || 0),
                            archetype_share: Number.isFinite(archShareRaw) ? Math.round(archShareRaw) : null,
                            major_share: m ? Math.round(m.share * 10) / 10 : null,
                            major_deck_count: m ? (m.deckCount || 0) : 0,
                            blended_score: Math.round(_aceSpecScoreOf(c) * 10) / 10,
                        };
                    }),
                };
                devLog(`[Consistency][ACE-SPEC-Picker] Major-recency weight: ${_aceSpecMajorWeight.toFixed(2)} (Major ${latestMajorAgeDays != null ? latestMajorAgeDays + 'd ago' : 'unavailable'})`);
                _aceSpecPickReport.candidates.forEach(c => {
                    devLog(`  candidate: ${c.card_name} score=${c.consistency_score} majorShare=${c.major_share ?? '—'} → blended=${c.blended_score}`);
                });
            }

            if (aceSpecSlotCard) {
                // Mark as ACE-SPEC so post-allocation passes (bidirectional
                // swap, Energy Ceiling) NEVER demote it. ACE-SPECs are
                // single-of by format rule and represent a deck-defining
                // choice — losing the slot to LRM redistribution would
                // void the entire ACE-SPEC-conditional avg pass that
                // shapes the rest of the deck around this pick.
                aceSpecSlotCard._isAceSpec = true;
                pushCard(aceSpecSlotCard, 1, '[Consistency][ACE-SPEC-Priority]');
                devLog(`[Consistency][ACE-SPEC-Priority] Erkannt: ${aceSpecSlotCard.card_name} (Rarity: ${aceSpecSlotCard.rarity || '?'})`);
            } else {
                devLog('[Consistency][ACE-SPEC-Priority] Keine echte ACE SPEC gefunden.');
            }

            // Card-function classification — turns the raw rules text from
            // pokemon_card_effects.json into one of CORE / MID / TECH so
            // downstream Stage 2 + LRM can favour structurally important
            // cards (search items, core draw, Pokémon engines) over
            // match-up-dependent tech (damage-buffs, healing tools,
            // disruption supporters). Without this, Black Belt's Training
            // and Poké Pad both look identical to the score-based gate
            // and the build can pick a 1-of tech instead of a 4th search
            // item. Tagging happens once per deckCards entry; failures
            // (missing effect record, unknown card type) fall back to
            // 'unknown' which maps to MID — same priority as before, no
            // behaviour change for the unclassified path.
            try {
                const effectsIndex = await _loadCardEffectsIndex();
                deckCards.forEach(card => {
                    const effects = _findCardEffects(card, effectsIndex);
                    card._cardFunction = _classifyCardFunction(card, effects || {});
                    card._cardFunctionTier = _functionTier(card._cardFunction);
                    // Hard prerequisites (e.g. needs-tool for Genesect's
                    // ACE Nullifier ability). Empty Set when none.
                    card._dependencies = _detectCardDependencies(card, effects || {});
                    // Per-card energy multiplier. Most cards = 1; Neo
                    // Upper / Legacy Energy = 2 (each card provides 2
                    // energy when attached). Used by Energy Floor when
                    // computing effective energy supply.
                    if (card._cardFunction === 'energy') {
                        card._energyProvides = _energyProvides(card, effects || {});
                    } else {
                        card._energyProvides = 0;
                    }
                });
                if (effectsIndex && effectsIndex.size > 0) {
                    const tierCounts = { CORE: 0, MID: 0, TECH: 0 };
                    deckCards.forEach(c => { tierCounts[c._cardFunctionTier] = (tierCounts[c._cardFunctionTier] || 0) + 1; });
                    devLog(`[Consistency][Function] tagged ${deckCards.length} cards: CORE=${tierCounts.CORE}, MID=${tierCounts.MID}, TECH=${tierCounts.TECH}`);
                }
            } catch (e) {
                devLog('[Consistency][Function] tagging failed:', e);
            }

            // ──────────────────────────────────────────────────────────
            // Major-Avg Blending — when the latest Major is recent
            // enough to drive the ACE-SPEC pick, it should also drive
            // per-card counts. The previous logic locked the ACE-SPEC
            // choice to the Major (100 % weight at ≤ 14 d) but kept
            // every other count on the Online-aggregate avg, which is
            // older and pre-rotation-blended. User-flagged Crustle:
            //   - Prague Poké Pad avg = 1.27 (11/20 decks)
            //   - Online Pad avg = 1.64, ACE-cond shifts UP to 2.16
            //   → builder picked 2 copies; Major says 1.
            //   - Prague Mega Kangaskhan ex avg = 2.38 (13/20)
            //   - Online avg = 2.58, ACE-cond ↑2.86 → builder picked 3
            //   → Major says 2.
            //
            // The blend uses the SAME weight curve as the ACE-SPEC
            // picker (100 % at ≤ 14 d, 1.0 → 0.5 linear to day 28,
            // then 0). Small-sample guard (≥ 3 Major decks) avoids
            // letting one outlier deck distort a card's avg.
            //
            // Cards that get a Major-blended avg also short-circuit
            // the ACE-cond override below — Major data is ALREADY
            // conditional on the chosen ACE-SPEC (when Hero's Cape
            // was 20/20 at Prague, the Major Pad avg of 1.27 IS the
            // Hero's-Cape-conditional avg). Re-applying the
            // pre-Major ACE-cond shift on top would just walk the
            // count back to the older signal.
            const _MAJOR_BLEND_MIN_DECKS = 3;
            const _MAJOR_BLEND_MIN_DELTA = 0.15;
            let _majorAvgOverrides = 0;
            if (_aceSpecMajorWeight > 0 && latestMajorStats && latestMajorStats.size > 0) {
                deckCards.forEach(card => {
                    const nm = (card.card_name || '').trim().toLowerCase();
                    const major = latestMajorStats.get(nm);
                    if (!major) return;
                    if ((major.deckCount || 0) < _MAJOR_BLEND_MIN_DECKS) return;
                    const onlineAvg = card.avgCountWhenUsed || 0;
                    const majorAvg = major.avg || 0;
                    if (onlineAvg <= 0 || majorAvg <= 0) return;
                    const blended = majorAvg * _aceSpecMajorWeight + onlineAvg * (1 - _aceSpecMajorWeight);
                    if (Math.abs(blended - onlineAvg) < _MAJOR_BLEND_MIN_DELTA) return;
                    card._majorAvg = majorAvg;
                    card._onlineAvg = onlineAvg;
                    card._majorBlendedAvg = blended;
                    card.avgCountWhenUsed = blended;
                    _majorAvgOverrides += 1;
                    devLog(`[Consistency][MajorAvgBlend] ${card.card_name}: online ${onlineAvg.toFixed(2)} → blended ${blended.toFixed(2)} (Major ${majorAvg.toFixed(2)} × ${_aceSpecMajorWeight.toFixed(2)} weight, ${major.deckCount} decks)`);
                });
                if (_majorAvgOverrides > 0) {
                    devLog(`[Consistency][MajorAvgBlend] applied to ${_majorAvgOverrides} card(s)`);
                }
            }

            // ACE-SPEC-conditional avgCountWhenUsed override.
            //
            // The ACE-SPEC choice is a deck-shaping decision: Cynthia's
            // Garchomp ex with Neo Upper Energy runs ~4 Basic Fighting
            // because Neo Upper substitutes one energy per attack;
            // Cynthia's Garchomp ex with Unfair Stamp instead runs ~5
            // Basic Fighting because there's no substitution. Same
            // archetype, different energy counts. Global avgs blur the
            // two and pick the wrong number for whichever ACE-SPEC the
            // build actually chose.
            //
            // After the ACE-SPEC pick, recompute per-card "avg copies
            // when used" against the SUBSET of dated decks that ran the
            // same ACE-SPEC, and swap that conditional value into
            // card.avgCountWhenUsed before Stage 1/2 floor allocation.
            // Guards: ≥3 matching buckets (small-sample), card present
            // in ≥3 of those buckets (per-card noise), and shift ≥0.3
            // (don't bother for cosmetic ±0.1 differences). Stays a
            // no-op when those guards aren't met.
            // Held at function scope so the Energy Floor pass after Stage 4
            // can reuse the same conditional bucket aggregate the per-card
            // override below produces — re-running _aceSpecConditionalAvgs
            // would burn another full pass over the dated CSV for nothing.
            let _aceSpecCondResult = null;
            // Structural-skeleton Set is consumed by Stage 0b further down,
            // OUTSIDE the aceSpecSlotCard block. Must be declared at
            // function-scope so the lookup at "if (_skeletonSet.size > 0)"
            // doesn't throw a ReferenceError when no ACE-SPEC card is
            // present (the inner const used to be block-scoped — caught
            // by autoCompleteConsistency's diagnostic try/catch on
            // 2026-05-27).
            let _skeletonSet = new Set();
            if (aceSpecSlotCard) {
                const aceSpecLower = (aceSpecSlotCard.card_name || '').trim().toLowerCase();
                // Audit Phase 6 PR2 (Fix C): blend Online + Major into the
                // ACE-conditional aggregate. Major weight 1.5× Online (=
                // SOURCE_WEIGHT_MAJOR / SOURCE_WEIGHT_ONLINE, same ratio
                // as the share-decay block above). User-confirmed reason:
                // a 5-deck Online-Max-Belt subset of 20 Lucario lists is
                // not enough evidence on its own to override the
                // cross-source baseline. Major data shows the same card
                // at avg 1.0-1.27 across 4 regionals, which should dominate
                // when only 1/4 of Online happens to play that ACE-SPEC.
                const _condSources = [];
                const _majorRowsForCond = _gateMajorRows(window.currentMetaTournamentCardsData);
                const _hasMajorForCond = Array.isArray(_majorRowsForCond) && _majorRowsForCond.length > 0;
                if (Array.isArray(onlineRowsRaw) && onlineRowsRaw.length > 0) {
                    _condSources.push({
                        rows: onlineRowsRaw,
                        sourceWeight: SOURCE_WEIGHT_ONLINE,
                        archetypeFieldNormalizer: null,
                        // Attendance weight gated on Major presence — see
                        // the recency-aggregator block above for rationale.
                        applyAttendanceWeight: _hasMajorForCond,
                    });
                }
                if (_hasMajorForCond) {
                    _condSources.push({
                        rows: _majorRowsForCond,
                        sourceWeight: SOURCE_WEIGHT_MAJOR,
                        archetypeFieldNormalizer: _stripPriceTag,
                        // Major rows have no total_players column; relying
                        // solely on source-weight (3.0×) is intended.
                    });
                }
                _aceSpecCondResult = _condSources.length > 0
                    ? _aceSpecConditionalAvgsMulti(_condSources, currentArchetype, aceSpecLower, todayMs)
                    : { conditionalAvgs: new Map(), bucketCount: 0 };
                const condResult = _aceSpecCondResult;

                // W3 Phase 2 — STRUCTURAL SKELETON-LOCK
                //
                // Detect Major-validated core cards (≥90% inclusion AND
                // ≥3.5 avg across this archetype's Major Day-2 buckets
                // for the chosen ACE-SPEC). These cards get pinned at
                // 4-of in Stage 0 and downstream Floor/Bidi/Ceiling/LRM
                // passes treat them as immutable — same protection as
                // _isAceSpec / _isPinned but driven by tournament data
                // instead of user input.
                //
                // Major-gated: no Major data → empty Set → no-op. So
                // this stays dormant during the first ~2 weeks after a
                // set rotation (no current-format Major chunk yet).
                // Online is intentionally excluded — small-event tail
                // makes a 90% threshold meaningless. For basic energies
                // that already average >4 (e.g. Fighting at 9.5), the
                // 4-of Stage-0 placement acts as a floor; the Energy
                // Floor pass downstream still bumps to the doctrine
                // count (the demote-immunity protects against trims,
                // not against bumps).
                _skeletonSet = _hasMajorForCond
                    ? _detectStructuralSkeleton(
                        _majorRowsForCond, currentArchetype, aceSpecLower, todayMs, _stripPriceTag
                    )
                    : new Set();
                if (_skeletonSet.size > 0) {
                    let _skeletonMarked = 0;
                    deckCards.forEach(card => {
                        const cn = (card.card_name || '').trim().toLowerCase();
                        if (!_skeletonSet.has(cn)) return;
                        if (isAceSpecCard(card)) return; // ACE-SPEC slot picker handles its own card
                        card._isSkeletonLocked = true;
                        card._skeletonCount = 4;
                        _skeletonMarked += 1;
                    });
                    devLog(`[Consistency][Skeleton] ${_skeletonMarked}/${_skeletonSet.size} card(s) locked as 4-of skeleton: ${Array.from(_skeletonSet).join(', ')}`);
                }
                if (condResult.bucketCount >= 3) {
                    let overrides = 0;
                    deckCards.forEach(card => {
                        const cn = (card.card_name || '').trim().toLowerCase();
                        // Major-blend short-circuit — when the card's
                        // count is already driven by recent Major data,
                        // the older ACE-cond aggregate is stale. Major
                        // data is already conditional on the chosen
                        // ACE-SPEC, so re-applying the pre-Major shift
                        // would just walk the count back to outdated
                        // signal (Pad: 1.27 Major → 2.16 ACE-cond).
                        if (card._majorBlendedAvg != null && _aceSpecMajorWeight >= 0.5) return;
                        const condStat = condResult.conditionalAvgs.get(cn);
                        if (!condStat || condStat.presence < 3) return;
                        const baseAvg = card.avgCountWhenUsed || 0;
                        const cond = condStat.avg;
                        // Threshold lowered 0.30 → 0.15 (user-flagged
                        // regression in Cynthia's Garchomp + Unfair Stamp):
                        // production data showed Fighting Energy shift
                        // 4.55 → 4.83 = +0.28, just under the previous
                        // 0.30 cutoff. The shift is real and changes the
                        // LRM remainder from 0.55 to 0.83, which IS the
                        // signal that bumps Fighting Energy from 4 → 5
                        // copies in Unfair Stamp builds. With 0.30 the
                        // build delivered 7 fighting energies; the data
                        // and doctrine both say 8 (4.83 + 3.17 = 8.00).
                        if (Math.abs(cond - baseAvg) >= 0.15) {
                            // Pokémon DOWN-shift guard — line size is
                            // strategy-driven (4-3 Stage-1 line stays 4-3
                            // regardless of the chosen ACE-SPEC). User
                            // flagged Crustle's Hero's-Cape build pulling
                            // Dwebble 3.83 → 3.67 — the LRM remainder dropped
                            // from 0.83 to 0.67 and Dwebble landed at 3 copies
                            // instead of the structurally-required 4. ACE-
                            // SPEC-Conditional UP-shifts on Pokémon are
                            // still applied (an ACE-SPEC that genuinely
                            // wants a 3rd attacker copy is a legit signal).
                            const cardTypeStr = String((card.type || card.card_type || '')).trim().toLowerCase();
                            const isPokemonType = /^(basic|stage 1|stage 2|vmax|vstar|v-union|mega|tera)\b/.test(cardTypeStr);
                            if (isPokemonType && cond < baseAvg) {
                                devLog(`[Consistency][ACE-SPEC-Conditional] SKIP down-shift for Pokémon ${card.card_name}: ${baseAvg.toFixed(2)} → ${cond.toFixed(2)} (line-size guard)`);
                                return;
                            }
                            card._aceSpecConditionalAvg = cond;
                            card._aceSpecConditionalShift = cond - baseAvg;
                            card._aceSpecConditionalBaseAvg = baseAvg;
                            card.avgCountWhenUsed = cond;
                            overrides += 1;
                            devLog(`[Consistency][ACE-SPEC-Conditional] ${card.card_name}: ${baseAvg.toFixed(2)} → ${cond.toFixed(2)} (presence ${condStat.presence}/${condResult.bucketCount}, ace-spec=${aceSpecSlotCard.card_name})`);
                        }
                    });
                    if (overrides > 0) {
                        devLog(`[Consistency][ACE-SPEC-Conditional] ${overrides} card(s) re-priced for ACE-SPEC=${aceSpecSlotCard.card_name} (${condResult.bucketCount} matching buckets)`);
                    }
                } else {
                    devLog(`[Consistency][ACE-SPEC-Conditional] Skipped — only ${condResult.bucketCount} matching deck(s) for ACE-SPEC=${aceSpecSlotCard.card_name} (need ≥3)`);
                }
            }

            // ==========================================
            // 1.5 STUFE 0 (User-Pinned cards)
            //
            // The user has explicitly demanded that these cards be in
            // every regenerated build. Pin identity is the normalized
            // card NAME — the algorithm still picks the print and
            // computes the count via the same FLOOR(avg) rule as Stage
            // 1, then marks the card with `_isPinned` so downstream
            // demotion / swap / LRM passes leave it alone (mirrors the
            // ACE-SPEC protection pattern).
            //
            // If a pin matches a card the algorithm wouldn't otherwise
            // pick (score below all gates), it still goes in — that's
            // the whole point of pinning. Counts fall back to 2 when
            // avgCountWhenUsed is missing (off-meta tech), preserving
            // the user's intent without over-committing slots.
            //
            // The Setup-Consistency audit below this pass flags pins
            // that knock the deck's CORE-tier slot count too low.
            // ==========================================
            const _pinnedSet = (typeof getPinnedCardNames === 'function')
                ? getPinnedCardNames(source)
                : new Set();
            // Tech-Slots fold into the same Stage-0 pipeline as user
            // pins. The user picked these cards explicitly via the
            // tech-slot UI (or via the Build-vs auto-fill), so the
            // builder treats them as forced inclusions just like pins.
            // The two sets stay separate at the UI level so the
            // builder can show them differently, but merge here so the
            // algorithm only needs one code path.
            const _techSlotNames = (typeof getTechSlotNames === 'function')
                ? getTechSlotNames(source)
                : [];
            _techSlotNames.forEach(nm => {
                const key = (typeof normalizeCardName === 'function')
                    ? normalizeCardName(nm || '')
                    : String(nm || '').toLowerCase().trim();
                if (key) _pinnedSet.add(key);
            });
            window.__lastBuildPinDiagnostics = {
                source,
                pinned: Array.from(_pinnedSet),
                techSlots: _techSlotNames.slice(),
                injected: [],
                missing: [],
            };
            if (_pinnedSet.size > 0) {
                const _normName = typeof normalizeCardName === 'function'
                    ? normalizeCardName
                    : (s => String(s || '').toLowerCase().trim());
                const _seenPinNames = new Set();
                deckCards.forEach(card => {
                    if (currentTotal >= 60) return;
                    if (isAceSpecCard(card)) return;
                    const nm = _normName(card.card_name);
                    if (!_pinnedSet.has(nm)) return;
                    if (_seenPinNames.has(nm)) return; // dedupe across variant rows
                    _seenPinNames.add(nm);
                    card._isPinned = true;
                    if (isRadiantPokemon(card.card_name)) radiantAdded = true;
                    const exactAvg = card.avgCountWhenUsed || card._recommendedCount || 2;
                    let addCount = Math.max(1, Math.round(exactAvg));
                    // Signed remainder so the LRM redistribution pass can
                    // trim cards that round() pushed up (avg − round() can
                    // be negative) and bump cards rounded down. Replaces
                    // the prior floor-only model that under-allocated
                    // staples like Poké Pad (avg 2.8 → 2) and Lillie's
                    // Determination (avg 3.9 → 3).
                    card._lrmRemainder = exactAvg - addCount;
                    const legalMax = card._legalMax || getLegalMaxCopies(card.card_name, card);
                    if (!isBasicEnergyCardEntry(card)) addCount = Math.min(addCount, legalMax);
                    pushCard(card, addCount, '[Consistency][Stage0-Pinned]');
                    window.__lastBuildPinDiagnostics.injected.push({ name: card.card_name, count: addCount });
                });
                // Pins the user requested that aren't in the
                // archetype's card pool: collect their names so the
                // Setup-Consistency warning can surface them later. The
                // pin-forced Ace Spec (handled separately above) doesn't
                // count as missing — Stage 0 deliberately skips Ace Specs
                // so its `_seenPinNames` will never have it, but the
                // Ace-Spec slot picker did honour the pin.
                if (window.__pinForcedAceSpecName) {
                    _seenPinNames.add(window.__pinForcedAceSpecName);
                    window.__lastBuildPinDiagnostics.injected.push({ name: window.__pinForcedAceSpecName, count: 1, slot: 'ace-spec' });
                }
                _pinnedSet.forEach(nm => {
                    if (!_seenPinNames.has(nm)) {
                        window.__lastBuildPinDiagnostics.missing.push(nm);
                    }
                });
            }

            // ==========================================
            // 0b. STAGE 0b — SKELETON-LOCK (W3 Phase 2)
            //
            // Push the Major-detected structural skeleton at 4-of (or
            // legal-max, whichever is lower) BEFORE Stage 1's avg-driven
            // allocation runs. Skeleton cards survived the ≥90%
            // inclusion AND ≥3.5 avg gates against Major Day-2 data —
            // they're the deck's structural floor. Stage 1 then fills
            // around them with the secondary trainers and rounding-
            // remainder bumps.
            //
            // Skipped when:
            //   - Card is an ACE-SPEC (handled by ACE slot picker)
            //   - Already placed by user-pin (count would conflict)
            //   - 60-card cap already reached
            //
            // For basic energies (Fighting Energy avg=9.5 in Lucario),
            // the 4-of here is a FLOOR — Energy Floor downstream bumps
            // to the doctrine count; the _isSkeletonLocked flag only
            // prevents demote, not bump.
            if (_skeletonSet.size > 0) {
                const _normNameSk = typeof normalizeCardName === 'function'
                    ? normalizeCardName
                    : (s => String(s || '').toLowerCase().trim());
                const _seenSkeleton = new Set();
                deckCards.forEach(card => {
                    if (currentTotal >= 60) return;
                    if (isAceSpecCard(card)) return;
                    if (!card._isSkeletonLocked) return;
                    if (card._isPinned) return;  // user pin already placed it
                    const nm = _normNameSk(card.card_name);
                    if (_seenSkeleton.has(nm)) return; // dedupe across variant rows
                    _seenSkeleton.add(nm);
                    const legalMax = card._legalMax || getLegalMaxCopies(card.card_name, card);
                    const addCount = isBasicEnergyCardEntry(card)
                        ? 4
                        : Math.min(4, legalMax);
                    pushCard(card, addCount, '[Consistency][Stage0-Skeleton]');
                });
            }

            // ==========================================
            // 0c. STAGE 0c — ENERGY-BUDGET (W3 Phase 3)
            //
            // Sum-rounded LRM distribution for basic + special energies,
            // replacing per-card Math.round() rounding that under-
            // allocated when several energies sat just below .5 (the
            // Cynthia+UnfairStamp 4.44+3.43=7.87→7 regression). Runs
            // BEFORE Stage 1 so per-card rounding never touches energy
            // cards that got a budget allocation.
            //
            // Data source priority (no longer gated — Stage 0c now runs
            // for every archetype as long as the pool has energies with
            // share data):
            //   1. ACE-SPEC-conditioned avgs IF aceSpecSlotCard exists
            //      AND condResult.bucketCount >= 3 (precise per slot)
            //   2. Raw avgCountWhenUsed from the card stats (empirical
            //      sum across all 21 / N decklists, used when the
            //      ACE-SPEC pattern is split or absent — Slowking case)
            //
            // The corridor [ENERGY_CORRIDOR_MIN, ENERGY_CORRIDOR_MAX]
            // only clamps the ACE-SPEC branch (theoretical budget, can
            // drift). Raw-avgs respects the empirical sum directly so
            // high-energy decks (Slowking ~16 energies) aren't trimmed
            // to a phantom 11-energy cap.
            //
            // Thin-data guard (totalAvg >= ENERGY_DATA_FLOOR) still
            // applies to both paths — a sum below 6.5 means the pool
            // has barely any energy and per-card rounding via Stage 1
            // is fine.
            //
            // Marked cards (`_isEnergyBudgetAllocated = true`) bypass:
            //   - Stage 1 / Stage 2 per-card rounding (deterministic count
            //     already placed)
            //   - LRM trim loop (don't claw back budgeted energies)
            //   - EnergyFloor bump (already at corridor target)
            // ==========================================
            const _isEnergyCardEntry = (c) => {
                if (!c) return false;
                if (isBasicEnergyCardEntry(c)) return true;
                const t = String(c.type || c.card_type || '').toLowerCase().trim();
                return /\bspecial\s*energy\b/.test(t);
            };
            // Build the effective avgs Map for energy allocation.
            // Prefer ACE-SPEC-conditioned avgs (precise per slot count
            // — accounts for "Unfair Stamp builds run 8 Psychic, Secret
            // Box builds run 7"). Fall back to raw avgCountWhenUsed
            // from the card stats so energies still land in the deck
            // when the archetype has a split ACE-SPEC pattern (Slowking
            // 21 Turin decklists, Secret Box 65% / Unfair Stamp 35% →
            // bucketCount < 3 → the gated path skipped entirely → all
            // 16 energies fell through; user-flagged 2026-06-09).
            //
            // Both data sources have the same shape ({avg, presence})
            // so _allocateEnergyBudget doesn't need to branch.
            const _useAceSpecAvgs = !!(aceSpecSlotCard
                && _aceSpecCondResult
                && _aceSpecCondResult.bucketCount >= 3
                && _aceSpecCondResult.conditionalAvgs.size > 0);

            let _effectiveEnergyAvgs;
            if (_useAceSpecAvgs) {
                _effectiveEnergyAvgs = _aceSpecCondResult.conditionalAvgs;
            } else {
                _effectiveEnergyAvgs = new Map();
                for (const c of deckCards) {
                    if (!_isEnergyCardEntry(c)) continue;
                    const cn = String(c.card_name || '').trim().toLowerCase();
                    if (!cn) continue;
                    const avg = Number(c.avgCountWhenUsed) || 0;
                    if (avg <= 0) continue;
                    // presence guard inside _allocateEnergyBudget needs
                    // ≥ 3 to avoid small-sample noise. Use the deck-
                    // inclusion count when available; otherwise fall
                    // back to a high constant so 100 %-share cards
                    // (which by definition appear in every analyzed
                    // decklist) pass the guard.
                    const presence = Number(c.deckInclusionCount
                        || c.deck_inclusion_count
                        || c.presence) || 99;
                    // Dedupe by card_name — keep the highest-score
                    // variant so pushCard() picks a sensible print.
                    const existing = _effectiveEnergyAvgs.get(cn);
                    if (!existing || (c.consistencyScore || 0) > (existing.score || 0)) {
                        _effectiveEnergyAvgs.set(cn, { avg, presence,
                            score: c.consistencyScore || 0 });
                    }
                }
            }

            let _energyBudgetResult = null;
            if (_effectiveEnergyAvgs.size > 0) {
                _energyBudgetResult = _allocateEnergyBudget(
                    deckCards, _effectiveEnergyAvgs, _isEnergyCardEntry,
                    { useCorridor: _useAceSpecAvgs }
                );
                if (_energyBudgetResult && Array.isArray(_energyBudgetResult.placements)) {
                    const _seenEnergy = new Set();
                    let _eAlloc = 0;
                    for (const p of _energyBudgetResult.placements) {
                        if (currentTotal >= 60) break;
                        if (!p || !p.card || p.count <= 0) continue;
                        const nm = String(p.card.card_name || '').trim().toLowerCase();
                        if (!nm || _seenEnergy.has(nm)) continue;
                        if (p.card._isPinned) continue;  // user pin already placed
                        _seenEnergy.add(nm);
                        p.card._isEnergyBudgetAllocated = true;
                        const legalMax = p.card._legalMax || getLegalMaxCopies(p.card.card_name, p.card);
                        const placed = isBasicEnergyCardEntry(p.card)
                            ? p.count
                            : Math.min(p.count, legalMax);
                        pushCard(p.card, placed, '[Consistency][Stage0c-EnergyBudget]');
                        _eAlloc += placed;
                    }
                    devLog(`[Consistency][EnergyBudget] mode=${_useAceSpecAvgs ? 'ACE-SPEC-conditioned' : 'raw-avgs'} totalAvg=${_energyBudgetResult.totalAvg.toFixed(2)} → budget=${_energyBudgetResult.budget} → placed=${_eAlloc} via LRM`);
                }
            }

            // ==========================================
            // 0d. STAGE 0d — STADIUM-BUDGET (W3 Phase 4)
            //
            // Sum-rounded LRM allocation for stadium cards, corridor
            // [0, 3]. Parallel to Stage 0c's Energy-Budget. Activates
            // when the multi-source ACE-conditional aggregate has
            // sufficient bucket coverage (same guards as Phase 3).
            //
            // Without budget allocation, decks with two sub-1.0-avg
            // stadiums (e.g. Gravity Mountain 0.8 + Watchtower 0.6 →
            // per-card round 1+1=2, but the deck-total avg 1.4 suggests
            // just 1 stadium). Budget rounds the total to 1, LRM picks
            // the higher-frac stadium.
            // ==========================================
            const _isStadiumCardEntry = (c) => {
                if (!c) return false;
                const t = String(c.type || c.card_type || '').toLowerCase().trim();
                return /\bstadium\b/.test(t);
            };
            let _stadiumBudgetResult = null;
            if (aceSpecSlotCard
                && _aceSpecCondResult
                && _aceSpecCondResult.bucketCount >= 3
                && _aceSpecCondResult.conditionalAvgs.size > 0) {
                _stadiumBudgetResult = _allocateStadiumBudget(
                    deckCards, _aceSpecCondResult.conditionalAvgs, _isStadiumCardEntry
                );
                if (_stadiumBudgetResult && Array.isArray(_stadiumBudgetResult.placements)) {
                    const _seenStadium = new Set();
                    let _sAlloc = 0;
                    for (const p of _stadiumBudgetResult.placements) {
                        if (currentTotal >= 60) break;
                        if (!p || !p.card || p.count <= 0) continue;
                        const nm = String(p.card.card_name || '').trim().toLowerCase();
                        if (!nm || _seenStadium.has(nm)) continue;
                        if (p.card._isPinned) continue;  // user pin already placed
                        _seenStadium.add(nm);
                        p.card._isStadiumBudgetAllocated = true;
                        const legalMax = p.card._legalMax || getLegalMaxCopies(p.card.card_name, p.card);
                        const placed = Math.min(p.count, legalMax);
                        pushCard(p.card, placed, '[Consistency][Stage0d-StadiumBudget]');
                        _sAlloc += placed;
                    }
                    devLog(`[Consistency][StadiumBudget] totalAvg=${_stadiumBudgetResult.totalAvg.toFixed(2)} → budget=${_stadiumBudgetResult.budget} → placed=${_sAlloc} via LRM`);
                }
            }

            // ==========================================
            // 0e. STAGE 0e — POKEMON-LINE-LOCK (W3 Phase 5)
            //
            // Per-Pokémon round(conditional_avg) lock for every basic/
            // stage-1/stage-2/mega/V-family card with presence ≥ 3 in
            // the Major Day-2 buckets. Skipped when the card was already
            // placed by:
            //   - User pin / tech-slot (Stage 0)
            //   - Skeleton-lock (Stage 0b) — covers the ≥3.5 avg + 90%
            //     inclusion staples like Riolu
            //   - Energy or Stadium budgets (Stages 0c/0d) — Pokémon
            //     never overlap with these but the guard is cheap
            //
            // Same condResult.bucketCount >= 3 gate as Phases 3/4 — needs
            // a Major-sourced ACE-conditional aggregate to be meaningful.
            // ==========================================
            let _pokemonLineLockResult = null;
            if (aceSpecSlotCard
                && _aceSpecCondResult
                && _aceSpecCondResult.bucketCount >= 3
                && _aceSpecCondResult.conditionalAvgs.size > 0) {
                _pokemonLineLockResult = _lockPokemonLines(deckCards, _aceSpecCondResult.conditionalAvgs);
                if (_pokemonLineLockResult && Array.isArray(_pokemonLineLockResult.placements)) {
                    const _seenPoke = new Set();
                    let _pAlloc = 0;
                    const _lockedDiag = [];
                    for (const p of _pokemonLineLockResult.placements) {
                        if (currentTotal >= 60) break;
                        if (!p || !p.card || p.count <= 0) continue;
                        if (isAceSpecCard(p.card)) continue;
                        if (p.card._isPinned) continue;
                        if (p.card._isSkeletonLocked) continue;
                        // (energies/stadiums excluded by type regex already)
                        const nm = String(p.card.card_name || '').trim().toLowerCase();
                        if (!nm || _seenPoke.has(nm)) continue;
                        _seenPoke.add(nm);
                        // Deck-wide Radiant guard — at most 1 across the deck
                        if (typeof isRadiantPokemon === 'function' && isRadiantPokemon(p.card.card_name)) {
                            if (radiantAdded) continue;
                            radiantAdded = true;
                        }
                        p.card._isPokemonLineLocked = true;
                        const legalMax = p.card._legalMax || getLegalMaxCopies(p.card.card_name, p.card);
                        const placed = Math.min(p.count, legalMax);
                        pushCard(p.card, placed, '[Consistency][Stage0e-PokémonLineLock]');
                        _pAlloc += placed;
                        _lockedDiag.push(`${nm}×${placed}`);
                    }
                    if (_pAlloc > 0) {
                        devLog(`[Consistency][PokémonLineLock] locked ${_lockedDiag.length} line(s), ${_pAlloc} cards: ${_lockedDiag.join(', ')}`);
                    }
                }
            }

            // ==========================================
            // 2. STUFE 1 (Core: consistencyScore >= 75)
            // Meta-boosted + trending cards can exceed 100
            //
            // Allocation uses FLOOR(avgCountWhenUsed) plus a Largest-
            // Remainder-Method redistribution pass after Stage 2. Per-card
            // Math.round() under-allocated when several cards had avg
            // just below the .5 line — e.g. Cynthia's Garchomp's Fighting
            // Energy 4.44 + Rocky Special Energy 3.43 = 7.87 deck-total
            // rounded to 4+3=7, never reaching the deck-correct 8 fighting
            // energies. Floor + remainder is deterministic and matches the
            // overall deck average.
            // ==========================================
            deckCards.forEach(card => {
                if (currentTotal >= 60) return;
                if (isAceSpecCard(card)) return; // Ace Spec haben wir schon
                if (card._isPinned) return;      // Stage 0 schon erledigt
                if (card._isSkeletonLocked) return; // Stage 0b schon erledigt
                if (card._isEnergyBudgetAllocated) return; // Stage 0c schon erledigt
                if (card._isStadiumBudgetAllocated) return; // Stage 0d schon erledigt
                if (card._isPokemonLineLocked) return; // Stage 0e schon erledigt

                // Deck-wide Radiant limit
                if (isRadiantPokemon(card.card_name)) {
                    if (radiantAdded) return;
                    radiantAdded = true;
                }

                if (card.consistencyScore >= 75) {
                    const exactAvg = card.avgCountWhenUsed || card._recommendedCount || 0;
                    // Round (not floor) so Stage 1 lands on the avg-the-
                    // user-sees. The signed _lrmRemainder downstream lets
                    // the reverse-LRM pass shave overshoots when the
                    // round-up total exceeds 60.
                    let addCount = Math.round(exactAvg);
                    card._lrmRemainder = exactAvg - addCount;
                    addCount = Math.max(1, addCount); // Core Karten MÜSSEN mindestens 1x rein
                    const legalMax = card._legalMax || getLegalMaxCopies(card.card_name, card);
                    if (!isBasicEnergyCardEntry(card)) addCount = Math.min(addCount, legalMax);
                    if (card._techCounterMaxCount != null) {
                        addCount = Math.min(addCount, card._techCounterMaxCount);
                    }
                    if (addCount >= 1) {
                        pushCard(card, addCount, '[Consistency][Stage1-Core]');
                    }
                }
            });

            // ==========================================
            // 3. STUFE 2 (Extended: consistencyScore >= 40)
            //
            // Threshold tightened in two passes after user review:
            //   - Pass 1 (PR #56): 25 → 35  dropped Larry's Skill (32) and
            //     Budew (26) from Cynthia's Garchomp.
            //   - Pass 2 (this commit): 35 → 40  drops Black Belt's
            //     Training (36) from Lucario Hariyama. The user observed
            //     that a 4th Riolu / 4th Poké Pad (both core consistency
            //     cards) make a stronger consistency list than a 1×
            //     situational tech that's only relevant in a hard pivot
            //     match-up. The freed Stage-2 slot lets LRM re-distribute
            //     to higher-remainder cards, typically the search-engine
            //     items the user actually wants more of.
            //
            // 40 is also a clean cut-off mathematically: a card needs
            // weighted_share ≈ 35 % AND meta_boost > 0, OR weighted_share
            // ≈ 40 % at zero meta share, to clear it. Below that, the
            // doctrine reference describes the card as a "tech sprinkle"
            // that's deck-pilot-dependent rather than consistency-core.
            //
            // Tech-chosen counters (Switch for retreat_lock, etc.) keep
            // their +18 boost and clear the gate when the active-threats
            // audit explicitly budgets them.
            //
            // Allocation rule (Stage 2 only): use Math.floor without the
            // Math.max(1, ...) bump. Cards with avgCountWhenUsed < 1 are
            // SKIPPED unless explicitly chosen as tech counters.
            // Stage 1 keeps Math.max(1, ...) because score≥75 is the
            // deck's identity layer — those cards always belong in.
            // ==========================================
            deckCards.forEach(card => {
                if (currentTotal >= 60) return;
                if (isAceSpecCard(card)) return;
                if (card._isPinned) return; // Stage 0 schon erledigt
                if (card._isSkeletonLocked) return; // Stage 0b schon erledigt
                if (card._isEnergyBudgetAllocated) return; // Stage 0c schon erledigt
                if (card._isStadiumBudgetAllocated) return; // Stage 0d schon erledigt
                if (card._isPokemonLineLocked) return; // Stage 0e schon erledigt
                if (consistencyDeck.some(entry => entry.card.card_name === card.card_name)) return; // Schon im Deck?

                // Deck-wide Radiant limit
                if (isRadiantPokemon(card.card_name)) {
                    if (radiantAdded) return;
                    radiantAdded = true;
                }

                // Function-aware Stage-2 gate. TECH-tier cards (damage-
                // buffs, healing tools, defense tools, opponent-hand
                // disruption) need a 10-point higher score than the
                // generic 40 floor — they're match-up-dependent, not
                // structurally consistency-relevant. This keeps cards
                // like Black Belt's Training (score 36) and similar
                // tech sprinkles out even if the data shows them
                // ticking just over the regular threshold.
                // Tech-CHOSEN counters bypass the higher gate via
                // _techCounterMaxCount (the active-threats audit
                // already explicitly budgeted them for the deck's
                // actual meta).
                const _techGate = card._cardFunctionTier === 'TECH' ? 50 : 40;
                const _isChosenCounter = card._techCounterMaxCount != null;
                if (_isChosenCounter ? card.consistencyScore >= 25 : card.consistencyScore >= _techGate) {
                    const exactAvg = card.avgCountWhenUsed || card._recommendedCount || 0;
                    // Round to match Stage 1 — see the rationale above.
                    let addCount = Math.round(exactAvg);
                    card._lrmRemainder = exactAvg - addCount;
                    const isChosenCounter = card._techCounterMaxCount != null;
                    if (addCount < 1) {
                        // Tech-chosen counters with floor=0 (avg < 1) STILL
                        // make it in at 1 copy — they're explicitly
                        // budgeted by the active-threats audit. Everything
                        // else with avg < 1 is a tech sprinkle and gets
                        // skipped (LRM may still pick it up by remainder).
                        if (!isChosenCounter) return;
                        addCount = 1;
                    }
                    if (isChosenCounter) {
                        addCount = Math.min(addCount, card._techCounterMaxCount);
                    }
                    if (addCount >= 1) {
                        const legalMax = card._legalMax || getLegalMaxCopies(card.card_name, card);
                        if (!isBasicEnergyCardEntry(card)) addCount = Math.min(addCount, legalMax);
                        pushCard(card, addCount, '[Consistency][Stage2-Extended]');
                    }
                }
            });

            // ==========================================
            // 3.5 LARGEST-REMAINDER-METHOD REDISTRIBUTION
            // Stage 1+2 round each card's avg. The signed remainder
            // (avg − round(avg)) is positive when the card was rounded
            // down (deserves a +1 bump) and negative when rounded up
            // (overshoot, trim candidate). The forward LRM bumps when
            // the deck is below 60; the reverse LRM (3.5b) trims when
            // above. Together they bring the deck to exactly 60 while
            // honouring avg as closely as possible.
            // ==========================================
            if (currentTotal < 60) {
                const added = _redistributeByLargestRemainder(consistencyDeck, currentTotal, 60, {
                    getLegalMax: getLegalMaxCopies,
                    isBasicEnergy: isBasicEnergyCardEntry,
                    log: (card, entry) => devLog(`[Consistency][LRM] +1x ${card.card_name} (rem=${(card._lrmRemainder || 0).toFixed(2)}, count=${entry.count})`),
                });
                currentTotal += added;
                if (added > 0) devLog(`[Consistency][LRM] Redistributed ${added} slot(s) -- Total: ${currentTotal}/60`);
            } else if (currentTotal > 60) {
                const trimmed = _trimByReverseLrm(consistencyDeck, currentTotal, 60, {
                    log: (card, entry) => devLog(`[Consistency][LRM-Reverse] -1x ${card.card_name} (rem=${(card._lrmRemainder || 0).toFixed(2)}, count→${entry.count})`),
                });
                currentTotal -= trimmed;
                if (trimmed > 0) devLog(`[Consistency][LRM-Reverse] Trimmed ${trimmed} slot(s) -- Total: ${currentTotal}/60`);
            }

            // ==========================================
            // 3.6 BIDIRECTIONAL LRM SWAP — even when the deck is at 60,
            // we may have TECH-tier 1-of cards (Black Belt's Training,
            // damage-buff supporters) holding slots while CORE cards
            // (Poké Pad, Riolu) have positive un-bumped remainders.
            // Swap a TECH demotion for a CORE bump if it improves the
            // consistency-by-remainder math. Pure improvement: never
            // changes deck total, only re-routes slots from match-up
            // tech to structural consistency.
            // ==========================================
            const _swaps = _bidirectionalLrmSwap(consistencyDeck, {
                getLegalMax: getLegalMaxCopies,
                isBasicEnergy: isBasicEnergyCardEntry,
                log: (info) => devLog(`[Consistency][LRM-Swap] ${info.tech} -1 → ${info.core} +1 (techRem=${info.techRem.toFixed(2)}, coreRem=${info.coreRem.toFixed(2)})`),
            });
            if (_swaps > 0) devLog(`[Consistency][LRM-Swap] ${_swaps} TECH→CORE swap(s) applied`);

            // ==========================================
            // 4. FALLBACK: Basis-Energien auffüllen
            // ==========================================
            if (currentTotal < 60) {
                const topBasicEnergy = deckCards.filter(c => isBasicEnergyCardEntry(c)).sort((a, b) => b.sharePercent - a.sharePercent)[0];
                if (topBasicEnergy) {
                    const spaceLeft = 60 - currentTotal;
                    const existingEntry = consistencyDeck.find(e => e.card.card_name === topBasicEnergy.card_name);
                    if (existingEntry) {
                        existingEntry.count += spaceLeft;
                        currentTotal += spaceLeft;
                        devLog(`[Consistency][Fallback-Energy] + ${spaceLeft}x ${topBasicEnergy.card_name} (merged) -- Total: ${currentTotal}/60`);
                    } else {
                        pushCard(topBasicEnergy, spaceLeft, '[Consistency][Fallback-Energy]');
                    }
                }
            }

            // ==========================================
            // 5. ACE-SPEC-AWARE ENERGY FLOOR — final safety net.
            // The doctrine reference says modern decks run 7–11 energies,
            // but the EXACT target inside that window depends on the
            // ACE-SPEC choice (Cynthia + Neo Upper = 8 with Neo Upper
            // counted; Cynthia + Unfair Stamp = 8 raw fighting). When
            // Stage 1+2+LRM+swap+fallback ends up below the conditional
            // target — typically because non-energy cards over-allocated
            // and squeezed out an energy slot — this pass demotes the
            // lowest-priority non-energy card (TECH first, then MID with
            // count > 1, never Stage 1) and adds 1 to the highest-
            // remainder energy. Repeats until target met or no demotion
            // candidate remains. No-op when no ACE-SPEC bucket exists.
            // ==========================================
            if (_aceSpecCondResult && _aceSpecCondResult.bucketCount >= 3) {
                const _energyResult = _enforceEnergyFloor(consistencyDeck, _aceSpecCondResult.conditionalAvgs, {
                    getLegalMax: getLegalMaxCopies,
                    isBasicEnergy: isBasicEnergyCardEntry,
                    isEnergyEntry: (e) => isBasicEnergyCardEntry(e && e.card) || /special energy/i.test(String((e && e.card && e.card.type) || '')),
                    log: (info) => devLog(`[Consistency][EnergyFloor] target=${info.target} — ${info.demoted} -1 → ${info.bumped} +1`),
                });
                if (_energyResult.added > 0) {
                    devLog(`[Consistency][EnergyFloor] enforced ${_energyResult.before}→${_energyResult.after}/${_energyResult.target} (added ${_energyResult.added})`);
                } else if (_energyResult.target > 0) {
                    devLog(`[Consistency][EnergyFloor] OK: ${_energyResult.before}/${_energyResult.target} energies`);
                }

                // Energy Ceiling — opposite direction from Floor.
                // Catches cases where LRM accidentally bumped an
                // energy past the conditional target (Cynthia + Neo
                // Upper user-flagged: target 8 cards, build delivered
                // 9). Demotes the most over-allocated energy and
                // re-routes its slot to the highest-remainder
                // non-energy card (CORE first).
                const _ceilingResult = _enforceEnergyCeiling(consistencyDeck, _aceSpecCondResult.conditionalAvgs, {
                    getLegalMax: getLegalMaxCopies,
                    isBasicEnergy: isBasicEnergyCardEntry,
                    isEnergyEntry: (e) => isBasicEnergyCardEntry(e && e.card) || /special energy/i.test(String((e && e.card && e.card.type) || '')),
                    log: (info) => {
                        if (info.type === 'energy_ceiling') {
                            devLog(`[Consistency][EnergyCeiling] target=${info.target} — ${info.demoted} -1 → ${info.bumped} +1`);
                        } else {
                            devLog(`[Consistency][EnergyCeiling] trim ${info.demoted} -1 (no bump target)`);
                        }
                    },
                });
                if (_ceilingResult.removed > 0) {
                    devLog(`[Consistency][EnergyCeiling] enforced ${_ceilingResult.before}→${_ceilingResult.after}/${_ceilingResult.target} (removed ${_ceilingResult.removed})`);
                }
            }

            // ==========================================
            // 6. CARD DEPENDENCY RESOLUTION — final pass.
            // The user-flagged Alakazam Dudunsparce regression had
            // Genesect SFA in the deck (ability "ACE Nullifier" only
            // fires WITH a Pokémon Tool attached) but no Tools in the
            // trainer line. The slot was structurally dead. This pass
            // demotes any non-Stage-1 non-ACE-SPEC card whose hard
            // prerequisites (e.g. needs-tool) aren't met by the rest
            // of the deck, then re-routes the freed slot to the
            // highest-remainder eligible bump candidate (CORE first).
            // ==========================================
            const _depResult = _resolveCardDependencies(consistencyDeck, {
                getLegalMax: getLegalMaxCopies,
                isBasicEnergy: isBasicEnergyCardEntry,
                log: (info) => {
                    if (info.type === 'dep_demote') {
                        devLog(`[Consistency][Dependencies] ${info.card} stranded — missing: ${info.unmet.join(', ')}`);
                    } else if (info.type === 'dep_reroute') {
                        devLog(`[Consistency][Dependencies] reroute slot from ${info.from} → ${info.to}`);
                    }
                },
            });
            if (_depResult.resolved > 0) {
                devLog(`[Consistency][Dependencies] resolved ${_depResult.resolved} stranded card(s)`);
            }

            // Synergy demotion — second post-allocation pass that uses
            // the co-occurrence map (built earlier from onlineRowsRaw)
            // to demote non-CORE / non-ACE-SPEC cards whose required
            // partners didn't make the build. Catches the Mega-Starmie
            // case where Dreepy / Drakloak / Munkidori made the cut
            // without any Dragapult ex (≈ 100 % co-occurrence partner
            // missing → entire sub-line dead in actual play).
            if (_cooccurrenceMap && _cooccurrenceMap.size > 0) {
                const _synResult = _resolveCardSynergyMissing(consistencyDeck, _cooccurrenceMap, {
                    getLegalMax: getLegalMaxCopies,
                    isBasicEnergy: isBasicEnergyCardEntry,
                    log: (info) => {
                        if (info.type === 'synergy_demote') {
                            devLog(`[Consistency][Synergy] ${info.card} stranded — missing partners: ${info.missing.join(', ')}`);
                        } else if (info.type === 'synergy_reroute') {
                            devLog(`[Consistency][Synergy] reroute slot from ${info.from} → ${info.to}`);
                        }
                    },
                });
                if (_synResult.resolved > 0) {
                    devLog(`[Consistency][Synergy] resolved ${_synResult.resolved} synergy-stranded card(s)`);
                }
            }

            // DA-110: Basis-Energien, die im fertigen Deck keine Karte braucht, machen Platz.
            const _ohneBedarf = _energienOhneBedarfErsetzen(consistencyDeck, {
                istBasisEnergie: isBasicEnergyCardEntry,
                istPokemon: (c) => !/energy|trainer|item|tool|stadium|supporter/i.test(String(c.type || c.card_type || 'energy')),
                textVon: (c) => {
                    const k = (window.cardsBySetNumberMap || {})[`${c.set_code}-${c.set_number}`];
                    const bedarfsText = (k && k.card_text) || '';
                    return bedarfsText;
                },
                hoechstens: (c) => isAceSpecCard(c) ? 0 : (c._legalMax || getLegalMaxCopies(c.card_name, c)),
                // Nur Trainer ohne Stadion: ein neues Pokémon braeuchte womoeglich wieder eine Energie oder eine Vorstufe.
                ausPool: deckCards.filter(c => /item|tool|supporter/i.test(String(c.type || c.card_type || ''))),
            });
            window.__lastEnergieOhneBedarf = _ohneBedarf;
            _ohneBedarf.forEach(p => devLog(`[Consistency][Energie] ${p.energie}: keine Karte im Deck braucht sie → ${p.statt || 'frei'}`));

            // Recompute currentTotal after potential swap/floor mutations
            // so the post-build summary log matches the actual deck size.
            currentTotal = consistencyDeck.reduce((s, e) => s + (e.count || 0), 0);

            // ==========================================
            // FINAL FILL — guarantee basic energies land in the deck.
            //
            // Two-mode pad. The Energy-Budget (Stage 0c) + Energy-Floor
            // passes both gate on `_aceSpecCondResult.bucketCount >= 3`.
            // When the archetype has fewer than 3 ACE-SPEC-conditioned
            // buckets (newer archetypes, low-Day-2 events, the user-
            // flagged Turin Slowking sample — 21 decklists but
            // inconsistent ACE-SPEC pattern), both stages get skipped
            // and basic energies never land in the deck.
            //
            // Mode A — currentTotal < 60: push the top-share basic
            //   energy to fill the remaining slots (basic energies
            //   are exempt from the 4-copy limit). Mirrors the older
            //   autoComplete() function's final fallback (~line 4327).
            //
            // Mode B — currentTotal === 60 but ZERO basic energy in
            //   the deck (the more common regression — Stage 1 LRM
            //   rounding pumped trainer/tool counts up to fill all 60
            //   slots before energies got a chance). Demote the
            //   lowest-priority non-essential card (tools / extra
            //   trainer copies that aren't pinned, skeleton-locked,
            //   or ACE-SPEC), swap those slots for the top-share
            //   basic energy. Target count = avgCountWhenUsed of the
            //   energy rounded down, or 4 as a sane minimum if no
            //   avg is present.
            // ==========================================
            const _deckHasBasicEnergy = consistencyDeck.some(e => isBasicEnergyCardEntry(e.card));
            const _basicEnergyPool = deckCards
                .filter(c => isBasicEnergyCardEntry(c))
                .sort((a, b) => (b.sharePercent || 0) - (a.sharePercent || 0));
            const _topBasic = _basicEnergyPool[0];

            if (currentTotal < 60 && _topBasic) {
                const shortfall = 60 - currentTotal;
                const existing = consistencyDeck.find(e =>
                    String(e.card.card_name || '').toLowerCase() ===
                    String(_topBasic.card_name || '').toLowerCase()
                );
                if (existing) {
                    existing.count += shortfall;
                } else {
                    consistencyDeck.push({ card: _topBasic, count: shortfall });
                }
                currentTotal += shortfall;
                devLog(`[autoCompleteConsistency][FinalFill][ModeA] padded ${shortfall}x ${_topBasic.card_name} (share ${(_topBasic.sharePercent || 0).toFixed(1)} %) to reach 60`);
            } else if (currentTotal === 60 && !_deckHasBasicEnergy && _topBasic && (_topBasic.sharePercent || 0) >= 50) {
                // Mode B: deck is full but missing required energies.
                // Pool's top basic energy has share ≥ 50 % → the
                // overwhelming majority of decklists run it → not
                // having it is a builder bug, not a meta variant.
                const targetCount = Math.max(4, Math.min(
                    Math.floor(_topBasic.avgCountWhenUsed || 4),
                    10  // sane upper bound for basic energy in a 60-deck
                ));
                // Demote non-essential cards to free `targetCount` slots.
                // Protect: pinned, skeleton-locked, ACE-SPEC, basic
                // Pokémon below 2 copies (drawing-basic mulligan rule).
                const demoteCandidates = consistencyDeck
                    .filter(e => {
                        const c = e.card;
                        if (e.count <= 0) return false;
                        if (c._isPinned || c._isSkeletonLocked) return false;
                        if (isAceSpecCard(c)) return false;
                        if (isBasicEnergyCardEntry(c)) return false;
                        // Trainer / Tool / Item / Stadium = safe to trim
                        const t = String(c.type || c.card_type || '').toLowerCase();
                        const isTrainerLike = /trainer|item|tool|stadium|supporter/.test(t);
                        return isTrainerLike;
                    })
                    .sort((a, b) => (a.card.sharePercent || 0) - (b.card.sharePercent || 0));

                let freed = 0;
                for (const entry of demoteCandidates) {
                    if (freed >= targetCount) break;
                    const need = targetCount - freed;
                    const take = Math.min(entry.count, need);
                    entry.count -= take;
                    freed += take;
                }
                // Drop entries that hit 0
                for (let i = consistencyDeck.length - 1; i >= 0; i--) {
                    if (consistencyDeck[i].count <= 0) consistencyDeck.splice(i, 1);
                }
                if (freed > 0) {
                    consistencyDeck.push({ card: _topBasic, count: freed });
                    devLog(`[autoCompleteConsistency][FinalFill][ModeB] swap-in ${freed}x ${_topBasic.card_name} (share ${(_topBasic.sharePercent || 0).toFixed(1)} %, avg ${(_topBasic.avgCountWhenUsed || 0).toFixed(2)}) — demoted ${freed} non-essential trainer slot(s)`);
                } else {
                    devLog(`[autoCompleteConsistency][FinalFill][ModeB] missing energy ${_topBasic.card_name} but no demote candidates (all slots are pinned / skeleton / ACE-SPEC / Pokémon)`);
                }
                currentTotal = consistencyDeck.reduce((s, e) => s + (e.count || 0), 0);
            } else if (currentTotal < 60 && !_topBasic) {
                devLog(`[autoCompleteConsistency][FinalFill] no basic energy in pool — deck ships at ${currentTotal}/60`);
            }

            devLog(`[autoCompleteConsistency] Deck complete: ${currentTotal}/60`);

            // Altes Deck löschen und neues speichern
            let cardsToAdd = consistencyDeck.map(entry => {
                return { ...entry.card, addCount: entry.count };
            });

            // UI-161: ein Legendary-Stadion steht im Bau als EINE Karte (4 je Name). Gespielt wird es als
            // zwei Haelften, je hoechstens 2 — hier auf beide Nummern verteilen (Summe bleibt gleich).
            if (typeof legendaryHaelftenImDeck === 'function') cardsToAdd = legendaryHaelftenImDeck(cardsToAdd);

            // Keep output deterministic
            cardsToAdd.sort((a, b) => {
                if (b.consistencyScore !== a.consistencyScore) return b.consistencyScore - a.consistencyScore;
                return a.card_name.localeCompare(b.card_name);
            });

            // ──────────────────────────────────────────────────────────
            // Setup-Consistency audit (Pin side-effect detection)
            //
            // Count slots tagged CORE by _classifyCardFunction — the
            // structural search / draw / engine cards that build the
            // board on T1-T2. Threshold of 12 reflects observed healthy
            // archetypes: 4 ball-search items + 4-5 draw supporters +
            // 3-4 engine-pokemon copies typically clears it. Below 12,
            // the deck struggles to set up reliably.
            //
            // We only WARN when:
            //   (a) score is below threshold AND
            //   (b) pins were injected this run.
            // Without pins the low score is just the archetype's nature,
            // not user error — no toast spam. With pins, the toast tells
            // the user which pin(s) likely crowded out the engine.
            //
            // Off-meta pins (cards the user pinned that aren't in the
            // archetype's card pool) are surfaced even when CORE is
            // healthy — those pins were silently dropped this run, so
            // the user needs to know.
            // ──────────────────────────────────────────────────────────
            try {
                const SETUP_THRESHOLD = 12;
                const coreSlots = cardsToAdd
                    .filter(c => c._cardFunctionTier === 'CORE')
                    .reduce((sum, c) => sum + (c.addCount || 0), 0);
                const diag = window.__lastBuildPinDiagnostics || { injected: [], missing: [] };
                const pinsInjected = (diag.injected || []).length;
                const pinsMissing = (diag.missing || []).length;
                window.__lastBuildSetupScore = { coreSlots, threshold: SETUP_THRESHOLD, source };
                devLog(`[Consistency][SetupAudit] CORE slots = ${coreSlots} / threshold ${SETUP_THRESHOLD} · pins injected = ${pinsInjected} · pins missing from data = ${pinsMissing}`);

                if (typeof showToast === 'function') {
                    if (pinsMissing > 0) {
                        // Off-meta pins → tell the user directly, full
                        // names so they can decide whether to re-add manually.
                        const namesList = (diag.missing || []).slice(0, 3).join(', ');
                        const tpl = t('deck.pinMissingWarn')
                            || 'Pinned card(s) not in archetype data: {names}. Re-add manually if you want them.';
                        showToast(tpl.replace('{names}', namesList), 'warning', 5500);
                    }
                    if (coreSlots < SETUP_THRESHOLD && pinsInjected > 0) {
                        const tpl = t('deck.pinSetupWarn')
                            || 'Setup consistency low ({core}/{thr} core slots). Pins may have crowded out search/draw — try unpinning a tech card.';
                        showToast(
                            tpl.replace('{core}', coreSlots).replace('{thr}', SETUP_THRESHOLD),
                            'warning',
                            6500
                        );
                    }
                }
            } catch (e) {
                devLog('[Consistency][SetupAudit] failed:', e);
            }

            // Build confirm summary
            const hasMetaData = metaShareMap.size > 0;
            // hasTimeDecay was computed in the recency block above.
            let algoDesc = 'ACE SPEC → Core (≥75) → Extended (≥25) → Energy Fill';
            if (hasMetaData) algoDesc += ' | +Meta Boost';
            if (hasTimeDecay) algoDesc += ' | +Time-Decay (last 7d full weight, decay to 21d)';
            if (hasLatestMajorAnchor) algoDesc += ` | +Latest Major Anchor (${latestMajorDate})`;
            else if (_majorGateDropped > 0) algoDesc += ` | Major-Anker ruht: letztes Major ist Vorformat (erstes aktuelles Major ab ${(_builderFw && _builderFw.in_person_legal_date) || '—'})`;
            if (techAuditActiveThreats.size > 0) {
                const cats = Array.from(techAuditActiveThreats.keys()).join(', ');
                algoDesc += ` | +Tech Audit (active: ${cats})`;
            }

            let summary = `MAX CONSISTENCY Deck (${currentTotal} ${t('deck.cards')}):\n`;
            summary += `Algorithm: ${algoDesc}\n\n`;
            cardsToAdd.forEach(c => {
                let line = `${c.addCount}x ${c.card_name} (${c.sharePercent.toFixed(0)}%`;
                if (c._metaShare > 0) line += ` | meta:${c._metaShare.toFixed(0)}%`;
                const shift = c._weightedShareShift || 0;
                if (Math.abs(shift) > 5) {
                    const arrow = shift > 0 ? '↑' : '↓';
                    line += ` ${arrow}${Math.abs(Math.round(shift))}%`;
                }
                if (c._latestMajorAnchored) line += ' ✓Major';
                if (c._techCounterFor && c._techCounterFor.length) {
                    line += ` ⚔counters:${c._techCounterFor.join(',')}`;
                }
                line += ` → ${c.consistencyScore.toFixed(0)})`;
                summary += line + '\n';
            });
            devLog('[autoCompleteConsistency] Summary:', summary);

            // Persist a structured build report so the deck-toolbar's
            // "ⓘ Build Info" icon (renderConsistencyBuildInfo below) can
            // explain the build retrospectively. Keyed by source so each
            // tab (cityLeague / currentMeta / pastMeta) keeps its own
            // last-build state.
            window.lastConsistencyBuild = window.lastConsistencyBuild || {};
            window.lastConsistencyBuild[source] = {
                source,
                archetype: currentArchetype || '',
                generated_at: new Date().toISOString(),
                deck_size: currentTotal,
                algo_desc: algoDesc,
                /* B1 (07.09.2026): die Legacy-Stufen rechnen 0-120 mit
                   Zu- und Abschlaegen, nicht 0-100 wie der Y.2-Pfad.
                   Beide Berichte sagen es jetzt ausdruecklich, statt dass
                   der Kasten es aus `layers.phase_y2` erraten muss. */
                score_scale: 'legacy_punkte',
                layers: {
                    meta_boost: hasMetaData,
                    time_decay: hasTimeDecay,
                    time_decay_major_tournaments: majorAgg ? majorAgg.tournamentCount : 0,
                    time_decay_online_tournaments: onlineAgg ? onlineAgg.tournamentCount : 0,
                    latest_major_anchor: !!hasLatestMajorAnchor,
                    latest_major_date: hasLatestMajorAnchor ? (latestMajorDate || '') : '',
                    // Derived from per-card flags — works whether Stage 3
                    // (PR #46 tech-audit) is merged or not. When Stage 3
                    // isn't present, no card carries _techCounterFor and
                    // the deduped list is empty.
                    tech_audit_active_categories: Array.from(new Set(
                        cardsToAdd.flatMap(c => Array.isArray(c._techCounterFor) ? c._techCounterFor : [])
                    )),
                },
                cards: cardsToAdd.map(c => ({
                    addCount: c.addCount,
                    card_name: c.card_name,
                    set_code: c.set_code || '',
                    set_number: c.set_number || '',
                    share_percent: Math.round(c.sharePercent || 0),
                    avg_count: c.avgCountWhenUsed || 0,
                    consistency_score: Math.round(c.consistencyScore || 0),
                    meta_share: c._metaShare || 0,
                    weighted_share: (c._weightedShare != null) ? Math.round(c._weightedShare) : null,
                    weighted_share_shift: Math.round(c._weightedShareShift || 0),
                    latest_major_anchored: !!c._latestMajorAnchored,
                    latest_major_absent: !!c._latestMajorAbsent,
                    tech_counter_for: Array.isArray(c._techCounterFor) ? c._techCounterFor.slice() : [],
                    // ACE-SPEC-conditional avg-count override (badge in modal).
                    // null when no override was applied; populated with the
                    // base→conditional shift (e.g. "4.55 → 4.07") otherwise.
                    ace_spec_conditional_shift: Number.isFinite(c._aceSpecConditionalShift)
                        ? Math.round(c._aceSpecConditionalShift * 100) / 100
                        : null,
                    ace_spec_conditional_base: Number.isFinite(c._aceSpecConditionalBaseAvg)
                        ? Math.round(c._aceSpecConditionalBaseAvg * 100) / 100
                        : null,
                    ace_spec_conditional_avg: Number.isFinite(c._aceSpecConditionalAvg)
                        ? Math.round(c._aceSpecConditionalAvg * 100) / 100
                        : null,
                    card_function: c._cardFunction || null,
                    card_function_tier: c._cardFunctionTier || null,
                })),
                // Doctrine-driven audit: energy economy 7–11, Stadium bump
                // for colorless engines, Mega-ex prize math, opening-hand
                // probability, ACE-SPEC prize-back-up. Computed once at
                // build time so the modal can render without recomputing.
                /* B5: der abgelehnte Y.2-Pfad steht im Bericht, nicht nur
                   in der Konsole. Ganz vorn, weil er die Grundlage des
                   ganzen Baus betrifft und nicht eine einzelne Regel. */
                mindestzahl_verfehlt: _mindestzahlVerfehlt || null,
                quality_audit: (function () {
                    const _qa = _buildQualityAudit(consistencyDeck);
                    const _b  = _duenneBasisBefund(_mindestzahlVerfehlt);
                    if (_b) _qa.findings = [_b].concat(_qa.findings || []);
                    return _qa;
                })(),
                // ACE-SPEC pick reasoning — chosen card + top alternatives
                // with their Major-tournament shares + the blend weight
                // applied at pick time. Lets the Why?-modal explain why
                // (e.g.) Secret Box won over Maximum Belt despite Maximum
                // Belt's higher cross-tournament Online aggregate.
                ace_spec_pick: _aceSpecPickReport,
            };

            {
                // ──────────────────────────────────────────────────────
                // Phase-6 PR1 — Display ≡ Allocation Source (AC5).
                //
                // Persist the FINAL avgCountWhenUsed (= the value
                // Math.round actually used to pick each card's count)
                // into a side-channel Map keyed by lower-case card name.
                // The card-tile renderer in app-current-meta-analysis.js
                // reads this map to show the EFFECTIVE avg (e.g. 1.92
                // for Wally's when Maximum-Belt-ACE-conditional fired)
                // instead of the naïve combined Online+Major avg (1.26)
                // that the data merge baked into `average_count`.
                //
                // Without this, the user sees "Ø 1.26x" but the algo
                // picks 2 copies (= Math.round(1.92)), which looks
                // mathematically wrong even though it's actually
                // BETTER data driving the choice.
                //
                // Map shape: window.__effectiveAvgMap[source][cardLower]
                //   = { effective, baseline, overrideReason }
                window.__effectiveAvgMap = window.__effectiveAvgMap || {};
                window.__effectiveAvgMap[source] = {};
                cardsToAdd.forEach(card => {
                    const key = (card.card_name || '').trim().toLowerCase();
                    if (!key) return;
                    const eff = Number.isFinite(card.avgCountWhenUsed) ? card.avgCountWhenUsed : null;
                    if (eff == null) return;
                    const baseline = Number.isFinite(card._aceSpecConditionalBaseAvg)
                        ? card._aceSpecConditionalBaseAvg
                        : (Number.isFinite(card._onlineAvg) ? card._onlineAvg : null);
                    let reason = null;
                    if (Number.isFinite(card._aceSpecConditionalAvg)) reason = 'ACE-SPEC';
                    else if (Number.isFinite(card._majorBlendedAvg))  reason = 'Major-blend';
                    window.__effectiveAvgMap[source][key] = {
                        effective: eff,
                        baseline: baseline,
                        overrideReason: reason,
                    };
                });
                devLog(`[Consistency][EffectiveAvg] Persisted ${Object.keys(window.__effectiveAvgMap[source]).length} card avgs for source=${source}`);

                cardsToAdd.forEach(card => {
                    const cardName = fixCardNameEncoding((card.card_name || '').toString().trim());
                    if (!cardName) return;
                    const originalSetCode = card.set_code || '';
                    const originalSetNumber = card.set_number || '';
                    // UI-161: die Druckwahl geht ueber den Namen und wuerde beide Legendary-Haelften auf
                    // EINE Nummer legen — fuer sie gilt die Nummer aus der Verteilung.
                    const istHaelfte = typeof istLegendaryStadion === 'function'
                        && istLegendaryStadion(originalSetCode, originalSetNumber);
                    const preferredVersion = istHaelfte ? null
                        : getPreferredVersionForCard(cardName, originalSetCode, originalSetNumber);
                    let setCode, setNumber;
                    if (preferredVersion) {
                        setCode = preferredVersion.set;
                        setNumber = preferredVersion.number;
                    } else {
                        setCode = originalSetCode;
                        setNumber = originalSetNumber;
                    }
                    // FE-119: Namensgruppe auf die gespielten Karten verteilen
                    const _teile = druckeAufteilen(card, card.addCount);
                    if (_teile.length > 1) {
                        _teile.forEach(t => {
                            let s2 = t.card.set_code || '', n2 = t.card.set_number || '';
                            const p2 = getPreferredVersionForCard(cardName, s2, n2);
                            if (p2) { s2 = p2.set; n2 = p2.number; }
                            for (let i = 0; i < t.n; i++) addCardToDeckBatch(source, cardName, s2, n2);
                        });
                        return;
                    }
                    for (let i = 0; i < card.addCount; i++) {
                        addCardToDeckBatch(source, cardName, setCode, setNumber);
                    }
                });

                const normalizedTotal = normalizeGeneratedDeckTo60(source, cardsToAdd, deckCards);
                devLog(`[autoCompleteConsistency] Final normalized deck size: ${normalizedTotal}`);

                devLog('[autoCompleteConsistency] Consistency deck completed with rarity mode:', globalRarityPreference);

                if (source === 'cityLeague') {
                    saveCityLeagueDeck();
                } else if (source === 'currentMeta') {
                    saveCurrentMetaDeck();
                } else if (source === 'pastMeta') {
                    savePastMetaDeck();
                }

                // Swap-candidate bench — OWN try/catch, placed after apply +
                // save: the function-wide catch sits before those, so a bench
                // exception anywhere earlier would leave the deck cleared and
                // never repopulated. Diff via consistencyDeck's direct card
                // REFERENCES (cardsToAdd holds spread copies — a reference
                // diff against those would put the whole deck on the bench).
                try {
                    const _benchDeckSet = new Set(consistencyDeck.map(e => e && e.card).filter(Boolean));
                    const _benchRaw = deckCards
                        .filter(c => c && !_benchDeckSet.has(c) && !isBasicEnergyCardEntry(c))
                        .map(c => ({
                            name: fixCardNameEncoding(String(c.card_name || '').trim()),
                            set: c.set_code || '',
                            number: c.set_number || '',
                            usagePct: c.sharePercent || 0,
                            avgCount: c.avgCountWhenUsed || 0,
                            isAceSpec: typeof window.isAceSpec === 'function'
                                ? !!window.isAceSpec(String(c.card_name || '')) : false,
                            type: c.type || '',
                        }));
                    const _benchMore = consistencyDeck
                        .filter(e => e && e.card && !isBasicEnergyCardEntry(e.card))
                        .map(e => ({
                            name: fixCardNameEncoding(String(e.card.card_name || '').trim()),
                            inDeck: e.count || 0,
                            avgCount: e.card.avgCountWhenUsed || 0,
                        }));
                    _finalizeDeckBench(source, _benchRaw, _benchMore);
                } catch (benchErr) {
                    console.warn('[Consistency][Bench] failed (deck unaffected):', benchErr);
                }

                // Snapshot the freshly generated deck. Vanilla builds
                // (no anti-tech target, no tech slots filled) write to
                // `lastVanillaDeck`. Tech builds (anti-tech target set
                // OR tech-slots filled) ALSO write to `lastTechDeck` so
                // the Tech-vs-Normal compare panel at the page bottom
                // can diff the two snapshots. The vanilla bucket isn't
                // overwritten by tech builds — that would erase the
                // baseline the user just built against.
                try {
                    const generatedDeck =
                        source === 'cityLeague' ? window.cityLeagueDeck :
                        source === 'currentMeta' ? window.currentMetaDeck :
                        window.pastMetaDeck;
                    if (generatedDeck) {
                        const baseline = {};
                        Object.entries(generatedDeck).forEach(([key, count]) => {
                            if ((count || 0) <= 0) return;
                            const m = String(key).match(/^(.+?)\s*\(/);
                            const baseName = (m ? m[1] : key).trim();
                            if (!baseName) return;
                            baseline[baseName] = (baseline[baseName] || 0) + count;
                        });
                        baseline.__archetype = currentArchetype || null;
                        baseline.__capturedAt = Date.now();
                        // Per-card consistency score isn't on the deck
                        // map itself, but we have the latest scored
                        // pool in `consistencyDeck` from the build pass
                        // above. Sum its consistencyScore × count for a
                        // total-deck score the compare panel can show.
                        try {
                            const _scoreLookup = new Map();
                            if (Array.isArray(consistencyDeck)) {
                                consistencyDeck.forEach(entry => {
                                    if (!entry || !entry.card) return;
                                    const nm = String(entry.card.card_name || '').trim();
                                    if (!nm) return;
                                    _scoreLookup.set(nm.toLowerCase(), Number(entry.card.consistencyScore) || 0);
                                });
                            }
                            let totalScore = 0;
                            Object.entries(baseline).forEach(([nm, count]) => {
                                if (nm.startsWith('__')) return;
                                const s = _scoreLookup.get(String(nm).toLowerCase()) || 0;
                                totalScore += s * (Number(count) || 0);
                            });
                            baseline.__totalConsistencyScore = totalScore;
                        } catch (_) { /* swallow — score is optional */ }

                        const _wasTechBuild = !!_antiTechTarget || (_techSlotNames && _techSlotNames.length > 0);
                        baseline.__wasTechBuild = _wasTechBuild;
                        baseline.__antiTechTarget = _antiTechTarget || null;

                        if (_wasTechBuild) {
                            if (!window.lastTechDeck) window.lastTechDeck = {};
                            window.lastTechDeck[source] = baseline;
                        } else {
                            if (!window.lastVanillaDeck) window.lastVanillaDeck = {};
                            window.lastVanillaDeck[source] = baseline;
                        }

                        if (source === 'currentMeta' && typeof window.refreshUserVsVanillaPanel === 'function') {
                            window.refreshUserVsVanillaPanel();
                        }
                        if (typeof window.refreshTechVsNormalPanel === 'function') {
                            window.refreshTechVsNormalPanel(source);
                        }
                    }
                } catch (e) { devLog('[autoCompleteConsistency] vanilla snapshot failed:', e); }

                /* Direkt statt ueber rAF — derselbe Befund wie im
                   Y.2-Pfad oben (07.09.2026, QA-A F3.28/F4.51): der
                   Zaehler ist die einzige Schrift, die "Dein Deck"
                   einblendet, und wenn der Frame ausbleibt, bleibt das
                   fertige Deck unsichtbar. Die Entprellung gehoert zu
                   +/--Folgen, nicht zum Abschluss eines Baus. */
                if (typeof updateDeckDisplay === 'function') updateDeckDisplay(source);
                else scheduleDeckDisplayUpdate(source);
                if (typeof resetDeckRarityToggle === 'function') resetDeckRarityToggle(source);

                // Build-vs auto-fill: when the user opened the anti-tech
                // modal and picked a target, surface the TechAudit picks
                // in the Tech-Slot UI so they can see + tweak. We rebuild
                // techSlots[source] from the picked counters across all
                // active threat categories. Caps at TECH_SLOTS_MAX so a
                // heavy aggression with many threats doesn't overflow.
                if (_antiTechTarget && typeof techAuditCategoryBudget !== 'undefined' && techAuditCategoryBudget && techAuditCategoryBudget.forEach) {
                    try {
                        const _names = [];
                        const _seen = new Set();
                        techAuditCategoryBudget.forEach((budget) => {
                            if (!budget || !Array.isArray(budget.picked)) return;
                            budget.picked.forEach(p => {
                                const nm = p && p.name ? String(p.name).trim() : '';
                                if (!nm || _seen.has(nm.toLowerCase())) return;
                                _seen.add(nm.toLowerCase());
                                _names.push(nm);
                            });
                        });
                        if (_names.length > 0 && typeof window.techSlotsFromArray === 'function') {
                            const cap = (typeof TECH_SLOTS_MAX === 'number' ? TECH_SLOTS_MAX : 10);
                            window.techSlotsFromArray(source, _names.slice(0, cap));
                            if (typeof renderTechSlotsUI === 'function') renderTechSlotsUI(source);
                            try {
                                if (source === 'cityLeague' && typeof saveCityLeagueDeck === 'function') saveCityLeagueDeck();
                                else if (source === 'currentMeta' && typeof saveCurrentMetaDeck === 'function') saveCurrentMetaDeck();
                                else if (source === 'pastMeta' && typeof savePastMetaDeck === 'function') savePastMetaDeck();
                            } catch (_) { /* swallow */ }
                        }
                    } catch (e) { devLog('[autoCompleteConsistency] tech-slot autofill failed:', e); }
                }

                if (normalizedTotal >= 60) {
                    let successMsg = t('deck.consistencySuccess');
                    if (_antiTechTarget) {
                        const pickedCats = Array.from(techAuditCategoryBudget.entries())
                            .filter(([, b]) => b.picked && b.picked.length > 0)
                            .map(([cat]) => cat);
                        if (pickedCats.length > 0) {
                            successMsg = (t('antiTech.successWithCats') || 'Anti-tech build vs {target} ready. Counters loaded for: {cats}.')
                                .replace('{target}', _antiTechTarget)
                                .replace('{cats}', pickedCats.join(', '));
                        } else {
                            successMsg = (t('antiTech.successNoCats') || 'Anti-tech build vs {target} ready, but no qualifying counter cards were available — baseline TechAudit applied instead.')
                                .replace('{target}', _antiTechTarget);
                        }
                    }
                    if (typeof showDeckShareToast === 'function') {
                        showDeckShareToast(successMsg);
                    } else {
                        showToast(successMsg, 'success');
                    }
                    /* B5: der Erfolgs-Toast allein war die halbe Auskunft.
                       Wer den Warum?-Kasten nie oeffnet, sah bisher nur
                       "fertig" — auch dann, wenn der Bau auf EINER
                       Praesenzliste stand und deshalb gar nicht von dort
                       kommt. Der Befund steht im Kasten (quality_audit)
                       UND hier, weil er die Grundlage betrifft. */
                    const _duennBefund = _duenneBasisBefund(_mindestzahlVerfehlt);
                    if (_duennBefund && typeof showToast === 'function') {
                        showToast(_duennBefund.message + ' ' + _duennBefund.hint, 'warning', 7000);
                    }
                }
            }
            } catch (err) {
                console.error('[autoCompleteConsistency] FAILED:', err);
                if (typeof showToast === 'function') {
                    showToast('Generate fehlgeschlagen: ' + (err && err.message ? err.message : err), 'warning');
                }
            }
        }
        
        // ---------------------------------------------------------------
        // META CARD ANALYSIS (Cross-Archetype Analysis)
        // ---------------------------------------------------------------
        