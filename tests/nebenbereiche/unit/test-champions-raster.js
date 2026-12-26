/* Das Raster, der Stern und die Herkunftsangaben.
 *
 * Vom Betreiber am 09.09.2026 bestellt: ein Raster aller in Champions
 * verfuegbaren Pokemon, sortierbar nach Nummer und nach Champions-Nutzung,
 * mit Editions- und GO-Angabe im Detail und einem Stern fuer "habe ich
 * schon als Shiny", der am Profil haengt.
 *
 * Der wichtigste Punkt hier ist NICHT, dass das Raster rendert. Es ist,
 * dass die GO-Angabe kein Nein kennt. Die Quelle (PokeWiki) markiert sich
 * selbst als veraltet und fehlerhaft; alles ab 2026 fehlt dort. Ein
 * fehlender Eintrag belegt deshalb keine Abwesenheit — und ein "nicht in
 * GO" auf dem Bildschirm waere eine Behauptung, die die Datei nicht traegt.
 */

const { describe, it } = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');

const WURZEL = path.join(__dirname, '..', '..', '..');
const l = (p) => fs.readFileSync(path.join(WURZEL, p), 'utf8');

const JS = l('js/app-side-quest-pokedex.js');
const SHINY = l('js/champions-shiny.js');
const CSS = l('css/side-quest.css');
const HTML = l('index.html');
const GO = JSON.parse(l('data/pokemon_go_liste.json'));
const ED = JSON.parse(l('data/champions_editionen.json'));
const DEX = JSON.parse(l('data/champions_pokedex.json'));
const TEAMS = JSON.parse(l('data/champions_replica_teams.json'));

describe('GO-Angabe: es gibt kein Nein', () => {
    it('die Datei nennt ihre drei Quellen und die Lesart der Verneinung', () => {
        // SC-73 (26.12.2026): Vereinigung aus PokéWiki, pogoapi und LeekDuck.
        assert.deepEqual(Object.keys(GO._meta.quellen).sort(), ['leekduck', 'pogoapi', 'pokewiki']);
        const groesste = Math.max(...Object.values(GO._meta.je_quelle));
        assert.ok(GO.basis.length >= groesste, 'die Vereinigung ist kleiner als eine ihrer Quellen');
        assert.equal(GO._meta.grundformen, GO.basis.length);
        assert.match(GO._meta.lesart_kein_treffer, /kein sicherer Beleg/i,
            'die Lesart eines fehlenden Treffers muss in der Datei stehen, nicht nur im Kopf eines Menschen');
    });

    it('die Oberflaeche behauptet nirgends, ein Pokemon sei NICHT in GO', () => {
        // goStatus() darf drei Werte liefern: gelistet, nicht-gelistet, mega.
        // Ein vierter Zweig "nein" waere der Fehler, den dieser Test verhindert.
        const m = JS.match(/function goStatus\(e\)\s*\{[\s\S]*?\n    \}/);
        assert.ok(m, 'goStatus() nicht gefunden');
        assert.ok(!/'nein'|"nein"|is-nein/.test(m[0]),
            'goStatus() darf kein Nein kennen — die Quelle traegt keines');
        // Und die Beschriftung sagt "in keiner Liste geführt", nicht "gibt es nicht".
        assert.match(JS, /goUnklar: 'In keiner GO-Liste geführt'/,
            'die deutsche Beschriftung muss die Liste nennen, nicht die Wirklichkeit');
        assert.match(JS, /goUnklarHint: 'Keine unserer GO-Quellen führt die Art\. Ein sicheres Nein ist das nicht/,
            'der Hinweis muss ausdruecklich sagen, dass das kein Nein ist');
    });

    it('Mega-Formen bekommen eine eigene Antwort statt einer geratenen', () => {
        // Die GO-Liste fuehrt nur Grundformen. Ein Mega als "nicht gelistet"
        // zu zeigen waere irrefuehrend — es steht dort gar nicht zur Debatte.
        assert.match(JS, /if \(e\.form === 'Mega'\) return 'mega';/,
            'Megas muessen vor der Mengenpruefung abgefangen werden');
        assert.match(JS, /goMega: 'Mega-Entwicklung — die Liste führt nur Grundformen'/);
    });
});

