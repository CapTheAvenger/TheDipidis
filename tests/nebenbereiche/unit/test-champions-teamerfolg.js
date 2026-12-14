/**
 * Champions: Teams nach Erfolg (FE-87, 14.12.2026) — AUSGEFUEHRT.
 *
 * js/champions-teamerfolg.js sortiert und filtert die Zusammenstellungen
 * aus data/champions_team_erfolg.json und zeichnet den Pokédex-Kasten.
 * Geprueft wird das VERHALTEN am echten Modul in einem vm-Kontext, nicht
 * sein Quelltext:
 *
 *   * Rang nach Wilson-Untergrenze, erst ab der Mindestzahl aus den Daten
 *     (eine Summe oder die rohe Quote wuerde Gluecksfaelle nach oben holen)
 *   * ein Platz behaelt beim Filtern seine Nummer
 *   * die Filter Code, Spielstil und Arten (Mega zaehlt zur Grundart)
 *   * Trends erst ab sieben Tagen Verlauf
 *   * der Pokédex-Kasten nennt die Teamzahl AUS DEN DATEN
 *   * artSchluessel ist spiegelgleich zu art_schluessel() im Erzeuger
 */
const { describe, it } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const { spawnSync } = require('node:child_process');

const ROOT = path.resolve(__dirname, '..', '..', '..');
const QUELLE = fs.readFileSync(path.join(ROOT, 'js/champions-teamerfolg.js'), 'utf8');

function modul() {
    const ctx = { window: {}, console, fetch: () => Promise.reject(new Error('kein Netz')) };
    vm.createContext(ctx);
    vm.runInContext(QUELLE, ctx);
    return ctx.window.ChampionsTeamerfolg;
}

const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const H = (lang) => ({ esc, icon: () => '', deMap: { Charizard: 'Glurak', Froslass: 'Frosdedje', Indeedee: 'Servol' }, lang });

function z(namen, einsaetze, siege, niederlagen, wilson, extra) {
    return Object.assign({
        schluessel: namen.join('|'),
        pokemon: namen.map((n) => ({ name: n, item: '' })),
        einsaetze, siege, niederlagen,
        siegquote: Math.round(10000 * siege / (siege + niederlagen)) / 100,
        wilson_unten: wilson,
        spielstil: [], beste_platzierung: null, teams: [], codes: [],
    }, extra || {});
}

// Absichtlich so gebaut, dass jede falsche Rangregel eine andere
// Reihenfolge ergibt: B hat die hoechste rohe Quote (4 Einsaetze, unter
// der Mindestzahl), C die meisten Siege, A die hoechste Untergrenze.
function testdaten() {
    return {
        _meta: { min_einsaetze_rang: 10, teams_gesamt: 777, quelle: 'Pikalytics Team-Usage', erzeugt_am: '2026-12-14' },
        zusammenstellungen: [
            z(['Charizard-Mega-Y', 'Froslass', 'A3', 'A4', 'A5', 'A6'], 20, 60, 20, 63.0, { spielstil: ['sonne', 'schnee'] }),
            z(['B1', 'B2', 'B3', 'B4', 'B5', 'B6'], 4, 30, 1, 80.0),
            z(['C1', 'C2', 'Froslass', 'C4', 'C5', 'C6'], 100, 300, 250, 50.4, { codes: [{ code: 'ABC123', quelle: 'VGCPastes' }], spielstil: ['tailwind'] }),
            z(['Charizard', 'D2', 'D3', 'D4', 'D5', 'D6'], 12, 30, 18, 48.0),
        ],
        kerne4: [],
        arten: { froslass: { einsaetze: 120, siege: 360, niederlagen: 270, siegquote: 57.14, anteil: 15.4 } },
        verlauf: [{ datum: '2026-12-14', anteil: { froslass: 15.4 } }],
    };
}

