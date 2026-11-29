'use strict';
/* UI-169 (Hausi 29.11.2026): „Im Meta-Tab sollte Tier 1–3 und Rogue
   standardmäßig eingeklappt sein und die Sprites der Decks zu sehen sein …
   auf eine Sprite-Kachel klicken und dann klappen sich die Tier-Daten nur zu
   dem Deck aus oder man kann das ganze Tier runterklappen.“
   Gehalten wird das VERHALTEN von deckWaehlen/umschalten (ausgefuehrt an
   Attrappen) und dass die Tier-Liste zugeklappt mit Sprite-Reihe und
   Inhalts-Huelle gezeichnet wird. */
const { describe, it } = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const path = require('path');
const lies = f => fs.readFileSync(path.join(__dirname, '..', '..', f), 'utf8');
const ohneKomm = s => s.replace(/\/\*[\s\S]*?\*\//g, '').replace(/(^|[^:])\/\/[^\n]*/g, '$1');
const TM = lies('js/app-tier-meta.js');
assert.ok(ohneKomm(TM).length > TM.length * 0.3, 'das Ausschneiden hat zu viel entfernt');

/* Attrappe: ein Tier mit Ueberschrift, Sprite-Kacheln und Deck-Elementen. */
function abschnitt(namen) {
    const klassen = new Set(['tier-section', 'tier-zu']);
    const attr = {};
    const decks = namen.map(n => {
        const k = new Set();
        return { name: n, klassen: k, getAttribute: a => (a === 'data-tier-deck' ? n : null),
            classList: { add: x => k.add(x), remove: x => k.delete(x) } };
    });
    const knoepfe = namen.map(n => {
        const a = { 'data-tier-deck': n, 'aria-pressed': 'false' };
        return { a, getAttribute: x => a[x], setAttribute: (x, v) => { a[x] = v; } };
    });
    const h = { a: {}, setAttribute(x, v) { this.a[x] = v; } };
    const sek = {
        klassen, attr, h, decks, knoepfe,
        classList: {
            add: x => klassen.add(x), remove: x => klassen.delete(x), contains: x => klassen.has(x),
            toggle: (x, f) => { const an = f === undefined ? !klassen.has(x) : f; an ? klassen.add(x) : klassen.delete(x); return an; },
        },
        getAttribute: x => (x in attr ? attr[x] : null),
        setAttribute: (x, v) => { attr[x] = v; },
        removeAttribute: x => { delete attr[x]; },
        querySelector: sel => (sel === ':scope > h3' ? h : null),
        querySelectorAll: sel => {
            if (sel === '[data-tier-deck].tier-nicht-gewaehlt') return decks.filter(d => d.klassen.has('tier-nicht-gewaehlt'));
            if (sel === '.tier-sprite[aria-pressed="true"]') return knoepfe.filter(b => b.a['aria-pressed'] === 'true');
            if (sel === ':scope > :not(h3):not(.tier-sprites) [data-tier-deck]') return decks;
            return [];
        },
    };
    h.parentElement = sek;
    knoepfe.forEach(b => { b.closest = () => sek; });
    return sek;
}
function laden() {
    const fenster = {};
    new Function('window', 'document', 'MutationObserver', lies('js/tier-klappen.js'))(fenster, undefined, undefined);
    return fenster._tierKlappen;
}
const sichtbar = sek => sek.decks.filter(d => !d.klassen.has('tier-nicht-gewaehlt')).map(d => d.name);

describe('UI-169 — Sprite-Kachel klappt nur ein Deck auf', () => {
    it('Tipp auf eine Kachel: nur dieses Deck, Kachel gedrückt', () => {
        const T = laden();
        const s = abschnitt(['Dragapult', 'Gholdengo', 'Raging Bolt']);
        T.deckWaehlen(s.knoepfe[1]);
        assert.ok(!s.klassen.has('tier-zu') && s.klassen.has('tier-einzeln'));
        assert.deepStrictEqual(sichtbar(s), ['Gholdengo']);
        assert.strictEqual(s.knoepfe[1].a['aria-pressed'], 'true');
    });
    it('andere Kachel wechselt das Deck, dieselbe Kachel klappt wieder zu', () => {
        const T = laden();
        const s = abschnitt(['Dragapult', 'Gholdengo', 'Raging Bolt']);
        T.deckWaehlen(s.knoepfe[1]);
        T.deckWaehlen(s.knoepfe[2]);
        assert.deepStrictEqual(sichtbar(s), ['Raging Bolt']);
        assert.strictEqual(s.knoepfe[1].a['aria-pressed'], 'false');
        T.deckWaehlen(s.knoepfe[2]);
        assert.ok(s.klassen.has('tier-zu') && !s.klassen.has('tier-einzeln'));
        assert.deepStrictEqual(sichtbar(s), ['Dragapult', 'Gholdengo', 'Raging Bolt']);
    });
    it('Tipp auf die Überschrift nach einer Einzelwahl öffnet das ganze Tier', () => {
        const T = laden();
        const s = abschnitt(['Dragapult', 'Gholdengo']);
        T.deckWaehlen(s.knoepfe[0]);
        T.umschalten(s.h);
        assert.ok(!s.klassen.has('tier-zu') && !s.klassen.has('tier-einzeln'));
        assert.deepStrictEqual(sichtbar(s), ['Dragapult', 'Gholdengo']);
        assert.strictEqual(s.h.a['aria-expanded'], 'true');
    });
});

describe('UI-169 — gezeichnet wird zugeklappt mit Sprite-Reihe', () => {
    const t = ohneKomm(TM);
    it('jedes Tier startet mit tier-zu, Sprite-Reihe und Inhalts-Hülle', () => {
        assert.match(t, /<div class="tier-section \$\{tierKey\} tier-zu" id="cm-\$\{tierKey\}">/);
        assert.match(t, /<div class="tier-sprites">\$\{spriteKacheln\}<\/div>\s*<div class="tier-inhalt"><div class="\$\{gridCls\}">/);
        assert.match(t, /class="tier-sprite"\$\{bild \? '' : ' data-leer'\} data-tier-deck="\$\{escapeHtmlAttr\(n\)\}"/);
    });
    it('Tier-Karten und Rogue-Kacheln tragen den Decknamen zum Abgleich', () => {
        assert.match(t, /<div class="arc-inline" data-deck="\$\{escapeHtml\(archetypeName\)\}" data-tier-deck="\$\{escapeHtmlAttr\(archetypeName\)\}"><\/div>/);
        assert.match(t, /<div class="deck-banner-card" data-deck-name="[^"]*" data-tier-deck="\$\{escapeHtmlAttr\(archetypeName\)\}"/);
    });
    it('die Hülle wird ausgeblendet, nicht das Raster (deck-grid trägt display: grid !important — UI-135)', () => {
        const css = lies('css/knopfsystem.css');
        assert.match(css, /#current-meta \.tier-section\.tier-zu > :not\(h3\):not\(\.tier-sprites\) \{ display: none; \}/);
        assert.match(css, /#current-meta \.tier-section \.tier-nicht-gewaehlt \{ display: none; \}/);
        assert.match(css, /#current-meta \.tier-section:not\(\.tier-zu\):not\(\.tier-einzeln\) > \.tier-sprites \{ display: none; \}/);
    });
});
