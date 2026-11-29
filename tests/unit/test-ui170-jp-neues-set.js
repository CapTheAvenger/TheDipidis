'use strict';
/* UI-170 (Hausi 29.11.2026, „Japan hat doch gar keine Pause mehr“): der
   Hinweis über der City League behauptete ein Saisonende mit Neustart im
   September. Ausgelöst wird er, wenn die Datei des laufenden Formats leer
   ist — am 27.11. der Wechsel auf M7. Der Satz kommt jetzt aus
   format_window.json. Gehalten wird das VERHALTEN (Funktion ausgeführt)
   und der Satz GEGEN DIE DATEN. */
const { describe, it } = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const path = require('path');
const ROOT = path.join(__dirname, '..', '..');
const CL = fs.readFileSync(path.join(ROOT, 'js', 'app-city-league.js'), 'utf8');
const ohneKomm = s => s.replace(/\/\*[\s\S]*?\*\//g, '').replace(/(^|[^:])\/\/[^\n]*/g, '$1');
const CLK = ohneKomm(CL);
assert.ok(CLK.length > CL.length * 0.3, 'das Ausschneiden hat zu viel entfernt');

function schneide(q, name) {
    const m = new RegExp(`function\\s+${name}\\s*\\(`).exec(q);
    assert.ok(m, 'nicht gefunden: ' + name);
    let t = 0;
    for (let i = q.indexOf('{', m.index); i < q.length; i++) {
        if (q[i] === '{') t++;
        else if (q[i] === '}' && --t === 0) return q.slice(m.index, i + 1);
    }
}
const text = new Function(schneide(CLK, 'clSaisonHinweisText') + '\nreturn clSaisonHinweisText;')();
const HEUTE = Date.UTC(2026, 10, 29, 12);

describe('UI-170 — Hinweis aus den Daten statt „Saisonpause“', () => {
    it('nennt Set, Datum und Tage, keine Pause', () => {
        const de = text({ current_set_jp: 'M7', jp_release_date: '2026-11-27' }, true, HEUTE);
        assert.strictEqual(de.titel, '📅 Neues Set M7:');
        assert.match(de.text, /^M7 ist seit 27\.11\.2026 in Japan erschienen \(vor 2 Tagen\)\. Mit M7 steht noch kein City-League-Turnier in den Daten/);
        const en = text({ current_set_jp: 'M7', jp_release_date: '2026-11-27' }, false, HEUTE);
        assert.match(en.text, /^M7 was released in Japan on 27\.11\.2026 \(2 days ago\)/);
        for (const t of [de, en]) assert.ok(!/Pause|pause|September/.test(t.titel + t.text));
    });
    it('ohne Formatfenster oder mit Datum in der Zukunft: kein erfundener Satz', () => {
        assert.strictEqual(text(null, true, HEUTE), null);
        assert.strictEqual(text({ current_set_jp: 'M7' }, true, HEUTE), null);
        assert.strictEqual(text({ current_set_jp: 'M8', jp_release_date: '2027-01-30' }, true, HEUTE), null);
    });
    it('der Hinweis wird beim Anzeigen gefüllt', () => {
        const f = schneide(CLK, 'setCitySeasonNotice');
        assert.match(f, /if \(show\) clSaisonHinweisFuellen\(\);/);
    });
    it('gegen die Daten: die Datei des laufenden Formats ist leer, also gilt der Satz für das Set aus format_window.json', () => {
        const fw = JSON.parse(fs.readFileSync(path.join(ROOT, 'data', 'format_window.json'), 'utf8'));
        const zeilen = fs.readFileSync(path.join(ROOT, 'data', 'city_league_archetypes.csv'), 'utf8').split('\n').filter(z => z.trim()).length - 1;
        if (zeilen > 0) return;   // laufendes Format hat Turniere — der Hinweis erscheint gar nicht
        const t = text(fw, true, Date.now());
        assert.ok(t, 'format_window.json traegt kein current_set_jp/jp_release_date in der Vergangenheit');
        assert.ok(t.text.includes(fw.current_set_jp));
    });
});

describe('UI-170 — Wörterbuchtext bleibt, der Datensatz steht daneben', () => {
    it('die data-i18n-Elemente werden ausgeblendet, nicht überschrieben (Sprachreinheit EN.1)', () => {
        const f = schneide(CLK, 'clSaisonHinweisFuellen');
        assert.doesNotMatch(f, /alt\.textContent\s*=/);
        assert.match(f, /neu\.textContent = t\[feld\];\s*alt\.hidden = true;/);
        assert.match(CLK, /addEventListener\('languageChanged', \(\) => \{\s*if \(document\.querySelector\('\.cl-season-dyn-text'\)\) clSaisonHinweisFuellen\(\);/);
    });
});
