/* ds-nav.js — die fuenf Ziele der Hauptnavigation und der Datenraum-Ausweis.
 *
 * WARUM ES DAS GIBT
 * Bis zum 17.08.2026 hatte die Seite faktisch keine sichtbare Navigation:
 * die Leiste in index.html war per `display: none !important`
 * (css/pokeball-menu.css) global abgeschaltet, und der Pokéball daneben
 * trägt kein Label. Die Startseite verlinkte 6 von 12 Bereichen; Card
 * Database, Deck Builder, Rechner, Proxy, Side Quest und die Anleitung
 * waren von dort aus unerreichbar.
 *
 * DER SCHNITT
 * Die Ziele folgen den Fragen, die die Seite ohnehin beantwortet —
 * belegt durch das Funktionsinventar vom 17.08.:
 *   Meta       Wie sieht das Feld aus?
 *   Decks      Wie sieht die Liste dazu aus?
 *   Meta Call  Was steht am Samstag im Feld?
 * Dahinter, durch einen Strich abgesetzt, die beiden ANDEREN SPIELE:
 * Champions und Pocket. Sie stehen nicht in derselben Reihe, weil ihre
 * Zahlen nichts mit dem Sammelkartenspiel zu tun haben.
 *
 * "Karten" stand hier bis zum 15.09.2026 als fuenftes Ziel. Es ist
 * weggefallen, weil der Kopf der Seite den Knopf "Database" traegt —
 * zwei Tueren in denselben Raum, und die Leiste hat nur fuenf Spalten.
 * Der frei gewordene Platz ging an Pocket, das bis dahin ueberhaupt
 * keinen sichtbaren Weg ausserhalb des Pokeball-Menues hatte.
 *
 * WIE ES SICH EINFÜGT
 * Kein neuer Router. Jedes Ziel ruft `switchTabAndUpdateMenu` mit einem
 * vorhandenen Tab auf; die Untertab-Navigation des Hubs bleibt, wie sie
 * ist. Der Pokéball bleibt ebenfalls — er führt weiter die vollständige
 * Liste aller 30 Einträge. Neu ist nur die Ebene darüber.
 *
 * `switchTab` wird umschlossen statt verändert, damit app-core.js
 * unangetastet bleibt und diese Datei ohne Folgen wieder entfernbar ist.
 */
