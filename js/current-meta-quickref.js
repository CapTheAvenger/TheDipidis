/*
 * Quick Reference Lists + 3-way Compare (Feature B)
 *
 * Renders two reference-list panels in the Current Meta tab — Latest
 * Major (one specific best-placed player's deck) and Latest Online
 * (typical aggregated build) — plus a custom modal that compares the
 * deck-builder's output against both lists side-by-side.
 *
 * Data flow:
 *   • Best Major:  MostConsistencyBuilder.listsForArchetype() →
 *                  filter to latest tournament_date → lowest place
 *                  → tiebreak by weighted win-rate. Same lookup the
 *                  Past Meta "Most Successful List" panel uses.
 *   • Best Online: online_tournament_dated_cards.csv → filter to
 *                  archetype's latest tournament_date → build a
 *                  60-ish-card list from Math.round(average_count)
 *                  per card. The online data is per-tournament
 *                  aggregated (no per-player decklists exist for
 *                  online events on limitless), so a synthesized
 *                  "typical build" is the most faithful one-list
 *                  representation we can produce.
 *
 * 3-way compare: collects card-name → {builder, major, online}
 * counts, sorts by max(count) desc, renders a single table where
 * each row is color-coded by how many sources carry the card:
 *   green = all 3, yellow = 2 of 3, red = only 1.
 *
 * No global state beyond two lazy caches (online CSV + last loaded
 * archetype's reference lists) so the panels stay cheap to re-render
 * when the user flips archetypes.
 */