describe('Teamerfolg: Rangliste', () => {
    it('Erfolg reiht nach Untergrenze und laesst nur Teams ab der Mindestzahl zu', () => {
        const TE = modul();
        const r = TE.rangliste(testdaten(), 'erfolg');
        assert.deepEqual(r.map((e) => e.z.pokemon[0].name), ['Charizard-Mega-Y', 'C1', 'Charizard']);
        assert.deepEqual(r.map((e) => e.rang), [1, 2, 3]);
    });

    it('die Mindestzahl kommt aus den Daten, nicht aus dem Code', () => {
        const TE = modul();
        const d = testdaten();
        d._meta.min_einsaetze_rang = 3;
        assert.equal(TE.rangliste(d, 'erfolg')[0].z.pokemon[0].name, 'B1');
    });

    it('Beliebtheit reiht nach Einsaetzen und zeigt alle', () => {
        const TE = modul();
        const r = TE.rangliste(testdaten(), 'beliebtheit');
        assert.deepEqual(r.map((e) => e.z.einsaetze), [100, 20, 12, 4]);
    });

    it('ein Platz behaelt beim Filtern seine Nummer', () => {
        const TE = modul();
        const r = TE.filtern(TE.rangliste(testdaten(), 'erfolg'), { nurMitCode: true });
        assert.equal(r.length, 1);
        assert.equal(r[0].rang, 2);
    });
});

describe('Teamerfolg: Filter', () => {
    it('Spielstil filtert nach dem Schluessel', () => {
        const TE = modul();
        const r = TE.filtern(TE.rangliste(testdaten(), 'erfolg'), { spielstil: 'schnee' });
        assert.deepEqual(r.map((e) => e.rang), [1]);
    });

    it('der Artenfilter zaehlt Mega-Formen zur Grundart und verlangt ALLE Arten', () => {
        const TE = modul();
        const rang = TE.rangliste(testdaten(), 'erfolg');
        assert.deepEqual(TE.filtern(rang, { arten: ['Charizard'] }).map((e) => e.rang), [1, 3]);
        assert.deepEqual(TE.filtern(rang, { arten: ['Charizard', 'Froslass'] }).map((e) => e.rang), [1]);
    });

    it('der Artenwaehler bietet die Grundart einmal an, mit der Zahl der Zusammenstellungen', () => {
        const TE = modul();
        const arten = TE.artenListe(TE.rangliste(testdaten(), 'erfolg'));
        const glurak = arten.filter((a) => TE.artSchluessel(a.name) === 'charizard');
        assert.equal(glurak.length, 1);
        assert.equal(glurak[0].zahl, 2);
        assert.ok(!/mega/i.test(glurak[0].name), 'der Waehler zeigt eine Mega-Endung');
    });
});

describe('Teamerfolg: Trends', () => {
    it('unter sieben Tagen Verlauf gibt es keine Trends, nur die Zahl der Tage', () => {
        const TE = modul();
        const t = TE.trends(testdaten().verlauf);
        assert.equal(t.auf, null);
        assert.equal(t.tage, 1);
    });

    it('ab sieben Tagen vergleicht er den neuesten mit dem Tag sechs davor', () => {
        const TE = modul();
        const v = [];
        for (let i = 0; i < 7; i++) v.push({ datum: '2026-12-1' + i, anteil: { a: 10 + i, b: 20 - 2 * i } });
        const t = TE.trends(v);
        assert.equal(t.auf[0].art, 'a');
        assert.equal(t.auf[0].diff, 6);
        assert.equal(t.ab[0].art, 'b');
        assert.equal(t.ab[0].diff, -12);
    });
});

describe('Teamerfolg: Anzeige', () => {
    it('Namen: Mega, Formen und weibliche Formen werden lesbar', () => {
        const TE = modul();
        const de = H('de').deMap;
        assert.equal(TE.anzeigeName('Charizard-Mega-Y', de, 'de'), 'Mega-Glurak Y');
        assert.equal(TE.anzeigeName('Indeedee-F', de, 'de'), 'Servol ♀');
        assert.equal(TE.anzeigeName('Floette-Eternal', de, 'de'), 'Floette (Ewig)');
        assert.equal(TE.anzeigeName('Charizard-Mega-Y', de, 'en'), 'Mega Charizard Y');
    });

    it('die Ansicht zeigt Code-Knoepfe im Markup, das der Teams-Reiter verdrahtet', () => {
        const TE = modul();
        const erg = TE.ansichtHtml(testdaten(), { ansicht: 'erfolg' }, H('de'));
        assert.equal(erg.treffer, 3);
        assert.match(erg.html, /class="side-quest-copy-btn" type="button" data-code="ABC123"/);
        assert.match(erg.html, /kein Code/);
    });

    it('ohne Datei gibt es einen Leerzustand und keine Karte', () => {
        const TE = modul();
        const erg = TE.ansichtHtml({ _fehlt: true, zusammenstellungen: [] }, { ansicht: 'erfolg' }, H('de'));
        assert.equal(erg.treffer, 0);
        assert.doesNotMatch(erg.html, /sq-erfolg-karte/);
    });
});

