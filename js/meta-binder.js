(function () {
    'use strict';

    function mbText(key, fallback) {
        if (typeof t === 'function') {
            const translated = t(key);
            if (translated && translated !== key) return translated;
        }
        return fallback;
    }

    function normalizeArchetypeKey(value) {
        return String(value || '')
            .toLowerCase()
            .replace(/['\u2019\u2018`]s\b/g, '').replace(/['\u2019\u2018`]/g, '')
            .replace(/\bmega\b/g, '')
            .replace(/\s+/g, ' ')
            .trim();
    }

    function tokenizeArchetypeNameForMatch(value) {
        const stopWords = new Set(['ex', 'gx', 'v', 'vmax', 'vstar', 'radiant', 'prism', 'star', 'mega', 'box', 'lead', 'deck']);
        const cleaned = String(value || '')
            .toLowerCase()
            .replace(/['’]s\b/g, '')
            .replace(/[^a-z0-9\s-]/g, ' ')
            .replace(/\s+/g, ' ')
            .trim();

        return cleaned
            .split(' ')
            .map(token => token.trim())
            .filter(token => token.length > 1 && !stopWords.has(token));
    }

    function getTopArchetypesFromRows(rows, limit) {
        if (!Array.isArray(rows) || rows.length === 0) return [];

        const archetypeMap = new Map();
        rows.forEach(row => {
            const archetypeName = String(row.archetype || row.deck_name || '').trim();
            if (!archetypeName) return;

            const key = normalizeArchetypeKey(archetypeName);
            const rowCount = parseInt(row.total_decks_in_archetype || row.new_count || 0, 10) || 0;
            const current = archetypeMap.get(key);

            if (!current) {
                archetypeMap.set(key, {
                    name: archetypeName,
                    deckCount: rowCount,
                    rowCount: 1
                });
            } else {
                current.deckCount = Math.max(current.deckCount, rowCount);
                current.rowCount += 1;
            }
        });

        return Array.from(archetypeMap.values())
            .map(entry => ({
                name: entry.name,
                score: entry.deckCount > 0 ? entry.deckCount : entry.rowCount
            }))
            .sort((a, b) => {
                if (b.score !== a.score) return b.score - a.score;
                return a.name.localeCompare(b.name);
            })
            .slice(0, limit)
            .map(entry => entry.name);
    }

    async function getTopCurrentMetaArchetypes(limit) {
        const comparisonRows = await loadCSV('limitless_online_decks_comparison.csv').catch(() => []);
        if (Array.isArray(comparisonRows) && comparisonRows.length > 0) {
            const exactMap = new Map();
            comparisonRows.forEach(row => {
                const name = String(row.deck_name || '').trim();
                if (!name) return;
                const rank = parseInt(String(row.new_rank || '').trim(), 10);
                const share = window.parseLocaleNumber(row.new_share || '', 0);
                exactMap.set(name.toLowerCase(), {
                    rank: Number.isFinite(rank) ? rank : null,
                    share: Number.isFinite(share) ? share : null
                });
            });
            window._metaBinderCurrentMetaExactMap = exactMap;

            const ranked = comparisonRows
                .map(row => ({
                    name: String(row.deck_name || '').trim(),
                    rank: parseInt(String(row.new_rank || '').trim(), 10),
                    count: parseInt(String(row.new_count || '').trim(), 10) || 0
                }))
                .filter(item => item.name)
                .sort((a, b) => {
                    const rankA = Number.isFinite(a.rank) ? a.rank : 9999;
                    const rankB = Number.isFinite(b.rank) ? b.rank : 9999;
                    if (rankA !== rankB) return rankA - rankB;
                    if (b.count !== a.count) return b.count - a.count;
                    return a.name.localeCompare(b.name);
                });

            const deduped = [];
            const seen = new Set();
            ranked.forEach(item => {
                const key = normalizeArchetypeKey(item.name);
                if (seen.has(key)) return;
                seen.add(key);
                deduped.push(item.name);
            });

            if (deduped.length > 0) return deduped.slice(0, limit);
        }

        const currentMetaRows = Array.isArray(window.currentMetaAnalysisData) ? window.currentMetaAnalysisData : [];
        const currentMetaLiveRows = currentMetaRows.filter(row => String(row.meta || '').trim().toLowerCase() === 'meta live');
        return getTopArchetypesFromRows(currentMetaLiveRows.length > 0 ? currentMetaLiveRows : currentMetaRows, limit);
    }

    async function getTopCityArchetypes(comparisonFile, fallbackRows, limit) {
        const comparisonRows = await loadCSV(comparisonFile).catch(() => []);
        if (Array.isArray(comparisonRows) && comparisonRows.length > 0) {
            const ranked = comparisonRows
                .map(row => ({
                    name: String(row.archetype || row.deck_name || '').trim(),
                    rank: parseInt(String(row.new_rank || '').trim(), 10),
                    count: parseInt(String(row.new_count || row.total_decks || row.count || 0).trim(), 10) || 0
                }))
                .filter(item => item.name)
                .sort((a, b) => {
                    const rankA = Number.isFinite(a.rank) ? a.rank : Number.MAX_SAFE_INTEGER;
                    const rankB = Number.isFinite(b.rank) ? b.rank : Number.MAX_SAFE_INTEGER;
                    if (rankA !== rankB) return rankA - rankB;
                    if (b.count !== a.count) return b.count - a.count;
                    return a.name.localeCompare(b.name);
                });

            const deduped = [];
            const seen = new Set();
            ranked.forEach(item => {
                const key = normalizeArchetypeKey(item.name);
                if (seen.has(key)) return;
                seen.add(key);
                deduped.push(item.name);
            });

            if (deduped.length > 0) return deduped.slice(0, limit);
        }

        return getTopArchetypesFromRows(fallbackRows, limit);
    }

    function getCurrentMetaFormatLabelFromRows(rows) {
        const setOrderMap = window.setOrderMap || {};
        const mappedCodes = (Array.isArray(rows) ? rows : []).map(row => {
            const rawSet = String(row.set_code || row.set || '').trim();
            if (!rawSet) return '';
            if (typeof mapSetCodeToMetaFormat === 'function') {
                return String(mapSetCodeToMetaFormat(rawSet) || rawSet).trim();
            }
            return rawSet;
        }).filter(Boolean);

        if (mappedCodes.length === 0) return (typeof window !== 'undefined' && typeof window.getCurrentMetaFormat === 'function' && window.getCurrentMetaFormat()) || 'TEF-POR';

        const uniqueCodes = [...new Set(mappedCodes)];
        uniqueCodes.sort((a, b) => {
            const [prefixA, suffixA] = String(a).split('-');
            const [prefixB, suffixB] = String(b).split('-');
            const orderA = setOrderMap[suffixA] || setOrderMap[prefixA] || 0;
            const orderB = setOrderMap[suffixB] || setOrderMap[prefixB] || 0;
            if (orderA !== orderB) return orderB - orderA;
            return String(a).localeCompare(String(b));
        });

        return uniqueCodes[0] || (typeof window !== 'undefined' && typeof window.getCurrentMetaFormat === 'function' && window.getCurrentMetaFormat()) || 'TEF-POR';
    }

    function getCardsForArchetypeSource(archetype, sourceKey) {
        const wanted = normalizeArchetypeKey(archetype);
        if (!wanted) return [];

        const sourceMap = {
            'current-meta': window.currentMetaAnalysisData,
            'city-current': window.cityLeagueAnalysisDataCurrent || window.cityLeagueAnalysisData,
            'city-past': window.cityLeagueAnalysisDataPast || window.cityLeagueAnalysisM3Data || []
        };

        const rows = sourceMap[sourceKey];
        if (!Array.isArray(rows) || rows.length === 0) return [];
        const exactRows = rows.filter(row => normalizeArchetypeKey(row.archetype) === wanted);
        if (exactRows.length > 0) return exactRows;

        // Fuzzy fallback for naming drifts across sources (e.g. "N's Zoroark" vs "Zoroark", "Rocket's Mewtwo" vs "Rocket Mewtwo Ex").
        const targetTokens = tokenizeArchetypeNameForMatch(archetype);
        if (targetTokens.length === 0) return [];

        const uniqueNames = [...new Set(rows.map(row => String(row.archetype || '').trim()).filter(Boolean))];
        let bestName = '';
        let bestScore = -1;

        uniqueNames.forEach(name => {
            const candidateTokens = tokenizeArchetypeNameForMatch(name);
            if (candidateTokens.length === 0) return;

            const overlap = targetTokens.filter(token => candidateTokens.includes(token)).length;
            if (overlap === 0) return;

            const missing = targetTokens.length - overlap;
            const extras = candidateTokens.length - overlap;
            const score = (overlap * 100) - (missing * 10) - extras;

            if (score > bestScore) {
                bestScore = score;
                bestName = name;
            }
        });

        if (!bestName) return [];
        return rows.filter(row => String(row.archetype || '').trim() === bestName);
    }

    function resolveCityLeagueDisplayPrint(name, set, number) {
        const rawName = String(name || '').trim();
        const rawSet = String(set || '').trim();
        const rawNumber = String(number || '').trim();

        if (typeof getPreferredVersionForCard === 'function') {
            const preferred = getPreferredVersionForCard(rawName, rawSet, rawNumber);
            if (preferred && preferred.set && preferred.number) {
                return {
                    name: String(preferred.name || preferred.name_en || rawName).trim(),
                    set: String(preferred.set).trim(),
                    number: String(preferred.number).trim()
                };
            }
        }

        // Legacy fallback for JP-only set codes (M3/M4/etc): pick any non-M* EN print by name.
        if (/^M\d+$/i.test(rawSet) && Array.isArray(window.allCardsDatabase)) {
            const normalizedTarget = rawName.toLowerCase();
            const getCardName = (card) => String(card.name_en || card.name || '').trim().toLowerCase();
            let candidates = window.allCardsDatabase.filter(card =>
                getCardName(card) === normalizedTarget &&
                !/^M\d+$/i.test(String(card.set || '').trim())
            );

            // Fuzzy fallback for JP special energies with slightly different EN names
            // e.g. "Growth Grass Energy" → "Growing Grass Energy", "Telepath Psychic Energy" → "Telepathic Psychic Energy"
            if (candidates.length === 0) {
                const energySuffix = normalizedTarget.match(/((?:grass|fire|water|lightning|psychic|fighting|darkness|metal|fairy|dragon)\s+energy)$/i);
                if (energySuffix) {
                    const suffix = energySuffix[1].toLowerCase();
                    candidates = window.allCardsDatabase.filter(card => {
                        const cName = getCardName(card);
                        const cType = String(card.type || '').trim().toLowerCase();
                        return cName.endsWith(suffix) && cName !== normalizedTarget &&
                            cType.includes('special energy') && !/^M\d+$/i.test(String(card.set || '').trim());
                    });
                }
            }

            if (candidates.length > 0) {
                const setOrder = window.setOrderMap || {};
                const best = candidates.slice().sort((a, b) => {
                    const orderA = setOrder[a.set] || 0;
                    const orderB = setOrder[b.set] || 0;
                    if (orderA !== orderB) return orderB - orderA;
                    return String(a.number || '').localeCompare(String(b.number || ''));
                })[0];

                return {
                    name: String(best.name_en || best.name || rawName).trim(),
                    set: String(best.set || rawSet).trim(),
                    number: String(best.number || rawNumber).trim()
                };
            }
        }

        return { name: rawName, set: rawSet, number: rawNumber };
    }

    // ── Build canonical cardId matching collection format ──
    function buildCardId(name, set, number) {
        return `${String(name || '').trim()}|${String(set || '').trim()}|${String(number || '').trim()}`;
    }

    function normalizeIntlPrintRef(set, number) {
        return `${String(set || '').trim().toUpperCase()}-${String(number || '').trim().toUpperCase()}`;
    }

    function parseIntlPrintRef(ref) {
        const raw = String(ref || '').trim();
        if (!raw.includes('-')) return { set: '', number: '' };
        const idx = raw.indexOf('-');
        return {
            set: raw.slice(0, idx).trim(),
            number: raw.slice(idx + 1).trim()
        };
    }

    function getIntlFamilyInfo(name, set, number) {
        const refs = [];
        const cards = [];
        const setOrderMap = window.setOrderMap || {};
        const normSet = String(set || '').trim();
        const normNumber = String(number || '').trim();

        if (typeof getInternationalPrintsForCard === 'function') {
            const intlCards = getInternationalPrintsForCard(normSet, normNumber) || [];
            intlCards.forEach(card => {
                const cSet = String(card?.set || '').trim();
                const cNumber = String(card?.number || '').trim();
                if (!cSet || !cNumber) return;
                refs.push(normalizeIntlPrintRef(cSet, cNumber));
                cards.push(card);
            });
        }

        if (refs.length === 0) {
            refs.push(normalizeIntlPrintRef(normSet, normNumber));
        }

        const uniqueRefs = [...new Set(refs)].filter(ref => ref !== '-');
        uniqueRefs.sort((a, b) => {
            const pa = parseIntlPrintRef(a);
            const pb = parseIntlPrintRef(b);
            const oa = setOrderMap[pa.set] || setOrderMap[String(pa.set || '').toLowerCase()] || 0;
            const ob = setOrderMap[pb.set] || setOrderMap[String(pb.set || '').toLowerCase()] || 0;
            if (oa !== ob) return ob - oa;
            return String(pb.number || '').localeCompare(String(pa.number || ''));
        });

        const getRarityTier = (rarityValue) => {
            const r = String(rarityValue || '').toLowerCase().trim();

            // Empty rarity values are typically normal playable deck prints and must
            // never lose against ultra/secret variants.
            if (!r) return 4;

            // Common and Uncommon are both standard playable prints — same tier
            // so that set recency (newer set wins) breaks the tie.
            if (r.includes('uncommon')) return 1;
            if (r.includes('common')) return 1;

            // Low / regular rare tiers
            if (r === 'rare' || r.includes('holo rare') || r.includes('reverse holo')) return 5;

            // Mid-tier competitive shiny prints / mainline ex/v prints
            if (
                r.includes('double rare') ||
                r === 'ex' ||
                r === 'v' ||
                r.includes(' ex') ||
                r.includes(' v') ||
                r === 'dr'
            ) return 10;

            // Promos are from tins/boxes/events, not regular booster packs.
            // Prefer any regular pack rarity (including Double Rare for ex) over Promos.
            if (r.includes('promo')) return 11;

            // Upper-mid decorative but not top-end tiers
            if (
                r.includes('radiant') ||
                r.includes('amazing rare') ||
                r === 'ar' ||
                r.includes(' art rare')
            ) return 14;

            // High rarity / premium prints
            if (
                r.includes('illustration rare') ||
                r.includes('special illustration rare') ||
                r.includes('special illustration') ||
                r.includes('special art rare') ||
                r.includes('special art') ||
                r.includes('ultra rare') ||
                r.includes('hyper rare') ||
                r.includes('secret rare') ||
                r.includes('secret') ||
                r.includes('shiny') ||
                r === 'sr' ||
                r === 'ur' ||
                r === 'sar' ||
                r === 'chr' ||
                r === 'csr'
            ) return 20;

            // Unknown strings stay in a medium tier so they do not outrank low-rarity deck prints.
            return 9;
        };

        const familyCards = uniqueRefs
            .map(ref => {
                const parsed = parseIntlPrintRef(ref);
                const fromIntl = cards.find(card => normalizeIntlPrintRef(card?.set, card?.number) === ref);
                const record = fromIntl || findCardRecord(name, parsed.set, parsed.number);
                if (!record) return null;
                return {
                    card: record,
                    set: String(record.set || parsed.set || '').trim(),
                    number: String(record.number || parsed.number || '').trim(),
                    ref,
                    rarityTier: getRarityTier(record.rarity)
                };
            })
            .filter(Boolean);

        let selected = null;
        if (familyCards.length > 0) {
            const minTier = Math.min(...familyCards.map(item => item.rarityTier));
            selected = familyCards
                .filter(item => item.rarityTier === minTier)
                .sort((a, b) => {
                    const oa = setOrderMap[a.set] || setOrderMap[String(a.set || '').toLowerCase()] || 0;
                    const ob = setOrderMap[b.set] || setOrderMap[String(b.set || '').toLowerCase()] || 0;
                    if (oa !== ob) return ob - oa;
                    return String(a.number || '').localeCompare(String(b.number || ''));
                })[0];

        }

        const newestRef = selected ? selected.ref : (uniqueRefs[0] || normalizeIntlPrintRef(normSet, normNumber));
        const newest = parseIntlPrintRef(newestRef);
        const newestCard = selected ? selected.card : (cards.find(card =>
            normalizeIntlPrintRef(card?.set, card?.number) === newestRef
        ) || findCardRecord(name, newest.set, newest.number));

        return {
            refs: uniqueRefs,
            signature: uniqueRefs.join('|'),
            newestSet: newest.set || normSet,
            newestNumber: newest.number || normNumber,
            newestName: String(newestCard?.name || newestCard?.name_en || name || '').trim() || String(name || '').trim()
        };
    }

    // ── Core: collect max card counts across all target decks ──
    // options.thresholdPercent — usage % a card needs in at least one
    // selected archetype to enter the binder (default 70). ACE SPECs
    // always bypass the threshold (floor, never a cap — capping would
    // remove cards like Prime Catcher at 100% usage).
    function collectBinderCards(targetArchetypes, options) {
        const _optThreshold = options && Number.isFinite(options.thresholdPercent)
            ? options.thresholdPercent : 70;
        const thresholdPercent = Math.max(0, Math.min(100, _optThreshold));
        const intlFamilyCache = new Map();
        const setOrderMap = window.setOrderMap || {};

        function getGroupingRarityTier(rarityValue) {
            const r = String(rarityValue || '').toLowerCase().trim();
            if (!r) return 4;
            if (r.includes('uncommon')) return 2;
            if (r.includes('common')) return 1;
            if (r === 'rare' || r.includes('holo rare') || r.includes('reverse holo')) return 5;
            if (
                r.includes('double rare') ||
                r === 'ex' ||
                r === 'v' ||
                r.includes(' ex') ||
                r.includes(' v') ||
                r === 'dr'
            ) return 10;
            if (r.includes('promo')) return 11;
            if (
                r.includes('radiant') ||
                r.includes('amazing rare') ||
                r === 'ar' ||
                r.includes(' art rare')
            ) return 14;
            if (
                r.includes('illustration rare') ||
                r.includes('special illustration rare') ||
                r.includes('special illustration') ||
                r.includes('special art rare') ||
                r.includes('special art') ||
                r.includes('ultra rare') ||
                r.includes('hyper rare') ||
                r.includes('secret rare') ||
                r.includes('secret') ||
                r.includes('shiny') ||
                r === 'sr' ||
                r === 'ur' ||
                r === 'sar' ||
                r === 'chr' ||
                r === 'csr'
            ) return 20;
            return 9;
        }

        function getSetRecencyValue(setCode) {
            const code = String(setCode || '').trim();
            return setOrderMap[code] || setOrderMap[code.toLowerCase()] || 0;
        }

        function shouldPreferCandidatePrint(currentEntry, candidateEntry) {
            const currentTier = getGroupingRarityTier(currentEntry?.rarity);
            const candidateTier = getGroupingRarityTier(candidateEntry?.rarity);
            if (candidateTier !== currentTier) return candidateTier < currentTier;

            const currentSetOrder = getSetRecencyValue(currentEntry?.set);
            const candidateSetOrder = getSetRecencyValue(candidateEntry?.set);
            if (candidateSetOrder !== currentSetOrder) return candidateSetOrder > currentSetOrder;

            const currentNumber = parseCardNumberForSort(currentEntry?.number);
            const candidateNumber = parseCardNumberForSort(candidateEntry?.number);
            return candidateNumber < currentNumber;
        }

        function getCachedIntlFamilyInfo(name, set, number) {
            const key = `${String(name || '').trim()}|${String(set || '').trim()}|${String(number || '').trim()}`;
            if (intlFamilyCache.has(key)) return intlFamilyCache.get(key);
            const family = getIntlFamilyInfo(name, set, number);
            intlFamilyCache.set(key, family);
            return family;
        }

        function parseUsagePercent(row) {
            const inclusion = window.parseLocaleNumber(row.deck_inclusion_count || '', 0);
            const total = window.parseLocaleNumber(row.total_decks_in_archetype || '', 0);
            if (!Number.isNaN(inclusion) && !Number.isNaN(total) && total > 0) {
                return (inclusion / total) * 100;
            }

            const direct = String(row.percentage_in_archetype || row.usage_rate || row.usageRate || '').trim();
            if (direct) {
                const directNum = Number.parseFloat(direct.replace('%', '').replace(',', '.'));
                if (!Number.isNaN(directNum)) {
                    // CSV stores percentage already on 0..100 scale (including values like 0.95%).
                    return directNum;
                }
            }

            return 0;
        }

        function isAceSpecRow(row) {
            const rarity = String(row.rarity || '').toLowerCase();
            const group = String(row.group || '').toLowerCase();
            const flag = String(row.is_ace_spec || '').toLowerCase();
            // ACE SPECs are always Ultra Rare or higher — Common/Uncommon/Rare
            // can never be ACE SPEC. This guard is the collision protection
            // for the name lookup below (e.g. Master Ball DS 99 Uncommon vs
            // Master Ball TEF 153 ACE): verified 0 false positives across
            // the full 20k card DB with guard + name list combined.
            const nonAceRarities = ['common', 'uncommon', 'rare'];
            if (nonAceRarities.some(r => rarity === r)) return false;
            // Primary: canonical ACE SPEC name list (data/ace_specs.json via
            // window.isAceSpec — same source the whole app uses). The CSV
            // columns checked below are dead in the primary data source
            // (is_ace_spec is "No" on all rows, rarity never contains "ace",
            // there is no group column) — without the name lookup every ACE
            // SPEC under the usage threshold silently vanished from binders.
            if (typeof window.isAceSpec === 'function') {
                try {
                    const name = String(row.card_name || row.full_card_name || '').trim();
                    if (name && window.isAceSpec(name)) return true;
                } catch (_) { /* fall through to the legacy column checks */ }
            }
            // Fallback for when the async name list hasn't loaded (yet):
            // keeps today's behaviour instead of degrading to "nothing is ACE".
            return rarity.includes('ace spec') || group.includes('ace spec') || flag === 'yes' || flag === 'true';
        }

        // Map<cardId, { name, set, number, maxCount, decks: string[] }>
        const binderMap = new Map();

        targetArchetypes.forEach(target => {
            const archetype = String(target && target.name ? target.name : target || '').trim();
            const sourceKey = String(target && target.source ? target.source : 'current-meta');
            if (!archetype) return;

            const rows = getCardsForArchetypeSource(archetype, sourceKey);
            // Deduplicate by card_name within this archetype (take highest max_count)
            const deckCardMap = new Map();
            rows.forEach(row => {
                const rawName = String(row.card_name || row.full_card_name || '').trim();
                const rawSet = String(row.set_code || row.set || '').trim();
                const rawNumber = String(row.set_number || row.number || '').trim();
                const resolved = resolveCityLeagueDisplayPrint(rawName, rawSet, rawNumber);
                const name = resolved.name;
                const set = resolved.set;
                const number = resolved.number;
                if (!name) return;

                const isAceSpec = isAceSpecRow(row);
                const usagePercent = parseUsagePercent(row);
                if (!isAceSpec && usagePercent < thresholdPercent) return;

                const family = getCachedIntlFamilyInfo(name, set, number);
                const isPokemon = isPokemonTypeString(String(row.type || ''));
                const key = isPokemon
                    ? (family.signature || `${name}|${set}|${number}`)
                    : name.toLowerCase();
                const count = parseInt(row.max_count || row.count || 0, 10);
                const existing = deckCardMap.get(key);
                const candidateEntry = {
                    name: family.newestName || name,
                    set: family.newestSet || set,
                    number: family.newestNumber || number,
                    count,
                    familyRefs: family.refs,
                    type: String(row.type || '').trim(),
                    rarity: String(row.rarity || '').trim(),
                    isAceSpec,
                    isPokemon
                };

                if (!existing) {
                    deckCardMap.set(key, candidateEntry);
                    return;
                }

                existing.count = Math.max(existing.count, count);
                existing.isAceSpec = existing.isAceSpec || isAceSpec;
                if (!existing.type && candidateEntry.type) existing.type = candidateEntry.type;
                if (!existing.familyRefs?.length && candidateEntry.familyRefs?.length) existing.familyRefs = candidateEntry.familyRefs;

                if (shouldPreferCandidatePrint(existing, candidateEntry)) {
                    existing.name = candidateEntry.name;
                    existing.set = candidateEntry.set;
                    existing.number = candidateEntry.number;
                    existing.rarity = candidateEntry.rarity;
                } else if (!existing.rarity && candidateEntry.rarity) {
                    existing.rarity = candidateEntry.rarity;
                }
            });

            deckCardMap.forEach(({ name, set, number, count, familyRefs, type, rarity, isAceSpec, isPokemon }, key) => {
                const familyKey = `intl:${key}`;
                const entry = binderMap.get(familyKey);
                if (entry) {
                    entry.maxCount = Math.max(entry.maxCount, count);
                    if (!entry.decks.includes(archetype)) entry.decks.push(archetype);
                    if (!entry.type && type) entry.type = type;
                    if (shouldPreferCandidatePrint(entry, { set, number, rarity })) {
                        entry.name = name;
                        entry.set = set;
                        entry.number = number;
                        entry.rarity = rarity;
                    } else if (!entry.rarity && rarity) {
                        entry.rarity = rarity;
                    }
                    entry.isAceSpec = entry.isAceSpec || isAceSpec;
                    if (!entry.familyRefs?.length && Array.isArray(familyRefs)) entry.familyRefs = familyRefs;
                } else {
                    binderMap.set(familyKey, {
                        name, set, number,
                        familyRefs: Array.isArray(familyRefs) ? familyRefs : [],
                        maxCount: count,
                        decks: [archetype],
                        type,
                        rarity,
                        isAceSpec,
                        isPokemon
                    });
                }
            });
        });

        return binderMap;
    }

    // ── Delta: compare with collection and cached previous binder ──
    /**
     * Load the previous binder snapshot.
     * Logged-in users: from Firestore (cross-device).
     * Guest users: empty set (no comparison).
     */
    async function loadPreviousBinderIds() {
        const user = window.auth?.currentUser;
        if (user && window.db) {
            try {
                const doc = await window.db.collection('users').doc(user.uid).get();
                const data = doc.exists ? doc.data() : {};
                const arr = Array.isArray(data.metaBinderSnapshot) ? data.metaBinderSnapshot : [];
                const ts = data.metaBinderSnapshotDate || null;
                // Full card objects of the previous binder — the dropped-cards
                // diff needs name/set/number, which cannot be reconstructed
                // from the family-signature IDs (splitting those on '|' was
                // the old bug that rendered garbage in the dropped modal).
                const cards = Array.isArray(data.metaBinderCards) ? data.metaBinderCards : [];
                return { ids: new Set(arr), cards, date: ts, hasProfile: true };
            } catch (e) {
                console.warn('[MetaBinder] Firestore load failed, falling back to localStorage', e);
            }
        }
        // Guest: no comparison data
        return { ids: new Set(), cards: [], date: null, hasProfile: false };
    }

    /**
     * Save the current binder snapshot.
     * Logged-in users: to Firestore (IDs for comparison + full card defs for reload).
     */
    async function saveBinderSnapshot(cardIds, cards) {
        const arr = Array.from(cardIds);
        const user = window.auth?.currentUser;
        if (user && window.db) {
            try {
                const payload = {
                    metaBinderSnapshot: arr,
                    metaBinderSnapshotDate: new Date().toISOString()
                };
                // Save card definitions for "load last binder" feature
                if (Array.isArray(cards) && cards.length > 0) {
                    payload.metaBinderCards = cards.map(c => ({
                        cardId: c.cardId, name: c.name, set: c.set, number: c.number,
                        maxCount: c.maxCount, decks: c.decks || [], type: c.type || '',
                        rarity: c.rarity || '', isAceSpec: !!c.isAceSpec,
                        familyRefs: c.familyRefs || []
                    }));
                }
                await window.db.collection('users').doc(user.uid).update(payload);
            } catch (e) {
                console.warn('[MetaBinder] Firestore save failed', e);
            }
        }
    }

    /**
     * Recalculate ownership for a list of saved card definitions
     * using the current collection state.
     */
    function recalcOwnership(savedCards) {
        const collectionCounts = window.userCollectionCounts || new Map();
        const ownedByPrintRef = new Map();
        collectionCounts.forEach((qty, collKey) => {
            const ownedQty = parseInt(qty, 10) || 0;
            if (ownedQty <= 0) return;
            const parts = String(collKey || '').split('|');
            if (parts.length < 3) return;
            const ref = normalizeIntlPrintRef(parts[1], parts[2]);
            if (!ref || ref === '-') return;
            ownedByPrintRef.set(ref, (ownedByPrintRef.get(ref) || 0) + ownedQty);
        });
        function countOwnedIntlRefs(refs) {
            if (!Array.isArray(refs) || refs.length === 0) return 0;
            let total = 0;
            refs.forEach(ref => {
                const parsed = parseIntlPrintRef(ref);
                const normalized = normalizeIntlPrintRef(parsed.set, parsed.number);
                if (!normalized || normalized === '-') return;
                total += ownedByPrintRef.get(normalized) || 0;
            });
            return total;
        }
        return savedCards.map(c => {
            const exactCardId = buildCardId(c.name, c.set, c.number);
            const ownedExact = collectionCounts.get(exactCardId) || 0;
            const ownedIntlTotal = countOwnedIntlRefs(c.familyRefs);
            const needed = c.maxCount || 0;
            const effectiveOwned = ownedIntlTotal;
            const missing = Math.max(0, needed - effectiveOwned);
            const ownershipMode = ownedExact >= needed
                ? 'exact'
                : (ownedIntlTotal >= needed ? 'intl-complete' : 'missing');
            return {
                cardId: c.cardId, name: c.name, set: c.set, number: c.number,
                maxCount: needed, owned: effectiveOwned, ownedExact, ownedIntlTotal,
                missing, ownershipMode, isNew: false,
                decks: c.decks || [], type: c.type || '',
                rarity: c.rarity || '', isAceSpec: !!c.isAceSpec,
                familyRefs: c.familyRefs || []
            };
        });
    }

    /* UI-87 (03.10.2026, Tiefenanalyse N-14): der Leerzustand sagte
       „Meta-Binder noch nicht generiert", obwohl im Konto 215 gespeicherte
       Binder-Karten lagen. Jetzt: liegt ein gespeicherter Binder vor, nennt
       der Leerzustand Datum und Kartenzahl, und „Gespeicherten Binder
       laden" ist der Hauptknopf. Ein schon gezeichneter Binder bleibt
       unangetastet. */
    function leerzustandSetzen(grid, gespeichert) {
        if (!grid || !gespeichert || !(gespeichert.anzahl > 0)) return false;
        const leer = grid.querySelector('.deck-builder-empty-state');
        if (!leer) return false;
        const titel = leer.querySelector('.deck-builder-empty-title');
        const text = leer.querySelector('.deck-builder-empty-text');
        const laden = leer.querySelector('[onclick^="loadSavedMetaBinder"]');
        const bauen = leer.querySelector('[onclick^="buildMetaBinder"]');
        const de = typeof getLang === 'function' ? getLang() === 'de' : true;
        const datum = gespeichert.datum
            ? new Date(gespeichert.datum).toLocaleDateString(de ? 'de-DE' : 'en-US') : null;
        if (titel) titel.textContent = mbText('mb.savedTitle', 'Saved binder available');
        if (text) text.textContent = mbText('mb.savedText', '{n} cards, saved on {datum}.')
            .replace('{n}', String(gespeichert.anzahl)).replace('{datum}', datum || '?');
        if (laden) { laden.classList.add('btn-primary'); laden.classList.remove('btn-outline'); }
        if (bauen) { bauen.classList.add('btn-outline'); bauen.classList.remove('btn-primary'); }
        if (laden && bauen && laden.parentNode === bauen.parentNode) bauen.parentNode.insertBefore(laden, bauen);
        leer.dataset.gespeichert = String(gespeichert.anzahl);
        return true;
    }

    async function metaBinderLeerzustand() {
        const grid = document.getElementById('metaBinderGrid');
        if (!grid || !grid.querySelector('.deck-builder-empty-state')) return false;
        const user = window.auth?.currentUser;
        if (!user || !window.db) return false;
        try {
            const doc = await window.db.collection('users').doc(user.uid).get();
            const data = doc.exists ? doc.data() : {};
            const karten = Array.isArray(data.metaBinderCards) ? data.metaBinderCards : [];
            return leerzustandSetzen(grid, { anzahl: karten.length, datum: data.metaBinderSnapshotDate || null });
        } catch (e) {
            console.warn('[MetaBinder] gespeicherter Binder nicht lesbar:', e);
            return false;
        }
    }

    /**
     * Load the last saved Meta Binder from Firestore and render it.
     * Ownership is recalculated from the current collection.
     */
    async function loadSavedMetaBinder() {
        const user = window.auth?.currentUser;
        if (!user || !window.db) {
            showToast(mbText('mb.loginRequired', 'Please log in to load the last binder.'), 'warning');
            return;
        }
        try {
            showToast(mbText('mb.loadingSaved', 'Loading saved binder…'), 'info');
            const doc = await window.db.collection('users').doc(user.uid).get();
            const data = doc.exists ? doc.data() : {};
            const savedCards = Array.isArray(data.metaBinderCards) ? data.metaBinderCards : [];
            const savedDate = data.metaBinderSnapshotDate || null;
            if (savedCards.length === 0) {
                showToast(mbText('mb.noSaved', 'No saved binder found. Please generate first.'), 'warning');
                return;
            }
            const cards = recalcOwnership(savedCards);
            const delta = {
                cards,
                droppedCards: [],
                hasProfile: true,
                snapshotDate: savedDate
            };
            window._metaBinderDelta = delta;
            renderMetaBinder(delta);
            const dateStr = savedDate ? new Date(savedDate).toLocaleDateString(typeof getLang === 'function' && getLang() === 'de' ? 'de-DE' : 'en-US') : '?';
            showToast(mbText('mb.loadedSaved', `Saved binder loaded.`).replace('{date}', dateStr), 'success');
        } catch (e) {
            console.error('[MetaBinder] loadSavedMetaBinder failed', e);
            showToast(mbText('mb.loadError', 'Error loading binder.'), 'error');
        }
    }

    /**
     * Compute ownership + New/Dropped delta for a binder map.
     *
     * PURE with respect to persistence: this function only READS the
     * previous snapshot and never writes one. Callers that want the
     * result to become the new baseline call saveBinderSnapshot()
     * themselves. (The old version saved unconditionally, which made the
     * Meta Binder and the Custom Binder overwrite each other's Firestore
     * baseline on every generation — both share users/{uid}.metaBinderSnapshot.)
     *
     * options.previous — {ids:Set, cards:[], date, hasProfile} to diff
     * against; when omitted, the Meta Binder baseline is loaded from
     * Firestore. The Custom Binder passes its own localStorage-backed
     * baseline here instead of swapping storage keys around a shared
     * write (the old "cache key swap" protected nothing — the write
     * always went to Firestore).
     */
    async function computeDelta(binderMap, options) {
        const opts = options || {};
        const collectionCounts = window.userCollectionCounts || new Map();
        const ownedByPrintRef = new Map();

        collectionCounts.forEach((qty, collKey) => {
            const ownedQty = parseInt(qty, 10) || 0;
            if (ownedQty <= 0) return;
            const parts = String(collKey || '').split('|');
            if (parts.length < 3) return;
            const ref = normalizeIntlPrintRef(parts[1], parts[2]);
            if (!ref || ref === '-') return;
            ownedByPrintRef.set(ref, (ownedByPrintRef.get(ref) || 0) + ownedQty);
        });

        function countOwnedIntlRefs(refs) {
            if (!Array.isArray(refs) || refs.length === 0) return 0;
            let total = 0;
            refs.forEach(ref => {
                const parsed = parseIntlPrintRef(ref);
                const normalized = normalizeIntlPrintRef(parsed.set, parsed.number);
                if (!normalized || normalized === '-') return;
                total += ownedByPrintRef.get(normalized) || 0;
            });
            return total;
        }

        // Previous binder snapshot: caller-provided baseline, or the Meta
        // Binder's Firestore snapshot (empty for guests).
        const prev = opts.previous || await loadPreviousBinderIds();
        const previousIds = prev.ids instanceof Set ? prev.ids : new Set(prev.ids || []);
        const previousCards = Array.isArray(prev.cards) ? prev.cards : [];
        const hasProfile = !!prev.hasProfile;
        const snapshotDate = prev.date;

        const results = [];
        binderMap.forEach((entry, cardId) => {
            const exactCardId = buildCardId(entry.name, entry.set, entry.number);
            const ownedExact = collectionCounts.get(exactCardId) || 0;
            const ownedIntlTotal = countOwnedIntlRefs(entry.familyRefs);
            const needed = entry.maxCount;
            const effectiveOwned = ownedIntlTotal;
            const missing = Math.max(0, needed - effectiveOwned);
            const wasInPrevious = previousIds.has(cardId);
            const ownershipMode = ownedExact >= needed
                ? 'exact'
                : (ownedIntlTotal >= needed ? 'intl-complete' : 'missing');
            results.push({
                cardId,
                name: entry.name,
                set: entry.set,
                number: entry.number,
                maxCount: needed,
                owned: effectiveOwned,
                ownedExact,
                ownedIntlTotal,
                missing,
                ownershipMode,
                isNew: hasProfile && previousIds.size > 0 ? !wasInPrevious : false,
                decks: entry.decks,
                type: entry.type,
                rarity: entry.rarity,
                isAceSpec: !!entry.isAceSpec,
                familyRefs: entry.familyRefs || []
            });
        });

        // Cards that were in the previous binder but no longer needed.
        // For guests without profile: no New/Dropped comparison.
        // The display data comes from the SAVED card objects — the IDs are
        // family signatures like "intl:SSP-32|PRE-40" or "intl:boss's orders"
        // and cannot be split back into name/set/number.
        const currentIds = new Set(binderMap.keys());
        const droppedCards = [];
        if (hasProfile && previousIds.size > 0) {
            const prevById = new Map(previousCards.map(c => [c && c.cardId, c]).filter(([k]) => k));
            previousIds.forEach(oldId => {
                if (currentIds.has(oldId)) return;
                const saved = prevById.get(oldId);
                if (saved) {
                    droppedCards.push({
                        cardId: oldId,
                        name: saved.name || oldId,
                        set: saved.set || '',
                        number: saved.number || '',
                        maxCount: saved.maxCount || 0
                    });
                } else {
                    // Legacy snapshot without stored card objects: show the
                    // raw ID honestly instead of mis-parsing it into fields.
                    droppedCards.push({ cardId: oldId, name: String(oldId).replace(/^intl:/, ''), set: '', number: '' });
                }
            });
        }

        return { cards: results, droppedCards, hasProfile, snapshotDate };
    }

    // Local wrapper: one-arg, returns null (not 0) when the value isn't a
    // finite number. Delegates to the GLOBAL window.parseLocaleNumber util
    // (NOT itself — that would recurse, and NOT the non-existent
    // Number.parseLocaleNumber — that was the original bug).
    function parseLocaleNumber(value) {
        const parsed = window.parseLocaleNumber(value || '', 0);
        return Number.isFinite(parsed) ? parsed : null;
    }

    function normalizeMainPokemonName(value) {
        return String(value || '')
            .toLowerCase()
            .replace(/\b(ex|gx|vmax|vstar|v|radiant|prism star)\b/g, '')
            .replace(/[^a-z0-9\s-]/g, ' ')
            .replace(/\s+/g, ' ')
            .trim();
    }

    function tokenizeArchetypeMatch(value) {
        const stopWords = new Set(['ex', 'gx', 'v', 'vmax', 'vstar', 'radiant', 'prism', 'star', 'mega', 'box', 'lead', 'deck']);
        return normalizeMainPokemonName(value)
            .split(' ')
            .map(token => token.trim())
            .filter(token => token.length > 1 && !stopWords.has(token));
    }

    function getPrimaryArchetypeToken(value) {
        const tokens = tokenizeArchetypeMatch(value).filter(token => token.length >= 3);
        return tokens.length > 0 ? tokens[0] : '';
    }

    async function loadMetaBinderArchetypeMetricMaps() {
        const [currentCmp, cityCurrentCmp, cityPastCmp] = await Promise.all([
            loadCSV('limitless_online_decks_comparison.csv').catch(() => []),
            loadCSV('city_league_archetypes_comparison.csv').catch(() => []),
            loadCSV('city_league_archetypes_past_comparison.csv').catch(() => [])
        ]);

        const currentMetaMap = new Map();
        (Array.isArray(currentCmp) ? currentCmp : []).forEach(row => {
            const name = String(row.deck_name || '').trim();
            if (!name) return;
            const key = normalizeArchetypeKey(name);
            const rank = parseLocaleNumber(row.new_rank);
            const share = parseLocaleNumber(row.new_share);
            const existing = currentMetaMap.get(key);
            if (!existing) {
                currentMetaMap.set(key, { rank, share });
                return;
            }

            const existingRank = Number.isFinite(existing.rank) ? existing.rank : Number.MAX_SAFE_INTEGER;
            const nextRank = Number.isFinite(rank) ? rank : Number.MAX_SAFE_INTEGER;
            if (nextRank < existingRank) {
                currentMetaMap.set(key, { rank, share });
            }
        });

        const cityCurrentMap = new Map();
        (Array.isArray(cityCurrentCmp) ? cityCurrentCmp : []).forEach(row => {
            const name = String(row.archetype || '').trim();
            if (!name) return;
            const key = normalizeArchetypeKey(name);
            const next = parseLocaleNumber(row.new_avg_placement);
            const existing = cityCurrentMap.get(key);
            if (!Number.isFinite(existing) || (Number.isFinite(next) && next < existing)) {
                cityCurrentMap.set(key, next);
            }
        });

        const cityPastMap = new Map();
        (Array.isArray(cityPastCmp) ? cityPastCmp : []).forEach(row => {
            const name = String(row.archetype || '').trim();
            if (!name) return;
            const key = normalizeArchetypeKey(name);
            const next = parseLocaleNumber(row.new_avg_placement);
            const existing = cityPastMap.get(key);
            if (!Number.isFinite(existing) || (Number.isFinite(next) && next < existing)) {
                cityPastMap.set(key, next);
            }
        });

        return { currentMetaMap, cityCurrentMap, cityPastMap };
    }

    function pickArchetypeBannerImage(archetypeName, sourceKey) {
        const rows = getCardsForArchetypeSource(archetypeName, sourceKey);
        if (!Array.isArray(rows) || rows.length === 0) return '';

        const scoredRows = rows.slice().sort((a, b) => {
            const aPct = parseLocaleNumber(a.percentage_in_archetype) || 0;
            const bPct = parseLocaleNumber(b.percentage_in_archetype) || 0;
            const aCount = parseInt(String(a.max_count || a.count || 0), 10) || 0;
            const bCount = parseInt(String(b.max_count || b.count || 0), 10) || 0;

            // Main Pokemon tends to have both high copy count and high usage.
            if (bCount !== aCount) return bCount - aCount;
            return bPct - aPct;
        });

        const pokemonRows = scoredRows.filter(row => {
            if (isPokemonTypeString(row.type)) return true;

            const rawName = String(row.card_name || row.full_card_name || '').trim();
            const rawSet = String(row.set_code || row.set || '').trim();
            const rawNumber = String(row.set_number || row.number || '').trim();
            const resolved = resolveCityLeagueDisplayPrint(rawName, rawSet, rawNumber);
            const cardDb = findCardRecord(resolved.name, resolved.set, resolved.number);
            return !!(cardDb && String(cardDb.supertype || '').toLowerCase() === 'pokemon');
        });

        const archetypeNorm = normalizeMainPokemonName(archetypeName);
        const archetypeTokens = tokenizeArchetypeMatch(archetypeName);
        const primaryToken = getPrimaryArchetypeToken(archetypeName);
        const matchedPokemonRows = pokemonRows.filter(row => {
            const cardName = String(row.card_name || row.full_card_name || '').trim();
            const cardNorm = normalizeMainPokemonName(cardName);
            return cardNorm && archetypeNorm.includes(cardNorm);
        });

        const primaryPokemonRows = pokemonRows
            .map(row => {
                const cardName = String(row.card_name || row.full_card_name || '').trim();
                const cardNorm = normalizeMainPokemonName(cardName);
                const hasPrimary = !!(primaryToken && cardNorm.includes(primaryToken));
                const count = parseInt(String(row.max_count || row.count || 0), 10) || 0;
                const usage = parseLocaleNumber(row.percentage_in_archetype) || 0;
                return { row, hasPrimary, count, usage };
            })
            .filter(item => item.hasPrimary)
            .sort((a, b) => {
                if (a.count !== b.count) return b.count - a.count;
                return b.usage - a.usage;
            });

        const matchedRows = scoredRows
            .map(row => {
                const cardName = String(row.card_name || row.full_card_name || '').trim();
                const cardNorm = normalizeMainPokemonName(cardName);
                const cardTokens = tokenizeArchetypeMatch(cardName);
                const overlap = cardTokens.filter(token => archetypeTokens.includes(token)).length;
                const directMatch = !!(cardNorm && (archetypeNorm.includes(cardNorm) || cardNorm.includes(archetypeNorm)));
                const count = parseInt(String(row.max_count || row.count || 0), 10) || 0;
                const usage = parseLocaleNumber(row.percentage_in_archetype) || 0;
                return {
                    row,
                    overlap,
                    directMatch,
                    count,
                    usage,
                    isPokemon: isPokemonTypeString(row.type)
                };
            })
            .sort((a, b) => {
                if (a.directMatch !== b.directMatch) return a.directMatch ? -1 : 1;
                if (a.overlap !== b.overlap) return b.overlap - a.overlap;
                if (a.count !== b.count) return b.count - a.count;
                if (a.usage !== b.usage) return b.usage - a.usage;
                if (a.isPokemon !== b.isPokemon) return a.isPokemon ? -1 : 1;
                return 0;
            });

        // Prefer explicit deck-name/card-name match (e.g. N's Zoroark ex, Festival Grounds).
        const matchedBest = matchedRows.find(entry => entry.directMatch || entry.overlap > 0);

        // Fallback chain: best lexical match -> pokemon name match -> strongest pokemon -> strongest row.
        const pickedRow = (primaryPokemonRows[0] && primaryPokemonRows[0].row)
            || (matchedBest && matchedBest.row)
            || matchedPokemonRows[0]
            || pokemonRows[0]
            || scoredRows[0];

        if (!pickedRow) return '';

        const rawName = String(pickedRow.card_name || pickedRow.full_card_name || '').trim();
        const rawSet = String(pickedRow.set_code || pickedRow.set || '').trim();
        const rawNumber = String(pickedRow.set_number || pickedRow.number || '').trim();
        const resolved = resolveCityLeagueDisplayPrint(rawName, rawSet, rawNumber);

        return findCardImage(resolved.name, resolved.set, resolved.number) || '';
    }

    function buildMetaBinderArchetypeGroups(groupDefs, metricMaps) {
        return groupDefs.map(group => ({
            title: group.title,
            source: group.source,
            items: group.names.map(name => {
                const key = normalizeArchetypeKey(name);
                const exactKey = String(name || '').trim().toLowerCase();
                const exactMetaMap = window._metaBinderCurrentMetaExactMap instanceof Map
                    ? window._metaBinderCurrentMetaExactMap
                    : null;
                const exactMeta = exactMetaMap ? exactMetaMap.get(exactKey) : null;
                const currentMeta = metricMaps.currentMetaMap.get(key) || {};
                const useExactOnly = group.source === 'current-meta';
                return {
                    name,
                    source: group.source,
                    imageUrl: pickArchetypeBannerImage(name, group.source),
                    currentMetaFormatLabel: window._metaBinderCurrentMetaLabel || (typeof window.getCurrentMetaFormat === 'function' && window.getCurrentMetaFormat()) || 'TEF-POR',
                    currentMetaRank: useExactOnly
                        ? (Number.isFinite(exactMeta?.rank) ? exactMeta.rank : null)
                        : (Number.isFinite(exactMeta?.rank) ? exactMeta.rank : (Number.isFinite(currentMeta.rank) ? currentMeta.rank : null)),
                    currentMetaShare: useExactOnly
                        ? (Number.isFinite(exactMeta?.share) ? exactMeta.share : null)
                        : (Number.isFinite(exactMeta?.share) ? exactMeta.share : (Number.isFinite(currentMeta.share) ? currentMeta.share : null)),
                    cityCurrentAvgRank: metricMaps.cityCurrentMap.get(key) ?? null,
                    cityPastAvgRank: metricMaps.cityPastMap.get(key) ?? null
                };
            }).sort((a, b) => {
                if (group.source === 'current-meta') {
                    const rankA = Number.isFinite(a.currentMetaRank) ? a.currentMetaRank : Number.MAX_SAFE_INTEGER;
                    const rankB = Number.isFinite(b.currentMetaRank) ? b.currentMetaRank : Number.MAX_SAFE_INTEGER;
                    if (rankA !== rankB) return rankA - rankB;
                    return String(a.name || '').localeCompare(String(b.name || ''));
                }

                const getRankValue = (item) => {
                    if (group.source === 'current-meta') return item.currentMetaRank;
                    if (group.source === 'city-current') return item.cityCurrentAvgRank;
                    if (group.source === 'city-past') return item.cityPastAvgRank;
                    return null;
                };

                const rankA = getRankValue(a);
                const rankB = getRankValue(b);
                const hasA = Number.isFinite(rankA);
                const hasB = Number.isFinite(rankB);

                if (hasA && hasB && rankA !== rankB) return rankA - rankB;
                if (hasA !== hasB) return hasA ? -1 : 1;
                return String(a.name || '').localeCompare(String(b.name || ''));
            })
        }));
    }

    // ── Look up card image URL from the allCardsDatabase ──
    function findCardImage(name, set, number) {
        if (typeof window.getIndexedCardBySetNumber === 'function') {
            const card = window.getIndexedCardBySetNumber(set, number)
                || window.getIndexedCardBySetNumber(set, String(parseInt(number, 10) || number));
            if (card && card.image_url) return card.image_url;
        }
        const allCards = window.allCardsDatabase || [];
        const found = allCards.find(c =>
            c.name === name && c.set === set && String(c.number) === String(number)
        );
        if (found && (found.image_url || found.image)) return found.image_url || found.image;

        // Fallback: use getUnifiedCardImage if available (handles M3/M4 proxy URLs)
        if (typeof window.getUnifiedCardImage === 'function') {
            const unified = window.getUnifiedCardImage(set, number);
            if (unified) return unified;
        }
        return '';
    }

    function findCardRecord(name, set, number) {
        if (typeof window.getIndexedCardBySetNumber === 'function') {
            const card = window.getIndexedCardBySetNumber(set, number)
                || window.getIndexedCardBySetNumber(set, String(parseInt(number, 10) || number));
            if (card) return card;
        }
        const allCards = window.allCardsDatabase || [];
        return allCards.find(c =>
            c.name === name && c.set === set && String(c.number) === String(number)
        ) || null;
    }

    function isPokemonTypeString(typeValue) {
        const t = String(typeValue || '').toLowerCase();
        return t.includes('basic')
            || t.includes('stage')
            || t.includes('vmax')
            || t.includes('vstar')
            || t.includes('ex')
            || t.includes('mega')
            || t.includes('break')
            || t.includes('legend')
            || t.includes('restored');
    }

    function normalizePokemonElement(value) {
        const t = String(value || '').toLowerCase();
        if (t.includes('grass')) return 'Grass';
        if (t.includes('fire')) return 'Fire';
        if (t.includes('water')) return 'Water';
        if (t.includes('lightning') || t.includes('electric')) return 'Lightning';
        if (t.includes('psychic')) return 'Psychic';
        if (t.includes('fighting')) return 'Fighting';
        if (t.includes('darkness') || t.includes('dark')) return 'Darkness';
        if (t.includes('metal') || t.includes('steel')) return 'Metal';
        if (t.includes('dragon')) return 'Dragon';
        if (t.includes('colorless') || t.includes('normal')) return 'Colorless';
        return '';
    }

    function getMetaBinderTypeMeta(card) {
        const cardDb = findCardRecord(card.name, card.set, card.number);
        const rowType = String(card.type || '').trim();
        const rowTypeLower = rowType.toLowerCase();
        const rarityLower = String(card.rarity || '').toLowerCase();
        const aceSpec = !!card.isAceSpec || rarityLower.includes('ace spec');

        if (aceSpec) {
            return { supertype: 'Trainer', type: 'ACE SPEC', isAceSpec: true };
        }

        if (rowTypeLower.includes('supporter')) return { supertype: 'Trainer', type: 'Supporter', isAceSpec: false };
        if (rowTypeLower.includes('item')) return { supertype: 'Trainer', type: 'Item', isAceSpec: false };
        if (rowTypeLower.includes('tool')) return { supertype: 'Trainer', type: 'Tool', isAceSpec: false };
        if (rowTypeLower.includes('stadium')) return { supertype: 'Trainer', type: 'Stadium', isAceSpec: false };
        if (rowTypeLower.includes('special energy')) return { supertype: 'Energy', type: 'Special Energy', isAceSpec: false };
        if (rowTypeLower.includes('basic energy')) return { supertype: 'Energy', type: 'Basic Energy', isAceSpec: false };

        const looksLikePokemon = isPokemonTypeString(rowType) || (!rowTypeLower.includes('energy') && !rowTypeLower.includes('trainer'));
        if (looksLikePokemon) {
            // 1. Try DB energy_type (TCG card type from limitlesstcg detail page)
            let element = '';
            if (cardDb) {
                element = normalizePokemonElement(cardDb.energy_type || '');
            }

            // 2. Try row type from analysis CSV (sometimes has element info)
            if (!element) {
                element = normalizePokemonElement(rowType);
            }

            return { supertype: 'Pokemon', type: element ? `Pokemon-${element}` : 'Pokemon-Colorless', isAceSpec: false };
        }

        if (rowTypeLower.includes('energy')) return { supertype: 'Energy', type: 'Special Energy', isAceSpec: false };
        return { supertype: 'Trainer', type: 'Item', isAceSpec: false };
    }

    function parseCardNumberForSort(value) {
        const raw = String(value || '').trim();
        const match = raw.match(/^(\d+)/);
        return match ? parseInt(match[1], 10) : Number.MAX_SAFE_INTEGER;
    }

    const META_BINDER_CATEGORY_ORDER = {
        Pokemon: 1,
        Supporter: 2,
        Item: 3,
        Tool: 4,
        Stadium: 5,
        'Special Energy': 6,
        'Basic Energy': 7
    };

    const META_BINDER_POKEMON_TYPE_ORDER = {
        Grass: 1,
        Fire: 2,
        Water: 3,
        Lightning: 4,
        Psychic: 5,
        Fighting: 6,
        Darkness: 7,
        Metal: 8,
        Dragon: 9,
        Colorless: 10
    };

    const META_BINDER_NAME_COLLATOR = new Intl.Collator(undefined, {
        sensitivity: 'base',
        numeric: true
    });

    const META_BINDER_SET_ORDER_FALLBACK = [
        'SSP', 'SCR', 'SFA', 'TWM', 'PRE', 'TEF', 'MEP', 'MEG', 'ASC', 'DRI', 'JTG', 'BLK'
    ];

    function extractDexFromImageUrl(imageUrl) {
        const raw = String(imageUrl || '').trim();
        if (!raw) return Number.MAX_SAFE_INTEGER;

        const patterns = [
            /\/([A-Z0-9]+)_0*(\d+)_/i,
            /[_\-]0*(\d+)(?:[_\.-]|$)/i
        ];

        for (const pattern of patterns) {
            const match = raw.match(pattern);
            if (!match) continue;
            const numericPart = match[match.length - 1];
            const parsed = parseInt(String(numericPart || '').trim(), 10);
            if (Number.isFinite(parsed) && parsed > 0) return parsed;
        }

        return Number.MAX_SAFE_INTEGER;
    }

    function getMetaBinderSortCategory(meta) {
        if (!meta) return 'Item';
        if (meta.supertype === 'Pokemon') return 'Pokemon';
        if (meta.type === 'ACE SPEC') return 'Item';
        return String(meta.type || 'Item');
    }

    function getMetaBinderSetOrderValue(setCode) {
        const code = String(setCode || '').trim();
        if (!code) return 0;

        const setOrderMap = window.setOrderMap || {};
        const directValue = setOrderMap[code] || setOrderMap[code.toLowerCase()] || 0;
        if (directValue) return directValue;

        const fallbackIndex = META_BINDER_SET_ORDER_FALLBACK.indexOf(code.toUpperCase());
        if (fallbackIndex !== -1) {
            return META_BINDER_SET_ORDER_FALLBACK.length - fallbackIndex;
        }

        return 0;
    }

    function getMetaBinderPokemonDex(card, cardDb) {
        const dexFromCard = parseInt(String(cardDb?.pokedex_number || cardDb?.pokedexNumber || card?.pokedex_number || card?.pokedexNumber || '').trim(), 10);
        if (Number.isFinite(dexFromCard) && dexFromCard > 0) return dexFromCard;

        const dexMap = window.pokedexNumbers || {};
        const rawName = String(cardDb?.name || cardDb?.name_en || card?.name || '').trim().toLowerCase();
        const candidates = [rawName];
        if (rawName) {
            candidates.push(
                rawName
                    .replace(/\b(mega|ex|gx|vmax|vstar|v|radiant)\b/g, '')
                    .replace(/[^a-z0-9\s-]/g, ' ')
                    .replace(/\s+/g, ' ')
                    .trim()
            );
        }

        for (const c of candidates) {
            if (!c) continue;
            const direct = parseInt(String(dexMap[c] || '').trim(), 10);
            if (Number.isFinite(direct) && direct > 0) return direct;
        }

        const fromImageUrl = extractDexFromImageUrl(cardDb?.image_url || cardDb?.image || card?.image_url || card?.image);
        if (Number.isFinite(fromImageUrl) && fromImageUrl > 0 && fromImageUrl !== Number.MAX_SAFE_INTEGER) {
            return fromImageUrl;
        }

        return Number.MAX_SAFE_INTEGER;
    }

    function getMetaBinderPokemonElementOrder(typeMeta) {
        const element = String(typeMeta.type || '').replace('Pokemon-', '');
        return META_BINDER_POKEMON_TYPE_ORDER[element] || 99;
    }

    function compareMetaBinderEntries(a, b, alleDrucke) {
        // alleDrucke wird uebergeben, nicht aus dem Modul gelesen. Vorher stand
        // hier metaBinderAllPrints — die Umschaltung des META Binders. Der Custom
        // Binder ruft dieselbe Funktion auf, also hat ein Klick auf "Alle Drucke"
        // im einen Tab die Sortierung des anderen umgestellt: gemessen aendern
        // sich dabei 108 von 121 Positionen. Fehlt das Argument, gilt weiterhin
        // der Modulwert, damit bestehende Aufrufer sich nicht aendern.
        const anzeigeAlleDrucke = (alleDrucke === undefined) ? metaBinderAllPrints : !!alleDrucke;
        const aTypeMeta = a.typeMeta || getMetaBinderTypeMeta(a);
        const bTypeMeta = b.typeMeta || getMetaBinderTypeMeta(b);

        const aCategory = getMetaBinderSortCategory(aTypeMeta);
        const bCategory = getMetaBinderSortCategory(bTypeMeta);
        const aOrder = META_BINDER_CATEGORY_ORDER[aCategory] || 99;
        const bOrder = META_BINDER_CATEGORY_ORDER[bCategory] || 99;
        if (aOrder !== bOrder) return aOrder - bOrder;

        // Standard view: clean "set binder" order within each card-type
        // group — newest set first, then by collector number inside the set
        // (001, 002, 003 …). No element/Pokédex interleave: with meta cards
        // spanning many sets that looked chaotic. (All Prints keeps the
        // element/dex grouping below so every print of a card stays together.)
        if (!anzeigeAlleDrucke) {
            const aSetTop = Number.isFinite(a.setOrder) ? a.setOrder : 0;
            const bSetTop = Number.isFinite(b.setOrder) ? b.setOrder : 0;
            if (aSetTop !== bSetTop) return bSetTop - aSetTop;
            const aNumTop = Number.isFinite(a.numberSort) ? a.numberSort : Number.MAX_SAFE_INTEGER;
            const bNumTop = Number.isFinite(b.numberSort) ? b.numberSort : Number.MAX_SAFE_INTEGER;
            if (aNumTop !== bNumTop) return aNumTop - bNumTop;
            return META_BINDER_NAME_COLLATOR.compare(String(a.name || ''), String(b.name || ''));
        }

        if (aCategory === 'Pokemon') {
            // 1. Element type
            const aElementOrder = getMetaBinderPokemonElementOrder(aTypeMeta);
            const bElementOrder = getMetaBinderPokemonElementOrder(bTypeMeta);
            if (aElementOrder !== bElementOrder) return aElementOrder - bElementOrder;

            // 2. Pokedex number (ascending)
            const dexA = Number.isFinite(a.dexNumber) ? a.dexNumber : Number.MAX_SAFE_INTEGER;
            const dexB = Number.isFinite(b.dexNumber) ? b.dexNumber : Number.MAX_SAFE_INTEGER;
            if (dexA !== dexB) return dexA - dexB;

            // 3. Set from newest to oldest (higher setOrder = newer)
            const pokSetA = Number.isFinite(a.setOrder) ? a.setOrder : 0;
            const pokSetB = Number.isFinite(b.setOrder) ? b.setOrder : 0;
            if (pokSetA !== pokSetB) return pokSetB - pokSetA;

            // 4. Card number within set
            const pokNumA = Number.isFinite(a.numberSort) ? a.numberSort : Number.MAX_SAFE_INTEGER;
            const pokNumB = Number.isFinite(b.numberSort) ? b.numberSort : Number.MAX_SAFE_INTEGER;
            if (pokNumA !== pokNumB) return pokNumA - pokNumB;

            // 5. Name fallback
            return META_BINDER_NAME_COLLATOR.compare(String(a.name || ''), String(b.name || ''));
        }

        const setFirstCategories = new Set(['Supporter', 'Item', 'Tool', 'Stadium', 'Special Energy']);
        if (setFirstCategories.has(aCategory) && setFirstCategories.has(bCategory)) {
            const catOrderA = META_BINDER_CATEGORY_ORDER[aCategory] || 99;
            const catOrderB = META_BINDER_CATEGORY_ORDER[bCategory] || 99;
            if (catOrderA !== catOrderB) return catOrderA - catOrderB;

            // Trainer cards: sort by deck count descending (most-used first)
            const aDeckCount = Number.isFinite(a.deckCount) ? a.deckCount : 0;
            const bDeckCount = Number.isFinite(b.deckCount) ? b.deckCount : 0;
            if (aDeckCount !== bDeckCount) return bDeckCount - aDeckCount;

            // Name before setOrder — keeps all prints of a card grouped together
            const catNameA = String(a.name || '');
            const catNameB = String(b.name || '');
            const catNameCmp = META_BINDER_NAME_COLLATOR.compare(catNameA, catNameB);
            if (catNameCmp !== 0) return catNameCmp;

            const catSetOrderA = Number.isFinite(a.setOrder) ? a.setOrder : 0;
            const catSetOrderB = Number.isFinite(b.setOrder) ? b.setOrder : 0;
            if (catSetOrderA !== catSetOrderB) return catSetOrderB - catSetOrderA;

            const catNumberA = Number.isFinite(a.numberSort) ? a.numberSort : Number.MAX_SAFE_INTEGER;
            const catNumberB = Number.isFinite(b.numberSort) ? b.numberSort : Number.MAX_SAFE_INTEGER;
            return catNumberA !== catNumberB ? catNumberA - catNumberB : 0;
        }

        // Stable fallback for all categories:
        // newer set first -> card number -> name.
        const setOrderA = Number.isFinite(a.setOrder) ? a.setOrder : 0;
        const setOrderB = Number.isFinite(b.setOrder) ? b.setOrder : 0;
        if (setOrderA !== setOrderB) return setOrderB - setOrderA;

        const numberA = Number.isFinite(a.numberSort) ? a.numberSort : Number.MAX_SAFE_INTEGER;
        const numberB = Number.isFinite(b.numberSort) ? b.numberSort : Number.MAX_SAFE_INTEGER;
        if (numberA !== numberB) return numberA - numberB;

        const nameA = String(a.name || '');
        const nameB = String(b.name || '');
        const nameDiff = META_BINDER_NAME_COLLATOR.compare(nameA, nameB);
        if (nameDiff !== 0) return nameDiff;

        const setA = String(a.set || '');
        const setB = String(b.set || '');
        const setDiff = META_BINDER_NAME_COLLATOR.compare(setA, setB);
        if (setDiff !== 0) return setDiff;

        return 0;
    }

    function sortMetaCards(cards, alleDrucke) {
        return cards.sort((a, b) => {
            const aCardDb = findCardRecord(a.name, a.set, a.number);
            const bCardDb = findCardRecord(b.name, b.set, b.number);

            return compareMetaBinderEntries(
                {
                    name: a.name,
                    set: a.set,
                    number: a.number,
                    typeMeta: getMetaBinderTypeMeta(a),
                    dexNumber: getMetaBinderPokemonDex(a, aCardDb),
                    setOrder: getMetaBinderSetOrderValue(a.set),
                    numberSort: parseCardNumberForSort(a.number),
                    deckCount: Array.isArray(a.decks) ? a.decks.length : 0
                },
                {
                    name: b.name,
                    set: b.set,
                    number: b.number,
                    typeMeta: getMetaBinderTypeMeta(b),
                    dexNumber: getMetaBinderPokemonDex(b, bCardDb),
                    setOrder: getMetaBinderSetOrderValue(b.set),
                    numberSort: parseCardNumberForSort(b.number),
                    deckCount: Array.isArray(b.decks) ? b.decks.length : 0
                },
                alleDrucke
            );
        });
    }

    /**
     * Sort for All Prints mode: group by name, within each name newest set first.
     * Category order (Pokemon > Supporter > Item …) is kept as primary sort.
     */
    function sortMetaCardsAllPrints(cards) {
        return cards.sort((a, b) => {
            const aTypeMeta = getMetaBinderTypeMeta(a);
            const bTypeMeta = getMetaBinderTypeMeta(b);
            const aCat = META_BINDER_CATEGORY_ORDER[getMetaBinderSortCategory(aTypeMeta)] || 99;
            const bCat = META_BINDER_CATEGORY_ORDER[getMetaBinderSortCategory(bTypeMeta)] || 99;
            if (aCat !== bCat) return aCat - bCat;

            // For Trainer categories: sort by deck count descending before grouping by name
            const trainerCats = new Set(['Supporter', 'Item', 'Tool', 'Stadium', 'Special Energy']);
            const aCatName = getMetaBinderSortCategory(aTypeMeta);
            const bCatName = getMetaBinderSortCategory(bTypeMeta);
            if (trainerCats.has(aCatName) && trainerCats.has(bCatName)) {
                const aDeck = Array.isArray(a.decks) ? a.decks.length : 0;
                const bDeck = Array.isArray(b.decks) ? b.decks.length : 0;
                if (aDeck !== bDeck) return bDeck - aDeck;
            }

            // Primary: group by card name
            const nameCmp = META_BINDER_NAME_COLLATOR.compare(
                String(a.name || ''), String(b.name || '')
            );
            if (nameCmp !== 0) return nameCmp;

            // Secondary: newest set first within same name
            const setA = getMetaBinderSetOrderValue(a.set) || 0;
            const setB = getMetaBinderSetOrderValue(b.set) || 0;
            if (setA !== setB) return setB - setA;

            // Tertiary: card number
            const numA = parseCardNumberForSort(a.number);
            const numB = parseCardNumberForSort(b.number);
            return numA - numB;
        });
    }

    function parseMetaBinderDomNumber(value) {
        const raw = String(value || '').trim();
        const parsed = parseInt(raw, 10);
        return Number.isFinite(parsed) ? parsed : Number.MAX_SAFE_INTEGER;
    }

    function sortMetaBinder() {
        const grid = document.getElementById('metaBinderGrid');
        if (!grid) return;

        const cards = Array.from(grid.querySelectorAll('.meta-binder-card'));
        if (cards.length <= 1) return;

        cards.sort((a, b) => compareMetaBinderEntries(
            {
                name: String(a.dataset.name || ''),
                set: String(a.dataset.set || ''),
                typeMeta: {
                    supertype: String(a.dataset.supertype || ''),
                    type: String(a.dataset.type || ''),
                    isAceSpec: a.dataset.isAceSpec === 'true'
                },
                dexNumber: parseMetaBinderDomNumber(a.dataset.pokedex),
                setOrder: parseMetaBinderDomNumber(a.dataset.setOrder),
                numberSort: parseMetaBinderDomNumber(a.dataset.numberSort),
                deckCount: parseMetaBinderDomNumber(a.dataset.deckCount)
            },
            {
                name: String(b.dataset.name || ''),
                set: String(b.dataset.set || ''),
                typeMeta: {
                    supertype: String(b.dataset.supertype || ''),
                    type: String(b.dataset.type || ''),
                    isAceSpec: b.dataset.isAceSpec === 'true'
                },
                dexNumber: parseMetaBinderDomNumber(b.dataset.pokedex),
                setOrder: parseMetaBinderDomNumber(b.dataset.setOrder),
                numberSort: parseMetaBinderDomNumber(b.dataset.numberSort),
                deckCount: parseMetaBinderDomNumber(b.dataset.deckCount)
            }
        ));

        const fragment = document.createDocumentFragment();
        cards.forEach(card => fragment.appendChild(card));
        grid.appendChild(fragment);
        grid.querySelectorAll('.meta-binder-print-group').forEach(g => g.remove());
    }

    window.sortMetaBinder = sortMetaBinder;

    // ── Active filter for the binder view ──
    let metaBinderFilter = 'all'; // 'all', 'new', 'missing'
    let metaBinderAllPrints = false;

    function setMetaBinderPrintView(showAll) {
        metaBinderAllPrints = showAll;
        const btnStd = document.getElementById('mbBtnStandardPrint');
        const btnAll = document.getElementById('mbBtnAllPrints');
        if (btnStd) btnStd.classList.toggle('active', !showAll);
        if (btnAll) btnAll.classList.toggle('active', showAll);
        applyComplexMetaFilter();
    }

    function setMetaBinderFilter(filter) {
        metaBinderFilter = filter;
        // Update filter button states
        document.querySelectorAll('.meta-binder-filter-btn').forEach(btn => {
            btn.classList.toggle('active', btn.dataset.filter === filter);
        });
        applyComplexMetaFilter();
    }

    function updateMetaBinderSetFilter(cards) {
        const setSelect = document.getElementById('mbFilterSet');
        if (!setSelect) return;

        const currentValue = setSelect.value || 'all';
        const setOrderMap = window.setOrderMap || {};
        const setCodes = [...new Set(cards.map(c => String(c.set || '').trim()).filter(Boolean))]
            .sort((a, b) => {
                const orderA = setOrderMap[a] || setOrderMap[a.toLowerCase()] || 0;
                const orderB = setOrderMap[b] || setOrderMap[b.toLowerCase()] || 0;
                if (orderA !== orderB) return orderB - orderA; // newest -> oldest
                return a.localeCompare(b);
            });

        setSelect.innerHTML = [
            `<option value="all">${mbText('mb.filterSetAllOption','All sets')}</option>`,
            ...setCodes.map(code => `<option value="${escapeHtml(code)}">${escapeHtml(code)}</option>`)
        ].join('');

        if (setCodes.includes(currentValue)) {
            setSelect.value = currentValue;
        } else {
            setSelect.value = 'all';
        }
    }

    function applyComplexMetaFilter() {
        const delta = window._metaBinderDelta;
        if (!delta) return;
        renderMetaBinderGrid(delta);
    }

    function formatMetaBinderMetric(value, digits = 1) {
        return Number.isFinite(value) ? value.toFixed(digits) : '—';
    }

    /*
     * NUR die JS-Maske. Der Rueckgabewert ist eine JS-Zeichenkette und
     * noch KEIN Attributwert — wer ihn in ein onclick setzt, muss ihn
     * zusaetzlich durch escapeHtmlAttr schicken (der HTML-Zerteiler
     * laeuft vor dem JS-Zerteiler). Siehe die beiden Aufrufstellen
     * unten. js/custom-binder.js benutzt den Helfer ueber shared.
     */
    function escapeArchetypeForJs(value) {
        if (typeof escapeJsStr === 'function') return escapeJsStr(value);
        return String(value || '').replace(/\\/g, '\\\\').replace(/'/g, "\\'");
    }

    function renderMetaBinderArchetypeGroups(deltaEl) {
        if (!deltaEl) return;
        const groups = Array.isArray(window._metaBinderArchetypeGroups) ? window._metaBinderArchetypeGroups : [];
        if (groups.length === 0) {
            deltaEl.classList.add('d-none');
            deltaEl.innerHTML = '';
            return;
        }

        const html = groups.map(group => {
            const cardsHtml = group.items.map(item => {
                const safeName = escapeHtml(item.name || 'Unknown');
                const safeImage = escapeHtml(item.imageUrl || '');
                const escapedJsName = escapeHtmlAttr(escapeArchetypeForJs(item.name || ''));
                const navFn = item.source === 'current-meta' ? 'navigateToCurrentMetaWithDeck' : 'navigateToAnalysisWithDeck';
                const currentMetaLabel = escapeHtml(item.currentMetaFormatLabel || (typeof window.getCurrentMetaFormat === 'function' && window.getCurrentMetaFormat()) || 'TEF-POR');
                const rankText = formatMetaBinderMetric(item.currentMetaRank, 1);
                const shareText = Number.isFinite(item.currentMetaShare) ? `${item.currentMetaShare.toFixed(1)}%` : '—';
                const cityCurrentText = formatMetaBinderMetric(item.cityCurrentAvgRank, 1);
                const cityPastText = formatMetaBinderMetric(item.cityPastAvgRank, 1);

                const bannerIcon = (typeof window.ArchetypeIcons !== 'undefined')
                    ? window.ArchetypeIcons.getIconHtml(item.name, { size: 'sm', layout: 'inline' })
                    : '';
                return `
                    <div class="deck-banner-card" onclick="${navFn}('${escapedJsName}')">
                        ${item.imageUrl ? `<div class="deck-banner-bg" style="background-image: url('${safeImage}')"></div>` : ''}
                        <div class="deck-banner-content">
                            <div class="deck-banner-name">${bannerIcon}${safeName}</div>
                            <div class="deck-banner-stats" style="display:flex;flex-direction:column;align-items:flex-start;gap:4px;">
                                <span class="stat-badge rank-performance-hint" style="background:var(--tint-warn);color:var(--tint-warn-ink);" title="${mbText('mb.tooltipLowerRank','Lower rank = better performance')}">${currentMetaLabel}: ${rankText}</span>
                                <span class="stat-badge">${currentMetaLabel}: ${shareText}</span>
                                <span class="stat-badge">${mbText('mb.statCityCurrent','City current:')} ${cityCurrentText}</span>
                                <span class="stat-badge">${mbText('mb.statCityPast','City past:')} ${cityPastText}</span>
                            </div>
                        </div>
                    </div>`;
            }).join('');

            // NOTE: no icon here — group.title is a section label
            // ("Top 20 Current Meta", "Top 10 City League past"), NOT a
            // Pokémon archetype, so feeding it to the archetype-icon
            // resolver only produced bogus "??" placeholders. The real
            // archetype icons live on each deck-banner card below.
            return `
                <div class="meta-binder-archetype-group">
                    <details class="meta-binder-archetype-panel" open>
                        <summary class="meta-binder-archetype-summary">
                            <h3 class="meta-binder-archetype-title">${escapeHtml(group.title)}</h3>
                            <span class="meta-binder-archetype-count">${group.items.length}</span>
                        </summary>
                        <div class="meta-binder-archetype-grid">${cardsHtml}</div>
                    </details>
                </div>`;
        }).join('');

        deltaEl.classList.remove('d-none');
        deltaEl.innerHTML = `<div class="meta-binder-archetype-groups">${html}</div>`;
    }

    function closeMetaBinderDroppedModal() {
        const modal = document.getElementById('metaBinderDroppedModal');
        if (!modal) return;
        modal.classList.remove('is-open');
        modal.classList.add('d-none');
        if (window.HintergrundSperre) window.HintergrundSperre.freigeben('binder-abgaenge');
    }

    // cardsOverride: the Custom Binder reuses this modal with its own
    // dropped list — one renderer, one DOM, no drift between two copies.
    function openMetaBinderDroppedModal(cardsOverride) {
        const modal = document.getElementById('metaBinderDroppedModal');
        const listEl = document.getElementById('metaBinderDroppedList');
        const countEl = document.getElementById('metaBinderDroppedCount');
        if (!modal || !listEl || !countEl) return;

        const droppedCards = Array.isArray(cardsOverride)
            ? cardsOverride
            : (Array.isArray(window._metaBinderDroppedCards)
                ? window._metaBinderDroppedCards
                : []);

        countEl.textContent = String(droppedCards.length);

        if (droppedCards.length === 0) {
            listEl.innerHTML = `<div class="battle-journal-empty-state">${mbText('mb.noDroppedCards', 'No dropped cards this cycle.')}</div>`;
        } else {
            listEl.innerHTML = droppedCards
                .slice()
                .sort((a, b) => String(a.name || '').localeCompare(String(b.name || '')))
                .map(card => {
                    const name = escapeHtml(String(card.name || 'Unknown'));
                    const set = escapeHtml(String(card.set || ''));
                    const number = escapeHtml(String(card.number || ''));
                    const id = escapeHtml(String(card.cardId || ''));
                    return `<div class="battle-journal-pending-item"><div class="battle-journal-pending-main"><div class="battle-journal-pending-title">${name}</div><div class="battle-journal-pending-meta">${set && number ? `${set} ${number}` : id}</div></div></div>`;
                })
                .join('');
        }

        modal.classList.remove('d-none');
        modal.classList.add('is-open');
        if (window.HintergrundSperre) window.HintergrundSperre.sperren('binder-abgaenge');
    }

    // ── Render ──
    function renderMetaBinder(delta) {
        const grid = document.getElementById('metaBinderGrid');
        const statsEl = document.getElementById('metaBinderStats');
        const deltaEl = document.getElementById('metaBinderDelta');
        const filtersEl = document.getElementById('metaBinderFilters');
        if (!grid) return;

        const { cards, droppedCards, hasProfile, snapshotDate } = delta;
        window._metaBinderDroppedCards = droppedCards;
        const totalUnique = cards.length;
        const totalCopies = cards.reduce((s, c) => s + c.maxCount, 0);
        const missingUnique = cards.filter(c => c.missing > 0).length;
        const missingCopies = cards.reduce((s, c) => s + c.missing, 0);
        const ownedComplete = cards.filter(c => c.missing === 0).length;
        const newCount = cards.filter(c => c.isNew).length;
        const droppedCount = droppedCards.length;

        // Determine label for New/Dropped based on profile availability
        const hasSnapshot = hasProfile && (newCount > 0 || droppedCount > 0 || snapshotDate);
        let comparisonHint = '';
        if (hasProfile && snapshotDate) {
            const d = new Date(snapshotDate);
            comparisonHint = ` (vs. ${d.toLocaleDateString(typeof getLang === 'function' && getLang() === 'de' ? 'de-DE' : 'en-US')})`;
        }
        const newLabel = hasProfile
            ? mbText('mb.newSinceLastGen', 'Neu seit letztem Generate') + comparisonHint
            : mbText('mb.newNeedProfile', 'Neu (Login nötig)');
        const droppedLabel = hasProfile
            ? mbText('mb.droppedSinceLastGen', 'Dropped') + comparisonHint
            : mbText('mb.droppedNeedProfile', 'Dropped (Login nötig)');

        // Stats bar
        if (statsEl) {
            statsEl.classList.remove('d-none');
            statsEl.innerHTML = `
                <div class="meta-binder-stat">
                    <span class="meta-binder-stat-value">${totalUnique}</span>
                    <span class="meta-binder-stat-label">${mbText('mb.uniqueCards', 'Unique Cards')}</span>
                </div>
                <div class="meta-binder-stat">
                    <span class="meta-binder-stat-value">${totalCopies}</span>
                    <span class="meta-binder-stat-label">${mbText('mb.totalCopies', 'Total Copies')}</span>
                </div>
                <div class="meta-binder-stat">
                    <span class="meta-binder-stat-value meta-binder-stat-green">${ownedComplete}</span>
                    <span class="meta-binder-stat-label">${mbText('mb.complete', 'Complete')}</span>
                </div>
                <div class="meta-binder-stat">
                    <span class="meta-binder-stat-value meta-binder-stat-red">${missingUnique} / ${missingCopies}</span>
                    <span class="meta-binder-stat-label">${mbText('mb.missing', 'Missing (Cards / Copies)')}</span>
                </div>
                <div class="meta-binder-stat"${!hasProfile ? ` title="${mbText('mb.tooltipLoginForCompare','Login required for comparison')}"` : ''}>
                    <span class="meta-binder-stat-value" style="color:#3B4CCA">${hasProfile ? newCount : '–'}</span>
                    <span class="meta-binder-stat-label">${newLabel}</span>
                </div>
                <button class="meta-binder-stat meta-binder-stat-clickable" type="button" onclick="openMetaBinderDroppedModal()" title="${mbText('mb.openDroppedModal', 'Show dropped cards')}"${!hasProfile ? ' disabled' : ''}>
                    <span class="meta-binder-stat-value" style="color:#e67e22">${hasProfile ? droppedCount : '–'}</span>
                    <span class="meta-binder-stat-label">${droppedLabel}</span>
                </button>`;
        }

            renderMetaBinderArchetypeGroups(deltaEl);

        // Filter buttons
        if (filtersEl) {
            filtersEl.classList.remove('d-none');
            filtersEl.innerHTML = `
                <div class="filter-group">
                    <button class="meta-binder-filter-btn active" data-filter="all" onclick="setMetaBinderFilter('all')">${mbText('mb.filterAll', 'Alle')} (${totalUnique})</button>
                    <button class="meta-binder-filter-btn" data-filter="owned" onclick="setMetaBinderFilter('owned')">${mbText('mb.filterOwned', 'Im Besitz')} (${ownedComplete})</button>
                    <button class="meta-binder-filter-btn" data-filter="missing" onclick="setMetaBinderFilter('missing')">${mbText('mb.filterMissing', 'Fehlend')} (${missingUnique})</button>
                    ${hasProfile ? `<button class="meta-binder-filter-btn" data-filter="new" onclick="setMetaBinderFilter('new')">🆕 ${mbText('mb.filterNew', 'Neu')} (${newCount})</button>` : ''}
                </div>
                <div class="filter-group">
                    <select id="mbFilterType" onchange="applyComplexMetaFilter()" class="select-system">
                        <option value="all">${mbText('mb.filterTypeAll', 'All Types')}</option>
                        <option value="Pokemon-Grass">${mbText('cl.typePokemonGrass', 'Pokémon: Grass')}</option>
                        <option value="Pokemon-Fire">${mbText('cl.typePokemonFire', 'Pokémon: Fire')}</option>
                        <option value="Pokemon-Water">${mbText('cl.typePokemonWater', 'Pokémon: Water')}</option>
                        <option value="Pokemon-Lightning">${mbText('cl.typePokemonLightning', 'Pokémon: Lightning')}</option>
                        <option value="Pokemon-Psychic">${mbText('cl.typePokemonPsychic', 'Pokémon: Psychic')}</option>
                        <option value="Pokemon-Fighting">${mbText('cl.typePokemonFighting', 'Pokémon: Fighting')}</option>
                        <option value="Pokemon-Darkness">${mbText('cl.typePokemonDarkness', 'Pokémon: Darkness')}</option>
                        <option value="Pokemon-Metal">${mbText('cl.typePokemonMetal', 'Pokémon: Metal')}</option>
                        <option value="Pokemon-Dragon">${mbText('cl.typePokemonDragon', 'Pokémon: Dragon')}</option>
                        <option value="Pokemon-Colorless">${mbText('cl.typePokemonColorless', 'Pokémon: Colorless')}</option>
                        <option value="Supporter">${mbText('cl.typeSupporter', 'Supporter')}</option>
                        <option value="Item">${mbText('cl.typeItem', 'Item')}</option>
                        <option value="Tool">${mbText('cl.typeTool', 'Tool')}</option>
                        <option value="Stadium">${mbText('cl.typeStadium', 'Stadium')}</option>
                        <option value="Special Energy">${mbText('cl.typeSpecEnergy', 'Special Energy')}</option>
                        <option value="Basic Energy">${mbText('cl.typeBasicEnergy', 'Basic Energy')}</option>
                        <option value="ACE SPEC">${mbText('cl.typeAceSpec', 'Ace Spec')}</option>
                    </select>

                    <select id="mbFilterSet" onchange="applyComplexMetaFilter()" class="select-system">
                        <option value="all">${mbText('mb.filterSetAll', 'All Sets')}</option>
                    </select>
                </div>
                <div class="filter-group">
                    <button id="mbBtnStandardPrint" class="meta-binder-filter-btn active" onclick="setMetaBinderPrintView(false)">${mbText('mb.standardPrint', 'Standard Print')}</button>
                    <button id="mbBtnAllPrints" class="meta-binder-filter-btn" onclick="setMetaBinderPrintView(true)">${mbText('mb.allPrints', 'All Prints')}</button>
                </div>`;
        }

        // Enable action buttons if there are missing cards
        const wishlistBtn = document.getElementById('metaBinderAddWishlist');
        const proxyBtn = document.getElementById('metaBinderSendProxy');
        const proxyNewBtn = document.getElementById('metaBinderProxyNew');
        if (wishlistBtn) wishlistBtn.disabled = missingCopies === 0;
        if (proxyBtn) proxyBtn.disabled = missingCopies === 0;
        if (proxyNewBtn) proxyNewBtn.disabled = newCount === 0;

        metaBinderFilter = 'all';
        updateMetaBinderSetFilter(cards);
        renderMetaBinderGrid(delta);
    }

    // ── Render grid (filtered) ──
    function renderMetaBinderGrid(delta) {
        const grid = document.getElementById('metaBinderGrid');
        if (!grid) return;

        const { cards } = delta;

        const typeFilterEl = document.getElementById('mbFilterType');
        const setFilterEl = document.getElementById('mbFilterSet');
        const typeFilter = typeFilterEl ? String(typeFilterEl.value || 'all') : 'all';
        const setFilter = setFilterEl ? String(setFilterEl.value || 'all').toLowerCase() : 'all';

        // Apply active filter
        let filtered;
        if (metaBinderFilter === 'new') {
            filtered = cards.filter(c => c.isNew);
        } else if (metaBinderFilter === 'missing') {
            filtered = cards.filter(c => c.missing > 0);
        } else if (metaBinderFilter === 'owned') {
            filtered = cards.filter(c => c.missing === 0);
        } else {
            filtered = cards;
        }

        filtered = filtered.filter(card => {
            const meta = getMetaBinderTypeMeta(card);
            const cardSet = String(card.set || '').toLowerCase();

            if (typeFilter !== 'all' && meta.type !== typeFilter) return false;
            if (setFilter !== 'all' && cardSet !== setFilter) return false;
            return true;
        });

        // ── All Prints expansion ──
        if (metaBinderAllPrints) {
            const collectionCounts = window.userCollectionCounts || new Map();
            const expanded = [];
            filtered.forEach(card => {
                const refs = Array.isArray(card.familyRefs) ? card.familyRefs : [];
                if (refs.length <= 1) {
                    expanded.push(card);
                    return;
                }
                refs.forEach(ref => {
                    const parsed = parseIntlPrintRef(ref);
                    if (!parsed.set || !parsed.number) return;
                    const printCardId = buildCardId(card.name, parsed.set, parsed.number);
                    const ownedExact = collectionCounts.get(printCardId) || 0;
                    expanded.push({
                        ...card,
                        set: parsed.set,
                        number: parsed.number,
                        cardId: printCardId,
                        ownedExact,
                        owned: ownedExact,
                        ownedIntlTotal: ownedExact,
                        missing: Math.max(0, card.maxCount - ownedExact),
                        ownershipMode: ownedExact >= card.maxCount ? 'exact' : 'missing',
                        familyRefs: refs,
                        _isPrintExpansion: true
                    });
                });
            });
            filtered = expanded;
        }

        // In All Prints mode: group by card name so all prints appear together
        const sorted = metaBinderAllPrints
            ? sortMetaCardsAllPrints([...filtered])
            : sortMetaCards([...filtered], metaBinderAllPrints);

        if (sorted.length === 0) {
            grid.innerHTML = `<p class="color-grey">${mbText('mb.empty', 'No meta card data found. Make sure Current Meta or City League data is loaded.')}</p>`;
            return;
        }

        // Build card HTML for each entry
        const cardHtmlEntries = sorted.map(card => {
            const imageUrl = findCardImage(card.name, card.set, card.number);
            const statusClass = card.ownershipMode === 'exact'
                ? 'meta-binder-card-owned card-owned'
                : (card.ownershipMode === 'intl-complete'
                    ? 'meta-binder-card-owned-intl card-owned'
                    : 'meta-binder-card-missing card-missing');
            const newBadge = card.isNew ? `<span class="meta-binder-badge-new">${mbText('mb.new', 'NEW')}</span>` : '';
            const safeImage = escapeHtml(imageUrl);
            const safeName = escapeHtml(card.name);
            const deckList = card.decks.map(d => escapeHtml(d)).join(', ');
            const typeMeta = getMetaBinderTypeMeta(card);
            const sortCategory = getMetaBinderSortCategory(typeMeta);
            const cardDb = findCardRecord(card.name, card.set, card.number);
            const dexNumber = sortCategory === 'Pokemon' ? getMetaBinderPokemonDex(card, cardDb) : Number.MAX_SAFE_INTEGER;
            const setOrder = getMetaBinderSetOrderValue(card.set);
            const numberSort = parseCardNumberForSort(card.number);
            const countLabel = card.ownershipMode === 'exact'
                ? `<span class="meta-binder-count-ok">${card.ownedExact}/${card.maxCount} ✓</span>`
                : (card.ownershipMode === 'intl-complete'
                    ? `<span class="meta-binder-count-intl">${card.ownedIntlTotal}/${card.maxCount} ✓</span>`
                    : `<span class="meta-binder-count-missing">${card.ownedIntlTotal}/${card.maxCount}</span>`);
            const ownershipHint = card.ownershipMode === 'intl-complete'
                ? ' (filled via other international prints)'
                : '';
            const safeCardId = escapeHtml(buildCardId(card.name, card.set, card.number));
            const ownedCount = card.ownedExact || 0;
            const userWantsCard = !!window.wunschKennung(buildCardId(card.name, card.set, card.number), card.cardId);
            const printCount = Array.isArray(card.familyRefs) ? card.familyRefs.length : 0;
            const safeSet = escapeHtml(String(card.set || ''));
            const safeNumber = escapeHtml(String(card.number || ''));

            return {
                name: card.name,
                html: `
                <div class="meta-binder-card ${statusClass}" data-type="${escapeHtml(typeMeta.type)}" data-set="${safeSet}" data-supertype="${escapeHtml(typeMeta.supertype)}" data-is-ace-spec="${typeMeta.isAceSpec ? 'true' : 'false'}" data-name="${safeName}" data-pokedex="${String(dexNumber)}" data-set-order="${String(setOrder)}" data-number-sort="${String(numberSort)}" data-deck-count="${String(card.decks ? card.decks.length : 0)}" data-card-id="${safeCardId}" data-family-refs="${escapeHtml((Array.isArray(card.familyRefs) ? card.familyRefs : []).join(','))}" data-max-count="${String(card.maxCount || 0)}" title="${mbText('mb.cardTitleUsedIn','Used in:')} ${deckList}${ownershipHint}">
                    ${imageUrl
                        ? `<img src="${safeImage}" alt="${safeName}" class="meta-binder-card-img" loading="lazy" onerror="this.style.display='none';this.nextElementSibling.style.display='flex'">
                           <div class="meta-binder-card-fallback" style="display:none">${safeName}</div>`
                        : `<div class="meta-binder-card-fallback">${safeName}<br><small>${escapeHtml(card.set)} ${escapeHtml(card.number)}</small></div>`}
                    <div class="pos-abs card-action-row-wide card-database-top-actions">
                        <button type="button" data-card-id="${safeCardId}" onclick="addCollectionFromCardDbButton(this)" class="btn-green card-badge" title="${mbText('mb.addToCollection','Add to collection ({owned}/{max})').replace('{owned}', ownedCount).replace('{max}', 4)}" aria-label="${mbText('mb.ariaAddToCollection','Add {name} to collection').replace('{name}', safeName)}">+</button>
                        <button type="button" data-card-id="${safeCardId}" onclick="removeCollectionFromCardDbButton(this)" class="btn-red card-badge" style="color: ${ownedCount > 0 ? '#fff' : '#999'}; background: ${ownedCount > 0 ? '#dc3545' : '#fff'};" title="${mbText('mb.removeFromCollection','Remove from collection ({owned}/{max})').replace('{owned}', ownedCount).replace('{max}', 4)}" aria-label="${mbText('mb.ariaRemoveFromCollection','Remove {name} from collection').replace('{name}', safeName)}">-</button>
                        <button type="button" data-card-id="${safeCardId}" data-alt-id="${escapeHtml(card.cardId || '')}" data-missing="${String(Math.max(0, (card.maxCount || 0) - (card.ownedExact || 0)))}" onclick="toggleWishlistMetaBinder(this)" class="btn-wishlist card-badge" style="color: #fff; background: ${userWantsCard ? '#E91E63' : '#F48FB1'}; border: 2px solid ${userWantsCard ? '#E91E63' : '#F48FB1'};" title="${userWantsCard ? mbText('mb.removeFromWishlist','Remove from wishlist') : mbText('mb.addMissingToWishlist','Add missing ({n}) to wishlist').replace('{n}', Math.max(0, (card.maxCount || 0) - (card.ownedExact || 0)))}" aria-label="${mbText('mb.ariaWishlistOnOff','{action} {name} wishlist').replace('{action}', userWantsCard ? 'Remove' : 'Add').replace('{name}', safeName)}">${userWantsCard ? '&#9829;' : '&#9825;'}</button>
                    </div>
                    <div class="meta-binder-card-info">
                        ${newBadge}
                        <span class="meta-binder-card-need">${card.maxCount}x</span>
                        <div class="deck-indicator-count">${card.decks.length} ${mbText('mb.deckIndicatorCountSuffix','Decks')}</div>
                        ${countLabel}
                    </div>
                    ${printCount > 1 ? `<button type="button" class="meta-binder-prints-btn" onclick="openRaritySwitcherFromDB('${escapeHtmlAttr(escapeArchetypeForJs(card.name))}','${escapeHtmlAttr(escapeArchetypeForJs(String(card.set || '')))}','${escapeHtmlAttr(escapeArchetypeForJs(String(card.number || '')))}')" title="${mbText('mb.printsAvailable','{n} print versions of this card exist — tap to switch art/set (deck limit stays {max}×)').replace('{n}', printCount).replace('{max}', card.maxCount || 4)}" aria-label="${mbText('mb.ariaShowAllPrints','Show all prints for {name}').replace('{name}', safeName)}">🎴 ${printCount} ${mbText('mb.printsBtnLabel','Versions')}</button>` : ''}
                </div>`
            };
        });

        // In All Prints mode: group consecutive same-name cards into horizontal flex rows
        if (metaBinderAllPrints) {
            const groups = [];
            let currentGroup = null;
            cardHtmlEntries.forEach(entry => {
                if (!currentGroup || currentGroup.name !== entry.name) {
                    currentGroup = { name: entry.name, cards: [] };
                    groups.push(currentGroup);
                }
                currentGroup.cards.push(entry.html);
            });
            grid.innerHTML = '<style>.meta-binder-print-group{display:flex;flex-wrap:wrap;gap:8px;align-items:flex-start;margin-bottom:16px;padding:10px;background:rgba(0,0,0,0.03);border-radius:10px;border:1px solid rgba(0,0,0,0.06)}.meta-binder-print-group .meta-binder-card{margin:0}</style>'
                + groups.map(g =>
                    g.cards.length > 1
                        ? `<div class="meta-binder-print-group">${g.cards.join('')}</div>`
                        : g.cards[0]
                ).join('');
        } else {
            grid.innerHTML = cardHtmlEntries.map(e => e.html).join('');
        }

            sortMetaBinder();
            refreshMetaBinderOwnership();
    }

    // ── Ensure meta data is loaded before building the binder ──
    async function ensureMetaDataLoaded() {
        const promises = [];

        // Load Current Meta Analysis if not already present
        if (!window.currentMetaAnalysisLoaded) {
            if (typeof loadCurrentAnalysis === 'function') {
                console.log('[MetaBinder] Triggering loadCurrentAnalysis()…');
                promises.push(loadCurrentAnalysis().catch(e => console.warn('[MetaBinder] loadCurrentAnalysis failed:', e)));
            } else if (typeof loadCurrentMetaAnalysis === 'function') {
                console.log('[MetaBinder] Triggering loadCurrentMetaAnalysis()…');
                promises.push(loadCurrentMetaAnalysis().catch(e => console.warn('[MetaBinder] loadCurrentMetaAnalysis failed:', e)));
            } else {
                // Direct CSV fallback
                console.log('[MetaBinder] No loader found, loading CSV directly…');
                promises.push((async () => {
                    try {
                        const data = await loadCSV('current_meta_card_data.csv');
                        if (data && data.length > 0) {
                            window.currentMetaAnalysisData = data;
                            if (typeof populateCurrentMetaDeckSelect === 'function') {
                                await populateCurrentMetaDeckSelect(data);
                            }
                            window.currentMetaAnalysisLoaded = true;
                        }
                    } catch (e) { console.warn('[MetaBinder] Direct CSV load failed:', e); }
                })());
            }
        }

        // Load City League Analysis if not already present
        if (!window.cityLeagueAnalysisLoaded) {
            if (typeof loadCityLeagueAnalysis === 'function') {
                console.log('[MetaBinder] Triggering loadCityLeagueAnalysis()…');
                promises.push(loadCityLeagueAnalysis().catch(e => console.warn('[MetaBinder] loadCityLeagueAnalysis failed:', e)));
            } else {
                // Direct CSV fallback
                console.log('[MetaBinder] No CL loader found, loading CSV directly…');
                promises.push((async () => {
                    try {
                        const data = await loadCSV('city_league_analysis.csv');
                        if (data && data.length > 0) {
                            window.cityLeagueAnalysisData = data;
                            if (typeof populateCityLeagueDeckSelect === 'function') {
                                await populateCityLeagueDeckSelect(data);
                            }
                            window.cityLeagueAnalysisLoaded = true;
                        }
                    } catch (e) { console.warn('[MetaBinder] Direct CL CSV load failed:', e); }
                })());
            }
        }

        // Always load both City League eras for Meta Binder source buckets.
        promises.push((async () => {
            try {
                const [currentRows, pastRows] = await Promise.all([
                    loadCSV('city_league_analysis.csv').catch(() => []),
                    loadCSV('city_league_analysis_past.csv').catch(() => [])
                ]);
                if (Array.isArray(currentRows) && currentRows.length > 0) {
                    window.cityLeagueAnalysisDataCurrent = currentRows;
                }
                if (Array.isArray(pastRows) && pastRows.length > 0) {
                    window.cityLeagueAnalysisDataPast = pastRows;
                    window.cityLeagueAnalysisM3Data = pastRows;
                }
            } catch (e) {
                console.warn('[MetaBinder] Could not load both city league eras:', e);
            }
        })());

        if (promises.length > 0) {
            console.log('[MetaBinder] Waiting for', promises.length, 'data sources…');
            // Defensive timeout: never block the binder forever on a stalled
            // loader (e.g. a raw fetch with no timeout). Proceed with whatever
            // loaded; the caller shows a "no data" toast if nothing arrived.
            const timeoutMs = 30000;
            const timeout = new Promise(resolve => setTimeout(() => {
                console.warn('[MetaBinder] data load timed out after', timeoutMs, 'ms — proceeding with partial data');
                resolve();
            }, timeoutMs));
            await Promise.race([Promise.all(promises), timeout]);
            console.log('[MetaBinder] Data loading complete.',
                'currentMetaAnalysisData:', Array.isArray(window.currentMetaAnalysisData) ? window.currentMetaAnalysisData.length + ' rows' : 'null',
                'cityLeagueAnalysisData:', Array.isArray(window.cityLeagueAnalysisData) ? window.cityLeagueAnalysisData.length + ' rows' : 'null');
        }
    }

    // ── Main: build the binder ──
    // Previous-binder baseline, loaded once per page session (see
    // _buildMetaBinderInner for why rebuilds must reuse it).
    let _mbSessionBaseline = null;

    async function buildMetaBinder() {
        const grid = document.getElementById('metaBinderGrid');
        if (grid) grid.innerHTML = `<p class="color-grey">${mbText('mb.loading', 'Loading meta data…')}</p>`;
        try {
            await _buildMetaBinderInner(grid);
        } catch (err) {
            // Never leave the spinner stuck: surface the failure and clear it.
            console.error('[MetaBinder] build failed:', err);
            if (grid) grid.innerHTML = `<p class="color-grey">${mbText('mb.buildError', 'Could not build the binder — please try again.')}</p>`;
            showToast(mbText('mb.buildError', 'Could not build the binder — please try again.'), 'error');
        }
    }

    async function _buildMetaBinderInner(grid) {
        console.log('[MetaBinder] Building binder…');
        await ensureMetaDataLoaded();

        const currentMetaRows = Array.isArray(window.currentMetaAnalysisData) ? window.currentMetaAnalysisData : [];
        window._metaBinderCurrentMetaLabel = getCurrentMetaFormatLabelFromRows(currentMetaRows);
        const currentTop20 = await getTopCurrentMetaArchetypes(20);

        const cityCurrentRows = Array.isArray(window.cityLeagueAnalysisDataCurrent)
            ? window.cityLeagueAnalysisDataCurrent
            : (Array.isArray(window.cityLeagueAnalysisData) ? window.cityLeagueAnalysisData : []);
        const cityPastRows = Array.isArray(window.cityLeagueAnalysisDataPast)
            ? window.cityLeagueAnalysisDataPast
            : (Array.isArray(window.cityLeagueAnalysisM3Data) ? window.cityLeagueAnalysisM3Data : []);

        const cityCurrentTop10 = await getTopCityArchetypes('city_league_archetypes_comparison.csv', cityCurrentRows, 10);
        const cityPastTop10 = await getTopCityArchetypes('city_league_archetypes_past_comparison.csv', cityPastRows, 10);

        const topGroupDefs = [
            { title: 'Top 20 Current Meta', source: 'current-meta', names: currentTop20 },
            { title: 'Top 10 City League current', source: 'city-current', names: cityCurrentTop10 },
            { title: 'Top 10 City League past', source: 'city-past', names: cityPastTop10 }
        ];

        const metricMaps = await loadMetaBinderArchetypeMetricMaps();
        window._metaBinderArchetypeGroups = buildMetaBinderArchetypeGroups(topGroupDefs, metricMaps);

        const sourceTargets = [
            ...currentTop20.map(name => ({ name, source: 'current-meta' })),
            ...cityCurrentTop10.map(name => ({ name, source: 'city-current' })),
            ...cityPastTop10.map(name => ({ name, source: 'city-past' }))
        ];

        console.log('[MetaBinder] Source archetypes:', {
            currentTop20: currentTop20.length,
            cityCurrentTop10: cityCurrentTop10.length,
            cityPastTop10: cityPastTop10.length
        });

        if (sourceTargets.length === 0) {
            showToast(mbText('mb.noData', 'No meta data loaded yet. Please visit Current Meta or City League first.'), 'warning');
            if (grid) grid.innerHTML = '';
            return;
        }

        const binderMap = collectBinderCards(sourceTargets);
        if (binderMap.size === 0) {
            showToast(mbText('mb.noCards', 'No card data found for the selected archetypes.'), 'warning');
            if (grid) grid.innerHTML = '';
            return;
        }

        // Baseline is loaded ONCE per page session: the chunk-poll rebuild
        // (card DB grew → re-render) must diff against the same baseline as
        // the first build, not against the snapshot the first build just
        // saved — that made every rebuild report "0 new".
        if (!_mbSessionBaseline) {
            _mbSessionBaseline = await loadPreviousBinderIds();
        }
        const delta = await computeDelta(binderMap, { previous: _mbSessionBaseline });

        // Persist explicitly (computeDelta no longer writes): this binder
        // becomes the baseline for the NEXT session's New/Dropped diff.
        await saveBinderSnapshot(new Set(binderMap.keys()), delta.cards);

        // Store on window for the action buttons
        window._metaBinderDelta = delta;

        renderMetaBinder(delta);
        showToast(mbText('mb.generated', 'Meta Binder generated!'), 'success');
    }

    // ── Quick-Action: Send NEW cards to proxy printer ──
    function metaBinderProxyNewCards() {
        const delta = window._metaBinderDelta;
        if (!delta || !delta.cards) return;

        const newCards = delta.cards.filter(c => c.isNew && c.missing > 0);
        if (newCards.length === 0) {
            showToast(mbText('mb.noNewMissing', 'No new missing cards to proxy.'), 'info');
            return;
        }

        let totalAdded = 0;
        newCards.forEach(card => {
            if (typeof addCardToProxy === 'function') {
                addCardToProxy(card.name, card.set, card.number, card.missing, true);
                totalAdded += card.missing;
            }
        });

        if (typeof renderProxyQueue === 'function') renderProxyQueue();
        showToast(mbText('mb.proxyNewDone', '{count} new cards sent to Proxy Printer.').replace('{count}', String(totalAdded)), 'success');
    }

    // ── Quick-Action: Add missing to wishlist ──
    function metaBinderAddMissingToWishlist() {
        const delta = window._metaBinderDelta;
        if (!delta || !delta.cards) return;

        if (!window.auth?.currentUser) {
            showToast(mbText('mb.signInRequired', 'Please sign in to use this feature.'), 'warning');
            return;
        }

        const missingCards = delta.cards.filter(c => c.missing > 0);
        if (missingCards.length === 0) {
            showToast(mbText('mb.nothingMissing', 'All cards are already in your collection!'), 'info');
            return;
        }

        let added = 0;
        missingCards.forEach(card => {
            const kartenId = buildCardId(card.name, card.set, card.number);   // VP-34: nicht der Familienschluessel
            if (!window.userWishlist || !window.userWishlist.has(kartenId)) {
                if (typeof addToWishlist === 'function') {
                    addToWishlist(kartenId);
                    added++;
                }
            }
        });

        showToast(mbText('mb.wishlistDone', '{count} cards added to wishlist.').replace('{count}', String(added)), 'success');
    }

    // ── Quick-Action: Send missing to proxy printer ──
    function metaBinderSendMissingToProxy() {
        const delta = window._metaBinderDelta;
        if (!delta || !delta.cards) return;

        const missingCards = delta.cards.filter(c => c.missing > 0);
        if (missingCards.length === 0) {
            showToast(mbText('mb.nothingMissing', 'All cards are already in your collection!'), 'info');
            return;
        }

        let totalAdded = 0;
        missingCards.forEach(card => {
            if (typeof addCardToProxy === 'function') {
                addCardToProxy(card.name, card.set, card.number, card.missing, true);
                totalAdded += card.missing;
            }
        });

        if (typeof renderProxyQueue === 'function') renderProxyQueue();
        showToast(mbText('mb.proxyDone', '{count} cards sent to Proxy Printer.').replace('{count}', String(totalAdded)), 'success');
    }

    // ── Expose ──
    // ── Re-render binder when remaining card DB chunks finish loading ──
    let _metaBinderChunkCount = 0;
    let _chunkPollId = null;

    function _startChunkPoll() {
        _metaBinderChunkCount = (window.allCardsDatabase || []).length;
        if (_chunkPollId) clearInterval(_chunkPollId);
        _chunkPollId = setInterval(() => {
            const cur = (window.allCardsDatabase || []).length;
            if (cur > _metaBinderChunkCount) {
                console.log('[MetaBinder] Card DB grew (' + _metaBinderChunkCount + ' → ' + cur + '), re-rendering…');
                _metaBinderChunkCount = cur;
                clearInterval(_chunkPollId);
                _chunkPollId = null;
                buildMetaBinder();
            }
        }, 1500);
        // Stop polling after 30s
        setTimeout(() => { if (_chunkPollId) { clearInterval(_chunkPollId); _chunkPollId = null; } }, 30000);
    }

    // Wrap buildMetaBinder to start chunk polling after each build
    const _origBuildMetaBinder = buildMetaBinder;
    async function buildMetaBinderWithChunkWatch() {
        await _origBuildMetaBinder();
        _startChunkPoll();
    }

    // ── Live-refresh ownership visuals for Meta Binder cards ──
    function refreshMetaBinderOwnership() {
        const grid = document.getElementById('metaBinderGrid');
        if (!grid) return;
        const collCounts = window.userCollectionCounts || new Map();

        grid.querySelectorAll('.meta-binder-card[data-card-id]').forEach(el => {
            const cardId = el.getAttribute('data-card-id');
            if (!cardId) return;

            const needEl = el.querySelector('.meta-binder-card-need');
            const maxCount = needEl ? (parseInt(needEl.textContent, 10) || 1) : 1;

            // ownedExact: count for this specific print
            const ownedExact = collCounts.get(cardId) || 0;

            // ownedIntlTotal: sum across all family prints
            const familyRefsRaw = el.getAttribute('data-family-refs') || '';
            const cardName = el.getAttribute('data-name') || '';
            let ownedIntlTotal = 0;
            if (familyRefsRaw && cardName) {
                familyRefsRaw.split(',').forEach(ref => {
                    const dashIdx = ref.indexOf('-');
                    if (dashIdx < 0) return;
                    const set = ref.substring(0, dashIdx).trim();
                    const num = ref.substring(dashIdx + 1).trim();
                    if (!set || !num) return;
                    ownedIntlTotal += collCounts.get(cardName + '|' + set + '|' + num) || 0;
                });
            } else {
                ownedIntlTotal = ownedExact;
            }

            // Determine 3-state ownership
            const isOwned = ownedExact >= maxCount;
            const isIntl = !isOwned && ownedIntlTotal >= maxCount;
            const isMissing = !isOwned && !isIntl;

            // Update CSS classes
            el.classList.toggle('meta-binder-card-owned', isOwned);
            el.classList.toggle('card-owned', isOwned || isIntl);
            el.classList.toggle('meta-binder-card-owned-intl', isIntl);
            el.classList.toggle('meta-binder-card-missing', isMissing);
            el.classList.toggle('card-missing', isMissing);

            // Update count badge
            const badge = el.querySelector('.meta-binder-count-ok') || el.querySelector('.meta-binder-count-missing') || el.querySelector('.meta-binder-count-intl');
            if (badge) {
                if (isOwned) {
                    badge.className = 'meta-binder-count-ok';
                    badge.textContent = ownedExact + '/' + maxCount + ' \u2713';
                } else if (isIntl) {
                    badge.className = 'meta-binder-count-intl';
                    badge.textContent = ownedIntlTotal + '/' + maxCount + ' \u2713';
                } else {
                    badge.className = 'meta-binder-count-missing';
                    badge.textContent = ownedIntlTotal + '/' + maxCount;
                }
            }

            // Update +/- buttons
            const plusBtn = el.querySelector('.btn-green[data-card-id]');
            const minusBtn = el.querySelector('.btn-red[data-card-id]');
            if (plusBtn) plusBtn.title = 'Add to collection (' + ownedExact + '/4)';
            if (minusBtn) {
                minusBtn.title = 'Remove from collection (' + ownedExact + '/4)';
                minusBtn.style.color = ownedExact > 0 ? '#fff' : '#999';
                minusBtn.style.background = ownedExact > 0 ? '#dc3545' : '#fff';
            }

            // Update wishlist heart button
            const wishBtn = el.querySelector('.btn-wishlist[data-card-id]');
            if (wishBtn) {
                const onWishlist = window.userWishlist && window.userWishlist.has(cardId);
                const missingNow = Math.max(0, maxCount - ownedExact);
                wishBtn.setAttribute('data-missing', String(missingNow));
                wishBtn.style.background = onWishlist ? '#E91E63' : '#F48FB1';
                wishBtn.style.borderColor = onWishlist ? '#E91E63' : '#F48FB1';
                wishBtn.innerHTML = onWishlist ? '&#9829;' : '&#9825;';
                wishBtn.title = onWishlist
                    ? 'Remove from wishlist'
                    : 'Add missing (' + missingNow + ') to wishlist';
            }
        });
    }

    /* Sprachwechsel zeichnet den Meta Binder neu.
     *
     * URSACHE (gemessen 30.08.2026): renderMetaBinder() baut Kennzahlen-
     * leiste, Filterzeile und Kartenraster als HTML-String zusammen.
     * switchLanguage() ruft nur updateTranslationsInDOM(), und das
     * erreicht ausschliesslich Elemente mit data-i18n — gebautes Markup
     * hat keins. FOLGE: nach dem Umschalten blieben Beschriftungen wie
     * "Neu seit letztem Generate" oder "Fehlend (Karten / Kopien)" in
     * der alten Sprache stehen, bis der Nutzer neu generierte.
     *
     * Nur neu zeichnen, wenn das Raster ueberhaupt schon gefuellt ist —
     * sonst baut ein Sprachwechsel auf einer anderen Seite still Inhalt
     * in einen verborgenen Reiter. Vorbild: js/app-quellen.js.
     */
    document.addEventListener('languageChanged', function () {
        var grid = document.getElementById('metaBinderGrid');
        if (!grid || !grid.children.length) return;
        var delta = window._metaBinderDelta;
        if (!delta || !Array.isArray(delta.cards)) return;
        try {
            renderMetaBinder(delta);
        } catch (err) {
            console.warn('[i18n] Meta Binder nicht neu gezeichnet:', err);
        }
    });

    window.buildMetaBinder = buildMetaBinderWithChunkWatch;
    window.loadSavedMetaBinder = loadSavedMetaBinder;
    window.metaBinderLeerzustand = metaBinderLeerzustand;
    window.metaBinderLeerzustandSetzen = leerzustandSetzen;
    window.refreshMetaBinderOwnership = refreshMetaBinderOwnership;
    window.metaBinderAddMissingToWishlist = metaBinderAddMissingToWishlist;
    window.metaBinderSendMissingToProxy = metaBinderSendMissingToProxy;
    window.metaBinderProxyNewCards = metaBinderProxyNewCards;
    window.setMetaBinderFilter = setMetaBinderFilter;
    window.setMetaBinderPrintView = setMetaBinderPrintView;
    window.applyComplexMetaFilter = applyComplexMetaFilter;
    window.openMetaBinderDroppedModal = openMetaBinderDroppedModal;
    window.closeMetaBinderDroppedModal = closeMetaBinderDroppedModal;

    // ── Shared internals for Custom Binder ──
    window._mbShared = {
        ensureMetaDataLoaded,
        collectBinderCards,
        computeDelta,
        sortMetaCards,
        sortMetaCardsAllPrints,
        parseIntlPrintRef,
        buildCardId,
        findCardImage,
        findCardRecord,
        getMetaBinderTypeMeta,
        getMetaBinderSortCategory,
        getMetaBinderPokemonDex,
        getMetaBinderSetOrderValue,
        parseCardNumberForSort,
        compareMetaBinderEntries,
        normalizeArchetypeKey,
        getCardsForArchetypeSource,
        escapeArchetypeForJs,
        pickArchetypeBannerImage,
        mbText,
        formatMetaBinderMetric,
        loadMetaBinderArchetypeMetricMaps,
        buildMetaBinderArchetypeGroups,
        getCurrentMetaFormatLabelFromRows,
        getTopCurrentMetaArchetypes,
        getTopCityArchetypes
    };
})();
