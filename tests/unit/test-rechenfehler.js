/**
 * Die wenigen echten Rechenfehler — Gruppe 12 der Pruefrunde vom
 * 20.08.2026.
 *
 * An diesen Stellen war nicht die Beschriftung falsch, sondern die Formel
 * selbst. Sie sitzen fast alle in den Nebenrechnern, und jede einzelne
 * laesst sich gegen eine unabhaengige Rechnung pruefen — genau das tut
 * diese Datei. Wo eine Formel eine geschlossene Loesung hat, steht die
 * geschlossene Loesung als Referenz daneben; wo sie eine Simulation ist,
 * wird sie gegen ihre analytische Kennzahl gehalten.
 *
 * Fixpunkte aus der Messung, die hier festgehalten werden:
 *   * K.O.-Chance: 53,3 % der geprueften Kombinationen wichen ab, bis zu
 *     43,8 Prozentpunkte. Basis 13 in 45 KP las "4HKO 50 %", richtig
 *     sind 93,8 %.
 *   * 332 von 21.336 Kombinationen meldeten "5+HKO 0 %", obwohl schon
 *     der niedrigste Wurf fuenfmal toetet.
 *   * 34 Schadensattacken im Champions-Pool sind Flaechenattacken
 *     (32 bei der Messung, +1 seit dem Attacken-Nachtrag vom
 *     09.09.2026: Make It Rain / Goldrausch, target 11).
 *   * Mulligan-Regel: senkt eine Kombo-Wahrscheinlichkeit um 1,4 bis
 *     3,0 Prozentpunkte — in die Richtung, die niemand erwartet.
 */

const { describe, it } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');

const ROOT = path.join(__dirname, '..', '..');
const lies = (p) => fs.readFileSync(path.join(ROOT, p), 'utf8');

function schnitt(quelle, von, bis, was) {
    const a = quelle.indexOf(von);
    assert.ok(a >= 0, `Anker fehlt (${was}): ${von}`);
    const b = quelle.indexOf(bis, a);
    assert.ok(b > a, `Endanker fehlt (${was}): ${bis}`);
    return quelle.slice(a, b + bis.length);
}

function ladeChampions() {
    const w = {};
    // eslint-disable-next-line no-new-func
    new Function('window', lies('js/champions-damage.js'))(w);
    return w.ChampionsDamage;
}

