'use strict';
/* VP-27 (Vollprüfung 05.11.2026): fand die Suche in Meine Decks oder die
   Journal-Autovervollständigung nichts, verschwand die Liste ohne ein Wort.
   Der Hinweis wird hier AUSGEFÜHRT (Meine Decks) bzw. am Quelltext ohne
   Kommentare geprüft (Journal). */
const { describe, it } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const vm = require('vm');
const ROOT = path.join(__dirname, '..', '..');
const lies = p => fs.readFileSync(path.join(ROOT, p), 'utf8');
const ohneKomm = s => s.replace(/\/\*[\s\S]*?\*\//g, '').replace(/(^|[^:])\/\/[^\n]*/g, '$1');

function schneide(src, kopf) {
    const i = src.indexOf(kopf); assert.ok(i >= 0, kopf);
    let t = 0;
    for (let k = src.indexOf('{', i); k < src.length; k++) {
        if (src[k] === '{') t++; else if (src[k] === '}' && --t === 0) return src.slice(i, k + 1);
    }
}

describe('VP-27 Meine Decks: leere Suche sagt etwas', () => {
    const SRC = ohneKomm(lies('js/firebase-collection.js'));
    const f = schneide(SRC, 'function meineDeckSucheLeerHinweis(');
    function lauf(items, wert, built) {
        const erzeugt = [];
        const doc = {
            querySelectorAll: () => items,
            getElementById: () => erzeugt[0] || null,
            createElement: () => { const el = { hidden: false, setAttribute() {} }; erzeugt.push(el); return el; },
        };
        const input = { value: wert, insertAdjacentElement: () => {} };
        vm.runInNewContext(f + ';meineDeckSucheLeerHinweis(input, q, b);',
            { document: doc, input, q: wert.trim().toLowerCase(), b: built, getLang: () => 'de' });
        return erzeugt[0] || null;
    }
    it('nichts gefunden → Hinweis mit dem Suchbegriff', () => {
        const h = lauf([{ style: { display: 'none' } }, { style: { display: 'none' } }], 'Zoroark', false);
        assert.ok(h && !h.hidden);
        assert.match(h.textContent, /Kein Deck passt zu „Zoroark“/);
    });
    it('etwas gefunden → kein Hinweis', () => {
        assert.equal(lauf([{ style: { display: '' } }, { style: { display: 'none' } }], 'Zoroark', false), null);
    });
    it('gar keine Decks → kein Hinweis (das ist der Leerzustand der Seite)', () => {
        assert.equal(lauf([], 'Zoroark', false), null);
    });
    it('filterMyDecks ruft den Hinweis', () => {
        assert.match(schneide(SRC, 'function filterMyDecks('), /meineDeckSucheLeerHinweis\(searchInput, query, builtOnly\)/);
    });
});

describe('VP-27 Journal: Autovervollständigung ohne Treffer', () => {
    it('zeigt einen Hinweis statt still zu verschwinden', () => {
        const SRC = ohneKomm(lies('js/battle-journal.js'));
        const f = schneide(SRC, 'function bjShowAutocomplete(');
        assert.match(f, /if \(matches\.length === 0\) \{[\s\S]*?bj-autocomplete-leer[\s\S]*?classList\.remove\('d-none'\)/);
    });
});
