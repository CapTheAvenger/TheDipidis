/**
 * "KEIN VEROEFFENTLICHTES SHINY" — SEIT WANN?
 *
 * WAS BEHAUPTET WIRD, UND WO
 * --------------------------
 * js/app-side-quest-pokedex.js zeichnet im Herkunftsblock jeder Art
 * einen von zwei Saetzen:
 *
 *     "Shiny ist veröffentlicht"      (Treffer in data/pokemon_go_shiny.json)
 *     "Kein veröffentlichtes Shiny"   (kein Treffer)
 *
 * GEMESSEN 10.09.2026 — WOHER DIE ANGABE STAMMT
 * ---------------------------------------------
 * data/pokemon_go_shiny.json fuehrt ihre Herkunft vollstaendig:
 *   quelle       https://leekduck.com/shiny/pms.json
 *   quelle_name  LeekDuck Shiny Checklist
 *   stand        2026/09/10
 *   Umfang       852 Grundformen, 56 Megaformen, 50 Regionalformen
 *                (alola 18, galar 18, hisui 12, paldea 2)
 *   angekuendigt_uebersprungen  12 — Eintraege mit einem
 *                Veroeffentlichungsdatum in der Zukunft fliegen beim Bau
 *                raus, sonst behauptete die Seite Fangbarkeit fuer etwas,
 *                das es noch nicht gibt.
 * Die Angabe ist also BELEGT — sie steht nicht ohne Quelle da.
 *
 * DER BEFUND, DEN DIESE DATEI SCHLIESST
 * -------------------------------------
 * Der Quell-URL stand auf dem Schirm, das DATUM nicht. Die Datei selbst
 * schreibt in `_meta.lesart_kein_treffer` woertlich "zum Stand der
 * Quelle" — genau dieser Vorbehalt fehlte in der Anzeige. Eine
 * Verneinung ohne Datum liest sich als Aussage ueber heute, und
 * scripts/scrape_pokemon_go_shiny.py laeuft nicht taeglich. Der
 * Nachbarblock (GO-Artenliste) zeigt seinerseits die Veraltet-Warnung
 * seiner Quelle; der Shiny-Block zeigte nichts.
 *
 * Seit dem 10.09.2026 steht das Datum daneben:
 *     "Quelle: https://leekduck.com/shiny/pms.json · Stand: 10.09.2026"
 *
 * WAS HIER NICHT GEPRUEFT WIRD
 * ----------------------------
 * Ob leekduck.com die Liste heute noch so ausliefert, und ob die 852
 * Grundformen stimmen. Der Sandkasten hat keinen Netzweg dorthin
 * (dieselbe Lage wie bei limitlesstcg.com und cardmarket.com). Geprueft
 * wird, dass die Seite die Herkunft VOLLSTAENDIG anschreibt — nicht,
 * dass die Herkunft recht hat.
 */

const { describe, it } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const WURZEL = path.join(__dirname, '..', '..', '..');
const lies = (...p) => fs.readFileSync(path.join(WURZEL, ...p), 'utf8');

const DEX   = lies('js', 'app-side-quest-pokedex.js');
const SHINY = JSON.parse(lies('data', 'pokemon_go_shiny.json'));

/* UI-173 (04.12.2026): standLesbar() ist mit der Quell-/Standzeile aus dem
   Detail entfernt — Quelle und Stand stehen unter Quellen & Methodik. */