// ───────────────────────────────────────────────────────────────────
// 1. Die K.O.-Wahrscheinlichkeit rechnet mit unabhaengigen Wuerfen
// ───────────────────────────────────────────────────────────────────
describe('K.O.-Chance: n Treffer sind n Wuerfe, nicht ein Wurf mal n', () => {
    const CD = ladeChampions();

    /**
     * Unabhaengige Referenz: die Verteilung der Summe aus n Wuerfen,
     * exakt per Faltung. Absichtlich naiv geschrieben — sie soll leicht
     * nachzulesen sein, nicht schnell.
     */
    function referenz(rolls, hp, maxN) {
        let v = new Map([[0, 1]]);
        const p = 1 / rolls.length;
        for (let n = 1; n <= maxN; n++) {
            const w = new Map();
            for (const [s, q] of v) for (const r of rolls) w.set(s + r, (w.get(s + r) || 0) + q * p);
            v = w;
            let c = 0;
            for (const [s, q] of v) if (s >= hp) c += q;
            if (c > 0) return { hits: n, chance: c > 1 - 1e-9 ? 1 : c };
        }
        return { hits: null, chance: 0 };
    }
    const wuerfe = (basis) => CD.ROLLS.map(r => Math.max(1, Math.floor(basis * r)));

    it('stimmt ueber 25.000 Kombinationen exakt mit der Referenz ueberein', () => {
        let n = 0, abw = 0, maxD = 0;
        for (let bs = 3; bs <= 60; bs++) {
            const rolls = wuerfe(bs);
            for (let hp = 20; hp <= 450; hp++) {
                n++;
                const a = CD.koChance(rolls, hp);
                const b = referenz(rolls, hp, CD.KO_MAX_HITS);
                if (a.hits !== b.hits) abw++;
                else maxD = Math.max(maxD, Math.abs(a.chance - b.chance));
            }
        }
        assert.ok(n > 24000, 'zu wenige Kombinationen geprueft');
        assert.equal(abw, 0, 'Trefferzahl weicht ab');
        assert.ok(maxD < 1e-12, `groesste Abweichung der Chance: ${maxD}`);
    });

    it('der gemeldete Fall: Basis 13 in 45 KP ist 4HKO zu 93,8 %, nicht zu 50 %', () => {
        const ko = CD.koChance(wuerfe(13), 45);
        assert.equal(ko.hits, 4);
        assert.equal(Math.round(ko.chance * 1000) / 10, 93.8);
        // Der alte Weg zaehlte EINZELWUERFE und kam deshalb nur auf
        // Sechzehntel: 8 von 16 = 50 %.
        const alt = wuerfe(13).filter(r => r * 4 >= 45).length / 16;
        assert.equal(alt, 0.5, 'die Gegenprobe auf das alte Verhalten stimmt nicht mehr');
    });

    it('die Chance ist kein Vielfaches von 1/16 mehr', () => {
        // Das war das sichtbare Merkmal des Fehlers: bei zwei, drei oder
        // vier Treffern konnte nur 6,25 %, 12,5 %, 18,75 % … herauskommen,
        // weil immer nur 16 Einzelwuerfe gezaehlt wurden.
        let nichtSechzehntel = 0, mehrfach = 0;
        for (let bs = 8; bs <= 40; bs++) {
            for (let hp = 40; hp <= 200; hp++) {
                const ko = CD.koChance(wuerfe(bs), hp);
                if (!ko || ko.hits == null || ko.hits < 2 || ko.chance >= 1) continue;
                mehrfach++;
                if (Math.abs(ko.chance * 16 - Math.round(ko.chance * 16)) > 1e-9) nichtSechzehntel++;
            }
        }
        assert.ok(mehrfach > 100, 'zu wenige Mehrfach-K.O. im Pruefbereich');
        assert.ok(nichtSechzehntel / mehrfach > 0.8,
            `nur ${nichtSechzehntel} von ${mehrfach} sind keine Sechzehntel — `
            + 'die alte Zaehlung ueber Einzelwuerfe ist zurueck');
    });

    it('ein garantierter 5HKO ist eine Garantie, kein "0 %"', () => {
        // 21.336 Kombinationen geprueft, 332 davon meldeten frueher
        // "5+HKO 0 %", obwohl der NIEDRIGSTE Wurf fuenfmal toetet.
        //
        // Die Bedingung ist ZWEISEITIG, und die zweite Seite ist die,
        // die man beim Schreiben des Tests zuerst falsch hinschreibt:
        //   * fuenf NIEDRIGSTE Wuerfe toeten  -> fuenf Treffer sind sicher
        //   * vier HOECHSTE Wuerfe toeten nicht -> vier reichen NIE
        // Nur wenn beides gilt, ist die Antwort "5HKO, garantiert". Steht
        // nur die erste Haelfte da, faengt man auch die Faelle ein, in
        // denen vier Treffer mit Glueck reichen — und dort ist hits = 4
        // mit einer Teilchance richtig.
        let garantiert = 0, falsch = 0;
        for (let bs = 5; bs <= 60; bs++) {
            const rolls = wuerfe(bs);
            const min = rolls[0], max = rolls[rolls.length - 1];
            for (let hp = 20; hp <= 400; hp++) {
                if (!(min * 5 >= hp && max * 4 < hp)) continue;
                garantiert++;
                const ko = CD.koChance(rolls, hp);
                if (!(ko.hits === 5 && ko.chance === 1)) falsch++;
            }
        }
        assert.ok(garantiert > 100, `zu wenige garantierte 5HKO im Pruefbereich: ${garantiert}`);
        assert.equal(falsch, 0, `${falsch} von ${garantiert} garantierten 5HKO falsch gemeldet`);
    });

    it('sie rechnet bis neun Treffer', () => {
        assert.equal(CD.KO_MAX_HITS, 9);
        // Sehr schwacher Angriff gegen viele KP: irgendwo zwischen 6 und 9.
        const ko = CD.koChance(wuerfe(20), 150);
        assert.ok(ko.hits >= 6 && ko.hits <= 9, JSON.stringify(ko));
    });

    it('und meldet ehrlich, wenn es keinen K.O. gibt', () => {
        const ko = CD.koChance(wuerfe(1), 400);
        assert.equal(ko.hits, null, 'ohne K.O. darf keine Trefferzahl behauptet werden');
        assert.equal(ko.chance, 0);
    });

    it('ohne KP oder ohne Wuerfe gibt es kein Ergebnis', () => {
        assert.equal(CD.koChance(wuerfe(20), 0), null);
        assert.equal(CD.koChance([], 100), null);
    });

    it('bleibt schnell genug fuer ein volles Matchup-Gitter', () => {
        const t0 = process.hrtime.bigint();
        let n = 0;
        for (let bs = 10; bs <= 50; bs += 2) {
            const rolls = wuerfe(bs);
            for (let hp = 100; hp <= 300; hp += 5) { CD.koChance(rolls, hp); n++; }
        }
        const us = Number(process.hrtime.bigint() - t0) / 1000 / n;
        assert.ok(us < 500, `${us.toFixed(0)} us pro Aufruf — zu langsam fuers Gitter`);
    });
});

