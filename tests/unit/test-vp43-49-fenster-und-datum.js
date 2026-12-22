'use strict';
// VP-43 (Escape) und VP-49 (Ortsdatum), 22.12.2026.
const { test } = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const path = require('path');
const vm = require('vm');
const { execFileSync } = require('child_process');
const lies = (p) => fs.readFileSync(path.join(__dirname, '..', '..', p), 'utf8');

const core = lies('js/app-core.js');
const block = core.slice(core.indexOf('const FENSTER_MIT_ESCAPE'), core.indexOf('function closeHelpModal()'));

function welt(obenId) {
    const geklickt = [];
    let hoerer = null;
    const el = { closest: (sel) => (obenId && sel.split(',').includes('#' + obenId)
        ? { click: () => geklickt.push(obenId) } : null) };
    const k = { window: { innerWidth: 390, innerHeight: 800 },
        document: { elementFromPoint: () => el, addEventListener: (_, f) => { hoerer = f; } } };
    vm.runInNewContext(block, k);
    const taste = (key, defaultPrevented = false) => {
        const e = { key, defaultPrevented, verhindert: 0, preventDefault() { this.verhindert++; }, stopImmediatePropagation() {} };
        hoerer(e);
        return e;
    };
    return { geklickt, taste };
}

test('Escape schliesst das oberste Fenster ueber seinen Hintergrund', () => {
    for (const id of ['drawSimulatorModal', 'bjEditEntryModal', 'metaBinderDroppedModal', 'wishlistCardmarketModal']) {
        const w = welt(id);
        w.taste('a');
        assert.deepStrictEqual(w.geklickt, []);
        w.taste('Escape');
        assert.deepStrictEqual(w.geklickt, [id]);
    }
});

test('liegt etwas anderes obenauf oder war Escape schon verbraucht, passiert nichts', () => {
    const fremd = welt('irgendeineRueckfrage');
    assert.strictEqual(fremd.taste('Escape').verhindert, 0);
    const schon = welt('drawSimulatorModal');
    schon.taste('Escape', true);
    assert.deepStrictEqual(schon.geklickt, []);
});

test('jedes Fenster der Liste gibt es wirklich und es schliesst beim Hintergrundklick', () => {
    const ids = [...block.slice(0, block.indexOf('];')).matchAll(/'([\w-]+)'/g)].map((m) => m[1]);
    assert.ok(ids.length >= 8);
    const html = lies('index.html');
    const wolke = lies('js/firebase-collection.js');
    for (const id of ids) {
        const tag = html.match(new RegExp(`<div id="${id}"[^>]*>`));
        if (tag) assert.match(tag[0], /event\.target\s*===?\s*this/, id);
        else assert.ok(wolke.includes(`modal.id = '${id}'`), id);
    }
});

test('heuteOrt nennt den Tag des Nutzers, nicht den in UTC', () => {
    const utils = lies('js/app-utils.js');
    const a = utils.indexOf('function heuteOrt(');
    const fn = utils.slice(a, utils.indexOf('\n}', a) + 2);
    const code = `${fn};console.log(heuteOrt(new Date('2026-11-05T23:30:00Z')))`;
    const aus = (TZ) => execFileSync(process.execPath, ['-e', code], { env: { ...process.env, TZ } }).toString().trim();
    assert.strictEqual(aus('Europe/Berlin'), '2026-11-06');
    assert.strictEqual(aus('UTC'), '2026-11-05');
});

test('kein Dateiname wird mehr aus dem UTC-Tag gebaut', () => {
    for (const f of ['js/app-deck-builder.js', 'js/ds-share.js']) {
        assert.doesNotMatch(lies(f), /new Date\(\)\.toISOString\(\)\.slice\(0, ?10\)/, f);
    }
});
