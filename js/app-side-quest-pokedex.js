// ── Side Quest · Champions — Pokédex ───────────────────────────────
// A sortable / filterable table of every Pokémon available in Pokémon
// Champions, built from data/champions_pokedex.json:
//   { entries: [{ en, de, dex, form, t1,t1de, t2,t2de,
//                 hp:{base,min,max}, atk, def, spa, spd, spe,
//                 total, bulkPhys, bulkSpec }] }
//
// Search matches German OR English name and the Pokédex number. Preset
// "Hauptsortierung" buttons cover the six stats, base-stat total and the
// two tank metrics (physical bulk = KP×Verteidigung, special bulk =
// KP×Spezial-Verteidigung). Every numeric column header is click-to-sort.
(function () {
    'use strict';

    const POKEDEX_URL = 'data/champions_pokedex.json';
    const USAGE_URL = 'data/champions_usage.json';
    const NAMES_DE_URL = 'data/champions_names_de.json';
    const EDITIONEN_URL = 'data/champions_editionen.json';
    const GO_URL = 'data/pokemon_go_liste.json';
    const TEAMS_URL = 'data/champions_replica_teams.json';
    const SHINY_URL = 'data/pokemon_go_shiny.json';
    const RES_URL = 'data/champions_resources.json';

    let _entries = null;
    let _loading = null;
    let _usage = null;               // { slug: rec } — full per-Pokémon usage
    let _usageLoading = null;
    let _namesDe = null;             // { moves, items, abilities, pokemon } EN→DE
    let _namesDeLoading = null;
    let _detailEntry = null;         // entry currently shown in the overlay
    let _detailFormat = 'doubles';   // 'doubles' | 'singles'
    let _tableFormat = 'doubles';    // which format the table's "used" cells show
    let _lastResults = [];           // current filtered/sorted result set
    let _activated = false;
    let _query = '';
    let _typeFilter = '';            // '' = all, else EN type
    let _formFilter = 'all';         // all | Base | Mega | Regional | Geschlecht
    let _sortKey = 'total';          // total|hp|atk|def|spa|spd|spe|bulkPhys|bulkSpec|dex|name|nutzung
    let _sortDir = -1;               // 1 asc, -1 desc
    let _ansicht = 'raster';         // 'raster' | 'tabelle'
    /* DREI ZUSTAENDE, NICHT ZWEI (15.09.2026).
     *
     * ANLASS (Betreiber): "und auch als Filter alle nicht shiny markierten
     * Pokemon anzeigen damit ich weiß was ich noch besorgen muss".
     *
     * Der Filter hatte bisher zwei Zustaende: alle / nur meine. Das
     * beantwortet "was habe ich", nicht "was fehlt mir noch" — und die
     * zweite Frage ist die, mit der man vor dem Spiel sitzt.
     *
     * 'alle' | 'meine' | 'offen'. Zwei Knoepfe statt eines dreistufigen:
     * jeder traegt seine EIGENE Zahl, und genau die ist die Auskunft
     * ("31 habe ich, 275 fehlen"). Ein Knopf mit wechselnder Beschriftung
     * koennte immer nur eine der beiden Zahlen zeigen. */
    let _shinyFilter = 'alle';       // alle | meine | offen
    let _editionen = null;           // { dex: [{schluessel,de,en}] }
    let _go = null;                  // { basis:[dex], regional:{region:[dex]}, _meta }
    let _herkunftLaedt = null;
    let _teamRang = null;            // Map<normName, Auftritte>
    let _shiny = null;               // { basis, mega, regional } aus GO
    let _moveTyp = null;             // Map<EN-Attacke, Typ>
    let _moveRoh = null;             // Map<EN-Attacke, voller Eintrag aus resources>
    let _gegenTyp = '';              // '' = aus, sonst EN-Typ der Verteidigung

    const STAT_KEYS = ['hp', 'atk', 'def', 'spa', 'spd', 'spe'];
    const TYPES_EN = ['Normal', 'Fire', 'Water', 'Electric', 'Grass', 'Ice', 'Fighting',
        'Poison', 'Ground', 'Flying', 'Psychic', 'Bug', 'Rock', 'Ghost', 'Dragon',
        'Dark', 'Steel', 'Fairy'];

    function uiLang() {
        return (typeof window.getLang === 'function' && window.getLang() === 'de') ? 'de' : 'en';
    }

    const LABELS = {
        de: {
            tab: 'Pokémon',
            intro: 'Alle in Pokémon Champions verfügbaren Pokémon — sortier- und filterbar. Pro Statistik: Basiswert, Lv.-50-Wert und Spanne. Such nach deutschem oder englischem Namen oder Pokédex-Nummer.',
            luecke: (n) => `${n} Pokémon aus den aktuellen Replica-Teams fehlen hier noch: `
                + 'sie wurden mit einer neuen Regelrunde freigeschaltet, und die Kader-Quelle '
                + 'führt sie noch nicht. Sie erscheinen, sobald die Quelle nachzieht.',
            searchPh: '🔎 Suche: „Knakrack", „Garchomp", „445" …',
            allTypes: 'Alle Typen',
            allForms: 'Alle Formen',
            formBase: 'Normal', formMega: 'Mega', formRegional: 'Regionalform',
            /* Seit dem 15.09.2026 fuehrt der Pokedex Geschlechtsformen
               getrennt, wo sie eigene Werte ODER eine eigene Nutzungszeile
               haben (Salmagnis, Servol, Psiaugon je weiblich). Ohne diesen
               Eintrag waeren sie zwar im Raster, aber nicht filterbar. */
            formGeschlecht: 'Geschlechtsform',
            sortHead: 'Hauptsortierung:',
            sTotal: 'Basiswertsumme', sHp: 'KP', sAtk: 'Angriff', sDef: 'Verteidigung',
            sSpa: 'Sp.-Angriff', sSpd: 'Sp.-Vert.', sSpe: 'Initiative',
            sBulkP: 'Physischer Tank', sBulkS: 'Spezieller Tank',
            sDex: 'Nummer', sNutzung: 'Champions-Nutzung',
            ansichtLabel: 'Ansicht', ansichtRaster: 'Raster', ansichtTabelle: 'Tabelle',
            nurShiny: 'nur meine Shinys',
            nurShinyHint: 'Zeigt nur Pokémon, die du mit dem Stern als Shiny im Besitz markiert hast.',
            nochOffen: 'noch offen',
            nochOffenHint: 'Zeigt alle Pokémon, die du NICHT als Shiny markiert hast — also das, was dir noch fehlt.',
            sternAn: 'Als Shiny im Besitz markiert — nochmal tippen zum Entfernen',
            sternAus: 'Als Shiny im Besitz markieren',
            auftritte: (n) => n === 1 ? '1 Team-Auftritt' : `${n} Team-Auftritte`,
            keineAuftritte: 'in keinem der Top-Teams',
            kwBasis: 'Basis', kwGespielt: 'gespielt', kwSumme: 'Summe', kwWert: 'Wert', kwSchal: 'mit Wahlschal',
            herkunftTitel: 'Wo gibt es das?',
            editionenTitel: 'Kommt vor in',
            editionenLeer: 'Keine Editionsangabe in der Quelle.',
            editionenHint: 'Die Quelle sagt, in welchen Editionen die Art vorkommt — nicht, ob sie dort auch fangbar ist. Manche sind nur über Tausch oder Entwicklung zu bekommen.',
            goTitel: 'Pokémon GO',
            goJa: 'In der GO-Liste geführt',
            goUnklar: 'Steht nicht in dieser Liste',
            goUnklarHint: 'Das ist kein Nein: die Liste ist von der Quelle selbst als veraltet markiert, alles ab 2026 fehlt dort.',
            goMega: 'Mega-Entwicklung — die Liste führt nur Grundformen',
            goMegaHint: 'Für Mega-Formen macht diese Quelle keine Aussage. Unten steht, ob die Grundform geführt ist.',
            goGrundform: (n) => `Grundform ${n}:`,
            goDurchShiny: 'In GO — belegt durch das veröffentlichte Shiny',
            shinyTitel: 'Shiny in GO',
            shinyJa: 'Shiny ist veröffentlicht',
            shinyNein: 'Kein veröffentlichtes Shiny',
            gegenTypLabel: 'Effektiv gegen:',
            gegenTypAus: 'kein Typ gewählt',
            gegenTypHint: 'Wählt einen Verteidiger-Typ. Die Attackenliste zeigt dann je Attacke, wie sie gegen diesen Typ wirkt.',
            statusAttacke: 'Status',
            statusAttackeHint: 'Statusattacke — richtet keinen typabhängigen Schaden an.',
            typUnbekannt: 'Typ unbekannt',
            typUnbekanntHint: 'Für diese Attacke führt die Quelle keinen Typ.',
            cMon: 'Pokémon', cT1: 'Typ 1', cT2: 'Typ 2', cHp: 'KP', cAtk: 'Ang',
            cDef: 'Vert', cSpa: 'SAng', cSpd: 'SVert', cSpe: 'Init', cTotal: 'Ges',
            tankHint: (kind) => kind === 'phys'
                ? 'Sortiert nach physischer „Tankigkeit" (KP × Verteidigung)'
                : 'Sortiert nach spezieller „Tankigkeit" (KP × Spezial-Verteidigung)',
            count: (n) => `${n} Pokémon`,
            none: 'Nichts gefunden — andere Schreibweise, Nummer oder Filter probieren.',
            loading: 'Lade Pokédex …',
            error: 'Pokédex konnte nicht geladen werden.',
            // Legend for the three lines in every stat cell. Rendered with
            // the same colours as the cells themselves, so it decodes itself.
            legendLead: 'Pro Zelle:',
            legendBase: '= Basiswert der Spezies',
            legendLv50: '= Wert auf Lv. 50 (0 SP, neutrales Wesen)',
            legendUsed: '= meistgenutzter Endwert',
            legendRange: '= mögliche Spanne (Lv. 50, IS fix 31, 0–32 SP, Wesen ±10 %)',
            legendTail: 'Die Spalte „Ges“ ist die Basiswertsumme. Tipp auf ein Pokémon → alle In-Game-Infos (Wesen, SP, Attacken, Item, Team) für Doppel und Einzel.',
            legendSprite: 'Die Bilder sind die Icons aus Pokémon Champions (Quelle: PokeWiki). Ein gestrichelt umrandetes Bild zeigt ausnahmsweise die Grundform, wenn für eine Form kein eigenes Bild vorliegt.',
            metaTitle: 'Meist genutzt:',
            metaStats: 'Endwerte Lv. 50:',
            baseStatsLabel: 'Basiswerte:',
            metaFrom: (n, total) => `(${n} von ${total} Builds)`,
            metaIngame: 'In-Game-Nutzung · Doppelkämpfe',
            attribution: 'Daten: Pokémon-Champions-Datensatz (CC BY 4.0) · Nutzungsdaten: championsbattledata.com (In-Game-Analyse) · Deutsche Namen: PokéAPI',
            // Detail overlay
            detailHint: 'Tipp auf ein Pokémon → alle In-Game-Infos',
            detailSearchPh: '🔎 Anderes Pokémon …',
            fmtDoubles: 'Doppelkämpfe',
            fmtSingles: 'Einzelkämpfe',
            secStats: 'Statuswerte (Lv. 50)',
            fxWeak: 'Schwach gegen', fxResist: 'Resistent gegen', fxImmune: 'Immun gegen',
            secNature: 'Wesen',
            secSpread: 'Statuswertpunkte (SP)',
            secMoves: 'Attacken',
            secItem: 'Item',
            secAbility: 'Fähigkeit',
            secTeam: 'Team-Mitglieder',
            secFinal: 'Endwerte (meistgenutzter Build)',
            secSpeedTiers: 'Speed-Tiers:',
            stPlain: 'ohne', stScarf: 'Wahlschal ×1,5', stTailwind: 'Rückenwind ×2',
            stNote: 'Auf Basis des meistgenutzten Builds.',
            noUsage: 'Für dieses Pokémon gibt es noch keine In-Game-Nutzungsdaten.',
            closeLabel: 'Schließen',
            megaAbility: 'Mega-Fähigkeit',
            spriteGrundform: 'Bild der Grundform — für diese Mega-Form führt unsere Bildquelle keine eigene Darstellung.',
            megaAbilityUnknown: 'Keine belegte Angabe. Was dazu offen ist, steht im Admin-Bereich — geraten wird nichts.',
            viaBase: (basis, stein, pct) =>
                `Nutzungsdaten von ${basis} — ${pct}\u00a0% der ${basis}-Builds halten ${stein}.`,
            colBaseTrue: 'Basis', colLv50: 'Lv50', colUsed: 'Genutzt', colRange: 'Range',
            tblFormatLabel: 'Genutzte Werte:',
        },
        en: {
            tab: 'Pokémon',
            intro: 'Every Pokémon available in Pokémon Champions — sortable and filterable. Per stat: base stat, Lv. 50 value and range. Search by German or English name, or Pokédex number.',
            luecke: (n) => `${n} Pokémon from the current replica teams are still missing here: `
                + 'a new regulation unlocked them and the roster source has not caught up yet. '
                + 'They will appear once it does.',
            searchPh: '🔎 Search: "Garchomp", "Knakrack", "445" …',
            allTypes: 'All types',
            allForms: 'All forms',
            formBase: 'Base', formMega: 'Mega', formRegional: 'Regional',
            formGeschlecht: 'Gender form',
            sortHead: 'Main sort:',
            sTotal: 'Base stat total', sHp: 'HP', sAtk: 'Attack', sDef: 'Defense',
            sSpa: 'Sp. Atk', sSpd: 'Sp. Def', sSpe: 'Speed',
            sBulkP: 'Physical tank', sBulkS: 'Special tank',
            sDex: 'Number', sNutzung: 'Champions usage',
            ansichtLabel: 'View', ansichtRaster: 'Grid', ansichtTabelle: 'Table',
            nurShiny: 'my shinies only',
            nurShinyHint: 'Shows only Pokémon you starred as owned shiny.',
            nochOffen: 'still missing',
            nochOffenHint: 'Shows every Pokémon you have NOT starred as an owned shiny — what is still missing.',
            sternAn: 'Marked as owned shiny — tap again to remove',
            sternAus: 'Mark as owned shiny',
            auftritte: (n) => n === 1 ? '1 team appearance' : `${n} team appearances`,
            keineAuftritte: 'in none of the top teams',
            kwBasis: 'base', kwGespielt: 'played', kwSumme: 'total', kwWert: 'value', kwSchal: 'with Scarf',
            herkunftTitel: 'Where do I get it?',
            editionenTitel: 'Appears in',
            editionenLeer: 'No game listed in the source.',
            editionenHint: 'The source says which games the species appears in — not whether it can be caught there. Some are trade- or evolution-only.',
            goTitel: 'Pokémon GO',
            goJa: 'Listed in the GO list',
            goUnklar: 'Not in this list',
            goUnklarHint: 'That is not a no: the source marks its own list as outdated, and everything from 2026 on is missing.',
            goMega: 'Mega evolution — the list only covers base forms',
            goMegaHint: 'This source says nothing about Mega forms. Below is whether the base form is listed.',
            goGrundform: (n) => `Base form ${n}:`,
            goDurchShiny: 'In GO — proven by the released shiny',
            shinyTitel: 'Shiny in GO',
            shinyJa: 'Shiny is released',
            shinyNein: 'No released shiny',
            gegenTypLabel: 'Effective against:',
            gegenTypAus: 'no type chosen',
            gegenTypHint: 'Pick a defending type. The move list then shows how each move fares against it.',
            statusAttacke: 'Status',
            statusAttackeHint: 'Status move — deals no type-dependent damage.',
            typUnbekannt: 'type unknown',
            typUnbekanntHint: 'The source lists no type for this move.',
            cMon: 'Pokémon', cT1: 'Type 1', cT2: 'Type 2', cHp: 'HP', cAtk: 'Atk',
            cDef: 'Def', cSpa: 'SpA', cSpd: 'SpD', cSpe: 'Spe', cTotal: 'Tot',
            tankHint: (kind) => kind === 'phys'
                ? 'Sorted by physical bulk (HP × Defense)'
                : 'Sorted by special bulk (HP × Sp. Defense)',
            count: (n) => `${n} Pokémon`,
            none: 'Nothing found — try a different spelling, number or filter.',
            loading: 'Loading Pokédex …',
            error: 'Could not load the Pokédex.',
            legendLead: 'Per cell:',
            legendBase: '= species base stat',
            legendLv50: '= value at Lv. 50 (0 SP, neutral nature)',
            legendUsed: '= most-used final value',
            legendRange: '= possible range (Lv. 50, IV fixed 31, 0–32 SP, nature ±10%)',
            legendTail: 'The “Tot” column is the base stat total. Tap a Pokémon → full in-game info (nature, SP, moves, item, team) for Doubles and Singles.',
            legendSprite: 'The artwork is the in-game Pokémon Champions icon set (source: PokeWiki). A dashed border means the picture falls back to the base form because that form has no artwork of its own.',
            metaTitle: 'Most used:',
            metaStats: 'Final stats Lv. 50:',
            baseStatsLabel: 'Base stats:',
            metaFrom: (n, total) => `(${n} of ${total} builds)`,
            metaIngame: 'In-game usage · Doubles',
            attribution: 'Data: Pokémon Champions dataset (CC BY 4.0) · Usage: championsbattledata.com (in-game analysis) · German names: PokéAPI',
            // Detail overlay
            detailHint: 'Tap a Pokémon → full in-game info',
            detailSearchPh: '🔎 Another Pokémon …',
            fmtDoubles: 'Doubles',
            fmtSingles: 'Singles',
            secStats: 'Stats (Lv. 50)',
            fxWeak: 'Weak to', fxResist: 'Resists', fxImmune: 'Immune to',
            secNature: 'Nature',
            secSpread: 'Stat points (SP)',
            secMoves: 'Moves',
            secItem: 'Item',
            secAbility: 'Ability',
            secTeam: 'Teammates',
            secFinal: 'Final stats (most-used build)',
            secSpeedTiers: 'Speed tiers:',
            stPlain: 'plain', stScarf: 'Choice Scarf ×1.5', stTailwind: 'Tailwind ×2',
            stNote: 'Based on the most-used build.',
            noUsage: 'No in-game usage data for this Pokémon yet.',
            closeLabel: 'Close',
            megaAbility: 'Mega ability',
            spriteGrundform: 'Base form artwork — our sprite source carries no separate picture for this Mega form.',
            megaAbilityUnknown: 'No sourced value. What is open on this is listed in the admin area \u2014 we don\u2019t guess.',
            viaBase: (basis, stein, pct) =>
                `Usage data from ${basis} — ${pct}\u00a0% of ${basis} builds hold ${stein}.`,
            colBaseTrue: 'Base', colLv50: 'Lv50', colUsed: 'Used', colRange: 'Range',
            tblFormatLabel: 'Used values:',
        },
    };
    function t() { return LABELS[uiLang()]; }

    // Limitless hosts its sprites as "<species>-<form>": Dragonite-Mega,
    // Charizard-Mega-Y, Floette-Mega — verified against the names the
    // replica-team view already renders successfully. Our Pokédex writes
    // the form FIRST ("Mega Dragonite", "Hisuian Goodra"), so it has to
    // be turned around. Anything unmapped falls through as the plain
    // lowercased name, and a miss hides itself via onerror rather than
    // showing a broken-image icon.
    const _REGION_SUFFIX = {
        hisuian: 'hisui', alolan: 'alola', galarian: 'galar', paldean: 'paldea',
    };

    /* Adressen, die sich nicht aus der Regel ergeben. Geschluesselt auf
     * den BERECHNETEN Slug, nicht auf den Namen: derselbe Pokemon
     * erreicht diese Funktion in zwei Schreibweisen — aus dem Pokedex
     * als "Paldean Tauros (Combat Breed)", als Teamkamerad aus
     * champions_usage.json als "Paldean Tauros Combat Breed" (ohne
     * Klammern, siehe app-side-quest-usage.js und -matchups.js). Ein
     * Eintrag auf den Namen wuerde nur eine der beiden treffen und die
     * andere still ins Leere laufen lassen.
     * Geprueft am 31.08.2026 gegen die echte Bildquelle, nicht geraten. */
    const _SPRITE_SONDERFALL = {
        'tauros-paldea-combat': 'tauros-paldea',
    };

    function spriteSlug(en) {
        // Five names carry punctuation the URL cannot: "Mr. Rime",
        // "Rotom (Heat)", "Lycanroc (Dusk)", "Kommo-o". Dots and brackets
        // go, brackets becoming a plain suffix — rotom-heat, lycanroc-dusk
        // — which is how Limitless names those forms. Hyphens inside a
        // name ("Kommo-o") stay.
        const cleaned = String(en || '')
            .replace(/[().]/g, ' ')
            .replace(/['’]/g, '')
            .trim();
        const parts = cleaned.split(/\s+/);
        if (!parts.length || !parts[0]) return '';
        const first = parts[0].toLowerCase();
        if (first === 'mega') {
            // "Mega Charizard Y" -> charizard-mega-y
            const rest = parts.slice(1);
            const variant = (rest.length > 1) ? '-' + rest.pop().toLowerCase() : '';
            return rest.join('-').toLowerCase() + '-mega' + variant;
        }
        if (_REGION_SUFFIX[first]) {
            const rest = parts.slice(1).map((w) => w.toLowerCase());
            const kern = rest.shift();
            if (!kern) return '';   // "Paldean" allein ist kein Name
            /* "Breed" / "Form" ist bei Limitless kein Teil des Namens —
             * "Paldean Tauros (Blaze Breed)" liegt dort als
             * tauros-paldea-blaze. Am 31.08.2026 alle Schreibweisen im
             * Browser durchprobiert: tauros-paldea, tauros-paldea-blaze
             * und tauros-paldea-aqua laden, tauros-paldea-combat nicht.
             * Die Gefechtvariante IST dort die Grundschreibweise der
             * paldeanischen Form — sie steht in _SPRITE_SONDERFALL. */
            const variante = rest.filter((w) => !/^(breed|breeds|form|forme)$/.test(w));
            const roh = kern + '-' + _REGION_SUFFIX[first]
                      + (variante.length ? '-' + variante.join('-') : '');
            return _SPRITE_SONDERFALL[roh] || roh;
        }
        return parts.join('-').toLowerCase();
    }

    /* ── Woher die Bilder kommen ────────────────────────────────────
     *
     * Bis zum 31.08.2026 kam jedes Sprite von r2.limitlesstcg.net.
     * Zwei Probleme, beide gemessen:
     *
     *   1. Fuer neun Champions-eigene Mega-Formen liefert Limitless
     *      nichts. Sieben Schreibweisen und fuenf Verzeichnisse
     *      geprueft — die Bilder existieren dort nicht.
     *   2. Limitless liefert die Sprites der HAUPTREIHE in 35–41 px.
     *      Diese Ansicht bildet aber Pokémon Champions nach.
     *
     * Seither liegen die Icons AUS Champions bei uns: 292 Stueck,
     * 128x128, gespiegelt von pokewiki nach images/champions/ (siehe
     * scripts/build_champions_sprites.py und
     * data/champions_sprites.json, wo zu jeder Datei steht, woher sie
     * stammt).
     *
     * Limitless bleibt als ZWEITE Stufe stehen, und zwar nicht aus
     * Nostalgie: die Teamkameraden- und Matchup-Ansichten rufen diese
     * Funktion mit Namen auf, die gar nicht im Kader stehen
     * ("Houndstone", "Overqwil", "Malamar" u. a. — am 31.08. fuenf
     * Stueck). Fuer die gibt es keine gespiegelte Datei, wohl aber ein
     * Limitless-Sprite. Die Kette verliert also nichts.
     */
    const SPRITE_BASIS = 'https://r2.limitlesstcg.net/pokemon/gen9/';
    const LOKAL_BASIS = 'images/champions/';

    /* Der eigene Dateiname eines Eintrags — bewusst NICHT der
     * Limitless-Slug. Der traegt fremde Eigenheiten (tauros-paldea fuer
     * die Gefechtvariante), unserer folgt schlicht dem englischen
     * Namen. Angenehmer Nebeneffekt: die klammerlose Schreibweise aus
     * den Nutzungsdaten ("Paldean Tauros Aqua Breed") und die aus dem
     * Pokédex ("Paldean Tauros (Aqua Breed)") ergeben denselben Namen. */
    function lokalName(en) {
        return String(en || '').toLowerCase()
            .replace(/[^a-z0-9]+/g, '-').replace(/-+/g, '-').replace(/^-|-$/g, '');
    }

    /* ── Showdown-Namen ─────────────────────────────────────────────
     *
     * BEFUND (31.08.2026, live gemessen direkt nach dem Umbau): die
     * Teams-Ansicht zeigte weiter drei kaputte Bilder — raichu-mega-y,
     * staraptor-mega, scovillain-mega. Sie fuettert diese Funktion
     * naemlich mit Showdown-Schreibweise aus den Replica-Teams
     * ("Raichu-Mega-Y", "Ninetales-Alola", "Floette-Eternal"), nicht
     * mit unseren Anzeigenamen.
     *
     * Dieselbe Umrechnung macht parse_smogon() im Bau-Skript. Sie hier
     * zu wiederholen ist doppelt — aber die Alternative waere, das
     * Manifest zur Laufzeit zu laden, nur um Namen zu uebersetzen. Ein
     * Test rechnet beide Seiten gegeneinander, ueber alle Namen, die in
     * den Replica-Teams wirklich vorkommen.
     *
     * Harmlos fuer alles andere: ohne Bindestrich passiert nichts, und
     * die Namen, die einen Bindestrich TRAGEN, stehen geschuetzt in
     * _BINDESTRICH_BASIS. */
    const _SD_REGION = { alola: 'Alolan', galar: 'Galarian',
                         hisui: 'Hisuian', paldea: 'Paldean' };
    const _SD_VARIANTE = { combat: 'Combat Breed', blaze: 'Blaze Breed',
                           aqua: 'Aqua Breed' };
    const _BINDESTRICH_BASIS = new Set([
        'kommo-o', 'hakamo-o', 'jangmo-o', 'ho-oh', 'porygon-z', 'type-null',
        'mr-mime', 'mime-jr', 'mr-rime', 'wo-chien', 'chi-yu', 'ting-lu',
        'chien-pao',
    ]);

    /* Showdown-Namen, die bei uns schlicht anders heissen.
     *
     * "Floette-Eternal" ist in Champions einfach Floette: es gibt dort
     * gar keine andere. Dieselbe Sache steckt in
     * ROSTER_WERTE_AUS_SMOGON im Bau-Skript, wo der Eintrag die Werte
     * der Ewigbluetler bekommt. Ohne diese Zeile landete die Zeile bei
     * Limitless und trug als einzige einen anderen Bildstil. */
    const _SD_ANZEIGE = { 'floette-eternal': 'Floette' };

    function showdownZuAnzeige(nm) {
        const roh = String(nm || '').trim();
        if (!roh || roh.indexOf('-') < 0) return roh;
        const fest = _SD_ANZEIGE[roh.toLowerCase()];
        if (fest) return fest;
        if (_BINDESTRICH_BASIS.has(roh.toLowerCase())) return roh;
        const teile = roh.split('-');
        const kopf = teile[0];
        const rest = teile.slice(1).map((x) => x.toLowerCase());
        if (rest[0] === 'mega') {
            const v = rest[1];
            return 'Mega ' + kopf + (v === 'x' ? ' X' : v === 'y' ? ' Y' : '');
        }
        const region = _SD_REGION[rest[0]];
        if (region) {
            const variante = _SD_VARIANTE[rest[1]];
            return region + ' ' + kopf + (variante ? ' (' + variante + ')' : '');
        }
        // Alt-Form: "Rotom-Heat" -> "Rotom (Heat)"
        return kopf + ' (' + teile.slice(1).join('-') + ')';
    }

    /* Die Grundart zu einer Form — Rueckfall, wenn es die Form selbst
     * nicht als Bild gibt. Deckt mehr ab als grundformSlug(): auch
     * "Maushold (Four)" -> "Maushold", das in den Replica-Teams
     * vorkommt und bei Limitless kein eigenes Bild hat. */
    function basisName(en) {
        const roh = String(en || '').trim();
        if (!roh) return '';
        let n = roh.replace(/\s*\([^)]*\)\s*$/, '').trim();
        n = n.replace(/^Mega\s+/i, '').replace(/\s+[XY]$/, '');
        n = n.replace(/^(Alolan|Galarian|Hisuian|Paldean)\s+/i, '');
        if (n && n !== roh) return n;

        /* Letzter Ausweg: das erste Wort.
         *
         * BEFUND (31.08.2026): die Nutzungsdaten fuehren Formnamen ohne
         * Klammern und ohne Praefix — "Basculegion Male", "Aegislash
         * Shield Forme", "Palafin Zero Form". Keine Regel oben greift,
         * und die Zelle blieb leer, obwohl wir die Grundart haben.
         *
         * Das ist bewusst die LETZTE Stufe: bei zweiteiligen Artnamen
         * ("Iron Valiant") kommt Unsinn heraus. Erreicht wird sie aber
         * nur, wenn weder die eigene Datei noch Limitless etwas hatten —
         * und dann war die Zelle ohnehin leer. Schlimmstenfalls bleibt
         * sie es. */
        const woerter = roh.split(/\s+/);
        return woerter.length > 1 ? woerter[0] : '';
    }

    /* Die Grundform zu einer Mega-Form — als Rueckfall fuer das Bild.
     *
     * BEFUND (31.08.2026, alle Eintraege im Browser geprueft): fuer
     * 9 Mega-Formen liefert die Bildquelle nichts. Es sind die
     * Champions-eigenen: Glimmora, Scovillain, Raichu X, Raichu Y,
     * Staraptor, Golurk, Crabominable, Meowstic, Chimecho. Alle neun
     * Grundformen sind dort vorhanden — geprueft, ebenso wie sieben
     * andere Schreibweisen des Mega-Namens und fuenf andere
     * Verzeichnisse. Die Bilder existieren dort schlicht nicht.
     *
     * Bisher versteckte sich der Fehlschlag lautlos (visibility:hidden),
     * und in der Tabelle klaffte eine Luecke, die aussah wie ein Fehler.
     * Jetzt faellt die Zeile auf das Bild der GRUNDFORM zurueck — und
     * sagt das auch, ueber eine eigene Klasse und einen Titel. Ein
     * unbeschriftetes Raichu-Bild neben "Raichu (Mega Y)" waere eine
     * Behauptung ueber das Aussehen, die wir nicht belegen koennen.
     *
     * Keine feste Liste: geprueft wird zur Laufzeit. Ergaenzt die
     * Bildquelle eines der neun, verschwindet der Rueckfall von selbst.
     */
    function grundformSlug(en) {
        /* DA-66: „Garchomp (Mega-Z)“ ist seit 05.12.2026 eine Mega-Form. */
        const mz = /^(.+?)\s*\(Mega-[XYZ]\)$/.exec(String(en || '').trim());
        if (mz) return spriteSlug(mz[1]);
        const teile = String(en || '').trim().split(/\s+/);
        if (!teile.length || teile[0].toLowerCase() !== 'mega') return '';
        const rest = teile.slice(1);
        // "Mega Raichu Y" -> raichu (die Variante faellt weg),
        // "Mega Metagross" -> metagross.
        if (rest.length > 1) rest.pop();
        return spriteSlug(rest.join(' '));
    }

    /* Die Rueckfallkette, eine Stufe je Fehlschlag:
     *   lokal      -> images/champions/<name>.png   (alle 292 Kadereintraege)
     *   fremd      -> Limitless                     (Namen ausserhalb des Kaders)
     *   grundLokal -> eigene Datei der Grundart, beschriftet
     *   grundFremd -> Limitless-Bild der Grundart, beschriftet
     *   sonst      -> verstecken
     * Jede Stufe wird genau einmal versucht; ohne den Merker liefe ein
     * dauerhaft fehlschlagendes Bild in eine Endlosschleife — bei 292
     * Bildern gleichzeitig. */
    const _NAECHSTE = { lokal: 'fremd', fremd: 'grundLokal',
                        grundLokal: 'grundFremd', grundFremd: 'aus' };

    function spriteErsatz(img) {
        if (!img) return;
        let stufe = img.dataset.stufe || 'fremd';

        for (let i = 0; i < 4; i++) {
            stufe = _NAECHSTE[stufe] || 'aus';
            img.dataset.stufe = stufe;

            if (stufe === 'fremd') {
                const fremd = img.getAttribute('data-fremd');
                if (fremd) { img.src = SPRITE_BASIS + fremd + '.png'; return; }
                continue;
            }
            if (stufe === 'grundLokal' || stufe === 'grundFremd') {
                const basis = img.getAttribute(
                    stufe === 'grundLokal' ? 'data-grundlokal' : 'data-grundform');
                if (basis) {
                    img.classList.add('sqp-sprite--grundform');
                    img.title = t().spriteGrundform;
                    img.alt = t().spriteGrundform;
                    img.src = (stufe === 'grundLokal' ? LOKAL_BASIS : SPRITE_BASIS)
                            + basis + '.png';
                    return;
                }
                continue;
            }
            break;
        }

        img.style.visibility = 'hidden';
    }

    function spriteImg(en, cls) {
        // Showdown-Schreibweise aus den Replica-Teams zuerst auf unsere
        // Anzeigenamen bringen; alles andere laesst das unveraendert.
        const name = showdownZuAnzeige(en);
        const lok = lokalName(name);
        const fremd = spriteSlug(name);
        if (!lok && !fremd) return '';
        const grundLokal = lokalName(basisName(name));
        const basis = grundformSlug(name);
        const stufe = lok ? 'lokal' : 'fremd';
        const src = lok ? (LOKAL_BASIS + lok + '.png') : (SPRITE_BASIS + fremd + '.png');
        return `<img class="sqp-sprite ${cls || ''}" loading="lazy" alt=""
                     src="${src}"
                     data-stufe="${stufe}"
                     data-fremd="${fremd}"
                     data-grundlokal="${grundLokal}"
                     data-grundform="${basis}"
                     onerror="window.championsSprite && window.championsSprite.ersatz(this)">`;
    }

    function escapeHtml(s) {
        return String(s == null ? '' : s)
            .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
            .replace(/"/g, '&quot;').replace(/'/g, '&#39;');
    }

    function loadData() {
        if (_entries) return Promise.resolve(_entries);
        if (_loading) return _loading;
        _loading = fetch(`${POKEDEX_URL}?t=${Date.now()}`)
            .then(r => r.ok ? r.json() : null)
            .then(json => {
                _entries = (json && Array.isArray(json.entries)) ? json.entries : [];
                /* Alte Shiny-Schluessel der Bauart "<dex>|Regional" lassen
                 * sich erst aufloesen, wenn der Pokedex da ist — vorher
                 * weiss niemand, WELCHE Regionalform gemeint war. Genau
                 * hier ist der erste Zeitpunkt, an dem er da ist. */
                if (window.ChampionsShiny && window.ChampionsShiny.aufloesen) {
                    try { window.ChampionsShiny.aufloesen(_entries); } catch (_e) { /* fail-soft */ }
                }
                return _entries;
            })
            .catch(() => { _entries = []; return _entries; });
        return _loading;
    }

    // The full in-game usage record per Pokémon (nature / SP spread / item /
    // move / ability / teammate, per format). Loaded lazily the first time a
    // detail view is opened. Fail-soft: an empty map just means the detail
    // view falls back to base stats only.
    function loadUsage() {
        if (_usage) return Promise.resolve(_usage);
        if (_usageLoading) return _usageLoading;
        _usageLoading = fetch(`${USAGE_URL}?t=${Date.now()}`)
            .then(r => r.ok ? r.json() : null)
            .then(json => {
                _usage = (json && json.pokemon) ? json.pokemon : {};
                return _usage;
            })
            .catch(() => { _usage = {}; return _usage; });
        return _usageLoading;
    }

    // EN→DE name maps for moves/items/abilities/Pokémon — PLUS abilityFx,
    // die Wirkungstexte der Faehigkeiten, und die gibt es in beiden
    // Sprachen (alle 194 Eintraege fuehren de UND en).
    //
    // BEFUND (30.08.2026): der Sprachriegel hier stand vor der ganzen
    // Datei, nicht nur vor den Namen. In der englischen Oberflaeche kam
    // sie deshalb nie an — und damit stand im Champions-Modal zu jeder
    // Faehigkeit nur der Name, ohne eine Zeile dazu, was sie tut. Der
    // deutsche Nutzer bekam die Erklaerung, der englische nicht.
    // Gemessen am Mega-Despotar: DE "Sand Stream · Erzeugt beim
    // Einwechseln 5 Runden Sandsturm", EN nur "Sand Stream".
    //
    // Die Namensabfrage selbst bleibt deutsch: deName() wird ohnehin nur
    // aufgerufen, wenn uiLang() === 'de' (zwei Stellen, beide geprueft).
    function loadNamesDe() {
        if (_namesDe) return Promise.resolve(_namesDe);
        if (_namesDeLoading) return _namesDeLoading;
        _namesDeLoading = fetch(`${NAMES_DE_URL}?t=${Date.now()}`)
            .then(r => r.ok ? r.json() : null)
            .then(j => { _namesDe = j || {}; return _namesDe; })
            .catch(() => { _namesDe = {}; return _namesDe; });
        return _namesDeLoading;
    }

    /* ── Herkunft: Editionen, Pokémon GO, Team-Auftritte ──────────────
     *
     * Drei Dateien, ein Ladevorgang, alle drei fehlertolerant: fehlt eine,
     * bleibt ihr Abschnitt im Detail leer statt die Ansicht zu kippen.
     */
    function loadHerkunft() {
        if (_herkunftLaedt) return _herkunftLaedt;
        const hol = (url) => fetch(`${url}?t=${Date.now()}`)
            .then(r => r.ok ? r.json() : null).catch(() => null);
        _herkunftLaedt = Promise.all([hol(EDITIONEN_URL), hol(GO_URL), hol(TEAMS_URL),
                                      hol(SHINY_URL), hol(RES_URL)])
            .then(([ed, go, teams, sh, res]) => {
                _editionen = (ed && ed.editionen) ? ed : { editionen: {}, _meta: {} };
                _go = go || { basis: [], regional: {}, _meta: {} };
                _teamRang = baueTeamRang(teams);
                _shiny = sh || { basis: [], mega: [], regional: {}, _meta: {} };
                _moveTyp = new Map();
                _moveRoh = new Map();
                ((res && res.entries) || []).forEach(x => {
                    if (!x || x.cat !== 'move' || !x.en) return;
                    _moveRoh.set(x.en, x);
                    if (x.type) _moveTyp.set(x.en, x.type);
                });
                return true;
            });
        return _herkunftLaedt;
    }

    function normName(s) { return String(s || '').toLowerCase().replace(/[^a-z0-9]/g, ''); }

    /* Zwei Teamnamen zeigen auf einen Pokédex-Eintrag, der anders heisst.
     *
     * GEMESSEN am 09.09.2026 ueber alle 108 Replica-Teams: von 83
     * verschiedenen Teamnamen fanden 81 ihren Eintrag, zwei nicht —
     * "Floette-Eternal" (22 Auftritte, damit Rang 8 des ganzen Feldes)
     * und "Maushold-Four" (5). Der Pokédex fuehrt beide unter der
     * Grundform. Ohne diese zwei Zeilen stuende bei Floette "0
     * Team-Auftritte", waehrend es tatsaechlich das achthaeufigste
     * Pokémon der Top-Teams ist — dieselbe Bauart Fehler, die der
     * Nutzungs-Reiter am 05.09.2026 schon einmal hatte.
     */
    const TEAM_AUSNAHMEN = { floetteeternal: 'Floette', mausholdfour: 'Maushold' };
    const TEAM_REGION = { alolan: 'Alola', galarian: 'Galar', hisuian: 'Hisui', paldean: 'Paldea' };

    /* Pokédex-Name -> Showdown-Schreibweise der Teamdatei.
     * "Hisuian Arcanine" -> "Arcanine-Hisui", "Mega Charizard Y" ->
     * "Charizard-Mega-Y". */
    function showdownName(en) {
        const n = String(en || '').trim();
        let m = n.match(/^(Alolan|Galarian|Hisuian|Paldean)\s+(.+)$/);
        if (m) return m[2] + '-' + TEAM_REGION[m[1].toLowerCase()];
        m = n.match(/^Mega\s+(.+?)(?:\s+([XY]))?$/);
        if (m) return m[1] + '-Mega' + (m[2] ? '-' + m[2] : '');
        return n;
    }

    function baueTeamRang(teams) {
        const map = new Map();
        const liste = (teams && teams.teams) || [];
        liste.forEach(t => (t.pokemon || []).forEach(p => {
            const roh = p && p.name ? String(p.name).trim() : '';
            if (!roh) return;
            const schluessel = normName(TEAM_AUSNAHMEN[normName(roh)] || roh);
            map.set(schluessel, (map.get(schluessel) || 0) + 1);
        }));
        return map;
    }

    /* Teamnamen, zu denen es GAR KEINEN Pokedex-Eintrag gibt.
     *
     * Am 11.09.2026 entdeckte der Replica-Scraper Regulation M-C: elf
     * Pokemon, die beide Quellen des Kaders noch nicht fuehren
     * (otterlyclueless/pokemon-champions-data und pokebase.app). Sie
     * werden gespielt, stehen aber in keinem Eintrag — und ohne diese
     * Zeile wuerde der Pokedex das einfach verschweigen. Die Zahl wird
     * bei jedem Laden neu gerechnet; zieht die Quelle nach, verschwindet
     * der Hinweis von selbst.
     *
     * Gezaehlt werden Namen, keine Auftritte: "Salamence" und
     * "Salamence-Mega" sind zwei fehlende Eintraege. */
    function ohneEintrag() {
        if (!_teamRang || !Array.isArray(_entries) || !_entries.length) return [];
        const bekannt = new Set();
        _entries.forEach(e => {
            bekannt.add(normName(showdownName(e.en)));
            bekannt.add(normName(e.en));
        });
        const fehlt = [];
        _teamRang.forEach((_, schluessel) => {
            if (!bekannt.has(schluessel)) fehlt.push(schluessel);
        });
        return fehlt.sort();
    }
    const OHNE_EINTRAG = ohneEintrag;

    function teamAuftritte(e) {
        if (!_teamRang || !e) return 0;
        const kandidaten = [showdownName(e.en), e.en];
        for (const k of kandidaten) {
            const v = _teamRang.get(normName(k));
            if (v) return v;
        }
        return 0;
    }

    function regionSchluessel(en) {
        const n = String(en || '').toLowerCase();
        if (n.startsWith('alolan ')) return 'alola';
        if (n.startsWith('galarian ')) return 'galar';
        if (n.startsWith('hisuian ')) return 'hisui';
        if (n.startsWith('paldean ')) return 'paldea';
        return '';
    }

    /* Steht die Art in der GO-Liste?
     *
     * Drei Antworten, nicht zwei. "nein" gibt es NICHT: die Quelle ist von
     * PokéWiki selbst als veraltet und fehlerhaft markiert, alles ab 2026
     * fehlt dort. Ein fehlender Eintrag belegt deshalb keine Abwesenheit.
     * Und fuer Mega-Formen fuehrt die Liste ueberhaupt keine Zeilen —
     * dort gilt die Angabe der Grundform, mehr nicht.
     */
    function goStatus(e) {
        if (!_go || !e) return 'unbekannt';
        if (e.form === 'Mega') return 'mega';
        const r = regionSchluessel(e.en);
        const menge = r ? ((_go.regional || {})[r] || []) : (_go.basis || []);
        return menge.indexOf(e.dex) !== -1 ? 'gelistet' : 'nicht-gelistet';
    }

    /* Ist fuer diese Art/Form in GO ein Shiny veroeffentlicht?
     *
     * Anders als bei der Artenliste ist ein fehlender Eintrag hier eine
     * belastbare Aussage: die Quelle traegt je Eintrag ein Datum und wird
     * gepflegt. Angekuendigte Veroeffentlichungen sind beim Bau der Datei
     * bereits herausgefiltert.
     */
    function shinyStatus(e) {
        if (!_shiny || !e) return 'unbekannt';
        if (e.form === 'Mega') return (_shiny.mega || []).indexOf(e.dex) !== -1 ? 'ja' : 'nein';
        const r = regionSchluessel(e.en);
        const menge = r ? ((_shiny.regional || {})[r] || []) : (_shiny.basis || []);
        return menge.indexOf(e.dex) !== -1 ? 'ja' : 'nein';
    }

    /* UI-173 (Hausi 04.12.2026): Quelle und Stand der GO- und Shiny-Liste
       stehen nicht mehr im Detail, sondern unter „Quellen & Methodik“
       (js/app-quellen.js, Abschnitt Pokémon Champions). */

    function editionenFuer(e) {
        if (!_editionen || !e) return [];
        return (_editionen.editionen || {})[String(e.dex)] || [];
    }

    // ── Filtering / sorting ────────────────────────────────────────
    function norm(s) { return String(s || '').toLowerCase(); }

    function matches(e, q) {
        if (!q) return true;
        const hay = norm(e.en) + ' ' + norm(e.de) + ' #' + (e.dex != null ? e.dex : '');
        return q.split(/\s+/).every(tok => hay.indexOf(tok) !== -1);
    }

    function sortValue(e) {
        if (_sortKey === 'name') return uiLang() === 'de' ? e.de : e.en;
        if (_sortKey === 'dex') return e.dex || 0;
        if (_sortKey === 'nutzung') return teamAuftritte(e);
        if (_sortKey === 'total') return e.total || 0;
        if (_sortKey === 'bulkPhys') return e.bulkPhys || 0;
        if (_sortKey === 'bulkSpec') return e.bulkSpec || 0;
        return (e[_sortKey] && e[_sortKey].base) || 0;     // stat columns
    }

    function currentResults() {
        if (!_entries) return [];
        const q = norm(_query).trim().replace(/^#/, '');
        const lang = uiLang();
        const list = _entries
            .filter(e => !_typeFilter || e.t1 === _typeFilter || e.t2 === _typeFilter)
            .filter(e => _formFilter === 'all' || e.form === _formFilter)
            .filter(e => {
                if (_shinyFilter === 'alle') return true;
                const CS = window.ChampionsShiny;
                if (!CS) return true;           // ohne Modul kein Filter, keine leere Liste
                return _shinyFilter === 'meine' ? CS.hat(e) : !CS.hat(e);
            })
            .filter(e => matches(e, q));
        if (_sortKey === 'name') {
            list.sort((a, b) => sortValue(a).localeCompare(sortValue(b), lang) * _sortDir);
        } else {
            list.sort((a, b) => {
                const d = (sortValue(a) - sortValue(b)) * _sortDir;
                if (d) return d;
                const ka = lang === 'de' ? a.de : a.en;
                const kb = lang === 'de' ? b.de : b.en;
                return ka.localeCompare(kb, lang);
            });
        }
        return list;
    }

    // ── Render ─────────────────────────────────────────────────────
    function typeBadge(en, de) {
        if (!en) return '';
        return `<span class="sqp-type sq-play-type-${escapeHtml(en.toLowerCase())}">${escapeHtml(uiLang() === 'de' ? de : en)}</span>`;
    }

    // Three lines, increasing specificity:
    //   1  species base stat (amber) — what players learn by heart, and the
    //      only line that adds up to the "Ges"/"Tot" column (a base-stat sum)
    //   2  Lv. 50 value at 0 SP / neutral nature, plus the actually-used
    //      final value from real top teams in brackets, e.g. "166 (168)"
    //   3  the Lv. 50 range
    function statCell(s, used) {
        if (!s) return '<td class="sqp-stat"></td>';
        const usedHtml = (used != null) ? `<span class="sqp-stat-used">(${used})</span>` : '';
        const baseHtml = (s.base != null) ? `<span class="sqp-stat-base">${s.base}</span>` : '';
        return `<td class="sqp-stat">${baseHtml}<span class="sqp-stat-top"><b>${s.lv50}</b>${usedHtml}</span><small>${s.min}–${s.max}</small></td>`;
    }

    // The legend repeats the cell's own colours on example numbers (Mega
    // Dragoran's KP), so the three lines decode themselves without widening
    // any column with extra header text.
    function legendHtml() {
        const l = t();
        const key = (cls, num, text) =>
            `<span class="sqp-key sqp-key-${cls}">${escapeHtml(num)}</span> ${escapeHtml(text)}`;
        return `${escapeHtml(l.legendLead)} ` + [
            key('base', '91', l.legendBase),
            key('lv50', '166', l.legendLv50),
            key('used', '(168)', l.legendUsed),
            key('range', '166–198', l.legendRange),
        ].join(' · ') + ` · ${escapeHtml(l.legendTail)}`
             + ` · ${escapeHtml(l.legendSprite)}`;
    }

    const COLS = [
        { key: 'name', lk: 'cMon', cls: 'sqp-c-mon', num: false },
        { key: null, lk: 'cT1', cls: 'sqp-c-type', num: false },
        { key: null, lk: 'cT2', cls: 'sqp-c-type', num: false },
        { key: 'hp', lk: 'cHp', cls: 'sqp-c-stat', num: true },
        { key: 'atk', lk: 'cAtk', cls: 'sqp-c-stat', num: true },
        { key: 'def', lk: 'cDef', cls: 'sqp-c-stat', num: true },
        { key: 'spa', lk: 'cSpa', cls: 'sqp-c-stat', num: true },
        { key: 'spd', lk: 'cSpd', cls: 'sqp-c-stat', num: true },
        { key: 'spe', lk: 'cSpe', cls: 'sqp-c-stat', num: true },
        { key: 'total', lk: 'cTotal', cls: 'sqp-c-total', num: true },
    ];

    function headRow() {
        const l = t();
        return '<tr>' + COLS.map(c => {
            const label = escapeHtml(l[c.lk]);
            if (!c.key) return `<th class="${c.cls}">${label}</th>`;
            const active = _sortKey === c.key;
            const arrow = active ? (_sortDir === -1 ? ' ▼' : ' ▲') : '';
            return `<th class="${c.cls} sqp-sortable${active ? ' is-sorted' : ''}" data-sqp-sort="${c.key}" role="button" tabindex="0">${label}${arrow}</th>`;
        }).join('') + '</tr>';
    }

    // Per-format "used" final stats for the table brackets. Doubles reuses
    // the value precomputed by the build (no usage fetch needed); Singles is
    // computed live from the loaded usage record. Cached per entry+format.
    function usedFinalFor(e, fmt) {
        if (fmt === 'doubles' && e.meta && e.meta.format === 'doubles' && e.meta.final) {
            return e.meta.final;
        }
        if (!e._finalCache) e._finalCache = {};
        if (fmt in e._finalCache) return e._finalCache[fmt];
        let final = null;
        const rec = usageRecFor(e);
        const block = rec && rec[fmt];
        if (block) {
            const nat = (block.nature || [])[0];
            const sp = (block.stat_points || [])[0];
            if (nat && sp) final = computeFinal(e, nat.name, sp.points);
        }
        e._finalCache[fmt] = final;
        return final;
    }

    function rowFor(e, idx) {
        const lang = uiLang();
        const primary = lang === 'de' ? e.de : e.en;
        const secondary = lang === 'de' ? e.en : e.de;
        const dex = e.dex != null ? `#${e.dex}` : '';
        const f = usedFinalFor(e, _tableFormat);   // used per-stat values
        const caret = '<span class="sqp-caret" aria-hidden="true">▸</span>';
        // Tapping the row opens the full in-game detail overlay.
        return `
            <tr class="sqp-row has-meta" data-row="${idx}" tabindex="0" role="button">
                <td class="sqp-c-mon">
                    <span class="sqp-mon-cell">
                        ${spriteImg(e.en, 'sqp-sprite--row')}
                        <span class="sqp-mon-text">
                            <span class="sqp-mon-name">${caret}${escapeHtml(primary)}</span>
                            <span class="sqp-mon-sub">${escapeHtml(secondary)} · ${escapeHtml(dex)}</span>
                        </span>
                    </span>
                </td>
                <td class="sqp-c-type">${typeBadge(e.t1, e.t1de)}</td>
                <td class="sqp-c-type">${typeBadge(e.t2, e.t2de)}</td>
                ${statCell(e.hp, f && f.hp)}
                ${statCell(e.atk, f && f.atk)}
                ${statCell(e.def, f && f.def)}
                ${statCell(e.spa, f && f.spa)}
                ${statCell(e.spd, f && f.spd)}
                ${statCell(e.spe, f && f.spe)}
                <td class="sqp-c-total"><b>${e.total || ''}</b></td>
            </tr>`;
    }

    /* ── Raster ────────────────────────────────────────────────────────
     *
     * Eine Kachel je Eintrag: Bild, Nummer, Name, Typen, der Stern und —
     * wenn nach Nutzung sortiert wird — die Team-Auftritte. Bewusst KEINE
     * Basiswerte: dafuer gibt es die Tabelle daneben, und eine Kachel mit
     * neun Zahlen ist keine Kachel mehr.
     */
    function sternHtml(e) {
        const l = t();
        const an = !!(window.ChampionsShiny && window.ChampionsShiny.hat(e));
        const titel = an ? l.sternAn : l.sternAus;
        return `<button type="button" class="sqp-stern${an ? ' is-an' : ''}"
                    data-sqp-stern="${escapeHtml((window.ChampionsShiny
                        && window.ChampionsShiny.schluessel(e))
                        || (String(e.dex) + '|Base'))}"
                    aria-pressed="${an ? 'true' : 'false'}"
                    title="${escapeHtml(titel)}" aria-label="${escapeHtml(titel)}">★</button>`;
    }

    /* UI-176 (Hausi 05.12.2026): „den leeren Freiraum nutzen, um dort die
     * Speed-Werte hinzuschreiben, dass man in der Sortierung gleich noch
     * sieht, wie die Daten sind". Die Kachel zeigt den Wert, nach dem
     * sortiert ist: Basiswert plus der gespielte Wert des meistgenutzten
     * Builds im gewaehlten Format („Genutzte Werte"). Ohne gespielten Build
     * steht nur der Basiswert — geschaetzt wird nichts. */
    const KW_STATS = ['hp', 'atk', 'def', 'spa', 'spd', 'spe'];
    /* Hausi 05.12.2026: die Schal-Zeile nur, „wenn ein Band/Schal, was die
     * Geschwindigkeit veraendert, unter den Top 3 used items ist". Das
     * einzige Item mit Initiative-Faktor in data/champions_items_reference.json
     * ist der Wahlschal (×1,5). Rueckenwind ist eine Attacke, kein Item —
     * die Zeile steht weiter im Detail. Eine Mega-Form traegt ihren
     * Mega-Stein; die Nutzungsdaten teilt sie aber mit der Grundform
     * (gleicher slug) — deshalb nie eine Schal-Zeile an einer Mega-Form. */
    const INIT_ITEMS = ['Choice Scarf'];
    function istMegaForm(e) {
        return !!e && (e.form === 'Mega' || /\bMega\b/.test(String(e.en || '')));
    }
    function schalUnterTop3(e, fmt) {
        if (istMegaForm(e)) return false;
        const rec = usageRecFor(e);
        const items = (rec && rec[fmt] && rec[fmt].held_item) || [];
        return items.slice(0, 3).some(i => i && INIT_ITEMS.indexOf(i.name) >= 0);
    }
    function kachelWertHtml(e) {
        const l = t();
        const zahl = (v) => `<b>${escapeHtml(String(v))}</b>`;
        if (_sortKey === 'total') {
            return e.total ? `<span class="sqp-kachel-wert">${escapeHtml(l.kwSumme)} ${zahl(e.total)}</span>` : '';
        }
        if (_sortKey === 'bulkPhys' || _sortKey === 'bulkSpec') {
            const v = e[_sortKey];
            return v ? `<span class="sqp-kachel-wert">${escapeHtml(l.kwWert)} ${zahl(Math.round(v))}</span>` : '';
        }
        if (KW_STATS.indexOf(_sortKey) < 0) return '';
        const basis = e[_sortKey] && e[_sortKey].base;
        if (!basis) return '';
        const f = usedFinalFor(e, _tableFormat);
        const gespielt = f && f[_sortKey];
        const zeile1 = `<span class="sqp-kw-z"><span class="sqp-kw-l">${escapeHtml(l.kwBasis)}</span> ${zahl(basis)}</span>`;
        const zeile2 = gespielt
            ? `<span class="sqp-kw-z"><span class="sqp-kw-l">${escapeHtml(l.kwGespielt)}</span> ${zahl(gespielt)}</span>`
            : '';
        const zeile3 = (_sortKey === 'spe' && gespielt && schalUnterTop3(e, _tableFormat))
            ? `<span class="sqp-kw-z sqp-kw-klein"><span class="sqp-kw-l">${escapeHtml(l.kwSchal)}</span> ${zahl(Math.floor(gespielt * 1.5))}</span>`
            : '';
        return `<span class="sqp-kachel-wert">${zeile1}${zeile2}${zeile3}</span>`;
    }

    function kachelHtml(e) {
        const l = t();
        const name = uiLang() === 'de' ? e.de : e.en;
        const n = teamAuftritte(e);
        const rang = (_sortKey === 'nutzung')
            ? `<span class="sqp-kachel-rang">${n ? escapeHtml(l.auftritte(n)) : escapeHtml(l.keineAuftritte)}</span>`
            : '';
        return `<button type="button" class="sqp-kachel" data-sqp-open="${escapeHtml(e.en)}">
                ${spriteImg(e.en, 'sqp-kachel-bild')}
                <span class="sqp-kachel-nr">#${escapeHtml(String(e.dex))}</span>
                <span class="sqp-kachel-name">${escapeHtml(name)}</span>
                <span class="sqp-kachel-typen">${typeBadge(e.t1, e.t1de)}${e.t2 ? typeBadge(e.t2, e.t2de) : ''}</span>
                ${rang}${kachelWertHtml(e)}
            </button>`;
    }

    function rasterHtml(results) {
        const l = t();
        /* Die Schal-Zeile braucht die Item-Nutzung; die Datei laedt sonst
         * erst mit dem Detail. Einmal nachladen, dann neu zeichnen. */
        if (_sortKey === 'spe' && !_usage) loadUsage().then(() => render());
        if (!results.length) return `<p class="sqp-status">${escapeHtml(l.none)}</p>`;
        return `<div class="sqp-raster">${results.map(e =>
            `<div class="sqp-kachel-huelle">${kachelHtml(e)}${sternHtml(e)}</div>`).join('')}</div>`;
    }

    /* ── Herkunft im Detail: Editionen und Pokémon GO ──────────────────
     *
     * Beide Angaben tragen ihre Einschraenkung sichtbar mit sich. Bei den
     * Editionen: "kommt vor in", nicht "zu fangen in". Bei GO: es gibt
     * kein Nein, nur "gelistet" und "steht nicht in dieser Liste" — die
     * Quelle ist selbst als veraltet markiert.
     */
    function herkunftHtml(e) {
        const l = t();
        const ed = editionenFuer(e);
        const edText = ed.length
            ? ed.map(v => `<span class="sqp-edition">${escapeHtml(uiLang() === 'de' ? v.de : v.en)}</span>`).join('')
            : `<span class="sqp-herkunft-leer">${escapeHtml(l.editionenLeer)}</span>`;

        const st = goStatus(e);
        let goZeile;
        if (st === 'gelistet') {
            goZeile = `<span class="sqp-go is-ja">✓ ${escapeHtml(l.goJa)}</span>`;
        } else if (st === 'mega') {
            const basis = { dex: e.dex, form: 'Base', en: basisName(e.en) };
            const bs = goStatus(basis);
            const bname = escapeHtml(basisName(e.en));
            const bstext = bs === 'gelistet'
                ? `<span class="sqp-go is-ja">✓ ${escapeHtml(l.goJa)}</span>`
                : `<span class="sqp-go is-unklar">${escapeHtml(l.goUnklar)}</span>`;
            goZeile = `<span class="sqp-go is-mega" title="${escapeHtml(l.goMegaHint)}">${escapeHtml(l.goMega)}</span>`
                + `<span class="sqp-go-basis">${escapeHtml(l.goGrundform(bname))} ${bstext}</span>`;
        } else {
            goZeile = `<span class="sqp-go is-unklar" title="${escapeHtml(l.goUnklarHint)}">${escapeHtml(l.goUnklar)}</span>`;
        }

        /* Ein veroeffentlichtes Shiny BEWEIST, dass es die Art in GO gibt.
         *
         * Damit schliesst die Shiny-Liste Luecken der veralteten
         * Artenliste. Gemessen am 09.09.2026: drei Roster-Eintraege
         * (Arktilas (Hisui), Schlurm, Psiaugon) fehlen dort, haben aber ein
         * Shiny. Ohne diese Zeile stuende bei ihnen "steht nicht in dieser
         * Liste", obwohl daneben ein Shiny gemeldet wird — ein Widerspruch
         * auf demselben Bildschirm. */
        const sh = shinyStatus(e);
        const belegtDurchShiny = (sh === 'ja' && st === 'nicht-gelistet');
        if (belegtDurchShiny) {
            goZeile = `<span class="sqp-go is-ja">✓ ${escapeHtml(l.goDurchShiny)}</span>`;
        }
        const shinyZeile = (sh === 'unbekannt') ? '' : `
            <div class="sqp-herkunft-block">
                <span class="sqp-herkunft-label">${escapeHtml(l.shinyTitel)}</span>
                <div class="sqp-go-zeile">${sh === 'ja'
                    ? `<span class="sqp-go is-ja">✨ ${escapeHtml(l.shinyJa)}</span>`
                    : `<span class="sqp-go is-nein">${escapeHtml(l.shinyNein)}</span>`}</div>
            </div>`;

        return `
            <section class="sqp-herkunft">
                <h4 class="sqp-herkunft-titel">${escapeHtml(l.herkunftTitel)}</h4>
                <div class="sqp-herkunft-block">
                    <span class="sqp-herkunft-label" title="${escapeHtml(l.editionenHint)}">${escapeHtml(l.editionenTitel)}</span>
                    <div class="sqp-editionen">${edText}</div>
                </div>
                <div class="sqp-herkunft-block">
                    <span class="sqp-herkunft-label">${escapeHtml(l.goTitel)}</span>
                    <div class="sqp-go-zeile">${goZeile}</div>
                </div>
                ${shinyZeile}
            </section>`;
    }

    function tableHtml(results) {
        const l = t();
        _lastResults = results;   // so a tapped row maps back to its entry
        if (!results.length) return `<p class="sqp-status">${escapeHtml(l.none)}</p>`;
        return `
            <div class="sqp-table-wrap">
                <table class="sqp-table">
                    <thead>${headRow()}</thead>
                    <tbody>${results.map((e, i) => rowFor(e, i)).join('')}</tbody>
                </table>
            </div>`;
    }

    function presetBtn(key, dir, label, hintKind) {
        const active = _sortKey === key;
        const hint = hintKind ? ` title="${escapeHtml(t().tankHint(hintKind))}"` : '';
        return `<button class="sqp-preset${active ? ' is-active' : ''}" type="button" data-sqp-preset="${key}" data-sqp-dir="${dir}"${hint}>${escapeHtml(label)}</button>`;
    }

    function controlsHtml() {
        const l = t();
        const typeOpts = `<option value="">${escapeHtml(l.allTypes)}</option>` +
            TYPES_EN.map(ty => `<option value="${ty}"${_typeFilter === ty ? ' selected' : ''}>${escapeHtml(uiLang() === 'de' ? deType(ty) : ty)}</option>`).join('');
        const formOpts = [['all', l.allForms], ['Base', l.formBase], ['Mega', l.formMega],
                          ['Regional', l.formRegional], ['Geschlecht', l.formGeschlecht]]
            .map(([v, lab]) => `<option value="${v}"${_formFilter === v ? ' selected' : ''}>${escapeHtml(lab)}</option>`).join('');
        /* BEIDE Zahlen zaehlen EINTRAEGE, nicht Marken.
         *
         * Bis zum 15.09.2026 stand links die Zahl der MARKEN
         * (ChampionsShiny.anzahl()) und rechts die der offenen EINTRAEGE.
         * Seit eine Marke fuer eine Art samt allen Mega-Formen gilt, sind
         * das zwei verschiedene Dinge: live gemessen standen 31 Marken
         * neben 270 offenen — zusammen 301 statt 306. Zwei Zahlen
         * nebeneinander, die sich nicht zur Gesamtzahl addieren, laden
         * zum Nachrechnen ein und stimmen dann nicht.
         *
         * Gezaehlt wird ausserdem, nicht gerechnet: "alle minus markierte"
         * waere falsch, sobald eine Marke fuer einen Eintrag existiert, den
         * der Pokedex gerade nicht fuehrt — und der Kader dreht sich
         * woechentlich. */
        const shinyN = (window.ChampionsShiny && _entries)
            ? _entries.filter(e => window.ChampionsShiny.hat(e)).length
            : 0;
        const offenN = (window.ChampionsShiny && _entries)
            ? _entries.filter(e => !window.ChampionsShiny.hat(e)).length
            : ((_entries && _entries.length) || 0);
        return `
            <div class="sqp-ansicht" role="group" aria-label="${escapeHtml(l.ansichtLabel)}">
                <button type="button" class="sqp-ansicht-btn${_ansicht === 'raster' ? ' is-active' : ''}" data-sqp-ansicht="raster">${escapeHtml(l.ansichtRaster)}</button>
                <button type="button" class="sqp-ansicht-btn${_ansicht === 'tabelle' ? ' is-active' : ''}" data-sqp-ansicht="tabelle">${escapeHtml(l.ansichtTabelle)}</button>
                <span class="sqp-ansicht-spacer"></span>
                <button type="button" class="sqp-shinyfilter${_shinyFilter === 'meine' ? ' is-active' : ''}" data-sqp-shiny="meine"
                        title="${escapeHtml(l.nurShinyHint)}">\u2605 ${escapeHtml(l.nurShiny)} <b>${shinyN}</b></button>
                <button type="button" class="sqp-shinyfilter sqp-shinyfilter--offen${_shinyFilter === 'offen' ? ' is-active' : ''}" data-sqp-shiny="offen"
                        title="${escapeHtml(l.nochOffenHint)}">\u2606 ${escapeHtml(l.nochOffen)} <b>${offenN}</b></button>
            </div>
            <div class="sqp-presets">
                <span class="sqp-presets-label">${escapeHtml(l.sortHead)}</span>
                ${presetBtn('dex', 1, l.sDex)}
                ${presetBtn('nutzung', -1, l.sNutzung)}
                ${presetBtn('total', -1, l.sTotal)}
                ${presetBtn('hp', -1, l.sHp)}
                ${presetBtn('atk', -1, l.sAtk)}
                ${presetBtn('def', -1, l.sDef)}
                ${presetBtn('spa', -1, l.sSpa)}
                ${presetBtn('spd', -1, l.sSpd)}
                ${presetBtn('spe', -1, l.sSpe)}
                ${presetBtn('bulkPhys', -1, l.sBulkP, 'phys')}
                ${presetBtn('bulkSpec', -1, l.sBulkS, 'spec')}
            </div>
            <div class="sqp-filters">
                <select class="sqp-select" id="sqpType" aria-label="${escapeHtml(l.allTypes)}">${typeOpts}</select>
                <select class="sqp-select" id="sqpForm" aria-label="${escapeHtml(l.allForms)}">${formOpts}</select>
                <span class="sqp-fmt-toggle" role="group" aria-label="${escapeHtml(l.tblFormatLabel)}">
                    <span class="sqp-fmt-lbl">${escapeHtml(l.tblFormatLabel)}</span>
                    <button type="button" class="sqp-fmt-btn${_tableFormat === 'doubles' ? ' is-active' : ''}" data-tfmt="doubles">${escapeHtml(l.fmtDoubles)}</button>
                    <button type="button" class="sqp-fmt-btn${_tableFormat === 'singles' ? ' is-active' : ''}" data-tfmt="singles">${escapeHtml(l.fmtSingles)}</button>
                </span>
            </div>`;
    }

    // EN→DE type for the <select> (badges already carry de via data).
    const _DE_TYPE = {
        Normal: 'Normal', Fire: 'Feuer', Water: 'Wasser', Electric: 'Elektro',
        Grass: 'Pflanze', Ice: 'Eis', Fighting: 'Kampf', Poison: 'Gift',
        Ground: 'Boden', Flying: 'Flug', Psychic: 'Psycho', Bug: 'Käfer',
        Rock: 'Gestein', Ghost: 'Geist', Dragon: 'Drache', Dark: 'Unlicht',
        Steel: 'Stahl', Fairy: 'Fee',
    };
    function deType(en) { return _DE_TYPE[en] || en; }

    // Defensive type chart (Gen 6+). _TYPE_FX[attacker][defender] = multiplier;
    // anything not listed is ×1. Used to show what a Pokémon is weak to / immune
    // to / resists, based on its own type(s).
    const _TYPE_FX = {
        Normal:   { Rock: 0.5, Ghost: 0, Steel: 0.5 },
        Fire:     { Fire: 0.5, Water: 0.5, Grass: 2, Ice: 2, Bug: 2, Rock: 0.5, Dragon: 0.5, Steel: 2 },
        Water:    { Fire: 2, Water: 0.5, Grass: 0.5, Ground: 2, Rock: 2, Dragon: 0.5 },
        Electric: { Water: 2, Electric: 0.5, Grass: 0.5, Ground: 0, Flying: 2, Dragon: 0.5 },
        Grass:    { Fire: 0.5, Water: 2, Grass: 0.5, Poison: 0.5, Ground: 2, Flying: 0.5, Bug: 0.5, Rock: 2, Dragon: 0.5, Steel: 0.5 },
        Ice:      { Fire: 0.5, Water: 0.5, Grass: 2, Ice: 0.5, Ground: 2, Flying: 2, Dragon: 2, Steel: 0.5 },
        Fighting: { Normal: 2, Ice: 2, Poison: 0.5, Flying: 0.5, Psychic: 0.5, Bug: 0.5, Rock: 2, Ghost: 0, Dark: 2, Steel: 2, Fairy: 0.5 },
        Poison:   { Grass: 2, Poison: 0.5, Ground: 0.5, Rock: 0.5, Ghost: 0.5, Steel: 0, Fairy: 2 },
        Ground:   { Fire: 2, Electric: 2, Grass: 0.5, Poison: 2, Flying: 0, Bug: 0.5, Rock: 2, Steel: 2 },
        Flying:   { Electric: 0.5, Grass: 2, Fighting: 2, Bug: 2, Rock: 0.5, Steel: 0.5 },
        Psychic:  { Fighting: 2, Poison: 2, Psychic: 0.5, Dark: 0, Steel: 0.5 },
        Bug:      { Fire: 0.5, Grass: 2, Fighting: 0.5, Poison: 0.5, Flying: 0.5, Psychic: 2, Ghost: 0.5, Dark: 2, Steel: 0.5, Fairy: 0.5 },
        Rock:     { Fire: 2, Ice: 2, Fighting: 0.5, Ground: 0.5, Flying: 2, Bug: 2, Steel: 0.5 },
        Ghost:    { Normal: 0, Psychic: 2, Ghost: 2, Dark: 0.5 },
        Dragon:   { Dragon: 2, Steel: 0.5, Fairy: 0 },
        Dark:     { Fighting: 0.5, Psychic: 2, Ghost: 2, Dark: 0.5, Fairy: 0.5 },
        Steel:    { Fire: 0.5, Water: 0.5, Electric: 0.5, Ice: 2, Rock: 2, Steel: 0.5, Fairy: 2 },
        Fairy:    { Fire: 0.5, Fighting: 2, Poison: 0.5, Dragon: 2, Dark: 2, Steel: 0.5 },
    };

    // For a Pokémon of type(s) t1(/t2), classify every attacking type into
    // weaknesses (×2 / ×4), resistances (×½ / ×¼) and immunities (×0).
    function typeMatchups(t1, t2) {
        const weak = [], resist = [], immune = [];
        const fx = (A, d) => (_TYPE_FX[A] && _TYPE_FX[A][d] != null) ? _TYPE_FX[A][d] : 1;
        for (const A of TYPES_EN) {
            const m = fx(A, t1) * (t2 ? fx(A, t2) : 1);
            if (m === 0) immune.push({ type: A, mult: 0 });
            else if (m > 1) weak.push({ type: A, mult: m });
            else if (m < 1) resist.push({ type: A, mult: m });
        }
        weak.sort((a, b) => b.mult - a.mult);      // ×4 before ×2
        resist.sort((a, b) => a.mult - b.mult);    // ×¼ before ×½
        return { weak, resist, immune };
    }

    function multLabel(m) {
        return m === 0 ? '×0' : m === 4 ? '×4' : m === 2 ? '×2'
             : m === 0.5 ? '×½' : m === 0.25 ? '×¼' : '×' + m;
    }

    function typeMatchupHtml(e) {
        if (!e || !e.t1) return '';
        const l = t();
        const de = uiLang() === 'de';
        const { weak, resist, immune } = typeMatchups(e.t1, e.t2);
        const row = (title, arr, cls) => {
            if (!arr.length) return '';
            const badges = arr.map(x =>
                `<span class="sqp-fx-badge sq-play-type-${x.type.toLowerCase()}">${escapeHtml(de ? deType(x.type) : x.type)}<span class="sqp-fx-mult">${multLabel(x.mult)}</span></span>`
            ).join('');
            return `<div class="sqp-fx-row ${cls}"><span class="sqp-fx-lbl">${escapeHtml(title)}</span><span class="sqp-fx-badges">${badges}</span></div>`;
        };
        const rows = row(l.fxWeak, weak, 'is-weak') + row(l.fxImmune, immune, 'is-immune') + row(l.fxResist, resist, 'is-resist');
        return rows ? `<div class="sqp-fx">${rows}</div>` : '';
    }

    // Most-common SP/EV spread (from real top teams) — German labels.
    const _STAT_LABEL_DE = { HP: 'KP', Atk: 'Ang', Def: 'Vert', SpA: 'SpAng', SpD: 'SpVert', Spe: 'Init' };
    // Die 25 Wesen stehen seit dem 03.09.2026 EINMAL, in
    // js/champions-namen.js. Vorher fuehrten drei Module ihre eigene
    // Kopie — und die des Team-Builders fehlte ganz, weshalb dort
    // "Modest" statt "Maessig" stand. Fail-soft: ohne das Modul bleibt
    // der englische Name stehen.
    const _NATURE_DE = (window.ChampionsNamen && window.ChampionsNamen.WESEN_DE) || {};
    // Nature → [raised stat, lowered stat]. Makes the ±10 % visible so the
    // bracketed value is self-explanatory (e.g. Timid boosts Speed by 10 %,
    // which is why a 32-SP Timid Pelipper has 128 Speed, not 85+32=117).
    const _NATURE_FX = {
        Lonely: ['atk', 'def'], Brave: ['atk', 'spe'], Adamant: ['atk', 'spa'], Naughty: ['atk', 'spd'],
        Bold: ['def', 'atk'], Relaxed: ['def', 'spe'], Impish: ['def', 'spa'], Lax: ['def', 'spd'],
        Timid: ['spe', 'atk'], Hasty: ['spe', 'def'], Jolly: ['spe', 'spa'], Naive: ['spe', 'spd'],
        Modest: ['spa', 'atk'], Mild: ['spa', 'def'], Quiet: ['spa', 'spe'], Rash: ['spa', 'spd'],
        Calm: ['spd', 'atk'], Gentle: ['spd', 'def'], Sassy: ['spd', 'spe'], Careful: ['spd', 'spa'],
    };
    function _statLabel(k) {
        const row = _FINAL_ORDER.find(r => r[0] === k);
        return row ? (uiLang() === 'de' ? row[1] : row[2]) : k;
    }
    function natureWithFx(nature) {
        const name = uiLang() === 'de' ? (_NATURE_DE[nature] || nature) : nature;
        const fx = _NATURE_FX[nature];
        return fx ? `${name} (${_statLabel(fx[0])}↑ ${_statLabel(fx[1])}↓)` : name;
    }
    // "2 HP / 32 SpA / 32 Spe" -> { hp: 2, spa: 32, spe: 32 }
    const _EVS_KEY = { HP: 'hp', Atk: 'atk', Def: 'def', SpA: 'spa', SpD: 'spd', Spe: 'spe' };

    function parseEvs(evs) {
        const out = {};
        String(evs || '').split('/').forEach(part => {
            const m = part.trim().match(/^(\d+)\s+(\S+)$/);
            if (m && _EVS_KEY[m[2]]) out[_EVS_KEY[m[2]]] = parseInt(m[1], 10);
        });
        return out;
    }

    function spreadRow(s) {
        const vals = parseEvs(s.evs);
        const de = uiLang() === 'de';
        const cells = _FINAL_ORDER.map(([k, dlab, elab]) => {
            const v = vals[k] || 0;
            return `<span class="sqp-ev${v ? '' : ' is-zero'}">
                    <b>${v}</b><small>${escapeHtml(de ? dlab : elab)}</small>
                </span>`;
        }).join('');
        const pct = s.pct != null ? escapeHtml(fmtPct(s.pct)) : '';
        const width = s.pct != null ? Math.max(2, Math.min(100, s.pct)) : 0;
        return `<div class="sqp-d-row sqp-d-evrow">
                <div class="sqp-d-bar" style="width:${width}%"></div>
                <span class="sqp-evs">${cells}</span>
                <span class="sqp-d-pct">${pct}</span>
            </div>`;
    }

    function evsDisplay(evs) {
        const de = uiLang() === 'de';
        return String(evs || '').split('/').map(part => {
            const m = part.trim().match(/^(\d+)\s+(\S+)$/);
            if (!m) return part.trim();
            const lab = de ? (_STAT_LABEL_DE[m[2]] || m[2]) : m[2];
            return `${m[1]} ${lab}`;
        }).join(' / ');
    }
    // hp/atk/… → [DE label, EN label], in display order.
    const _FINAL_ORDER = [['hp', 'KP', 'HP'], ['atk', 'Ang', 'Atk'], ['def', 'Vert', 'Def'],
        ['spa', 'SpAng', 'SpA'], ['spd', 'SpVert', 'SpD'], ['spe', 'Init', 'Spe']];
    function finalStatsDisplay(final) {
        if (!final) return '';
        const de = uiLang() === 'de';
        return _FINAL_ORDER
            .filter(([k]) => final[k] != null)
            .map(([k, d, e]) => `${de ? d : e} ${final[k]}`)
            .join(' · ');
    }
    // Localized percentage (German uses a comma): 53.9 → "53,9 %".
    function fmtPct(p) {
        if (p == null) return '';
        const s = uiLang() === 'de' ? String(p).replace('.', ',') : String(p);
        return `${s} %`;
    }
    // Provenance suffix: in-game ladder usage vs. the legacy top-team sample.
    function metaProvenance(m) {
        const l = t();
        if (m.source === 'ingame') {
            return `<span class="sqp-meta-src">${escapeHtml(l.metaIngame)}</span>`;
        }
        if (m.n != null && m.total != null) {
            return `<span class="sqp-meta-n">${escapeHtml(l.metaFrom(m.n, m.total))}</span>`;
        }
        return '';
    }
    // Shared "Meist genutzt" inner row: SP spread (+%) · nature (+%) · source.
    // `withFx` adds the nature's ↑/↓ effect (used in the expanded detail).
    function metaUsageInner(m, withFx) {
        const l = t();
        const nat = m.nature
            ? (withFx ? natureWithFx(m.nature)
                      : (uiLang() === 'de' ? (_NATURE_DE[m.nature] || m.nature) : m.nature))
            : '';
        const evsPct = m.evsPct != null ? ` <span class="sqp-meta-pct">(${escapeHtml(fmtPct(m.evsPct))})</span>` : '';
        const natPct = m.naturePct != null ? ` <span class="sqp-meta-pct">(${escapeHtml(fmtPct(m.naturePct))})</span>` : '';
        return `<span class="sqp-meta-tag">${escapeHtml(l.metaTitle)}</span>
            <b class="sqp-meta-evs">${escapeHtml(evsDisplay(m.evs))}</b>${evsPct}
            ${nat ? `· <span class="sqp-meta-nat">${escapeHtml(nat)}${natPct}</span>` : ''}
            ${metaProvenance(m)}`;
    }
    function metaLineHtml(e) {
        const m = e.meta;
        if (!m || !m.evs) return '';
        const l = t();
        const finalLine = m.final
            ? `<div class="sqp-meta-row sqp-meta-final"><span class="sqp-meta-tag">${escapeHtml(l.metaStats)}</span> <b>${escapeHtml(finalStatsDisplay(m.final))}</b></div>`
            : '';
        return `
            <div class="sqp-meta">
                <div class="sqp-meta-row">${metaUsageInner(m, false)}</div>
                ${finalLine}
            </div>`;
    }

    // Absolute base stats (the species' intrinsic values, not Lv.50).
    function baseStatsDisplay(e) {
        const de = uiLang() === 'de';
        return _FINAL_ORDER
            .filter(([k]) => e[k] && e[k].base != null)
            .map(([k, d, en]) => `${de ? d : en} ${e[k].base}`)
            .join(' · ');
    }
    // Expanded detail row: absolute base stats (always) + the most-used SP
    // spread from real teams (when known). The per-stat final values now live
    // in the table cells' "(…)" brackets, so they're not repeated here.
    function detailHtml(e) {
        const l = t();
        const baseLine = `<div class="sqp-meta-row sqp-meta-base">
                <span class="sqp-meta-tag">${escapeHtml(l.baseStatsLabel)}</span>
                <b>${escapeHtml(baseStatsDisplay(e))}</b>
            </div>`;
        const m = e.meta;
        const metaRow = (m && m.evs)
            ? `<div class="sqp-meta-row">${metaUsageInner(m, true)}</div>`
            : '';
        return `<div class="sqp-meta">${baseLine}${metaRow}</div>`;
    }

    // ── Detail overlay (full in-game analysis for one Pokémon) ─────────
    // Champions Lv.50 stat formula (IV fixed 31): HP = base+SP+75,
    // Stat = floor((base+SP+20) × nature-alignment). Mirrors the Python
    // build so the toggled format's "used" values are computed live.
    function computeFinal(e, natureName, points) {
        const fx = _NATURE_FX[natureName] || [];
        const up = fx[0], down = fx[1];
        const out = {};
        STAT_KEYS.forEach(k => {
            const base = (e[k] && e[k].base) || 0;
            const sp = (points && points[k]) || 0;
            if (k === 'hp') out.hp = base + sp + 75;
            else {
                const align = k === up ? 1.1 : k === down ? 0.9 : 1.0;
                out[k] = Math.floor((base + sp + 20) * align);
            }
        });
        return out;
    }

    function usageRecFor(e) {
        const slug = e && e.meta && e.meta.slug;
        return (slug && _usage && _usage[slug]) || null;
    }

    // A horizontal percentage bar + label, used for every usage list row.
    // `nameHtml` is trusted, pre-escaped markup (build it with nmHtml/escapeHtml).
    // `approx` marks the derived #1-item % (the source omits it; we compute it
    // as 100 − Σ of the other items). It renders identically to every other
    // row — same blue/bold, no "≈" — and keeps only an invisible hover tooltip
    // noting it's computed, so the table stays visually consistent.
    /* ── "Effektiv gegen Typ X" ────────────────────────────────────────
     *
     * Am 09.09.2026 bestellt, nach dem Vorbild von Pokémon Showdown: Typ
     * waehlen, und die Attackenliste sagt je Attacke, wie sie gegen diesen
     * Typ wirkt.
     *
     * Drei Faelle, und alle drei stehen bewusst da:
     *   x0 / x1/2 / x1 / x2   die Attacke richtet typabhaengigen Schaden an
     *   Status                keine Wirkung ueber den Typ — NICHT als x1
     *                         anzeigen, das waere eine falsche Auskunft
     *   Typ unbekannt         die Quelle fuehrt fuer diese Attacke keinen
     *                         Typ. Lieber sagen als raten.
     *
     * Stand 09.09.2026 trifft der dritte Fall auf keine einzige genutzte
     * Attacke mehr zu (gemessen: 0 von 391). Vorher waren es 6 — Barb
     * Barrage, Make It Rain, No Retreat, Rage Fist, Spirit Break,
     * Topsy-Turvy. Ursache war nicht die Anzeige, sondern der Bauer:
     * scripts/build_champions_resources.py hat nur Attacken mit
     * inChampions=true uebernommen, und dieser Schalter steht im
     * Quelldatensatz bei diesen sechs falsch. Der Bauer traegt sie jetzt
     * aus den Nutzungsdaten nach. Der Zweig bleibt trotzdem stehen: faellt
     * der Schalter beim naechsten Quell-Update erneut um, soll die Seite
     * wieder "Typ unbekannt" sagen statt zu raten.
     */
    function istStatusAttacke(en) {
        const r = _res_move(en);
        // Die Quelle schreibt "Status", nicht "status" — beim ersten Bauen
        // am 09.09.2026 hat der Kleinbuchstabenvergleich alle 174
        // Statusattacken durchgelassen, und sie waeren als "x1" erschienen.
        return !!(r && String(r.damage_class || '').toLowerCase() === 'status');
    }
    function _res_move(en) {
        if (!_moveRoh) return null;
        return _moveRoh.get(en) || null;
    }
    function wirksamkeit(moveEn, gegenTyp) {
        if (!gegenTyp) return null;
        if (istStatusAttacke(moveEn)) return { art: 'status' };
        const typ = _moveTyp && _moveTyp.get(moveEn);
        if (!typ) return { art: 'unbekannt' };
        const tab = _TYPE_FX[typ] || {};
        const m = (tab[gegenTyp] == null) ? 1 : tab[gegenTyp];
        return { art: 'wert', typ, m };
    }
    function wirksamkeitHtml(moveEn) {
        const w = wirksamkeit(moveEn, _gegenTyp);
        if (!w) return '';
        const l = t();
        if (w.art === 'status') {
            return `<span class="sqp-fx is-status" title="${escapeHtml(l.statusAttackeHint)}">${escapeHtml(l.statusAttacke)}</span>`;
        }
        if (w.art === 'unbekannt') {
            return `<span class="sqp-fx is-unklar" title="${escapeHtml(l.typUnbekanntHint)}">${escapeHtml(l.typUnbekannt)}</span>`;
        }
        const k = w.m === 0 ? 'null' : w.m > 1 ? 'stark' : w.m < 1 ? 'schwach' : 'neutral';
        return `<span class="sqp-fx is-${k}">${escapeHtml(multLabel(w.m))}</span>`;
    }

    function gegenTypWaehlerHtml() {
        const l = t();
        const opts = [`<option value="">${escapeHtml(l.gegenTypAus)}</option>`]
            .concat(TYPES_EN.map(ty =>
                `<option value="${ty}"${_gegenTyp === ty ? ' selected' : ''}>${escapeHtml(uiLang() === 'de' ? deType(ty) : ty)}</option>`))
            .join('');
        return `<div class="sqp-gegentyp" title="${escapeHtml(l.gegenTypHint)}">
                <label class="sqp-gegentyp-lbl" for="sqpGegenTyp">${escapeHtml(l.gegenTypLabel)}</label>
                <select id="sqpGegenTyp" class="sqp-select">${opts}</select>
            </div>`;
    }

    /* UI-175: `info` = "move|Endure" bzw. "item|…" macht die Zeile antippbar;
       js/champions-info.js oeffnet dann die Kurzinfo an Ort und Stelle. */
    function infoAttr(info) {
        return info ? ` data-sq-info="${escapeHtml(info)}" role="button" tabindex="0"` : '';
    }
    function usageRow(nameHtml, pct, extra, approx, info) {
        const width = pct != null ? Math.max(2, Math.min(100, pct)) : 0;
        const pctTxt = pct != null ? escapeHtml(fmtPct(pct)) : '';
        const title = approx ? ` title="${escapeHtml(l_approxItem())}"` : '';
        return `<div class="sqp-d-row${info ? ' sqp-d-info' : ''}"${title}${infoAttr(info)}>
                <div class="sqp-d-bar" style="width:${width}%"></div>
                <span class="sqp-d-name">${nameHtml}${extra ? ` <span class="sqp-d-extra">${escapeHtml(extra)}</span>` : ''}</span>
                <span class="sqp-d-pct">${pctTxt}</span>
            </div>`;
    }
    // The source data is English-only. In the German UI, show the German name
    // beside the English one (so players on either language can follow).
    // kind ∈ 'moves' | 'items' | 'abilities' | 'pokemon' | 'nature'.
    function deName(en, kind) {
        if (!en) return null;
        if (kind === 'nature') return _NATURE_DE[en] || null;
        const map = _namesDe && _namesDe[kind];
        if (!map) return null;
        if (map[en]) return map[en];
        if (kind === 'pokemon') {                 // form fallbacks: "Basculegion Male"
            const base = en.replace(/\s+(Male|Female)$/i, '').replace(/\s*\(.*\)\s*$/, '').trim();
            if (map[base]) return map[base];
        }
        return null;
    }
    // Derselbe Name als reiner Text — fuer Saetze, die als Ganzes
    // maskiert werden. Bevorzugt die Sprache der Oberflaeche und faellt
    // auf Englisch zurueck, statt einen leeren Platzhalter zu zeigen.
    // Hat die Quelle gar keinen Namen geliefert ("Unknown Item 542"),
    // steht hier die Luecke statt eines Pseudonamens. Die Regel dazu
    // steht EINMAL in js/champions-namen.js; hier wird sie nur gefragt.
    function unbenannt(en) {
        return !!(window.ChampionsNamen && window.ChampionsNamen.istUnbenannt
            && window.ChampionsNamen.istUnbenannt(en));
    }
    // Ohne Auszeichnung (Titel, Vorlesetexte, Auswahlfelder): dieselbe
    // Zweisprachigkeit wie in nmHtml, nur als reiner Text — englisch
    // fuehrt, deutsch steht daneben. Zusammengesetzt in
    // js/champions-namen.js, damit es eine Form gibt und nicht zwei.
    function nmText(en, kind) {
        if (!en) return '';
        if (unbenannt(en)) return window.ChampionsNamen.anzeige(en, kind);
        const de = uiLang() === 'de' ? deName(en, kind) : null;
        if (window.ChampionsNamen && typeof window.ChampionsNamen.beide === 'function') {
            return window.ChampionsNamen.beide(en, de);
        }
        return de || en;
    }
    function nmHtml(en, kind) {
        // Einsprachig: der Platzhalter ist kein Name, also steht daneben
        // auch keine Uebersetzung.
        if (unbenannt(en)) return escapeHtml(window.ChampionsNamen.anzeige(en, kind));
        const de = uiLang() === 'de' ? deName(en, kind) : null;
        return de && de !== en
            ? `${escapeHtml(en)}<span class="sqp-d-de">${escapeHtml(de)}</span>`
            : escapeHtml(en);
    }
    // What an ability does, in the current UI language.
    function abilityFxText(en) {
        const m = _namesDe && _namesDe.abilityFx && _namesDe.abilityFx[en];
        if (!m) return '';
        return (uiLang() === 'de' ? m.de : m.en) || m.de || m.en || '';
    }
    // Ability row: bilingual name + % on top, effect description below.
    function abilityRow(a) {
        const width = a.pct != null ? Math.max(2, Math.min(100, a.pct)) : 0;
        const pctTxt = a.pct != null ? escapeHtml(fmtPct(a.pct)) : '';
        const fx = abilityFxText(a.name);
        return `<div class="sqp-d-row sqp-d-ability sqp-d-info"${infoAttr('ability|' + a.name)}>
                <div class="sqp-d-bar" style="width:${width}%"></div>
                <div class="sqp-d-ab-top">
                    <span class="sqp-d-name">${nmHtml(a.name, 'abilities')}</span>
                    <span class="sqp-d-pct">${pctTxt}</span>
                </div>
                ${fx ? `<div class="sqp-d-ab-fx">${escapeHtml(fx)}</div>` : ''}
            </div>`;
    }
    function l_approxItem() {
        return uiLang() === 'de'
            ? 'Geschätzt: die Quelle liefert den Wert des meistgenutzten Items nicht — berechnet aus 100 % minus der übrigen Items.'
            : 'Estimated: the source omits the top item\'s share — computed as 100% minus the other items.';
    }

    // The reference names what a list leaves out ("+3 under 1%"). Without
    // it a six-row list looks complete when it is a sixth of the truth.
    function belowCut(list, shown) {
        const total = (list || []).length;
        const hidden = total - shown;
        if (hidden <= 0) return '';
        return uiLang() === 'de'
            ? `+${hidden} unter 1 %` : `+${hidden} under 1%`;
    }

    function usageSection(title, rows, hint, accent) {
        if (!rows) return '';
        const hintHtml = hint ? `<span class="sqp-d-sec-hint">${escapeHtml(hint)}</span>` : '';
        return `<div class="sqp-d-sec sqp-d-sec--${accent || 'default'}">
                <h4 class="sqp-d-sec-title">${escapeHtml(title)}${hintHtml}</h4>
                ${rows}
            </div>`;
    }

    // Final stats of the most-used build for a format, or null when that
    // format has no usage record. Always a FRESH object — usedFinalFor()
    // hands out e.meta.final by reference and caches it, so anything that
    // derives from it must not touch what it returns.
    function topBuildFinal(e, block) {
        if (!block) return null;
        const nat = (block.nature || [])[0];
        const sp = (block.stat_points || [])[0];
        return (nat && sp) ? computeFinal(e, nat.name, sp.points) : null;
    }

    // Speed tiers: the played Speed under the two modifiers the Champions
    // reference actually quantifies —
    //   data/champions_items_reference.json  Choice Scarf: "Initiative ×1,5"
    //   data/champions_moves_reference.json  Tailwind: "Verdoppelt die
    //                                        Initiative … für 4 Runden"
    // Deliberately NOT here:
    //   · the two combined. floor(floor(s×1.5)×2) and floor(s×3) disagree
    //     for every odd Speed — 140 of the 281 values between 20 and 300 —
    //     and nothing in the repo says which one Champions uses. A tier
    //     that is off by one is worse than no tier.
    //   · a "+1 stage" (Dragon Dance). It exists in champions_resources.json
    //     with verified:false and no stage→multiplier table anywhere, so
    //     ×1.5 would be a mainline guess.
    // Built from the played build, never from the 0-SP neutral value: a
    // Scarf number derived from a spread nobody runs is wrong, not roughly
    // right. No played build → no line.
    function speedTierRow(e, final) {
        const l = t();
        const spe = final && final.spe;
        if (!spe) return '';
        const tier = (mult) => Math.floor(spe * mult);
        const parts = [
            `<span class="sqp-st-item"><span class="sqp-st-lab">${escapeHtml(l.stPlain)}</span><b>${spe}</b></span>`,
            `<span class="sqp-st-item"><span class="sqp-st-lab">${escapeHtml(l.stScarf)}</span><b>${tier(1.5)}</b></span>`,
            `<span class="sqp-st-item"><span class="sqp-st-lab">${escapeHtml(l.stTailwind)}</span><b>${tier(2)}</b></span>`,
        ].join('');
        return `<div class="sqp-st">
                <span class="sqp-st-title">${escapeHtml(l.secSpeedTiers)}</span>
                ${parts}
                <small class="sqp-st-note">${escapeHtml(l.stNote)}</small>
            </div>`;
    }

    /* UI-174 (Hausi 04.12.2026): „bei Heerashai ändern sich die Statuswerte
       je nach Nigiragi-Form … ergänzen, welche Werte sich verändern“.
       Kommandant (Nigiragi im Maul): Ang, Vert, SpAng, SpVert, Init je +2
       Stufen (×2), Heerashai kann nicht mehr ausgewechselt werden. Auftischen
       hebt danach je Form einen Wert um eine weitere Stufe (+3 = ×2,5).
       Quellen: Serebii Champions-Dex Tatsugiri/Dondozo, gamewith/pokebase M-D
       (gelesen 04.12.2026). Gerechnet auf dem meistgenutzten Build. */
    const NIGIRAGI_FORMEN = [
        ['atk', 'Gebogene Form', 'Curly Form'],
        ['def', 'Hängende Form', 'Droopy Form'],
        ['spe', 'Gestreckte Form', 'Stretchy Form'],
    ];
    function stufenWert(wert, stufen) {
        return Math.floor(wert * (2 + stufen) / 2);
    }
    function nigiragiKasten(e, final) {
        if (!e || e.en !== 'Dondozo' || !final) return '';
        const de = uiLang() === 'de';
        const lab = Object.fromEntries(_FINAL_ORDER.map(([k, d, en]) => [k, de ? d : en]));
        const plus2 = ['atk', 'def', 'spa', 'spd', 'spe'].filter(k => final[k]).map(k =>
            `<span class="sqp-st-item"><span class="sqp-st-lab">${escapeHtml(lab[k])}</span>${final[k]} → <b>${stufenWert(final[k], 2)}</b></span>`).join('');
        const formen = NIGIRAGI_FORMEN.filter(([k]) => final[k]).map(([k, fde, fen]) =>
            `<span class="sqp-st-item"><span class="sqp-st-lab">${escapeHtml(de ? fde : fen)}</span>${escapeHtml(lab[k])} <b>${stufenWert(final[k], 3)}</b></span>`).join('');
        return `<div class="sqp-st sqp-nigiragi">
                <span class="sqp-st-title">${de ? 'Mit Nigiragi (Kommandant): +2 Stufen' : 'With Tatsugiri (Commander): +2 stages'}</span>
                ${plus2}
                <span class="sqp-st-title">${de ? 'Danach Auftischen, +1 Stufe je Form' : 'Then Order Up, +1 stage by form'}</span>
                ${formen}
                <small class="sqp-st-note">${de ? 'Heerashai kann nicht mehr ausgewechselt werden, solange Nigiragi im Maul sitzt.' : 'Dondozo can no longer switch out while Tatsugiri is inside.'}</small>
            </div>`;
    }

    // Stats table for the detail view: species base · Lv50 · used (top build
    // of the selected format) · range.
    function detailStatsTable(e, block) {
        const l = t();
        const final = topBuildFinal(e, block);
        const rows = _FINAL_ORDER.map(([k, d, en]) => {
            const s = e[k]; if (!s) return '';
            const lab = uiLang() === 'de' ? d : en;
            const used = final && final[k] != null ? final[k] : '';
            return `<tr>
                    <td class="sqp-d-st-lab">${escapeHtml(lab)}</td>
                    <td class="sqp-d-st-basebase">${s.base != null ? s.base : '—'}</td>
                    <td class="sqp-d-st-base">${s.lv50}</td>
                    <td class="sqp-d-st-used">${used !== '' ? escapeHtml(String(used)) : '—'}</td>
                    <td class="sqp-d-st-range">${s.min}–${s.max}</td>
                </tr>`;
        }).join('');
        return `<table class="sqp-d-stats">
                <thead><tr>
                    <th></th><th>${escapeHtml(l.colBaseTrue)}</th><th>${escapeHtml(l.colLv50)}</th>
                    <th>${escapeHtml(l.colUsed)}</th><th>${escapeHtml(l.colRange)}</th>
                </tr></thead>
                <tbody>${rows}</tbody>
            </table>`;
    }

    function detailUsageBlock(e, block) {
        const l = t();
        if (!block) return `<p class="sqp-d-none">${escapeHtml(l.noUsage)}</p>`;

        const natRows = (block.nature || []).map(n => {
            const fx = _NATURE_FX[n.name];
            const ex = fx ? `${_statLabel(fx[0])}↑ ${_statLabel(fx[1])}↓` : '';
            return usageRow(nmHtml(n.name, 'nature'), n.pct, ex);
        }).join('');

        // Stat points as six boxes rather than "2 HP / 32 SpA / 32 Spe":
        // the columns line up between rows, so two spreads can be compared
        // at a glance instead of read word by word.
        const spreadRows = (block.stat_points || [])
            .map(s => spreadRow(s)).join('');

        const moveRows = (block.move || []).map(m =>
            usageRow(nmHtml(m.name, 'moves') + wirksamkeitHtml(m.name), m.pct, null, false, 'move|' + m.name)).join('');
        const itemRows = (block.held_item || []).map(i => usageRow(nmHtml(i.name, 'items'), i.pct, null, i.derived, 'item|' + i.name)).join('');
        const abilRows = (block.ability || []).map(a => abilityRow(a)).join('');
        // Teammates have no percentage in-game — just a ranked list. Render
        // them as a clean numbered list (no empty %-column / bar).
        // A grid of sprites reads faster than a numbered list — you
        // recognise a teammate by its picture long before its name.
        const teamRows = (block.teammate || []).length
            ? `<div class="sqp-d-teamgrid">${(block.teammate || []).map((tm, i) => `
                <div class="sqp-d-teamcell" title="${escapeHtml(tm.name)}">
                    <span class="sqp-d-teamrank">${i + 1}</span>
                    ${spriteImg(tm.name, 'sqp-sprite--team')}
                    <span class="sqp-d-teamname">${nmHtml(tm.name, 'pokemon')}</span>
                </div>`).join('')}</div>`
            : '';

        return `
            <div class="sqp-d-grid">
                ${usageSection(l.secNature, natRows, belowCut(block.nature, (block.nature || []).filter(x => (x.pct == null || x.pct >= 1)).length))}
                ${usageSection(l.secSpread, spreadRows, belowCut(block.stat_points, (block.stat_points || []).filter(x => (x.pct == null || x.pct >= 1)).length))}
                ${gegenTypWaehlerHtml()}
                ${usageSection(l.secMoves, moveRows, belowCut(block.move, (block.move || []).filter(x => (x.pct == null || x.pct >= 1)).length))}
                ${usageSection(l.secItem, itemRows, belowCut(block.held_item, (block.held_item || []).filter(x => (x.pct == null || x.pct >= 1)).length))}
                ${usageSection(l.secAbility, abilRows, belowCut(block.ability, (block.ability || []).filter(x => (x.pct == null || x.pct >= 1)).length))}
                ${usageSection(l.secTeam, teamRows)}
            </div>`;
    }

    // For Mega forms: the fixed ability they get after evolving (the usage
    // section shows the PRE-mega base ability, so this is shown by the name).
    //
    // 16 der 75 Mega-Formen fuehren keine — es sind die Champions-eigenen
    // M-B-Formen, und keine der bis dahin benutzten Quellen nennt ihre
    // Faehigkeit (roster.json kennt sie nicht, championsbattledata hat
    // keine Seite dafuer, Smogon liefert nur Werte und Typen). Die Zeile
    // einfach wegzulassen las sich wie "hat keine besondere Faehigkeit" —
    // eine Aussage, fuer die wir keinen Beleg haben. Also wird die
    // Luecke benannt statt verschwiegen.
    //
    // NACHTRAG 31.08.2026: pokebase.app fuehrt die Werte doch. Vier der
    // 16 sind damit belegt und stehen jetzt normal in der Zeile (siehe
    // data/champions_mega_faehigkeiten.json). Die uebrigen zwoelf trugen
    // einen Vorschlag, der einzeln nicht traegt, weil derselbe Name auch
    // bei der Grundform steht; der Betreiber hat sie noch am selben Tag
    // bestaetigt.
    //
    // KORREKTUR 13.09.2026, beim Hinsehen nach dem Deploy gefunden: hier
    // stand „Vorschlag liegt vor, Bestaetigung steht aus". Das war am
    // 31.08. wahr und ist es seitdem nicht mehr. Heute sind die einzigen
    // drei Formen ohne Angabe — Mega Baxcalibur, Mega Golisopod, Mega
    // Salamence — solche, fuer die pokebase.app ueberhaupt KEINEN Wert
    // fuehrt. Es liegt also kein Vorschlag vor, und der Text behauptete
    // das Gegenteil. Alle Suiten waren dabei gruen: keine Zusicherung
    // hat je den Wortlaut gegen die Datenlage gehalten.
    //
    // Der neue Wortlaut sagt nur, was die Seite belegen kann — es gibt
    // keine belegte Angabe, und wo es klemmt, steht im Admin-Bereich
    // (#admin). Er bleibt in beiden Faellen wahr, ob ein Vorschlag
    // aussteht oder gar keiner existiert.
    //
    // Ein Vorschlag ist kein Beleg, und die Oberflaeche behauptet
    // nichts, was wir nicht belegen koennen.
    function megaAbilityBadge(en) {
        const l = t();
        if (!en) {
            return `<div class="sqp-d-megaab sqp-d-megaab--unknown">
                <div class="sqp-d-megaab-top">
                    <span class="sqp-d-megaab-lbl">${escapeHtml(l.megaAbility)}</span>
                    <span class="sqp-d-megaab-name">${escapeHtml(l.megaAbilityUnknown)}</span>
                </div>
            </div>`;
        }
        const fx = abilityFxText(en);
        return `<div class="sqp-d-megaab">
                <div class="sqp-d-megaab-top">
                    <span class="sqp-d-megaab-lbl">${escapeHtml(l.megaAbility)}</span>
                    <span class="sqp-d-megaab-name">${nmHtml(en, 'abilities')}</span>
                </div>
                ${fx ? `<div class="sqp-d-megaab-fx">${escapeHtml(fx)}</div>` : ''}
            </div>`;
    }

    // Mega-Formen haben keine eigenen Nutzungsdaten: gespielt wird die
    // Grundform mit dem Mega-Stein. Der Pokedex-Bauer uebernimmt deshalb
    // die Zahlen der Grundform — aber nur MIT Beleg, naemlich dem Anteil,
    // zu dem die Grundform genau diesen Stein haelt. Dieser Hinweis macht
    // den Beleg sichtbar; eine geerbte Zahl ohne ihn waere eine
    // Behauptung.
    function viaBaseNote(e) {
        const m = e && e.meta;
        if (!m || !m.viaBase || !m.viaStone) return '';
        const l = t();
        const basis = nmText(m.viaBase, 'pokemon');
        const stein = nmText(m.viaStone, 'items');
        const pct = (m.viaStonePct != null)
            ? String(m.viaStonePct).replace('.', uiLang() === 'de' ? ',' : '.')
            : '?';
        return `<p class="sqp-d-viabase">${escapeHtml(l.viaBase(basis, stein, pct))}</p>`;
    }

    function detailOverlayHtml(e) {
        const l = t();
        const lang = uiLang();
        const primary = lang === 'de' ? e.de : e.en;
        const secondary = lang === 'de' ? e.en : e.de;
        const dex = e.dex != null ? `#${e.dex}` : '';
        const megaAb = (e.form === 'Mega' || e.megaAbility)
            ? megaAbilityBadge(e.megaAbility || '') : '';
        const rec = usageRecFor(e);
        // Pick a format that exists for this Pokémon.
        let fmt = _detailFormat;
        if (rec && !rec[fmt]) fmt = rec.doubles ? 'doubles' : (rec.singles ? 'singles' : fmt);
        const block = rec ? rec[fmt] : null;

        const fmtBtn = (key, label) => {
            const has = rec && rec[key];
            const active = fmt === key;
            return `<button type="button" class="sqp-d-fmt${active ? ' is-active' : ''}"
                        data-fmt="${key}"${has ? '' : ' disabled'}>${escapeHtml(label)}</button>`;
        };


        return `
            <div class="sqp-d-card" role="dialog" aria-modal="true" aria-label="${escapeHtml(primary)}">
                <button type="button" class="sqp-d-close" aria-label="${escapeHtml(l.closeLabel)}">×</button>
                <div class="sqp-d-head">
                    ${spriteImg(e.en, 'sqp-sprite--hero')}
                    <div class="sqp-d-title">
                        <span class="sqp-d-name-main">${escapeHtml(primary)}</span>
                        <span class="sqp-d-name-sub">${escapeHtml(secondary)} · ${escapeHtml(dex)}</span>
                    </div>
                    <div class="sqp-d-types">${typeBadge(e.t1, e.t1de)} ${e.t2 ? typeBadge(e.t2, e.t2de) : ''}</div>
                </div>
                ${typeMatchupHtml(e)}
                ${megaAb}
                <div class="sqp-d-searchwrap">
                    <input type="search" class="sqp-d-search" placeholder="${escapeHtml(l.detailSearchPh)}"
                           autocomplete="off" spellcheck="false" aria-label="${escapeHtml(l.detailSearchPh)}">
                    <div class="sqp-d-results" hidden></div>
                </div>
                <div class="sqp-d-fmts">
                    ${fmtBtn('doubles', l.fmtDoubles)}
                    ${fmtBtn('singles', l.fmtSingles)}
                </div>
                <div class="sqp-d-sec">
                    <h4 class="sqp-d-sec-title">${escapeHtml(l.secStats)}</h4>
                    ${detailStatsTable(e, block)}
                    ${speedTierRow(e, topBuildFinal(e, block))}
                    ${nigiragiKasten(e, topBuildFinal(e, block))}
                </div>
                ${viaBaseNote(e)}
                ${herkunftHtml(e)}
                ${teamErfolgKasten(e)}
                ${detailUsageBlock(e, block)}
                <p class="sqp-attr">${escapeHtml(l.attribution)}</p>
            </div>`;
    }

    /* FE-87 (14.12.2026): Siegquote der Turnierteams mit dieser Art,
       aus data/champions_team_erfolg.json. Ohne Datei bleibt der Kasten
       weg — es wird nichts geschaetzt. */
    function teamErfolgKasten(e) {
        const TE = window.ChampionsTeamerfolg;
        if (!TE) return '';
        return TE.pokedexKastenHtml(e, { esc: escapeHtml, lang: uiLang() });
    }

    function ensureOverlayEl() {
        let ov = document.getElementById('sqpDetailOverlay');
        if (!ov) {
            ov = document.createElement('div');
            ov.id = 'sqpDetailOverlay';
            ov.className = 'sqp-d-overlay';
            ov.hidden = true;
            document.body.appendChild(ov);
            ov.addEventListener('click', (ev) => {
                if (ev.target === ov || ev.target.closest('.sqp-d-close')) closeDetail();
            });
            document.addEventListener('keydown', (ev) => {
                if (ev.key === 'Escape' && !ov.hidden) closeDetail();
            });
        }
        return ov;
    }

    function renderDetailOverlay() {
        if (!_detailEntry) return;
        const ov = ensureOverlayEl();
        ov.innerHTML = detailOverlayHtml(_detailEntry);
        ov.hidden = false;
        document.body.classList.add('sqp-d-open');
        // Die Klasse allein haelt die Seite NICHT an — `html` traegt ein
        // eigenes overflow, also erreicht `body { overflow: hidden }` den
        // Viewport nicht. Siehe js/hintergrund-sperre.js.
        if (window.HintergrundSperre) window.HintergrundSperre.sperren('pokedex-detail');
        wireDetailEvents(ov);
    }

    function wireDetailEvents(ov) {
        const gt = ov.querySelector('#sqpGegenTyp');
        if (gt) gt.addEventListener('change', () => {
            _gegenTyp = gt.value;
            renderDetailOverlay();
            // Nach dem Neuzeichnen liegt der Fokus sonst am Seitenanfang;
            // wer gerade Typen durchprobiert, will im Waehler bleiben.
            const n = document.getElementById('sqpGegenTyp');
            if (n) n.focus();
        });
        ov.querySelectorAll('.sqp-d-fmt').forEach(btn => {
            if (btn.disabled) return;
            btn.addEventListener('click', () => {
                _detailFormat = btn.getAttribute('data-fmt');
                renderDetailOverlay();
            });
        });
        const search = ov.querySelector('.sqp-d-search');
        const results = ov.querySelector('.sqp-d-results');
        if (search && results) {
            search.addEventListener('input', () => {
                const q = norm(search.value).trim();
                if (!q) { results.hidden = true; results.innerHTML = ''; return; }
                const hits = (_entries || []).filter(en => matches(en, q)).slice(0, 12);
                results.innerHTML = hits.map((en, i) => {
                    const nm = uiLang() === 'de' ? en.de : en.en;
                    const sub = uiLang() === 'de' ? en.en : en.de;
                    return `<button type="button" class="sqp-d-hit" data-hit="${_entries.indexOf(en)}">
                            <b>${escapeHtml(nm)}</b> <span>${escapeHtml(sub)}</span>
                        </button>`;
                }).join('') || `<div class="sqp-d-nohit">—</div>`;
                results.hidden = false;
                results.querySelectorAll('.sqp-d-hit').forEach(b => {
                    b.addEventListener('click', () => {
                        const idx = parseInt(b.getAttribute('data-hit'), 10);
                        const en = _entries[idx];
                        if (en) { _detailEntry = en; renderDetailOverlay(); }
                    });
                });
            });
        }
    }

    function openDetail(e) {
        if (!e) return;
        _detailEntry = e;
        _detailFormat = 'doubles';
        Promise.all([loadUsage(), loadNamesDe(),
            window.ChampionsTeamerfolg ? window.ChampionsTeamerfolg.laden() : null]).then(renderDetailOverlay);
    }

    function closeDetail() {
        const ov = document.getElementById('sqpDetailOverlay');
        if (ov) ov.hidden = true;
        document.body.classList.remove('sqp-d-open');
        if (window.HintergrundSperre) window.HintergrundSperre.freigeben('pokedex-detail');
        _detailEntry = null;
    }

    function render() {
        const host = document.getElementById('sideQuestPokedexHost');
        if (!host) return;
        const l = t();
        if (!_entries) { host.innerHTML = `<p class="sqp-status">${escapeHtml(l.loading)}</p>`; return; }
        if (_entries.length === 0) { host.innerHTML = `<p class="sqp-status">${escapeHtml(l.error)}</p>`; return; }

        const results = currentResults();
        host.innerHTML = `
            <div class="sqp">
                <p class="sqp-intro">${escapeHtml(l.intro)}</p>
                ${(() => {
                    const fehlt = OHNE_EINTRAG();
                    return fehlt.length
                        ? `<p class="sqp-luecke">${escapeHtml(l.luecke(fehlt.length))}</p>`
                        : '';
                })()}
                <input id="sqpSearch" class="sqp-search" type="search"
                       placeholder="${escapeHtml(l.searchPh)}" value="${escapeHtml(_query)}"
                       autocomplete="off" spellcheck="false" aria-label="${escapeHtml(l.tab)}">
                ${controlsHtml()}
                <p class="sqp-count">${escapeHtml(l.count(results.length))}</p>
                ${_ansicht === 'raster' ? rasterHtml(results) : tableHtml(results)}
                <p class="sqp-note">${legendHtml()}</p>
                <p class="sqp-attr">${escapeHtml(l.attribution)}</p>
            </div>`;
        wireEvents(host);
    }

    // Repaint only the count + table so the search box keeps focus.
    function rerenderTableOnly() {
        const host = document.getElementById('sideQuestPokedexHost');
        if (!host) return;
        const l = t();
        const results = currentResults();
        const countEl = host.querySelector('.sqp-count');
        if (countEl) countEl.textContent = l.count(results.length);
        /* Im Raster gibt es keine .sqp-table-wrap.
         *
         * GEMESSEN am 09.09.2026 auf der Live-Seite: die Suche nach
         * "Vulnona" liess alle 292 Kacheln stehen. Diese Zeile fand ihren
         * Behaelter nicht und tat deshalb gar nichts — der Zaehler oben
         * zaehlte richtig, die Liste darunter nicht. Ein Filter, der
         * aussieht, als haette er nicht getroffen, ist schlimmer als
         * einer, der fehlt. */
        const wrap = host.querySelector('.sqp-raster')
                  || host.querySelector('.sqp-table-wrap')
                  || host.querySelector('.sqp-status');
        if (wrap) wrap.outerHTML = (_ansicht === 'raster') ? rasterHtml(results) : tableHtml(results);
        wireRaster(host);
        wireSortHeaders(host);
        wireRows(host);
    }

    // Tap a Pokémon row → open the full in-game detail overlay.
    function wireRows(host) {
        const table = host.querySelector('.sqp-table');
        if (!table || table._sqpRowsWired) return;
        table._sqpRowsWired = true;
        const open = (row) => {
            if (!row) return;
            const idx = parseInt(row.getAttribute('data-row'), 10);
            const e = _lastResults[idx];
            if (e) openDetail(e);
        };
        table.addEventListener('click', (ev) => {
            if (ev.target.closest('.sqp-sortable')) return;   // header sort handles itself
            open(ev.target.closest('.sqp-row'));
        });
        table.addEventListener('keydown', (ev) => {
            if (ev.key === 'Enter' || ev.key === ' ') {
                const row = ev.target.closest('.sqp-row');
                if (row) { ev.preventDefault(); open(row); }
            }
        });
    }

    function setSort(key, dir) {
        if (_sortKey === key && dir == null) { _sortDir = -_sortDir; }     // toggle
        else { _sortKey = key; _sortDir = dir != null ? dir : (key === 'name' ? 1 : -1); }
    }

    function wireSortHeaders(host) {
        host.querySelectorAll('.sqp-sortable').forEach(th => {
            if (th._sqpWired) return;
            th._sqpWired = true;
            const go = () => { setSort(th.getAttribute('data-sqp-sort'), null); render(); };
            th.addEventListener('click', go);
            th.addEventListener('keydown', (e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); go(); } });
        });
    }

    /* Ansicht, Shiny-Filter, Stern und Kachelklick.
     *
     * Eigene Funktion, weil ZWEI Stellen neu zeichnen: render()
     * baut den ganzen Wirt neu, rerenderTableOnly() nur Zaehler und
     * Liste. Stand das hier nur an einer der beiden, war die Haelfte
     * der Knoepfe tot — genau so ist es am 09.09.2026 beim ersten
     * Bauen passiert: der Einschub landete in rerenderTableOnly(),
     * das beim ersten Zeichnen gar nicht laeuft. Ergebnis: 292
     * Kacheln, 292 Sterne, kein einziger reagierte. */
    function wireRaster(host) {
        host.querySelectorAll('.sqp-ansicht-btn').forEach(btn => {
            btn.addEventListener('click', () => {
                const v = btn.getAttribute('data-sqp-ansicht');
                if (v === _ansicht) return;
                _ansicht = v;
                render();
            });
        });
        host.querySelectorAll('[data-sqp-shiny]').forEach(btn => {
            btn.addEventListener('click', () => {
                const wunsch = btn.getAttribute('data-sqp-shiny');
                // Nochmal auf denselben Knopf: zurueck auf "alle".
                _shinyFilter = (_shinyFilter === wunsch) ? 'alle' : wunsch;
                render();
            });
        });

        /* Der Stern sitzt NEBEN der Kachel, nicht darin — ein Knopf im Knopf
         * ist ungueltiges HTML und faengt den Klick der Kachel mit ab. Beides
         * liegt deshalb in einer Huelle, und der Stern stoppt die Weitergabe,
         * damit ein Klick auf ihn nicht zusaetzlich das Detail oeffnet. */
        host.querySelectorAll('.sqp-stern').forEach(btn => {
            btn.addEventListener('click', (ev) => {
                ev.preventDefault();
                ev.stopPropagation();
                if (!window.ChampionsShiny) return;
                /* EIN STERN GILT FUER MEHRERE KACHELN.
                 *
                 * Seit dem 15.09.2026 faellt eine Mega-Form mit ihrer
                 * Grundform zusammen — der Betreiber: "sobald ich eine Form
                 * markiere soll das automatisch fuer alle gelten, da es ja
                 * das gleiche Pokemon ist". Tandrak und Tandrak (Mega)
                 * teilen sich also EINEN Schluessel und muessen beide
                 * umspringen; nur den geklickten Stern zu aendern, hiesse
                 * dass die Nachbarkachel bis zum naechsten Neuaufbau das
                 * Gegenteil behauptet.
                 *
                 * Der Schluessel steht fertig am Knopf und wird NICHT aus
                 * dex und form neu gebaut: eine Regionalform traegt ihren
                 * Namen darin, und der laesst sich aus zwei Bruchstuecken
                 * nicht zurueckrechnen. */
                const k = String(btn.getAttribute('data-sqp-stern') || '');
                const an = window.ChampionsShiny.umschaltenSchluessel(k);
                const titel = an ? t().sternAn : t().sternAus;
                host.querySelectorAll('.sqp-stern').forEach(b => {
                    if (b.getAttribute('data-sqp-stern') !== k) return;
                    b.classList.toggle('is-an', an);
                    b.setAttribute('aria-pressed', an ? 'true' : 'false');
                    b.title = titel;
                });
                /* BEIDE Zahlen nachziehen, nicht nur die erste.
                 *
                 * Hier stand `host.querySelector('.sqp-shinyfilter b')` —
                 * das traf ab dem zweiten Knopf nur noch den ersten. Seit
                 * dem 15.09.2026 gibt es zwei, und "noch offen" blieb
                 * stehen: gemessen zeigte er 306, waehrend drei Marken
                 * gesetzt waren und 303 richtig gewesen waeren. Erst der
                 * naechste Neuaufbau holte es nach.
                 *
                 * Die Zahl neben einem Filter ist eine AUSSAGE ueber den
                 * Bestand; eine, die dem Bestand hinterherlaeuft, ist
                 * schlechter als keine. */
                const meineZ = host.querySelector('[data-sqp-shiny="meine"] b');
                if (meineZ && _entries) {
                    meineZ.textContent = String(
                        _entries.filter(x => window.ChampionsShiny.hat(x)).length);
                }
                const offenZ = host.querySelector('[data-sqp-shiny="offen"] b');
                if (offenZ && _entries) {
                    offenZ.textContent = String(
                        _entries.filter(x => !window.ChampionsShiny.hat(x)).length);
                }
                // Im Shiny-Filter verschwindet ein abgewaehlter Eintrag sofort.
                if (_shinyFilter !== 'alle') render();
            });
        });
        host.querySelectorAll('.sqp-kachel').forEach(btn => {
            btn.addEventListener('click', () => {
                const en = btn.getAttribute('data-sqp-open');
                const e = (_entries || []).find(x => x.en === en);
                if (e) openDetail(e);
            });
        });
    }

    function wireEvents(host) {
        const search = host.querySelector('#sqpSearch');
        if (search) search.addEventListener('input', () => { _query = search.value; rerenderTableOnly(); });
        host.querySelectorAll('.sqp-preset').forEach(btn => {
            btn.addEventListener('click', () => {
                const key = btn.getAttribute('data-sqp-preset');
                const dir = parseInt(btn.getAttribute('data-sqp-dir'), 10) || -1;
                setSort(key, dir);
                render();
            });
        });
        const typeSel = host.querySelector('#sqpType');
        if (typeSel) typeSel.addEventListener('change', () => { _typeFilter = typeSel.value; render(); });
        const formSel = host.querySelector('#sqpForm');
        if (formSel) formSel.addEventListener('change', () => { _formFilter = formSel.value; render(); });
        host.querySelectorAll('.sqp-fmt-btn').forEach(btn => {
            btn.addEventListener('click', () => {
                const fmt = btn.getAttribute('data-tfmt');
                if (fmt === _tableFormat) return;
                _tableFormat = fmt;
                // Singles needs the usage record loaded to recompute the
                // "used" values; Doubles uses the build's precomputed values.
                if (fmt === 'singles' && !_usage) loadUsage().then(render);
                else render();
            });
        });
        wireRaster(host);
        wireSortHeaders(host);
        wireRows(host);
    }

    // Called by the sub-tab controller when the Pokédex view is shown.
    function activate() {
        // Sterne aus dem Nutzerdokument vereinigen, sobald jemand angemeldet
        // ist — fail-soft, der lokale Stand steht ohnehin schon.
        if (window.ChampionsShiny && window.ChampionsShiny.ausWolkeLaden) {
            window.ChampionsShiny.ausWolkeLaden().catch(() => {});
        }
        if (!_activated) {
            _activated = true;
            render();                  // loading state
            // Herkunft und Team-Auftritte gehoeren zum ersten Bild: nach
            // Nutzung sortieren geht sonst ins Leere, und das Raster zeigt
            // eine Rangzeile, die es noch nicht gibt.
            Promise.all([loadData(), loadHerkunft()]).then(render);
        } else {
            render();
        }
    }

    // ── "Kampfdaten" view: a direct search → detail overlay, so you can jump
    // straight to a Pokémon's battle data without scrolling the table. ──
    // Der Reiter "Kampfdaten" ist am 29.08.2026 entfernt worden.
    //
    // Er war eine zweite Suchliste ueber denselben Datensatz und
    // oeffnete beim Klick dasselbe Modal wie der Pokemon-Reiter —
    // identische Ueberschrift, identische Werte, identische Quelle.
    // Zwei Wege zum selben Bildschirm sind kein Merkmal, sondern eine
    // Frage, die der Nutzer sich stellen muss ("was ist der
    // Unterschied?"), ohne dass es eine Antwort gibt.
    //
    // Die Kampfdaten selbst sind nicht weg: sie stehen im Modal des
    // Pokemon-Reiters, wo sie immer standen.

    document.addEventListener('languageChanged', () => {
        const host = document.getElementById('sideQuestPokedexHost');
        if (_activated && host && !host.hidden) render();
    });

    // Shared with the usage view — one slug rule for the whole Champions
    // area, so a form that resolves in one list resolves in the other.
    window.championsSprite = { slug: spriteSlug, img: spriteImg,
                               ersatz: spriteErsatz, grundform: grundformSlug };

    window.sideQuestPokedex = { activate, render, loadData };
})();