describe('Teamerfolg: Pokédex-Kasten haelt sich an die Daten', () => {
    it('Siegquote, Teamzahl und Gesamtzahl stammen aus der Datei', () => {
        const TE = modul();
        TE._setzeDaten(testdaten());
        const html = TE.pokedexKastenHtml({ en: 'Mega Froslass', meta: { slug: 'froslass' } }, H('de'));
        const text = html.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ');
        assert.match(text, /57,14 %/);
        assert.match(text, /120 von 777/);
    });

    it('eine Art ohne Teams bekommt keine erfundene Quote', () => {
        const TE = modul();
        TE._setzeDaten(testdaten());
        const html = TE.pokedexKastenHtml({ en: 'Pinsir', meta: { slug: 'pinsir' } }, H('de'));
        assert.doesNotMatch(html, /%/);
        assert.match(html, /keinem der 777/);
    });

    it('ohne Datei kein Kasten', () => {
        const TE = modul();
        assert.equal(TE.pokedexKastenHtml({ en: 'Froslass', meta: { slug: 'froslass' } }, H('de')), '');
    });
});

describe('Teamerfolg: Artschluessel spiegelgleich zum Erzeuger', () => {
    it('JS und Python liefern fuer dieselben Namen denselben Schluessel', () => {
        const TE = modul();
        const namen = ['Charizard-Mega-Y', 'Mega Froslass', 'Indeedee-F', 'Floette-Eternal', 'Kommo-o',
            'Garchomp-Mega-Z', 'Tatsugiri-Curly-Mega', 'Arcanine-Hisui', 'Porygon-Z', 'Raichu-Mega-X', 'Sneasler'];
        const py = spawnSync('python3', ['-c',
            'import json,sys; sys.path.insert(0, "scripts"); import scrape_champions_teamerfolg as t; '
            + 'print(json.dumps([t.art_schluessel(n) for n in json.loads(sys.argv[1])]))',
            JSON.stringify(namen)], { cwd: ROOT, encoding: 'utf8' });
        assert.equal(py.status, 0, 'Python-Aufruf fehlgeschlagen: ' + py.stderr);
        assert.deepEqual(namen.map(TE.artSchluessel), JSON.parse(py.stdout.trim()));
    });
});

describe('Teamerfolg: eingebunden', () => {
    const ohneKommentare = (s) => s.replace(/\/\*[\s\S]*?\*\//g, '').replace(/(^|[^:])\/\/[^\n]*/g, '$1');

    it('Seite und Service Worker laden das Modul', () => {
        assert.match(fs.readFileSync(path.join(ROOT, 'index.html'), 'utf8'), /js\/champions-teamerfolg\.js/);
        assert.match(fs.readFileSync(path.join(ROOT, 'service-worker.js'), 'utf8'), /'\.\/js\/champions-teamerfolg\.js'/);
    });

    it('Teams-Reiter und Pokédex rufen das Modul auf', () => {
        const sq = fs.readFileSync(path.join(ROOT, 'js/app-side-quest.js'), 'utf8');
        const pd = fs.readFileSync(path.join(ROOT, 'js/app-side-quest-pokedex.js'), 'utf8');
        const sqK = ohneKommentare(sq);
        assert.ok(sqK.length > sq.length * 0.3, 'das Ausschneiden hat zu viel entfernt');
        assert.match(sqK, /TE\.ansichtHtml\(/);
        assert.match(sqK, /TE\.leisteHtml\(/);
        assert.match(ohneKommentare(pd), /pokedexKastenHtml\(/);
    });
});
