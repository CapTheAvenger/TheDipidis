/**
 * Sprite slugs for the Champions Pokédex.
 *
 * Limitless hosts sprites as "<species>-<form>" — Dragonite-Mega,
 * Charizard-Mega-Y, Floette-Mega — verified against the names the
 * replica-team view already renders successfully. Our Pokédex writes the
 * form FIRST ("Mega Dragonite", "Hisuian Goodra"), so every name has to
 * be turned around, and getting that wrong shows nothing at all: a miss
 * hides itself via onerror rather than announcing a broken image.
 *
 * The sandbox cannot reach r2.limitlesstcg.net (the proxy blocks it), so
 * these assert the derivation, not that the files exist. The URLs are
 * the ones three shipped views already use.
 */

const { describe, it } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');

const ROOT = path.join(__dirname, '..', '..', '..');
const SRC = fs.readFileSync(path.join(ROOT, 'js', 'app-side-quest-pokedex.js'), 'utf8');
const DEX = JSON.parse(fs.readFileSync(path.join(ROOT, 'data', 'champions_pokedex.json'), 'utf8'));
const USAGE = JSON.parse(fs.readFileSync(path.join(ROOT, 'data', 'champions_usage.json'), 'utf8'));

function chunk(re, what) {
    const m = SRC.match(re);
    if (!m) throw new Error('could not extract ' + what);
    return m[0];
}

const slug = new Function(
    chunk(/    const _REGION_SUFFIX = \{[\s\S]*?\n    \};\n/, '_REGION_SUFFIX') +
    chunk(/    const _SPRITE_SONDERFALL = \{[\s\S]*?\n    \};\n/, '_SPRITE_SONDERFALL') +
    chunk(/    function spriteSlug\(en\) \{[\s\S]*?\n    \}\n/, 'spriteSlug') +
    'return spriteSlug;')();

describe('form comes last, as Limitless expects', () => {
    const cases = [
        ['Mega Dragonite', 'dragonite-mega'],
        ['Mega Charizard Y', 'charizard-mega-y'],
        ['Mega Raichu X', 'raichu-mega-x'],
        ['Hisuian Goodra', 'goodra-hisui'],
        ['Alolan Ninetales', 'ninetales-alola'],
        ['Galarian Slowking', 'slowking-galar'],
        ['Paldean Tauros (Combat Breed)', 'tauros-paldea'],
        ['Paldean Tauros (Blaze Breed)', 'tauros-paldea-blaze'],
        ['Paldean Tauros (Aqua Breed)', 'tauros-paldea-aqua'],
        // Ohne Klammern — so stehen die Namen in champions_usage.json und
        // so kommen sie aus der Teamkameraden- und der Matchup-Ansicht
        // (app-side-quest-usage.js:243, app-side-quest-matchups.js:465).
        // "Paldean Tauros Aqua Breed" liegt heute schon so in den Daten.
        ['Paldean Tauros Combat Breed', 'tauros-paldea'],
        ['Paldean Tauros Blaze Breed', 'tauros-paldea-blaze'],
        ['Paldean Tauros Aqua Breed', 'tauros-paldea-aqua'],
        ['Dragapult', 'dragapult'],
    ];
    for (const [name, want] of cases) {
        it(`${name} -> ${want}`, () => assert.equal(slug(name), want));
    }

    it('never throws on empty or odd input', () => {
        for (const bad of ['', null, undefined, '   ', 'Mega', 'Paldean', 'Alolan', '(  )']) {
            assert.doesNotThrow(() => slug(bad));
        }
        assert.equal(slug(''), '');
        // Ein nackter Regionalzusatz ist kein Name — "undefined-paldea"
        // waere eine Adresse, die es nie geben kann.
        assert.equal(slug('Paldean'), '');
        assert.equal(slug('Alolan'), '');
    });
});

/* ═══════════════════════════════════════════════════════════════════
 * Die gespiegelten Bilder
 *
 * Seit dem 31.08.2026 liegen alle 292 Champions-Icons bei uns unter
 * images/champions/. Der Dateiname folgt dem englischen Namen; wer die
 * Regel im Frontend anders schreibt als im Bau-Skript, bekommt 292
 * stille 404 und eine Tabelle voller versteckter Bilder.
 * ═══════════════════════════════════════════════════════════════════ */

const MANIFEST = JSON.parse(fs.readFileSync(
    path.join(ROOT, 'data', 'champions_sprites.json'), 'utf8'));

const lokalName = new Function(
    chunk(/    function lokalName\(en\) \{[\s\S]*?\n    \}\n/, 'lokalName')
    + 'return lokalName;')();

/* EINE BENANNTE, DATIERTE LUECKE — KEINE AUFGEWEICHTE ZUSICHERUNG.
 *
 * Am 15.09.2026 sind acht Grundformen in den Pokedex gekommen, weil der
 * Betreiber gemeldet hat: "ohne Tandrak kein Mega Tandrak". Die Regel
 * dazu steht in scripts/scrape_champions_roster.py.
 *
 * Bilder haben sie noch keine, und zwar aus einem Grund, den dieser Test
 * nicht beheben kann: der Spiegel-Lauf holt sie von pokewiki.de, und
 * dorthin kommt nur CI (die Sandkiste bekommt 403 auf CONNECT). Er geht
 * ausserdem die POKEDEX-Eintraege durch — er konnte also erst suchen,
 * NACHDEM diese acht drin standen, und das ist genau dieser Stand.
 *
 * Die Liste ist deshalb kein Freibrief, sondern ein Merkzettel mit
 * Verfallsdatum: sie wird in BEIDE Richtungen geprueft. Waechst sie, hat
 * jemand einen Eintrag ohne Bild hereingelassen. Schrumpft sie, ist der
 * Spiegel-Lauf durch und die Zeilen gehoeren geloescht — dann faellt der
 * Test und erinnert daran.
 *
 * ERLEDIGT am 15.09.2026, 19:2x UTC: der Spiegel-Lauf auf main hat sieben
 * Dateien geholt, und danach fuehrt das Manifest alle 306 Pokedex-
 * Eintraege. Die Liste ist leer — und bleibt es, bis wieder ein Eintrag
 * ohne Bild hereinkommt. Dann faellt der Test und sagt, welcher.
 *
 * Sie steht absichtlich weiter hier und nicht als `assert.deepEqual(ohne,
 * [])`: eine leere BENANNTE Liste sagt "hier war schon einmal eine Luecke,
 * so wird sie geschlossen". Die naechste faellt damit nicht in ein
 * Verfahren, das erst jemand erfinden muss.
 *
 * WIEDER OFFEN am 15.09.2026, abends — und genau so war es gemeint.
 * -----------------------------------------------------------------
 * Zehn Eintraege sind neu in den Pokedex gekommen:
 *
 *   neun aus den Replica-Teams, die der Pokedex selbst als fehlend
 *   gemeldet hatte ("9 Pokémon aus den aktuellen Replica-Teams fehlen
 *   hier noch") — Cinderace, Gogoat, Houndstone, Indeedee, Indeedee (F),
 *   Meowstic (F), Pincurchin, Sirfetch’d, Thievul;
 *
 *   dazu Basculegion (F), weil der Betreiber die Geschlechter getrennt
 *   haben wollte ("bei Salmagnis müssen wir einen unterschied zwischen
 *   männlich und weiblich machen").
 *
 * Die Reihenfolge ist zwingend und nicht zu drehen: der Spiegel-Lauf
 * geht die POKEDEX-Eintraege durch, kann also erst suchen, nachdem diese
 * zehn drin stehen. Und er laeuft nur in CI — die Sandkiste bekommt von
 * pokewiki.de 403 auf CONNECT.
 *
 * Die Formschluessel selbst sind NICHT geraten: fuer die drei
 * Geschlechtsformen wurde je eine pokewiki-Seite geoeffnet
 * (Salmagnis 902/902a, Servol 876/876a, Psiaugon 678/678a/678m1); die
 * Begruendung steht in scripts/build_champions_sprites.py. Was fehlt,
 * ist die gespiegelte DATEI, nicht die Zuordnung. */
