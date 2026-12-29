// VP-49 (22.12.2026): der Kalendertag, den der Nutzer sieht. toISOString()
// rechnet in UTC, dadurch stand nach Mitternacht der Vortag im Dateinamen.
function heuteOrt(d) {
    const x = d || new Date();
    return x.getFullYear() + '-' + String(x.getMonth() + 1).padStart(2, '0')
        + '-' + String(x.getDate()).padStart(2, '0');
}
window.heuteOrt = heuteOrt;

// --- Bulk expose all utility functions to window (for non-module environments) ---
(function() {
    const utils = [
        'getInternationalPrintsForCard', 'fixMojibake', 'hasMojibake', 'escapeHtmlAttr', 'escapeJsStr',
        'getOtherInternationalPrintOwnedCount',
        'getDisplayCardName', 'getNameWarningHtml', 'getCanonicalDeckKey', 'normalizeDeckEntries',
        'normalizeCardName', 'getSafeCardIdentityName', 'isBasicEnergy', 'isRadiantPokemon',
        'isPrismStarCard', 'getDeckCopiesForCardName', 'getTotalAceSpecCopiesInDeck',
        'getTotalRadiantCopiesInDeck', 'getLegalMaxCopies', 'getOpeningHandProbability',
        'formatAverageValueForUi', 'getAverageValueSuffix', 'setAverageDisplayMode',
        'ensureAverageDisplayToggleUi', 'sanitizeDeckDependencies', 'getStrictBaseCardName',
        'calculateCombinedVariantStats', 'safeParseFloat', 'getPreferredVersionForCard',
        'zahlLokal'
    ];
    utils.forEach(fn => { if (typeof window[fn] !== 'function' && typeof eval(fn) === 'function') window[fn] = eval(fn); });
})();

// ============================================================================
// UI-120 (M3-13): Scrollen respektiert „Bewegung reduzieren“. Ein ausdrueckliches
// behavior:'smooth' im Aufruf schlaegt die CSS-Regel in styles.css — darum fragt
// jeder Aufruf hier nach.
// ============================================================================
function scrollVerhalten() {
    try {
        return (window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches) ? 'auto' : 'smooth';
    } catch (e) { return 'smooth'; }
}
window.scrollVerhalten = scrollVerhalten;

// ============================================================================
// Reusable Debounce Utility
// ============================================================================
function debounce(fn, delay = 300) {
    let timer;
    return function(...args) {
        clearTimeout(timer);
        timer = setTimeout(() => fn.apply(this, args), delay);
    };
}

// ============================================================================
// General-purpose Loading Indicator
// ============================================================================
/**
 * Show a shimmer loading indicator inside a container.
 * @param {string|HTMLElement} containerOrId - Container element or its ID
 * @param {object} [opts] - Options: { lines: 3, message: '' }
 */
function showLoadingIndicator(containerOrId, opts) {
    const el = typeof containerOrId === 'string' ? document.getElementById(containerOrId) : containerOrId;
    if (!el) return;
    const o = Object.assign({ lines: 3, message: '' }, opts);
    el.classList.add('loading-indicator-active');
    const msg = o.message ? '<div class="loading-indicator-msg">' + o.message + '</div>' : '';
    const bars = Array.from({ length: o.lines }, () =>
        '<div class="loading-indicator-bar"></div>'
    ).join('');
    el.innerHTML = '<div class="loading-indicator-wrap">' + msg + bars + '</div>';
}

/**
 * Remove the loading indicator and restore the container.
 * @param {string|HTMLElement} containerOrId
 */
function hideLoadingIndicator(containerOrId) {
    const el = typeof containerOrId === 'string' ? document.getElementById(containerOrId) : containerOrId;
    if (!el) return;
    el.classList.remove('loading-indicator-active');
}

// ============================================================================
// Unified Empty State Component
// ============================================================================
/**
 * Return HTML for a beautiful "empty state" box (Professor Oak style).
 * @param {object} opts - { title, description, buttonText, buttonOnclick, icon }
 *   icon: 'professor' (default) | 'pokeball' | 'cards'
 */
function getEmptyStateBoxHtml(opts) {
    const o = Object.assign({ title: '', description: '', buttonText: '', buttonOnclick: '', icon: 'professor' }, opts);
    const icons = {
        professor: '<svg class="empty-state-icon" viewBox="0 0 100 100" fill="none" xmlns="http://www.w3.org/2000/svg">'
            + '<circle cx="50" cy="50" r="48" fill="#eef2ff" stroke="#3B4CCA" stroke-width="2"/>'
            + '<circle cx="50" cy="36" r="16" fill="#3B4CCA" opacity=".15"/>'
            + '<circle cx="50" cy="36" r="12" fill="#fff"/>'
            + '<circle cx="46" cy="34" r="2" fill="#1a1a2e"/><circle cx="54" cy="34" r="2" fill="#1a1a2e"/>'
            + '<path d="M45 40 Q50 44 55 40" stroke="#1a1a2e" stroke-width="1.5" fill="none" stroke-linecap="round"/>'
            + '<rect x="40" y="22" rx="2" width="20" height="6" fill="#8B8B8B" opacity=".35"/>'
            + '<path d="M32 56 C32 52 40 48 50 48 C60 48 68 52 68 56 L68 70 Q50 74 32 70Z" fill="#3B4CCA" opacity=".18"/>'
            + '<text x="50" y="88" text-anchor="middle" font-size="11" font-weight="800" fill="#3B4CCA">Prof. Oak</text>'
            + '</svg>',
        pokeball: '<svg class="empty-state-icon" viewBox="0 0 100 100" xmlns="http://www.w3.org/2000/svg">'
            + '<circle cx="50" cy="50" r="46" fill="#fff" stroke="#1a1a2e" stroke-width="3"/>'
            + '<path d="M4 50 H96" stroke="#1a1a2e" stroke-width="3"/>'
            + '<path d="M4 50 A46 46 0 0 0 96 50" fill="#E3350D"/>'
            + '<circle cx="50" cy="50" r="12" fill="#fff" stroke="#1a1a2e" stroke-width="3"/>'
            + '<circle cx="50" cy="50" r="6" fill="#1a1a2e"/>'
            + '</svg>',
        cards: '<svg class="empty-state-icon" viewBox="0 0 100 100" xmlns="http://www.w3.org/2000/svg">'
            + '<rect x="18" y="12" width="44" height="62" rx="6" fill="#eef2ff" stroke="#3B4CCA" stroke-width="2" transform="rotate(-8 40 43)"/>'
            + '<rect x="30" y="18" width="44" height="62" rx="6" fill="#fff" stroke="#3B4CCA" stroke-width="2" transform="rotate(4 52 49)"/>'
            + '<rect x="40" y="36" width="20" height="3" rx="1.5" fill="#3B4CCA" opacity=".3"/>'
            + '<rect x="40" y="42" width="14" height="3" rx="1.5" fill="#3B4CCA" opacity=".2"/>'
            + '<text x="50" y="92" text-anchor="middle" font-size="10" font-weight="700" fill="#6b7280">No Data</text>'
            + '</svg>',
    };
    const svg = icons[o.icon] || icons.professor;
    let html = '<div class="empty-state-box">' + svg;
    if (o.title) html += '<div class="empty-state-title">' + o.title + '</div>';
    if (o.description) html += '<div class="empty-state-desc">' + o.description + '</div>';
    if (o.buttonText) html += '<button class="empty-state-btn" onclick="' + (o.buttonOnclick || '') + '">' + o.buttonText + '</button>';
    html += '</div>';
    return html;
}

// ============================================================================
// Skeleton Table Loader
// ============================================================================
/**
 * Return HTML for a skeleton table placeholder.
 * @param {number} rows - Number of placeholder rows (default 5).
 * @param {number} cols - Number of columns (default 5).
 * @param {boolean} withImage - Show an image skeleton in the first column.
 */
function getTableSkeletonHtml(rows, cols, withImage) {
    rows = rows || 5;
    cols = cols || 5;
    let html = '<div class="skeleton-table" aria-hidden="true">';
    for (let r = 0; r < rows; r++) {
        html += '<div class="skeleton-table-row">';
        if (withImage) html += '<div class="skeleton-cell skeleton-cell--img"></div>';
        for (let c = 0; c < cols; c++) {
            const cls = c === 0 ? ' skeleton-cell--wide' : (c === cols - 1 ? ' skeleton-cell--narrow' : '');
            html += '<div class="skeleton-cell' + cls + '"></div>';
        }
        html += '</div>';
    }
    html += '</div>';
    return html;
}

/**
 * Show a skeleton table inside a container while data loads.
 * @param {string|HTMLElement} containerOrId
 * @param {object} [opts] - { rows, cols, withImage }
 */
function showTableSkeleton(containerOrId, opts) {
    const el = typeof containerOrId === 'string' ? document.getElementById(containerOrId) : containerOrId;
    if (!el) return;
    const o = Object.assign({ rows: 5, cols: 5, withImage: true }, opts);
    el.innerHTML = getTableSkeletonHtml(o.rows, o.cols, o.withImage);
}