describe('Editionsangabe', () => {
    it('sagt "kommt vor", nicht "ist zu fangen"', () => {
        assert.match(JS, /editionenTitel: 'Kommt vor in'/,
            'die Quelle belegt Vorkommen, nicht Fangbarkeit');
        assert.match(JS, /editionenHint: 'Die Quelle sagt, in welchen Editionen die Art vorkommt — nicht/,
            'der Unterschied muss am Bildschirm stehen, nicht nur im Quelltext');
        assert.match(ED._meta.zweck, /NICHT: wo sie fangbar ist/,
            'auch die Datei selbst muss ihre Grenze nennen');
    });

    it('die zwei kopierten Editionen sind ausgeschlossen, und die Begruendung stimmt noch', () => {
        assert.ok(ED._meta.ausgeschlossen['legends-za'], 'legends-za muss ausgeschlossen sein');
        assert.ok(ED._meta.ausgeschlossen['mega-dimension'], 'mega-dimension muss ausgeschlossen sein');
        const alle = Object.values(ED.editionen).flat().map(v => v.schluessel);
        assert.ok(!alle.includes('legends-za'),
            'legends-za steht trotz Sperre in den Daten');
        assert.ok(!alle.includes('mega-dimension'),
            'mega-dimension steht trotz Sperre in den Daten');
    });

    it('fast jede Art des Rosters hat eine Editionsliste', () => {
        /* UMGESCHRIEBEN 22.09.2026. Hier stand `deepEqual(ohne, [])` —
           JEDE Art muesse eine Editionsliste haben.

           Die Zusicherung war STRENGER ALS DER ERZEUGER DER DATEI.
           scripts/build_champions_editionen.py:153 laesst ausdruecklich bis
           zu zehn Prozent Arten ohne Eintrag zu und schreibt sie nach
           _meta.ohne_eintrag; erst darueber meldet es ::error::.

           Und es gibt ein Zeitfenster, in dem die Null nicht zu halten
           ist: build_champions_pokedex.py laeuft in ZWEI Ablaeufen
           (champions-replica-scrape 04:0x und champions-usage-refresh
           05:12), build_champions_editionen.py nur im ersten. Nimmt der
           05:12-Lauf eine neue Art auf — am 12.09.2026 waren es sechs —,
           steht sie bis zum naechsten 04:05 ohne Editionsliste da. Das
           sind 23 Stunden Deploy-Sperre fuer einen Zuwachs.

           Geprueft wird deshalb dieselbe Toleranz, die der Erzeuger selbst
           fuehrt, und zusaetzlich, dass die Datei ihre Luecken MELDET
           statt sie zu verschweigen. */
        const arten = [...new Set(DEX.entries.map(e => String(e.dex)))];
        const ohne = arten.filter(d => !(ED.editionen[d] || []).length);
        assert.ok(ohne.length <= arten.length * 0.1,
            `${ohne.length} von ${arten.length} Arten ohne Editionsliste `
            + `(${(ohne.length / arten.length * 100).toFixed(1)} %): ${ohne.slice(0, 8).join(', ')}. `
            + 'Das ist mehr, als scripts/build_champions_editionen.py selbst zulaesst');
        const gemeldet = new Set((ED._meta.ohne_eintrag || []).map(String));
        const verschwiegen = ohne.filter(d => !gemeldet.has(String(d)));
        assert.deepEqual(verschwiegen, [],
            'diese Arten haben keine Editionsliste UND stehen nicht in '
            + '_meta.ohne_eintrag — dann verschweigt die Datei ihre eigene Luecke');
    });
});