/* ERLEDIGT am 15.09.2026, 22:2x UTC — noch am selben Abend.
 * Der Spiegel-Lauf #6 auf main (Commit c0f6614) hat die zehn fehlenden
 * Dateien geholt; das Manifest fuehrt jetzt alle 316 Pokedex-Eintraege,
 * nachgezaehlt gegen data/champions_pokedex.json.
 *
 * Die Liste bleibt leer stehen, nicht weg: sie ist das VERFAHREN fuer
 * die naechste Luecke, nicht nur der Eintrag fuer diese. */
/* DIE LISTE STEHT SEIT 29.09.2026 IN DEN DATEN, NICHT HIER.
 *
 * Hier stand `const NOCH_OHNE_BILD = []` — eine Luecke im TESTCODE. Jede
 * neue Art, die der Nachtlauf champions-usage-refresh in den Pokedex
 * aufnimmt, hat zuerst kein Bild (gespiegelt wird nur von Hand); dieser
 * Test wurde rot, und seit dem Tor vor dem Push (29.09.2026) hielt er den
 * ganzen Champions-Nachtlauf an. CLAUDE.md: eine geduldete Luecke steht
 * BENANNT und DATIERT in den Daten — data/champions_sprites.json,
 * _meta.ohne_bild, geschrieben von scripts/build_champions_sprites.py
 * --nur-luecken. Geprueft wird in BEIDE Richtungen: kein Eintrag ohne Bild,
 * der dort fehlt; keiner dort, der ein Bild hat. */
const OHNE_BILD = (MANIFEST._meta && MANIFEST._meta.ohne_bild) || {};