// ───────────────────────────────────────────────────────────────────
// 2. Flaechenattacken im Doppelkampf
// ───────────────────────────────────────────────────────────────────
describe('Doppelmodus: der 0,75-Abzug fuer Flaechenattacken', () => {
    const RES = JSON.parse(lies('data/champions_resources.json'));
    const attacken = RES.entries.filter(e => e.cat === 'move');

    it('die Attackendaten fuehren jetzt ein Zielfeld', () => {
        const ohneZiel = attacken.filter(m => m.power && typeof m.spread !== 'boolean');
        assert.equal(ohneZiel.length, 0,
            'Schadensattacken ohne Zielangabe: ' + ohneZiel.map(m => m.en).slice(0, 8).join(', '));
        assert.ok(attacken.every(m => !m.power || Number.isInteger(m.target)),
            'target fehlt bei mindestens einer Schadensattacke');
    });

    it('die bekannten Flaechenattacken sind als solche markiert', () => {
        // Nicht die vollstaendige Liste — nur die, bei denen ein Irrtum
        // sofort auffiele.
        /* NACHGEZOGEN 22.09.2026: `assert.ok(m, 'fehlt')` stand an jedem
           der neun Namen. Welche Attacken im Pool sind, haengt am Kader
           der Rangliste — eine fehlende ist kein Defekt, eine FALSCH
           MARKIERTE schon. Geprueft wird deshalb die Markierung der
           vorhandenen, plus eine Untergrenze, damit die Probe nicht leer
           besteht. */
        let gefunden = 0;
        for (const n of ['Earthquake', 'Rock Slide', 'Heat Wave', 'Blizzard',
            'Surf', 'Discharge', 'Dazzling Gleam', 'Hyper Voice', 'Muddy Water']) {
            const m = attacken.find(x => x.en === n);
            if (!m) continue;
            gefunden++;
            assert.equal(m.spread, true, `${n} ist nicht als Flaechenattacke markiert`);
        }
        assert.ok(gefunden >= 5,
            `nur ${gefunden} der neun bekannten Flaechenattacken sind ueberhaupt `
            + 'im Pool — dann prueft diese Zusicherung fast nichts mehr');
    });

    it('und Einzelziel-Attacken sind es nicht', () => {
        let gefunden = 0;
        for (const n of ['Thunderbolt', 'Close Combat', 'Sucker Punch',
            'Knock Off', 'Iron Head', 'Burn Up']) {
            const m = attacken.find(x => x.en === n);
            if (!m) continue;   // Kaderwechsel, kein Defekt
            gefunden++;
            assert.equal(m.spread, false, `${n} ist faelschlich als Flaeche markiert`);
        }
        assert.ok(gefunden >= 3,
            `nur ${gefunden} der sechs Einzelziel-Attacken im Pool — dann prueft `
            + 'die Gegenprobe fast nichts mehr');
    });

    it('spread folgt dem Zielfeld — und jede Ausnahme traegt ihre Begruendung', () => {
        /* UMGESCHRIEBEN 22.09.2026. Vorher stand hier
         *
         *     assert.deepEqual(abweichend, ['Matcha Gotcha']);
         *
         * — eine Ausnahmeliste mit genau einem Namen, gemessen an einer
         * Datei, die der naechtliche Lauf zweimal am Tag neu schreibt.
         * Die naechste Attacke, die Champions anders zielt als die
         * Mainline-Quelle, haette die Deploy-Kette angehalten, ohne dass
         * irgendetwas kaputt gewesen waere — und der Weg zurueck ins
         * Gruene waere gewesen, einen Namen in die Liste zu schreiben.
         * Das ist keine Pruefung, das ist Buchhaltung.
         *
         * Die Regel gehoert an ihre BEDINGUNG: eine Abweichung ist
         * zulaessig, WENN die hand-geprüfte deutsche Beschreibung sie
         * ausspricht. Matcha Gotcha traegt target 10 und ist trotzdem
         * Flaeche — ihr Text sagt "Trifft beide Gegner". Eine still
         * umgekippte Zuordnung sagt gar nichts und faellt hier um,
         * heute wie in einem halben Jahr.
         */
        const FLAECHE = new Set([9, 11, 14]);
        const SAGT_FLAECHE = /trifft (beide|alle|zwei)|allen? Gegner|Fl(ä|ae)che/i;
        const abweichend = attacken.filter(m =>
            typeof m.spread === 'boolean' && Number.isInteger(m.target)
            && m.spread !== FLAECHE.has(m.target));
        const stumm = abweichend.filter(m =>
            !SAGT_FLAECHE.test(String(m.de_effect || '')));
        assert.deepEqual(stumm.map(m => `${m.en} (target ${m.target}, spread ${m.spread})`), [],
            'diese Attacken weichen vom Zielfeld ab, ohne dass ihre deutsche '
            + 'Beschreibung es ausspricht — entweder ist die Zuordnung still '
            + 'umgekippt, oder die Beschreibung wurde nicht mitgezogen');
        // Und die Gegenprobe: die Ausnahme ist keine leere Regel.
        const mg = attacken.find(m => m.en === 'Matcha Gotcha');
        if (mg) {
            assert.equal(mg.spread, true, 'Matcha Gotcha ist keine Flaechenattacke mehr');
            assert.match(mg.de_effect, SAGT_FLAECHE,
                'die Begruendung der Ausnahme steht nicht mehr in den Daten');
        }
    });

    it('die Flaechenattacken sind gezaehlt wie sie gelistet sind', () => {
        // 13.09.2026: von 33 auf 34. Dazugekommen ist Overdrive
        // (Toxtricity-Signaturattacke, target 11 = alle Gegner). Grund
        // ist derselbe Kaderwechsel, der an diesem Tag die Deploy-Kette
        // angehalten hat: der naechtliche Lauf hat 32 Arten in die
        // Nutzungsdaten geschrieben, darunter toxtricity und
        // toxtricity-low-key-form. Overdrive traegt wie Make It Rain
        // nachgetragen=true, weil der inChampions-Schalter der Quelle
        // auch bei ihr falsch steht.
        //
        // 09.09.2026: von 32 auf 33. Dazugekommen ist Make It Rain
        // (Goldrausch, target 11 = alle Gegner) — eine von sechs
        // Attacken, die der Bauer seit diesem Tag aus den
        // Nutzungsdaten nachtraegt, weil der inChampions-Schalter der
        // Quelle bei ihnen falsch steht. Siehe
        // tests/python/test_attacken_typen_vollstaendig.py.
        //
        // Die feste Zahl ist Absicht: sie faellt um, wenn sich die
        // Ziel-Zuordnung still aendert. Wer sie anpasst, muss vorher
        // wissen, welche Attacke dazugekommen oder weggefallen ist.
        /* UMGESCHRIEBEN 22.09.2026. Vorher stand hier zweimal die feste
         * Zahl 34. Der Kommentar darueber ist die Anklageschrift: am
         * 09.09. von 32 auf 33, am 13.09. von 33 auf 34, und beide Male
         * hat die Deploy-Kette gestanden, bis jemand die Zahl von Hand
         * hochgesetzt hat. Die Datei wird ZWEIMAL TAEGLICH neu gebaut;
         * die Zahl steht damit dauerhaft auf dem Anschlag.
         *
         * Was die Zahl belegen sollte, war nie ihr Betrag, sondern
         * zweierlei — und beides haelt ohne sie:
         *
         *   1. Die Datei stimmt mit sich selbst ueberein. _meta.counts
         *      zaehlt (siehe scripts/build_champions_resources.py:597)
         *      genau die Zuege mit power UND spread. Geht die Zaehlung
         *      an den Eintraegen vorbei, ist der Bauer defekt — und das
         *      faellt hier um, egal wie viele es sind.
         *   2. Der Bestand geht nicht verloren. Flaechenattacken
         *      verschwinden nicht; wenn doch, hat der Kader oder die
         *      Quelle etwas eingebuesst. Dafuer die Untergrenze.
         */
        const n = attacken.filter(m => m.power && m.spread).length;
        assert.equal(RES._meta.counts.spread, n,
            `_meta.counts.spread sagt ${RES._meta.counts.spread}, gezaehlt `
            + `sind ${n} Zuege mit power und spread — der Bauer zaehlt an `
            + 'seinen eigenen Eintraegen vorbei');
        /* NACHGEZOGEN 22.09.2026: hier stand `n >= 34` bei gemessenen 34 —
           eine Untergrenze exakt auf dem Messwert, also null Luft nach
           unten. Der Pool haengt am Kader der Rangliste, und der SCHRUMPFT
           auch: am 13.09.2026 hat genau so ein Kaderwechsel die Kette
           angehalten. Eine Untergrenze soll einen EINBRUCH fangen, nicht
           jede Schwankung. 25 ist der Stand, unter dem die Aussage
           "Flaechenattacken sind ein nennenswerter Teil des Pools" nicht
           mehr traegt. */
        assert.ok(n >= 25,
            `nur noch ${n} Schadens-Flaechenattacken (am 22.09.2026 gemessen: `
            + '34). Das ist kein Schwanken mehr, das ist ein Einbruch — '
            + 'Kader oder Quelle haben etwas eingebuesst');
        assert.equal(RES._meta.counts.target_unknown, 0);
        /* NACHGEZOGEN 22.09.2026. Hier stand `assert.ok(ov, 'Overdrive
           fehlt')` — zwei Attacken namentlich, mit Datentyp und
           Nachtrags-Merkmal. Beide werden aus champions_usage.json
           nachgetragen, also aus dem KADER DER RANGLISTE, und der dreht
           sich woechentlich. Faellt Toxtricity aus der Rangliste, faellt
           diese Datei mit — an einem Kaderwechsel, nicht an einem Defekt.
           Genau dieser Kaderwechsel hat am 13.09.2026 die Kette
           angehalten.

           Was hier wirklich zaehlt, ist der NACHTRAG als Mechanismus: der
           inChampions-Schalter der Quelle steht bei einigen Attacken
           falsch, und der Bauer korrigiert das. Solange die beiden da
           sind, werden sie geprueft; dass sie da sein MUESSEN, behauptet
           hier niemand mehr. */
        for (const [name, typ] of [['Overdrive', 'Electric'], ['Make It Rain', 'Steel']]) {
            const m = attacken.find(x => x.en === name);
            if (!m) continue;   // aus dem Kader gefallen — kein Defekt
            assert.equal(m.spread, true, `${name} ist keine Flaechenattacke mehr`);
            assert.equal(m.type, typ, `${name} hat den Typ gewechselt`);
            assert.equal(m.nachgetragen, true,
                `${name} muss als nachgetragen markiert bleiben`);
        }
        const nachtrag = attacken.filter(m => m.nachgetragen && m.spread);
        assert.ok(nachtrag.length > 0,
            'keine einzige nachgetragene Flaechenattacke mehr — dann korrigiert '
            + 'der Bauer den inChampions-Schalter der Quelle nicht mehr, und die '
            + 'Ausnahme, die diese Pruefung traegt, ist verschwunden');
    });

    it('der Flaechenabzug liegt auf dem GRUNDSCHADEN, nicht auf jedem Wurf', () => {
        /* UMGESCHRIEBEN 16.09.2026. Vorher stand hier
         *
         *     flaeche.rolls[i] === floor(einzel.rolls[i] * 0.75)
         *
         * — und das pinnte die falsche Reihenfolge fest. Im Spiel (und
         * im NCP-Rechner, script_res/damage_MASTER.js, calcGeneralMods
         * Punkt a) wird der Abzug auf den Grundschaden angewendet, BEVOR
         * die 16 Wuerfe daraus entstehen. Die Zusicherung haette den
         * Umbau abgelehnt, obwohl er die Korrektur ist: genau die
         * Bauart, an der dieses Projekt schon zweimal haengengeblieben
         * ist ("eine Zusicherung, die eine Zahl pinnt statt einer
         * Eigenschaft").
         *
         * Geprueft wird jetzt die Eigenschaft, und zwar so, dass sie die
         * beiden Reihenfolgen UNTERSCHEIDET. */
        const CD = ladeChampions();
        const gemein = {
            move: { power: 100, damage_class: 'Physical', type: 'Ground' },
            attackerStats: { atk: 200, spa: 150 },
            defenderStats: { def: 150, spd: 150, hp: 300 },
            attackerTypes: ['Steel'],
            effectiveness: 1,
        };
        const einzel = CD.damageRange(Object.assign({}, gemein, { spread: false }));
        const flaeche = CD.damageRange(Object.assign({}, gemein, { spread: true }));
        assert.ok(einzel && flaeche);
        assert.ok(flaeche.max < einzel.max, 'der Abzug muss wirken');

        // Die Spanne schrumpft mit. Laege der Abzug hinter dem Wurf,
        // waere jeder Wurf einzeln gekuerzt und die Spanne bliebe breit.
        assert.ok((flaeche.max - flaeche.min) < (einzel.max - einzel.min),
            `Spanne ohne ${einzel.max - einzel.min}, mit ${flaeche.max - flaeche.min} — `
            + 'der Abzug liegt hinter dem Wurf statt davor');

        // Und die Gegenprobe zur Gegenprobe: mindestens ein Wurf weicht
        // von der alten Rechenweise ab. Ohne diese Zeile waere die
        // Zusicherung auch mit der alten Reihenfolge gruen.
        const alteWeise = einzel.rolls.map(v => Math.max(1, Math.floor(v * 0.75)));
        assert.ok(flaeche.rolls.some((v, i) => v !== alteWeise[i]),
            'kein Wurf unterscheidet sich — dann prueft diese Zeile die Reihenfolge nicht');
        assert.ok(flaeche.angewendet.indexOf('Flächenabzug') !== -1,
            'der Abzug muss namentlich im Ergebnis stehen');
    });

    it('die Matchup-Ansicht gibt den Modus weiter, statt fest false zu senden', () => {
        const MU = lies('js/app-side-quest-matchups.js');
        assert.ok(!/spread: false,/.test(MU),
            'der Aufruf steht wieder auf fest false');
        assert.ok(/spread: _format === 'doubles' && flaeche === true/.test(MU),
            'der Modus wird nicht durchgereicht');
        assert.ok(/zielUnbekannt/.test(MU),
            'eine Attacke ohne Zielangabe wird nicht ausgewiesen');
    });
});

