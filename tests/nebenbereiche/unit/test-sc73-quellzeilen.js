'use strict';
const { describe, it } = require('node:test');
const assert = require('node:assert/strict');

/* SC-73: „Champions und Pocket nur hier“ — die Methodik-Seite darf das nur sagen, wenn es stimmt. */
describe('SC-73: Quellzeilen stehen nur auf „Quellen & Methodik“', () => {
    const FS = require('node:fs'), P = require('node:path');
    const JS = P.join(__dirname, '..', '..', '..', 'js');
    const ohneKommentare = (s) => s.replace(/\/\*[\s\S]*?\*\//g, '').replace(/(^|[^:])\/\/[^\n]*/g, '$1');
    it('keine Champions- oder Pocket-Ansicht nennt eine Quelle in einer eigenen Zeile', () => {
        const dateien = FS.readdirSync(JS).filter((f) => /^(app-side-quest|champions-|app-pocket|pocket-)/.test(f) && f.endsWith('.js'));
        assert.ok(dateien.length >= 8, 'zu wenige Dateien gefunden');
        for (const f of dateien) {
            const roh = FS.readFileSync(P.join(JS, f), 'utf8'), code = ohneKommentare(roh);
            assert.ok(code.length > 400, f + ': das Ausschneiden hat zu viel entfernt');
            assert.doesNotMatch(code, /['"`](?:Quelle|Source): |l\.attribution|T\.quelle\b/, f);
        }
    });
    it('die Seite nennt jede Quelle, die nur dort noch steht', () => {
        const q = FS.readFileSync(P.join(JS, 'app-quellen.js'), 'utf8');
        for (const name of ['championsbattledata.com', 'Pikalytics', 'Bisafans', 'gamewith.ai', 'pokemon-tcg-pocket-database', 'VGCPastes', 'Victory Road'])
            assert.ok(q.split(name).length - 1 >= 2, `${name} fehlt in einer der beiden Sprachen`);
    });
});