describe('die gespiegelten Bilder', () => {
    it('jeder Pokédex-Eintrag ohne Bild ist benannt und datiert — und nur der', () => {
        const ohne = DEX.entries.filter((e) => !MANIFEST.sprites[e.en]).map((e) => e.en).sort();
        assert.deepEqual(ohne, Object.keys(OHNE_BILD).sort(),
            'Pokedex-Eintraege ohne Bild und data/champions_sprites.json '
            + '_meta.ohne_bild laufen auseinander.\n'
            + '  ohne Bild:  ' + JSON.stringify(ohne) + '\n'
            + '  benannt:    ' + JSON.stringify(Object.keys(OHNE_BILD).sort()) + '\n'
            + '  Nachziehen: python3 scripts/build_champions_sprites.py --nur-luecken; '
            + 'Bilder holen: champions-sprites.yml von Hand starten.');
        for (const [en, seit] of Object.entries(OHNE_BILD)) {
            assert.match(String(seit), /^\d{4}-\d{2}-\d{2}$/,
                `${en} steht ohne Datum in _meta.ohne_bild`);
        }
    });

    it('die Namensregel im Frontend deckt sich mit dem Bau-Skript', () => {
        // Der teuerste Bruch: beide Seiten sehen einzeln richtig aus,
        // aber sie erzeugen verschiedene Dateinamen.
        const schief = [];
        for (const e of DEX.entries) {
            // Eintraege ohne Bild sind oben schon benannt; hier wuerden sie
            // nur einen Lesefehler auf undefined werfen.
            if (!MANIFEST.sprites[e.en]) continue;
            const erwartet = 'images/champions/' + lokalName(e.en) + '.png';
            if (MANIFEST.sprites[e.en].datei !== erwartet) {
                schief.push(`${e.en}: Frontend ${erwartet}, Manifest `
                    + MANIFEST.sprites[e.en].datei);
            }
        }
        assert.deepEqual(schief, []);
    });

    it('die Datei liegt wirklich da, ist ein PNG und 128x128', () => {
        const fehlen = [];
        const falsch = [];
        for (const [en, v] of Object.entries(MANIFEST.sprites)) {
            const p = path.join(ROOT, v.datei);
            if (!fs.existsSync(p)) { fehlen.push(en); continue; }
            const b = fs.readFileSync(p);
            if (b.subarray(0, 8).toString('hex') !== '89504e470d0a1a0a'
                || b.subarray(12, 16).toString() !== 'IHDR') {
                falsch.push(`${en}: kein PNG`); continue;
            }
            const w = b.readUInt32BE(16), h = b.readUInt32BE(20);
            if (w !== 128 || h !== 128) falsch.push(`${en}: ${w}x${h}`);
        }
        assert.deepEqual(fehlen, [], 'diese Dateien fehlen im Repo');
        assert.deepEqual(falsch, []);
    });

    it('keine zwei Eintraege zeigen dasselbe Bild', () => {
        // Ein vertauschtes Formkuerzel faellt sonst nirgends auf: das
        // Bild laedt, es sieht nur zweimal gleich aus.
        const crypto = require('node:crypto');
        const nach = new Map();
        const doppelt = [];
        for (const [en, v] of Object.entries(MANIFEST.sprites)) {
            const h = crypto.createHash('sha256')
                .update(fs.readFileSync(path.join(ROOT, v.datei))).digest('hex');
            if (nach.has(h)) doppelt.push(`${en} = ${nach.get(h)}`);
            nach.set(h, en);
        }
        assert.deepEqual(doppelt, []);
    });

    it('das Manifest sagt zu jedem Bild, woher es stammt', () => {
        // Wir spiegeln fremde Arbeit; die Herkunft muss nachvollziehbar
        // bleiben, Datei fuer Datei.
        const ohne = Object.entries(MANIFEST.sprites)
            .filter(([, v]) => !/^https:\/\/www\.pokewiki\.de\/images\//.test(v.quelle || ''))
            .map(([en]) => en);
        assert.deepEqual(ohne, []);
        assert.match(MANIFEST._meta.rechte, /§ 51 UrhG/);
        assert.match(MANIFEST._meta.rechte, /Nintendo/);
    });

    it('die erste Stufe ist die eigene Datei, nicht die fremde', () => {
        const f = chunk(/    function spriteImg\(en, cls\) \{[\s\S]*?\n    \}\n/, 'spriteImg');
        assert.match(f, /LOKAL_BASIS/, 'die lokale Basis wird nicht benutzt');
        assert.ok(f.indexOf('LOKAL_BASIS') < f.indexOf('SPRITE_BASIS'),
            'Limitless steht vor der eigenen Datei — dann laedt niemand den Spiegel');
        assert.match(f, /data-stufe/, 'ohne Stufe kann die Kette nicht fortschreiten');
    });

    it('beide Schreibweisen derselben Form ergeben dieselbe Datei', () => {
        // Aus dem Pokédex mit Klammern, aus den Nutzungsdaten ohne.
        for (const [mit, ohne] of [
            ['Paldean Tauros (Combat Breed)', 'Paldean Tauros Combat Breed'],
            ['Paldean Tauros (Aqua Breed)', 'Paldean Tauros Aqua Breed'],
            ['Rotom (Heat)', 'Rotom Heat'],
        ]) {
            assert.equal(lokalName(mit), lokalName(ohne), `${mit} vs ${ohne}`);
        }
    });
});

/* ═══════════════════════════════════════════════════════════════════
 * Showdown-Namen aus den Replica-Teams
 *
 * BEFUND (31.08.2026, live gemessen direkt nach dem Umbau): die
 * Teams-Ansicht zeigte weiter drei kaputte Bilder — raichu-mega-y,
 * staraptor-mega, scovillain-mega. Sie fuettert dieselbe Funktion mit
 * Showdown-Schreibweise ("Raichu-Mega-Y"), nicht mit Anzeigenamen.
 *
 * Die Umrechnung steht jetzt doppelt: einmal als parse_smogon() im
 * Bau-Skript, einmal als showdownZuAnzeige() im Frontend. Doppelt ist
 * eine Einladung zum Auseinanderlaufen — darum rechnet dieser Block
 * beide Seiten gegen dieselben Daten.
 * ═══════════════════════════════════════════════════════════════════ */

const TEAMS_PFAD = path.join(ROOT, 'data', 'champions_replica_teams.json');

function showdownNamen() {
    const roh = JSON.parse(fs.readFileSync(TEAMS_PFAD, 'utf8'));
    const namen = new Set();
    (function sammle(o) {
        if (Array.isArray(o)) { o.forEach(sammle); return; }
        if (o && typeof o === 'object') {
            for (const [k, v] of Object.entries(o)) {
                if (k === 'name' && typeof v === 'string') namen.add(v);
                else sammle(v);
            }
        }
    })(roh);
    return [...namen];
}

describe('Showdown-Namen aus den Replica-Teams', () => {
    const umrechnen = new Function(
        chunk(/    const _SD_REGION = \{[\s\S]*?\n    \]\);\n/, 'Showdown-Tabellen')
        + chunk(/    const _SD_ANZEIGE = \{[^\n]*\};\n/, '_SD_ANZEIGE')
        + chunk(/    function showdownZuAnzeige\(nm\) \{[\s\S]*?\n    \}\n/, 'showdownZuAnzeige')
        + 'return showdownZuAnzeige;')();

    it('rechnet die Showdown-Schreibweise auf unsere Anzeigenamen um', () => {
        for (const [sd, erwartet] of [
            ['Raichu-Mega-Y', 'Mega Raichu Y'],
            ['Raichu-Mega-X', 'Mega Raichu X'],
            ['Scovillain-Mega', 'Mega Scovillain'],
            ['Staraptor-Mega', 'Mega Staraptor'],
            ['Ninetales-Alola', 'Alolan Ninetales'],
            ['Arcanine-Hisui', 'Hisuian Arcanine'],
            ['Slowbro-Galar', 'Galarian Slowbro'],
            ['Tauros-Paldea-Aqua', 'Paldean Tauros (Aqua Breed)'],
            ['Rotom-Heat', 'Rotom (Heat)'],
            ['Lycanroc-Dusk', 'Lycanroc (Dusk)'],
            // In Champions gibt es nur die Ewigbluetler, und die heisst
            // dort schlicht Floette — dieselbe Sache wie bei den
            // Basiswerten (ROSTER_WERTE_AUS_SMOGON im Bau-Skript).
            // Live gemessen am 31.08.: ohne diese Zeile war das die
            // letzte Zeile der Teams-Ansicht, die noch bei Limitless
            // landete und einen anderen Bildstil trug.
            ['Floette-Eternal', 'Floette'],
        ]) {
            assert.equal(umrechnen(sd), erwartet, sd);
        }
    });

    it('laesst alles in Ruhe, was keine Showdown-Form ist', () => {
        for (const n of ['Dragapult', 'Mega Raichu Y', 'Paldean Tauros (Aqua Breed)',
                         'Kommo-o', 'Ho-Oh', 'Porygon-Z', 'Mr. Rime', '']) {
            assert.equal(umrechnen(n), n, `${n} wurde veraendert`);
        }
    });

    it('jeder Name aus den echten Replica-Teams findet ein Bild', () => {
        // Der Fund, der diesen Block ausgeloest hat: die Teams-Ansicht
        // zeigte drei Loecher, weil niemand diese Namen je gegen die
        // Bilddateien gehalten hatte.
        const dateien = new Set(fs.readdirSync(path.join(ROOT, 'images', 'champions')));
        const basisName = new Function(
            chunk(/    function basisName\(en\) \{[\s\S]*?\n    \}\n/, 'basisName')
            + 'return basisName;')();
        const ohne = [];
        for (const sd of showdownNamen()) {
            const anz = umrechnen(sd);
            const direkt = lokalName(anz) + '.png';
            const grund = lokalName(basisName(anz)) + '.png';
            if (!dateien.has(direkt) && !dateien.has(grund)) ohne.push(`${sd} -> ${direkt}`);
        }
        /* ERWARTET, WEIL NACHGESEHEN — Stand 11.09.2026.
         *
         * Bis zum 10.09. stand hier `deepEqual(ohne, [])`. Am 11.09.
         * entdeckte der Replica-Scraper Regulation M-C (neuer Reiter der
         * VGCPastes-Tabelle, Teams vom 10.09.). Die Regelrunde schaltet
         * Pokemon frei, die der Kader-Datensatz noch nicht kennt —
         * und scripts/build_champions_sprites.py holt Bilder fuer den
         * KADER, nicht fuer Teamnamen. Der Spiegel-Lauf #2 vom
         * 11.09.2026 lief deshalb erfolgreich durch und lud null Dateien.
         *
         * Fehlende Bilder sind in der Teams-Ansicht folgenlos: das
         * <img> traegt onerror="this.style.display='none'"
         * (js/app-side-quest.js), der Name bleibt stehen. Eine Luecke,
         * die nichts kaputtmacht, darf den Deploy der ganzen Seite nicht
         * anhalten — sie gehoert aber benannt, und genau das tut diese
         * Liste.
         *
         * Kommt ein Name DAZU: erst pruefen, ob die Umrechnung ihn nur
         * falsch schreibt (dann ist es ein echter Fehler), sonst hier
         * eintragen. Faellt einer WEG, weil der Kader nachgezogen hat:
         * Zeile loeschen. */
        /* Stand 12.09.2026. Sechs Zeilen sind weggefallen, weil
         * "Champions Sprites spiegeln" die Bilder geholt hat
         * (Baxcalibur, Golisopod, Pawmot, Rillaboom, Salamence,
         * Salamence-Mega). Dazugekommen ist Dragalge: die Umrechnung
         * schreibt es richtig, die GRUNDFORM steht seit dem Wochenlauf
         * nur nicht mehr im Champions-Pokedex — Mega Dragalge schon
         * (images/champions/mega-dragalge.png). Also dieselbe Art von
         * Luecke wie Indeedee und Toxtricity, kein Umrechnungsfehler. */
        /* Stand 13.09.2026. Sechs Zeilen dazu, keine weg — und KEIN
         * Spiegel-Lauf noetig: der holt Bilder fuer den KADER (siehe
         * oben), und genau dort stehen diese sechs nicht. Jede einzeln
         * an beiden Kaderquellen nachgesehen (otterlyclueless/roster.json
         * mit 258 Eintraegen; pokebase.app ueber
         * data/champions_roster_extra.json mit 111 Schluesseln) — keine
         * ist in einer von beiden. Die Umrechnung schreibt alle sechs
         * richtig, es sind schlichte Artnamen ohne Formzusatz.
         *
         * Ausloeser ist derselbe Kaderwechsel, der an diesem Tag die
         * Deploy-Kette vier Stunden angehalten hat: pokebase.app hat
         * sieben Schluessel getauscht, und die VGCPastes-Teams spielen
         * Arten, die beide Kaderquellen (noch) nicht fuehren. */
        /* Stand 15.09.2026. Drei Zeilen weg, eine dazu — und der
         * Spiegel-Lauf ist diesmal wirklich gelaufen (17:45 UTC,
         * workflow_dispatch, Ergebnis "2 Dateien").
         *
         * WEG: Dragalge, Persian-Alola und Toxtricity. Der
         * Replica-Scrape um 04:10 UTC hat sie in den Kader
         * zurueckgeschrieben, damit standen sie im Pokedex, damit hat
         * der Spiegel-Lauf nach ihnen gesucht und sie gefunden.
         *
         * DAZU: Houndstone. Die Umrechnung schreibt es richtig — ein
         * schlichter Artname ohne Formzusatz, houndstone.png ist die
         * erwartete Datei. Es fehlt nicht am Namen, sondern eine Stufe
         * frueher: Houndstone steht in keiner der beiden Kaderquellen
         * und deshalb nicht im Pokedex (298 Eintraege, unter keinem
         * Namen). Der Spiegel-Lauf geht die POKEDEX-Eintraege durch —
         * wer dort fehlt, wird nie gesucht, und ein zweiter Lauf wuerde
         * daran nichts aendern. Dasselbe gilt fuer Thievul, das aus
         * demselben Grund schon vorher hier stand.
         * tests/unit/test-champions-raster.js fuehrt dieselben beiden
         * Namen als "ohne Pokedex-Eintrag" — das ist kein Zufall,
         * sondern dieselbe Luecke einen Schritt frueher.
         *
         * NACHTRAG 15.09.2026, spaeter Abend: Malamar ist weg. Es kam
         * mit der Regel "ohne Grundform keine Mega-Form" in den Pokedex
         * (nur Mega Malamar stand dort), und damit hat der Spiegel-Lauf
         * nach ihm gesucht und es gefunden. Derselbe Weg, denselben Tag
         * schon einmal gegangen — der Kader entscheidet, wonach gesucht
         * wird. */
        /* LEER AM 15.09.2026, 22:2x UTC — und zwar auf demselben Weg,
           den der Absatz darueber beschreibt.
           ---------------------------------------------------------
           Dort stand: "Es fehlt nicht am Namen, sondern eine Stufe
           frueher: Houndstone steht in keiner der beiden Kaderquellen
           und deshalb nicht im Pokedex. Der Spiegel-Lauf geht die
           POKEDEX-Eintraege durch — wer dort fehlt, wird nie gesucht,
           und ein zweiter Lauf wuerde daran nichts aendern."

           Genau diese Stufe ist jetzt geschlossen: alle acht (plus
           Meowstic-F und Basculegion (F)) stehen im Pokedex, abgeleitet
           aus den Replica-Teams und Smogon-Basiswerten. Der Spiegel-Lauf
           #6 hat danach gesucht und alle gefunden — das Manifest fuehrt
           316 von 316 Eintraegen.

           Die Liste bleibt leer stehen: waechst sie wieder, sagt der
           Fehlertext darunter, in welcher Reihenfolge zu arbeiten ist. */
        const ERWARTET_OHNE_BILD = [];
        assert.deepEqual(ohne.slice().sort(), ERWARTET_OHNE_BILD,
            'die Menge der Team-Namen ohne Bild hat sich geaendert.\n'
            + '  jetzt:    ' + JSON.stringify(ohne.slice().sort()) + '\n'
            + '  erwartet: ' + JSON.stringify(ERWARTET_OHNE_BILD) + '\n'
            + 'Dazugekommen: pruefen, ob die Showdown-Umrechnung stimmt; wenn ja, '
            + '"Champions Sprites spiegeln" starten und danach hier eintragen, was '
            + 'wirklich fehlt. Weggefallen: Zeile loeschen.');
    });

    it('die Umrechnung deckt sich mit parse_smogon im Bau-Skript', () => {
        // Beide Seiten schreiben dieselbe Regel auf. Laufen sie
        // auseinander, zeigt die eine Ansicht Bilder und die andere
        // nicht — ohne dass irgendwo etwas rot wird.
        const py = fs.readFileSync(
            path.join(ROOT, 'scripts', 'build_champions_pokedex.py'), 'utf8');
        for (const [sd, erwartet] of [
            ['Ninetales-Alola', 'Alolan Ninetales'],
            ['Raichu-Mega-Y', 'Mega Raichu Y'],
            ['Tauros-Paldea-Blaze', 'Paldean Tauros (Blaze Breed)'],
        ]) {
            assert.equal(umrechnen(sd), erwartet);
        }
        // Die Regionen und die Varianten muessen beide Seiten kennen.
        for (const r of ['Alola', 'Hisui', 'Galar', 'Paldea']) {
            assert.match(py, new RegExp(`"${r}"`), `parse_smogon kennt ${r} nicht`);
            assert.match(SRC, new RegExp(r.toLowerCase() + ':'),
                `showdownZuAnzeige kennt ${r} nicht`);
        }
        for (const v of ['Combat', 'Blaze', 'Aqua']) {
            assert.match(py, new RegExp(`"${v}"`), `parse_smogon kennt ${v} nicht`);
            assert.match(SRC, new RegExp(v.toLowerCase() + ':'),
                `showdownZuAnzeige kennt ${v} nicht`);
        }
    });
});

