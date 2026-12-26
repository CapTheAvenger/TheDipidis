'use strict';
/* UI-179 (26.12.2026): Reste des Releases vom 22.12. */
const assert = require('node:assert/strict');
const { describe, it } = require('node:test');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const lies = (f) => fs.readFileSync(path.join(__dirname, '..', '..', 'js', f), 'utf8');

function schneide(quelle, name) {
    const start = quelle.search(new RegExp('^ *function ' + name + '\\(', 'm'));
    assert.ok(start >= 0, name + ' nicht gefunden');
    let tiefe = 0;
    for (let i = quelle.indexOf('{', quelle.indexOf(')', start)); i < quelle.length; i++) {
        if (quelle[i] === '{') tiefe++;
        if (quelle[i] === '}' && --tiefe === 0) return quelle.slice(start, i + 1);
    }
    throw new Error(name);
}

describe('Masterclass-Kachel spricht die Sprache der Seite', () => {
    const kachel = (sprache, g) => vm.runInNewContext(
        '(' + schneide(lies('ds-masterclass.js'), 'kachel').trim() + ')',
        { lang: () => sprache, esc: String, T: (k) => k })(Object.assign({ id: 'x', sprachen: ['de', 'en'], bild: '' }, g));
    it('englisch mit englischem Titel, deutsch mit deutschem', () => {
        const g = { titel: 'Mega-Stalobor-ex', titelEn: 'Mega Excadrill ex' };
        assert.match(kachel('en', g), />Mega Excadrill ex<\/b>/);
        assert.match(kachel('de', g), />Mega-Stalobor-ex<\/b>/);
        assert.match(kachel('en', { titel: 'Nur deutsch', titelEn: '' }), />Nur deutsch<\/b>/);
    });
});

describe('Meta Call: der Satz ohne Major-Werte behauptet nichts Falsches', () => {
    it('er nennt die fehlenden Spieler, nicht fehlende Majors', () => {
        const zeilen = lies('i18n.js').split('\n').filter((z) => z.includes("'mc.recHintZielOhneMajors'"));
        assert.equal(zeilen.length, 2);
        zeilen.forEach((z) => {
            assert.match(z, /30 (Spieler|players)/);
            assert.doesNotMatch(z, /noch keine Majors|no majors in this format/);
        });
    });
});

describe('alte intl:-Herzen lassen sich im Binder abwaehlen', () => {
    function klick(liste) {
        const rufe = [];
        const ctx = { window: { userWishlist: new Set(liste) }, removeFromWishlist: (id) => rufe.push('weg ' + id),
            addToWishlistWithCount: (id, n) => rufe.push('dazu ' + id + ' ' + n), parseInt, Math };
        vm.createContext(ctx);
        vm.runInContext(['wunschKennung', 'toggleWishlistMetaBinder'].map((n) => schneide(lies('app-cards-db.js'), n)).join('\n')
            + '\nthis.F = toggleWishlistMetaBinder;', ctx);
        const attr = { 'data-card-id': 'Iono|PAL|185', 'data-alt-id': 'intl:PAL-185|PAF-80', 'data-missing': '2' };
        ctx.F({ getAttribute: (k) => attr[k], closest: () => null });
        return rufe.join();
    }
    it('steht die Karte unter dem alten Schluessel da, geht genau der weg', () => {
        assert.equal(klick(['intl:PAL-185|PAF-80']), 'weg intl:PAL-185|PAF-80');
        assert.equal(klick(['Iono|PAL|185']), 'weg Iono|PAL|185');
        assert.equal(klick([]), 'dazu Iono|PAL|185 2');
    });
    it('beide Binder geben den alten Schluessel mit', () => {
        for (const f of ['meta-binder.js', 'custom-binder.js']) {
            assert.match(lies(f), /data-alt-id="\$\{escapeHtml\(card\.cardId \|\| ''\)\}"/, f);
            assert.match(lies(f), /!!window\.wunschKennung\([^;]+, card\.cardId\);/, f);
        }
    });
});