(function () {
    'use strict';

    // Gruppe -> { Standardziel, Mitglieder }. Die Mitglieder entscheiden,
    // welcher Knopf aktiv leuchtet, wenn man über einen anderen Weg
    // (Pokéball, Hub-Kachel, Deep-Link) in einem Tab landet.
    // "Start" gibt es seit dem 18.08.2026 nicht mehr.
    //
    // Der Hub war eine Seite, die auf die Antwort zeigt — also ein Klick
    // VOR der Antwort. Seit die Meta-Ansicht selbst die Startseite ist
    // und ihre Bausteine klappen (js/ds-sections.js), zeigte er auf
    // etwas, das man schon sieht. Der Reiter existiert weiter und ist
    // ueber das Pokeball-Menue erreichbar; er ist nur kein eigener
    // Navigationspunkt mehr.
    //
    // Nebeneffekt, der ein offener Befund war: ohne "Start" bleiben
    // genau fuenf Ziele, und Champions passt endlich in die
    // Mobil-Leiste. Bis heute gab es ausserhalb des Pokeball-Menues
    // keinen einzigen sichtbaren Weg dorthin.
    var GROUPS = [
        { id: 'meta',      go: 'current-meta',      gl: '▦',
          tabs: ['current-meta', 'city-league', 'past-meta', 'hall-of-fame', 'meta-analysis-hub'] },
        { id: 'decks',     go: 'current-analysis',  gl: '▤',
          tabs: ['current-analysis', 'city-league-analysis'] },
        /* "Turnier" / "Event" HIESS FALSCH (15.09.2026).
           ---------------------------------------------
           Gemeldet: "Event sollte in Meta Prognose oder Meta Call oder
           so benannt werden weil Event / Turnier könnte verwirren."

           Und er hat recht: der Knopf fuehrt auf den Reiter `meta-call`
           — eine VORHERSAGE, welche Decks am Wochenende im Feld stehen.
           "Turnier" las sich wie eine Turnierverwaltung oder eine Liste
           kommender Veranstaltungen, also wie etwas anderes, als dort
           steht. Der Bereich heisst im Produkt seit jeher Meta Call; die
           Leiste sagt das jetzt auch. Die Gruppenkennung bleibt
           `turnier`, damit gespeicherte Zustaende und Tests nicht an
           einer Umbenennung haengen — sichtbar ist das Wort, nicht die
           Kennung. */
        { id: 'turnier',   go: 'meta-call',         gl: '★',
          tabs: ['meta-call'] },            // Profil ist geteilt, siehe unten
        /* SHOWDOWN BEKOMMT EINEN EIGENEN KNOPF (UI-181, Hausi 25.12.2026).
           Kein Reiter dieser Seite, sondern eine eigene unter /showdown/:
           `href` statt `go`. */
        { id: 'showdown',  href: '/showdown/',      gl: '\u25B6\uFE0E', tabs: [] },
        /* "Karten" IST HIER WEG (15.09.2026).
           ---------------------------------
           Gemeldet: "Dann kann Cards aus der Schnellwahl weg weil wir
           das ja oben noch über die Icons haben das reicht und denn
           Platz den wir dadurch gewinnen können wir dann neben Champions
           noch Pocket anzeigen."

           Nachgesehen, bevor etwas entfernt wurde: der Kopf der Seite
           traegt den Knopf "Database" (index.html, .header-icon-btn mit
           switchTab('cards')) — die Kartendatenbank bleibt also von
           jeder Seite aus einen Klick entfernt, dazu ueber das
           Pokeball-Menue. Nur die zweite Tuer daneben faellt weg.

           Was das kostet: `cards`, `proxy` und `calculator` haben damit
           keine Gruppe mehr, es leuchtet dort also kein Knopf. Das ist
           kein Sonderfall — tutorial, quellen und profile machen es seit
           jeher so, und das Abzeichen im Kopf sagt ohnehin, wo man ist.
           Das Profil faellt fuer seine Karten-Untertabs in denselben
           Zustand (siehe groupForTab weiter unten). */
        { id: 'champions', go: 'side-quest',        gl: '◆', alt: true,
          tabs: ['side-quest'] },
        /* POCKET BEKOMMT DEN FREI GEWORDENEN PLATZ (15.09.2026).
           ----------------------------------------------------
           Bis heute stand hier die Begruendung, warum Pocket NICHT in
           die Leiste passt: "Ein sechster Knopf kommt nicht in Frage —
           css/ds-nav.css teilt mobil in fuenf Spalten." Das war richtig,
           solange fuenf Ziele um fuenf Spalten konkurrierten. Mit dem
           Wegfall von "Karten" sind es wieder fuenf, und der alte
           Einwand faellt mit seiner Voraussetzung.

           Der zweite Einwand von damals galt der VERMISCHUNG: Pocket der
           Champions-Gruppe zuzuschlagen liess beim Betreten von #pocket
           "CHAMPIONS" leuchten. Auch der faellt — Pocket ist jetzt eine
           eigene Gruppe mit eigenem Knopf und leuchtet fuer sich. Beide
           stehen hinter dem Trenner, weil beide andere Spiele sind. */
        { id: 'pocket',    go: 'pocket',            gl: '◇', alt: true,
          tabs: ['pocket'] }
    ];

    var LABELS = {
        de: { meta: 'Meta', decks: 'Deck-Analyse', turnier: 'Meta Call',
              showdown: 'Showdown', sidequest: 'Side Quest', champions: 'Champions', pocket: 'Pocket' },
        en: { meta: 'Meta', decks: 'Deck analysis', turnier: 'Meta Call',
              showdown: 'Showdown', sidequest: 'Side Quest', champions: 'Champions', pocket: 'Pocket' }
    };

    // Datenraum je Tab. Region, Format und Quelle sind strukturelle
    // Wahrheiten und stehen hier; Stichprobe und Stand werden zur Laufzeit
    // ergänzt, wenn sie bekannt sind — lieber ein Feld weglassen als eine
    // Zahl behaupten (Projektregel: melden, nicht raten).
    var SPACES = {
        'city-league':          'jp',
        'city-league-analysis': 'jp',
        'current-meta':         'gl',
        'current-analysis':     'gl',
        'past-meta':            'past'
    };

    // Der Trennungshinweis stand bis zum 30.08.2026 als eigene Zeile
    // unter JEDEM Ausweis — auf jeder Datenseite, bei jedem Aufruf,
    // derselbe Satz. Er ist richtig und wichtig, aber er gehoert einmal
    // erklaert, nicht dreimal wiederholt: die Region steht ohnehin
    // gross im Ausweis ("🌐 Global", "🇯🇵 Japan"), und genau das ist
    // die Aussage. Der Satz dazu steht jetzt unter Quellen & Methodik.
    var SPACE_TEXT = {
        jp: {
            de: { region: '🇯🇵 Japan · City League', source: 'limitlesstcg.com/jp' },
            en: { region: '🇯🇵 Japan · City League', source: 'limitlesstcg.com/jp' }
        },
        gl: {
            de: { region: '🌐 Global · Online + Majors', source: 'Limitless Online' },
            en: { region: '🌐 Global · Online + Majors', source: 'Limitless Online' }
        },
        past: {
            de: { region: '📦 Vergangene Formate', source: 'Limitless Labs' },
            en: { region: '📦 Past formats', source: 'Limitless Labs' }
        }
    };

    var F = {
        de: { format: 'Format', source: 'Quelle', sample: 'Stichprobe',
              window: 'Zeitfenster', stamp: 'Stand', pause: 'Neues Format — noch kein Turnier in den Daten',
              // Die Vergangenheit pausiert nicht. Bis zum 20.08.2026 trug der
              // Ausweis auch fuer das VERGANGENE Fenster "Saisonpause", weil
              // cityLeagueOffSeasonHtml() pause:true unbedingt setzte — auch
              // dort, wo der Text daneben schon richtig sagte, dass der
              // Schnappschuss schlicht fehlt. Zwei verschiedene Zustaende
              // brauchen zwei verschiedene Saetze.
              luecke: 'Schnappschuss fehlt — nicht erhoben',
              entries: 'gewichtete Listen', since: 'in Person legal seit' },
        en: { format: 'Format', source: 'Source', sample: 'Sample',
              window: 'Window', stamp: 'Updated', pause: 'New format — no tournament in the data yet',
              luecke: 'Snapshot missing — never collected',
              entries: 'weighted entries', since: 'in-person legal since' }
    };

    function lang() {
        return (typeof window.getLang === 'function' && window.getLang() === 'en') ? 'en' : 'de';
    }
    function esc(s) {
        return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) {
            return ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c];
        });
    }
    function groupForTab(tabId) {
        for (var i = 0; i < GROUPS.length; i++) {
            if (GROUPS[i].tabs.indexOf(tabId) !== -1) return GROUPS[i].id;
        }
        // Das Profil trägt weiterhin zwei Gruppen: das Battle Journal ist
        // Turniervorbereitung, Decks / Wunschliste / Sammlung gehören zu
        // den Karten. Meta Call steht seit dem 18.08.2026 nicht mehr in
        // dieser Liste — es hat einen eigenen Tab und damit einen eigenen
        // Eintrag oben.
        if (tabId === 'profile') {
            // Das Battle Journal ist Turniervorbereitung und gehoert zu
            // Meta Call. Die uebrigen Profil-Untertabs (Decks,
            // Wunschliste, Sammlung) gehoerten zu "Karten" — diese Gruppe
            // gibt es seit dem 15.09.2026 nicht mehr, also leuchtet dort
            // nichts. Siehe die Begruendung oben bei GROUPS.
            var sub = document.querySelector('.profile-tab-btn.active');
            var key = sub && (sub.dataset.profileTab || sub.getAttribute('onclick') || '');
            return /journal/i.test(key || '') ? 'turnier' : null;
        }
        if (tabId === 'tutorial') return 'start';
        return null;
    }

    function render() {
        var host = document.getElementById('dsNavHost');
        var bar  = document.getElementById('dsTabbarHost');
        if (!host) return;
        var L = LABELS[lang()];

        host.innerHTML = GROUPS.map(function (g, i) {
            /* Der Trenner steht vor dem ERSTEN abgesetzten Ziel, nicht
               vor jedem. Seit Pocket dazugekommen ist, waeren es sonst
               zwei Striche — einer zwischen Meta Call und Champions,
               einer zwischen Champions und Pocket. Die beiden anderen
               Spiele stehen zusammen auf der anderen Seite EINES
               Strichs. */
            var sep = (g.alt && i > 0 && !(GROUPS[i - 1] || {}).alt)
                ? '<span class="ds-nav-sep" aria-hidden="true"></span>' : '';
            return sep + '<button type="button" class="ds-nav-btn' + (g.alt ? ' is-alt' : '') +
                '" data-ds-group="' + g.id + '">' + esc(L[g.id]) + '</button>';
        }).join('');

        if (bar) {
            // Unten fuenf Plaetze (UI-181): die beiden anderen Spiele teilen
            // sich "Side Quest" und klappen als kleines Menue darueber auf.
            var knopf = function (id, gl, mehr) {
                return '<button type="button" class="ds-tabbar-btn"' + mehr + '>' +
                    '<span class="ds-tabbar-gl" aria-hidden="true">' + gl + '</span>' + esc(L[id]) + '</button>';
            };
            var andere = GROUPS.filter(function (g) { return g.alt; });
            bar.innerHTML = GROUPS.filter(function (g) { return !g.alt; }).map(function (g) {
                return knopf(g.id, g.gl, ' data-ds-group="' + g.id + '"');
            }).join('') +
                knopf('sidequest', '\u25C6', ' id="dsSideQuestBtn" aria-haspopup="true" aria-expanded="false" aria-controls="dsSideQuestMenue"') +
                '<div id="dsSideQuestMenue" class="ds-tabbar-menue" hidden>' + andere.map(function (g) {
                    return '<button type="button" class="ds-tabbar-menue-btn" data-ds-group="' + g.id + '">' +
                        '<span aria-hidden="true">' + g.gl + '</span>' + esc(L[g.id]) + '</button>';
                }).join('') + '</div>';
        }

        [host, bar].forEach(function (el) {
            if (!el) return;
            // render() laeuft beim Sprachwechsel erneut — nur einmal horchen.
            if (el._dsNavHoert) return;
            el._dsNavHoert = true;
            el.addEventListener('click', function (e) {
                if (e.target.closest('#dsSideQuestBtn')) { sideQuestMenue(); return; }
                var btn = e.target.closest('[data-ds-group]');
                if (!btn) return;
                sideQuestMenue(false);
                var g = GROUPS.filter(function (x) { return x.id === btn.dataset.dsGroup; })[0];
                if (!g) return;
                if (g.href) {
                    // UI-183: in der App geht es in die App TCG Showdown; die Zuweisung an location sieht die Brücke nicht
                    if (!(window.DipidisApp && window.DipidisApp.oeffne(g.href))) window.location.href = g.href;
                    return;
                }
                if (typeof window.switchTabAndUpdateMenu === 'function') {
                    window.switchTabAndUpdateMenu(g.go);
                } else if (typeof window.switchTab === 'function') {
                    window.switchTab(g.go);
                }
            });
        });
    }

    // Kleines Menue ueber "Side Quest": ohne Angabe umschalten.
    function sideQuestMenue(auf) {
        var m = document.getElementById('dsSideQuestMenue');
        var b = document.getElementById('dsSideQuestBtn');
        if (!m || !b) return;
        if (auf === undefined) auf = m.hidden;
        m.hidden = !auf;
        b.setAttribute('aria-expanded', String(!!auf));
    }

    function syncActive(tabId) {
        var g = groupForTab(tabId);
        document.querySelectorAll('[data-ds-group]').forEach(function (b) {
            if (b.dataset.dsGroup === g) b.setAttribute('aria-current', 'page');
            else b.removeAttribute('aria-current');
        });
        var sq = document.getElementById('dsSideQuestBtn');
        if (!sq) return;
        if (GROUPS.some(function (x) { return x.alt && x.id === g; })) sq.setAttribute('aria-current', 'page');
        else sq.removeAttribute('aria-current');
    }

    /* ── Datenraum-Ausweis ─────────────────────────────────────────── */

    // Nur setzen, was wirklich bekannt ist. window._formatWindow wird beim
    // Deploy aus data/format_window.json in index.html gestempelt.
    function fw() { return window._formatWindow || {}; }

    function fmtDate(iso) {
        if (!iso) return '';
        var p = String(iso).slice(0, 10).split('-');
        return p.length === 3 ? (p[2] + '.' + p[1] + '.' + p[0]) : '';
    }

    // Das Formatfenster ist die eine Quelle fuer "welches Format gilt hier".
    // Steht als eigener Helfer da, weil ihn zwei Aufrufer brauchen: die
    // Ausweiszeile und DsNav.getFacts() fuer die Bildkarte. Zwei Kopien
    // waeren zwei Formate.
    function formatFor(key) {
        var w = fw();
        if (key === 'jp' && w.current_set_jp) {
            return { label: w.current_set_jp, since: '' };
        }
        if (key === 'gl' && w.current_set) {
            return {
                label: (w.oldest_legal_set ? w.oldest_legal_set + '\u2013' : '') + w.current_set,
                since: w.in_person_legal_date ? fmtDate(w.in_person_legal_date) : ''
            };
        }
        if (key === 'past' && w.previous_format_key) {
            return { label: w.previous_format_key, since: '' };
        }
        return { label: '', since: '' };
    }

    // Kein Rueckfall auf localStorage mehr. 'lastScraperUpdate' wird
    // nirgends im Repo geschrieben — der Schluessel war immer leer, und
    // der Ausdruck las sich, als gaebe es dort eine zweite Quelle. Den
    // Stand liefert die jeweilige Ansicht ueber setSpaceFacts({stamp}),
    // oder er fehlt; ein fehlender Stand ist ehrlicher als ein geerbter.
    function stampFor(facts) {
        return (facts && facts.stamp) || '';
    }

    function renderSpace(tabId) {
        var host = document.getElementById('dsSpaceHost');
        if (!host) return;
        var key = SPACES[tabId];
        if (!key) { host.innerHTML = ''; host.hidden = true; return; }
        host.hidden = false;

        var lg = lang(), t = SPACE_TEXT[key][lg], f = F[lg];
        var bits = [];

        bits.push('<span class="ds-space-region">' + t.region + '</span>');

        // Region und Format bekommen eine eigene Klasse, damit sie auf
        // schmalen Geraeten weichen koennen: seit js/ds-filter.js stehen
        // beide eine Zeile tiefer als BEDIENELEMENT.
        //
        // Gemessen auf 390 px: der Ausweis schrumpft von 102 auf 81 px.
        // Das ist weniger, als ich beim Hinsehen geschaetzt habe — die
        // Zahl steht hier, damit die Schaetzung nicht die Zahl wird. Der
        // Grund bleibt trotzdem gut: zweimal "Global" und zweimal
        // "TEF-PBL" direkt untereinander liest sich wie ein Fehler.
        // Der Ausweis behaelt, was der Filter nicht zeigt — Quelle,
        // Stichprobe, Stand und den Trennungshinweis.
        // Das Format stand bis zum 30.08.2026 auch hier — und damit
        // VIERMAL auf demselben Bildschirm: im Ausweis, im
        // Datenraum-Filter direkt darunter, in der Ueberschrift und im
        // Kopf der Deckempfehlung. Der Filter zeigt es gross und ist
        // bedienbar; der Ausweis wiederholte es nur. Er behaelt jetzt,
        // was sonst nirgends steht: Quelle, Stichprobe und Stand.
        //
        // formatFor() bleibt — die Ueberschrift der Meta-Ansicht holt
        // sich das Kuerzel von dort (formatMarke weiter unten).

        bits.push('<span><b>' + f.source + '</b> ' + esc(t.source) + '</span>');

        // Stichprobe und Stand liefert die jeweilige Ansicht über
        // DsNav.setSpaceFacts(). Fehlt eine Angabe, bleibt sie weg — eine
        // erfundene Zahl wäre schlimmer als eine fehlende.
        var facts = (host._facts || {})[key] || {};
        if (facts.sample) {
            bits.push('<span><b>' + f.sample + '</b> ' + esc(facts.sample) + '</span>');
        }
        if (facts.window) {
            bits.push('<span><b>' + f.window + '</b> ' + esc(facts.window) + '</span>');
        }
        var stamp = stampFor(facts);
        if (stamp) bits.push('<span><b>' + f.stamp + '</b> ' + esc(stamp) + '</span>');
        if (facts.pause) bits.push('<span class="ds-space-pause">' + esc(f.pause) + '</span>');
        else if (facts.luecke) bits.push('<span class="ds-space-pause">' + esc(f.luecke) + '</span>');

        host.setAttribute('data-space', key);

        /* DER AUSWEIS WANDERT HINTER DEN KNOPF (10.09.2026).
           --------------------------------------------------
           Er stand als zwei Zeilen ueber der Ueberschrift der
           Meta-Ansicht — Quelle, Stichprobe, Stand und ein Verweis auf
           Quellen & Methodik. Gemeldet mit Bildschirmfoto: "Die beiden
           markierten Bereiche koennen zu source geschoben werden. Die
           Info irgendwo auf der Seite haben ist okay aber brauchen wir
           nicht da."

           WAS DAS HEISST UND WAS NICHT: die Angaben verschwinden nicht.
           Sie stehen jetzt im Dialog hinter dem Knopf am ersten
           Abschnitt — also weiter EINEN Griff entfernt, aber nicht mehr
           zwischen dem Leser und der ersten Zahl.

           NUR AUF DEN DATENSEITEN, DIE ABSCHNITTE HABEN. js/ds-sections.js
           fasst heute nur die Meta-Ansicht in Abschnitte. Auf jeder
           anderen Seite gaebe es keinen Knopf — dort bliebe der Ausweis
           ersatzlos weg, und das waere ein Verlust, kein Umzug. Deshalb
           entscheidet die Anwesenheit des Registers UND des Abschnitts
           darueber, ob die Zeile weicht. */
        var zeile = bits.join('<span class="ds-space-sep" aria-hidden="true">·</span>');
        var verweis = '<a class="qu-verweis ds-space-quelle" href="#quellen">' +
            esc(lg === 'de' ? 'Quellen & Methodik' : 'Sources & method') + ' →</a>';

        var inAbschnitten = !!(window.DsSections && typeof window.DsSections.abschnitte === 'function'
            && (window.DsSections.abschnitte() || []).length);
        if (inAbschnitten && window.DsAbschnittInfo) {
            window.DsAbschnittInfo.melde('top', {
                titel: lg === 'de' ? 'Datengrundlage' : 'Data basis',
                html: '<p class="ds-space-dialog">' + zeile + '</p>' + verweis
            });
            host.innerHTML = '';
            return;
        }
        host.innerHTML = zeile + verweis;
    }

    var current = null;

    function onTab(tabId) {
        current = tabId;
        syncActive(tabId);
        renderSpace(tabId);
    }

    // Öffentliche Schnittstelle für die Ansichten: sobald eine Ansicht
    // weiß, auf wie vielen Antritten ihre Zahlen beruhen, schreibt sie es
    // hierher. Beispiel aus app-tier-meta.js:
    //   DsNav.setSpaceFacts({ sample: '7.456 gewichtete Antritte', window: '20.07.–17.08.' })
    window.DsNav = {
        // V2-8: das Formatkuerzel fuer andere Module (Datenraum-Knopf).
        formatLabel: function (key) { return formatFor(key).label; },
        // Fakten werden nach DATENRAUM abgelegt, nicht nach Tab. Die Ansichten
        // laden asynchron: die City-League-Daten sind beim Seitenstart fertig,
        // während noch der Hub aktiv ist — nach `current` geschlüsselt landeten
        // sie unter 'meta-analysis-hub' und waren nie zu sehen. Der Datenraum
        // ist ohnehin die richtige Ebene: 'gl' gilt für current-meta und
        // current-analysis gleichermaßen.
        setSpaceFacts: function (facts, space) {
            var host = document.getElementById('dsSpaceHost');
            if (!host) return;
            var key = space || SPACES[current];
            if (!key) return;
            host._facts = host._facts || {};
            host._facts[key] = Object.assign({}, host._facts[key] || {}, facts || {});
            renderSpace(current);
        },
        refresh: function () { render(); onTab(current); },

        // Was der Ausweis über einem Datenraum gerade weiss — Region,
        // Quelle, Format, Stichprobe, Stand. js/ds-share.js schreibt das
        // in den Fuss der Bildkarte: das Bild verlaesst die Seite, und
        // ohne diese Zeile waere nicht mehr erkennbar, aus welchem der
        // drei Raeume die Zahlen stammen.
        getFacts: function (space) {
            var key = space || SPACES[current];
            if (!key || !SPACE_TEXT[key]) return null;
            var host = document.getElementById('dsSpaceHost');
            var live = (host && host._facts && host._facts[key]) || {};
            var txt = SPACE_TEXT[key][lang()];
            return {
                space:  key,
                region: txt.region,
                source: live.source || txt.source,
                format: live.format || formatFor(key).label,
                sample: live.sample || '',
                window: live.window || '',
                stamp:  stampFor(live),
                pause:  !!live.pause
            };
        },
        spaceForTab: function (tabId) { return SPACES[tabId] || null; }
    };

    function boot() {
        render();

        // switchTab umschließen statt anfassen: app-core.js bleibt
        // unverändert, und diese Datei ist ohne Rückbau entfernbar.
        var orig = window.switchTab;
        if (typeof orig === 'function' && !orig.__dsWrapped) {
            var wrapped = function (tabName) {
                var r = orig.apply(this, arguments);
                try { onTab(tabName); } catch (e) { /* Navigation darf nie an der Leiste scheitern */ }
                return r;
            };
            wrapped.__dsWrapped = true;
            window.switchTab = wrapped;
        }

        // Side-Quest-Menue: Tipp daneben oder Escape schliesst.
        document.addEventListener('click', function (e) {
            if (!e.target.closest('#dsSideQuestBtn, #dsSideQuestMenue')) sideQuestMenue(false);
        });
        document.addEventListener('keydown', function (e) {
            if (e.key === 'Escape') sideQuestMenue(false);
        });

        // Profil-Untertabs entscheiden zwischen "Turnier" und "Karten".
        document.addEventListener('click', function (e) {
            if (e.target.closest('.profile-tab-btn')) setTimeout(function () { syncActive(current); }, 0);
        }, true);

        // Auf document, nicht auf window: js/i18n.js:3943 verschickt
        // `new CustomEvent('languageChanged', ...)` ohne `bubbles`, also
        // steigt das Ereignis nicht bis window auf. Der window-Listener,
        // der hier bis zum 18.08.2026 stand, hat nie ausgeloest — die
        // Leiste blieb nach jedem Sprachwechsel auf der alten Sprache
        // stehen, waehrend der Rest der Seite umschaltete. Beide bleiben
        // registriert, falls jemand spaeter auf window verschickt;
        // refresh() ist idempotent.
        document.addEventListener('languageChanged', function () { window.DsNav.refresh(); });
        window.addEventListener('languageChanged', function () { window.DsNav.refresh(); });

        formatMarke();
        document.addEventListener('languageChanged', formatMarke);

        var active = document.querySelector('.tab-content.active');
        onTab(active ? active.id : 'current-meta');
    }

    // Das Formatkuerzel neben der Ueberschrift der Meta-Ansicht.
    //
    // Die Ueberschrift hiess bis zum 30.08.2026 "Limitless Online
    // Vergleich" — das ist die Quelle, nicht der Inhalt, und die Quelle
    // steht ohnehin eine Zeile tiefer im Ausweis. Was der Leser sucht,
    // ist das Format. Es kommt aus derselben Stelle wie ueberall sonst
    // (window._formatWindow, gespeist aus data/format_window.json), damit
    // die naechste Rotation es mitnimmt statt es stehen zu lassen.
    // UI-43 (28.09.2026): dieselbe Marke steht auch in der Ueberschrift
    // der Deck-Analyse (Global), statt dort „aktuelles Meta“ zu sagen.
    // V2-8: i18n ruft das nach jeder Uebersetzung auf (die Menuepunkte
    // tragen sonst wieder den i18n-Text).
    window.dsFormatMarke = function () { formatMarke(); };
    function formatMarke() {
        var f = formatFor('gl');
        ['cmFormatLabel', 'cmAnalysisFormatLabel'].forEach(function (id) {
            var el = document.getElementById(id);
            if (el) el.textContent = f.label ? ' \u00b7 ' + f.label : '';
        });
        // V2-8 (Hausi 06.10.): die Menuepunkte heissen wie das Format,
        // „Global“ ergibt sich daraus. Ohne bekanntes Format bleibt der
        // Text aus i18n stehen.
        if (!f.label) return;
        var de = (typeof window.getLang !== 'function') || window.getLang() === 'de';
        // UI-112 Etappe 3: die Deck-Analyse ist ein Menuepunkt fuer alle Raeume
        // (Raumwahl steht oben in der Seite) und traegt deshalb kein Format.
        [['menu-btn-current-meta', de ? f.label + ' Meta-Analyse' : f.label + ' meta analysis']
        ].forEach(function (p) {
            var b = document.getElementById(p[0]);
            if (!b) return;
            var l = b.querySelector('.menu-item-label') || b;
            l.textContent = p[1];
        });
    }

    if (document.readyState === 'loading') {
        document.addEventListener('DOMContentLoaded', boot);
    } else {
        boot();
    }
})();