describe('against the real Pokédex', () => {
    it('every entry produces a slug', () => {
        const empty = DEX.entries.filter(e => !slug(e.en));
        assert.deepEqual(empty.map(e => e.en), []);
    });

    it('no slug keeps the form in front', () => {
        // "mega-dragonite" would 404 silently and show nothing.
        const wrong = DEX.entries
            .map(e => slug(e.en))
            .filter(s => /^(mega|hisuian|alolan|galarian|paldean)-/.test(s));
        assert.deepEqual(wrong, []);
    });

    it('slugs are URL-safe', () => {
        const bad = DEX.entries.map(e => slug(e.en)).filter(s => !/^[a-z0-9-]+$/.test(s));
        assert.deepEqual(bad, [], 'a slug with spaces or punctuation cannot resolve');
    });

    it('jeder Teamkameraden-Name aus den Nutzungsdaten ergibt einen Slug', () => {
        // Diese Namen erreichen dieselbe Funktion wie die Pokedex-Namen,
        // stehen aber OHNE Klammern in den Daten. Ein Sonderfall, der nur
        // auf die Klammer-Schreibweise passt, laesst sie still ins Leere
        // laufen — das Bild versteckt sich dann kommentarlos.
        const namen = new Set();
        for (const rec of Object.values(USAGE.pokemon || {})) {
            for (const fmt of ['doubles', 'singles']) {
                for (const t of ((rec[fmt] || {}).teammate || [])) {
                    if (t && t.name) namen.add(t.name);
                }
            }
        }
        // Kein Zahlenband gegen die Daten dieser Woche — nur die
        // Zusicherung, dass die Datei ueberhaupt noch Teamkameraden
        // fuehrt. Sonst liefe die Schleife leer und der Test waere
        // gruen, ohne etwas geprueft zu haben.
        assert.notDeepEqual([...namen], [],
            'kein einziger Datensatz hat Teamkameraden — champions_usage.json '
            + 'hat seine Form geaendert');
        const leer = [...namen].filter((n) => !slug(n));
        assert.deepEqual(leer, [], 'diese Namen ergeben keinen Slug');
        const kaputt = [...namen].map((n) => slug(n)).filter((s) => !/^[a-z0-9-]+$/.test(s)
            || s.includes('undefined') || s.startsWith('-') || s.endsWith('-'));
        assert.deepEqual(kaputt, [], 'diese Slugs koennen nicht aufloesen');
    });

    it('beide Schreibweisen derselben Form ergeben denselben Slug', () => {
        for (const [mit, ohne] of [
            ['Paldean Tauros (Combat Breed)', 'Paldean Tauros Combat Breed'],
            ['Paldean Tauros (Blaze Breed)', 'Paldean Tauros Blaze Breed'],
            ['Paldean Tauros (Aqua Breed)', 'Paldean Tauros Aqua Breed'],
        ]) {
            assert.equal(slug(mit), slug(ohne),
                `${mit} und ${ohne} zeigen auf verschiedene Bilder`);
        }
    });

    it('a miss falls back to the base form instead of vanishing', () => {
        // BEFUND 31.08.2026, alle 290 Eintraege im Browser geprueft: fuer
        // 9 Mega-Formen liefert Limitless nichts — Glimmora, Scovillain,
        // Raichu X, Raichu Y, Staraptor, Golurk, Crabominable, Meowstic,
        // Chimecho. Sieben andere Schreibweisen und fuenf andere
        // Verzeichnisse ebenfalls geprueft: es gibt sie dort nicht.
        // Vorher versteckte sich der Fehlschlag lautlos und hinterliess
        // eine Luecke, die aussah wie ein Fehler.
        assert.match(SRC, /onerror="window\.championsSprite && window\.championsSprite\.ersatz\(this\)"/);
        assert.match(SRC, /data-grundform="\$\{basis\}"/);
        assert.match(SRC, /r2\.limitlesstcg\.net\/pokemon\/gen9\//);
    });

    it('der Ersatz sagt, dass er ein Ersatz ist', () => {
        // Ein unbeschriftetes Raichu neben "Raichu (Mega Y)" waere eine
        // Behauptung ueber das Aussehen der Mega-Form.
        const f = chunk(/    function spriteErsatz\(img\) \{[\s\S]*?\n    \}\n/, 'spriteErsatz');
        assert.match(f, /classList\.add\('sqp-sprite--grundform'\)/);
        assert.match(f, /img\.title = t\(\)\.spriteGrundform/);
        assert.match(f, /img\.alt = t\(\)\.spriteGrundform/,
            'auch fuer eine Sprachausgabe muss der Ersatz erkennbar sein');
    });

    /* Die Rueckfallkette wird AUSGEFUEHRT, nicht gelesen.
     *
     * Die alte Fassung prueft Zeichenketten im Quelltext. Sie blieb
     * gruen, solange die richtigen Woerter dastanden — auch wenn die
     * Reihenfolge falsch war oder eine Stufe nie erreicht wurde. Hier
     * laeuft stattdessen ein Attrappen-Bild durch alle Stufen. */
    function ersatzKette(anfang) {
        const ersatz = new Function('SPRITE_BASIS', 'LOKAL_BASIS', 't',
            chunk(/    const _NAECHSTE = \{[\s\S]*?\n\n/, '_NAECHSTE')
            + chunk(/    function spriteErsatz\(img\) \{[\s\S]*?\n    \}\n/, 'spriteErsatz')
            + 'return spriteErsatz;')('R2/', 'LOK/', () => ({ spriteGrundform: 'Grundform' }));
        const img = {
            dataset: { stufe: anfang.stufe },
            style: {},
            classList: { _k: [], add(c) { this._k.push(c); } },
            _attr: anfang.attr || {},
            getAttribute(n) { return this._attr[n] || ''; },
            src: anfang.src || 'start',
        };
        const verlauf = [];
        for (let i = 0; i < 8; i++) {
            const vorher = img.src;
            ersatz(img);
            if (img.style.visibility === 'hidden') { verlauf.push('versteckt'); break; }
            if (img.src === vorher) { verlauf.push('KEIN FORTSCHRITT'); break; }
            verlauf.push(img.src);
        }
        return { verlauf, img };
    }

    it('faellt von lokal ueber Limitless auf beide Grundart-Stufen', () => {
        const { verlauf, img } = ersatzKette({
            stufe: 'lokal',
            attr: { 'data-fremd': 'raichu-mega-y', 'data-grundlokal': 'raichu',
                    'data-grundform': 'raichu' },
        });
        assert.deepEqual(verlauf,
            ['R2/raichu-mega-y.png', 'LOK/raichu.png', 'R2/raichu.png', 'versteckt']);
        assert.ok(img.classList._k.includes('sqp-sprite--grundform'),
            'der Rueckfall auf die Grundart muss sich zu erkennen geben');
        assert.equal(img.title, 'Grundform');
        assert.equal(img.alt, 'Grundform', 'auch eine Sprachausgabe muss es erfahren');
    });

    it('ueberspringt Stufen, fuer die es nichts zu holen gibt', () => {
        assert.deepEqual(ersatzKette({
            stufe: 'lokal', attr: { 'data-fremd': '', 'data-grundlokal': 'raichu' },
        }).verlauf, ['LOK/raichu.png', 'versteckt']);
        assert.deepEqual(ersatzKette({
            stufe: 'lokal', attr: { 'data-fremd': 'x', 'data-grundform': 'y' },
        }).verlauf, ['R2/x.png', 'R2/y.png', 'versteckt']);
    });

    it('versteckt sich, wenn keine Stufe mehr uebrig ist', () => {
        assert.deepEqual(ersatzKette({ stufe: 'lokal', attr: {} }).verlauf, ['versteckt']);
    });

    it('laeuft nie in eine Schleife', () => {
        // Ohne Stufenmerker probierte ein dauerhaft fehlschlagendes Bild
        // dieselbe Adresse endlos weiter — im Browser bei 292 Bildern
        // gleichzeitig.
        const alleAttr = { 'data-fremd': 'x', 'data-grundlokal': 'y', 'data-grundform': 'z' };
        for (const anfang of [
            { stufe: 'lokal', attr: alleAttr },
            { stufe: 'fremd', attr: alleAttr },
            { stufe: 'grundLokal', attr: alleAttr },
            { stufe: 'grundFremd', attr: alleAttr },
            { stufe: undefined, attr: {} },
            { stufe: 'quatsch', attr: alleAttr },
        ]) {
            const { verlauf } = ersatzKette(anfang);
            assert.ok(!verlauf.includes('KEIN FORTSCHRITT'),
                `Schleife bei ${JSON.stringify(anfang)}: ${verlauf.join(' -> ')}`);
            assert.equal(verlauf[verlauf.length - 1], 'versteckt',
                `die Kette endet nicht: ${verlauf.join(' -> ')}`);
        }
    });

    it('a miss falls back to the base form instead of vanishing', () => {
        // BEFUND 31.08.2026, alle 290 Eintraege im Browser geprueft: fuer
        // 9 Mega-Formen liefert Limitless nichts — Glimmora, Scovillain,
        // Raichu X, Raichu Y, Staraptor, Golurk, Crabominable, Meowstic,
        // Chimecho. Sieben andere Schreibweisen und fuenf andere
        // Verzeichnisse ebenfalls geprueft: es gibt sie dort nicht.
        // Vorher versteckte sich der Fehlschlag lautlos und hinterliess
        // eine Luecke, die aussah wie ein Fehler.
        assert.match(SRC, /onerror="window\.championsSprite && window\.championsSprite\.ersatz\(this\)"/);
        assert.match(SRC, /data-grundform="\$\{basis\}"/);
        assert.match(SRC, /r2\.limitlesstcg\.net\/pokemon\/gen9\//);
    });

    it('der Ersatz sagt, dass er ein Ersatz ist', () => {
        // Ein unbeschriftetes Raichu neben "Raichu (Mega Y)" waere eine
        // Behauptung ueber das Aussehen der Mega-Form.
        const f = chunk(/    function spriteErsatz\(img\) \{[\s\S]*?\n    \}\n/, 'spriteErsatz');
        assert.match(f, /classList\.add\('sqp-sprite--grundform'\)/);
        assert.match(f, /img\.title = t\(\)\.spriteGrundform/);
        assert.match(f, /img\.alt = t\(\)\.spriteGrundform/,
            'auch fuer eine Sprachausgabe muss der Ersatz erkennbar sein');
    });

    /* Die Rueckfallkette wird AUSGEFUEHRT, nicht gelesen.
     *
     * Die alte Fassung prueft Zeichenketten im Quelltext. Sie blieb
     * gruen, solange die richtigen Woerter dastanden — auch wenn die
     * Reihenfolge falsch war oder eine Stufe nie erreicht wurde. Hier
     * laeuft stattdessen ein Attrappen-Bild durch alle Stufen. */
    function ersatzKette(anfang) {
        const ersatz = new Function('SPRITE_BASIS', 'LOKAL_BASIS', 't',
            chunk(/    const _NAECHSTE = \{[\s\S]*?\n\n/, '_NAECHSTE')
            + chunk(/    function spriteErsatz\(img\) \{[\s\S]*?\n    \}\n/, 'spriteErsatz')
            + 'return spriteErsatz;')('R2/', 'LOK/', () => ({ spriteGrundform: 'Grundform' }));
        const img = {
            dataset: { stufe: anfang.stufe },
            style: {},
            classList: { _k: [], add(c) { this._k.push(c); } },
            _attr: anfang.attr || {},
            getAttribute(n) { return this._attr[n] || ''; },
            src: anfang.src || 'start',
        };
        const verlauf = [];
        for (let i = 0; i < 8; i++) {
            const vorher = img.src;
            ersatz(img);
            if (img.style.visibility === 'hidden') { verlauf.push('versteckt'); break; }
            if (img.src === vorher) { verlauf.push('KEIN FORTSCHRITT'); break; }
            verlauf.push(img.src);
        }
        return { verlauf, img };
    }

    it('faellt von lokal auf Limitless und dann auf die Grundform', () => {
        const { verlauf, img } = ersatzKette({
            stufe: 'lokal',
            attr: { 'data-fremd': 'raichu-mega-y', 'data-grundform': 'raichu' },
        });
        assert.deepEqual(verlauf, ['R2/raichu-mega-y.png', 'R2/raichu.png', 'versteckt']);
        assert.ok(img.classList._k.includes('sqp-sprite--grundform'),
            'der Rueckfall auf die Grundform muss sich zu erkennen geben');
        assert.equal(img.title, 'Grundform');
        assert.equal(img.alt, 'Grundform', 'auch eine Sprachausgabe muss es erfahren');
    });

    it('ueberspringt Limitless, wenn es dort nichts zu holen gibt', () => {
        const { verlauf } = ersatzKette({
            stufe: 'lokal', attr: { 'data-fremd': '', 'data-grundform': 'raichu' },
        });
        assert.deepEqual(verlauf, ['R2/raichu.png', 'versteckt']);
    });

    it('versteckt sich, wenn keine Stufe mehr uebrig ist', () => {
        const { verlauf } = ersatzKette({ stufe: 'lokal', attr: {} });
        assert.deepEqual(verlauf, ['versteckt']);
    });

    it('laeuft nie in eine Schleife', () => {
        // Ohne Stufenmerker probierte ein dauerhaft fehlschlagendes Bild
        // dieselbe Adresse endlos weiter — im Browser bei 292 Bildern
        // gleichzeitig.
        for (const anfang of [
            { stufe: 'lokal', attr: { 'data-fremd': 'x', 'data-grundform': 'y' } },
            { stufe: 'fremd', attr: { 'data-grundform': 'y' } },
            { stufe: 'grund', attr: { 'data-grundform': 'y' } },
            { stufe: undefined, attr: {} },
        ]) {
            const { verlauf } = ersatzKette(anfang);
            assert.ok(!verlauf.includes('KEIN FORTSCHRITT'),
                `Schleife bei ${JSON.stringify(anfang)}: ${verlauf.join(' -> ')}`);
            assert.equal(verlauf[verlauf.length - 1], 'versteckt',
                `die Kette endet nicht: ${verlauf.join(' -> ')}`);
        }
    });

    it('die Grundform wird aus dem Namen abgeleitet, nicht aus einer Liste', () => {
        // Eine feste Liste veraltet still, sobald Limitless eines der
        // neun nachtraegt.
        const g = new Function(
            chunk(/    const _REGION_SUFFIX = \{[\s\S]*?\n    \};\n/, '_REGION_SUFFIX') +
            chunk(/    const _SPRITE_SONDERFALL = \{[\s\S]*?\n    \};\n/, '_SPRITE_SONDERFALL') +
            chunk(/    function spriteSlug\(en\) \{[\s\S]*?\n    \}\n/, 'spriteSlug') +
            chunk(/    function grundformSlug\(en\) \{[\s\S]*?\n    \}\n/, 'grundformSlug') +
            'return grundformSlug;')();
        assert.equal(g('Mega Raichu Y'), 'raichu');
        assert.equal(g('Mega Raichu X'), 'raichu');
        assert.equal(g('Mega Metagross'), 'metagross');
        assert.equal(g('Mega Charizard Y'), 'charizard');
        assert.equal(g('Mega Chimecho'), 'chimecho');
        assert.equal(g('Raichu'), '', 'keine Mega-Form, kein Rueckfall');
        assert.equal(g('Alolan Raichu'), '', 'Regionalform ist keine Mega-Form');
    });

    it('jede Mega-Form im Pokédex hat eine ableitbare Grundform', () => {
        const g = new Function(
            chunk(/    const _REGION_SUFFIX = \{[\s\S]*?\n    \};\n/, '_REGION_SUFFIX') +
            chunk(/    const _SPRITE_SONDERFALL = \{[\s\S]*?\n    \};\n/, '_SPRITE_SONDERFALL') +
            chunk(/    function spriteSlug\(en\) \{[\s\S]*?\n    \}\n/, 'spriteSlug') +
            chunk(/    function grundformSlug\(en\) \{[\s\S]*?\n    \}\n/, 'grundformSlug') +
            'return grundformSlug;')();
        const ohne = DEX.entries.filter(e => e.form === 'Mega' && !g(e.en)).map(e => e.en);
        assert.deepEqual(ohne, [], 'ohne Grundform gibt es keinen Rueckfall');
    });

    it('die Legende erklärt den Rahmen, die Quelle steht auf „Quellen & Methodik“ — in beiden Sprachen', () => {
        const treffer = [...SRC.matchAll(/legendSprite:/g)];
        assert.equal(treffer.length, 2, `${treffer.length} statt 2 Sprachfassungen`);
        // Wir spiegeln fremde Arbeit. Sie zu nennen ist das Mindeste,
        // und es macht fuer Leser nachvollziehbar, woher die Bilder
        // kommen.
        const zeilen = SRC.split('\n').filter((z) => z.includes('legendSprite:'));
        // SC-73 (Hausi 25.12.2026): Quellzeilen bei Champions und Pocket weg,
        // gesammelt genannt — aber genannt.
        const quellen = fs.readFileSync(path.join(__dirname, '..', '..', '..', 'js', 'app-quellen.js'), 'utf8');
        assert.equal((quellen.match(/Icons (und Statusregeln|and status rules): PokéWiki/g) || []).length, 2);
        for (const z of zeilen) {
            assert.match(z, /Champions/, `das Spiel fehlt in: ${z.trim()}`);
        }
        // Die alte Fassung behauptete, fuer neun Mega-Formen gebe es
        // kein Bild. Seit dem Spiegel stimmt das nicht mehr.
        assert.ok(!/legendSprite:[^\n]*neun/.test(SRC),
            'die Legende nennt noch die neun fehlenden Mega-Formen');
    });
});

/* ═══════════════════════════════════════════════════════════════════
 * Wer die Bilder zeichnet
 *
 * BEFUND (31.08.2026): Pokédex, Nutzung und Matchups liefen schon ueber
 * championsSprite. Teams, Team-Builder und "Das spiele ich" nicht — sie
 * gingen ueber ArchetypeIcons, also direkt auf Limitless. In der
 * Teams-Ansicht standen deshalb weiter drei Loecher, nachdem der
 * Pokédex laengst sauber war.
 *
 * Diese Zusicherungen halten fest, dass alle Champions-Ansichten
 * denselben Weg nehmen. Ohne sie faellt eine neue Ansicht still auf
 * Limitless zurueck und das Problem kommt in einer Ecke wieder, in die
 * niemand schaut.
 * ═══════════════════════════════════════════════════════════════════ */
/* spriteImg wird AUSGEFUEHRT und das erzeugte Markup gelesen.
 *
 * Die uebrigen Zusicherungen pruefen die Bausteine einzeln. Sie blieben
 * beide gruen, als testweise (a) die Showdown-Umrechnung und (b) die
 * Grundart-Stufe aus spriteImg entfernt wurden — die Bausteine waren ja
 * noch da, nur benutzt hat sie niemand mehr. Genau diese Luecke schliesst
 * dieser Block. */
describe('das erzeugte Bild-Markup', () => {
    const bild = new Function('LOKAL_BASIS', 'SPRITE_BASIS',
        chunk(/    const _REGION_SUFFIX = \{[\s\S]*?\n    \};\n/, '_REGION_SUFFIX')
        + chunk(/    const _SPRITE_SONDERFALL = \{[\s\S]*?\n    \};\n/, '_SPRITE_SONDERFALL')
        + chunk(/    function spriteSlug\(en\) \{[\s\S]*?\n    \}\n/, 'spriteSlug')
        + chunk(/    function lokalName\(en\) \{[\s\S]*?\n    \}\n/, 'lokalName')
        + chunk(/    const _SD_REGION = \{[\s\S]*?\n    \]\);\n/, 'Showdown-Tabellen')
        + chunk(/    const _SD_ANZEIGE = \{[^\n]*\};\n/, '_SD_ANZEIGE')
        + chunk(/    function showdownZuAnzeige\(nm\) \{[\s\S]*?\n    \}\n/, 'showdownZuAnzeige')
        + chunk(/    function basisName\(en\) \{[\s\S]*?\n    \}\n/, 'basisName')
        + chunk(/    function grundformSlug\(en\) \{[\s\S]*?\n    \}\n/, 'grundformSlug')
        + chunk(/    function spriteImg\(en, cls\) \{[\s\S]*?\n    \}\n/, 'spriteImg')
        + 'return spriteImg;')('LOK/', 'R2/');

    const attr = (html, n) => (html.match(new RegExp(n + '="([^"]*)"')) || [, null])[1];

    it('zeigt zuerst auf die eigene Datei', () => {
        const h = bild('Mega Raichu Y', 'x');
        assert.equal(attr(h, 'src'), 'LOK/mega-raichu-y.png');
        assert.equal(attr(h, 'data-stufe'), 'lokal');
    });

    it('rechnet Showdown-Namen um, bevor es die Datei bildet', () => {
        // Ohne die Umrechnung stuende hier LOK/raichu-mega-y.png — eine
        // Datei, die es nicht gibt. Genau die drei Loecher der
        // Teams-Ansicht vom 31.08.
        for (const [sd, datei] of [
            ['Raichu-Mega-Y', 'mega-raichu-y'],
            ['Scovillain-Mega', 'mega-scovillain'],
            ['Staraptor-Mega', 'mega-staraptor'],
            ['Ninetales-Alola', 'alolan-ninetales'],
            ['Tauros-Paldea-Aqua', 'paldean-tauros-aqua-breed'],
        ]) {
            assert.equal(attr(bild(sd, ''), 'src'), 'LOK/' + datei + '.png', sd);
        }
    });

    it('legt fuer jede Stufe etwas Brauchbares hin', () => {
        const h = bild('Raichu-Mega-Y', '');
        assert.equal(attr(h, 'data-fremd'), 'raichu-mega-y', 'Limitless-Stufe fehlt');
        assert.equal(attr(h, 'data-grundlokal'), 'raichu', 'eigene Grundart-Stufe fehlt');
        assert.equal(attr(h, 'data-grundform'), 'raichu', 'fremde Grundart-Stufe fehlt');
    });

    it('gibt auch Formen ohne eigenes Bild einen Rueckfall', () => {
        // "Maushold-Four" steht so in den Replica-Teams, hat aber weder
        // bei uns noch bei Limitless ein eigenes Bild. Ohne die
        // Grundart-Stufe bliebe die Zelle leer.
        assert.equal(attr(bild('Maushold-Four', ''), 'data-grundlokal'), 'maushold');
        // Und die Formnamen OHNE Klammern aus den Nutzungsdaten. Am
        // 31.08. war "Basculegion Male" nach dem Umbau das letzte
        // kaputte Bild auf der ganzen Seite.
        for (const [n, grund] of [
            ['Basculegion Male', 'basculegion'],
            ['Aegislash Shield Forme', 'aegislash'],
            ['Palafin Zero Form', 'palafin'],
            ['Vivillon Fancy Pattern', 'vivillon'],
        ]) {
            assert.equal(attr(bild(n, ''), 'data-grundlokal'), grund, n);
        }
    });

    it('erfindet fuer einteilige Namen keine Grundart', () => {
        // Sonst zeigte "Dragapult" bei einem Fehlschlag irgendein
        // anderes Bild statt gar keins.
        assert.equal(attr(bild('Dragapult', ''), 'data-grundlokal'), '');
        assert.equal(attr(bild('Garchomp', ''), 'data-grundlokal'), '');
    });

    it('haengt die Fehlerbehandlung an, sonst greift keine Stufe', () => {
        assert.match(bild('Dragapult', ''), /onerror="window\.championsSprite/);
    });

    it('reicht die Klasse durch und bleibt bei Unsinn stumm', () => {
        assert.match(bild('Dragapult', 'sq-mate-img'), /class="sqp-sprite sq-mate-img"/);
        assert.equal(bild('', ''), '');
        assert.equal(bild(null, ''), '');
    });
});

describe('alle Champions-Ansichten nehmen denselben Bildweg', () => {
    const ANSICHTEN = {
        'app-side-quest.js': 'Teams',
        'app-side-quest-builder.js': 'Team-Builder',
        'app-side-quest-play.js': 'Das spiele ich',
        'app-side-quest-usage.js': 'Nutzung',
        'app-side-quest-matchups.js': 'Matchups',
    };

    for (const [datei, ansicht] of Object.entries(ANSICHTEN)) {
        it(`${ansicht} fragt championsSprite zuerst`, () => {
            const q = fs.readFileSync(path.join(ROOT, 'js', datei), 'utf8');
            assert.match(q, /window\.championsSprite/,
                `${datei} kennt den Champions-Bildweg nicht`);
            const cs = q.indexOf('window.championsSprite');
            const ai = q.indexOf('window.ArchetypeIcons');
            if (ai > -1) {
                assert.ok(cs < ai,
                    `${datei} fragt ArchetypeIcons vor championsSprite — dann `
                    + 'landen die Champions-eigenen Mega-Formen wieder bei Limitless');
            }
        });
    }

    it('keine Champions-Ansicht baut die Limitless-Adresse als ERSTES', () => {
        // Ein direkt gebautes R2-Bild ist nur als letzter Rueckfall in
        // Ordnung — dann naemlich, wenn gar kein Modul geladen ist.
        for (const datei of Object.keys(ANSICHTEN)) {
            const q = fs.readFileSync(path.join(ROOT, 'js', datei), 'utf8');
            const r2 = q.indexOf('r2.limitlesstcg.net');
            if (r2 < 0) continue;
            assert.ok(q.indexOf('window.championsSprite') < r2,
                `${datei} baut die Limitless-Adresse vor dem Champions-Bildweg`);
        }
    });
});
