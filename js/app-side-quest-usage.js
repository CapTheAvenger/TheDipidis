// app-side-quest-usage.js — the Champions usage breakdown.
//
// data/champions_usage.json has held the six blocks Silph Scope builds its
// usage page from — move, held_item, ability, nature, stat_points,
// teammate — for 353 Pokémon in three formats, and until now nothing
// rendered them. Two modules read the file (the builder for its teammate
// graph, the Pokédex for final stats); the breakdown itself was the
// largest unused dataset in the repo.
//
// Three columns: type filter, ranking, the six panels. Everything is
// scoped under .sq-console, NOT #side-quest — the four existing subtabs
// still assume a light background, and darkening their container before
// they are converted would break them. The scope moves up once they are.
(function () {
    'use strict';

    const USAGE_URL = 'champions_usage.json';
    const DEX_URL = 'champions_pokedex.json';
    const TEAMS_URL = 'champions_replica_teams.json';

    // How many rows a panel shows before the tail is summarised. The rest
    // is not hidden — the count goes in the section label, the way the
    // reference does it.
    const TOP_N = 8;

    let _usage = null;        // slug -> record
    let _usageMeta = null;    // _meta aus champions_usage.json (u. a. scraped_at)
    let _teams = null;        // ranking [{ name, count, slug, t1, t2 }]
    let _typeOf = null;       // display name -> [type1, type2]
    let _loading = null;
    let _format = 'doubles';
    let _type = '';
    let _selected = null;
    let _activated = false;

    function uiLang() {
        return (typeof window.getLang === 'function' && window.getLang() === 'de') ? 'de' : 'en';
    }
    function de() { return uiLang() === 'de'; }

    function esc(s) {
        return String(s == null ? '' : s)
            .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
            .replace(/"/g, '&quot;').replace(/'/g, '&#39;');
    }

    function pct(n) {
        if (n == null) return '';
        const s = Number(n).toFixed(1);
        return (de() ? s.replace('.', ',') : s) + ' %';
    }

    // Both languages in one block, like the sibling Pokédex module —
    // easier to keep in step than ternaries scattered through the render
    // functions.
    const LABELS = {
        de: {
            brand: 'Nutzung', pokemonCount: 'Pokémon', doubles: 'Doppel', singles: 'Einzel',
            type: 'Typ', all: 'Alle', appearances: 'Team-Auftritte',
            moves: 'Attacken', item: 'Item', ability: 'Fähigkeit', nature: 'Wesen',
            spread: 'Statuswertpunkte', mates: 'Teampartner',
            noShare: 'ohne Anteilswerte', more: (n) => `+${n} weitere`,
            // Was der Doppel/Einzel-Umschalter tut — und was nicht.
            formatWirkung: 'Doppel/Einzel wechselt die Nutzungsdaten rechts. Die Rangliste '
                + 'bleibt gleich: die Replika-Teams sind Doppelkampf-Teams, eine Einzel-Rangliste '
                + 'gibt die Datei nicht her.',
            formatRangliste: 'Rangliste aus Doppelkampf-Teams',
            summeUeber: (v) => `Quelle summiert auf ${v} % — mehr als eins geht nicht`,
            summeUnter: (v) => `Quelle deckt nur ${v} % ab`,
            loading: 'Lade Nutzungsdaten …',
            noType: 'Kein Pokémon mit diesem Typ.',
            noUsage: 'Für dieses Pokémon liegen in diesem Format keine Nutzungsdaten vor.',
            // champions_usage.json trägt kein Datumsfeld — 'Current' würde
            // Frische suggerieren, die nicht belegbar ist. Deshalb explizit
            // Quelle + 'Stand unbekannt' (Audit 2, F03).
            sourceNote: 'Quelle: championsbattledata.com · Stand unbekannt',
            sourceStand: (d) => `Quelle: championsbattledata.com · Stand ${d}`,
            sourceAlt: (t) => `seit ${t} Tagen unveraendert`,
            evs: ['KP', 'ANG', 'VER', 'SPA', 'SPV', 'INI'],
        },
        en: {
            brand: 'Usage', pokemonCount: 'Pokémon', doubles: 'Doubles', singles: 'Singles',
            type: 'Type', all: 'All', appearances: 'Team appearances',
            moves: 'Moves', item: 'Held item', ability: 'Ability', nature: 'Nature',
            spread: 'Stat points', mates: 'Teammates',
            noShare: 'no share values', more: (n) => `+${n} more`,
            formatWirkung: 'Doubles/Singles switches the usage data on the right. The ranking '
                + 'stays the same: the replica teams are doubles teams, and the file holds no '
                + 'singles ranking.',
            formatRangliste: 'ranking from doubles teams',
            summeUeber: (v) => `source sums to ${v} % — more than one is impossible`,
            summeUnter: (v) => `source covers only ${v} %`,
            loading: 'Loading usage data …',
            noType: 'No Pokémon of that type.',
            noUsage: 'No usage data for this Pokémon in this format.',
            sourceNote: 'Source: championsbattledata.com · date unknown',
            sourceStand: (d) => `Source: championsbattledata.com · as of ${d}`,
            sourceAlt: (t) => `unchanged for ${t} days`,
            evs: ['HP', 'ATK', 'DEF', 'SPA', 'SPD', 'SPE'],
        },
    };
    function L() { return LABELS[uiLang()]; }

    const TYPES_EN = ['Normal', 'Fire', 'Water', 'Electric', 'Grass', 'Ice', 'Fighting',
        'Poison', 'Ground', 'Flying', 'Psychic', 'Bug', 'Rock', 'Ghost', 'Dragon',
        'Dark', 'Steel', 'Fairy'];

    // ── data ────────────────────────────────────────────────────────

    function jget(url) {
        const base = (typeof BASE_PATH === 'string') ? BASE_PATH : 'data/';
        return fetch(`${base}${url}?t=${Date.now()}`)
            .then(r => r.ok ? r.json() : null).catch(() => null);
    }

    function load() {
        if (_usage && _teams) return Promise.resolve(true);
        if (_loading) return _loading;
        _loading = Promise.all([jget(USAGE_URL), jget(DEX_URL), jget(TEAMS_URL)])
            .then(([usage, dex, teams]) => {
                _usage = (usage && usage.pokemon) || {};
                _usageMeta = (usage && usage._meta) || {};
                _typeOf = {};
                ((dex && dex.entries) || []).forEach(e => {
                    _typeOf[e.en] = [e.t1, e.t2].filter(Boolean);
                });
                _teams = rankTeams(teams);
                return true;
            });
        return _loading;
    }

    // Quell- und Standzeile fuer die Nutzungszahlen.
    //
    // Bis 21.08.2026 trug champions_usage.json kein Datum, und die Ansicht
    // zeigte trotzdem "Saison: Current" — an dem Tag waren die Zahlen 35 Tage
    // alt, weil championsbattledata.com den Scrape aus CI-IPs drosselt.
    // scrape_champions_usage.py schreibt seither bei jedem ERFOLGREICHEN Lauf
    // ein _meta.scraped_at. Fehlt es (Altbestand, bis zum naechsten geglueckten
    // Lauf), bleibt es ehrlich bei "Stand unbekannt" statt Frische zu behaupten.
    function quellHinweis() {
        const roh = _usageMeta && _usageMeta.scraped_at;
        if (!roh) return L().sourceNote;
        const d = new Date(roh);
        if (isNaN(d.getTime())) return L().sourceNote;
        const datum = d.toLocaleDateString(getLang() === 'de' ? 'de-DE' : 'en-GB');
        const tage = Math.floor((Date.now() - d.getTime()) / 86400000);
        const zusatz = tage >= 7 ? ' · ' + L().sourceAlt(tage) : '';
        return L().sourceStand(datum) + zusatz;
    }

    // Ranked by how often a Pokémon appears across the replica teams —
    // the only "how popular is this" signal in the Champions data, since
    // the usage file itself carries no overall share.
    //
    // Counted here rather than taken on trust: a review put Kingambit at
    // 72 appearances, but over the 99 teams in the file it is 37, behind
    // Basculegion at 38. The list says what the data says.
    function rankTeams(teams) {
        const list = (teams && teams.teams) || [];
        const counts = new Map();
        list.forEach(t => {
            (t.pokemon || []).forEach(p => {
                const name = (p && p.name) ? String(p.name).trim() : '';
                if (!name) return;
                counts.set(name, (counts.get(name) || 0) + 1);
            });
        });
        const max = Math.max(1, ...counts.values());
        return [...counts.entries()]
            .map(([name, count]) => ({
                name, count, share: count / max,
                types: _typeOf[name] || [],
                slug: usageSlug(name),
            }))
            .sort((a, b) => b.count - a.count || a.name.localeCompare(b.name));
    }

    /* 17 VON 86 ZEILEN FANDEN IHRE DATEN NICHT (05.09.2026).

       Die Rangliste kommt aus champions_replica_teams.json und traegt
       Showdown-Namen ("Ninetales-Alola", "Lycanroc-Dusk"), die
       Nutzungsdatei kommt von championsbattledata.com und schluesselt
       andersherum ("alolan-ninetales", "lycanroc-dusk-form"). Die reine
       Slugbildung traf beides nicht — auf dem Bildschirm stand
       "#11 Floette-Eternal · 21 Team-Auftritte — Für dieses Pokémon
       liegen in diesem Format keine Nutzungsdaten vor.", obwohl die
       Daten da sind.

       Betroffen waren alle Regionalformen und alle Mega-Formen:
       Ninetales-Alola, Arcanine-Hisui, Decidueye-Hisui, Zoroark-Hisui,
       Maushold-Four, Floette-Eternal und die Mega-Reihe.

       Die Umrechnung existierte schon im Repo (js/champions-names.js,
       REGION + AUSNAHMEN) — dieser Reiter hat sie nur nicht benutzt.
       Statt sie zu verdrahten, werden hier mehrere Schreibweisen
       nacheinander probiert und die erste genommen, die es wirklich
       gibt. Findet sich keine, bleibt die ehrliche Meldung stehen.

       DIE QUELLE HAT DIE SCHREIBWEISE GEDREHT (23.09.2026).

       Nachgemessen am Stand vom 23.09.2026, 05:10 UTC: championsbattledata
       fuehrt die Regionalformen seit diesem Lauf ANDERSHERUM —
       `ninetales-alola` statt `alolan-ninetales`, `tauros-paldea-aqua`
       statt `paldean-tauros-aqua-breed`, `maushold-four` statt
       `maushold-family-of-four`. 16 Schluessel umbenannt, kein einziger
       Hinweis in der Datei.

       Folge, gemessen gegen data/champions_pokedex.json: 15 Kadereintraege
       verloren ihre Nutzungsdaten — Hisuian Goodra, Hisuian Arcanine,
       Hisuian Typhlosion, Hisuian Decidueye, Hisuian Samurott, Hisuian
       Avalugg, Hisuian Zoroark, Alolan Ninetales, Alolan Raichu, Galarian
       Slowbro, Galarian Slowking, Galarian Stunfisk und die drei
       Paldean-Tauros-Zuchten. Auf dem Bildschirm stand wieder „keine
       Nutzungsdaten", obwohl die Daten da sind.

       DESHALB WERDEN BEIDE RICHTUNGEN ANGEBOTEN. Die Schleife unten baut
       aus einem Namen mit Form HINTEN den Schluessel mit Adjektiv VORN;
       der Block darunter baut aus einem Namen mit Adjektiv VORN den
       Schluessel mit Form HINTEN. Dreht die Quelle noch einmal, trifft
       weiter eine der beiden. Welche, entscheidet allein die Datei —
       usageSlug() nimmt den ersten Kandidaten, den sie kennt.

       Die Gegenprobe dazu steht in
       tests/unit/test-abnahme-2026-09-05.js („beide Schreibweisen der
       Quelle werden erreicht") und faellt um, sobald eine Richtung
       wegfaellt. */
    var USAGE_REGION = { alola: 'alolan', galar: 'galarian', hisui: 'hisuian', paldea: 'paldean' };
    // Die Gegenrichtung: Adjektiv vorn -> Formwort hinten.
    var USAGE_ADJEKTIV = { alolan: 'alola', galarian: 'galar', hisuian: 'hisui', paldean: 'paldea' };
    // Woerter, die nur die Form benennen und in der kurzen Schreibweise
    // der Quelle entfallen ("paldean-tauros-aqua-breed" -> "tauros-paldea-aqua").
    var USAGE_FORMWORT = { breed: 1, form: 1, forme: 1 };

    function usageKandidaten(name) {
        const roh = String(name || '').toLowerCase().trim();
        const base = roh.replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '');
        const teile = base.split('-').filter(Boolean);
        const aus = [base];
        if (teile.length >= 2) {
            const kopf = teile[0];
            const rest = teile.slice(1);
            const letzte = rest[rest.length - 1];
            /* "ninetales-alola" -> "alolan-ninetales" erzeugt die
               Schleife darunter bereits selbst: fuer die letzte Stelle
               ist `uebrig` leer, und dann steht am Ende `aus.push(vorn)`
               mit genau diesem Wert. Bis zum 08.09.2026 stand hier eine
               eigene Zeile davor, die dasselbe noch einmal anhaengte —
               `alolan-ninetales` und `mega-gallade` standen deshalb
               doppelt in der Liste.

               Folgenlos war das nur, weil usageSlug() den ersten Treffer
               nimmt. Aufgefallen ist es bei einer Mutationsprobe: die
               Zeile zu entfernen aenderte nichts, weil die Schleife
               einsprang — eine Regel, die kein Test halten kann, weil es
               sie zweimal gibt. Entfernt; die Kandidatenliste ist jetzt
               doppelfrei, und das ist zugesichert. */
            // "tauros-paldea-aqua" -> "paldean-tauros-aqua-breed"
            for (let i = 0; i < rest.length; i++) {
                const reg = USAGE_REGION[rest[i]];
                if (!reg) continue;
                const uebrig = rest.filter((_, j) => j !== i);
                const vorn = reg + '-' + kopf;
                if (uebrig.length) {
                    aus.push(vorn + '-' + uebrig.join('-'));
                    aus.push(vorn + '-' + uebrig.join('-') + '-breed');
                    aus.push(vorn + '-' + uebrig.join('-') + '-form');
                }
                aus.push(vorn);
            }
            // "charizard-mega-y" / "gallade-mega" -> "mega-gallade"
            if (rest.indexOf('mega') !== -1) {
                /* BEIDE ZEILEN WERDEN GEBRAUCHT — nachgemessen am
                   08.09.2026, nachdem ich die erste faelschlich fuer
                   redundant hielt.

                   Bei "gallade-mega" liefern sie dasselbe
                   ("mega-gallade"); bei "charizard-mega-y" NICHT: die
                   erste gibt "mega-charizard", die zweite
                   "mega-charizard-y". Beide Schreibweisen kommen in
                   Nutzungsstaenden vor, je nachdem ob die Quelle die
                   Mega-Formen trennt. Die erste zu streichen haette
                   "mega-charizard" aus der Liste genommen.

                   Die Dopplung im Gleichstand faengt die Entdopplung
                   beim Rueckgeben ab. */
                aus.push('mega-' + kopf);
                aus.push(['mega', kopf].concat(rest.filter(x => x !== 'mega')).join('-'));
            }
            /* Gegenrichtung: "Hisuian Goodra" -> "goodra-hisui",
               "Paldean Tauros (Aqua Breed)" -> "tauros-paldea-aqua".
               Seit dem 23.09.2026 die Schreibweise der Quelle. */
            const suffix = USAGE_ADJEKTIV[kopf];
            if (suffix) {
                const ohneFormwort = rest.filter(x => !USAGE_FORMWORT[x]);
                if (ohneFormwort.length) {
                    aus.push([ohneFormwort[0], suffix].concat(ohneFormwort.slice(1)).join('-'));
                    aus.push(ohneFormwort[0] + '-' + suffix);
                }
            }
            // "lycanroc-dusk" -> "lycanroc-dusk-form"
            aus.push(base + '-form');
            aus.push(base + '-forme');
            // "maushold-four" -> "maushold-family-of-four"
            aus.push(kopf + '-family-of-' + letzte);
            /* Und zurueck: "Maushold Family of Four" -> "maushold-four".
               Ohne diese Zeile faellt der Eintrag seit dem 23.09.2026 auf
               den blossen Artnamen durch und traegt dann die Zahlen der
               Grundform — schlimmer als gar keine Zahl, weil sie echt
               aussieht. Sie steht bewusst VOR der Ausweichzeile. */
            if (rest.length >= 2) aus.push(kopf + '-' + letzte);
            /* Letzter Ausweg: die Art allein. Nur wenn es die Form
               nicht gibt — sonst stuende die Zahl der Grundform unter
               dem Namen einer anderen.

               AUSSER BEI MEGA (gemessen 23.09.2026). Genau das ist
               diesen drei Eintraegen passiert: "Garchomp (Mega-Z)",
               "Lucario (Mega-Z)" und "Absol (Mega-Z)" fielen auf
               `garchomp`, `lucario`, `absol` durch und trugen die
               Nutzungszahlen der GRUNDFORM unter dem Namen der
               Mega-Form. Eine falsche Zahl, die echt aussieht, ist
               schlimmer als gar keine — deshalb bleibt hier die
               ehrliche Meldung stehen. Die Quelle fuehrt derzeit
               (23.09.2026) ueberhaupt keinen Mega-Schluessel; taucht
               einer auf, greifen die beiden Mega-Zeilen oben. */
            if (rest.indexOf('mega') === -1 && !/^mega/.test(kopf)) aus.push(kopf);
        }
        /* Doppelfrei zurueckgeben, Reihenfolge erhalten. usageSlug()
           nimmt ohnehin den ersten Treffer, aber eine Liste, in der
           derselbe Schluessel zweimal steht, laesst sich nicht mehr
           pruefen: eine Regel, die ihn erzeugt, kann dann entfallen,
           ohne dass sich etwas aendert — und genau das ist am
           08.09.2026 in einer Mutationsprobe passiert. */
        return aus.filter((x, i) => x && aus.indexOf(x) === i);
    }

    function usageSlug(name) {
        const kandidaten = usageKandidaten(name);
        const base = kandidaten[0];
        if (!_usage) return base;
        for (const k of kandidaten) {
            if (k && _usage[k]) return k;
        }
        // basculegion-male / -female teilen einen Anzeigenamen: der
        // Praefix-Treffer bleibt als letzter Versuch stehen.
        const hit = Object.keys(_usage).find(k => k === base || k.startsWith(base + '-'));
        return hit || base;
    }

    function record(entry) {
        if (!entry) return null;
        const rec = _usage[entry.slug];
        return rec ? (rec[_format] || null) : null;
    }

    // ── components (ported from the prototype) ──────────────────────

    function sectionLabel(text, note) {
        return `<h4 class="sq-lbl">${esc(text)}${note ? `<em>${esc(note)}</em>` : ''}</h4>`;
    }

    // The tail note names what a top-N list leaves out. Cutting silently
    // would make eight rows look like the whole truth.
    function tailNote(list, shown) {
        const hidden = (list || []).length - shown;
        if (hidden <= 0) return '';
        return L().more(hidden);
    }

    const infoAttr = (art, en) => (window.ChampionsInfo && typeof window.ChampionsInfo.attr === 'function') ? window.ChampionsInfo.attr(art, en) : '';

    function barRow(label, value, sub) {
        const w = Math.max(1.5, Math.min(100, Number(value) || 0));
        return `<div class="sq-item">
                <span class="t">${label}${sub ? `<small>${esc(sub)}</small>` : ''}</span>
                <span class="sq-track"><i style="width:${w}%"></i></span>
                <span class="v">${esc(pct(value))}</span>
            </div>`;
    }

    /* WAS DIE QUELLE WEGLAESST, MUSS AUCH DASTEHEN (05.09.2026).

       `tailNote` nennt, was ein Top-N-Schnitt weglaesst. Was die QUELLE
       weglaesst oder doppelt zaehlt, stand nirgends. Gemessen ueber
       data/champions_usage.json:

         50 Verteilungen summieren sich auf ueber 100,5 % —
             Wesen/Doppel 22 (banette 121,3 · lycanroc 117,6 ·
             corviknight 112,0), Wesen/Einzel 18 (grimmsnarl 111,8),
             Item 10. Wesen und getragenes Item sind ausschliessend;
             mehr als eins geht nicht.
         66 Attacken-Datensaetze liegen unter 200 % — bei vier Attacken
             je Pokémon waeren ~400 % zu erwarten. Der schlimmste Fall,
             basculegion-male/Doppel, deckt 16,4 % ab. Aerodactyl/Einzel
             zeigte fuenf Attacken mit zusammen 72,6 % so, wie es sonst
             eine vollstaendige Verteilung zeigt.

       Der Scraper merkt das teilweise selbst (`_warnungen`, 23
       Eintraege) und setzt vier klar unmoegliche Werte auf null — die
       uebrigen bleiben stehen. Also sagt es die Anzeige.

       Die Erwartung haengt an der Sorte: von Wesen, Item und Faehigkeit
       hat ein Pokémon genau EINS (Summe ~100 %), Attacken hat es vier
       (Summe ~400 %). Deshalb nimmt barPanel die erwartete Summe als
       Argument. */
    function summenNote(list, erwartet) {
        if (!Array.isArray(list) || !list.length || !erwartet) return '';
        let summe = 0;
        let hatWert = false;
        for (const e of list) {
            const v = Number(e && e.pct);
            if (Number.isFinite(v)) { summe += v; hatWert = true; }
        }
        if (!hatWert) return '';
        const z = (x) => (typeof window !== 'undefined' && window.zahlLokal)
            ? window.zahlLokal(x, 1) : x.toFixed(1);
        // Grosszuegige Toleranz: Rundung je Zeile darf nicht anschlagen.
        if (summe > erwartet + 0.5) return L().summeUeber(z(summe));
        if (summe < erwartet * 0.9) return L().summeUnter(z(summe));
        return '';
    }

    function barPanel(title, list, labelFn, erwarteteSumme) {
        const rows = (list || []).slice(0, TOP_N);
        if (!rows.length) return '';
        const hinweise = [tailNote(list, rows.length), summenNote(list, erwarteteSumme)]
            .filter(Boolean).join(' · ');
        return `<div class="sq-panel">
                ${sectionLabel(title, hinweise)}
                ${rows.map(labelFn).join('')}
            </div>`;
    }

    const EV_KEYS = ['hp', 'atk', 'def', 'spa', 'spd', 'spe'];

    function spreadPanel(list) {
        const rows = (list || []).slice(0, 6);
        if (!rows.length) return '';
        const body = rows.map(s => {
            const p = s.points || {};
            const cells = EV_KEYS.map((k, i) => {
                const v = Number(p[k]) || 0;
                return `<span class="sq-ev${v ? '' : ' z'}"><b>${v}</b><span>${esc(L().evs[i])}</span></span>`;
            }).join('');
            const w = Math.max(1.5, Math.min(100, Number(s.pct) || 0));
            return `<div class="sq-spread">
                    <span class="sq-evs">${cells}</span>
                    <span class="sq-track"><i style="width:${w}%"></i></span>
                    <span class="v">${esc(pct(s.pct))}</span>
                </div>`;
        }).join('');
        return `<div class="sq-panel">
                ${sectionLabel(L().spread, tailNote(list, rows.length))}
                ${body}
            </div>`;
    }

    // teammate carries pct: null throughout the file. Rendering empty
    // bars would state a proportion we do not have — chips say "these
    // appear together" and claim nothing more.
    function sprite(name) {
        return (window.championsSprite && typeof window.championsSprite.img === 'function')
            ? window.championsSprite.img(name, 'sq-mate-img') : '';
    }

    function matesPanel(list) {
        const rows = (list || []).slice(0, 10);
        if (!rows.length) return '';
        // Sprite plus rank, the way the reference shows teammates: you
        // recognise the partner by its picture, and the rank says how far
        // down the list it sits. Still no bar — see below.
        const chips = rows.map((m, i) => `<span class="sq-mate" title="${esc(m.name)}">
                <span class="sq-mate-rk">${i + 1}</span>
                ${sprite(m.name)}
                <span class="sq-mate-nm">${esc(m.name)}</span>
            </span>`).join('');
        const hasPct = rows.some(m => m.pct != null);
        return `<div class="sq-panel">
                ${sectionLabel(L().mates, hasPct ? tailNote(list, rows.length) : L().noShare)}
                <div class="sq-mates">${chips}</div>
            </div>`;
    }

    // ── views ───────────────────────────────────────────────────────

    function filterHtml() {
        const counts = {};
        _teams.forEach(e => e.types.forEach(ty => { counts[ty] = (counts[ty] || 0) + 1; }));
        const btn = (val, label, n) =>
            `<button type="button" data-sq-type="${esc(val)}" class="${_type === val ? 'on' : ''}">${
                esc(label)}${n != null ? ` <span class="cnt">${n}</span>` : ''}</button>`;
        return `<div class="sq-panel sq-filt">
                ${sectionLabel(L().type)}
                <div class="sq-types">
                    ${btn('', L().all, _teams.length)}
                    ${TYPES_EN.filter(ty => counts[ty]).map(ty => btn(ty, ty, counts[ty])).join('')}
                </div>
            </div>`;
    }

    function visible() {
        return _type ? _teams.filter(e => e.types.indexOf(_type) !== -1) : _teams;
    }

    function listHtml() {
        const rows = visible();
        const label = L().appearances;
        if (!rows.length) {
            return `<div class="sq-panel">${sectionLabel(label)}
                    <p class="sq-empty">${esc(L().noType)}</p>
                </div>`;
        }
        const body = rows.map((e, i) => `
            <div class="sq-row${_selected === e.name ? ' sel' : ''}" data-sq-mon="${esc(e.name)}"
                 role="button" tabindex="0">
                <span class="rk">${i + 1}</span>
                <span class="nm">${esc(e.name)}<span class="sub"> ${e.count}</span></span>
                <span class="bar"><i style="width:${Math.round(e.share * 100)}%"></i></span>
            </div>`).join('');
        return `<div class="sq-panel">
                ${sectionLabel(label, `${rows.length}`)}
                <p class="sq-note">${esc(L().formatWirkung)}</p>
                <div class="sq-list">${body}</div>
            </div>`;
    }

    function detailHtml() {
        const entry = _teams.find(e => e.name === _selected) || visible()[0];
        if (!entry) return '';
        const block = record(entry);
        const rank = _teams.indexOf(entry) + 1;
        const head = `<div class="sq-head">
                <span class="rank">#${rank}</span>
                <h2>${esc(entry.name)}</h2>
                <span class="de">${entry.count} ${esc(L().appearances)}</span>
            </div>`;
        if (!block) {
            return `<div class="sq-panel">${head}
                    <p class="sq-empty">${esc(L().noUsage)}</p>
                </div>`;
        }
        // Die Quelle liefert seit dem 13.09.2026 fuer einen Teil der
        // gehaltenen Gegenstaende keinen Namen, sondern "Unknown Item 542".
        // Ein Pseudoname liest sich wie eine Angabe und ist keine — die
        // Regel dafuer steht EINMAL in js/champions-namen.js.
        //
        // DIE ART GEHOERT ZUR ZEILE, NICHT ZUR FUNKTION (15.09.2026).
        // Bis heute stand hier fest 'items' — und dieselbe Zeilenfunktion
        // hat Attacken, Gegenstaende UND Faehigkeiten gemalt. Eine
        // Attacke in der Gegenstandstabelle nachzuschlagen findet nie
        // etwas, also blieben auf der deutschen Seite Attacken- und
        // Faehigkeitsnamen englisch. Gemessen an data/champions_names_de.json:
        // 930 Attacken und 215 Faehigkeiten liegen deutsch vor und kamen
        // in dieser Ansicht nie an. Wesen wurden gar nicht gefragt.
        const zeigName = (x, art) => (window.ChampionsNamen
            && typeof window.ChampionsNamen.anzeige === 'function')
            ? window.ChampionsNamen.anzeige(x, art) : String(x || '');
        const zeile = (art) => (m) => barRow(`<span${infoAttr(art, m.name)}>${esc(zeigName(m.name, art))}</span>`, m.pct);
        const moveRow = zeile('moves');
        const itemRow = zeile('items');
        const abilityRow = zeile('abilities');
        const natRow = (n) => barRow(esc(zeigName(n.name, 'nature')), n.pct,
            (n.up && n.down) ? `${n.up}↑ ${n.down}↓` : '');
        return `${head}
            <div class="sq-cols">
                <div class="sq-stack">
                    ${barPanel(L().moves, block.move, moveRow, 400)}
                    ${barPanel(L().item, block.held_item, itemRow, 100)}
                </div>
                <div class="sq-stack">
                    ${barPanel(L().ability, block.ability, abilityRow, 100)}
                    ${barPanel(L().nature, block.nature, natRow, 100)}
                    ${spreadPanel(block.stat_points)}
                    ${matesPanel(block.teammate)}
                </div>
            </div>`;
    }

    function render() {
        const host = document.getElementById('sideQuestUsageHost');
        if (!host) return;
        if (!_teams) {
            host.innerHTML = `<div class="sq-console"><div class="sq-grid"><div class="sq-panel">${
                esc(L().loading)}</div></div></div>`;
            return;
        }
        /* ── Ein Umschalter, der die Liste nicht umschaltet (F11.21) ──
         *
         * GEMESSEN am 07.09.2026: Doppel/Einzel liess die Rangliste
         * unveraendert. Nachverfolgt bis in die Daten —
         * data/champions_replica_teams.json fuehrt 110 Teams, ALLE mit
         * format "VGC Champions", und ihr _meta.title lautet "Pokémon
         * Champions — Current Top Doubles Teams". Eine Trennung nach
         * Format gibt die Datei nicht her; rankTeams() zaehlt deshalb
         * formatunabhaengig, und das ist richtig.
         *
         * Falsch war, dass der Umschalter aussah, als filtere er die
         * Liste. Er wirkt auf record() — also auf die Nutzungsdaten
         * rechts, die champions_usage.json je Format wirklich fuehrt.
         * Das steht jetzt daneben, statt dass ein wirkungsloser Klick
         * den Leser raten laesst. */
        const seg = (val, label) =>
            `<button type="button" data-sq-format="${val}" class="${_format === val ? 'on' : ''}">${esc(label)}</button>`;
        host.innerHTML = `
            <div class="sq-console">
                <div class="sq-top">
                    <span class="sq-brand">Champions <span>${esc(L().brand)}</span></span>
                    <span class="sq-meta">${_teams.length} ${esc(L().pokemonCount)} \u00b7 ${esc(L().formatRangliste)}</span>
                    <span class="sq-meta sq-source" title="${esc(quellHinweis())}">${esc(quellHinweis())}</span>
                    <span class="sq-spacer"></span>
                    <span class="sq-seg" title="${esc(L().formatWirkung)}">
                        ${seg('doubles', L().doubles)}
                        ${seg('singles', L().singles)}
                    </span>
                </div>
                <div class="sq-grid">
                    <div>${filterHtml()}</div>
                    <div>${listHtml()}</div>
                    <div>${detailHtml()}</div>
                </div>
            </div>`;
        wire(host);
    }

    function wire(host) {
        host.querySelectorAll('[data-sq-type]').forEach(b => {
            b.addEventListener('click', () => {
                _type = b.getAttribute('data-sq-type') || '';
                const first = visible()[0];
                if (!visible().some(e => e.name === _selected)) _selected = first ? first.name : null;
                render();
            });
        });
        host.querySelectorAll('[data-sq-format]').forEach(b => {
            b.addEventListener('click', () => { _format = b.getAttribute('data-sq-format'); render(); });
        });
        host.querySelectorAll('[data-sq-mon]').forEach(r => {
            const pick = () => { _selected = r.getAttribute('data-sq-mon'); render(); };
            r.addEventListener('click', pick);
            r.addEventListener('keydown', (e) => {
                if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); pick(); }
            });
        });
    }

    function activate() {
        if (_activated) { render(); return; }
        _activated = true;
        render();
        load().then(() => {
            if (!_selected && _teams.length) _selected = _teams[0].name;
            render();
        });
    }

    // Dynamically rendered markup does not redraw itself on a language
    // switch — this view has to ask for it.
    document.addEventListener('languageChanged', () => {
        const host = document.getElementById('sideQuestUsageHost');
        if (host && !host.hidden && _activated) render();
    });

    window.sideQuestUsage = { activate };
    window._sqUsageInternals = {
        rankTeams, usageSlug, tailNote, barRow, spreadPanel, matesPanel,
        setState: (u, t, ty) => { _usage = u; _teams = t; _typeOf = ty || {}; },
        /* Derselbe Weg, den der Knopf nimmt — damit eine Zusicherung den
         * Umschalter WIRKLICH umlegen kann statt nur seinen Text zu lesen.
         * Der Knopf selbst haengt in wire() an einem DOM-Ereignis, und ein
         * DOM gibt es unter node --test nicht (CI installiert nur
         * papaparse). */
        setFormat: (f) => { _format = f; render(); },
    };
})();
