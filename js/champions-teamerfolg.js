/* ── Champions: Teams nach Erfolg (FE-87, 14.12.2026) ─────────────────
   Liest data/champions_team_erfolg.json (scripts/scrape_champions_teamerfolg.py,
   Quelle Pikalytics Team-Usage) und zeichnet daraus die Ansichten
   „Erfolg" und „Beliebtheit" im Teams-Reiter sowie den Kasten im Pokédex.

   Die Rangregel steht NICHT hier, sondern in den Daten: der Erzeuger
   rechnet die vorsichtige Siegquote (Wilson-Untergrenze) und die
   Mindestzahl steht in _meta.min_einsaetze_rang. Diese Datei sortiert
   nur danach und erfindet keine Zahl.

   artSchluessel() ist spiegelgleich zu art_schluessel() im Erzeuger;
   tests/nebenbereiche/unit/test-champions-teamerfolg.js haelt beide
   gegen dieselben Namen. */
(function () {
    'use strict';

    const URL = 'data/champions_team_erfolg.json';
    let _daten = null;
    let _laden = null;

    function leer() {
        return { _meta: {}, zusammenstellungen: [], kerne4: [], arten: {}, verlauf: [], _fehlt: true };
    }

    function laden() {
        if (_daten) return Promise.resolve(_daten);
        if (_laden) return _laden;
        _laden = fetch(URL + '?t=' + Date.now())
            .then(function (r) { if (!r.ok) throw new Error('HTTP ' + r.status); return r.json(); })
            .then(function (j) { _daten = (j && Array.isArray(j.zusammenstellungen)) ? j : leer(); return _daten; })
            .catch(function (err) {
                console.warn('[Teamerfolg] nicht ladbar', err);
                _daten = leer();
                return _daten;
            });
        return _laden;
    }

    /** „Charizard-Mega-Y" → „charizard", „Indeedee-F" → „indeedeef". */
    function artSchluessel(name) {
        let n = String(name || '').trim();
        n = n.replace(/^mega\s+/i, '');
        n = n.replace(/[-\s]mega(?:[-\s]?[xyz])?$/i, '');
        return n.toLowerCase().replace(/[^a-z0-9]/g, '');
    }

    /** Der Name ohne Mega-Teil: „Charizard-Mega-Y" → „Charizard",
     *  „Tatsugiri-Curly-Mega" → „Tatsugiri-Curly". */
    function ohneMega(name) {
        return String(name || '').trim().replace(/[-\s]mega(?:[-\s]?[xyz])?$/i, '');
    }

    const FORMEN = {
        Hisui: ['Hisui', 'Hisui'], Alola: ['Alola', 'Alola'], Galar: ['Galar', 'Galar'],
        Paldea: ['Paldea', 'Paldea'],
        Eternal: ['Ewig', 'Eternal'], Dusk: ['Zwielicht', 'Dusk'], Midnight: ['Nacht', 'Midnight'],
        Heat: ['Hitze', 'Heat'], Wash: ['Wasch', 'Wash'], Frost: ['Frost', 'Frost'],
        Fan: ['Wirbel', 'Fan'], Mow: ['Schneid', 'Mow'],
        Curly: ['Gebogen', 'Curly'], Droopy: ['Hängend', 'Droopy'], Stretchy: ['Gestreckt', 'Stretchy'],
    };

    /** Anzeigename einer Art aus der Showdown-Schreibweise.
     *  de: „Charizard-Mega-Y" → „Mega-Glurak Y", „Indeedee-F" → „Servol ♀",
     *  „Floette-Eternal" → „Floette (Ewig)". Unbekanntes bleibt englisch. */
    function anzeigeName(name, deMap, lang) {
        const roh = String(name || '').trim();
        if (!roh) return '';
        const de = lang === 'de';
        const karte = deMap || {};
        if (karte[roh]) return de ? karte[roh] : roh;
        const teile = roh.split('-');
        const mi = teile.indexOf('Mega');
        let variante = '';
        let rest = teile;
        if (mi >= 0) {
            const nach = teile.slice(mi + 1);
            if (nach.length && /^[XYZ]$/.test(nach[0])) variante = nach[0];
            rest = teile.slice(0, mi);
        }
        // Laengster bekannter Anfang ist die Art („Kommo-o" ist EIN Name).
        let n = rest.length;
        while (n > 1 && !karte[rest.slice(0, n).join('-')]) n--;
        const basisEn = rest.slice(0, n).join('-');
        const formen = rest.slice(n);
        const basis = de ? (karte[basisEn] || basisEn) : basisEn;
        let weiblich = false;
        const formText = [];
        formen.forEach(function (f) {
            if (f === 'F') { weiblich = true; return; }
            const ue = FORMEN[f];
            formText.push(ue ? ue[de ? 0 : 1] : f);
        });
        let s = mi >= 0 ? (de ? 'Mega-' + basis : 'Mega ' + basis) : basis;
        if (variante) s += ' ' + variante;
        if (weiblich) s += ' ♀';
        if (formText.length) s += ' (' + formText.join(', ') + ')';
        return s;
    }

    const SPIELSTILE = {
        'tailwind':   { de: 'Rückenwind', en: 'Tailwind',
            erkl_de: 'Macht das eigene Team 4 Runden lang doppelt so schnell.',
            erkl_en: "Doubles your team's Speed for 4 turns." },
        'trick-room': { de: 'Bizarroraum', en: 'Trick Room',
            erkl_de: '5 Runden lang greifen die Langsamen zuerst an.',
            erkl_en: 'For 5 turns the slower Pokémon move first.' },
        'sonne':      { de: 'Sonne', en: 'Sun',
            erkl_de: 'Sonnenschein: Feuer-Attacken stärker, Wasser-Attacken schwächer.',
            erkl_en: 'Sun: Fire moves stronger, Water moves weaker.' },
        'regen':      { de: 'Regen', en: 'Rain',
            erkl_de: 'Regen: Wasser-Attacken stärker, Feuer-Attacken schwächer.',
            erkl_en: 'Rain: Water moves stronger, Fire moves weaker.' },
        'sand':       { de: 'Sand', en: 'Sand',
            erkl_de: 'Sandsturm: schadet jede Runde allen außer Gestein, Boden und Stahl; Gestein hält mehr Spezial-Angriffe aus.',
            erkl_en: 'Sandstorm: chips everything but Rock, Ground and Steel each turn; Rock types take less special damage.' },
        'schnee':     { de: 'Schnee', en: 'Snow',
            erkl_de: 'Schnee: Eis-Pokémon halten mehr physische Angriffe aus, Blizzard trifft immer.',
            erkl_en: 'Snow: Ice types take less physical damage, Blizzard never misses.' },
        'perish':     { de: 'Abgesang', en: 'Perish Song',
            erkl_de: 'Abgesang: wer das Lied hört und nicht ausgewechselt wird, ist nach 3 Runden K.O.',
            erkl_en: 'Perish Song: anything that hears it and stays in faints after 3 turns.' },
    };

    const TEXTE = {
        de: {
            ansichtLabel: 'Ansicht',
            erfolg: 'Erfolg', beliebtheit: 'Beliebtheit', neueste: 'Neueste',
            ansichtAria: 'Wie die Teams sortiert werden',
            nurMitCode: 'Nur mit Replika-Code',
            stilAlle: 'Spielstil: alle',
            stilAria: 'Spielstil filtern',
            siegquote: 'Siegquote', einsaetze: 'Einsätze', einsatz: 'Einsatz',
            best: 'bestes Ergebnis',
            platz: 'Platz',
            keinCode: 'kein Code',
            turnierlisteBei: 'Turnierlisten bei Pikalytics',
            ergebnisse: function (n) { return 'Turnierergebnisse (' + n + ')'; },
            leer: 'Die Erfolgsdaten fehlen gerade. Unter „Neueste" stehen alle Replika-Teams.',
            nichts: 'Kein Team passt zu diesen Filtern.',
            mehr: function (n) { return 'Weitere ' + n + ' zeigen'; },
            kopf: function (m) {
                return 'Turnierergebnisse aus ' + zahl(m.teams_gesamt, 'de') + ' Teams, Stand ' + datum(m.quelle_stand || m.erzeugt_am, 'de') + '.';
            },
            erklErfolg: function (min) {
                return 'Siegquote = Siege geteilt durch alle Spiele der Turnierteams mit genau diesen sechs Pokémon. Gereiht ab '
                    + min + ' Einsätzen nach der vorsichtigen Untergrenze, damit ein Glückstreffer mit wenigen Spielen nicht oben steht.';
            },
            erklBeliebtheit: 'Wie oft genau diese sechs Pokémon in Turnieren gespielt wurden.',
            quelle: 'Quelle',
            kerneTitel: 'Stärkste Vierer-Kerne',
            kerneErkl: function (min) { return 'Vier Pokémon, die zusammen in mindestens ' + min + ' Turnierteams standen, egal mit welchen zwei weiteren.'; },
            kerneMitCode: 'Kerne, zu denen es einen Replika-Code gibt',
            kernOhneCode: 'noch kein Code mit diesem Kern',
            teams: 'Teams',
            trendsTitel: 'Trends',
            trendsWarten: function (tage) { return 'Trends erscheinen, sobald sieben Tage Verlauf vorliegen (bisher ' + tage + (tage === 1 ? ' Tag' : ' Tage') + ').'; },
            auf: 'Aufsteiger', ab: 'Absteiger', anteil: 'Anteil der Teams',
            pdTitel: 'Turniererfolg',
            pdQuote: 'Siegquote der Teams',
            pdIn: 'in Teams',
            pdVon: 'von',
            pdBilanz: 'Bilanz',
            pdKeine: function (n) { return 'In keinem der ' + n + ' Turnierteams.'; },
            pdHinweis: 'Siegquote aller Turnierteams mit diesem Pokémon, alle Formen zusammen (auch Mega).',
        },
        en: {
            ansichtLabel: 'View',
            erfolg: 'Success', beliebtheit: 'Popularity', neueste: 'Newest',
            ansichtAria: 'How teams are sorted',
            nurMitCode: 'Replica code only',
            stilAlle: 'Play style: all',
            stilAria: 'Filter by play style',
            siegquote: 'win rate', einsaetze: 'entries', einsatz: 'entry',
            best: 'best result',
            platz: 'Place',
            keinCode: 'no code',
            turnierlisteBei: 'Tournament lists on Pikalytics',
            ergebnisse: function (n) { return 'Tournament results (' + n + ')'; },
            leer: 'Success data is missing right now. "Newest" lists all replica teams.',
            nichts: 'No team matches these filters.',
            mehr: function (n) { return 'Show ' + n + ' more'; },
            kopf: function (m) {
                return 'Tournament results from ' + zahl(m.teams_gesamt, 'en') + ' teams, as of ' + datum(m.quelle_stand || m.erzeugt_am, 'en') + '.';
            },
            erklErfolg: function (min) {
                return 'Win rate = wins divided by all games of the tournament teams with exactly these six Pokémon. Ranked from '
                    + min + ' entries by the cautious lower bound, so a lucky run with few games does not top the list.';
            },
            erklBeliebtheit: 'How often exactly these six Pokémon were played in tournaments.',
            quelle: 'Source',
            kerneTitel: 'Strongest cores of four',
            kerneErkl: function (min) { return 'Four Pokémon that stood together in at least ' + min + ' tournament teams, whatever the other two.'; },
            kerneMitCode: 'Cores with a replica code',
            kernOhneCode: 'no code with this core yet',
            teams: 'teams',
            trendsTitel: 'Trends',
            trendsWarten: function (tage) { return 'Trends appear once seven days of history exist (so far ' + tage + (tage === 1 ? ' day' : ' days') + ').'; },
            auf: 'Rising', ab: 'Falling', anteil: 'share of teams',
            pdTitel: 'Tournament success',
            pdQuote: 'Win rate of teams',
            pdIn: 'in teams',
            pdVon: 'of',
            pdBilanz: 'Record',
            pdKeine: function (n) { return 'In none of the ' + n + ' tournament teams.'; },
            pdHinweis: 'Win rate of all tournament teams with this Pokémon, all forms together (Mega included).',
        },
    };

    function texte(lang) { return TEXTE[lang === 'de' ? 'de' : 'en']; }

    function zahl(n, lang) {
        const x = Number(n);
        if (!isFinite(x)) return '–';
        return x.toLocaleString(lang === 'de' ? 'de-DE' : 'en-US');
    }
    function prozent(n, lang) {
        const x = Number(n);
        if (!isFinite(x)) return '–';
        return x.toLocaleString(lang === 'de' ? 'de-DE' : 'en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 }) + ' %';
    }
    function datum(roh, lang) {
        const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(String(roh || ''));
        if (!m) return String(roh || '');
        return lang === 'de' ? m[3] + '.' + m[2] + '.' + m[1] : m[1] + '-' + m[2] + '-' + m[3];
    }

    function artenVon(z) {
        return (z.pokemon || []).map(function (p) { return artSchluessel(p.name); });
    }

    /** Rangliste einer Ansicht — VOR den Filtern, damit ein Platz beim
     *  Filtern seine Nummer behaelt. Erfolg: nur ab der Mindestzahl aus
     *  den Daten, nach Wilson-Untergrenze; Beliebtheit: nach Einsaetzen. */
    function rangliste(daten, ansicht) {
        const meta = (daten && daten._meta) || {};
        const min = Number(meta.min_einsaetze_rang) || 10;
        const alle = (daten && daten.zusammenstellungen) || [];
        let liste;
        if (ansicht === 'erfolg') {
            liste = alle.filter(function (z) { return (z.einsaetze || 0) >= min; })
                .sort(function (a, b) {
                    return (b.wilson_unten - a.wilson_unten) || (b.einsaetze - a.einsaetze);
                });
        } else {
            liste = alle.slice().sort(function (a, b) {
                return (b.einsaetze - a.einsaetze) || (b.wilson_unten - a.wilson_unten);
            });
        }
        return liste.map(function (z, i) { return { rang: i + 1, z: z }; });
    }

    /** Filter: nurMitCode, spielstil (Schluessel) und arten (Namen in
     *  beliebiger Schreibweise; ALLE muessen im Team stehen). */
    function filtern(rang, f) {
        f = f || {};
        const gesucht = (f.arten || []).map(artSchluessel).filter(Boolean);
        return rang.filter(function (e) {
            const z = e.z;
            if (f.nurMitCode && !(z.codes && z.codes.length)) return false;
            if (f.spielstil && (z.spielstil || []).indexOf(f.spielstil) === -1) return false;
            if (gesucht.length) {
                const da = artenVon(z);
                for (let i = 0; i < gesucht.length; i++) if (da.indexOf(gesucht[i]) === -1) return false;
            }
            return true;
        });
    }

    /** Arten fuer den Artenwaehler: Name ohne Mega, Zahl der
     *  Zusammenstellungen, in denen sie steht. */
    function artenListe(rang) {
        const m = new Map();
        rang.forEach(function (e) {
            const gesehen = {};
            (e.z.pokemon || []).forEach(function (p) {
                const name = ohneMega(p.name);
                const k = artSchluessel(name);
                if (!k || gesehen[k]) return;
                gesehen[k] = 1;
                const alt = m.get(k);
                m.set(k, { name: alt ? alt.name : name, zahl: (alt ? alt.zahl : 0) + 1 });
            });
        });
        return Array.from(m.values()).sort(function (a, b) { return a.name.localeCompare(b.name); });
    }

    /** Anzeigenamen der Artschluessel (fuer die Kerne). */
    function schluesselNamen(daten) {
        const m = {};
        ((daten && daten.zusammenstellungen) || []).forEach(function (z) {
            (z.pokemon || []).forEach(function (p) {
                const k = artSchluessel(p.name);
                if (k && !m[k]) m[k] = ohneMega(p.name);
            });
        });
        return m;
    }

    /** Auf- und Absteiger. Null, solange weniger als sieben Tage Verlauf
     *  vorliegen — eine Bewegung ueber zwei Tage ist Rauschen. */
    function trends(verlauf, n) {
        const v = (verlauf || []).filter(function (x) { return x && x.datum && x.anteil; })
            .sort(function (a, b) { return a.datum < b.datum ? -1 : 1; });
        if (v.length < 7) return { tage: v.length, auf: null, ab: null };
        const neu = v[v.length - 1];
        const alt = v[v.length - 7];
        const d = [];
        Object.keys(neu.anteil).forEach(function (k) {
            if (alt.anteil[k] == null) return;
            d.push({ art: k, jetzt: neu.anteil[k], vorher: alt.anteil[k], diff: Math.round((neu.anteil[k] - alt.anteil[k]) * 100) / 100 });
        });
        n = n || 5;
        return {
            tage: v.length,
            auf: d.filter(function (x) { return x.diff > 0; }).sort(function (a, b) { return b.diff - a.diff; }).slice(0, n),
            ab: d.filter(function (x) { return x.diff < 0; }).sort(function (a, b) { return a.diff - b.diff; }).slice(0, n),
        };
    }

    // ── Zeichnen ────────────────────────────────────────────────────
    // h = { esc, icon(name), deMap, lang }

    function stilChips(z, h) {
        const L = h.lang === 'de' ? 'de' : 'en';
        return (z.spielstil || []).map(function (s) {
            const st = SPIELSTILE[s];
            if (!st) return '';
            return '<button type="button" class="sq-erfolg-stil" data-stil="' + h.esc(s) + '" aria-expanded="false">'
                + h.esc(st[L]) + '</button>';
        }).join('');
    }

    function codeKnopf(c, h) {
        return '<button class="side-quest-copy-btn" type="button" data-code="' + h.esc(c.code) + '"'
            + ' title="' + h.esc(c.quelle || '') + '">'
            + '<span class="side-quest-copy-label">Replica</span>'
            + '<span class="side-quest-copy-code">' + h.esc(c.code) + '</span>'
            + '<span class="side-quest-copy-icon" aria-hidden="true">📋</span></button>';
    }

    function karteHtml(e, ansicht, h) {
        const T = texte(h.lang);
        const z = e.z;
        const mons = (z.pokemon || []).map(function (p) {
            return '<span class="sq-erfolg-mon">' + h.icon(p.name)
                + '<span class="sq-erfolg-mon-name">' + h.esc(anzeigeName(p.name, h.deMap, h.lang)) + '</span></span>';
        }).join('');
        const zahlen = '<b>' + h.esc(prozent(z.siegquote, h.lang)) + '</b> ' + h.esc(T.siegquote)
            + ' · ' + h.esc(String(z.siege)) + '–' + h.esc(String(z.niederlagen))
            + ' · ' + h.esc(zahl(z.einsaetze, h.lang)) + ' ' + h.esc(z.einsaetze === 1 ? T.einsatz : T.einsaetze);
        const bp = z.beste_platzierung;
        const best = bp ? '<div class="sq-erfolg-best">' + h.esc(T.best) + ': ' + h.esc(T.platz) + ' ' + h.esc(String(bp.platz))
            + (bp.bilanz ? ' (' + h.esc(bp.bilanz) + ')' : '') + (bp.turnier ? ', ' + h.esc(bp.turnier) : '') + '</div>' : '';
        const codes = (z.codes || []).slice(0, 3);
        const codeHtml = codes.length
            ? codes.map(function (c) { return codeKnopf(c, h); }).join('')
            : '<span class="sq-erfolg-ohne">' + h.esc(T.keinCode) + '</span> '
              + '<a class="sq-erfolg-link" href="https://www.pikalytics.com/team-usage" target="_blank" rel="noopener">'
              + h.esc(T.turnierlisteBei) + '</a>';
        const teams = (z.teams || []);
        const liste = teams.length ? '<details class="sq-erfolg-teams"><summary>' + h.esc(T.ergebnisse(teams.length)) + '</summary><ul>'
            + teams.map(function (t) {
                return '<li>' + h.esc(T.platz) + ' ' + h.esc(String(t.platz)) + (t.bilanz ? ' · ' + h.esc(t.bilanz) : '')
                    + (t.spieler ? ' · ' + h.esc(t.spieler) : '') + (t.turnier ? ' · ' + h.esc(t.turnier) : '') + '</li>';
            }).join('') + '</ul></details>' : '';
        const chips = stilChips(z, h);
        return '<article class="sq-erfolg-karte" data-schluessel="' + h.esc(z.schluessel || '') + '">'
            + '<div class="sq-erfolg-kopf"><span class="sq-erfolg-rang">' + h.esc(String(e.rang)) + '</span>'
            + '<div class="sq-erfolg-mons">' + mons + '</div></div>'
            + '<div class="sq-erfolg-zahlen">' + zahlen + '</div>'
            + (chips ? '<div class="sq-erfolg-stile">' + chips + '</div><p class="sq-erfolg-erkl" hidden></p>' : '')
            + best
            + '<div class="sq-erfolg-codes">' + codeHtml + '</div>'
            + liste
            + '</article>';
    }

    function kernHtml(k, namen, h) {
        const T = texte(h.lang);
        const mons = (k.arten || []).map(function (a) {
            const n = namen[a] || a;
            return '<span class="sq-erfolg-mon">' + h.icon(n) + '<span class="sq-erfolg-mon-name">'
                + h.esc(anzeigeName(n, h.deMap, h.lang)) + '</span></span>';
        }).join('');
        const codes = (k.codes || []).slice(0, 3);
        return '<article class="sq-erfolg-karte sq-erfolg-kern">'
            + '<div class="sq-erfolg-mons">' + mons + '</div>'
            + '<div class="sq-erfolg-zahlen"><b>' + h.esc(prozent(k.siegquote, h.lang)) + '</b> ' + h.esc(T.siegquote)
            + ' · ' + h.esc(String(k.siege)) + '–' + h.esc(String(k.niederlagen))
            + ' · ' + h.esc(zahl(k.einsaetze, h.lang)) + ' ' + h.esc(T.teams) + '</div>'
            + '<div class="sq-erfolg-codes">' + (codes.length
                ? codes.map(function (c) { return codeKnopf(c, h); }).join('')
                : '<span class="sq-erfolg-ohne">' + h.esc(T.kernOhneCode) + '</span>') + '</div>'
            + '</article>';
    }

    function kerneHtml(daten, h) {
        const T = texte(h.lang);
        const meta = daten._meta || {};
        const min = Number(meta.min_einsaetze_rang) || 10;
        const kerne = (daten.kerne4 || []).slice().sort(function (a, b) { return b.wilson_unten - a.wilson_unten; });
        if (!kerne.length) return '';
        const namen = schluesselNamen(daten);
        const stark = kerne.slice(0, 4);
        const mitCode = kerne.filter(function (k) { return k.codes && k.codes.length; }).slice(0, 4);
        return '<section class="sq-erfolg-block">'
            + '<h3 class="sq-erfolg-titel">' + h.esc(T.kerneTitel) + '</h3>'
            + '<p class="sq-erfolg-hinweis">' + h.esc(T.kerneErkl(min)) + '</p>'
            + '<div class="sq-erfolg-liste">' + stark.map(function (k) { return kernHtml(k, namen, h); }).join('') + '</div>'
            + (mitCode.length ? '<h3 class="sq-erfolg-titel">' + h.esc(T.kerneMitCode) + '</h3>'
                + '<div class="sq-erfolg-liste">' + mitCode.map(function (k) { return kernHtml(k, namen, h); }).join('') + '</div>' : '')
            + '</section>';
    }

    function trendsHtml(daten, h) {
        const T = texte(h.lang);
        const tr = trends(daten.verlauf);
        let inhalt;
        if (!tr.auf) {
            inhalt = '<p class="sq-erfolg-hinweis">' + h.esc(T.trendsWarten(tr.tage)) + '</p>';
        } else {
            const namen = schluesselNamen(daten);
            const zeile = function (x) {
                const n = namen[x.art] || x.art;
                return '<li>' + h.icon(n) + h.esc(anzeigeName(n, h.deMap, h.lang)) + ' '
                    + h.esc((x.diff > 0 ? '+' : '') + prozent(x.diff, h.lang)) + '</li>';
            };
            inhalt = '<div class="sq-erfolg-trends"><div><h4>' + h.esc(T.auf) + '</h4><ul>' + tr.auf.map(zeile).join('')
                + '</ul></div><div><h4>' + h.esc(T.ab) + '</h4><ul>' + tr.ab.map(zeile).join('') + '</ul></div></div>'
                + '<p class="sq-erfolg-hinweis">' + h.esc(T.anteil) + '</p>';
        }
        return '<section class="sq-erfolg-block"><h3 class="sq-erfolg-titel">' + h.esc(T.trendsTitel) + '</h3>' + inhalt + '</section>';
    }

    /** Die ganze Ansicht ohne Leisten. z = { ansicht, nurMitCode,
     *  spielstil, arten, sichtbar }. Liefert { html, treffer, gesamt }. */
    function ansichtHtml(daten, z, h) {
        const T = texte(h.lang);
        if (!daten || daten._fehlt || !(daten.zusammenstellungen || []).length) {
            return { html: '<div class="side-quest-empty"><p>' + h.esc(T.leer) + '</p></div>', treffer: 0, gesamt: 0 };
        }
        const meta = daten._meta || {};
        const min = Number(meta.min_einsaetze_rang) || 10;
        const rang = rangliste(daten, z.ansicht);
        const treffer = filtern(rang, z);
        const sichtbar = Math.max(1, z.sichtbar || 30);
        const karten = treffer.slice(0, sichtbar).map(function (e) { return karteHtml(e, z.ansicht, h); }).join('');
        const rest = treffer.length - sichtbar;
        const quelle = '<p class="sq-erfolg-quelle">' + h.esc(T.kopf(meta)) + ' ' + h.esc(T.quelle) + ': '
            + '<a href="' + h.esc(meta.quelle_url || 'https://www.pikalytics.com/team-usage') + '" target="_blank" rel="noopener">'
            + h.esc(meta.quelle || 'Pikalytics') + '</a></p>';
        const erkl = '<p class="sq-erfolg-hinweis">' + h.esc(z.ansicht === 'erfolg' ? T.erklErfolg(min) : T.erklBeliebtheit) + '</p>';
        const html = quelle + erkl
            + (treffer.length
                ? '<div class="sq-erfolg-liste">' + karten + '</div>'
                  + (rest > 0 ? '<button type="button" class="sq-erfolg-mehr" data-erfolg-mehr>' + h.esc(T.mehr(Math.min(30, rest))) + '</button>' : '')
                : '<p class="side-quest-filter-none">' + h.esc(T.nichts) + '</p>')
            + (z.ansicht === 'erfolg' ? kerneHtml(daten, h) + trendsHtml(daten, h) : '');
        return { html: html, treffer: treffer.length, gesamt: rang.length };
    }

    /** Ansichtsleiste: drei Knoepfe im Stil der Quellenleiste. */
    function leisteHtml(ansicht, h) {
        const T = texte(h.lang);
        const knopf = function (id) {
            const an = id === ansicht;
            return '<button class="side-quest-quelle-btn' + (an ? ' is-active' : '') + '" type="button" data-ansicht="' + id + '"'
                + ' aria-pressed="' + (an ? 'true' : 'false') + '">' + h.esc(T[id]) + '</button>';
        };
        return '<div class="side-quest-quellen sq-erfolg-ansicht" role="group" aria-label="' + h.esc(T.ansichtAria) + '">'
            + '<span class="side-quest-quellen-label">' + h.esc(T.ansichtLabel) + '</span>'
            + knopf('erfolg') + knopf('beliebtheit') + knopf('neueste') + '</div>';
    }

    /** Filterzeile der Erfolgsansichten: Code-Schalter und Spielstil. */
    function filterHtml(daten, z, treffer, gesamt, h) {
        const T = texte(h.lang);
        const L = h.lang === 'de' ? 'de' : 'en';
        const vorhanden = {};
        ((daten && daten.zusammenstellungen) || []).forEach(function (x) {
            (x.spielstil || []).forEach(function (s) { vorhanden[s] = 1; });
        });
        const opts = Object.keys(SPIELSTILE).filter(function (s) { return vorhanden[s]; }).map(function (s) {
            return '<option value="' + s + '"' + (z.spielstil === s ? ' selected' : '') + '>' + h.esc(SPIELSTILE[s][L]) + '</option>';
        }).join('');
        return '<div class="sq-erfolg-filter">'
            + '<label class="side-quest-nurcode"><input type="checkbox" data-nur-mit-code' + (z.nurMitCode ? ' checked' : '') + '>'
            + '<span>' + h.esc(T.nurMitCode) + '</span>'
            + '<span class="side-quest-nurcode-zahl">' + h.esc(String(treffer)) + ' / ' + h.esc(String(gesamt)) + '</span></label>'
            + '<select class="sq-erfolg-stilwahl" data-spielstil aria-label="' + h.esc(T.stilAria) + '">'
            + '<option value="">' + h.esc(T.stilAlle) + '</option>' + opts + '</select>'
            + '</div>';
    }

    /** Kasten im Pokédex. e = Pokédex-Eintrag. */
    function pokedexKastenHtml(e, h) {
        const d = _daten;
        if (!d || d._fehlt || !e) return '';
        const T = texte(h.lang);
        const meta = d._meta || {};
        const k = artSchluessel((e.meta && e.meta.slug) || e.en);
        const w = (d.arten || {})[k];
        const gesamt = zahl(meta.teams_gesamt, h.lang);
        const quelle = '<p class="sqp-attr">' + h.esc(T.quelle) + ': ' + h.esc(meta.quelle || 'Pikalytics')
            + (meta.format_label ? ', „' + h.esc(meta.format_label) + '“' : '')
            + ', ' + h.esc(datum(meta.quelle_stand || meta.erzeugt_am, h.lang)) + '</p>';
        const inhalt = w
            ? '<div class="sq-erfolg-pd-werte">'
                + '<div><span class="sq-erfolg-pd-lbl">' + h.esc(T.pdQuote) + '</span><b>' + h.esc(prozent(w.siegquote, h.lang)) + '</b></div>'
                + '<div><span class="sq-erfolg-pd-lbl">' + h.esc(T.pdIn) + '</span><b>' + h.esc(zahl(w.einsaetze, h.lang)) + ' ' + h.esc(T.pdVon) + ' ' + h.esc(gesamt) + '</b></div>'
                + '<div><span class="sq-erfolg-pd-lbl">' + h.esc(T.pdBilanz) + '</span><b>' + h.esc(zahl(w.siege, h.lang)) + '–' + h.esc(zahl(w.niederlagen, h.lang)) + '</b></div>'
              + '</div><p class="sq-erfolg-hinweis">' + h.esc(T.pdHinweis) + '</p>'
            : '<p class="sq-erfolg-hinweis">' + h.esc(T.pdKeine(gesamt)) + '</p>';
        return '<div class="sqp-d-sec sq-erfolg-pd"><h4 class="sqp-d-sec-title">' + h.esc(T.pdTitel) + '</h4>' + inhalt + quelle + '</div>';
    }

    /** Spielstil-Knoepfe: Antippen zeigt die Erklaerung unter der Karte. */
    function verdrahteStile(host, lang) {
        const L = lang === 'de' ? 'de' : 'en';
        host.querySelectorAll('.sq-erfolg-stil').forEach(function (btn) {
            btn.addEventListener('click', function () {
                const karte = btn.closest('.sq-erfolg-karte');
                const ziel = karte && karte.querySelector('.sq-erfolg-erkl');
                if (!ziel) return;
                const offen = btn.getAttribute('aria-expanded') === 'true';
                karte.querySelectorAll('.sq-erfolg-stil').forEach(function (b) { b.setAttribute('aria-expanded', 'false'); });
                if (offen) { ziel.hidden = true; ziel.textContent = ''; return; }
                const st = SPIELSTILE[btn.getAttribute('data-stil')];
                if (!st) return;
                btn.setAttribute('aria-expanded', 'true');
                ziel.textContent = st[L] + ': ' + st['erkl_' + L];
                ziel.hidden = false;
            });
        });
    }

    window.ChampionsTeamerfolg = {
        laden: laden,
        daten: function () { return _daten; },
        artSchluessel: artSchluessel,
        ohneMega: ohneMega,
        anzeigeName: anzeigeName,
        rangliste: rangliste,
        filtern: filtern,
        artenListe: artenListe,
        trends: trends,
        SPIELSTILE: SPIELSTILE,
        ansichtHtml: ansichtHtml,
        leisteHtml: leisteHtml,
        filterHtml: filterHtml,
        pokedexKastenHtml: pokedexKastenHtml,
        verdrahteStile: verdrahteStile,
        _setzeDaten: function (d) { _daten = d; },
    };
})();
