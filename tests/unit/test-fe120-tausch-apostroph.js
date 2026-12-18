'use strict';
// FE-120 (Hausi 18.12.2026): „wieso kann ich Lavados DRI 31 nicht ueber den Tausch-Button auf
// die Liste setzen?“ — Team Rocket's Moltres ex hat einen Apostroph; der Klick warf einen
// Syntaxfehler. Der Test baut die Tausch-Zeile mit dem echten Code, entschluesselt das
// onclick-Attribut so, wie es der Browser tut, und FUEHRT es aus.
const assert = require('assert');
const fs = require('fs');
const path = require('path');
const vm = require('vm');
const { describe, it } = require('node:test');
const AB = fs.readFileSync(path.join(__dirname, '../../js/archetyp-box.js'), 'utf8');

function schneide(src, name) {
    const start = src.indexOf('function ' + name + '(');
    assert.ok(start >= 0, name + ' fehlt');
    let i = src.indexOf('{', start), tiefe = 0;
    for (; i < src.length; i++) {
        if (src[i] === '{') tiefe++;
        else if (src[i] === '}' && --tiefe === 0) break;
    }
    return src.slice(start, i + 1);
}

// Wie der Browser ein Attribut liest: benannte und numerische Zeichenreferenzen zurueck.
function attributLesen(html, name) {
    const m = new RegExp(name + '="([^"]*)"').exec(html);
    assert.ok(m, name + ' fehlt im HTML');
    return m[1].replace(/&#(\d+);/g, (_, n) => String.fromCharCode(Number(n)))
        .replace(/&quot;/g, '"').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&amp;/g, '&');
}

function klicke(id, mitPlus) {
    const gerufen = [];
    const ctx = {
        window: { userTradelist: new Set(mitPlus ? [id] : []), userTradelistCounts: new Map(mitPlus ? [[id, 1]] : []) },
        tx: (k, p, fb) => fb,
        ArchetypBox: {
            _fTausch: (x) => gerufen.push(['tausch', x]),
            _fTauschPlus: (x) => gerufen.push(['plus', x])
        }
    };
    vm.createContext(ctx);
    vm.runInContext([schneide(AB, 'esc'), schneide(AB, 'jsArg'), schneide(AB, 'tauschZeile'),
        'this.html = tauschZeile(' + JSON.stringify(id) + ', 0, "Holo", false);'].join('\n'), ctx);
    const knoepfe = ctx.html.split('<button').slice(1);
    knoepfe.forEach((k) => vm.runInContext(attributLesen(k, 'onclick'), ctx));
    return gerufen;
}

describe('FE-120: Tauschknopf bei Namen mit Apostroph', () => {
    it("Team Rocket's Moltres ex DRI 31 kommt beim Klick unveraendert an", () => {
        const id = "Team Rocket's Moltres ex|DRI|31";
        assert.deepStrictEqual(JSON.stringify(klicke(id, false)), JSON.stringify([['tausch', id]]));
    });
    it('auch der Plus-Knopf und Varianten-Schluessel', () => {
        const id = "Lillie's Clefairy ex|JTG|56|reverse";
        assert.deepStrictEqual(JSON.stringify(klicke(id, true)), JSON.stringify([['tausch', id], ['plus', id]]));
    });
    it('Anfuehrungszeichen und Backslash brechen nichts', () => {
        const id = 'Komisch "Name" \\ x|SV|1';
        assert.deepStrictEqual(JSON.stringify(klicke(id, false)), JSON.stringify([['tausch', id]]));
    });
});
