/* UI-184, DA-113 (02.01.2027): gestempelte Fassung mit eigenem Bild, Preis und Link aus demselben Produkt.
 * js/karten-stempel.js und die Logik von js/archetyp-box.js werden ausgefuehrt, alle Daten sind gesetzt. */
'use strict';
const { test } = require('node:test'), assert = require('node:assert/strict'), fs = require('fs'), path = require('path');
const W = path.join(__dirname, '../..');
const KS = require(path.join(W, 'js/karten-stempel.js')), Box = require(path.join(W, 'js/archetyp-box.js'));

test('die Kennung nennt Set, Nummer und Fassung, auch beim Play!-Druck der Kartendatenbank', () => {
    assert.deepEqual(KS.teile('Dratini|PPS9ASC|150'), { set: 'ASC', number: '150', variante: 'stempel-play-pokemon' });
    assert.deepEqual(KS.teile("N's Zorua|JTG|97|reverse"), { set: 'JTG', number: '97', variante: 'reverse' });
});
test('ohne Stempel, und bei Stempeln ohne Vorlage, bleibt das Kartenbild', () => {
    for (const v of ['', 'n', 'reverse', 'holo-stempel-set-logo', 'normal-stempel-staff']) assert.deepEqual(KS.fassung('AAA', '1', v, 'b.png', {}), { bild: 'b.png', stempel: null, echt: true }, v);
});
test('Play!: das nachgemessene Galeriebild zuerst, sonst der Stempel auf dem Kartenbild', () => {
    global.window = { prizePackImagesIndex: { 'AAA-1': { geprueft: true, en: 'en.png', de: 'de.png' }, 'AAA-2': { geprueft: false, en: 'falsch.png' } } };
    try {
        for (const v of ['stempel-play-pokemon', 'normal-stempel-player-rewards-program']) assert.equal(KS.fassung('AAA', '001', v, 'b.png', {}, 'de').bild, 'de.png');
        const f = KS.fassung('AAA', '2', 'stempel-play-pokemon', 'b.png', { name: 'Pikachu', type: 'Basic' });
        assert.equal(f.bild, 'b.png'); assert.equal(f.stempel.art, 'play');
    } finally { delete global.window; }
});
test('jeder Stempel liegt ganz auf der Karte, und sein Bild gibt es', () => {
    for (const v of ['stempel-play-pokemon', 'stempel-trick-or-trade-2024', 'normal-stempel-snowflake']) for (const k of [{ name: 'Pikachu', type: 'Basic' }, { name: 'Miraidon ex', type: 'Basic' }, { name: "Iono's Voltorb", type: 'Basic' }, { name: 'Arceus VSTAR', type: 'VSTAR' }, { name: 'Iono', type: 'Supporter' }, { name: 'Jet Energy', type: 'Special Energy' }, { name: 'Basic Fire Energy', type: 'Basic Energy' }]) {
        const s = KS.fassung('ZZZ', '1', v, 'b.png', k).stempel;
        assert.ok(s.x >= 0 && s.y >= 0 && s.x + s.w <= 1 && s.y + s.h <= 1, v + ' ' + k.name + ' ' + JSON.stringify(s));
        assert.ok(fs.existsSync(path.join(W, s.src)), s.src);
    }
    const lage = (name, type) => KS.lage('play', { name, type }).x;
    assert.ok(lage('Miraidon ex', 'Basic') < .5 && lage("N's Zorua", 'Basic') < .5 && lage('Zorua', 'Basic') > .5, 'ex und Besitzer-Karten tragen ihn links');
});
test('Namen im Bild sind sicher eingesetzt, gemalt wird der Stempel an derselben Stelle', () => {
    const h = KS.html({ bild: 'x"onerror="1', stempel: null }, '<b>');
    assert.ok(!h.includes('<b>') && !h.includes('"onerror="1'));
    const gemalt = []; const el = { dataset: { ks: '0.5,0.25,0.2,0.1' }, complete: true, naturalWidth: 1 };
    assert.equal(KS.malen({ drawImage: (...a) => gemalt.push(a.slice(1)) }, el, 10, 20, 100, 200), true);
    assert.deepEqual(gemalt, [[60, 70, 20, 20]]);
});
test('der Link führt über die Produktnummer, der Reverse zu den Reverse-Angeboten', () => {
    assert.equal(new URL(KS.produktLink(785642, 'de')).searchParams.get('idProduct'), '785642');
    assert.equal(new URL(KS.produktLink(7, 'en', true)).searchParams.get('isReverseHolo'), 'Y');
    assert.equal(KS.produktLink(null, 'de'), '');
});
test('jede Zeile des Fensters behält das Produkt ihrer Fassung', () => {
    const z = Box.variantenZeilen([['holo', 1, { cm: 11 }], ['reverse', 2, { cm: 12 }], ['holo-cosmos', 3, { cm: 13 }], ['stempel-play-pokemon', 4, { serie: '9', cm: 14 }], ['holo-galaxy', 5]], true, {}, true);
    assert.deepEqual(z.map((x) => [x.key, x.preis, x.cm]), [['n', 1, 11], ['r', 2, 12], ['holo-cosmos', 3, 13], ['stempel-play-pokemon', 4, 14], ['holo-galaxy', 5, null]]);
});
