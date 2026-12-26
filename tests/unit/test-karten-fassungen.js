// FE-141: die Uebersicht nennt die Fassungen einer Karte nur, wenn es wirklich mehrere gibt.
const { test } = require('node:test');
const assert = require('node:assert');
const fs = require('fs'), path = require('path'), vm = require('vm');
const ROOT = path.join(__dirname, '..', '..');
const lies = (p) => fs.readFileSync(path.join(ROOT, p), 'utf8');
function lade(sprache) {
    const w = {}; const ctx = { window: w, getLang: () => sprache || 'de', fetch: () => new Promise(() => {}), console, document: { addEventListener() {}, querySelectorAll: () => [] } };
    vm.runInNewContext(lies('js/karten-fassungen.js'), ctx); return w;
}
const D = { archetypen: { 'ns test': { Riolu: [['MEG', '76', 77.4], ['PRE', '50', 55.2]] } }, city_league: {} };

test('zwei Fassungen: Anzahl, Set, Nummer und gerundeter Anteil', () => {
    const w = lade(); w._kartenFassungenDaten(D);
    const h = w.kartenFassungenPlatz('currentMeta', "N's Test");
    assert.match(h, /verschiedene Karten \(1\)/); assert.match(h, /MEG 76 <b>77 %/); assert.match(h, /PRE 50 <b>55 %/);
    assert.ok(!/<details[^>]* hidden/.test(h));
    const e = lade('en'); e._kartenFassungenDaten(D);
    assert.match(e.kartenFassungenPlatz('currentMeta', "N's Test"), /different cards \(1\)/);
});
test('eine Fassung, andere Quelle, alle Archetypen: keine Zeile', () => {
    const w = lade(); w._kartenFassungenDaten(D);
    assert.equal(w.kartenFassungenPlatz('currentMeta', "Anderes Deck"), '');
    assert.equal(w.kartenFassungenPlatz('cityLeague', "N's Test"), '');
    assert.equal(w.kartenFassungenPlatz('currentMeta', 'all'), '');
});
test('vor dem Laden steht ein versteckter Platz, kein leerer Aufklapper', () => {
    assert.match(lade().kartenFassungenPlatz('currentMeta', "N's Test"), /<details[^>]* hidden/);
});
test('die ausgelieferte Datei haelt die Regel: je Name mindestens zwei Fassungen, Schluessel wie im Skript', () => {
    const d = JSON.parse(lies('data/karten_fassungen.json')), w = lade();
    for (const q of ['archetypen', 'city_league']) for (const [a, k] of Object.entries(d[q])) {
        assert.equal(w.kartenFassungenSchluessel(a), a);
        for (const f of Object.values(k)) { assert.notEqual(f.length, 1); assert.notEqual(f.length, 0); assert.equal(new Set(f.map((z) => z[0] + z[1])).size, f.length); }
    }
});
