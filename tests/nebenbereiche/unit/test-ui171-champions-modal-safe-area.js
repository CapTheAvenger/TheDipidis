'use strict';
/* UI-171 (Hausi 04.12.2026, iPhone): das Champions-Detail war oben unscharf —
   die Karte begann 4vh unter dem Rand und lag damit unter der Statusleiste
   (viewport-fit=cover + black-translucent), wo iOS weichzeichnet. Der obere
   Abstand des Vollbilds beginnt jetzt erst unter der Safe Area. */
const { describe, it } = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const path = require('path');
const ROOT = path.join(__dirname, '..', '..', '..');
const roh = fs.readFileSync(path.join(ROOT, 'css', 'side-quest.css'), 'utf8');
const css = roh.replace(/\/\*[\s\S]*?\*\//g, '');
assert.ok(css.length > roh.length * 0.3, 'das Ausschneiden hat zu viel entfernt');

describe('UI-171 — Champions-Detail beginnt unter der Statusleiste', () => {
    it('das Vollbild polstert oben und unten mit der Safe Area', () => {
        const regel = css.match(/\.sqp-d-overlay\s*\{[^}]*\}/);
        assert.ok(regel, 'Regel .sqp-d-overlay fehlt');
        const pad = (regel[0].match(/padding:\s*([^;]+);/) || [])[1] || '';
        const teile = pad.trim().split(/\s+(?=max\()/);
        assert.strictEqual(teile.length, 4, 'padding hat nicht vier Seiten: ' + pad);
        assert.match(teile[0], /env\(safe-area-inset-top/, 'oben ohne Safe Area');
        assert.match(teile[2], /env\(safe-area-inset-bottom/, 'unten ohne Safe Area');
    });
    it('die Seite rechnet mit der Safe Area (sonst wäre env() 0)', () => {
        const html = fs.readFileSync(path.join(ROOT, 'index.html'), 'utf8');
        assert.match(html, /<meta name="viewport" content="[^"]*viewport-fit=cover/);
    });
});

/* UI-172 (Hausi 04.12.2026): die genutzten Statuswertpunkte waren im dunklen
   Modus nicht lesbar — feste helle Flaeche mit weisser Schrift. */
describe('UI-172 — SP-Kästchen drehen mit dem Modus', () => {
    it('.sqp-ev hat keine feste helle Fläche und keinen festen hellen Rand', () => {
        const regel = css.match(/\.sqp-ev\s*\{[^}]*\}/);
        assert.ok(regel, 'Regel .sqp-ev fehlt');
        assert.match(regel[0], /background:\s*var\(--surface-2\)/);
        assert.match(regel[0], /border:\s*1px solid var\(--line-strong\)/);
        const null_ = css.match(/\.sqp-ev\.is-zero\s*\{[^}]*\}/);
        assert.ok(null_ && /border-color:\s*var\(--line\)/.test(null_[0]));
    });
});
