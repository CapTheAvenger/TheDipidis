/* FE-79 (Hausi 08.12.2026): „Ogerpon Meganium Hydrapple hat angeblich kein
 * Day 2 oder generell keine Major-Turnierergebnisse.“
 *
 * Die Turnierkarten-Datei (Day-2-Listen) nennt das Deck "Hydrapple", labs und
 * die Online-Daten "Ogerpon Meganium Hydrapple". Die Brücke aus
 * data/archetype_aliases.json wird jetzt beim Namensabgleich der
 * Turnierzeilen angewandt — aber nur, wenn labs den Decklisten-Namen nicht
 * selbst führt.
 *
 * Die Funktionen werden aus js/app-current-meta-analysis.js geschnitten und
 * in einem vm-Kontext AUSGEFÜHRT, gegen die echten Dateien aus data/.
 */
const { describe, it } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const ROOT = path.join(__dirname, '..', '..');
const lies = (p) => fs.readFileSync(path.join(ROOT, p), 'utf8');

function schneideFunktion(quelle, name) {
    const treffer = new RegExp(`function\\s+${name}\\s*\\(`).exec(quelle);
    assert.ok(treffer, `Funktion nicht gefunden: ${name}`);
    const auf = quelle.indexOf('{', treffer.index);
    let tiefe = 0;
    for (let i = auf; i < quelle.length; i++) {
        if (quelle[i] === '{') tiefe++;
        else if (quelle[i] === '}') {
            tiefe--;
            if (tiefe === 0) return quelle.slice(treffer.index, i + 1);
        }
    }
    throw new Error(`Klammer nicht geschlossen: ${name}`);
}

const ohneKommentare = (s) => s
    .replace(/\/\*[\s\S]*?\*\//g, '')
    .replace(/(^|[^:])\/\/[^\n]*/g, '$1');

function _csvSpalteUnbenutzt(datei, trenner, spalte) {
    const zeilen = lies(datei).replace(/^﻿/, '').split(/\r?\n/).filter(Boolean);
    const kopf = zeilen[0].split(trenner);
    const i = kopf.indexOf(spalte);
    assert.ok(i >= 0, `${spalte} fehlt in ${datei}`);
    /* einfache Spaltenauswahl genügt: deck_name/archetype stehen vor
       den gequoteten Feldern */
    return zeilen.slice(1).map(z => z.split(trenner)[i]);
}

function kontext() {
    const quelle = lies('js/app-current-meta-analysis.js');
    const code = ['normalizeCurrentMetaTournamentArchetypeName', 'cmBrueckeBauen', 'cmTurnierArchetypUeberBruecke']
        .map(n => schneideFunktion(quelle, n)).join('\n')
        + '\nlet _cmBrueckeKarte = null;\n'
        + 'this.setze = (k) => { _cmBrueckeKarte = k; };\n'
        + 'this.norm = normalizeCurrentMetaTournamentArchetypeName;\n'
        + 'this.bauen = cmBrueckeBauen;\n';
    const ctx = {};
    vm.createContext(ctx);
    vm.runInContext(code, ctx);
    return ctx;
}

describe('FE-79 Day-2-Namensbrücke', () => {
    /* Auszug aus archetype_aliases.json (decklisten_zu_labs) und
       labs_tournament_decks.csv, Stand 08.12.2026 — als feste Probe, damit
       der Test nach einer Rotation nicht an Wochenwerten haengt. */
    const aliases = { decklisten_zu_labs: {
        _hinweis: 'x',
        'Ogerpon Box': { labs: 'Basic Box' },
        'Hydrapple': { labs: 'Ogerpon Meganium Hydrapple' } } };
    const labsZeilen = [
        { meta: 'SVI-MEG', tournament_date: '2025-10-01', deck_name: 'Hydrapple' },
        { meta: 'TEF-DLR', tournament_date: '2026-12-04', deck_name: 'Ogerpon Meganium Hydrapple' },
        { meta: 'TEF-DLR', tournament_date: '2026-12-04', deck_name: 'Basic Box' },
        { meta: 'TEF-DLR', tournament_date: '2026-11-28', deck_name: 'Dragapult Dusknoir' },
    ];

    it('Brücke im jüngsten Format: Hydrapple -> Ogerpon Meganium Hydrapple, alte Formate zählen nicht', () => {
        const ctx = kontext();
        const karte = ctx.bauen(aliases, labsZeilen);
        assert.equal(karte.get('hydrapple'), 'Ogerpon Meganium Hydrapple');
        assert.equal(karte.get('ogerpon box'), 'Basic Box');
    });

    it('der Abgleich der Turnierzeilen nutzt die Brücke', () => {
        const ctx = kontext();
        ctx.setze(ctx.bauen(aliases, labsZeilen));
        assert.equal(ctx.norm('Hydrapple'), 'Ogerpon Meganium Hydrapple');
        assert.equal(ctx.norm('Hydrapple27.91$22.10€'), 'Ogerpon Meganium Hydrapple');
        assert.equal(ctx.norm('Dragapult Dusknoir'), 'Dragapult Dusknoir');
    });

    it('führt labs den Decklisten-Namen selbst (TEF-CRI), bleibt er stehen', () => {
        const ctx = kontext();
        const karte = ctx.bauen(aliases, [
            { meta: 'TEF-CRI', tournament_date: '2026-06-12', deck_name: 'Hydrapple' },
            { meta: 'TEF-CRI', tournament_date: '2026-06-12', deck_name: 'Ogerpon Meganium Hydrapple' }]);
        assert.equal(karte.has('hydrapple'), false);
        ctx.setze(karte);
        assert.equal(ctx.norm('Hydrapple'), 'Hydrapple');
    });

    it('ohne geladene Brücke unverändert', () => {
        const ctx = kontext();
        assert.equal(ctx.norm('Hydrapple'), 'Hydrapple');
    });

    it('die Brücke wird vor jedem Abgleich geladen', () => {
        const q = ohneKommentare(lies('js/app-current-meta-analysis.js'));
        assert.ok(q.length > lies('js/app-current-meta-analysis.js').length * 0.3, 'Ausschneiden entfernte zu viel');
        const top = schneideFunktion(q, 'renderCurrentMetaTop256');
        assert.match(top, /await cmDecklistenBrueckeLaden\(\)/);
        const laden = schneideFunktion(q, 'loadCurrentMetaDeckData');
        assert.match(laden, /await cmDecklistenBrueckeLaden\(\)/);
        const auswahl = schneideFunktion(q, 'populateCurrentMetaDeckSelect');
        assert.match(auswahl, /await cmDecklistenBrueckeLaden\(\)/);
    });
});