describe('die Shiny-Angabe traegt ihre Herkunft in der Datei', () => {

    it('Quelle, Quellname und Stand stehen im _meta', () => {
        const m = SHINY._meta;
        assert.ok(m, 'data/pokemon_go_shiny.json hat keinen _meta-Block');
        assert.match(String(m.quelle), /^https?:\/\//,
            'die Quelle ist keine abrufbare Adresse — dann kann sie niemand nachschlagen');
        assert.ok(String(m.quelle_name || '').trim(), 'die Quelle hat keinen Namen');
        assert.match(String(m.stand), /^\d{4}[-/]\d{2}[-/]\d{2}$/,
            `_meta.stand ist kein lesbares Datum: ${JSON.stringify(m.stand)}`);
    });

    it('die Lesart der VERNEINUNG steht dabei — sie ist die heiklere', () => {
        /* Ein Treffer ist selbsterklaerend. Ein fehlender Eintrag kann
           "gibt es nicht" oder "wissen wir nicht" heissen, und nur die
           Datei kann sagen, welches von beiden. */
        const m = SHINY._meta;
        assert.ok(String(m.lesart_kein_treffer || '').trim(),
            'ohne lesart_kein_treffer ist "Kein veröffentlichtes Shiny" nicht einzuordnen');
        assert.match(m.lesart_kein_treffer, /Stand der Quelle/,
            'die Lesart nennt nicht mehr, dass die Verneinung am Stand der Quelle haengt — '
            + 'dann darf sie auch nicht mehr als belastbar gelten');
    });

    it('angekuendigte, noch nicht fangbare Shinys sind ausgezaehlt', () => {
        assert.equal(typeof SHINY._meta.angekuendigt_uebersprungen, 'number',
            'ohne diese Zahl weiss niemand, ob der Datumsfilter beim Bau gegriffen hat');
        assert.ok(SHINY._meta.angekuendigt_uebersprungen >= 0);
    });
});

describe('die Herkunft steht unter Quellen & Methodik (UI-173, Hausi 04.12.2026)', () => {

    it('Quellen & Methodik nennt die Shiny-Quelle und die GO-Liste samt Vorbehalt', () => {
        const Q = fs.readFileSync(path.join(WURZEL, 'js', 'app-quellen.js'), 'utf8');
        assert.ok(Q.includes(SHINY._meta.quelle.replace('https://', '')),
            'die Shiny-Quelle steht nicht in Quellen & Methodik');
        assert.match(Q, /das kein Beleg, dass es sie in GO nicht gibt/);
    });

    it('der Satz „PokéWiki, pogoapi.net und LeekDuck zusammen“ hält sich an die Daten', () => {
        const GO = JSON.parse(fs.readFileSync(path.join(WURZEL, 'data', 'pokemon_go_liste.json'), 'utf8'));
        const Q = fs.readFileSync(path.join(WURZEL, 'js', 'app-quellen.js'), 'utf8');
        assert.match(Q, /PokéWiki, pogoapi\.net und LeekDuck zusammen/);
        assert.match(Q, /PokéWiki, pogoapi\.net and LeekDuck combined/);
        for (const [name, adresse] of [['pokewiki', 'pokewiki.de'], ['pogoapi', 'pogoapi.net'], ['leekduck', 'leekduck.com']])
            assert.ok(String(GO._meta.quellen[name]).includes(adresse), name);
    });

    it('das Detail zeigt keine Quell- und Standzeile mehr', () => {
        assert.doesNotMatch(DEX, /sqp-herkunft-quelle|sqp-herkunft-warnung/);
    });

    it('beide Saetze der Behauptung stehen weiter woertlich da', () => {
        assert.match(DEX, /shinyJa: 'Shiny ist veröffentlicht'/);
        assert.match(DEX, /shinyNein: 'Kein veröffentlichtes Shiny'/);
    });
});

describe('NICHT GEPRUEFT — ausdruecklich', () => {
    it('ob leekduck.com die Liste heute noch so ausliefert', () => {
        /* Kein Netzweg aus dem Sandkasten. Diese Zusicherung steht hier,
           damit die Luecke einen Namen hat und nicht als Abdeckung
           durchgeht. Was hier geprueft werden KANN, ist nur, dass die
           Adresse ueberhaupt noch dasteht. */
        assert.equal(SHINY._meta.quelle, 'https://leekduck.com/shiny/pms.json',
            'die Quelladresse hat sich geaendert — dann gilt der Umfang oben '
            + 'nicht mehr und die Zahlen im Kopf dieser Datei muessen neu '
            + 'gemessen werden');
    });
});