(function (global) {
  'use strict';

  // ── Online data cache ─────────────────────────────────────────────
  // online_tournament_dated_cards.csv is ~3 MB; we parse it once
  // per session and keep it in memory. Refreshes on hard-reload.
  let _onlineRowsPromise = null;

  function _loadOnlineDatedCards() {
    if (_onlineRowsPromise) return _onlineRowsPromise;
    _onlineRowsPromise = new Promise((resolve) => {
      if (typeof Papa === 'undefined' || !Papa.parse) {
        console.warn('[QuickRef] PapaParse not loaded — online data unavailable');
        resolve([]);
        return;
      }
      Papa.parse('data/online_tournament_dated_cards.csv?t=' + Date.now(), {
        download:       true,
        header:         true,
        delimiter:      ';',
        skipEmptyLines: true,
        complete:       (res) => resolve(res.data || []),
        error:          (err) => {
          console.warn('[QuickRef] Failed to load online dated cards:', err);
          resolve([]);
        },
      });
    });
    return _onlineRowsPromise;
  }

  function _norm(s) {
    return String(s || '').trim().toLowerCase();
  }

  function _escHtml(s) {
    return String(s ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
  }

  function _cleanTournamentName(name) {
    return String(name || '').replace(/\s*[-|•–]\s*Limitless\s*$/i, '');
  }

  function _winRate(list) {
    const games = (list.wins || 0) + (list.losses || 0) + (list.ties || 0);
    if (games <= 0) return 0;
    return ((list.wins || 0) + 0.5 * (list.ties || 0)) / games;
  }

  // Consolidate same-name printings inside one list — mirrors the
  // de-dup we apply in MostConsistencyBuilder + Past Meta, so basic
  // energies split across set prints render as one entry instead of
  // one row per printing.
  function _consolidateCards(rawCards) {
    const byName = new Map();
    for (const c of (rawCards || [])) {
      const key = _norm(c.name);
      if (!key) continue;
      if (!byName.has(key)) {
        byName.set(key, {
          name: c.name,
          set_code: c.set_code || '',
          set_number: c.set_number || '',
          count: 0,
          type: c.type || '',
          is_ace_spec: !!c.is_ace_spec,
          _inclusion: 0,   // sum of deck_inclusion_count across merged prints
          _avg: 0,         // max average_count across merged prints
        });
      }
      const e = byName.get(key);
      e.count += (c.count || 0);
      e._inclusion += (c._inclusion || 0);
      if ((c._avg || 0) > e._avg) e._avg = c._avg || 0;
      if (!e.set_code && c.set_code) {
        e.set_code = c.set_code;
        e.set_number = c.set_number;
      }
      if (c.is_ace_spec) e.is_ace_spec = true;
      if (!e.type && c.type) e.type = c.type;
    }
    return Array.from(byName.values());
  }

  // Legalize the synthesized "Latest Online · Typical Build".
  // findBestOnlineBuild rounds the per-card average across
  // `total_decks_in_archetype` decks, so whenever >1 deck is averaged the raw
  // result can break deck legality: more than 4 copies of a card (two prints
  // each rounding up — e.g. Charcadet 4 + 1 = 5), more than one Ace Spec (each
  // deck's different Ace Spec rounds to a 1-of), and a >60-card total
  // (reported "2 Decks · 69 cards"). Enforce a legal 60-card list: ≤4 copies
  // except Basic Energy, ≤1 Ace Spec (keep the most-played one), then trim to
  // 60 by dropping the least-confident copies first — lowest deck-inclusion,
  // i.e. exactly the cards that appeared in only one of the averaged decks,
  // which is where the artifacts live. Pure function (unit-tested).
  function _legalizeOnlineBuild(cards) {
    const out = (cards || []).map(c => Object.assign({}, c, { count: c.count || 0 }));
    // ≤4 copies, except Basic Energy (which may run any number).
    out.forEach(c => {
      if (String(c.type || '') !== 'Basic Energy') c.count = Math.min(c.count, 4);
    });
    // ≤1 Ace Spec — keep the highest-count (then highest-inclusion) one.
    const aces = out
      .filter(c => c.is_ace_spec && c.count > 0)
      .sort((a, b) => (b.count - a.count) || ((b._inclusion || 0) - (a._inclusion || 0)));
    aces.slice(1).forEach(c => { c.count = 0; });
    let kept = out.filter(c => c.count > 0);
    // Trim to 60: remove copies from the least-confident cards first.
    let total = kept.reduce((s, c) => s + c.count, 0);
    if (total > 60) {
      const order = kept.slice().sort((a, b) =>
        ((a._inclusion || 0) - (b._inclusion || 0)) ||
        (a.count - b.count) ||
        ((a._avg || 0) - (b._avg || 0))
      );
      for (const c of order) {
        if (total <= 60) break;
        const remove = Math.min(c.count, total - 60);
        c.count -= remove;
        total -= remove;
      }
      kept = kept.filter(c => c.count > 0);
    }
    return kept;
  }

  // ── Best Major: best-placed list from latest tournament ──────────
  //
  // Reuses MostConsistencyBuilder's per-decklist index. "Latest"
  // means the most recent tournament_date across all tournaments
  // that carry this archetype — current meta is forward-looking,
  // so the freshest event always wins.
  // The full data/format_window.json (the inline window._formatWindow
  // snapshot carries only the set codes, not in_person_legal_date, which is
  // what decides whether a major belongs to the current format). Cached —
  // one fetch per page load.
  let _fwPromise = null;
  function _loadFormatWindow() {
    if (!_fwPromise) {
      _fwPromise = fetch('data/format_window.json?t=' + Date.now())
        .then(r => {
          if (!r.ok) throw new Error('format_window HTTP ' + r.status);
          return r.json();
        })
        // Fail open for THIS call but do not cache the failure — a
        // hiccup on first paint must not leave the gate off for the
        // whole session.
        .catch(() => { _fwPromise = null; return null; });
    }
    return _fwPromise;
  }

  // A major played before the current format's first legal in-person day
  // belongs to the previous format. Driven entirely by format_window.json —
  // no set codes in code, so the gate survives every future rotation
  // untouched. On any doubt (missing dates) it says "current": hiding real
  // data on a config hiccup would be worse than the label being generous.
  function _isPreviousFormatMajor(tournamentDate, fw) {
    const d = String(tournamentDate || '').trim();
    const legal = fw && String(fw.in_person_legal_date || '').trim();
    if (!d || !legal) return false;
    return d < legal;
  }

  async function findBestMajorList(archetype) {
    const builder = global.MostConsistencyBuilder;
    if (!builder || typeof builder.loadData !== 'function') {
      throw new Error('builder-not-loaded');
    }
    await builder.loadData();
    /* Mit Namensbruecke (06.12.2026): die Major-Listen der
       Limitless-Hauptseite heissen teils anders als bei labs
       („Hydrapple“ statt „Ogerpon Meganium Hydrapple“). */
    const holen = typeof builder.listsForArchetypeMitBruecke === 'function'
      ? builder.listsForArchetypeMitBruecke : builder.listsForArchetype;
    let lists = (holen(archetype) || []).slice();
    if (lists.length === 0) return null;

    /* NUR PRAESENZTURNIERE. EIN MAJOR IST EIN MAJOR (15.09.2026).
     * ---------------------------------------------------------
     * Gemeldet: "das deck was bei letztes Major steht ist gar kein Major
     * Deck, sondern ein Online Deck".
     *
     * Gemessen in data/tournament_decklists_per_player.csv: die Datei
     * fuehrt BEIDE Welten in derselben Tabelle und trennt sie ueber die
     * Spalte `quelle` — 68.892 Zeilen "online", 30.459 Zeilen "papier".
     * Diese Funktion nahm einfach das juengste Datum ueber ALLE Zeilen,
     * und das war am 15.09.2026 das Online-Turnier "Vault Of Games |
     * NOT SO Midnight Madness #4" (quelle=online, Feld 65). Das
     * juengste PRAESENZturnier lag auf dem 28.08.2026.
     *
     * Der Kasten heisst "Aktuelles Major". Er darf deshalb nur aus
     * `papier` schoepfen; gibt es dort nichts, ist die ehrliche Antwort
     * die leere — nicht die naechstbeste Liste aus der anderen Welt.
     * Die Online-Seite hat ihren eigenen Kasten und ihre eigene Quelle.
     *
     * `quelle` steht am Listenobjekt selbst (js/deck-builder-consistency.js
     * baut es mit), also gibt es hier keine zweite Ladung. */
    /* FE-77: unter einer Variante nur deren Listen. */
    const _var = global.DeckVariante;
    const _varAktiv = !!(_var && _var.aktiv(archetype));
    if (_varAktiv) lists = _var.filtere(lists, _var.zustand().karten);

    const vorFilter = lists.length;
    lists = lists.filter(l => String(l.quelle || '').trim() === 'papier');
    if (lists.length === 0 && _varAktiv) return { varianteLeer: true };
    if (lists.length === 0) {
        // Der Unterschied zaehlt: "es gibt zu diesem Deck ueberhaupt keine
        // Listen" ist etwas anderes als "es gibt welche, aber nur online".
        // Ein Satz, der das Zweite als das Erste ausgibt, schickt den Leser
        // auf die Suche nach Daten, die er schon sieht.
        return vorFilter ? { nurOnline: true } : null;
    }

    // Narrow to the latest tournament_date.
    const latestDate = lists.reduce((acc, l) => {
      const d = (l.tournament_date || '');
      return d > acc ? d : acc;
    }, '');
    if (latestDate) {
      lists = lists.filter(l => (l.tournament_date || '') === latestDate);
    }

    lists.sort((a, b) => {
      const pA = a.place || 99999, pB = b.place || 99999;
      if (pA !== pB) return pA - pB;
      return _winRate(b) - _winRate(a);
    });
    const best = lists[0];
    const fw = await _loadFormatWindow();
    if (_isPreviousFormatMajor(best.tournament_date, fw)) {
      // NAIC 2026 (2026-06-10) is genuinely the latest major on record — but
      // it was played in the PREVIOUS format. Presenting it unlabelled as
      // "Latest Major" a week into TEF-PBL is a wrong meta assignment, which
      // is exactly what got reported. Return a marker so the caller renders
      // an honest empty state instead of the old-format deck.
      return {
        previousFormat: true,
        formatKey: (typeof window.getCurrentMetaFormat === 'function' && window.getCurrentMetaFormat()) || '',
        firstLegal: (fw && fw.in_person_legal_date) || '',
        tournament_name: best.tournament_name || '',
        tournament_date: best.tournament_date || ''
      };
    }
    return { ...best, cards: _consolidateCards(best.cards) };
  }

  /* D2-12 (07.10.2026): das Datum stand als ISO-Tag (2026-09-26) neben
     deutschen Daten. Das Wort „Punkte“ hinter der Quote war auf der
     Vergleichsseite drin und flog auf Hausis Wunsch wieder raus (Platz). */
  function _datumLesbar(roh) {
    const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(roh || '').trim());
    if (!m || (typeof getLang === 'function' && getLang() === 'en')) return String(roh || '');
    return m[3] + '.' + m[2] + '.' + m[1];
  }

  // ── Best Online: typical build from latest online tournament ─────
  //
  // The online CSV is per-tournament aggregated (no player-level
  // decklists exist on limitless for online events). We pick the
  // latest tournament_date for the archetype, then synthesize a
  // single representative deck by taking Math.round(average_count)
  // for every card with positive average. This is the same shape
  // the deck-builder produces, so the 3-way diff is apples-to-apples.
  //
  // FALLBACK ONLY: used when online_best_decklists.json (the REAL best-placed
  // decklist produced by the scraper) isn't available yet or doesn't cover the
  // archetype. The real list is always preferred — see findBestOnlineBuild.
  async function _findSynthesizedOnlineBuild(archetype) {
    const rows = await _loadOnlineDatedCards();
    if (!Array.isArray(rows) || rows.length === 0) return null;

    const archNorm = _norm(archetype);
    const archRows = rows.filter(r => _norm(r.archetype) === archNorm);
    if (archRows.length === 0) return null;

    const latestDate = archRows.reduce((acc, r) => {
      const d = String(r.tournament_date || '').trim();
      return d > acc ? d : acc;
    }, '');
    if (!latestDate) return null;

    const dayRows = archRows.filter(r => String(r.tournament_date || '').trim() === latestDate);
    if (dayRows.length === 0) return null;

    // Multiple online tournaments can share a date — e.g. on 2026-06-09
    // both "Sunny's Weekly #260" and "Card Temple Weekly Battles #62"
    // ran Mega Greninja decks. Before this guard the function summed
    // card counts across every tournament on latestDate but only kept
    // the FIRST tournament's name/deck-count, producing nonsense like
    // "1 Decks · 120 cards" and per-card totals above the 4-copy limit
    // (Froakie 8, Lillie's Determination 8 — both = 4 + 4 from two
    // separate tournaments). Pick ONE tournament to represent
    // "Latest Online · Typical Build": the strongest sample first
    // (largest total_decks_in_archetype), break ties by larger
    // total_players (more prestige), final deterministic tiebreak on
    // tournament_id so identical rankings stay stable across reloads.
    const perTournament = new Map();
    for (const r of dayRows) {
      const tid = String(r.tournament_id || '').trim();
      if (!tid) continue;
      let agg = perTournament.get(tid);
      if (!agg) {
        agg = {
          tournament_id: tid,
          tournament_name: String(r.tournament_name || '').trim(),
          total_decks_in_archetype: 0,
          total_players: 0,
        };
        perTournament.set(tid, agg);
      }
      const td = parseInt(r.total_decks_in_archetype || '0', 10) || 0;
      if (td > agg.total_decks_in_archetype) agg.total_decks_in_archetype = td;
      const tp = parseInt(r.total_players || '0', 10) || 0;
      if (tp > agg.total_players) agg.total_players = tp;
    }
    const candidates = Array.from(perTournament.values());
    if (candidates.length === 0) return null;
    candidates.sort((a, b) =>
      (b.total_decks_in_archetype - a.total_decks_in_archetype) ||
      (b.total_players - a.total_players) ||
      a.tournament_id.localeCompare(b.tournament_id)
    );
    const winnerTid = candidates[0].tournament_id;
    const winnerRows = dayRows.filter(r => String(r.tournament_id || '').trim() === winnerTid);

    // The dated CSV uses one row per (tournament × archetype × card).
    // Since we now narrowed to a single tournament_date AND a single
    // archetype AND a single tournament, every row here is one card
    // variant. Build the synthesized list straight off
    // Math.round(average_count).
    const cards = [];
    let tournamentId = '';
    let tournamentName = '';
    let totalDecksInArchetype = 0;
    // Die Feldgroesse stand schon in der Datei und wurde bisher nur als
    // Sortier-Tiebreak gelesen und danach weggeworfen. Sie ist der
    // Nenner, der unter der Kachel fehlte — siehe _renderRefHeader.
    let totalPlayers = 0;
    for (const r of winnerRows) {
      const name = String(r.card_name || '').trim();
      if (!name) continue;
      const avg = parseLocaleNumber(r.average_count || '0', 0);
      if (!Number.isFinite(avg) || avg < 0.5) continue;  // <0.5 rounds to 0
      const count = Math.min(60, Math.max(1, Math.round(avg)));
      cards.push({
        name,
        set_code:   String(r.set_code || '').trim(),
        set_number: String(r.set_number || '').trim(),
        count,
        type:       String(r.type || '').trim(),
        is_ace_spec: String(r.is_ace_spec || '').toLowerCase() === 'yes',
        _inclusion: parseInt(r.deck_inclusion_count || '0', 10) || 0,
        _avg:       avg,
      });
      if (!tournamentId)   tournamentId   = String(r.tournament_id || '').trim();
      if (!tournamentName) tournamentName = String(r.tournament_name || '').trim();
      const td = parseInt(r.total_decks_in_archetype || '0', 10) || 0;
      if (td > totalDecksInArchetype) totalDecksInArchetype = td;
      const tp = parseInt(r.total_players || '0', 10) || 0;
      if (tp > totalPlayers) totalPlayers = tp;
    }
    if (cards.length === 0) return null;

    return {
      tournament_id:    tournamentId,
      tournament_name:  tournamentName,
      tournament_date:  latestDate,
      total_decks_in_archetype: totalDecksInArchetype,
      total_players:    totalPlayers,
      cards: _legalizeOnlineBuild(_consolidateCards(cards)),
    };
  }

  // ── Best Online (REAL): the actual best-placed decklist of the last 7 days,
  // produced by current_meta_analysis_scraper into online_best_decklists.json.
  // No synthesis/averaging — an actual list a player ran. Falls back to the
  // synthesized build only when the file is missing or doesn't cover the
  // archetype (e.g. before the first scraper run that produces it).
  let _bestOnlinePromise = null;
  function _loadBestOnlineDecklists() {
    if (_bestOnlinePromise) return _bestOnlinePromise;
    if (typeof fetch !== 'function') {        // non-browser (unit tests) → fall back
      _bestOnlinePromise = Promise.resolve(null);
      return _bestOnlinePromise;
    }
    _bestOnlinePromise = fetch('data/online_best_decklists.json?t=' + Date.now())
      .then(r => (r.ok ? r.json() : null))
      .catch(() => null);
    return _bestOnlinePromise;
  }

  /* FE-77: unter einer Variante die beste Online-Liste, die die Variante
     spielt — aus den Einzellisten (juengstes Turnier, dann Platz). */
  async function _besteOnlineDerVariante(archetype) {
    const V = global.DeckVariante;
    const B = global.MostConsistencyBuilder;
    if (!V || !B) return null;
    try { await B.loadData(); } catch (e) { return null; }
    const lists = V.listenDerVariante(archetype).filter(l => String(l.quelle || '').trim() === 'online');
    if (!lists.length) return { varianteLeer: true };
    /* Beste BILANZ der letzten 14 Tage (vom juengsten Turnier der
       Variante aus): das juengste Turnier allein lieferte bei Mega Lucario
       mit Dudunsparce eine 1-2-Liste auf Platz 72 (gemessen 07.12.2026). */
    const juengst = lists.reduce((a, l) => ((l.tournament_date || '') > a ? (l.tournament_date || '') : a), '');
    const grenze = (() => { const d = new Date(juengst + 'T00:00:00Z'); if (isNaN(d)) return ''; d.setUTCDate(d.getUTCDate() - 14); return d.toISOString().slice(0, 10); })();
    const fenster = lists.filter(l => !grenze || (l.tournament_date || '') >= grenze);
    /* Bilanz = Siege minus Niederlagen (eine 2-0-Liste schlaegt sonst ein 7-1), dann Siege. */
    const saldo = (l) => (Number(l.wins) || 0) - (Number(l.losses) || 0);
    fenster.sort((a, b) => (saldo(b) - saldo(a)) || ((Number(b.wins) || 0) - (Number(a.wins) || 0))
      || ((b.tournament_date || '') < (a.tournament_date || '') ? -1 : (b.tournament_date || '') > (a.tournament_date || '') ? 1 : 0));
    const best = fenster[0];
    const w = Number(best.wins) || 0, lo = Number(best.losses) || 0, ti = Number(best.ties) || 0;
    return {
      isReal: true,
      tournament_id: best.tournament_id || '',
      tournament_name: best.tournament_name || '',
      tournament_date: best.tournament_date || '',
      place: best.place || '',
      player: best.player_name || '',
      wins: w, losses: lo, ties: ti,
      win_pct: (w + lo + ti) ? w / (w + lo + ti) * 100 : 0,
      total_players: 0,
      cards: _consolidateCards((best.cards || []).map(c => Object.assign({}, c, { count: c.count || 0 }))),
    };
  }

  async function findBestOnlineBuild(archetype) {
    const _var = global.DeckVariante;
    if (_var && _var.aktiv(archetype)) return _besteOnlineDerVariante(archetype);
    const best = await _loadBestOnlineDecklists();
    if (best && typeof best === 'object') {
      let entry = best[archetype];
      if (!entry) {
        const want = _norm(archetype);
        for (const k of Object.keys(best)) {
          if (_norm(k) === want) { entry = best[k]; break; }
        }
      }
      if (entry && Array.isArray(entry.cards) && entry.cards.length) {
        const m = String(entry.score || '').match(/^\s*(\d+)\s*-\s*(\d+)\s*-\s*(\d+)/);
        return {
          isReal:          true,
          tournament_id:   entry.tournament_id || '',
          tournament_name: entry.tournament_name || '',
          tournament_date: entry.tournament_date || '',
          place:           entry.place || '',
          player:          entry.player || '',
          wins:   m ? parseInt(m[1], 10) : 0,
          losses: m ? parseInt(m[2], 10) : 0,
          ties:   m ? parseInt(m[3], 10) : 0,
          win_pct: entry.win_pct || 0,
          total_players: entry.total_players || 0,
          cards: _consolidateCards((entry.cards || []).map(c => Object.assign({}, c, { count: c.count || 0 }))),
        };
      }
    }
    // Fallback: synthesized (legalized) build until the real file exists.
    return _findSynthesizedOnlineBuild(archetype);
  }

  // ── UI: render the two reference panels ──────────────────────────

  // Fill the `type` field from the global card DB when the source
  // CSV didn't carry it. The per-decklist CSV ships with type empty
  // on ~70 % of rows; without enrichment, _typeRank() returns the
  // "unknown" bucket for most cards and the type-grouped sort
  // collapses to count-desc only — Pokémon end up mixed in with
  // Energies and Trainers, which is what the user flagged on
  // 2026-06-10 ("Sortierung der Referenzdecks stimmt nicht").
  /* Hausi 08.12.2026 („Liste kopieren“ bei Ogerpon: „Energy: 0“): die
     Einzellisten fuehren Basis-Energien ohne Kartenart, und die Drucke
     (MEE, SVE …) stehen nicht in cardsBySetNumberMap — die Grass Energy
     landete ohne Art bei den Pokemon. Basis-Energien sind am Namen
     eindeutig (acht feste Namen), das ist hier kein Join ueber den Namen,
     sondern die Kartenart. */
  const _BASIS_ENERGIE = /^(basic\s+)?(grass|fire|water|lightning|psychic|fighting|darkness|metal|fairy)\s+energy$/i;
  function _enrichCardType(card) {
    if (card && card.type) return card;
    if (card && _BASIS_ENERGIE.test(String(card.name || '').trim())) { card.type = 'Basic Energy'; return card; }
    const set = String(card?.set_code || '').toUpperCase().trim();
    const num = String(card?.set_number || '').trim();
    if (!set || !num) return card;
    const db = global.cardsBySetNumberMap;
    if (!db) return card;
    // Try the exact key first, then variants for zero-pad drift —
    // limitless serves "057" but our CSV sometimes has "57".
    const numStripped = num.replace(/^0+/, '') || '0';
    const keys = [
      `${set}-${num}`,
      `${set}-${numStripped}`,
      `${set}-${numStripped.padStart(3, '0')}`,
    ];
    for (const k of keys) {
      const entry = db[k];
      if (entry && (entry.type || entry.card_type)) {
        card.type = entry.type || entry.card_type;
        return card;
      }
    }
    return card;
  }

  // typeOrder mirrors app-deck-builder.js sortCardsByType so the
  // reference panels and 3-way table land in the same order as the
  // Past Meta "Most Successful List" panel and the Card Overview
  // section. Pokemon→Supporter→Item→Tool→Stadium→SpecEnergy→BasicEnergy.
  const _TYPE_ORDER = {
    'Pokemon': 1, 'Supporter': 2, 'Item': 3, 'Tool': 4,
    'Stadium': 5, 'Special Energy': 6, 'Basic Energy': 7, 'Energy': 7,
  };

  function _typeRank(c) {
    _enrichCardType(c);
    const ty = _norm(c.type);
    if (!ty) return 99;  // unknown cards sink to the bottom instead
                         // of polluting the Pokemon block (which is
                         // what getCardTypeCategory('') returns).
    if (typeof global.getCardTypeCategory === 'function') {
      const cat = global.getCardTypeCategory(c.type || '');
      return _TYPE_ORDER[cat] || 99;
    }
    // Fallback when the canonical helper isn't loaded yet.
    if (ty.includes('special') && ty.includes('energy')) return 6;
    if (ty.includes('energy')) return 7;
    if (ty.includes('supp')) return 2;
    if (ty.includes('tool')) return 4;
    if (ty.includes('stadium')) return 5;
    if (ty.includes('item') || ty === 'trainer') return 3;
    if (ty.includes('pok')) return 1;
    return 99;
  }

  /* UI-95 (06.10.2026): die Referenz-Listen liessen sich nur ansehen.
     Jetzt „Liste kopieren“ im PTCGL-Format — Abschnitt nach Kartenart
     (_typeRank, Join ueber Set + Nummer), Kopfzeilen zaehlen KARTEN, nicht
     Zeilen (vgl. exportToPTCGL). Unbekannte Art steht bei den Pokemon, wie
     im Export des Deckbaus. */
  const _SVE_BASIS = { grass: '17', fire: '18', water: '19', lightning: '20', psychic: '21', fighting: '22', darkness: '23', metal: '24' };
  function _sveBasis(name) {
    const m = String(name || '').trim().match(/^(?:basic\s+)?(grass|fire|water|lightning|psychic|fighting|darkness|metal)\s+energy$/i);
    if (!m) return null;
    const typ = m[1].toLowerCase();
    return { name: typ.charAt(0).toUpperCase() + typ.slice(1) + ' Energy', nr: _SVE_BASIS[typ] };
  }

  function _refAlsPtcgl(cards) {
    const teile = { p: [], t: [], e: [] };
    const summe = { p: 0, t: 0, e: 0 };
    (cards || []).slice().sort((a, b) => {
      const tr = _typeRank(a) - _typeRank(b);
      return tr !== 0 ? tr : (b.count || 0) - (a.count || 0);
    }).forEach(c => {
      const n = c.count || 0;
      if (n <= 0) return;
      const rang = _typeRank(c);
      const k = (rang >= 2 && rang <= 5) ? 't' : (rang === 6 || rang === 7) ? 'e' : 'p';
      /* FE-81 (08.12.2026, Hausi): Basis-Energie immer als SVE 17–24 —
         die Turnierliste fuehrt den gespielten Druck (MEE 9 …), kopiert
         wird der festgelegte. */
      const basis = k === 'e' ? _sveBasis(c.name) : null;
      teile[k].push(basis
        ? `${n} ${basis.name} SVE ${basis.nr}`
        : `${n} ${c.name} ${String(c.set_code || '').toUpperCase()} ${c.set_number || ''}`.trim());
      summe[k] += n;
    });
    const total = summe.p + summe.t + summe.e;
    return `Pokémon: ${summe.p}\n${teile.p.join('\n')}\n\nTrainer: ${summe.t}\n${teile.t.join('\n')}`
      + `\n\nEnergy: ${summe.e}\n${teile.e.join('\n')}\n\nTotal Cards: ${total}`;
  }

  function _kopierKnopf(kind) {
    const de = (typeof getLang === 'function') ? getLang() === 'de' : true;
    return `<div class="cm-ref-aktionen"><button type="button" class="btn btn-secondary btn-sm cm-ref-kopieren" data-ref="${kind}">${de ? 'Liste kopieren (PTCGL)' : 'Copy list (PTCGL)'}</button></div>`;
  }

  function _refKopieren(kind) {
    const ref = kind === 'major' ? global.currentMetaBestMajor : global.currentMetaBestOnline;
    if (!ref || !ref.cards) return;
    const text = _refAlsPtcgl(ref.cards);
    const de = (typeof getLang === 'function') ? getLang() === 'de' : true;
    const n = (ref.cards || []).reduce((s, c) => s + (c.count || 0), 0);
    const ok = () => { if (typeof global.showDeckShareToast === 'function') global.showDeckShareToast(de ? `Liste kopiert (${n} Karten).` : `List copied (${n} cards).`); };
    const zeigen = () => { if (typeof global.showInputModal === 'function') global.showInputModal({ title: 'PTCGL', message: de ? 'Liste zum Kopieren:' : 'List to copy:', defaultValue: text, readonly: true, textarea: true }); };
    try {
      navigator.clipboard.writeText(text).then(ok).catch(zeigen);
    } catch (e) { zeigen(); }
  }

  if (typeof document !== 'undefined') {
    document.addEventListener('click', function (ev) {
      const b = ev.target && ev.target.closest && ev.target.closest('.cm-ref-kopieren');
      if (b) _refKopieren(b.dataset.ref);
    });
  }

  function _renderCardGrid(cards) {
    const sorted = cards.slice().sort((a, b) => {
      const tr = _typeRank(a) - _typeRank(b);
      if (tr !== 0) return tr;
      return (b.count || 0) - (a.count || 0);
    });
    const cells = sorted.map(c => {
      const set = String(c.set_code || '').trim().toUpperCase();
      const num = String(c.set_number || '').trim();
      // Prefer the site's unified image resolver — it (1) checks the
      // canonical all_cards_database for the real CDN URL, (2) falls
      // back to PokemonProxies for M-series JP sets, (3) zero-pads
      // the number for the limitless CDN pattern, (4) handles JP
      // fallback URLs. Hardcoding `${set}_${num}_R_EN_LG.png` (no
      // padding, no rarity variants) misses ~40 % of cards across
      // a typical deck — that was the missing-images report from
      // 2026-06-09.
      let img = '';
      if (set && num) {
        if (typeof global.getUnifiedCardImage === 'function') {
          try { img = global.getUnifiedCardImage(set, num) || ''; } catch (_) { img = ''; }
        }
        if (!img) {
          const padded = /^\d+$/.test(num) ? num.padStart(3, '0') : num;
          img = `https://limitlesstcg.nyc3.cdn.digitaloceanspaces.com/tpci/${set}/${set}_${padded}_R_EN_LG.png`;
        }
      }
      return `
        <div class="past-meta-best-card" title="${_escHtml(c.name)} (${c.count}x)">
          ${img ? `<img src="${img}" alt="${_escHtml(c.name)}" loading="lazy" onerror="this.style.display='none'">` : `<span style="display:flex;align-items:center;justify-content:center;height:100%;font-size:0.7rem;color:var(--ink-3);text-align:center;padding:4px;">${_escHtml(c.name)}</span>`}
          <div class="past-meta-best-card-count">${c.count}</div>
        </div>`;
    }).join('');
    return `<div class="past-meta-best-grid">${cells}</div>`;
  }

  function _tt(key, fallback) {
    return (typeof t === 'function') ? (t(key) || fallback) : fallback;
  }

  /* Der zuletzt gezeichnete Archetyp.
     Nur dafuer da, dass der Sprachwechsel unten dieselben zwei Panels
     noch einmal zeichnen kann — er bekommt sonst keinen Archetypen
     gereicht. */
  let _quickRefLastArchetype = null;

  /* Die beiden Quellen der Kacheln — als Objekt, damit ein Test sie
     ersetzen und renderQuickRefPanels AUSFUEHREN kann (Hausi 06.12.2026,
     18:17: beide Kacheln hingen bei „Lade Referenz-Listen…“). */
  const _quellen = {
    major: (a) => findBestMajorList(a),
    online: (a) => findBestOnlineBuild(a),
  };

  /* Was liefert die Major-Suche? {nurOnline:true} ist KEINE Liste —
     bis 06.12.2026 fiel es in den Zweig „Liste zeichnen“, las
     undefined.cards und warf; die Kacheln blieben auf „Lade…“ stehen
     (jedes Deck ohne Major-Liste, seit 18.11.2026). */
  function _majorArt(res) {
    if (!res || res.status !== 'fulfilled') return 'fehler';
    const v = res.value;
    if (!v) return 'leer';
    if (v.previousFormat) return 'vorformat';
    if (v.nurOnline) return 'nurOnline';
    if (v.varianteLeer) return 'varianteLeer';
    return Array.isArray(v.cards) ? 'liste' : 'leer';
  }

  /* Ein Fehler beim Zeichnen einer Kachel darf die andere nicht
     mitreissen und nie „Lade…“ stehen lassen. */
  function _sicherZeichnen(body, zeichne) {
    try { zeichne(); }
    catch (e) {
      try { console.error('[QuickRef]', e); } catch (_) {}
      body.innerHTML = `<p class="past-meta-section-hint past-meta-empty-state">${_escHtml(_tt('cm.quickRefLoadError', 'Could not load reference data.'))}</p>`;
    }
  }

  async function renderQuickRefPanels(archetype) {
    _quickRefLastArchetype = archetype || null;
    const section    = document.getElementById('currentMetaQuickRefSection');
    const majorBody  = document.getElementById('currentMetaQuickRefMajorBody');
    const onlineBody = document.getElementById('currentMetaQuickRefOnlineBody');
    if (!section || !majorBody || !onlineBody) return;

    if (!archetype) {
      section.classList.add('d-none');
      global.currentMetaBestMajor = null;
      global.currentMetaBestOnline = null;
      return;
    }

    section.classList.remove('d-none');
    const loading = `<div class="past-meta-loading-state">${_escHtml(_tt('cm.quickRefLoading', 'Loading…'))}</div>`;
    majorBody.innerHTML  = loading;
    onlineBody.innerHTML = loading;

    // Parallel — Major comes from per-decklist CSV (already in
    // memory via MostConsistencyBuilder), Online comes from a
    // separate CSV; no point sequencing them.
    const [majorRes, onlineRes] = await Promise.allSettled([
      Promise.resolve().then(() => _quellen.major(archetype)),
      Promise.resolve().then(() => _quellen.online(archetype)),
    ]);
    /* Ein neuerer Aufruf (anderer Archetyp) hat die Kacheln inzwischen
       uebernommen — dann nichts mehr ueberschreiben. */
    if (_quickRefLastArchetype !== (archetype || null)) return;

    const art = _majorArt(majorRes);
    _sicherZeichnen(majorBody, () => {
    if (art === 'vorformat') {
      // No major in the current format yet. Say so — and name the last
      // previous-format major so nobody thinks the data is missing.
      global.currentMetaBestMajor = null;
      const v = majorRes.value;
      const de = (typeof getLang === 'function') ? getLang() === 'de' : true;
      const head = de
        ? `Noch kein Major-Turnier im Format ${v.formatKey || 'aktuell'}${v.firstLegal ? ` — erstes Major ab ${v.firstLegal}` : ''}.`
        : `No major tournament in the ${v.formatKey || 'current'} format yet${v.firstLegal ? ` — first major from ${v.firstLegal}` : ''}.`;
      const tail = v.tournament_name
        ? (de
            ? `Letztes Major des vorherigen Formats: ${v.tournament_name} (${_datumLesbar(v.tournament_date)}) — siehe Past Meta.`
            : `Last major of the previous format: ${v.tournament_name} (${v.tournament_date}) — see Past Meta.`)
        : '';
      majorBody.innerHTML = `<p class="past-meta-section-hint past-meta-empty-state">${_escHtml(head)}${tail ? `<br><small>${_escHtml(tail)}</small>` : ''}</p>`;
    } else if (art === 'liste') {
      global.currentMetaBestMajor = majorRes.value;
      majorBody.innerHTML = _renderRefHeader(majorRes.value, 'major') + _renderCardGrid(majorRes.value.cards) + _kopierKnopf('major');
    } else {
      global.currentMetaBestMajor = null;
      const deM2 = (typeof getLang === 'function') ? getLang() === 'de' : true;
      const nurOnline = art === 'nurOnline';
      const msg = majorRes.status === 'rejected'
        ? _tt('cm.quickRefLoadError', 'Could not load reference data.')
        : art === 'varianteLeer'
          ? (deM2 ? 'Keine Major-Liste spielt diese Variante.' : 'No in-person list plays this variant.')
        : nurOnline
          ? (deM2
              ? 'Für dieses Deck liegt bisher keine Liste von einem Major vor — nur Online-Listen, und die stehen rechts.'
              : 'No in-person list for this deck yet — only online lists, and those are on the right.')
          : _tt('cm.quickRefNoMajor', 'No per-decklist data for this archetype yet.');
      majorBody.innerHTML = `<p class="past-meta-section-hint past-meta-empty-state">${_escHtml(msg)}</p>`;
    }
    });

    _sicherZeichnen(onlineBody, () => {
    if (onlineRes.status === 'fulfilled' && onlineRes.value && onlineRes.value.varianteLeer) {
      global.currentMetaBestOnline = null;
      const deO = (typeof getLang === 'function') ? getLang() === 'de' : true;
      onlineBody.innerHTML = `<p class="past-meta-section-hint past-meta-empty-state">${_escHtml(deO ? 'Keine Online-Liste spielt diese Variante.' : 'No online list plays this variant.')}</p>`;
    } else if (onlineRes.status === 'fulfilled' && onlineRes.value) {
      global.currentMetaBestOnline = onlineRes.value;
      onlineBody.innerHTML = _renderRefHeader(onlineRes.value, 'online') + _renderCardGrid(onlineRes.value.cards) + _kopierKnopf('online');
    } else {
      global.currentMetaBestOnline = null;
      const msg = onlineRes.status === 'rejected'
        ? _tt('cm.quickRefLoadError', 'Could not load reference data.')
        : _tt('cm.quickRefNoOnline', 'No online tournament card data for this archetype yet.');
      onlineBody.innerHTML = `<p class="past-meta-section-hint past-meta-empty-state">${_escHtml(msg)}</p>`;
    }
    });
  }

  function _renderRefHeader(ref, kind) {
    const total = (ref.cards || []).reduce((s, c) => s + (c.count || 0), 0);
    const tournName = _cleanTournamentName(ref.tournament_name);
    const cardsLbl  = _tt('cm.quickRefCards', 'cards');
    if (kind === 'major') {
      const placeStr = (ref.place && ref.place < 9999) ? `#${ref.place}` : '—';
      // Suppress the record block when wins/losses/ties are all 0 —
      // that signals the per-decklist scraper couldn't extract the
      // W-L column (currently breaks on Special-Event standings
      // tables). 0-0-0 / 0,0% reads as "this player went 0-0-0" which
      // is misleading; better to show nothing than wrong data.
      const games = (ref.wins || 0) + (ref.losses || 0) + (ref.ties || 0);
      // Die angezeigte Quote nennt ihre Konvention: Matchpunkte, wie die
      // Turnier-Platzierung tatsächlich entschieden wird und wie die
      // Past-Meta-Seite rechnet. Vorher stand hier die unbenannte, hauseigen
      // als "erfunden" markierte Formel (S+0,5·U)/Partien aus _winRate — die
      // bleibt nur noch interner Sortier-Tiebreak, nicht angezeigte Zahl (F24).
      const _qWK = window.WinRateKonvention;
      const _qWpVal = _qWK
        ? _qWK.KONVENTIONEN.matchpunkte.rechne(ref.wins || 0, ref.losses || 0, ref.ties || 0)
        : (_winRate(ref) * 100);
      const _qWpStr = zahlKomma((Number.isFinite(_qWpVal) ? _qWpVal : 0)) + '%';
      const _qWpHinweis = _qWK ? _qWK.hinweis('matchpunkte') : '';
      const recordBlock = games > 0
        ? `<span class="past-meta-best-record"${_qWpHinweis ? ` title="${_escHtml(_qWpHinweis)}"` : ''}>${ref.wins || 0}-${ref.losses || 0}-${ref.ties || 0} · ${_qWpStr}</span>`
        : '';
      /* WOVON IST DAS "#37"? (07.09.2026)
         Diese Kachel kommt aus data/tournament_decklists_per_player.csv
         ueber MostConsistencyBuilder — und die Datei fuehrt je Turnier
         AUSSCHLIESSLICH das Tag-2-Feld. Nachgezaehlt: Worlds 0071 hat
         797 Spieler, 143 davon day2=1 in data/player_continuity.csv,
         und die CSV fuehrt genau diese 143 auf den Plaetzen 1-143.
         "#37" ohne diese Einordnung liest sich wie Platz 37 von 143.
         Vorbild ist die Kachel in js/app-past-meta.js:1160-1184.

         Die beiden Zusatzzahlen kommen aus labs_tournament_decks.csv
         (`player_count` je Archetyp, `total_players` je Turnier) ueber
         MostConsistencyBuilder.turnierFeld() — sie werden GEHOLT, nicht
         abgeschrieben. Gibt die Datei nichts her, steht dort nur das
         Wort Tag 2 und keine geratene Feldgroesse. */
      const _mcbM = global.MostConsistencyBuilder;
      const _feldM = (_mcbM && typeof _mcbM.turnierFeld === 'function')
        ? _mcbM.turnierFeld(ref.tournament_id, ref.deck_archetype)
        : { feldgroesse: null, n_piloten: null };
      const deM = (typeof getLang === 'function') ? getLang() === 'de' : true;
      const _zahlM = (x) => deM ? String(x).replace(/\B(?=(\d{3})+(?!\d))/g, '.') : String(x);
      let _tag2M = deM ? 'Day-2-Liste' : 'Day 2 list';
      if (_feldM.n_piloten !== null) {
        _tag2M += deM
          ? ` — ${_zahlM(_feldM.n_piloten)} Spieler mit dem Deck`
          : ` — ${_zahlM(_feldM.n_piloten)} pilots`;
      }
      if (_feldM.feldgroesse !== null) {
        _tag2M += deM
          ? `, ${_zahlM(_feldM.feldgroesse)} im Turnier`
          : `, ${_zahlM(_feldM.feldgroesse)} players`;
      }
      const _titelM = deM
        ? 'Limitless veroeffentlicht Decklisten erst ab Day 2. Diese Liste stammt '
          + 'aus dem Top Cut, nicht aus dem ganzen Meta — die Platzierung ist die '
          + 'im Gesamtfeld, die veroeffentlichten Listen sind nur die des Cuts.'
        : 'Limitless publishes decklists from Day 2 onward. This list comes from the '
          + 'top cut, not the whole field — the placement is field-wide, the published '
          + 'lists are the cut only.';
      return `
        <div class="past-meta-best-header" style="background: linear-gradient(135deg, var(--tint-warn) 0%, var(--tint-warn) 100%);">
          <div class="past-meta-best-headline">
            <span class="past-meta-best-place">${_escHtml(placeStr)}</span>
            <span class="past-meta-best-name">${_escHtml(ref.player_name || '')}</span>
            ${recordBlock}
          </div>
          <div class="past-meta-best-sub" title="${_escHtml(_titelM)}">${_escHtml(tournName)} · ${_escHtml(_datumLesbar(ref.tournament_date))} · ${_escHtml(_tag2M)} · ${total} ${_escHtml(cardsLbl)}</div>
        </div>`;
    }
    // Online — REAL best-placed decklist (place + player + record) when the
    // scraper provides it; otherwise the synthesized aggregate fallback.
    if (ref.isReal) {
      const games = (ref.wins || 0) + (ref.losses || 0) + (ref.ties || 0);
      /* DIE VIERTE KONVENTION, DIE DAS HAUS VERWORFEN HAT (05.09.2026).
         Bis heute stand hier `ref.win_pct` aus
         data/online_best_decklists.json unveraendert auf dem Schirm.
         Der Scraper rechnet dort (S + 0,5·U) / Partien
         (backend/scrapers/current_meta_analysis_scraper.py:_win_pct) —
         genau die Formel, die js/win-rate-konvention.js als ERFUNDEN
         kennzeichnet und die aus app-tier-meta.js und app-past-meta.js
         entfernt wurde.

         Nachgerechnet ueber die 11 Eintraege mit Unentschieden:
           Dragapult Blaziken 13-0-1   angezeigt 96,4   Matchpunkte 95,2
           Mega Froslass       2-3-1   angezeigt 41,7   Matchpunkte 38,9
           Other               7-3-1   angezeigt 68,2   Matchpunkte 66,7
         Keine der drei Hauskonventionen trifft die angezeigte Zahl.

         Die Major-Kachel 20 Zeilen weiter oben rechnet seit dem
         30.08. Matchpunkte und traegt den Konventionshinweis im
         `title`. Zwei Kacheln mit demselben Aussehen
         (`past-meta-best-record`) duerfen nicht zwei verschiedene
         Formeln zeigen — hier steht jetzt dieselbe. */
      const _oWK = window.WinRateKonvention;
      const _oWpVal = _oWK
        ? _oWK.KONVENTIONEN.matchpunkte.rechne(ref.wins || 0, ref.losses || 0, ref.ties || 0)
        : NaN;
      const _oWpStr = Number.isFinite(_oWpVal)
        ? zahlKomma(_oWpVal) + '%'
        : '';
      const _oWpHinweis = _oWK ? _oWK.hinweis('matchpunkte') : '';
      const recordBlock = (games > 0 && _oWpStr)
        ? `<span class="past-meta-best-record"${_oWpHinweis ? ` title="${_escHtml(_oWpHinweis)}"` : ''}>${ref.wins || 0}-${ref.losses || 0}-${ref.ties || 0} · ${_oWpStr}</span>`
        : '';
      return `
        <div class="past-meta-best-header" style="background: var(--tint-info);">
          <div class="past-meta-best-headline">
            <span class="past-meta-best-place">${_escHtml(ref.place || '')}</span>
            <span class="past-meta-best-name">${_escHtml(ref.player || '')}</span>
            ${recordBlock}
          </div>
          <div class="past-meta-best-sub">${_escHtml(tournName || 'Limitless Online')} · ${_escHtml(_datumLesbar(ref.tournament_date))} · ${total} ${_escHtml(cardsLbl)}</div>
        </div>`;
    }
    /* WIE VIELE LISTEN STEHEN HINTER DIESEM "TYPISCHEN BUILD"?
       BEFUND (Agententeam B, 06.09.2026): fuer Mega Excadrill stand
       dort woertlich "Amyverse PTCG Live Weekly #10 · 1 Decks · 60
       Karten" unter der Ueberschrift "Aktuelles Online · Typischer
       Build". Bei n = 1 gibt es nichts zu aggregieren — der Erklaertext
       darueber sagt selbst "der typische AGGREGIERTE Build".

       Zwei Dinge daran: der feste Plural ("1 Decks"), und die stille
       Behauptung. Der Nenner stand ehrlich da, die Ueberschrift
       widersprach ihm. Also wird bei einer einzigen Liste gesagt, dass
       es eine einzige Liste ist. Ausserdem faellt das `|| 0` weg — "0
       Decks" waere ein typischer Build aus nichts; fehlt die Angabe,
       steht dort gar nichts statt einer Null. */
    const _nRoh = Number(ref.total_decks_in_archetype);
    const _n = Number.isFinite(_nRoh) && _nRoh > 0 ? _nRoh : null;
    const _decksLbl = _n === null
      ? _tt('cm.quickRefListenUnbekannt', 'list count unknown')
      : _n === 1
        ? _tt('cm.quickRefEineListe', 'a single list — not an aggregate')
        : `${_n} ${_tt('cm.quickRefListen', 'lists')}`;

    /* HIER STEHT ABSICHTLICH NICHT "TAG 2" (07.09.2026).
       Der Auftrag lautete, beide Listenzahlen als Tag-2-Zahlen zu
       kennzeichnen. Fuer die Major-Kachel oben stimmt das. Diese
       Kachel liest aber data/online_tournament_dated_cards.csv, und
       Online-Turniere haben keinen Tag 2. Nachgezaehlt in derselben
       Datei (321 Turniere, Spalten total_players und
       total_decks_in_archetype): bei KEINEM einzigen Turnier ergibt
       die Summe der Archetyp-Decks die Spielerzahl. Das groesste
       Beispiel: "WORLDS OF DOOM! 2026! DAY ONE!" vom 15.08.2026 hat
       909 Spieler und 17 veroeffentlichte Listen ueber 15 Archetypen.
       Es ist also eine noch duennere Stichprobe als der Tag-2-Cut —
       nur eben aus einem anderen Grund. Das Wort Tag 2 hier
       hinzuschreiben waere eine falsche Quellenangabe.

       Was stattdessen dazukommt, ist der Nenner: total_players steht
       in derselben Zeile derselben Datei und wird von dort geholt.
       Fehlt er, steht dort nur die Listenzahl — geraten wird nichts. */
    const _tpRoh = Number(ref.total_players);
    const _tp = Number.isFinite(_tpRoh) && _tpRoh > 0 ? _tpRoh : null;
    const deO = (typeof getLang === 'function') ? getLang() === 'de' : true;
    const _zahlO = (x) => deO ? String(x).replace(/\B(?=(\d{3})+(?!\d))/g, '.') : String(x);
    // Bei genau einer Liste ist `_decksLbl` schon ein ganzer Satz
    // ("eine einzige Liste — kein Aggregat"); dann wird der Nenner mit
    // einem Trenner angehaengt statt mitten hineingeschrieben.
    const _trenn = _n === 1 ? ' · ' : ' ';
    const _feldLbl = _tp === null
      ? ''
      : (deO
          ? `${_trenn}von ${_zahlO(_tp)} Spielern im Turnier`
          : `${_trenn}of ${_zahlO(_tp)} players in the field`);
    const _titelO = deO
      ? 'Online-Turniere veroeffentlichen nur einen kleinen Teil ihrer Listen — '
        + 'nicht das ganze Turnier und auch keinen Day-2-Cut. Nachgezaehlt in '
        + 'data/online_tournament_dated_cards.csv: bei keinem der 321 erfassten '
        + 'Turniere decken die veroeffentlichten Listen das Turnier ab (groesstes '
        + 'Beispiel: 909 Spieler, 17 Listen). Der typische Build steht also auf '
        + 'dieser Stichprobe, nicht auf dem Online-Meta.'
      : 'Online tournaments publish only a small share of their lists — neither the '
        + 'field nor a Day 2 cut. Counted in data/online_tournament_dated_cards.csv: '
        + 'in none of the 321 recorded tournaments do the published lists cover the '
        + 'field (largest example: 909 players, 17 lists). The typical build rests on '
        + 'that sample, not on the online meta.';
    return `
      <div class="past-meta-best-header" style="background: var(--tint-info);">
        <div class="past-meta-best-headline">
          <span class="past-meta-best-name">${_escHtml(tournName || 'Limitless Online')}</span>
        </div>
        <div class="past-meta-best-sub" title="${_escHtml(_titelO)}">${_escHtml(ref.tournament_date)} · ${_escHtml(_decksLbl + _feldLbl)} · ${total} ${_escHtml(cardsLbl)}</div>
      </div>`;
  }

  // ── 3-way compare modal ──────────────────────────────────────────

  function _readBuilderDeck() {
    const map = global.currentMetaDeck || {};
    const out = [];
    for (const [key, count] of Object.entries(map)) {
      const m = String(key).match(/^(.+?)\s+\(([A-Z0-9]+)\s+(\d+)\)$/);
      if (m) {
        out.push({ name: m[1], set_code: m[2], set_number: m[3], count });
      } else {
        out.push({ name: key, set_code: '', set_number: '', count });
      }
    }
    return _consolidateCards(out);
  }

  function _agreeBucket(b, m, o) {
    const hits = (b > 0 ? 1 : 0) + (m > 0 ? 1 : 0) + (o > 0 ? 1 : 0);
    if (hits === 3) return 'all';
    if (hits === 2) return 'two';
    return 'one';
  }

  function openThreeWayCompare() {
    const archetype = String(global.currentMetaArchetype || '').trim();
    if (!archetype) {
      if (typeof showToast === 'function') {
        showToast(_tt('cm.threeWayNoArchetype', 'Pick an archetype first.'), 'warning');
      }
      return;
    }
    const major  = global.currentMetaBestMajor;
    const online = global.currentMetaBestOnline;
    const builderCards = _readBuilderDeck();
    if (builderCards.length === 0) {
      if (typeof showToast === 'function') {
        showToast(_tt('cm.threeWayNoBuilder', 'Deck builder is empty.'), 'warning');
      }
      return;
    }

    // Merge into a single per-card record { name, type, builder,
    // major, online }. We keep type alongside the counts so the row
    // sort below can group by category (Pokémon → Trainer → Energy)
    // instead of just throwing the highest-count rows on top — which
    // mixed Pokémon and Energies and made the table hard to scan
    // (user feedback 2026-06-10).
    const byName = new Map();
    const pushCards = (cards, field) => {
      if (!cards) return;
      for (const c of cards) {
        const key = _norm(c.name);
        if (!key) continue;
        if (!byName.has(key)) {
          byName.set(key, {
            name: c.name,
            type: '',
            set_code: c.set_code || '',
            set_number: c.set_number || '',
            builder: 0, major: 0, online: 0,
          });
        }
        const e = byName.get(key);
        e[field] += (c.count || 0);
        // First non-empty type / set info wins — Major source has
        // type populated more often than Builder's parsed deck-key
        // shape, but any source is better than none.
        if (!e.type && c.type) e.type = c.type;
        if (!e.set_code && c.set_code) {
          e.set_code = c.set_code;
          e.set_number = c.set_number;
        }
      }
    };
    pushCards(builderCards, 'builder');
    pushCards(major && major.cards, 'major');
    pushCards(online && online.cards, 'online');

    // Sort: category (Pokémon → Trainer → Energy) → max-count desc
    // → name. _typeRank handles the card-DB enrichment for rows whose
    // type field was empty (most per-decklist data).
    const rows = Array.from(byName.values()).sort((a, b) => {
      const tr = _typeRank(a) - _typeRank(b);
      if (tr !== 0) return tr;
      const maxA = Math.max(a.builder, a.major, a.online);
      const maxB = Math.max(b.builder, b.major, b.online);
      if (maxB !== maxA) return maxB - maxA;
      return a.name.localeCompare(b.name);
    });

    // Build the table body with category-section header rows that
    // break Pokémon / Trainer / Energy visually. A single sticky
    // header row per section gives the eye a landmark as it scrolls
    // through a 25-row deck on a phone screen.
    const _sectionLabel = (rank) => {
      if (rank === 1) return _tt('cm.threeWaySectionPokemon', 'Pokémon');
      if (rank >= 2 && rank <= 5) return _tt('cm.threeWaySectionTrainer', 'Trainer');
      if (rank === 6 || rank === 7) return _tt('cm.threeWaySectionEnergy', 'Energy');
      return _tt('cm.threeWaySectionOther', 'Other');
    };
    const _sectionBucket = (rank) => {
      if (rank === 1) return 'pokemon';
      if (rank >= 2 && rank <= 5) return 'trainer';
      if (rank === 6 || rank === 7) return 'energy';
      return 'other';
    };

    const tallies = { all: 0, two: 0, one: 0 };
    // Per-row count-mismatch detector — if the three columns don't
    // agree on the copy count (e.g. Builder 2 / Major 1 / Online 2)
    // we want each non-zero cell that doesn't match the max to be
    // visually flagged, even when the row is otherwise green ("all 3
    // agree" only checks PRESENCE, not quantity — user feedback
    // 2026-06-12). Zero cells already carry .three-way-cell-zero and
    // stay as the existing dash placeholder.
    const _mismatchMask = (b, m, o) => {
      const max = Math.max(b, m, o);
      const allSame = b === m && m === o;
      if (allSame) return [false, false, false];
      return [
        b > 0 && b !== max,
        m > 0 && m !== max,
        o > 0 && o !== max,
      ];
    };
    const cell = (n, isMismatch) => {
      const cls = [];
      if (n > 0) {
        if (isMismatch) cls.push('three-way-cell-mismatch');
      } else {
        cls.push('three-way-cell-zero');
      }
      const clsAttr = cls.length ? ` class="${cls.join(' ')}"` : '';
      return `<td${clsAttr}>${n > 0 ? n : '–'}</td>`;
    };
    const trChunks = [];
    let lastSectionBucket = '';
    for (const r of rows) {
      const rank = _typeRank(r);
      const bucket = _sectionBucket(rank);
      if (bucket !== lastSectionBucket) {
        trChunks.push(
          `<tr class="three-way-section-row"><th colspan="4" class="three-way-section-th">${_escHtml(_sectionLabel(rank))}</th></tr>`
        );
        lastSectionBucket = bucket;
      }
      const agree = _agreeBucket(r.builder, r.major, r.online);
      tallies[agree]++;
      const mismatch = _mismatchMask(r.builder, r.major, r.online);
      trChunks.push(
        `<tr class="three-way-row-${agree}">
          <td class="three-way-card-col">${_escHtml(r.name)}</td>
          ${cell(r.builder, mismatch[0])}${cell(r.major, mismatch[1])}${cell(r.online, mismatch[2])}
        </tr>`
      );
    }
    const trs = trChunks.join('');

    const builderTotal = builderCards.reduce((s, c) => s + (c.count || 0), 0);
    const majorTotal   = major  ? major.cards.reduce((s, c) => s + (c.count || 0), 0)  : 0;
    const onlineTotal  = online ? online.cards.reduce((s, c) => s + (c.count || 0), 0) : 0;

    const html = `
      <div class="three-way-compare-summary">
        <span class="three-way-chip-all">●  ${tallies.all} ${_escHtml(_tt('cm.threeWayAgreeAll', 'all 3 agree'))}</span>
        <span class="three-way-chip-two">●  ${tallies.two} ${_escHtml(_tt('cm.threeWayAgree2', '2 of 3'))}</span>
        <span class="three-way-chip-one">●  ${tallies.one} ${_escHtml(_tt('cm.threeWayOnlyOne', 'only 1'))}</span>
      </div>
      <table class="three-way-compare-table">
        <thead>
          <tr>
            <th class="three-way-card-col">${_escHtml(_tt('cm.threeWayCardCol', 'Card'))}</th>
            <th>${_escHtml(_tt('cm.threeWayColBuilder', 'Your Builder'))}<br><small class="three-way-col-total">${builderTotal}</small></th>
            <th>${_escHtml(_tt('cm.threeWayColMajor', 'Latest Major'))}<br><small class="three-way-col-total">${majorTotal || '—'}</small></th>
            <th>${_escHtml(_tt('cm.threeWayColOnline', 'Latest Online'))}<br><small class="three-way-col-total">${onlineTotal || '—'}</small></th>
          </tr>
        </thead>
        <tbody>${trs}</tbody>
      </table>`;

    const body = document.getElementById('threeWayCompareBody');
    const modal = document.getElementById('threeWayCompareModal');
    if (body) body.innerHTML = html;
    if (modal) {
      modal.classList.remove('d-none');
      modal.style.display = 'flex';
      if (window.HintergrundSperre) window.HintergrundSperre.sperren('dreiervergleich');
      // UI-140: Escape schliesst — wie die App-Dialoge (zeigeBestaetigung).
      // Am Telefon traegt der x-Knopf im Kopf, der seit UI-140 nicht mehr
      // unter der Statusleiste liegt; Escape ist der Tastaturweg am Rechner.
      document.addEventListener('keydown', _threeWayEscape, true);
      const close = modal.querySelector('.three-way-compare-close');
      if (close && typeof close.focus === 'function') close.focus({ preventScroll: true });
      // UI-140: die Abschnittszeile (Pokémon/Trainer/Energie) klebt unter
      // dem Spaltenkopf. Der Kopf ist zwei Zeilen hoch plus Summe — 54 px
      // bei 390 px, 55 px am Rechner (gemessen 14.10.2026); die feste
      // Zahl 38 im CSS liess sie beim Scrollen 16–17 px unter den Kopf
      // rutschen. Die Hoehe wird deshalb gemessen und dem CSS als
      // Variable gegeben; die Regel selbst bleibt im Stylesheet.
      const table = modal.querySelector('.three-way-compare-table');
      const thead = table && table.tHead;
      if (table && thead && thead.offsetHeight) {
        table.style.setProperty('--three-way-head-h', thead.offsetHeight + 'px');
      }
    }
  }

  function _threeWayEscape(e) {
    if (e.key === 'Escape' || e.key === 'Esc') {
      e.preventDefault();
      closeThreeWayCompare();
    }
  }

  function closeThreeWayCompare() {
    const modal = document.getElementById('threeWayCompareModal');
    if (modal) {
      modal.classList.add('d-none');
      modal.style.display = 'none';
    }
    document.removeEventListener('keydown', _threeWayEscape, true);
    if (window.HintergrundSperre) window.HintergrundSperre.freigeben('dreiervergleich');
  }

  /* Sprachwechsel zeichnet die Schnellreferenz neu.
   *
   * URSACHE (gemessen 30.08.2026): renderQuickRefPanels() setzt beide
   * Panels per innerHTML zusammen — Ueberschriften, "Loading…",
   * Platzhaltertexte und Kartenzeilen tragen kein data-i18n und werden
   * von updateTranslationsInDOM() nicht erreicht. FOLGE: nach dem
   * Umschalten blieben sie in der alten Sprache stehen, bis der Nutzer
   * einen anderen Archetypen waehlte.
   *
   * Nur neu zeichnen, wenn die Panels ueberhaupt schon sichtbar sind —
   * sonst faellt ein Sprachwechsel auf einer anderen Seite in einen
   * verborgenen Reiter. Vorbild: js/app-quellen.js.
   */
  if (typeof document !== 'undefined') {
    document.addEventListener('languageChanged', function () {
      const section = document.getElementById('currentMetaQuickRefSection');
      if (!section || section.classList.contains('d-none')) return;
      if (!_quickRefLastArchetype) return;
      Promise.resolve()
        .then(() => renderQuickRefPanels(_quickRefLastArchetype))
        .catch(err => console.warn('[i18n] Schnellreferenz nicht neu gezeichnet:', err));
    });
  }

  // ── Exports ──────────────────────────────────────────────────────
  global.renderCurrentMetaQuickRef = renderQuickRefPanels;
  global.openThreeWayCompare       = openThreeWayCompare;
  global.closeThreeWayCompare      = closeThreeWayCompare;
  // Exposed for debugging / unit tests:
  global._currentMetaQuickRefInternals = {
    _quellen,
    _majorArt,
    _refAlsPtcgl,
    findBestMajorList,
    findBestOnlineBuild,
    // Seit 07.09.2026 zusaetzlich: die Kopfzeile beider Kacheln traegt
    // die Einordnung der Listenzahl (Tag 2 bei Major, gemessene
    // Feldgroesse bei Online). tests/unit/test-tag2-grundgesamtheit.js
    // ruft sie AUS und prueft den erzeugten Text, statt den Quelltext
    // zu greppen — ein Grep haette die falsche Quellenangabe "Tag 2"
    // auf der Online-Kachel nicht bemerkt.
    _renderRefHeader,
    _refAlsPtcgl,
    _findSynthesizedOnlineBuild,
  };
})(typeof window !== 'undefined' ? window : globalThis);
