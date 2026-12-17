/**
 * 17.12.2026: seit PR #1075 (05.12.2026) standen Merge-Konfliktmarken in
 * service-worker.js. Der Browser konnte den Service Worker nicht mehr
 * aktualisieren („ServiceWorker script evaluation failed“), alle Suiten
 * waren gruen. Diese Zusicherung uebersetzt jede ausgelieferte Skriptdatei
 * und sucht in allen ausgelieferten Dateien nach Konfliktmarken.
 */
'use strict';
const { describe, it } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const WURZEL = path.join(__dirname, '../..');
const dateien = ['service-worker.js', 'index.html']
    .concat(fs.readdirSync(path.join(WURZEL, 'js')).filter((f) => f.endsWith('.js')).map((f) => 'js/' + f))
    .concat(fs.readdirSync(path.join(WURZEL, 'css')).filter((f) => f.endsWith('.css')).map((f) => 'css/' + f));
const MARKE = /^(<{7} |={7}$|>{7} )/m;

describe('ausgelieferte Dateien sind uebersetzbar und ohne Konfliktmarken', () => {
    it('es werden genug Dateien geprueft', () => assert.ok(dateien.length >= 50, String(dateien.length)));
    for (const d of dateien) {
        it(d, () => {
            const text = fs.readFileSync(path.join(WURZEL, d), 'utf8');
            assert.ok(!MARKE.test(text), d + ' enthaelt Merge-Konfliktmarken');
            if (d.endsWith('.js')) assert.doesNotThrow(() => new vm.Script(text, { filename: d }), d + ' laesst sich nicht uebersetzen');
        });
    }
});