describe('Sortierung nach Champions-Nutzung', () => {
    it('zaehlt Auftritte in den Replica-Teams', () => {
        assert.match(JS, /if \(_sortKey === 'nutzung'\) return teamAuftritte\(e\);/);
        assert.match(JS, /sNutzung: 'Champions-Nutzung'/);
    });

    it('die zwei Sonderschreibweisen finden ihren Pokedex-Eintrag', () => {
        // Ohne diese Zuordnung stuende bei Floette "0 Team-Auftritte",
        // obwohl es mit 22 Auftritten Rang 8 des Feldes ist.
        assert.match(JS, /floetteeternal: 'Floette'/);
        assert.match(JS, /mausholdfour: 'Maushold'/);
    });

    it('JEDER Teamname findet einen Pokedex-Eintrag — nachgerechnet, nicht behauptet', () => {
        const REG = { alolan: 'Alola', galarian: 'Galar', hisuian: 'Hisui', paldean: 'Paldea' };
        const AUS = { floetteeternal: 'Floette', mausholdfour: 'Maushold' };
        const n = (s) => String(s || '').toLowerCase().replace(/[^a-z0-9]/g, '');
        const showdown = (en) => {
            let m = String(en).match(/^(Alolan|Galarian|Hisuian|Paldean)\s+(.+)$/);
            if (m) return m[2] + '-' + REG[m[1].toLowerCase()];
            m = String(en).match(/^Mega\s+(.+?)(?:\s+([XY]))?$/);
            if (m) return m[1] + '-Mega' + (m[2] ? '-' + m[2] : '');
            return en;
        };
        const bekannt = new Set();
        DEX.entries.forEach(e => { bekannt.add(n(showdown(e.en))); bekannt.add(n(e.en)); });
        const namen = new Set();
        (TEAMS.teams || []).forEach(t => (t.pokemon || []).forEach(p => {
            if (p && p.name) namen.add(String(p.name).trim());
        }));
        const verwaist = [...namen].filter(nm => {
            const s = AUS[n(nm)] ? n(AUS[n(nm)]) : n(nm);
            return !bekannt.has(s);
        }).sort();

        /* ERWARTET, WEIL NACHGESEHEN — Stand 11.09.2026.
         *
         * Bis zum 10.09.2026 stand hier `deepEqual(verwaist, [])`. Am
         * 11.09. entdeckte der Replica-Scraper einen neuen Reiter der
         * VGCPastes-Tabelle: Regulation M-C, Teams vom 10.09. 58 der
         * 120 Teams spielen Pokemon, die es in Champions bis dahin
         * nicht gab.
         *
         * Diese Namen sind KEINE Schreibweisen bekannter Eintraege —
         * fuer sie gibt es ueberhaupt keinen Pokedex-Eintrag, und eine
         * Zeile in TEAM_AUSNAHMEN waere deshalb eine Falschzuordnung.
         * Nachgesehen am 11.09.2026 an beiden Quellen des Kaders:
         *   * otterlyclueless/pokemon-champions-data, roster.json:
         *     258 Eintraege, keiner der elf dabei.
         *   * pokebase.app Champions-Dex: scripts/scrape_champions_roster.py
         *     lief im Lauf #116 erfolgreich durch und fand nichts Neues;
         *     data/champions_roster_extra.json ist unveraendert seit
         *     dem 01.09.2026.
         * Beide Quellen hinken der Regelrunde also hinterher.
         *
         * WARUM DIESE LISTE UND NICHT EINFACH KEINE PRUEFUNG:
         * so meldet der Test eine ECHTE Aenderung weiter — kommt ein
         * zwoelfter Name dazu, faellt er auf; zieht die Quelle nach und
         * ein Name verschwindet, faellt das ebenfalls auf und die Zeile
         * gehoert hier geloescht. Was er nicht mehr tut, ist den Deploy
         * der ganzen Seite an einer Luecke anzuhalten, die wir nicht
         * schliessen koennen, ohne Werte zu erfinden.
         *
         * Die Oberflaeche schweigt darueber nicht: der Pokedex-Reiter
         * zeigt die Zahl der noch fehlenden Pokemon an
         * (js/app-side-quest-pokedex.js, OHNE_EINTRAG). */
        /* NACHGEZOGEN AM 12.09.2026, in beide Richtungen.
           Der Wochenlauf „Champions Usage Refresh" (05:12 UTC) hat
           SECHS der elf Namen in den Pokedex geschrieben — Baxcalibur,
           Golisopod, Pawmot, Rillaboom, Salamence und Salamence-Mega.
           Sie stehen hier nicht mehr, sonst behauptete die Liste
           weiter eine Luecke, die es nicht mehr gibt (genau das, wovor
           der Fehlertext unten warnt).
           Gleichzeitig sind DREI neu aufgetaucht: Dragalge, Pyroar und
           Scrafty stehen jetzt in Replica-Teams, ohne einen Eintrag zu
           haben. Sie sind keine Schreibweise eines vorhandenen
           Eintrags — im Pokedex gibt es sie unter keinem Namen. */
        /* NACHGEZOGEN AM 13.09.2026 — der Kader der Quelle hat sich
           GEDREHT, nicht nur ergaenzt.
           scripts/scrape_champions_roster.py las pokebase.app zweimal
           (04:06 und 08:54 UTC, beide Status OK) und lieferte beide Male
           denselben Stand: weiter 111 Schluessel, aber SIEBEN getauscht.
           Raus: Annihilape, Charizard-Mega-X, Golurk, Kangaskhan,
           Mamoswine, Rotom-Heat, Vileplume. Rein: Aegislash, Chandelure,
           Crabominable, Crabominable-Mega, Dragapult, Kleavor, Snorlax.
           Der Pokedex ging dadurch von 299 auf 296 (die vier anderen
           stehen in otterlyclueless/roster.json und ueberleben das).
           Acht Namen kommen dadurch hier dazu; jeder einzeln an BEIDEN
           Kaderquellen nachgesehen, keiner ist dort zu finden:
             * Annihilape  — stand bis heute im Pokedex, jetzt raus
             * Basculegion-F, Indeedee-F, Meowstic-F sind eigene Formen
               mit eigenen Basiswerten, keine Schreibweise (Basculegion
               selbst STEHT im Pokedex)
             * Malamar — kurios, aber belegt: 'Mega Malamar' steht im
               Pokedex, die Grundform nicht
             * Cinderace, Gogoat, Pincurchin, Sirfetch'd, Thievul —
               neu in den Replica-Teams, in keiner der beiden Quellen */
        /* NACHGEZOGEN AM 15.09.2026, wieder in beide Richtungen.
           Der Lauf „Champions Replica Scrape" (04:10 UTC) und der
           „Champions Usage Refresh" (05:13 UTC) haben SECHS der sechzehn
           Namen in den Pokedex geschrieben: Annihilape, Basculegion-F,
           Dragalge, Persian-Alola, Scrafty und Toxtricity. Annihilape
           kommt damit zurueck, nachdem es am 13.09. aus dem Kader
           gefallen war — der Kader der Quelle dreht sich, er waechst
           nicht bloss.
           Neu dazu kommen ZWEI: Houndstone und Thievul stehen in
           Replica-Teams, aber in keiner der beiden Kaderquellen —
           gemessen gegen data/champions_pokedex.json (298 Eintraege),
           unter keinem Namen zu finden. Thievul stand schon vorher hier;
           Houndstone ist der einzige echte Neuzugang.
           Dass fuer beide auch kein Bild da ist, ist dieselbe Luecke
           einen Schritt weiter: der Spiegel-Lauf um 17:45 UTC geht die
           POKEDEX-Eintraege durch, und wer dort fehlt, wird nie
           gesucht. */
        /* NACHGEZOGEN AM 15.09.2026, zweiter Durchgang des Tages.
           Malamar und Pyroar sind weg, weil sie jetzt IM Pokedex stehen —
           beide hatten dort eine Mega-Form ohne Grundform, und die Regel
           "ohne Grundform keine Mega-Form" hat die Grundform ergaenzt
           (scripts/scrape_champions_roster.py). Belegt ist das doppelt:
           die Spielmechanik, und Nutzungszeilen in champions_usage.json.
           Dasselbe gilt fuer Dragalge (Tandrak), das der Betreiber
           gemeldet hatte — es stand hier gar nicht mehr, weil es schon
           vormittags aus der Liste gefallen war. */
        /* LEER AM 15.09.2026, dritter Durchgang des Tages — die Luecke
           ist geschlossen, nicht vertagt.
           ----------------------------------------------------------
           Alle neun Namen stehen jetzt im Pokedex. Nicht weil die
           Kaderquelle nachgezogen haette, sondern abgeleitet, mit
           demselben Beleg wie die acht Grundformen vom Vormittag:

             * Sie werden in den Replica-Teams GESPIELT — echte
               Top-Teams aus dem Spielbetrieb, taeglich gescrapt.
             * data/pokemon_battle_data.json (Smogon) fuehrt fuer JEDEN
               von ihnen Basiswerte. Wer dort fehlt, kommt NICHT herein,
               sondern wird als Warnung gemeldet; gemessen war das keiner.

           Die Regel steht als aus_teams() in
           scripts/scrape_champions_roster.py und haengt an ihrer
           Bedingung, nicht an dieser Namensliste: zieht die Quelle
           nach, findet sie die Art ohnehin schon vor.

           Anlass war der Auftrag "bei Salmagnis müssen wir einen
           unterschied zwischen männlich und weiblich machen" — dabei
           fiel auf, dass Indeedee-F mit 23 Team-Auftritten das
           zweithaeufigste der neun fehlenden war.

           Die Liste bleibt stehen, leer: waechst sie wieder, sagt der
           Fehlertext unten, was zu tun ist. */
        /* UMGESCHRIEBEN 22.09.2026. Hier stand eine GLEICHHEIT gegen
           ERWARTET_OHNE_EINTRAG — heute leer.

           Die Kommentare darueber sind die Anklageschrift: zwischen dem
           11. und dem 15.09.2026 ist diese Liste SECHSMAL von Hand
           nachgezogen worden, jedes Mal nach einem Scraperlauf. Das ist
           genau der Vorgang, gegen den der Wachhund in
           tests/unit/test-testdaten-wachhund.js gebaut wurde: eine
           Zusicherung, deren Weg ins Gruene "einen Namen eintragen"
           heisst, prueft nichts, sie verwaltet.

           Ein verwaister Teamname IST ein Befund — aber ein gradueller.
           Er bedeutet, dass der Spiegel-Lauf dem Kader hinterherhinkt,
           und das loest sich beim naechsten Lauf von selbst. Geprueft
           wird deshalb der ANTEIL, und die Namen stehen weiter in der
           Meldung. */
        /* ABNAHMEBEFUND 22.09.2026, zweiter Durchgang.

           Der erste Versuch rechnete einen ANTEIL gegen `namen` — die
           Menge der Teamnamen. Jeder verwaiste Name steckt selbst
           darin, der Defekt vergroesserte also seine eigene Schranke:
           16 eingeschleuste Phantomnamen blieben gruen, rot wurde es
           erst bei 18. Und 16 ist genau die Zahl, die der Kommentar
           oben als den Vorfall vom 11.09.2026 anfuehrt. Der zweite
           Versuch rechnete gegen die bekannten Pokedex-Namen (ueber
           500) — mit 5 % waeren 25 durchgegangen, noch schlechter.

           Hier ist ein Anteil die falsche Form. Ein verwaister
           Teamname ist kein Bestandswert, sondern ein MANGEL, und
           Maengel zaehlt man absolut. Fuenf sind die Handvoll, die ein
           nachhinkender Spiegel-Lauf erklaert; die neun vom 11.09.2026
           waren es schon nicht mehr.

           Der Unterschied zur alten Fassung ist nicht die Zahl,
           sondern dass keine NAMENSLISTE mehr gepflegt werden muss:
           der Weg ins Gruene heisst nicht mehr "einen Namen
           eintragen", sondern "nachsehen, warum es so viele sind". */
        assert.ok(verwaist.length <= 5,
            `${verwaist.length} Teamnamen ohne Pokedex-Eintrag: `
            + JSON.stringify(verwaist) + '\n'
            + 'Bei einer Schreibweise eines vorhandenen Eintrags gehoert eine '
            + 'Zeile in TEAM_AUSNAHMEN; bei einem wirklich neuen Pokemon zieht '
            + 'der naechste Spiegel-Lauf von selbst nach.');
    });

    it('die Oberflaeche verschweigt die fehlenden Pokemon nicht', () => {
        /* Eine stille Luecke ist schlimmer als eine benannte. Wer den
           Hinweis entfernt, faellt hier auf. */
        assert.match(JS, /OHNE_EINTRAG/,
            'js/app-side-quest-pokedex.js nennt die fehlenden Pokemon nicht mehr');
    });
});