// app-utils.js — extracted from app.js
// Part of Hausi's Pokemon TCG Analysis

        const INTL_PRINTS_CACHE_MAX = 500;

        function _intlCacheSet(key, value) {
            if (internationalPrintsCache.size >= INTL_PRINTS_CACHE_MAX) internationalPrintsCache.clear();
            internationalPrintsCache.set(key, value);
        }

        // Get international prints for a specific card (set + number)
        /* FE-123 (Hausi 19.12.2026: „alle Boxen aktualisieren“ nach 5 Minuten erst bei 11 von 87):
           Object.keys() (und auch for-in) über die ganze Kartendatenbank kostet je Aufruf ~0,5 ms
           und lief seit FE-118 für JEDE Turnierzeile. Einmal gefüllt, wird dasselbe Objekt gemerkt. */
        let _kartenIndexGeprueft = null;
        function kartenIndexGeladen() {
            const m = cardsBySetNumberMap;
            if (!m) return false;
            if (m === _kartenIndexGeprueft) return true;   // dasselbe gefüllte Objekt: nicht neu zählen
            if (Object.keys(m).length === 0) return false;
            _kartenIndexGeprueft = m;
            return true;
        }
        window.kartenIndexGeladen = kartenIndexGeladen;
        function getInternationalPrintsForCard(set, number) {
            if (!kartenIndexGeladen()) {
                debugVersionSelectionLog('[getInternationalPrintsForCard] Index not loaded yet');
                return [];
            }

            const normalizedSet = normalizeSetCode(set);
            const normalizedNumber = normalizeCardNumber(number);
            if (!normalizedSet || !normalizedNumber) {
                return [];
            }

            const cacheKey = `${normalizedSet}-${normalizedNumber}`;
            if (internationalPrintsCache.has(cacheKey)) {
                return internationalPrintsCache.get(cacheKey);
            }
            
            const baseCard = getIndexedCardBySetNumber(normalizedSet, normalizedNumber);
            
            if (!baseCard) {
                _intlCacheSet(cacheKey, []);
                debugVersionSelectionLog(`[getInternationalPrintsForCard] Card not found: ${normalizedSet} ${normalizedNumber}`);
                return [];
            }
            
            if (!baseCard.international_prints) {
                const result = [baseCard];
                _intlCacheSet(cacheKey, result);
                debugVersionSelectionLog(`[getInternationalPrintsForCard] No international prints for ${normalizedSet} ${normalizedNumber}, returning base card only`);
                return result;
            }
            
            // Parse "ASC-112,MEG-76,MEP-10" -> [{set: "ASC", number: "112"}, ...]
            const printRefs = baseCard.international_prints.split(',').map(p => {
                const [s, n] = p.trim().split('-');
                return {set: s, number: n};
            });

            // Fast lookup for all international prints using index + de-duplicate by set-number.
            const uniqueCards = new Map();
            const addRef = (ref) => {
                const key = `${ref.set}-${ref.number}`;
                const candidate = cardsBySetNumberMap[key];
                if (!candidate) return;

                const uniqueKey = `${String(candidate.set || ref.set).toUpperCase()}-${String(candidate.number || ref.number).trim()}`;
                const existing = uniqueCards.get(uniqueKey);

                // Prefer entries with valid image and non-mojibake names.
                if (!existing) {
                    uniqueCards.set(uniqueKey, candidate);
                    return;
                }

                const existingScore = (existing.image_url ? 2 : 0) + (hasMojibake(existing.name || existing.name_en || '') ? 0 : 1);
                const candidateScore = (candidate.image_url ? 2 : 0) + (hasMojibake(candidate.name || candidate.name_en || '') ? 0 : 1);
                if (candidateScore > existingScore) {
                    uniqueCards.set(uniqueKey, candidate);
                }
            };

            printRefs.forEach(addRef);

            // Transitive closure: also check OTHER cards with the same name
            // whose international_prints overlap with the current set.
            // This catches cases where card B references card A, but A's own
            // international_prints field hasn't been updated to include B
            // (e.g. MEP-33 → ASC-113 group, but ASC-113 doesn't list MEP-33).
            const cardName = (baseCard.name_en || baseCard.name || '').trim();
            const sameNameCards = (cardName && window.cardsByNameMap)
                ? (window.cardsByNameMap[cardName] || [])
                : [];

            let prevSize = 0;
            while (uniqueCards.size > prevSize) {
                prevSize = uniqueCards.size;

                // 1. Expand from cards already collected
                for (const card of Array.from(uniqueCards.values())) {
                    if (!card.international_prints) continue;
                    card.international_prints.split(',').forEach(p => {
                        const [s, n] = p.trim().split('-');
                        if (s && n) addRef({ set: s, number: n });
                    });
                }

                // 2. Pull in same-name cards whose int-prints overlap
                const currentKeys = new Set(uniqueCards.keys());
                for (const candidate of sameNameCards) {
                    const cKey = `${String(candidate.set || '').toUpperCase()}-${String(candidate.number || '').trim()}`;
                    if (currentKeys.has(cKey)) continue; // already collected
                    const cIp = (candidate.international_prints || '').trim();
                    if (!cIp) continue;
                    const cRefs = cIp.split(',').map(p => p.trim());
                    const overlaps = cRefs.some(r => currentKeys.has(r));
                    if (overlaps) {
                        addRef({ set: candidate.set, number: candidate.number });
                        cRefs.forEach(p => {
                            const [s, n] = p.split('-');
                            if (s && n) addRef({ set: s, number: n });
                        });
                    }
                }
            }

            const intPrintCards = Array.from(uniqueCards.values());
            _intlCacheSet(cacheKey, intPrintCards);
            debugVersionSelectionLog(
                `[getInternationalPrintsForCard] Found ${intPrintCards.length} international prints for ${baseCard.name_en || baseCard.name} (${normalizedSet} ${normalizedNumber}):`,
                intPrintCards.map(c => `${c.set} ${c.number} (${c.rarity || 'NO RARITY'})`).join(', ')
            );
            
            return intPrintCards;
        }

        // Count owned copies from other prints strictly within the card's
        // international_prints family (Limitless canonical identity).
        function getOtherInternationalPrintOwnedCount(setCode, setNumber, collectionCounts) {
            const countsMap = collectionCounts instanceof Map ? collectionCounts : window.userCollectionCounts;
            if (!(countsMap instanceof Map) || countsMap.size === 0) return 0;

            const normalizedSet = String(setCode || '').toUpperCase().trim();
            const normalizedNumber = String(setNumber || '').toUpperCase().trim();
            if (!normalizedSet || !normalizedNumber) return 0;

            const intPrints = getInternationalPrintsForCard(normalizedSet, normalizedNumber);
            if (!Array.isArray(intPrints) || intPrints.length === 0) return 0;

            const allowedPrints = new Set(
                intPrints
                    .map(c => `${String(c.set || '').toUpperCase()}-${String(c.number || '').toUpperCase()}`)
                    .filter(Boolean)
            );

            // Never count the currently displayed print as "other print".
            allowedPrints.delete(`${normalizedSet}-${normalizedNumber}`);
            if (allowedPrints.size === 0) return 0;

            let totalOwnedOtherPrints = 0;
            countsMap.forEach((qty, collKey) => {
                const ownedQty = parseInt(qty, 10) || 0;
                if (ownedQty <= 0) return;
                const parts = String(collKey || '').split('|');
                if (parts.length < 3) return;
                const keySet = String(parts[1] || '').toUpperCase();
                const keyNumber = String(parts[2] || '').toUpperCase();
                if (allowedPrints.has(`${keySet}-${keyNumber}`)) {
                    totalOwnedOtherPrints += ownedQty;
                }
            });

            return totalOwnedOtherPrints;
        }

        // Repair common mojibake sequences (UTF-8 bytes interpreted as Latin-1/Windows-1252).
        function fixMojibake(value) {
            if (value === null || value === undefined) return '';
            const text = String(value).trim();
            if (!text) return '';

            // Fast path: only attempt conversion when suspicious byte patterns are present.
            if (!/[ÃÂâ]/.test(text)) {
                return text;
            }

            try {
                const repaired = decodeURIComponent(escape(text));
                if (repaired && repaired !== text) {
                    return repaired;
                }
            } catch (e) {
                // Fallback below
            }

            return text
                .replace(/Ã©/g, 'é')
                .replace(/Ã¨/g, 'è')
                .replace(/Ã¡/g, 'á')
                .replace(/Ã¢/g, 'â')
                .replace(/Ã¤/g, 'ä')
                .replace(/Ã¶/g, 'ö')
                .replace(/Ã¼/g, 'ü')
                .replace(/Ã±/g, 'ñ')
                .replace(/Ã§/g, 'ç')
                .replace(/â€™/g, '’')
                .replace(/â€œ/g, '“')
                .replace(/â€/g, '”')
                .replace(/â€“/g, '–')
                .replace(/â€”/g, '—')
                .replace(/Â/g, '');
        }

        function hasMojibake(value) {
            return /[ÃÂâ]/.test(String(value || ''));
        }

        function escapeHtmlAttr(value) {
            return String(value || '')
                .replace(/&/g, '&amp;')
                .replace(/</g, '&lt;')
                .replace(/>/g, '&gt;')
                .replace(/"/g, '&quot;')
                .replace(/'/g, '&#39;');
        }

        // Global alias so every module can use the same function
        window.escapeHtml = escapeHtmlAttr;
        window.escapeHtmlAttr = escapeHtmlAttr;

        function escapeJsStr(value) {
            return String(value || '')
                .replace(/\\/g, '\\\\')
                .replace(/'/g, "\\'")
                .replace(/"/g, '\\"')
                .replace(/\r/g, '\\r')
                .replace(/\n/g, '\\n');
        }

        const LEGACY_CARD_NAME_ALIASES = Object.freeze({
            'rock fighting energy': 'Rocky Fighting Energy'
        });

        function getLegacyCardNameAlias(name) {
            const raw = fixMojibake(String(name || '')).trim();
            if (!raw) return '';

            const aliasKey = raw
                .replace(/\([^)]*\)/g, '')
                .replace(/\[[^\]]*\]/g, '')
                .replace(/[\u2019\u2018\u201B\u0060\u00B4]/g, "'")
                .replace(/\s+/g, ' ')
                .trim()
                .toLowerCase();

            return LEGACY_CARD_NAME_ALIASES[aliasKey] || '';
        }

        function getDisplayCardName(cardName, setCode = '', cardNumber = '') {
            const repairedInputName = fixMojibake(cardName);
            const canonicalCard = getCanonicalCardRecord(setCode, cardNumber);
            const canonicalName = fixMojibake(canonicalCard?.name_en || canonicalCard?.name || '');
            const aliasedName = getLegacyCardNameAlias(repairedInputName);
            const fallbackCard = aliasedName ? getCardByNameFromIndex(aliasedName) : getCardByNameFromIndex(repairedInputName);
            const fallbackName = fixMojibake(fallbackCard?.name_en || fallbackCard?.name || aliasedName || '');

            // Prefer canonical DB name only when incoming name is clearly mojibake.
            if (canonicalName && /[ÃÂâ]/.test(String(cardName || ''))) {
                return canonicalName;
            }

            if (fallbackName && normalizeCardName(fallbackName) === normalizeCardName(repairedInputName)) {
                return fallbackName;
            }

            return repairedInputName || canonicalName || fallbackName || 'Unknown Card';
        }

        function getNameWarningHtml(rawName, displayName, setCode = '', cardNumber = '') {
            const original = String(rawName || '').trim();
            const display = String(displayName || '').trim();
            const repaired = fixMojibake(original);
            const canonicalCard = getCanonicalCardRecord(setCode, cardNumber);
            const canonicalName = fixMojibake(canonicalCard?.name_en || canonicalCard?.name || '').trim();

            const repairedFromRaw = hasMojibake(original) && repaired && repaired !== original;
            const canonicalMismatch = Boolean(
                canonicalName &&
                display &&
                normalizeCardName(canonicalName) !== normalizeCardName(display)
            );

            if (!repairedFromRaw && !canonicalMismatch) {
                return '';
            }

            const infoParts = [];
            if (repairedFromRaw) {
                infoParts.push(`Name repaired: ${repaired}`);
            }
            if (canonicalMismatch) {
                infoParts.push(`DB canonical: ${canonicalName}`);
            }
            const title = escapeHtmlAttr(infoParts.join(' | '));

            return `<span title="${title}" class="name-warning-icon">!</span>`;
        }

        function getCanonicalDeckKey(cardName, setCode, setNumber) {
            const rawName = String(cardName || '').trim();
            const normalizedSet = String(setCode || '').toUpperCase().trim();
            const normalizedNumber = String(setNumber || '').trim();

            if (normalizedSet && normalizedNumber) {
                const canonicalName = getDisplayCardName(rawName, normalizedSet, normalizedNumber);
                return `${canonicalName} (${normalizedSet} ${normalizedNumber})`;
            }

            return getDisplayCardName(rawName, '', '');
        }

        function normalizeDeckEntries(source) {
            let deck, deckOrderKey;
            if (source === 'cityLeague') {
                deck = window.cityLeagueDeck || {};
                deckOrderKey = 'cityLeagueDeckOrder';
            } else if (source === 'currentMeta') {
                deck = window.currentMetaDeck || {};
                deckOrderKey = 'currentMetaDeckOrder';
            } else if (source === 'pastMeta') {
                deck = window.pastMetaDeck || {};
                deckOrderKey = 'pastMetaDeckOrder';
            } else {
                return false;
            }

            const parseDeckKey = (key) => {
                const match = String(key || '').match(/^(.+?)\s+\(([A-Z0-9-]+)\s+([A-Z0-9-]+)\)$/);
                if (match) {
                    return {
                        name: match[1].trim(),
                        set: match[2].trim(),
                        number: match[3].trim()
                    };
                }
                return { name: String(key || '').trim(), set: '', number: '' };
            };

            const normalizedDeck = {};
            const rawEntries = Object.entries(deck);
            rawEntries.forEach(([key, count]) => {
                const qty = parseInt(count, 10) || 0;
                if (qty <= 0) return;
                const parsed = parseDeckKey(key);
                const canonicalKey = getCanonicalDeckKey(parsed.name, parsed.set, parsed.number);
                normalizedDeck[canonicalKey] = (normalizedDeck[canonicalKey] || 0) + qty;
            });

            const originalKeys = Object.keys(deck).sort();
            const normalizedKeys = Object.keys(normalizedDeck).sort();
            let changed = originalKeys.length !== normalizedKeys.length;
            if (!changed) {
                for (let i = 0; i < normalizedKeys.length; i++) {
                    const key = normalizedKeys[i];
                    if (originalKeys[i] !== key || (deck[key] || 0) !== (normalizedDeck[key] || 0)) {
                        changed = true;
                        break;
                    }
                }
            }

            if (!changed) return false;

            const existingOrder = Array.isArray(window[deckOrderKey]) ? window[deckOrderKey] : [];
            const normalizedOrder = [];
            existingOrder.forEach(oldKey => {
                const parsed = parseDeckKey(oldKey);
                const canonicalKey = getCanonicalDeckKey(parsed.name, parsed.set, parsed.number);
                if (normalizedDeck[canonicalKey] > 0 && !normalizedOrder.includes(canonicalKey)) {
                    normalizedOrder.push(canonicalKey);
                }
            });
            normalizedKeys.forEach(key => {
                if (!normalizedOrder.includes(key)) {
                    normalizedOrder.push(key);
                }
            });

            if (source === 'cityLeague') {
                window.cityLeagueDeck = normalizedDeck;
            } else if (source === 'currentMeta') {
                window.currentMetaDeck = normalizedDeck;
            } else {
                window.pastMetaDeck = normalizedDeck;
            }
            window[deckOrderKey] = normalizedOrder;

            devLog(`[normalizeDeckEntries] ${source}: normalized ${originalKeys.length} -> ${normalizedKeys.length} keys`);
            return true;
        }

        // Normalize card names for matching: lowercase, remove parenthetical suffixes, unify apostrophes
        function normalizeCardName(name) {
            if (!name) return '';
            const cleaned = fixMojibake(name)
                .replace(/\([^)]*\)/g, '')  // remove (Ghetsis), (PAL), etc.
                .replace(/\[[^\]]*\]/g, '') // remove [anything]
                .replace(/[\u2019\u2018\u201B\u0060\u00B4]/g, "'") // unify curly/smart apostrophes
                .replace(/\s+/g, ' ')
                .trim();

            const alias = getLegacyCardNameAlias(cleaned);
            return (alias || cleaned).toLowerCase();
        }

        function getSafeCardIdentityName(name) {
            const raw = fixMojibake(String(name || '')).trim();
            if (!raw) return '';

            // Remove trailing print markers only (e.g. "(SVI 123)", "SVI 123")
            // while preserving gameplay-critical suffixes like ex/V/GX/VMAX.
            const noTrailingPrint = raw
                .replace(/\s*\(([A-Z0-9]{2,6})\s+([A-Z0-9-]{1,8})\)\s*$/i, '')
                // Ohne Klammern nur, was wie ein Druck aussieht: Set in Grossbuchstaben und eine Nummer mit
                // Ziffer (oder ein Buchstabe, BRS R). Vorher schnitt die Regel jedes kurze Wortpaar ab:
                // „Iron Leaves ex" stand als „Iron" im Deck und fehlte beim Kopieren (Hausi 29.12.2026).
                .replace(/\s+[A-Z0-9]{2,6}\s+(?:(?=[A-Z0-9-]*\d)[A-Z0-9-]{1,8}|[A-Z])\s*$/, '')
                .trim();

            return noTrailingPrint || raw;
        }

        // Check if card is a basic energy (Fire, Water, Grass, etc.)
        function isBasicEnergy(cardName) {
            const normalized = normalizeCardName(cardName);
            if (!normalized) return false;

            const basicEnergyNames = [
                'fire energy', 'water energy', 'grass energy', 'lightning energy',
                'psychic energy', 'fighting energy', 'darkness energy', 'metal energy',
                'fairy energy', 'dragon energy', 'colorless energy'
            ];

            if (basicEnergyNames.includes(normalized)) return true;
            if (/^basic\s+energy(?:\s+.*)?$/i.test(normalized)) return true;
            if (/^basic\s+\{[grwlpfdm]\}\s+energy(?:\s+.*)?$/i.test(normalized)) return true;

            // Allow common source suffixes, e.g. "Fighting Energy SVE 22"
            return /^(fire|water|grass|lightning|psychic|fighting|darkness|metal|fairy|dragon|colorless)\s+energy(?:\s+.*)?$/i.test(normalized);
        }

        function isRadiantPokemon(cardName) {
            const normalized = normalizeCardName(cardName);
            return /^radiant\s+/.test(normalized);
        }

        function isPrismStarCard(cardName) {
            const raw = String(cardName || '');
            return raw.includes('◇') || /\bprism\s*star\b/i.test(raw);
        }

        function getDeckCopiesForCardName(deckObj, cardName) {
            const target = getSafeCardIdentityName(cardName);
            if (!target) return 0;

            return Object.entries(deckObj || {}).reduce((sum, [key, count]) => {
                const keyMatch = String(key || '').match(/^(.+?)\s+\([A-Z0-9-]+\s+[A-Z0-9-]+\)$/);
                const keyName = getSafeCardIdentityName(keyMatch ? keyMatch[1] : key);
                if (keyName !== target) return sum;
                return sum + (parseInt(count, 10) || 0);
            }, 0);
        }

        function getTotalAceSpecCopiesInDeck(deckObj) {
            return Object.entries(deckObj || {}).reduce((sum, [key, count]) => {
                const keyMatch = String(key || '').match(/^(.+?)\s+\([A-Z0-9-]+\s+[A-Z0-9-]+\)$/);
                const keyName = keyMatch ? keyMatch[1] : key;
                if (!isAceSpec(keyName)) return sum;
                return sum + (parseInt(count, 10) || 0);
            }, 0);
        }

        function getTotalRadiantCopiesInDeck(deckObj) {
            return Object.entries(deckObj || {}).reduce((sum, [key, count]) => {
                const keyMatch = String(key || '').match(/^(.+?)\s+\([A-Z0-9-]+\s+[A-Z0-9-]+\)$/);
                const keyName = keyMatch ? keyMatch[1] : key;
                if (!isRadiantPokemon(keyName)) return sum;
                return sum + (parseInt(count, 10) || 0);
            }, 0);
        }

        /* UI-160 (Hausi, 05.11.2026): Legendary-Stadien bestehen aus zwei Haelften; man spielt sie nur
           zusammen, also von JEDER Nummer hoechstens 2. Erkannt wird die Haelfte an (Set, Nummer), nie am
           Namen. Die Japan-Daten fuehren die Gesamtmenge nach Namen (bis 4) bei EINER Nummer; je Nummer
           gilt dann die Haelfte. Fuehren die Daten schon je Nummer (max <= 2), bleibt der Wert. */
        const LEGENDARY_STADIEN_NUMMERN = {
            M6: ['71', '72', '73', '74', '75', '76'],
            DLR: ['94', '95', '96', '97', '98', '99']
        };
        function istLegendaryStadion(setCode, setNumber) {
            const liste = LEGENDARY_STADIEN_NUMMERN[String(setCode || '').trim().toUpperCase()];
            return !!liste && liste.indexOf(String(setNumber == null ? '' : setNumber).trim().replace(/^0+(?=\d)/, '')) !== -1;
        }
        function legendaryFaktor(setCode, setNumber, rawMax) {
            return istLegendaryStadion(setCode, setNumber) && Number(rawMax) > 2 ? 0.5 : 1;
        }

        /* UI-161 (Hausi, 06.11.2026): „im Deck taucht die zweite Haelfte nicht auf“. Die Japan-Zeilen
           buchen die ganze Menge eines Legendary-Stadions (bis 4) auf EINE Nummer und die Partnerhaelfte
           fehlt ganz (gemessen 02.11.: in 179 Gruppen nie beide). Hier wird jede solche Zeile beim Laden
           auf das Paar verteilt: die Haelfte der Menge auf die eigene Nummer, die andere Haelfte auf die
           Partnernummer (71/72, 73/74, 75/76 — beide Karten tragen denselben Namen, Bild nach demselben
           Muster). Steht die Partnerhaelfte in derselben Gruppe schon in den Daten, bleibt alles, wie es ist.
           Danach gilt fuer jede Nummer hoechstens 2, und Kartenuebersicht, „Dein Deck“, Max Consistency und
           „nur in Japan“ sehen dasselbe. Erkannt wird ueber (Set, Nummer), nie ueber den Namen. */
        /* Mit Set-Code (UI-161, 10.11.2026) zaehlt die Paarung der Liste LEGENDARY_STADIEN_NUMMERN
           (1.+2., 3.+4., 5.+6. Eintrag) — DLR 94/95 beginnt auf einer geraden Nummer, M6 71/72 auf einer
           ungeraden. Ohne Set-Code gilt die alte Regel (ungerade → +1, gerade → −1). */
        function legendaryPartnerNummer(setNumber, setCode) {
            if (setCode !== undefined) {
                const liste = LEGENDARY_STADIEN_NUMMERN[String(setCode || '').trim().toUpperCase()];
                if (!liste) return '';
                const nr0 = String(setNumber == null ? '' : setNumber).trim().replace(/^0+(?=\d)/, '');
                const i = liste.indexOf(nr0);
                return i === -1 ? '' : (liste[i % 2 === 0 ? i + 1 : i - 1] || '');
            }
            const n = parseInt(String(setNumber == null ? '' : setNumber).trim(), 10);
            if (!Number.isFinite(n)) return '';
            return String(n % 2 ? n + 1 : n - 1);
        }
        function legendaryHaelftenAufteilen(zeilen) {
            if (!Array.isArray(zeilen) || zeilen._legendaryGeteilt) return zeilen;
            const zahl = (v) => { const x = parseFloat(String(v == null ? '' : v).replace(',', '.')); return Number.isFinite(x) ? x : NaN; };
            const schreib = (x, vorlage) => {
                if (!Number.isFinite(x)) return vorlage;
                const s = String(Math.round(x * 100) / 100);
                return String(vorlage == null ? '' : vorlage).indexOf('.') !== -1 ? s : s.replace('.', ',');
            };
            const nr = (r) => String(r.set_number == null ? '' : r.set_number).trim().replace(/^0+(?=\d)/, '');
            const gruppe = (r) => [r.period, r.archetype, r.tournament_id, r.date, r.meta].join('|');
            const vorhanden = new Set();
            zeilen.forEach((r) => {
                if (r && istLegendaryStadion(r.set_code, r.set_number)) vorhanden.add(gruppe(r) + '|' + nr(r));
            });
            if (!vorhanden.size) return zeilen;
            const aus = [];
            zeilen.forEach((r) => {
                if (!r || !istLegendaryStadion(r.set_code, r.set_number)) { aus.push(r); return; }
                const eigen = nr(r);
                const partner = legendaryPartnerNummer(eigen, r.set_code);
                if (!partner || vorhanden.has(gruppe(r) + '|' + partner)) { aus.push(r); return; }
                const halb = Object.assign({}, r);
                ['total_count', 'average_count', 'average_count_overall', 'avg_count'].forEach((f) => {
                    if (f in r) halb[f] = schreib(zahl(r[f]) / 2, r[f]);
                });
                if ('max_count' in r) {
                    const m = zahl(r.max_count);
                    halb.max_count = Number.isFinite(m) ? String(Math.ceil(m / 2)) : r.max_count;
                }
                const set = String(r.set_code || '').trim();
                const gegen = Object.assign({}, halb, {
                    set_number: partner,
                    card_identifier: set + ' ' + partner,
                    image_url: String(r.image_url || '').replace(new RegExp('_' + eigen + '_'), '_' + partner + '_'),
                });
                aus.push(halb, gegen);
            });
            Object.defineProperty(aus, '_legendaryGeteilt', { value: true });
            return aus;
        }
        /* UI-161: Verteilung im fertigen Deck. Eintraege { set_code, set_number, image_url, addCount, … }.
           Steht ein Legendary-Stadion nur mit EINER Nummer im Deck, wird die Menge auf beide Haelften
           verteilt, je hoechstens 2 und immer als volles Paar; die Summe bleibt. Die Eingabe wird nicht veraendert. */
        function legendaryHaelftenImDeck(eintraege) {
            if (!Array.isArray(eintraege)) return eintraege;
            const nr = (e) => String(e && e.set_number != null ? e.set_number : '').trim().replace(/^0+(?=\d)/, '');
            const imDeck = new Set(eintraege
                .filter((e) => e && istLegendaryStadion(e.set_code, e.set_number))
                .map((e) => String(e.set_code).trim().toUpperCase() + ' ' + nr(e)));
            const aus = [];
            let mehr = 0;
            eintraege.forEach((e) => {
                if (!e || !istLegendaryStadion(e.set_code, e.set_number)) { aus.push(e ? Object.assign({}, e) : e); return; }
                const eigen = nr(e);
                const partner = legendaryPartnerNummer(eigen, e.set_code);
                const set = String(e.set_code).trim().toUpperCase();
                const n = Number(e.addCount) || 0;
                if (!partner || imDeck.has(set + ' ' + partner) || n < 1) { aus.push(e); return; }
                /* Eine Haelfte allein ist im Spiel nutzlos: ungerade Mengen werden auf ein volles Paar
                   aufgerundet (1 -> 1+1, 3 -> 2+2); die zusaetzliche Karte faellt unten bei der Karte mit
                   dem niedrigsten Wert weg, damit die Summe gleich bleibt. */
                const je = Math.min(2, Math.ceil(n / 2));
                mehr += 2 * je - n;
                aus.push(Object.assign({}, e, { addCount: je }));
                aus.push(Object.assign({}, e, {
                    set_number: partner,
                    card_identifier: set + ' ' + partner,
                    image_url: String(e.image_url || '').replace(new RegExp('_' + eigen + '_'), '_' + partner + '_'),
                    addCount: je,
                }));
            });
            const wert = (e) => (Number.isFinite(e.consistencyScore) ? e.consistencyScore
                : parseFloat(String(e.sharePercent != null ? e.sharePercent : (e.percentage_in_archetype || 0)).replace(',', '.')) || 0);
            while (mehr > 0) {
                let schwach = null;
                aus.forEach((e) => {
                    if (!e || (Number(e.addCount) || 0) < 1 || istLegendaryStadion(e.set_code, e.set_number)) return;
                    if (!schwach || wert(e) < wert(schwach)) schwach = e;
                });
                if (!schwach) break;
                schwach.addCount -= 1;
                mehr -= 1;
            }
            return aus.filter((e) => !e || !('addCount' in e) || e.addCount > 0);
        }
        if (typeof window !== 'undefined') {
            window.legendaryHaelftenAufteilen = legendaryHaelftenAufteilen;
            window.legendaryHaelftenImDeck = legendaryHaelftenImDeck;
        }

        function getLegalMaxCopies(cardNameOrCard, fallbackCard = null) {
            const cardLike = (typeof cardNameOrCard === 'string')
                ? (fallbackCard || { card_name: cardNameOrCard, name: cardNameOrCard })
                : (cardNameOrCard || fallbackCard || {});
            const cardName = (typeof cardNameOrCard === 'string')
                ? cardNameOrCard
                : (cardLike.card_name || cardLike.full_card_name || cardLike.name || '');

            if (isBasicEnergyCardEntry(cardLike)) return 59;
            if (isAceSpec(cardLike) || isRadiantPokemon(cardName) || isPrismStarCard(cardName)) return 1;
            return 4;
        }

        function getOpeningHandProbability(copies, deckSize = 60) {
            if (copies <= 0 || deckSize < 7) return 0;
            let pNotDrawing = 1;
            for (let i = 0; i < 7; i++) {
                pNotDrawing *= (deckSize - copies - i) / (deckSize - i);
            }
            if (pNotDrawing < 0 || isNaN(pNotDrawing)) pNotDrawing = 0;
            return ((1 - pNotDrawing) * 100).toFixed(1);
        }

        let averageDisplayMode = (localStorage.getItem('averageDisplayMode') || 'exact').toLowerCase() === 'recommended'
            ? 'recommended'
            : 'exact';

        function formatAverageValueForUi(avgValue) {
            const value = Number(avgValue) || 0;
            if (averageDisplayMode === 'recommended') {
                return String(Math.max(0, Math.round(value))).replace('.', ',');
            }
            return value.toFixed(2).replace('.', ',');
        }

        function getAverageValueSuffix() {
            return averageDisplayMode === 'recommended' ? '(empf.)' : '(exakt)';
        }

        function setAverageDisplayMode(mode) {
            averageDisplayMode = String(mode || '').toLowerCase() === 'recommended' ? 'recommended' : 'exact';
            localStorage.setItem('averageDisplayMode', averageDisplayMode);

            const exactBtn = document.getElementById('avgModeExactBtn');
            const recommendedBtn = document.getElementById('avgModeRecommendedBtn');
            if (exactBtn) {
                exactBtn.classList.toggle('btn-active', averageDisplayMode === 'exact');
                exactBtn.classList.toggle('btn-inactive', averageDisplayMode !== 'exact');
            }
            if (recommendedBtn) {
                recommendedBtn.classList.toggle('btn-active', averageDisplayMode === 'recommended');
                recommendedBtn.classList.toggle('btn-inactive', averageDisplayMode !== 'recommended');
            }

            if (window.currentCityLeagueDeckCards && window.currentCityLeagueDeckCards.length > 0) {
                applyCityLeagueFilter();
            }
            if (window.currentCurrentMetaDeckCards && window.currentCurrentMetaDeckCards.length > 0) {
                filterCurrentMetaCards();
            }
            if (Array.isArray(pastMetaFilteredCards) && pastMetaFilteredCards.length > 0) {
                renderPastMetaCards();
            }
            if (metaCardData.currentMeta.length > 0) renderMetaCards('currentMeta');
        }

        function ensureAverageDisplayToggleUi() {
            if (document.getElementById('avgModeToggleBar')) return;

            const host = document.querySelector('.header') || document.body;
            if (!host) return;

            const wrap = document.createElement('div');
            wrap.id = 'avgModeToggleBar';
            wrap.className = 'avg-mode-toggle-bar';
            wrap.innerHTML = `
                <span class="avg-mode-label">Average Anzeige</span>
                <button id="avgModeExactBtn" type="button" class="btn-modern avg-mode-btn" onclick="setAverageDisplayMode('exact')">Exakt (2,60)</button>
                <button id="avgModeRecommendedBtn" type="button" class="btn-modern avg-mode-btn" onclick="setAverageDisplayMode('recommended')">Empfohlen (3)</button>
            `;

            host.appendChild(wrap);
            setAverageDisplayMode(averageDisplayMode);
        }

        function sanitizeDeckDependencies(cardsToAdd) {
            const list = Array.isArray(cardsToAdd) ? cardsToAdd : [];
            if (list.length === 0) return list;
            const safeEntries = list.filter(entry => entry && typeof entry === 'object');

            const hasStage2 = safeEntries.some(entry => String(entry.type || entry.card_type || '').toLowerCase().includes('stage 2'));
            if (!hasStage2) {
                return safeEntries.filter(entry => normalizeCardName(entry.card_name) !== 'rare candy');
            }

            const next = safeEntries.map(entry => ({ ...entry }));
            const rareCandy = next.find(entry => normalizeCardName(entry.card_name) === 'rare candy');
            if (rareCandy && Number.isFinite(rareCandy.addCount)) {
                rareCandy.addCount = Math.min(rareCandy.addCount, 3);
            }
            return next;
        }

        // ====================================================================
        // STRICT BASE CARD NAME – Intelligent name normalizer for Combined
        // Variants.  Preserves gameplay-critical suffixes (ex, V, GX, VMAX,
        // VSTAR, V-UNION) so that e.g. "Lucario ex" and "Lucario" are NEVER
        // merged, while different set prints of the same card ARE merged.
        // ====================================================================
        /* FE-118/FE-119 (Hausi 18.12.2026: „wenn verschiedene Glumanda gespielt werden, müssen
           auch die verschiedenen Glumanda auftauchen“): EINE Karte ist bei Pokémon ein Druck samt
           seinen internationalen Nachdrucken (gleiche Attacken: Glumanda PAF 7 = MEW 4), bei
           Trainern und Energien der Name (jeder Nachdruck ist dieselbe Karte). Der Schlüssel fasst
           Turnierzeilen in den Kartenübersichten, Boxen und im Deckbau zusammen. Ohne geladene
           Kartendatenbank wird nicht gemerkt (sonst bliebe ein halber Schlüssel stehen). */
        const _kartenSchluesselMerker = new Map();
        function _istPokemonTyp(t) {
            const x = String(t || '').toLowerCase();
            if (!x) return null;
            return !/energy|trainer|supporter|item|stadium|tool|ace spec/.test(x);
        }
        function kartenSchluesselJeKarte(cardName, setCode, setNumber, typHinweis) {
            const nameKey = normalizeCardName(String(cardName || '').trim());
            if (!nameKey) return '';
            const set = normalizeSetCode(setCode);
            const nr = normalizeCardNumber(setNumber);
            if (!set || !nr) return nameKey;
            const dbDa = kartenIndexGeladen();
            const merk = nameKey + '|' + set + '-' + nr;
            if (dbDa && _kartenSchluesselMerker.has(merk)) return _kartenSchluesselMerker.get(merk);
            let rec = null;
            try { rec = (typeof getCanonicalCardRecord === 'function') ? getCanonicalCardRecord(set, nr) : null; } catch (_) { rec = null; }
            let pokemon = _istPokemonTyp(rec && rec.type);
            if (pokemon === null) pokemon = _istPokemonTyp(typHinweis);
            let schluessel = nameKey;
            if (pokemon) {
                let ids = [set + '-' + nr];
                try {
                    ids = ids.concat((getInternationalPrintsForCard(set, nr) || []).map(function (p) {
                        return normalizeSetCode(p.set) + '-' + normalizeCardNumber(p.number);
                    }));
                } catch (_) { /* nur der eigene Druck */ }
                schluessel = nameKey + '|' + ids.filter(function (x) { return x && x.length > 2; }).sort()[0];
            }
            if (dbDa) _kartenSchluesselMerker.set(merk, schluessel);
            return schluessel;
        }
        function kartenZeilenSchluessel(row) {
            if (!row) return '';
            return kartenSchluesselJeKarte(row.card_name || row.full_card_name || row.name,
                row.set_code || row.set, row.set_number || row.number, row.type || row.card_type);
        }
        window.kartenSchluesselJeKarte = kartenSchluesselJeKarte;
        window.kartenZeilenSchluessel = kartenZeilenSchluessel;

        function getStrictBaseCardName(rawName) {
            let name = fixMojibake(String(rawName || '')).trim();
            if (!name) return '';

            // 1. Remove trailing set/number markers: "Lucario ex (PAL 123)" → "Lucario ex"
            name = name
                .replace(/\s*\(([A-Z0-9]{2,6})\s+([A-Z0-9-]{1,8})\)\s*$/i, '')
                .replace(/\s+[A-Z0-9]{2,6}\s+(?:(?=[A-Z0-9-]*\d)[A-Z0-9-]{1,8}|[A-Z])\s*$/, '')
                .trim();

            // 2. Normalize Unicode curly quotes / apostrophes → straight apostrophe
            name = name.replace(/[\u2018\u2019\u201A\u201B`\u0060]/g, "'");

            // 3. Collapse whitespace
            name = name.replace(/\s+/g, ' ').trim();

            // 4. Lowercase for comparison, but we keep original casing in
            //    the returned value so display labels look nice.
            return name;
        }

        // ====================================================================
        // COMBINED VARIANT STATS – Aggregates multiple set prints of the
        // same logical card into one entry with mathematically correct stats.
        //
        // Parameters:
        //   variants  – array of per-print objects, each MUST have at least:
        //               { card_name, deck_count, total_count, percentage_in_archetype }
        //   totalDecksInArchetype – the denominator for share calculation
        //
        // Returns an object with:
        //   combinedShare        – capped at 100 %
        //   combinedAvgWhenUsed  – capped at legal max copies
        //   recommendedCount     – integer copy count for auto-builder
        //   baseName             – the canonical display name (best variant)
        //   legalMax             – legal max copies for this card
        // ====================================================================
        function calculateCombinedVariantStats(variants, totalDecksInArchetype) {
            if (!Array.isArray(variants) || variants.length === 0) {
                return { combinedShare: 0, combinedAvgWhenUsed: 0, recommendedCount: 0, baseName: '', legalMax: 4 };
            }

            // ------ Determine legal max for this card group ------
            const representative = variants[0];
            const baseName = getStrictBaseCardName(representative.card_name || representative.name || '');
            const legalMax = getLegalMaxCopies(baseName, representative);

            // ------ Step 1: Robust extraction from all variant rows ------
            let totalCopiesInAllDecks = 0;
            let sumOfDecksPlayed = 0;
            let maxDeckCount = 0;

            variants.forEach(v => {
                // Robust CSV column name handling
                let deckCount = parseFloat(String(v.deck_count || v.deckCount || v.deck_inclusion_count || 0).replace(',', '.')) || 0;
                let totalCount = parseFloat(String(v.total_count || v.totalCount || v.total_copies || 0).replace(',', '.')) || 0;
                const avgWhenUsed = parseFloat(String(v.avgCountWhenUsed || v.average_count || v.avg_count || 0).replace(',', '.')) || 0;

                // Fallback: reconstruct totalCount from average if missing
                if (totalCount === 0 && avgWhenUsed > 0 && deckCount > 0) {
                    totalCount = avgWhenUsed * deckCount;
                }

                totalCopiesInAllDecks += totalCount;
                sumOfDecksPlayed += deckCount;
                maxDeckCount = Math.max(maxDeckCount, deckCount);
            });

            // ------ Step 2: Safe denominator ------
            // CRITICAL: If the passed denominator (totalDecksInArchetype) is
            // smaller than the observed deck counts (format-filter mismatch),
            // use the larger value to prevent inflated averages.
            const safeTotalDecks = Math.max(1, totalDecksInArchetype || 1, sumOfDecksPlayed);

            // For Combined Variants: use max(deck_count) as union estimate
            const estimatedUniqueDecks = Math.min(safeTotalDecks, maxDeckCount);

            // ------ Step 3: Combined share ------
            const rawCombinedShare = (estimatedUniqueDecks / safeTotalDecks) * 100;
            const combinedShare = Math.min(100, Math.max(0, rawCombinedShare));

            // ------ Step 4: Average copies when used ------
            const rawAvg = estimatedUniqueDecks > 0 ? totalCopiesInAllDecks / estimatedUniqueDecks : 0;
            const combinedAvgWhenUsed = Math.min(legalMax, Math.max(0, rawAvg));

            // ------ Step 5: Recommended copy count for auto-builder ------
            const recommendedCount = Math.min(legalMax, Math.max(1, Math.round(combinedAvgWhenUsed)));

            return {
                combinedShare: parseFloat(combinedShare.toFixed(1)),
                combinedAvgWhenUsed: parseFloat(combinedAvgWhenUsed.toFixed(2)),
                recommendedCount,
                baseName,
                legalMax
            };
        }

        function safeParseFloat(val, fallback = 0) {
            const n = parseFloat(String(val ?? fallback).replace(',', '.'));
            return Number.isFinite(n) ? n : fallback;
        }

        function getPreferredVersionForCard(cardName, originalSet = null, originalNumber = null) {
            const pref = getRarityPreference(cardName);
            const globalPref = getGlobalRarityPreference();
            const normalizedSet = normalizeSetCode(originalSet);
            const normalizedNumber = normalizeCardNumber(originalNumber);
            const prefSignature = pref ? JSON.stringify(pref) : 'none';
            const cacheKey = `${normalizeCardName(cardName)}|${normalizedSet}|${normalizedNumber}|${globalPref || 'none'}|${prefSignature}`;

            if (preferredVersionCache.has(cacheKey)) {
                return preferredVersionCache.get(cacheKey);
            }
            
            // If originalSet and originalNumber provided, try international prints first
            let versions;
            if (normalizedSet && normalizedNumber) {
                versions = getInternationalPrintsForCard(normalizedSet, normalizedNumber);
                debugVersionSelectionLog(
                    `[getPreferredVersionForCard] International prints for ${cardName} (${normalizedSet} ${normalizedNumber}):`,
                    versions.map(v => `${v.set}-${v.number} (rarity: "${v.rarity || 'NONE'}")`)
                );
                
                // Intelligent fallback: If no international prints OR if international prints has NO rarity data,
                // fall back to all versions (fixes Judge DRI 222 issue while preserving Promo cards)
                const hasSufficientRarity = versions.length > 0 &&
                    versions.some(v => v.rarity && v.rarity.trim() !== '');
                debugVersionSelectionLog(`[getPreferredVersionForCard] hasSufficientRarity for ${cardName}: ${hasSufficientRarity}`);

                // CORE SAFETY RULE: a Pokémon must NEVER be swapped for a same-name card
                // from an unrelated set. Same-name Pokémon in different sets are DIFFERENT
                // cards with different attacks and art — e.g. Dhelmise "Vengeful Anchor"
                // (M5 37, Japan-only) vs Dhelmise "Earthen Power" (MEG 18). A name-based
                // swap would display a wrong card and print a wrong proxy. Trainer/Energy
                // reprints ARE functionally identical, so they stay swappable by name.
                // We derive the card type from the resolved international-print pool when
                // we have one, otherwise from the same-name English pool.
                const _typeSignalSource = versions.length > 0
                    ? versions[0]
                    : (getEnglishCardVersions(cardName)[0] || null);
                const _typeSignal = String((_typeSignalSource && _typeSignalSource.type) || '').toLowerCase();
                const isTrainerOrEnergy = _typeSignal.includes('energy') ||
                    _typeSignal.includes('trainer') || _typeSignal.includes('supporter') ||
                    _typeSignal.includes('item') || _typeSignal.includes('stadium') ||
                    _typeSignal.includes('tool');

                if (versions.length === 0 || !hasSufficientRarity) {
                    const fallbackReason = versions.length === 0 ? 'no international prints' :
                        'international prints has no rarity data';

                    if (!isTrainerOrEnergy) {
                        // Pokémon: no name-based guessing allowed.
                        if (versions.length > 0) {
                            // We have the real (strict) international-print pool — keep it
                            // (e.g. [M5-37]). The promo-merge block below may still add
                            // legitimate same-card reprints for promo-origin Pokémon.
                            debugVersionSelectionLog(`[getPreferredVersionForCard] Pokémon "${cardName}" (${normalizedSet} ${normalizedNumber}) — ${fallbackReason}, keeping strict int-print pool (${versions.length}), no name swap`);
                        } else {
                            // Nothing resolvable at all — keep the original print (caller
                            // uses its own set/number + proxy image) instead of guessing.
                            debugVersionSelectionLog(`[getPreferredVersionForCard] Pokémon "${cardName}" (${normalizedSet} ${normalizedNumber}) — ${fallbackReason} and not in DB, refusing name substitution, keeping original`);
                            preferredVersionCache.set(cacheKey, null);
                            return null;
                        }
                    } else {
                        // Trainer/Energy: identical reprints, safe to pool by name.
                        versions = getEnglishCardVersions(cardName);
                        debugVersionSelectionLog(`[getPreferredVersionForCard] ${fallbackReason} for ${cardName} (${normalizedSet} ${normalizedNumber}), using ALL ${versions.length} versions`);
                    }
                } else {
                    debugVersionSelectionLog(`[getPreferredVersionForCard] Using international prints for ${cardName} (${normalizedSet} ${normalizedNumber})`);
                    // If the original card is from a non-English set, prefer English versions only
                    // This prevents Japanese cards from being selected as the preferred version
                    if (window.englishSetCodes && window.englishSetCodes.size > 0 &&
                        normalizedSet && !window.englishSetCodes.has(normalizedSet)) {
                        const englishVersions = versions.filter(v => window.englishSetCodes.has(v.set));
                        if (englishVersions.length > 0) {
                            versions = englishVersions;
                            debugVersionSelectionLog(`[getPreferredVersionForCard] Filtered to ${versions.length} English versions for non-English original (${normalizedSet})`);
                        } else if (isTrainerOrEnergy) {
                            // No English int prints, but a Trainer/Energy reprint by name is safe.
                            versions = getEnglishCardVersions(cardName);
                            debugVersionSelectionLog(`[getPreferredVersionForCard] No English int prints for ${cardName} (${normalizedSet}), falling back to name lookup: ${versions.length} versions`);
                        } else {
                            // Pokémon with no English international print (e.g. a Japan-only
                            // M5 card): KEEP the original (non-English) print. Never swap a
                            // Pokémon to a different same-name card. versions stays the
                            // strict int-print pool (e.g. [M5-37]) so the original M5 art +
                            // proxy is preserved.
                            debugVersionSelectionLog(`[getPreferredVersionForCard] Pokémon "${cardName}" (${normalizedSet} ${normalizedNumber}) has no English int print — keeping original print, no name swap`);
                        }
                    }
                }
            } else {
                versions = getEnglishCardVersions(cardName);
            }

            // MERGE: When we resolved via international prints for a specific set/number,
            // also include ALL English versions for this card name so that newer reprints
            // are in the selection pool (e.g. Boss's Orders reprints across sets).
            // SAFETY: This merge is ONLY allowed for Trainer/Energy cards. Pokémon with the
            // same name can have completely different attacks in different sets — merging them
            // by name would corrupt deck building (e.g. turning TEF Drilbur into BLK Drilbur).
            // Pokémon stay strictly bound to the exact prints returned by getInternationalPrintsForCard.
            const _mergeCardType = (versions[0] && versions[0].type) ? versions[0].type.toLowerCase() : '';
            const _isNonPokemon = _mergeCardType.includes('energy') ||
                _mergeCardType.includes('trainer') || _mergeCardType.includes('supporter') ||
                _mergeCardType.includes('item') || _mergeCardType.includes('stadium') || _mergeCardType.includes('tool');

            if (_isNonPokemon && normalizedSet && normalizedNumber && versions.length > 0) {
                const allEnglish = getEnglishCardVersions(cardName);
                if (allEnglish.length > 0) {
                    const seenKeys = new Set(versions.map(v => `${v.set}-${v.number}`));
                    const extras = allEnglish.filter(v => !seenKeys.has(`${v.set}-${v.number}`));
                    if (extras.length > 0) {
                        versions = [...versions, ...extras];
                        debugVersionSelectionLog(`[getPreferredVersionForCard] Merged ${extras.length} additional English reprints for "${cardName}" (pool now ${versions.length})`);
                    }
                }
            } else if (!_isNonPokemon && normalizedSet && normalizedNumber) {
                // Pokémon from promo sets (SVP, MEP, etc.) often have standard set prints
                // that should be selectable. Since all prints of the SAME promo are identical
                // (same attacks/HP), merging by name is safe for cards originating from promo sets.
                const promoSets = ['MEP', 'SVP', 'SP', 'SMP', 'XYP', 'BWP', 'HSP', 'DPP', 'NP', 'WP'];
                if (promoSets.includes(normalizedSet)) {
                    const allEnglish = getEnglishCardVersions(cardName);
                    if (allEnglish.length > 0) {
                        const seenKeys = new Set(versions.map(v => `${v.set}-${v.number}`));
                        const extras = allEnglish.filter(v => !seenKeys.has(`${v.set}-${v.number}`));
                        if (extras.length > 0) {
                            versions = [...versions, ...extras];
                            debugVersionSelectionLog(`[getPreferredVersionForCard] Promo Pokémon "${cardName}" — merged ${extras.length} standard-set reprints (pool now ${versions.length})`);
                        }
                    }
                } else {
                    debugVersionSelectionLog(`[getPreferredVersionForCard] Pokémon "${cardName}" — name-merge suppressed, using strict set/number binding`);
                }
            }
            
            // DEBUG: Log when versions are not found
            if (versions.length === 0) {
                debugVersionSelectionLog(`[getPreferredVersionForCard] No versions found for: "${cardName}"`);
                debugVersionSelectionLog(`[getPreferredVersionForCard] cardsByNameMap has:`, Object.keys(cardsByNameMap).filter(k => k.toLowerCase().includes(cardName.toLowerCase().substring(0, 5))).slice(0, 5));
            }
            
            if (versions.length === 0) {
                preferredVersionCache.set(cacheKey, null);
                return null;
            }

            // PER-CARD PREFERENCE WINS (BEFUND 07.09.2026):
            // Bis hierher entschied immer die globale Vorliebe, weil
            // getGlobalRarityPreference() nie etwas anderes als 'min'/'max'
            // liefert (js/app-core.js) und der globale Zweig weiter unten
            // vorher zurueckkehrte. Eine ueber setRarityPreference()
            // gesetzte kartenweise Auswahl war damit wirkungslos.
            // Sie wird jetzt VOR der globalen Vorliebe ausgewertet; Karten
            // OHNE eigene Einstellung (pref === null) bleiben unberuehrt.
            // Ist der gewaehlte Druck nicht im Vorrat, faellt es bewusst auf
            // die globale Vorliebe zurueck statt null zu liefern.
            if (pref && pref.mode === 'specific' && pref.set && pref.number) {
                const specificVersion = versions.find(v => v.set === pref.set && v.number === pref.number);
                if (specificVersion) {
                    debugVersionSelectionLog(`[getPreferredVersionForCard] Kartenweise Vorliebe fuer "${cardName}": ${specificVersion.set} ${specificVersion.number}`);
                    preferredVersionCache.set(cacheKey, specificVersion);
                    return specificVersion;
                }
                debugVersionSelectionLog(`[getPreferredVersionForCard] Kartenweise Vorliebe ${pref.set} ${pref.number} fuer "${cardName}" nicht im Vorrat — globale Vorliebe entscheidet`);
            }

            // SPECIAL HANDLING: Basic Energies should always use SVE prints (17-24)
            if (isBasicEnergy(cardName) && globalPref === 'min') {
                // Map each energy type to its correct SVE number
                const energyToSVENumber = {
                    'Grass Energy': '17',
                    'Fire Energy': '18',
                    'Water Energy': '19',
                    'Lightning Energy': '20',
                    'Psychic Energy': '21',
                    'Fighting Energy': '22',
                    'Darkness Energy': '23',
                    'Metal Energy': '24',
                    'Fairy Energy': '25',  // If exists
                    'Dragon Energy': '26'   // If exists
                };
                
                const correctSVENumber = energyToSVENumber[cardName];
                
                if (correctSVENumber) {
                    // Find the SVE version with the correct number
                    const correctSVEVersion = versions.find(v => 
                        v.set === 'SVE' && v.number === correctSVENumber
                    );
                    
                    if (correctSVEVersion) {
                        debugVersionSelectionLog(`Basic Energy "${cardName}": Using SVE ${correctSVEVersion.number}`);
                        preferredVersionCache.set(cacheKey, correctSVEVersion);
                        return correctSVEVersion;
                    }
                }
                
                // Fallback: If specific SVE number not found, use any SVE version
                const sveVersions = versions.filter(v => v.set === 'SVE');
                if (sveVersions.length > 0) {
                    debugVersionSelectionLog(`Basic Energy "${cardName}": Using fallback SVE ${sveVersions[0].number}`);
                    preferredVersionCache.set(cacheKey, sveVersions[0]);
                    return sveVersions[0];
                }
            }

            // ── Regulation-mark scoring (used by both sort blocks below) ──────────────
            // H (newest SV era 2024-2025) > G (SV 2023-2024) > F (SWSH late) >
            // E (SWSH early) > D (XY era) > C (late BW) > no mark (BW/older)
            const _REG_MARK_SCORE = { 'H': 6, 'G': 5, 'F': 4, 'E': 3, 'D': 2, 'C': 1 };
            const _SET_TO_REG_MARK = {
                // H mark (2024-2025, late Scarlet & Violet)
                'SSP': 'H', 'PRE': 'H', 'SCR': 'H',
                // G mark (2023-2024, Scarlet & Violet)
                'SVI': 'G', 'PAL': 'G', 'OBF': 'G', 'MEW': 'G', 'PAR': 'G',
                'PAF': 'G', 'TEF': 'G', 'TWM': 'G', 'SFA': 'G', 'SVP': 'G',
                // F mark (2022-2023, late Sword & Shield)
                'LOR': 'F', 'SIT': 'F', 'CRZ': 'F', 'ASR': 'F', 'FST': 'F', 'BRS': 'F',
                // E mark (2020-2021, early/mid Sword & Shield)
                'SSH': 'E', 'RCL': 'E', 'DAA': 'E', 'CPA': 'E', 'VIV': 'E',
                'SHF': 'E', 'BST': 'E', 'CRE': 'E', 'EVS': 'E', 'CEL': 'E', 'PGO': 'E',
                // D mark (XY era 2013-2016)
                'XY': 'D', 'FLF': 'D', 'FFI': 'D', 'PHF': 'D', 'PRC': 'D', 'ROS': 'D',
                'AOR': 'D', 'BKT': 'D', 'BKP': 'D', 'FCO': 'D', 'STS': 'D', 'EVO': 'D',
                // C mark (late BW / BW-XY transition)
                'PLB': 'C', 'PLF': 'C', 'BCR': 'C', 'NXD': 'C', 'DEX': 'C', 'LTR': 'C',
                // BW era (BLK, BRS base, etc.) has no entry → score 0
            };
            const _getRegMarkScore = (setCode) => {
                const mark = _SET_TO_REG_MARK[(setCode || '').toUpperCase()];
                return mark ? (_REG_MARK_SCORE[mark] ?? 0) : 0;
            };
            // ─────────────────────────────────────────────────────────────────────────────

            const _niedrigeStufe = (p) => (p === 2 ? 1 : p);
            if (globalPref && (globalPref === 'max' || globalPref === 'min')) {
                // Set order loaded from sets.json at startup (higher = newer)
                const SET_ORDER = window.setOrderMap || {};
                
                const sorted = versions.slice().sort((a, b) => {
                    // Common (1) und Uncommon (2) sind EINE niedrige Stufe (Hausi, 04.10.2026):
                    // "aktuellster Low-Rarity-Print". Vorher gewann das alte Common (SVI 171,
                    // Regulation G, nicht mehr Standard) gegen das neuere Uncommon (WHT 82).
                    const priorityA = _niedrigeStufe(getRarityPriority(a.rarity, a.set));
                    const priorityB = _niedrigeStufe(getRarityPriority(b.rarity, b.set));
                    
                    // Primary sort: by rarity priority
                    if (priorityA !== priorityB) {
                        return priorityA - priorityB;
                    }

                    // Secondary sort (same rarity): by SET ORDER (newer sets first)
                    // This ensures we truly pick the latest print among equal low-rarity variants.
                    const setOrderA = SET_ORDER[a.set] || 0;
                    const setOrderB = SET_ORDER[b.set] || 0;
                    if (setOrderA !== setOrderB) {
                        return setOrderB - setOrderA; // Higher number = newer = preferred
                    }
                    
                    // Tertiary sort: regulation mark (H > G > F > E > D > C > no mark)
                    // Ensures modern SV-era reprints (TEF 85) beat old BW-era prints (BLK 45)
                    const regA = _getRegMarkScore(a.set);
                    const regB = _getRegMarkScore(b.set);
                    if (regA !== regB) {
                        return regB - regA; // Higher score = newer mark = preferred
                    }

                    // Quaternary sort (same set): by card number (lower number first)
                    const numA = parseInt((a.number || '0').toString().replace(/[^\d]/g, '')) || 0;
                    const numB = parseInt((b.number || '0').toString().replace(/[^\d]/g, '')) || 0;
                    return numA - numB;
                });
                
                // CRITICAL FIX: Filter out NO RARITY cards (priority 999) before selecting
                // These cards have invalid/missing rarity data and often broken image URLs
                const validSorted = sorted.filter(v => getRarityPriority(v.rarity, v.set) < 999);
                const finalList = validSorted.length > 0 ? validSorted : sorted; // Fallback if all are NO RARITY
                const selected = globalPref === 'max' ? finalList[finalList.length - 1] : finalList[0];
                
                // DEBUG: Log all versions and their priorities
                debugVersionSelectionLog(`[getPreferredVersionForCard] All versions for "${cardName}":`, 
                    versions.map((v, idx) => `${v.set} ${v.number} (${v.rarity || 'NO RARITY'}, regMark: ${_getRegMarkScore(v.set)}, priority: ${getRarityPriority(v.rarity, v.set)}, index: ${idx})`).join(', ')
                );
                debugVersionSelectionLog(`[getPreferredVersionForCard] Sorted order:`, 
                    sorted.map(v => `${v.set} ${v.number} (priority: ${getRarityPriority(v.rarity, v.set)}, regMark: ${_getRegMarkScore(v.set)})`).join(', ')
                );
                debugVersionSelectionLog(`[getPreferredVersionForCard] ${globalPref} rarity for "${cardName}": ${selected.set} ${selected.number} (${selected.rarity}, priority: ${getRarityPriority(selected.rarity, selected.set)})`);
                preferredVersionCache.set(cacheKey, selected);
                return selected;
            }

            // If no global preference (shouldn't happen as default is 'min'), return null
            if (!pref) {
                preferredVersionCache.set(cacheKey, null);
                return null;
            }

            if (pref.mode === 'specific' && pref.set && pref.number) {
                const specificVersion = versions.find(v => v.set === pref.set && v.number === pref.number) || null;
                preferredVersionCache.set(cacheKey, specificVersion);
                return specificVersion;
            }

            if (pref.mode === 'max' || pref.mode === 'min') {
                const SET_ORDER = window.setOrderMap || {};
                const sorted = versions.slice().sort((a, b) => {
                    const priorityA = _niedrigeStufe(getRarityPriority(a.rarity, a.set));
                    const priorityB = _niedrigeStufe(getRarityPriority(b.rarity, b.set));
                    if (priorityA !== priorityB) return priorityA - priorityB;
                    const setOrderA = SET_ORDER[a.set] || 0;
                    const setOrderB = SET_ORDER[b.set] || 0;
                    if (setOrderA !== setOrderB) return setOrderB - setOrderA;
                    const regA = _getRegMarkScore(a.set);
                    const regB = _getRegMarkScore(b.set);
                    if (regA !== regB) return regB - regA;
                    const numA = parseInt((a.number || '0').toString().replace(/[^\d]/g, '')) || 0;
                    const numB = parseInt((b.number || '0').toString().replace(/[^\d]/g, '')) || 0;
                    return numA - numB;
                });
                
                // CRITICAL FIX: Filter out NO RARITY cards (priority 999) before selecting
                const validSorted = sorted.filter(v => getRarityPriority(v.rarity, v.set) < 999);
                const finalList = validSorted.length > 0 ? validSorted : sorted;
                const selected = pref.mode === 'max' ? finalList[finalList.length - 1] : finalList[0];
                preferredVersionCache.set(cacheKey, selected);
                return selected;
            }

            preferredVersionCache.set(cacheKey, null);
            return null;
        }

        function getRarityPriority(rarity, setCode = '') {
            if (!rarity) {
                // Special handling: Promo sets without rarity should be treated between Low and Mid tier
                // Priority: Low Rarity (1-3) < Mid Rarity (5-9) < Promo (8) < High Rarity (10-16)
                const promoSets = ['MEP', 'SVP', 'SP', 'SMP', 'XYP', 'BWP', 'HSP', 'DPP', 'NP', 'WP'];
                if (setCode && promoSets.includes(setCode)) {
                    return 8; // Between Double Rare (6) and Amazing Rare (9) - Promos are collectible/valuable
                }
                // Cards without rarity data are incomplete/old - deprioritize them
                return 999; // Very high priority = avoid in "min" mode
            }
            const r = rarity.toLowerCase();

            // Low Tier (1-3)
            if (r.includes('uncommon')) return 2;
            if (r.includes('common')) return 1;

            // High-end & secret rarities (check BEFORE plain rare to avoid matching "rare" in all)
            if (r.includes('secret rare')) return 16;
            if (r.includes('rainbow rare')) return 15;
            // SAR is most valuable in modern sets (MEG, TEF, TWM, etc.) - priority 14
            if (r.includes('special art rare') || r.includes('special illustration rare')) return 14;
            if (r.includes('ultra rare')) return 13;

            // Art rarities
            if (r.includes('shiny rare')) return 12; // Shiny Vault cards - below Ultra Rare
            if (r.includes('character super rare')) return 11;
            if (r.includes('character holo rare') || r.includes('art rare') || r.includes('illustration rare')) return 10;

            // Gameplay & Mid rarities
            if (r.includes('amazing rare')) return 9;
            if (r.includes('radiant rare')) return 8;
            if (r.includes('triple rare')) return 7;
            if (r.includes('double rare')) return 6;

            // Mid tier
            if (r.includes('holo rare')) return 5;
            
            // Plain rare (check BEFORE promo as catch-all for rare variants)
            if (r === 'rare' || r.includes('rare')) return 3;
            
            // Promo cards (MEP, SVP, etc.) - treated as collectible/valuable (priority 8)
            // This ensures normal Double Rares (6) are preferred over Promos in "min" mode
            if (r.includes('promo') || r === 'promo') return 8;

            return 0;
        }
        
        // Helper function to convert rarity to abbreviation for image URLs
        function getRarityAbbreviation(rarity) {
            if (!rarity) return 'C'; // Default to Common
            
            const rarityMap = {
                'Common': 'C',
                'Uncommon': 'U',
                'Rare': 'R',
                'Holo Rare': 'R',
                'Double Rare': 'R',
                'Ultra Rare': 'UR',
                'Special Art Rare': 'SAR',
                'Secret Rare': 'SR',
                'Shiny Rare': 'SHR',
                'Art Rare': 'AR',
                'Promo': 'P'
            };
            
            return rarityMap[rarity] || 'R'; // Default to Rare if unknown
        }
        
        // Render generic table
        function renderTable(data, containerId, title) {
            const content = document.getElementById(containerId);
            if (!data || data.length === 0) return;

            const headers = Object.keys(data[0]);
            let html = `<h2>${title}</h2><table><thead><tr>`;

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
            content.innerHTML = html;
        }

        function buildCityLeaguePlacementStatsMap(archetypesData) {
            const placementStatsMap = new Map();
            if (!archetypesData || archetypesData.length === 0) return placementStatsMap;

            archetypesData.forEach(row => {
                const archetype = (row.archetype || '').trim();
                if (!archetype) return;

                if (!placementStatsMap.has(archetype)) {
                    placementStatsMap.set(archetype, {
                        placementSum: 0,
                        placementCount: 0
                    });
                }

                const stats = placementStatsMap.get(archetype);
                const placement = parseInt(row.placement || '0', 10);
                if (!Number.isNaN(placement) && placement > 0) {
                    stats.placementSum += placement;
                    stats.placementCount += 1;
                }
            });

            return placementStatsMap;
        }

        function enrichCityLeagueDataWithPlacementStats(data, placementStatsMap) {
            if (!data || data.length === 0) return [];

            return data.map(row => {
                const archetype = (row.archetype || '').trim();
                const stats = placementStatsMap.get(archetype);
                if (!stats) return row;

                const avgPlacement = stats.placementCount > 0 ? (stats.placementSum / stats.placementCount) : 0;
                const shareValue = row.share || row.percentage_in_archetype || row.new_meta_share || row.new_share || '';

                return {
                    ...row,
                    average_placement: row.average_placement || row.avg_placement || row.new_avg_placement || avgPlacement.toFixed(2).replace('.', ','),
                    avg_placement: row.avg_placement || row.average_placement || row.new_avg_placement || avgPlacement.toFixed(2).replace('.', ','),
                    share: row.share || row.percentage_in_archetype || row.new_meta_share || row.new_share || shareValue,
                    percentage_in_archetype: row.percentage_in_archetype || row.share || row.new_meta_share || row.new_share || shareValue
                };
            });
        }

        // ============================================================================
        // META DECK TIER LIST SYSTEM (PokemonMeta.com Style)
// ============================================================================
// SHARED HELPERS (audit Sprint 2 — 2026-06-10)
// ----------------------------------------------------------------------------
// Consolidates the helpers the 2026-06-10 code-quality audit flagged as
// duplicated across 5+ files. Each function below was implemented inline
// multiple times with subtle drift — centralising means future bug-fixes
// land in one place instead of "fix it in app-meta-call, forget the other
// four". Top-level function declarations + explicit `window.X = X` exports
// so legacy `t = window.parseLocaleNumber` callers and direct callers both
// work.
// ============================================================================

/**
 * Parse a German-locale number string ("4,75") into a JS Number (4.75).
 *
 * Accepts:
 *   "4,75"   → 4.75
 *   "4.75"   → 4.75
 *   "4,75 €" → 4.75  (trailing units stripped)
 *   "1.234,56" → 1234.56  (DE thousand separator)
 *   number   → number     (idempotent on numeric input)
 *   ""/null  → fallback   (default 0)
 *
 * The audit found at least 6 local re-implementations (parseEU,
 * parsePastMetaNumber, _parsePriceNum, plus inline
 * parseFloat(x.replace(',', '.')) in 10+ spots). Use this everywhere.
 */
/* Die Gegenrichtung zu parseLocaleNumber: eine Zahl so schreiben, wie
 * die eingestellte Sprache sie schreibt.
 *
 * BEFUND (Abnahmerunde 30.08.2026): `.toLocaleString()` OHNE Argument
 * nimmt die Sprache des BROWSERS, nicht die der Seite. Wer die Seite
 * auf Deutsch liest, aber einen englischen Browser hat, sah "2,000
 * Spieler" — ein Komma an der Stelle des Tausenderpunkts. Gezaehlt:
 * 21 Aufrufstellen ohne Argument, alle in Zahlen, die neben deutsch
 * formatierten Werten stehen.
 */
function zahlLokal(wert, stellen) {
    // Number(null) ist 0 — ein fehlender Wert soll aber nicht als "0"
    // dastehen, sondern als nichts.
    if (wert == null || wert === '') return '';
    const n = Number(wert);
    if (!Number.isFinite(n)) return String(wert == null ? '' : wert);
    const loc = (typeof getLang === 'function' && getLang() === 'en') ? 'en-US' : 'de-DE';
    return stellen == null
        ? n.toLocaleString(loc)
        : n.toLocaleString(loc, { minimumFractionDigits: stellen, maximumFractionDigits: stellen });
}
window.zahlLokal = zahlLokal;

/* Die Sprachkennung der SEITE, nicht des Browsers (UI-6, 26.09.2026).
 * Zwei Datumsangaben standen ohne Kennung: das Datum auf dem geteilten
 * Meta-Call-Bild und die Zeitstempel im Aktivitaetsprotokoll der
 * Testgruppen. Ohne Argument nimmt toLocaleDateString() die Sprache des
 * Browsers — bei deutscher Seite und englischem Browser stand dann
 * "9/26/2026" neben deutschem Text. */
function seitenLocale() {
    return (typeof getLang === 'function' && getLang() === 'en') ? 'en-US' : 'de-DE';
}
window.seitenLocale = seitenLocale;

/* Die ZWEITE, engere Schreibweise: feste Nachkommastellen, deutsches
 * Dezimalkomma, KEIN Tausenderpunkt. Bis 10.09.2026 stand sie 29-mal
 * woertlich als `.toFixed(1)` gefolgt von `.replace('.', ',')` in js/
 * — gezaehlt am 10.09.2026 ueber den Ausdruck als Ganzes: 29 Treffer
 * in acht
 * Dateien (27-mal mit fest verdrahtetem Komma, 2-mal mit einem
 * Trennzeichen aus der Sprachwahl).
 *
 * WARUM NICHT EINFACH zahlLokal(x, 1)?
 * Weil das die Ausgabe AENDERN wuerde. Gemessen 10.09.2026, 23 Proben
 * durch beide Wege, 9 Abweichungen:
 *
 *   Eingabe      zahlKomma(x)         zahlLokal(x, 1)
 *   1000         "1000,0"             "1.000,0"     <- Tausenderpunkt
 *   12345.6      "12345,6"            "12.345,6"
 *   999.95       "1000,0"             "1.000,0"
 *   1e21         "1e+21"              "1.000.000.000.000.000.000.000,0"
 *   Infinity     "Infinity"           "\u221e"
 *   -0           "0,0"                "-0,0"        <- Vorzeichen erfunden
 *   0.15         "0,1"                "0,2"         <- ANDERE Rundung
 *
 * Die letzten beiden sind die gefaehrlichen: `zahlLokal` rundet ueber
 * Intl (half-expand auf dem Dezimalwert), `toFixed` ueber die
 * Binaerdarstellung. Bei 0.15 kommen zwei verschiedene Prozentzahlen
 * heraus. An Werten, die Preise und Kartenidentitaet tragen, ist das
 * kein Schoenheitsfehler. Deshalb bleiben es ZWEI Funktionen, und diese
 * hier ist die zeichengleiche Ablesung des alten Ausdrucks.
 *
 * BEWUSST OHNE Number()-ZWANG: die 29 abgeloesten Stellen riefen
 * `.toFixed` direkt auf dem Wert auf. Ein Nicht-Zahl-Wert warf dort
 * einen TypeError. Wer hier `Number(wert)` ergaenzt, macht aus `null`
 * eine ausgewiesene "0,0" — ein erfundener Messwert, der richtig
 * aussieht. Ein Absturz ist meldbar, eine erfundene Null nicht.
 */
function zahlKomma(wert, stellen, trenner) {
    return wert.toFixed(stellen == null ? 1 : stellen)
               .replace('.', trenner == null ? ',' : trenner);
}
window.zahlKomma = zahlKomma;

function parseLocaleNumber(input, fallback = 0) {
    if (typeof input === 'number' && Number.isFinite(input)) return input;
    if (input == null) return fallback;
    let s = String(input).trim();
    if (!s) return fallback;
    // Strip trailing units / percent sign / whitespace.
    s = s.replace(/[€$%\s]+$/, '').trim();
    // German format: dot is thousands sep, comma is decimal sep.
    // Heuristic: if the string contains both, the LAST one is the
    // decimal separator and the other becomes the thousands sep.
    const lastComma = s.lastIndexOf(',');
    const lastDot   = s.lastIndexOf('.');
    if (lastComma >= 0 && lastDot >= 0) {
        const decimalSep = lastComma > lastDot ? ',' : '.';
        const thousandSep = decimalSep === ',' ? '.' : ',';
        s = s.split(thousandSep).join('').replace(decimalSep, '.');
    } else if (lastComma >= 0) {
        s = s.replace(',', '.');
    }
    const n = parseFloat(s);
    return Number.isFinite(n) ? n : fallback;
}
window.parseLocaleNumber = parseLocaleNumber;

/**
 * The one way to write a percentage on this site.
 *
 * Dragapult appeared on one page as 16,0 % (family), 6,0 % (archetype)
 * and 5,88 % (raw), and the Improvers table rounded to whole numbers
 * (6,0 → 5,0, Δ +1,0 %). Three renderings of one number read as a
 * contradiction and cost more trust than the numbers are worth.
 *
 * One decimal place everywhere, German comma in the German UI, and the
 * space before the sign that German typography wants (6,3 %) — English
 * keeps 6.3%. Non-finite input yields '' rather than "NaN%".
 */
function formatPercent(value, digits = 1) {
    // null / undefined / '' are Number()-coercible to 0. Writing "0,0 %"
    // for a value we do not have would state a measurement instead of
    // admitting a gap — the same rule the data pipeline follows.
    if (value == null || value === '') return '';
    const n = Number(value);
    if (!Number.isFinite(n)) return '';
    const s = n.toFixed(digits);
    const de = (typeof getLang === 'function' && getLang() === 'de');
    return de ? s.replace('.', ',') + '\u00a0%' : s + '%';
}
window.formatPercent = formatPercent;

/** Signed variant — the sign is always written, so colour never carries
 *  the meaning on its own. */
function formatPercentSigned(value, digits = 1) {
    if (value == null || value === '') return '';
    const n = Number(value);
    if (!Number.isFinite(n)) return '';
    const body = formatPercent(Math.abs(n), digits);
    return (n < 0 ? '\u2212' : '+') + body;
}
window.formatPercentSigned = formatPercentSigned;

/**
 * A term with its explanation where the number is.
 *
 * "Conversion Performance", "Share", "Tier" — the site already carried
 * these texts, but in a separate "What do the symbols mean?" block at
 * the bottom of the page, which is exactly where nobody reads them.
 * This puts the sentence on the word itself.
 *
 * Returns markup, so it is the caller's job to pass trusted labels.
 * The explanation is escaped because it ends up in a title attribute.
 */
/* UI-115 (05.10.2026): Vorlese-Text kurz halten. Die volle Erklaerung steht in der
 * Sprechblase (data-hinweis); aria-label bekommt den ersten Satz, hoechstens `max`
 * Zeichen, an einer Wortgrenze gekuerzt. Gemessen live 05.10.: 50 aria-label
 * ueber 200 Zeichen auf "Aktuelles Meta" (bis 759). */
function dsKurzLabel(text, max) {
    const grenze = max || 140;
    const t = String(text == null ? '' : text).replace(/\s+/g, ' ').trim();
    const satz = t.match(/^[\s\S]*?[.!?](?=\s|$)/);
    let k = satz && satz[0].length >= 20 ? satz[0] : t;
    if (k.length > grenze) {
        k = k.slice(0, grenze);
        const w = k.lastIndexOf(' ');
        k = (w > grenze * 0.6 ? k.slice(0, w) : k).replace(/[\s,;:—–-]+$/, '') + ' …';
    }
    return k;
}
if (typeof window !== 'undefined') window.dsKurzLabel = dsKurzLabel;

function termHint(label, explanation) {
    const esc = (s) => String(s == null ? '' : s)
        .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
        .replace(/"/g, '&quot;').replace(/'/g, '&#39;');
    if (!explanation) return esc(label);
    /* DAS FRAGEZEICHEN MUSSTE ANTWORTEN LERNEN (01.09.2026).
     *
     * Gemeldet: "wenn ich hier auf Fragezeichen druecke, dann passiert
     * nicht mal irgendwas … wenn die Fragezeichen zu keiner Info
     * fuehren, dann bitte auch die Fragezeichen da weglassen."
     *
     * Der Text war da — als title-Attribut. Ein title erscheint nur
     * beim Verweilen mit der Maus, nie beim Klick und auf keinem
     * Telefon. Und die haeufigste Stelle fuer diese Marken sind die
     * Spaltenkoepfe der Meta-Performance: die tragen selbst ein title
     * ("Nach dieser Spalte sortieren") und sortieren beim Klick. Also
     * genau das gemeldete Verhalten — man drueckt und es passiert
     * etwas anderes.
     *
     * Der Text steht jetzt in data-hinweis und wird von einer
     * Sprechblase gezeigt (css/components.css), die auf Verweilen UND
     * auf Tastaturfokus anspringt; der Klick setzt den Fokus, also
     * antwortet sie auch auf Fingertipp. aria-label traegt Wort und
     * Erklaerung zusammen fuer Vorlesegeraete.
     *
     * KEIN title mehr: zwei Sprechblasen uebereinander sind schlimmer
     * als eine. */
    /* title="" ist Absicht und kein Rest: die Marke sitzt haeufig in
       einem <th>, das selbst ein title traegt ("Nach dieser Spalte
       sortieren"). Ohne den leeren eigenen title erbt die Marke jenen
       und der Browser malte seine Sprechblase neben unsere. */
    return `<span class="ds-term" data-hinweis="${esc(explanation)}" title="" tabindex="0"`
         + ` role="note" aria-label="${esc(label)}: ${esc(dsKurzLabel(explanation))}">${esc(label)}</span>`;
}
window.termHint = termHint;

/* Ein Klick auf die Marke soll die Erklaerung zeigen und sonst nichts.
 *
 * Ohne diesen Riegel sortiert derselbe Klick die Tabelle darunter (die
 * Marke sitzt im Spaltenkopf), und die Sprechblase erscheint ueber
 * einer Zeile, die sich gerade verschoben hat. Bei den Archetyp-Kacheln
 * waere es schlimmer: die Karte darunter springt in die Deck-Analyse,
 * und der Hinweis waere nie zu lesen.
 *
 * Delegiert an das Dokument und in der Erfassungsphase, damit auch
 * Marken in spaeter erzeugtem Markup erfasst sind und der Riegel VOR
 * dem Handler der Karte greift. */
const DS_HINWEIS_ZIELE = '.ds-term, .arc-tile--hinweis';
if (typeof document !== 'undefined' && !document.__dsTermRiegel) {
    document.__dsTermRiegel = true;
    document.addEventListener('click', function (ev) {
        const t = ev.target && ev.target.closest
            ? ev.target.closest(DS_HINWEIS_ZIELE) : null;
        if (!t) return;
        ev.stopPropagation();
        ev.preventDefault();
        try { t.focus(); } catch (e) { /* ohne Fokus bleibt das Verweilen */ }
    }, true);
    /* Und ein zweiter Weg hinaus: wer die Blase offen hat und daneben
       tippt, soll sie loswerden, ohne ein anderes Bedienelement zu
       treffen. Escape ist dafuer die Taste, die jeder kennt. */
    document.addEventListener('keydown', function (ev) {
        if (ev.key !== 'Escape') return;
        const a = document.activeElement;
        if (a && a.matches && a.matches(DS_HINWEIS_ZIELE)) a.blur();
    });
}

// ============================================================================
// Conversion Performance — how much more often a deck makes the cut
// than the field does. Lives here rather than in app-tier-meta.js
// because two surfaces need it: the Global-EN panel and the archetype
// card. Computing it twice is how a deck ends up showing two different
// numbers on one page.
//
//   expected = Σ top8_count_weighted / Σ total_brought_weighted
//   cut(deck) = top8_count_weighted / total_brought_weighted
//   performance = cut / expected − 1
//
// The raw top-8 rate we already show ("6,3 %") is not interpretable
// on its own; "+14 % vs. the field" is. The expected rate is NEVER
// hardcoded: it moved from 7,23 % to 6,32 % in five days as
// tournaments came in, so it is summed from the loaded rows every
// time.
//
// Shrinkage is not optional. Raw, decks with two entries top the
// list — Terapagos Noctowl sat at +295 % on 0,5 of 2 appearances.
// K = 50 pseudo-appearances at the field average measured as the
// point where no deck under 20 appearances survives in the top 5
// while real signal still gets through (K = 25 left two-entry decks
// up there; K = 100 pushed Toxtricity Box, n = 52, down to +43 %).
// It also matches PRIOR_GAMES in computeTierScore (app-tier-meta.js),
// so the project keeps one convention rather than two.
const CONV_PRIOR = 50;      // pseudo-appearances at the field average
const CONV_THIN_N = 50;     // below this the estimate leans on the prior
const CONV_MIN_N = 20;      // below this a deck is not worth ranking

/* ── EIN Tor fuer alle Ansichten ──────────────────────────────────
 *
 * online_tournament_top8_decks.csv fuehrt zwei Sorten Zahlen:
 *
 *   total_brought_weighted / top8_count_weighted  — nach AKTUALITAET
 *       gewichtet (Turniere bis 7 Tage zaehlen 1,0, aeltere 0,5)
 *   total_brought / top8_count                    — schlicht GEZAEHLT
 *
 * Beide sind richtig. Falsch ist nur, wenn zwei Ansichten derselben
 * Seite verschiedene nehmen: der Betreiber am 02.09.2026, vor einer
 * Startseitenkachel und einer Tabellenzeile mit demselben Deck und
 * zwei Zahlen — "zwei Ansichten, dieselbe Zahl, zwei Regeln".
 *
 * Danach ist das dreimal einzeln repariert worden, und beim dritten Mal
 * fand die Abnahme eine VIERTE Ansicht (die Archetyp-Karte), die noch
 * die alte Zahl zeigte, und ein LOCKERERES Tor in der fuenften
 * (app-tier-meta.js: es prueft nur die Summe, nicht jede Zeile). Vier
 * Kopien einer Regel sind keine Regel.
 *
 * Deshalb steht sie ab dem 02.09.2026 genau hier, neben der Funktion,
 * die alle Ansichten ohnehin schon teilen.
 *
 * Alles oder nichts, und zwar je ZEILE: eine einzige kaputte
 * Scraper-Zeile schaltet den ganzen Block auf die gewichtete Spalte
 * zurueck. Halb gezaehlt und halb gewichtet waere schlimmer als beides
 * einzeln — dann stuenden die Zahlen wieder nebeneinander, ohne dass
 * jemand die Naht sieht.
 */
function gezaehlteZeilen(rows) {
    const ganzeZahl = (v) => /^\d+$/.test(String(v == null ? '' : v).trim());
    const num = (v) => parseLocaleNumber(v || '0', 0);
    const brauchbar = (r) => ganzeZahl(r.total_brought) && ganzeZahl(r.top8_count)
        && num(r.total_brought) > 0
        && num(r.top8_count) <= num(r.total_brought);
    const hatRoh = !!rows && rows.length > 0 && rows.every(brauchbar);
    if (!hatRoh) return { zeilen: rows || [], hatRoh: false };
    /* Dieselben Zeilen, nur mit den gezaehlten Spalten an der Stelle der
     * gewichteten. Kein zweiter Rechenweg: computeConversionPerformance
     * bleibt eine Funktion, und Glaettung, Mindeststichprobe und
     * Rangfolge gelten unveraendert. */
    return {
        hatRoh: true,
        zeilen: rows.map(r => Object.assign({}, r, {
            total_brought_weighted: r.total_brought,
            top8_count_weighted: r.top8_count,
        })),
    };
}

function computeConversionPerformance(rows) {
    const num = (v) => parseLocaleNumber(v || '0', 0);
    let totalBrought = 0, totalTop8 = 0;
    for (const r of rows) {
        totalBrought += num(r.total_brought_weighted);
        totalTop8 += num(r.top8_count_weighted);
    }
    const expected = totalBrought > 0 ? totalTop8 / totalBrought : 0;
    const decks = [];
    if (expected > 0) {
        for (const r of rows) {
            const brought = num(r.total_brought_weighted);
            if (brought <= 0) continue;
            const top8 = num(r.top8_count_weighted);
            const smoothed = (top8 + CONV_PRIOR * expected) / (brought + CONV_PRIOR);
            decks.push({
                name: r.deck_name,
                brought,
                top8,
                rawPct: ((top8 / brought) / expected - 1) * 100,
                perfPct: (smoothed / expected - 1) * 100,
                thin: brought < CONV_THIN_N,
            });
        }
    }
    return { expected, totalBrought, totalTop8, decks };
}
/**
 * Wie gross ist das Feld wirklich, wenn nur ein Teil davon gelistet ist?
 *
 * Limitless fuehrt alles unterhalb seiner Namensschwelle als "Other" und
 * der Scraper laesst diese Zeile weg
 * (backend/scrapers/limitless_online_scraper.py). Die verbleibenden
 * Anteile summieren sich deshalb nicht auf 100, sondern am 20.08.2026 auf
 * 96,19 %, und der Nenner, gegen den Limitless gerechnet hat, steht
 * nirgends in der Datei. Ohne ihn zeigte der Donut fuer Mega Excadrill
 * 8,1 %, die Tabelle daneben 7,75 % — dieselbe Groesse, zwei Zahlen.
 *
 * Geteilt wird NICHT (Listen / Anteilssumme haengt an der Rundung der
 * Summe und liegt um mehrere Listen daneben). Stattdessen grenzt jede
 * Zeile den Nenner exakt ein: der Anteil ist auf zwei Nachkommastellen
 * gerundet, also gilt
 *
 *     N ∈ [ count / (s + 0,005) , count / (s − 0,005) ]
 *
 * Der Schnitt ueber alle Zeilen war am 20.08.2026 1,4 Listen breit:
 * [27.356,9 ; 27.358,3] bei 26.319 gelisteten. Gibt es keine brauchbare
 * Eingrenzung, kommt 0 zurueck — dann faellt der Aufrufer auf die Summe
 * zurueck und schreibt keine Zahl hin, die er nicht belegen kann.
 *
 * EINE ZEILE DARF NICHT ALLES KIPPEN (03.09.2026).
 *
 * Der harte Schnitt ueber ALLE Zeilen tat aber genau das. Am 03.09.2026
 * lieferte der Wochenlauf Wailord mit 112 Listen bei 0,28 % — daraus
 * folgt N >= 39.298, waehrend Alakazam Dudunsparce (2.259 bei 5,77 %)
 * N <= 39.185 verlangt. Zwei Zeilen, kein gemeinsames N, Rueckgabe 0 —
 * und der Donut verlor seinen Nenner, obwohl 134 der 135 Zeilen sich
 * einig waren. limitless_meta_stats.json meldete 39.181, also genau das,
 * worauf sich die 134 einigten.
 *
 * Die Ursache liegt in der Quelle, nicht in der Rechnung: 112/39.181 =
 * 0,2859 %, was zu 0,29 gerundet haette. Mit 111 Listen waeren es
 * 0,2833 % und damit die angezeigten 0,28. Zwischen dem Lesen der
 * Anteilsspalte und dem Lesen der Zahl ist dort eine Liste dazugekommen.
 * Auf einer Seite, die sich waehrend des Abrufs weiterdreht, ist das
 * normal und wird wieder vorkommen.
 *
 * Deshalb schneidet die Rechnung jetzt nicht mehr blind, sondern sucht
 * das N, auf das sich die MEISTEN Zeilen einigen — ein Durchlauf ueber
 * die sortierten Intervallgrenzen. Zeilen, die dagegenstehen, fallen
 * heraus und werden gezaehlt. Sind es mehr als ein Fuenftel, ist die
 * Datei wirklich uneinig und die Rueckgabe bleibt 0. Die Schaerfe der
 * Methode geht dabei nicht verloren: der gefundene Bereich ist der
 * Schnitt der uebereinstimmenden Zeilen, nicht ein Mittelwert.
 *
 * @param {Array<{anteil:number,anzahl:number}>} zeilen
 * @returns {number} gerundete Feldgroesse, oder 0
 */
function feldGroesseAusAnteilen(zeilen) {
    let gelistet = 0, anteilSumme = 0;
    const marken = [];   // {x, d} — d=+1 Intervallbeginn, d=-1 Intervallende
    let intervalle = 0;
    for (const z of (zeilen || [])) {
        const s = Number(z && z.anteil) || 0;
        const c = Number(z && z.anzahl) || 0;
        if (!(c > 0)) continue;
        gelistet += c;
        anteilSumme += s;
        if (!(s > 0.005)) continue;
        const u = c / ((s + 0.005) / 100);
        const o = c / ((s - 0.005) / 100);
        if (!(u > 0) || !isFinite(o) || o < u) continue;
        marken.push({ x: u, d: 1 }, { x: o, d: -1 });
        intervalle++;
    }
    if (!(anteilSumme > 50) || anteilSumme >= 99.5) return 0;
    if (!intervalle) return 0;

    /* Beginn vor Ende bei gleicher Koordinate: zwei Intervalle, die sich
       nur in einem Punkt beruehren, gelten als ueberlappend. Andernfalls
       zaehlte ein exakt anschliessendes Intervall nicht mit. */
    marken.sort((a, b) => (a.x - b.x) || (b.d - a.d));
    let offen = 0, best = 0, bestVon = 0, bestBis = 0;
    for (let i = 0; i < marken.length; i++) {
        offen += marken[i].d;
        if (marken[i].d === 1 && offen > best) {
            best = offen;
            bestVon = marken[i].x;
            // Das Ende des maximalen Bereichs ist die naechste schliessende Marke.
            let j = i + 1;
            while (j < marken.length && marken[j].d === 1) j++;
            bestBis = j < marken.length ? marken[j].x : marken[i].x;
        }
    }
    // Mehr als ein Fuenftel Widerspruch heisst: die Datei ist uneinig,
    // nicht die Quelle unruhig. Dann lieber keine Zahl.
    if (best < Math.ceil(intervalle * 0.8)) return 0;
    if (!(bestBis >= bestVon)) return 0;
    const n = Math.round((bestVon + bestBis) / 2);
    return n > gelistet ? n : 0;
}
window.feldGroesseAusAnteilen = feldGroesseAusAnteilen;

window.computeConversionPerformance = computeConversionPerformance;
window.gezaehlteZeilen = gezaehlteZeilen;
window.CONV_PRIOR = CONV_PRIOR;
window.CONV_THIN_N = CONV_THIN_N;
window.CONV_MIN_N = CONV_MIN_N;

/**
 * Escape a string for safe interpolation into HTML text content.
 *
 * For attribute values prefer `escapeHtmlAttr` (declared elsewhere in
 * this file) which also escapes quotes. This helper handles the
 * common case of `${variable}` inside backtick-templated HTML where
 * the variable becomes visible text — five files had a local copy
 * each, this is the single source.
 */
// Es gab davon zwei: diese hier und eine gleichnamige in
// app-current-meta-analysis.js, beide auf oberster Ebene. Die andere
// lud spaeter und gewann still - sie maskierte fuenf Zeichen statt
// drei, dafuer wurde aus escapeHtml(null) der sichtbare Text "null".
// Diese Fassung ist die Vereinigung beider: fuenf Zeichen, und leer
// bleibt leer.
function escapeHtml(s) {
    return String(s ?? '').replace(/[&<>"']/g, c => ({
        '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;',
    }[c]));
}
window.escapeHtml = escapeHtml;

/**
 * Build the HTML string for a `.empty-state` panel — the unified
 * empty-state slot the 2026-06-10 audit specced. Pass an opts object;
 * everything is optional.
 *
 *   getEmptyStateHtml({
 *     title: 'Your wishlist is empty',
 *     body:  'Find cards from the Card Database and tap the heart.',
 *     cta:   { label: 'Find Cards', onclick: "switchTab('cards')" },
 *     icon:  'heart',   // 'heart' | 'deck' | 'sparkles' | undefined
 *   })
 *
 * The icon set is deliberately tiny (3 SVGs) — adding more is a 4-line
 * patch but anything more than that is bikeshedding for an empty state.
 * Title goes through innerHTML (so emoji + light formatting like `<em>`
 * survive), but the values are author-controlled — DO NOT pass user
 * input here without escapeHtml first.
 */
function getEmptyStateHtml(opts) {
    const o = Object.assign({ title: '', body: '', cta: null, cta2: null, icon: '' }, opts || {});
    const icons = {
        heart:    '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M20.84 4.61a5.5 5.5 0 0 0-7.78 0L12 5.67l-1.06-1.06a5.5 5.5 0 0 0-7.78 7.78l1.06 1.06L12 21.23l7.78-7.78 1.06-1.06a5.5 5.5 0 0 0 0-7.78z"/></svg>',
        deck:     '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="4" width="18" height="16" rx="2"/><path d="M8 8h8M8 12h8M8 16h5"/></svg>',
        sparkles: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M12 3v4M12 17v4M3 12h4M17 12h4M5.6 5.6l2.8 2.8M15.6 15.6l2.8 2.8M5.6 18.4l2.8-2.8M15.6 8.4l2.8-2.8"/></svg>',
    };
    const iconHtml = o.icon && icons[o.icon]
        ? '<div class="empty-state__icon" aria-hidden="true">' + icons[o.icon] + '</div>'
        : '';
    const titleHtml = o.title ? '<h4 class="empty-state__title">' + o.title + '</h4>' : '';
    const bodyHtml  = o.body  ? '<p class="empty-state__body">' + o.body + '</p>' : '';
    // Two CTAs, because one empty state can have two legitimate next steps:
    // an empty wishlist is reached both by "I want to browse for cards" and
    // by "someone sent me a list", and offering only the first sent the
    // second user to the wrong tab.
    const btn = (c) => c
        ? '<button class="empty-state__cta"' + (c.onclick ? ' onclick="' + c.onclick + '"' : '') + '>' + (c.label || 'OK') + '</button>'
        : '';
    const ctaHtml = btn(o.cta) + btn(o.cta2);
    return '<div class="empty-state" role="status" aria-live="polite">' + iconHtml + titleHtml + bodyHtml + ctaHtml + '</div>';
}
/**
 * Ein Deck, das dreimal in der Liste steht (20.08.2026).
 *
 * Die City-League-Quelle schreibt die Pokemon eines Archetyps in
 * wechselnder Reihenfolge. Gemessen am letzten vollstaendigen Datenstand
 * (304 Archetypen): 38 Namen sind ein zweiter Schreibweg eines bereits
 * vorhandenen. "Ogerpon Raging-Bolt" (78 Listen) und "Raging-Bolt
 * Ogerpon" (31) sind ein Deck; "Mega Venusaur Ogerpon" (144) und
 * "Ogerpon Mega Venusaur" (70) auch. Zusammengelegt bleiben 266 statt
 * 304 Archetypen — und ein Deck steht nicht mehr gleichzeitig in Tier 2
 * und Tier 3.
 *
 * Der Schluessel sortiert AUSSCHLIESSLICH die Woerter. Er entfernt
 * nichts. Das ist der Punkt: ein naives Streichen von "Mega" wuerde
 * Mega Greninja mit Greninja verschmelzen, Mega Gengar mit Gengar und
 * Mega Feraligatr mit Feraligatr — drei verschiedene Decks je Paar,
 * gemessen und verworfen. Gegenprobe am selben Datenstand: keine der 38
 * Gruppen mischt einen Mega-Namen mit einem Nicht-Mega-Namen.
 *
 * Der Schluessel ist NICHT zum Nachschlagen in anderen Dateien gedacht.
 * Wer Kartendaten zu einem Archetyp holt, braucht den Originalnamen.
 */
function archetypSchreibwegSchluessel(name) {
    return String(name || '')
        .trim()
        .toLowerCase()
        .split(/\s+/)
        .filter(Boolean)
        .sort()
        .join(' ');
}

/**
 * Legt Zeilen zusammen, die denselben Schreibweg-Schluessel tragen.
 *
 * `zaehl` liest die Stueckzahl einer Zeile, `verschmelze(ziel, quelle)`
 * addiert eine Zeile auf die Zielzeile. Angezeigt wird der Name der
 * groessten Zeile — die haeufigste Schreibweise, nicht die erste.
 * Zurueck kommt { zeilen, gruppen, zusammengelegt }, damit die Seite
 * sagen kann, was sie getan hat, statt es still zu tun.
 */
function legeSchreibwegeZusammen(zeilen, zaehl, verschmelze) {
    const nach = new Map();
    let zusammengelegt = 0, gruppen = 0;
    (zeilen || []).forEach(z => {
        const name = (z && (z.archetype || z.deck_name || z.name)) || '';
        const k = archetypSchreibwegSchluessel(name);
        if (!k) return;
        const vorhanden = nach.get(k);
        if (!vorhanden) { nach.set(k, { haupt: z, teile: [z] }); return; }
        vorhanden.teile.push(z);
        zusammengelegt++;
        if (vorhanden.teile.length === 2) gruppen++;
    });
    const raus = [];
    for (const eintrag of nach.values()) {
        if (eintrag.teile.length === 1) { raus.push(eintrag.teile[0]); continue; }
        // Die haeufigste Schreibweise fuehrt.
        const sortiert = [...eintrag.teile].sort((a, b) => zaehl(b) - zaehl(a));
        const ziel = sortiert[0];
        sortiert.slice(1).forEach(q => verschmelze(ziel, q));
        raus.push(ziel);
    }
    return { zeilen: raus, gruppen, zusammengelegt };
}

window.archetypSchreibwegSchluessel = archetypSchreibwegSchluessel;
window.legeSchreibwegeZusammen = legeSchreibwegeZusammen;

window.getEmptyStateHtml = getEmptyStateHtml;

/**
 * Mittlere Deckgroesse einer Kartenauswahl — die Zahl hinter dem
 * Schraegstrich in "Karten im Deck (verschiedene / Ø-Liste)".
 *
 * Vorher summierten Current Meta und City League `max_count`. Das ist
 * die groesste je gesehene Kopienzahl pro Karte, aufaddiert ueber alle
 * Karten des Archetyps — eine Zahl, die kein Deck je hatte. Mega
 * Excadrill meldete so 101 Karten, N's Zoroark 106, Toucannon 183. Ein
 * Deck hat 60. Die Beschriftung sagte "Gesamt" und meinte damit etwas,
 * das keine Deckliste beschreibt.
 *
 * Richtig ist die Summe der ungerundeten Mittelwerte je Karte
 * (`average_count_overall` = Kopien ueber ALLE Listen des Archetyps,
 * nicht nur ueber die, die die Karte spielen). Gemessen ueber
 * data/current_meta_card_data.csv ergibt das je Archetyp exakt 60,00 —
 * genau die Deckgroesse, die es beschreiben soll. Past Meta rechnet
 * seit getPastMetaSummaryTotalCount() schon so; hier zieht der Rest
 * der Seite nach.
 *
 * Bei genau einer Liste gibt es keinen Mittelwert. Dort ist max_count
 * die echte Kopienzahl dieser einen Liste, und die Summe darueber ist
 * wieder 60.
 *
 * Rueckgabe { groesse, basis } statt einer nackten Zahl, damit die
 * Seite eine fehlende Datengrundlage anschreiben kann, statt eine 0
 * zu zeigen, die wie eine Messung aussieht.
 *   basis 'einzelliste' — aus max_count einer einzelnen Liste
 *   basis 'mittelwert'  — aus average_count_overall
 *   basis 'unbekannt'   — keine Zeile traegt einen Mittelwert
 *   basis 'leer'        — keine Karten
 */
function mittlereDeckGroesse(karten, anzahlListen) {
    if (!Array.isArray(karten) || karten.length === 0) {
        return { groesse: 0, basis: 'leer' };
    }
    if (!(anzahlListen > 0)) {
        anzahlListen = karten.reduce((m, k) => Math.max(
            m, parseInt((k && k.total_decks_in_archetype) || 0, 10) || 0), 0);
    }
    if (anzahlListen === 1) {
        return {
            groesse: karten.reduce((s, k) => s + (parseInt((k && k.max_count) || 0, 10) || 0), 0),
            basis: 'einzelliste'
        };
    }
    const zahl = (w) => (typeof parseLocaleNumber === 'function')
        ? parseLocaleNumber(w, 0)
        : (parseFloat(String(w == null ? '' : w).replace(',', '.')) || 0);
    let summe = 0, mitMittelwert = 0;
    karten.forEach(k => {
        const a = zahl(k && (k.average_count_overall != null ? k.average_count_overall : k.card_count));
        if (a > 0) { summe += a; mitMittelwert++; }
    });
    if (mitMittelwert === 0) {
        // Kein Mittelwert in den Daten. Lieber nichts sagen als
        // max_count als Deckgroesse ausgeben — das war der Fehler.
        return { groesse: 0, basis: 'unbekannt' };
    }
    return { groesse: summe, basis: 'mittelwert' };
}

/** "42 / 60" bzw. "42 / –", wenn die Daten keine Deckgroesse hergeben. */
function deckGroessenText(karten, anzahlListen) {
    const r = mittlereDeckGroesse(karten, anzahlListen);
    const rechts = (r.basis === 'unbekannt') ? '–' : String(Math.round(r.groesse));
    return { text: `${karten ? karten.length : 0} / ${rechts}`, rechts, basis: r.basis };
}

window.mittlereDeckGroesse = mittlereDeckGroesse;
window.deckGroessenText = deckGroessenText;

/* ── Kopien auf die Deckgroesse verteilen ─────────────────────────────
 *
 * BEFUND (30.08.2026): "Deckliste kopieren" rundete jede Karte einzeln
 * (`Math.round(average_count_overall)`) und legte die Ergebnisse
 * zusammen. Gemessen ueber alle 60 Archetypen in
 * data/current_meta_card_data.csv kommt dabei nur 10x eine 60 heraus;
 * die anderen 50 landen zwischen 41 und 61 — Dragapult bei 56,
 * Grimmsnarl Froslass bei 61. In der Zwischenablage steht dann eine
 * Liste, die PTCGL nicht annimmt.
 *
 * Dabei sind die Daten selbst exakt: die ROHE Summe der
 * average_count_overall ist in JEDEM der 60 Archetypen 60,00. Nicht die
 * Zahlen sind schief, sondern der Operator. Einzeln runden verliert die
 * Summe; das ist derselbe Fehler wie bei Sitzverteilungen, und die
 * Loesung ist dieselbe: erst abrunden, dann die uebrigen Plaetze nach
 * den groessten Resten vergeben (Hare/Niemeyer, "groesster Rest").
 *
 * Was die Funktion NICHT tut: eine Summe zurechtbiegen, die nicht passt.
 * Liegt die rohe Summe mehr als `toleranz` von der Deckgroesse entfernt,
 * bleibt es beim einzelnen Runden und `basis` sagt 'ungerundet'. Das
 * trifft z. B. den Sammeleimer "Other", der gar kein Deck ist.
 *
 * Obergrenzen bleiben gewahrt: hoechstens 4 Kopien je Karte, genau 1 je
 * ACE SPEC, Basis-Energie unbegrenzt. Kann die Deckgroesse damit nicht
 * erreicht werden, wird gemeldet statt gedrueckt.
 */
function verteileKopienAufDeckgroesse(karten, deckgroesse, optionen) {
    const opt = optionen || {};
    const toleranz = (opt.toleranz != null) ? opt.toleranz : 0.5;
    const ziel = (deckgroesse > 0) ? deckgroesse : 60;
    if (!Array.isArray(karten) || karten.length === 0) {
        return { kopien: [], basis: 'leer', summe: 0 };
    }
    const zahl = (w) => (typeof parseLocaleNumber === 'function')
        ? parseLocaleNumber(w, 0)
        : (parseFloat(String(w == null ? '' : w).replace(',', '.')) || 0);

    const roh = karten.map(k => Math.max(0, zahl(opt.wert ? opt.wert(k) : k)));
    const rohSumme = roh.reduce((s, x) => s + x, 0);

    // Obergrenze je Karte. Basis-Energie ist von der Vierer-Regel
    // ausgenommen, ACE SPEC darf genau einmal ins Deck.
    const grenze = karten.map((k, i) => {
        if (opt.grenze) return opt.grenze(k, i);
        const name = (k && (k.card_name || k.name)) || '';
        const typ = String((k && (k.type || k.card_type)) || '');
        if (typeof window !== 'undefined' && typeof window.isAceSpec === 'function'
            && window.isAceSpec(name)) return 1;
        if (/basic\s+energy/i.test(typ)) return Infinity;
        return 4;
    });

    if (Math.abs(rohSumme - ziel) > toleranz) {
        // Nicht zurechtbiegen — die Summe passt schon in den Daten nicht.
        return {
            kopien: roh.map((x, i) => Math.min(Math.round(x), grenze[i])),
            basis: 'ungerundet',
            summe: rohSumme
        };
    }

    const boden = roh.map((x, i) => Math.min(Math.floor(x), grenze[i]));
    let vergeben = boden.reduce((s, x) => s + x, 0);
    const reste = roh.map((x, i) => ({ i, rest: x - Math.floor(x) }));
    // Groesster Rest zuerst; bei Gleichstand der groessere Rohwert, damit
    // die Reihenfolge der Eingabe das Ergebnis nicht bestimmt.
    reste.sort((a, b) => (b.rest - a.rest) || (roh[b.i] - roh[a.i]) || (a.i - b.i));

    let runde = 0;
    while (vergeben < ziel && runde < 1000) {
        let etwasVergeben = false;
        for (const r of reste) {
            if (vergeben >= ziel) break;
            if (boden[r.i] < grenze[r.i]) {
                boden[r.i] += 1;
                vergeben += 1;
                etwasVergeben = true;
            }
        }
        if (!etwasVergeben) break;   // alle an der Obergrenze
        runde++;
    }

    return {
        kopien: boden,
        basis: (vergeben === ziel) ? 'verteilt' : 'obergrenze',
        summe: vergeben
    };
}

window.verteileKopienAufDeckgroesse = verteileKopienAufDeckgroesse;
