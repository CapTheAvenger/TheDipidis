'use strict';
/* Rutsch 05.12.2026 (Hausi: „alle offenen Themen … vollständig umsetzen“),
   kleine Oberflächenfehler aus der Vollprüfung 05.11. und UI-136.
   Textregeln laufen auf Quelltext OHNE Kommentare; Verhalten (Escape,
   Quote) wird im vm ausgeführt. */
const { describe, it } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const vm = require('vm');
const ROOT = path.join(__dirname, '..', '..');
const lies = p => fs.readFileSync(path.join(ROOT, p), 'utf8');
const ohneKomm = s => s.replace(/\/\*[\s\S]*?\*\//g, '').replace(/(^|[^:])\/\/[^\n]*/g, '$1');
const ohneHtmlKomm = s => s.replace(/<!--[\s\S]*?-->/g, '');
function code(p) { const r = lies(p); const c = ohneKomm(r); assert.ok(c.length > r.length * 0.3, 'Ausschneiden: ' + p); return c; }

describe('UI-136 — der Knopf heißt wie der Reiter', () => {
    it('„Deck-Analyse →“ statt „Volle Analyse →“', () => {
        const i18n = code('js/i18n.js'), karte = code('js/app-archetype-card.js');
        assert.match(i18n, /'arc\.gotoAnalysis':\s*'Deck-Analyse \\u2192'/);
        assert.doesNotMatch(i18n + karte, /Volle Analyse/);
    });
});

describe('VP-05 — Journal-Auswertung zählt Unentschieden nicht in die Quote', () => {
    const src = code('js/battle-journal.js');
    it('die Heatmap-Zelle nutzt bjQuote(w, l, t), nicht w / total', () => {
        assert.match(src, /const wr = bjQuote\(cell\.w, cell\.l, cell\.t\);/);
        assert.doesNotMatch(src, /cell\.w \/ cell\.total/);
    });
    it('bjQuote: 2-0-2 ist 50 % (wie Limitless), 0-0-2 hat keine Quote', () => {
        const m = /function bjQuote\(siege, niederlagen, unentschieden\) \{[\s\S]*?\n    \}/.exec(src);
        const f = vm.runInNewContext(m[0] + ';bjQuote');
        assert.equal(f(2, 0, 2), 50);
        assert.equal(f(0, 0, 2), null);
        assert.equal(f(0, 0), null);
        assert.equal(f(1, 1), 50);
    });
    it('der Kopf zählt nur gespielte Matches, No-Shows getrennt', () => {
        assert.match(src, /const _gespielt = nurGespielte\(entries\)\.length;/);
        assert.match(src, /sub\.textContent = _gespielt \+/);
    });
});

describe('VP-08 / VP-09 — Fenster schließen mit Escape, keine Ellipse', () => {
    it('Matchup-Auswertung: kein 999-px-Radius mehr', () => {
        const css = lies('css/styles.css');
        const regel = /\.ma-modal-shell \{[^}]*\}/.exec(css)[0];
        assert.doesNotMatch(regel, /border-radius:\s*999px/);
    });
    it('Escape schließt zuerst die Matchup-Auswertung', () => {
        assert.match(code('js/battle-journal.js'), /if \(ma && ma\.style\.display !== 'none' && ma\.style\.display !== ''\) \{\s*closeMatchupAnalysisModal\(\);/);
    });
    it('Eich-Dialog (DsAbschnittInfo): Escape schließt', () => {
        const kl = []; const tasten = [];
        const modal = { classList: { _a: new Set(), add(x) { this._a.add(x); }, remove(x) { this._a.delete(x); }, contains(x) { return this._a.has(x); } },
            querySelector: s => (s === '.help-modal-title' || s === '.help-modal-body') ? { textContent: '', innerHTML: '' } : null };
        const ctx = {
            document: { readyState: 'complete', getElementById: () => modal,
                addEventListener: (t, f) => { if (t === 'keydown') tasten.push(f); },
                removeEventListener: (t, f) => { const i = tasten.indexOf(f); if (i >= 0) tasten.splice(i, 1); } },
            closeHelpModal: () => { kl.push('zu'); modal.classList.remove('active'); },
            console,
        };
        ctx.window = ctx;
        vm.runInNewContext(lies('js/ds-abschnitt-info.js').replace("typeof window !== 'undefined' ? window : this", 'window'), ctx);
        const AI = ctx.DsAbschnittInfo;
        AI.melde('x', { titel: 'T', html: '<p>h</p>' });
        assert.ok(AI.zeige('x', 'T'));
        assert.ok(modal.classList.contains('active'));
        assert.equal(tasten.length, 1, 'ein Escape-Hörer');
        tasten.slice().forEach(f => f({ key: 'Escape', preventDefault() {} }));
        assert.deepEqual(kl, ['zu']);
        assert.equal(tasten.length, 0, 'der Hörer räumt sich weg');
    });
});

describe('VP-11 / VP-26 — Datenbanksuche', () => {
    it('Einzahl „1 Karte gefunden“ in beiden Sprachen', () => {
        const i18n = code('js/i18n.js');
        assert.match(i18n, /'cdb\.cardFoundOne':\s*'1 Karte gefunden'/);
        assert.match(i18n, /'cdb\.cardFoundOne':\s*'1 card found'/);
        assert.match(code('js/app-cards-db.js'), /realCardsCount === 1/);
    });
});

describe('VP-18 / VP-30 / VP-14 — deutsche Texte', () => {
    it('Wunschliste und Sammlung zählen deutsch', () => {
        const s = code('js/firebase-collection.js');
        assert.match(s, /`\$\{matchingCards\} von \$\{totalCards\} Karten\$\{valueStr\}`/);
        assert.match(s, /'Keine Karten gefunden'/);
    });
    it('Druckwahl-Dialog heißt „Print wählen“', () => {
        assert.match(code('js/app-cards-db.js'), /'Rarity Switcher' : 'Print wählen'/);
    });
    it('deutsche Texte sagen „Max Consistency“ mit deutschen Anführungszeichen', () => {
        const zeilen = lies('js/i18n.js').split('\n').slice(3000);
        const roh = zeilen.filter(z => /Consistency Generate/.test(z) && !/^\s*(\/\/|\*)/.test(z));
        assert.deepEqual(roh, []);
        assert.ok(zeilen.some(z => /„Max Consistency“/.test(z)));
    });
    it('Champions „unverändert“ mit Umlaut', () => {
        assert.match(code('js/app-side-quest-usage.js'), /Tagen unverändert/);
        assert.doesNotMatch(code('js/app-side-quest-usage.js'), /Tagen unveraendert/);
    });
});

describe('VP-22 / VP-23 — Kopf und Menü', () => {
    it('Kurzwahl: Journal, Meine Decks, Wunschliste, Datenbank, Tauschliste, Profil', () => {
        const h = ohneHtmlKomm(lies('index.html'));
        const ord = ['header-journal-btn', 'header-mydecks-btn', 'header-wishlist-btn', 'header-cards-btn', 'header-tradelist-btn', 'header-profile-btn']
            .map(k => h.indexOf(k));
        ord.forEach((p, i) => assert.ok(p > 0, 'fehlt: ' + i));
        assert.deepEqual(ord.slice().sort((a, b) => a - b), ord, 'Reihenfolge');
    });
    it('aktiver Menüeintrag nutzt die Textfarbe --brand-ink', () => {
        assert.match(lies('css/pokeball-menu.css'), /\.menu-item\.active \{[^}]*color: var\(--brand-ink\)/);
    });
});

describe('VP-29 — Quellen & Methodik nennt Pocket und Masterclass', () => {
    it('beide Sprachen', () => {
        const q = code('js/app-quellen.js');
        ['Pocket · Tier-Liste', 'Masterclasses · aktuelle Daten', 'Pocket · Tier list', 'Masterclasses · current data']
            .forEach(n => assert.ok(q.includes(`'${n}'`), n));
    });
});