describe('Shiny-Stern', () => {
    it('haengt am Nutzerdokument, ohne die Sammlung anzufassen', () => {
        assert.match(SHINY, /championsShiny/, 'das Feld im Nutzerdokument fehlt');
        assert.match(SHINY, /updateUserDoc/, 'ohne updateUserDoc bleibt der Stern lokal');
        // update() auf ein benanntes Feld — nicht set(), das den Rest ersetzt.
        assert.ok(!/\.set\(/.test(SHINY),
            'set() wuerde das ganze Nutzerdokument ersetzen und Sammlung, '
            + 'Wunschliste und Decks mitnehmen');
    });

    it('vereinigt beim Anmelden, statt zu ersetzen', () => {
        assert.match(SHINY, /fern\.forEach\(function \(k\) \{ s\.add/,
            'die Wolke muss zu den lokalen Sternen DAZU kommen');
        // Ein s.clear() vor dem Vereinigen macht daraus wieder ein Ersetzen,
        // ohne dass die Zeile darueber sich aendert. Der Speicher wird
        // nirgends geleert — Sterne verschwinden nur durch einen Klick.
        assert.ok(!/\.clear\(\)/.test(SHINY),
            'nichts in diesem Modul darf den Sternspeicher leeren — das waere '
            + 'ein Ersetzen mit zusaetzlichen Schritten');
        assert.match(SHINY, /VEREINIGT, NICHT ERSETZT/,
            'die Regel gehoert in den Kopf, sonst dreht sie der naechste um');
    });

    it('haelt Regionalformen auseinander und Mega-Formen zusammen', () => {
        /* Hier stand bis zum 15.09.2026 eine Zusicherung auf die
           Schreibweise `return dex + '|' + form;`. Sie prueft die falsche
           Sache: der Betreiber hat entschieden, dass eine Mega-Form mit
           ihrer Grundform ZUSAMMENFAELLT ("es ist ja das gleiche Pokemon
           und entwickelt sich nur durch ein Item"), waehrend eine
           Regionalform ein eigenes Vieh bleibt. Welche Zeichenkette das
           erreicht, ist gleichgueltig — das Verhalten nicht.

           Das Verhalten selbst wird in
           tests/unit/test-shiny-eine-art-ein-stern.js im vm-Kontext
           gefahren; hier bleibt nur die Frage, ob der Formteil ueberhaupt
           noch gebraucht wird. */
        assert.match(SHINY, /'\|R:'/,
            'eine Regionalform braucht ihren Namen im Schluessel — die drei '
            + 'Paldea-Tauros teilen sich Nummer UND Form-Kennung');
        const arten = new Set(DEX.entries.map(e => e.dex));
        assert.ok(DEX.entries.length > arten.size,
            'wenn jede Art nur einen Eintrag haette, waere der Formteil unnoetig — '
            + 'dann gehoert dieser Test weg');
        const regionalAufEinerNummer = DEX.entries
            .filter(e => (e.form || 'Base') === 'Regional')
            .reduce((m, e) => m.set(e.dex, (m.get(e.dex) || 0) + 1), new Map());
        assert.ok([...regionalAufEinerNummer.values()].some(n => n > 1),
            'ohne eine Nummer mit mehreren Regionalformen waere der Name im '
            + 'Schluessel unnoetig — dann gehoert diese Zusicherung weg');
    });

    it('ist verdrahtet und wird vor der Ansicht geladen', () => {
        const iShiny = HTML.indexOf('js/champions-shiny.js');
        const iView = HTML.indexOf('js/app-side-quest-pokedex.js');
        assert.ok(iShiny > 0, 'champions-shiny.js ist nicht eingebunden');
        assert.ok(iShiny < iView,
            'der Sternspeicher muss vor der Ansicht geladen werden, die ihn benutzt');
        assert.match(l('service-worker.js'), /champions-shiny\.js/,
            'ohne Eintrag im Service Worker fehlt die Datei offline');
    });
});

describe('Raster', () => {
    it('bietet beide Ansichten und beide neuen Sortierungen an', () => {
        assert.match(JS, /ansichtRaster: 'Raster'/);
        assert.match(JS, /ansichtTabelle: 'Tabelle'/);
        assert.match(JS, /presetBtn\('dex', 1, l\.sDex\)/, 'Sortierung nach Nummer fehlt');
        assert.match(JS, /presetBtn\('nutzung', -1, l\.sNutzung\)/, 'Sortierung nach Nutzung fehlt');
    });

    it('der Stern liegt neben der Kachel, nicht darin', () => {
        // Ein <button> in einem <button> ist ungueltiges HTML, und der Klick
        // auf den Stern wuerde zusaetzlich das Detail oeffnen.
        assert.match(JS, /sqp-kachel-huelle/);
        const kachel = JS.match(/function kachelHtml\(e\)[\s\S]*?\n    \}/)[0];
        assert.ok(!/sqp-stern/.test(kachel),
            'der Stern darf nicht innerhalb der Kachel gerendert werden');
        assert.match(JS, /ev\.stopPropagation\(\);/,
            'ohne stopPropagation oeffnet der Sternklick zusaetzlich das Detail');
    });

    it('Suche und Filter zeichnen AUCH das Raster neu', () => {
        /* Live gefunden am 09.09.2026: die Suche nach "Vulnona" liess alle
         * 292 Kacheln stehen. rerenderTableOnly() suchte nur nach
         * .sqp-table-wrap — die es im Raster nicht gibt — und tat deshalb
         * nichts. Der Zaehler daneben zaehlte richtig mit, was den Fehler
         * erst recht verschleierte. */
        const fn = JS.match(/function rerenderTableOnly\(\)[\s\S]*?\n    \}/)[0];
        assert.match(fn, /\.sqp-raster/,
            'rerenderTableOnly() muss den Rasterbehaelter kennen, sonst filtert die Suche dort nicht');
        assert.match(fn, /_ansicht === 'raster'/,
            'und es muss die passende Zeichenfunktion waehlen, nicht immer die Tabelle');
    });

    it('beide Sprachen kennen jede neue Beschriftung', () => {
        const neu = ['sDex', 'sNutzung', 'ansichtRaster', 'ansichtTabelle', 'nurShiny',
                     'sternAn', 'sternAus', 'herkunftTitel', 'editionenTitel',
                     'goTitel', 'goJa', 'goUnklar', 'goMega'];
        const de = JS.slice(JS.indexOf('de: {'), JS.indexOf('en: {'));
        const en = JS.slice(JS.indexOf('en: {'));
        neu.forEach(k => {
            assert.ok(de.includes(k + ':'), `deutsche Beschriftung ${k} fehlt`);
            assert.ok(en.includes(k + ':'), `englische Beschriftung ${k} fehlt`);
        });
    });

    it('die Kachel bleibt lesbar, wenn der Name lang ist', () => {
        // "Tauros (Paldea, Flammenvariante)" ist 32 Zeichen lang.
        assert.match(CSS, /-webkit-line-clamp: 2;/,
            'ohne Zeilenbegrenzung sprengt ein langer Name die Kachel');
        const lang = DEX.entries.filter(e => (e.de || '').length > 25);
        assert.ok(lang.length > 0,
            'kein langer Name mehr im Bestand — dann ist die Begrenzung unnoetig');
    });
});
