'use strict';
/* UI-178 (26.12.2026): Sammlung, Wunschliste und Meine Decks stehen am Handy in
   einem Umfeld mit 12 px. Ein Anteil davon (0,72em) ergab 8,6 px — live gemessen
   an 67 Wunschkarten. Die 390-px-Sperre laeuft ohne Konto und sieht das nicht,
   deshalb hier: jede verkleinerte Schrift dieser Ansichten hat 11 px als Boden. */
const assert = require('node:assert/strict');
const { it } = require('node:test');
const fs = require('node:fs');
const path = require('node:path');
const lies = (...p) => fs.readFileSync(path.join(__dirname, '..', '..', ...p), 'utf8');
const ohneKommentare = (s) => s.replace(/\/\*[\s\S]*?\*\//g, '').replace(/(^|[^:])\/\/[^\n]*/g, '$1');

const KLEIN = /font-size:\s*(0?\.\d+)em/g;

it('Sammlung und Meine Decks: keine verkleinerte Schrift ohne 11-px-Boden', () => {
    const q = ohneKommentare(lies('js', 'firebase-collection.js'));
    assert.ok((q.match(/font-size: max\(11px, /g) || []).length > 20, 'die Pruefung greift ins Leere');
    const frei = [...q.matchAll(KLEIN)].map((m) => m[0]);
    assert.deepEqual(frei, []);
});

it('Wunschliste und Rotationsmarke: ebenso im CSS', () => {
    const regeln = (css, re) => [...ohneKommentare(css).matchAll(/([^{}]+)\{([^{}]*)\}/g)].filter((m) => re.test(m[1]));
    const alle = regeln(lies('css', 'cards-tabs.css'), /\.wunsch-/).concat(regeln(lies('css', 'ux-step4.css'), /\.deck-rotation/));
    assert.ok(alle.length > 10);
    const frei = alle.filter((m) => m[2].match(KLEIN)).map((m) => m[1].trim());
    assert.deepEqual(frei, []);
});
