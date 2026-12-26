/* FE-139 (Hausi 23.12.2026) und UI-182: der Block „Vorbereitung auf das naechste Set“ — Funktionen ausgefuehrt. */
const { test } = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const path = require('path');
const Q = fs.readFileSync(path.join(__dirname, '../../js/app-city-league.js'), 'utf8');
const block = /function cityLeagueJpVorbereitungHtml[\s\S]*?(?=\nasync function cityLeagueJpKartenZeichnen)/.exec(Q);
const F = new Function('window', 'escapeHtml', block[0] + '\nreturn { cityLeagueJpVorbereitungHtml, cityLeagueJpEnglischeBilder };')(
    {}, (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/"/g, '&quot;'));
const karte = (i, mehr) => Object.assign({ name: 'K' + i, set: 'MX', nummer: String(i), bild: 'b' + i, anteil: 10 - i, kopien: 2, deck: 'D' }, mehr);
const D = { set: 'MX', karten_im_set: 78, englisch_ab: '2027-02-06', listen: 4093, listen_vorher: 7869,
    neu: Array.from({ length: 9 }, (_, i) => karte(i)), passend: [karte(20, { set: 'AAA', vorher: 1.2, geht: true })],
    bewegt: [karte(30, { vorher: 22, anteil: 14 }), karte(31, { vorher: 4, anteil: 12 })] };

test('Setgroesse und gespielte Karten getrennt, sechs neue vorn, der Rest hinter dem Knopf', () => {
    const h = F.cityLeagueJpVorbereitungHtml(D, true, '<i>LISTE</i>');
    assert.ok(h.includes('78 Karten im Set, 9 davon stehen in den 4.093 Japan-Listen.'));
    assert.ok(h.includes('Auf Englisch ab 06.02.2027.'));
    assert.strictEqual(h.split('meist D').length - 1, 6);
    assert.ok(/jpv-rest" hidden><i>LISTE/.test(h) && h.includes('Alle 9 neuen Karten zeigen'));
    assert.strictEqual(h.split('geht im April').length - 1, 1);
    assert.ok(/jpv-runter">22,0 → 14,0 %/.test(h) && /jpv-hoch">4,0 → 12,0 %/.test(h));
});
test('ohne neue Karten kein Block; Englisch bleibt englisch', () => {
    assert.strictEqual(F.cityLeagueJpVorbereitungHtml({ neu: [] }, true, 'x'), '');
    const h = F.cityLeagueJpVorbereitungHtml(D, false, '');
    assert.ok(h.includes('rotates in April') && !/Karten|Listen|geht/.test(h.replace(/<[^>]*>/g, ' ')));
});
test('der Block ist eingebaut und der Knopf oeffnet die volle Liste', () => {
    assert.ok(/mount\.innerHTML = cityLeagueJpVorbereitungHtml\(vorb, de, liste\) \|\| liste;/.test(Q));
    const oeffnen = new Function('window', block[0] + '\nreturn cityLeagueJpAlleZeigen;')({});
    const rest = { hidden: true }, knopf = { nextElementSibling: rest, hidden: false, setAttribute() {} };
    oeffnen(knopf);
    assert.deepStrictEqual([rest.hidden, knopf.hidden], [false, true]);
});
test('UI-182: die volle Liste zeigt den englischen Print, der Scan bleibt nur ohne einen', () => {
    const k = F.cityLeagueJpEnglischeBilder([{ set_code: 'MX', set_number: '1', image_url: 'scan' }, { set_code: 'MX', set_number: '99', image_url: 'scan' }], D);
    assert.deepStrictEqual(k.map((x) => x.image_url), ['b1', 'scan']);
});