// ───────────────────────────────────────────────────────────────────
// 3. Die Mulligan-Regel
// ───────────────────────────────────────────────────────────────────
describe('Starthand-Simulator: eine Hand ohne Basis-Pokemon gibt es nicht', () => {
    const SRC = lies('js/draw-simulator.js');
    // Seit FE-66 (22.12.2026) rechnet EIN Kern fuer Worker, Seite und Test.
    const Kern = require('../../js/starthand-kern.js');
    const sim = (namen, basis, ziele, iterationen) => {
        const r = Kern.simuliere({ deck: namen.map((name, i) => ({ name, basis: basis[i] })), ziele, iterationen, zuege: 0 });
        return Object.assign(r, { chance: r.quote[0] });
    };

    function deck(N, basics, ziele) {
        const namen = [], basis = [];
        for (let i = 0; i < basics; i++) { namen.push('Basis' + i); basis.push(true); }
        for (let i = 0; i < ziele; i++) { namen.push('Ziel'); basis.push(false); }
        while (namen.length < N) { namen.push('x' + namen.length); basis.push(false); }
        return { namen, basis };
    }
    // Analytische Mulligan-Rate: C(N-B,7)/C(N,7).
    function rateAnalytisch(N, B) {
        const c = (n, k) => { let r = 1; for (let i = 1; i <= k; i++) r = r * (n - k + i) / i; return r; };
        return c(N - B, 7) / c(N, 7) * 100;
    }

    it('die gemessene Mulligan-Rate trifft die analytische', () => {
        for (const B of [6, 9, 14]) {
            const d = deck(60, B, 4);
            const e = sim(d.namen, d.basis, ['Ziel'], 120000);
            const soll = rateAnalytisch(60, B);
            assert.ok(Math.abs(e.mulliganRate - soll) < 1.0,
                `${B} Basics: gemessen ${e.mulliganRate.toFixed(2)} %, analytisch ${soll.toFixed(2)} %`);
        }
    });

    it('die Regel senkt die Kombo-Chance — und zwar messbar', () => {
        // Die Richtung ueberrascht: eine Hand, die ein Basis-Pokemon
        // enthalten MUSS, hat einen Platz weniger fuer die Zielkarte.
        const d = deck(60, 9, 4);
        const mit = parseFloat(sim(d.namen, d.basis, ['Ziel'], 200000).chance);
        const ohne = parseFloat(sim(d.namen, d.basis.map(() => null), ['Ziel'], 200000).chance);
        assert.ok(mit < ohne, `mit Regel ${mit} %, ohne ${ohne} % — die Regel wirkt nicht`);
        const diff = ohne - mit;
        assert.ok(diff > 1.5 && diff < 4,
            `erwartet wurden rund 2,5 pp Unterschied, gemessen ${diff.toFixed(2)} pp`);
    });

    it('weniger Basics heisst groesserer Unterschied', () => {
        const paare = [[6, null], [14, null]];
        for (const p of paare) {
            const d = deck(60, p[0], 4);
            const mit = parseFloat(sim(d.namen, d.basis, ['Ziel'], 200000).chance);
            const ohne = parseFloat(sim(d.namen, d.basis.map(() => null), ['Ziel'], 200000).chance);
            p[1] = ohne - mit;
        }
        assert.ok(paare[0][1] > paare[1][1],
            `6 Basics: ${paare[0][1].toFixed(2)} pp, 14 Basics: ${paare[1][1].toFixed(2)} pp`);
    });

    it('ohne Kartendaten wird die Regel nicht angewendet — und das steht in der Antwort', () => {
        const d = deck(60, 9, 4);
        const e = sim(d.namen, d.basis.map(() => null), ['Ziel'], 5000);
        assert.equal(e.mulliganAngewendet, false);
        assert.equal(e.grund, 'kartendaten-fehlen');
    });

    it('ein Deck ohne Basis-Pokemon laeuft nicht endlos', () => {
        const d = deck(60, 0, 4);
        const e = sim(d.namen, d.basis, ['Ziel'], 5000);
        assert.equal(e.mulliganAngewendet, false);
        assert.equal(e.grund, 'keine-basis');
        assert.ok(parseFloat(e.chance) > 0);
    });

    it('der Worker haengt an keinem <script>-Tag', () => {
        // Er lief bis zum 20.08.2026 zusaetzlich als normales Skript auf
        // der Hauptseite. Dort setzt `self.onmessage` einen Empfaenger auf
        // window, der jede fremde postMessage entgegennimmt — und die
        // Konstante im Dateikopf kollidierte mit derselben Konstante im
        // Simulator: "Identifier 'MULLIGAN_MAX' has already been
        // declared". Damit brach der ganze Skriptblock ab. Gefunden, weil
        // die Seite gefahren wurde, nicht weil der Quelltext gelesen wurde.
        assert.ok(!/combo-worker\.js/.test(lies('index.html')),
            'combo-worker.js steht wieder in index.html');
        assert.ok(/new Worker\('js\/combo-worker\.js'/.test(SRC),
            'der Worker wird gar nicht mehr geladen');
        assert.ok(/window\.APP_VERSION \? '\?v=' \+ window\.APP_VERSION/.test(SRC),
            'ohne Versionsstempel bekommt der Worker nie einen Cache-Bruch');
        // Und keine Deklaration mehr im Dateikopf, die kollidieren koennte.
        assert.ok(!/^const /m.test(lies('js/combo-worker.js')),
            'der Worker deklariert wieder etwas auf oberster Ebene');
    });

    it('Worker und Seite rechnen mit demselben Kern, nicht mit zwei Fassungen', () => {
        const vm = require('node:vm');
        const antworten = [];
        const self = { location: { search: '?v=1' }, postMessage: (d) => antworten.push(d), geladen: [] };
        self.importScripts = (u) => { self.geladen.push(u); vm.runInContext(lies('js/starthand-kern.js'), ctx); };
        const ctx = vm.createContext({ self, Math });
        vm.runInContext(lies('js/combo-worker.js'), ctx);
        assert.deepEqual(self.geladen, ['starthand-kern.js?v=1'], 'der Kern bekommt den Versionsstempel des Workers');
        const d = deck(60, 9, 4);
        self.onmessage({ data: { deck: d.namen.map((name, i) => ({ name, basis: d.basis[i] })), targetCardNames: ['Ziel'], iterations: 20000 } });
        assert.equal(antworten[0].mulliganAngewendet, true);
        assert.ok(Math.abs(antworten[0].gezogen[0] - 37.5) < 2, String(antworten[0].gezogen[0]));
        self.onmessage({ data: { deck: [], targetCardNames: ['Ziel'] } });
        assert.ok(antworten[1].error, 'leeres Deck wird gemeldet');
        assert.match(SRC, /window\.StarthandKern\.tabelle\(/);
        assert.match(lies('index.html'), /js\/starthand-kern\.js\?v=[^"]*" defer>/);
    });
});

// ───────────────────────────────────────────────────────────────────
// 4. Binomial statt Poisson
// ───────────────────────────────────────────────────────────────────
describe('Matchups: dieselbe Verteilung wie die Day-2-Kette daneben', () => {
    const MC = lies('js/app-meta-call.js');
    const block = schnitt(MC, '  function binomialP(k, n, p) {',
        "  if (typeof window !== 'undefined') window._mcBinomialP = binomialP;", 'binomialP');
    // eslint-disable-next-line no-new-func
    const binom = new Function(block.replace(/\n\s*if \(typeof window[\s\S]*$/, '')
        + '; return binomialP;')();

    const ref = (k, n, p) => {
        const c = (n2, k2) => { let r = 1; for (let i = 1; i <= k2; i++) r = r * (n2 - k2 + i) / i; return r; };
        return c(n, k) * Math.pow(p, k) * Math.pow(1 - p, n - k);
    };

    it('stimmt mit der geschlossenen Form ueberein', () => {
        let max = 0;
        for (let n = 1; n <= 12; n++) {
            for (let k = 0; k <= n; k++) {
                for (let pi = 1; pi < 100; pi++) {
                    max = Math.max(max, Math.abs(binom(k, n, pi / 100) - ref(k, n, pi / 100)));
                }
            }
        }
        assert.ok(max < 1e-12, `groesste Abweichung: ${max}`);
    });

    it('die Randfaelle sind sauber', () => {
        assert.equal(binom(0, 9, 0), 1);
        assert.equal(binom(1, 9, 0), 0);
        assert.equal(binom(9, 9, 1), 1);
        assert.equal(binom(0, 9, 1), 0);
        assert.equal(binom(3, 2, 0.5), 0, 'mehr Treffer als Runden ist unmoeglich');
        assert.equal(binom(-1, 9, 0.5), 0);
    });

    it('summiert sich ueber alle Trefferzahlen auf eins', () => {
        for (const [n, p] of [[8, 0.1], [9, 0.25], [4, 0.4]]) {
            let s = 0;
            for (let k = 0; k <= n; k++) s += binom(k, n, p);
            assert.ok(Math.abs(s - 1) < 1e-12, `n=${n} p=${p}: Summe ${s}`);
        }
    });

    it('und weicht dort von Poisson ab, wo es der Befund sagt', () => {
        const poisson = (k, lam) => {
            let lp = -lam + k * Math.log(lam);
            for (let i = 1; i <= k; i++) lp -= Math.log(i);
            return Math.exp(lp);
        };
        // 9 Runden, Anteil 10 %: 36,6 % gegen 38,7 %.
        assert.equal(Math.round(binom(1, 9, 0.10) * 1000) / 10, 38.7);
        assert.equal(Math.round(poisson(1, 0.9) * 1000) / 10, 36.6);
        // Junk mit 40 % Feldanteil: 9,8 % gegen 6,0 %.
        assert.equal(Math.round(binom(1, 9, 0.40) * 1000) / 10, 6.0);
        assert.equal(Math.round(poisson(1, 3.6) * 1000) / 10, 9.8);
    });

    it('die Matchup-Liste ist entfernt — und mit ihr jeder poissonP-Aufruf', () => {
        /* UI-62 (02.10.2026): Hausi hat die Liste „Erwartete Begegnungen"
           gestrichen (ohne Mehrwert). Die Sperre gegen poissonP bleibt. */
        assert.ok(!MC.includes('poissonP('), 'poissonP ist zurueck');
        assert.ok(!MC.includes('mc-encounter-row'), 'die Matchup-Liste ist zurueck');
    });

    it('und die Ueberschrift nennt die Verteilung, die gerechnet wird', () => {
        const I = lies('js/i18n.js');
        assert.ok(!/Poisson-Approximation/.test(I), 'die alte Ueberschrift ist zurueck');
        assert.match(I, /Erwartete Matchups \(binomial, \{r\} Runden\)/);
        assert.match(I, /Expected encounters \(binomial, \{r\} rounds\)/);
        assert.ok(/t\('mc\.encounters'\)\.replace\('\{r\}'/.test(MC),
            'der Platzhalter {r} wird nicht gefuellt');
    });
});

// ───────────────────────────────────────────────────────────────────
// 5. Zaehler und Nenner beschreiben dieselbe Menge
// ───────────────────────────────────────────────────────────────────
describe('Ø-Platzierung: fehlende Platzierungen zaehlen nirgends mit', () => {
    const CL = lies('js/app-city-league.js');

    it('deriveCityLeagueComparisonData teilt durch die gueltigen, nicht durch alle', () => {
        assert.ok(/placementCount: 0,/.test(CL), 'placementCount fehlt');
        assert.ok(/entry\.placementCount \+= 1;/.test(CL), 'placementCount wird nicht gezaehlt');
        assert.ok(/entry\.placementSum \/ entry\.placementCount/.test(CL),
            'geteilt wird wieder durch entry.count');
        assert.ok(!/entry\.count > 0 \? \(entry\.placementSum \/ entry\.count\)/.test(CL));
    });

    it('und der Mittelwert stimmt, wenn eine Zeile keine Platzierung hat', () => {
        const block = schnitt(CL, '            const grouped = new Map();',
            '            const totalCount = Array.from(grouped.values())', 'Gruppierung');
        const rumpf = `
            ${block}
            const e = grouped.get('A');
            return { count: e.count, sum: e.placementSum, pc: e.placementCount,
                     avg: e.placementCount > 0 ? e.placementSum / e.placementCount : 0 };
        `;
        // eslint-disable-next-line no-new-func
        const f = new Function('archetypesData', rumpf);
        // Vier Decks, zwei ohne Platzierung. Ø der gueltigen ist 3.
        const r = f([
            { archetype: 'A', placement: '2' },
            { archetype: 'A', placement: '4' },
            { archetype: 'A', placement: '' },
            { archetype: 'A', placement: null },
        ]);
        assert.equal(r.count, 4, 'alle vier Decks zaehlen als Decks');
        assert.equal(r.pc, 2, 'nur zwei tragen eine Platzierung');
        assert.equal(r.avg, 3, `Ø sollte 3 sein, war ${r.avg}`);
        // Der alte Weg haette 6/4 = 1,5 gerechnet — also eine deutlich
        // bessere Platzierung, als die Daten hergeben.
        assert.equal(r.sum / r.count, 1.5, 'die Gegenprobe auf den alten Weg stimmt nicht');
    });

    it('getCityLeagueArchetypeStats rechnet keine Null als Platzierung ein', () => {
        assert.ok(!/parseInt\(row\.placement \|\| 0, 10\)/.test(CL),
            '`row.placement || 0` ist zurueck — ein leeres Feld wird wieder zu Platz 0');
        assert.ok(/const platzierungen = matches/.test(CL));
        const block = schnitt(CL, '            const platzierungen = matches',
            "                : '-';", 'Archetyp-Mittelwert');
        const rumpf = `
            const matches = eingabe;
            ${block}
            return avgPlacement;
        `;
        /* Seit dem 02.09.2026 laeuft der Mittelwert durch zahlLokal:
           er stand auf der deutschen Seite als "14.83" da, waehrend
           daneben "Ø 1,20x", "100,0%" und "4,16 €" mit Komma stehen —
           und derselbe Wert im Reiter nebenan als "14,83".
           Der Sandkasten bekommt die ECHTE Funktion aus app-utils.js,
           damit hier nicht die Attrappe geprueft wird. */
        /* BEFUND DER ABNAHME (03.09.2026): der erste Anlauf liess
           /^3[.,]00$/ zu — also genau den Punkt, dessen Beseitigung der
           Anlass war. Nachgewiesen: mit zahlLokal wieder auf toFixed(2)
           zurueckgedreht blieben beide Testdateien gruen.
           zahlLokal liest `getLang` ausserdem als FREIE Variable, nicht
           ueber window — sie muss also als Argument in den Sandkasten,
           sonst faellt der Zweig still auf de-DE und die
           Sprachabhaengigkeit wird nie geprueft. */
        const zahlLokalQuelle = lies('js/app-utils.js')
            .match(/function zahlLokal\(wert, stellen\) \{[\s\S]*?\n\}/)[0];
        const bauZahlLokal = (lang) => new Function('getLang',
            zahlLokalQuelle + '\nreturn zahlLokal;')(() => lang);
        // eslint-disable-next-line no-new-func
        const f = new Function('eingabe', 'window', rumpf);
        const deutsch = f([{ placement: '2' }, { placement: '4' }, { placement: '' }],
            { zahlLokal: bauZahlLokal('de') });
        assert.equal(deutsch, '3,00',
            `auf der deutschen Seite gehoert ein Komma dahin (war "${deutsch}")`);
        const englisch = f([{ placement: '2' }, { placement: '4' }, { placement: '' }],
            { zahlLokal: bauZahlLokal('en') });
        assert.equal(englisch, '3.00',
            `auf der englischen Seite gehoert ein Punkt dahin (war "${englisch}")`);
        const fenster = { zahlLokal: bauZahlLokal('de') };
        assert.equal(f([{ placement: '' }, { placement: null }], fenster), '-',
            'ohne eine einzige Platzierung darf keine Zahl dastehen');
        assert.equal(f([], fenster), '-');
    });
});

// ───────────────────────────────────────────────────────────────────
// 6. Geklemmte Eingaben werden sichtbar geklemmt
// ───────────────────────────────────────────────────────────────────
describe('Wahrscheinlichkeitsrechner: was dasteht, ist womit gerechnet wird', () => {
    const CALC = lies('js/app-calculator.js');
    /* Der Anker ist ein SCHNITTPUNKT, keine Zusicherung. Am 07.09.2026 kam
     * ein fuenfter Parameter dazu (`schreibeObergrenze`, siehe die Notiz an
     * leseUndKlemme in js/app-calculator.js): eine Obergrenze, die nur an
     * einem ANDEREN Feld haengt, darf die eigene Eingabe nicht mehr
     * ueberschreiben. Die Zusicherungen darunter gelten unveraendert weiter
     * — insbesondere die, dass ein leeres Feld leer bleibt. */
    const block = schnitt(CALC, '    function leseUndKlemme(id, fallback, min, max, schreibeObergrenze) {',
        '        return wert;\n    }', 'leseUndKlemme');

    function baue(feldwert) {
        const el = { value: String(feldwert), _klassen: new Set(), _attr: {},
            classList: { add(c) { el._klassen.add(c); }, remove(c) { el._klassen.delete(c); } },
            setAttribute(k, v) { el._attr[k] = v; }, removeAttribute(k) { delete el._attr[k]; } };
        const rumpf = `
            const document = { getElementById: () => el };
            const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
            const getInputNumber = (id, fb) => {
                const p = parseInt(el.value, 10);
                return Number.isNaN(p) ? fb : p;
            };
            const getLang = () => 'de';
            const setTimeout = () => 0;
            const clearTimeout = () => {};
            ${block}
            return leseUndKlemme;
        `;
        // eslint-disable-next-line no-new-func
        return { f: new Function('el', rumpf)(el), el };
    }

    it('0 Kopien werden auf 1 gezogen — und das Feld zeigt die 1', () => {
        const { f, el } = baue(0);
        assert.equal(f('calc-copies', 1, 1, 60), 1);
        assert.equal(el.value, '1', 'das Feld zeigt weiter die 0, gerechnet wird mit 1');
        assert.ok(el._klassen.has('calc-input-geklemmt'));
        assert.match(el._attr.title, /1–60/);
    });

    it('Deck 0 ebenso', () => {
        const { f, el } = baue(0);
        assert.equal(f('calc-deck-size', 60, 1, 99), 1);
        assert.equal(el.value, '1');
    });

    it('ein gueltiger Wert wird nicht angefasst', () => {
        const { f, el } = baue(4);
        assert.equal(f('calc-copies', 1, 1, 60), 4);
        assert.equal(el.value, '4');
        assert.equal(el._klassen.size, 0);
        assert.equal(el._attr.title, undefined);
    });

    it('ein leeres Feld bleibt leer — dort tippt gerade jemand', () => {
        const { f, el } = baue('');
        assert.equal(f('calc-copies', 1, 1, 60), 1);
        assert.equal(el.value, '', 'ein leeres Feld darf nicht ueberschrieben werden');
        assert.equal(el._klassen.size, 0);
    });

    it('nach oben gilt dasselbe', () => {
        const { f, el } = baue(500);
        assert.equal(f('calc-deck-size', 60, 1, 99), 99);
        assert.equal(el.value, '99');
        assert.ok(el._klassen.has('calc-input-geklemmt'));
    });

    it('und der Rechner ruft es fuer alle vier Felder auf', () => {
        for (const id of ['calc-deck-size', 'calc-copies', 'calc-drawn', 'calc-in-hand']) {
            assert.ok(new RegExp(`leseUndKlemme\\('${id}'`).test(CALC),
                `${id} wird weiterhin still geklemmt`);
        }
        assert.ok(!/clamp\(getInputNumber\(/.test(CALC),
            'das stille Klemmen ist zurueck');
    });
});
