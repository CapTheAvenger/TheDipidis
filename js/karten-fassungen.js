/*
 * FE-141 (26.12.2026): zwei Pokémon gleichen Namens sind zwei verschiedene Karten.
 * Die Kartenübersicht fasst je Name zusammen; hier steht über den Karten, welche Fassung
 * wie viele Listen spielen (Riolu MEG 76 77 % · PRE 50 55 %). Daten: data/karten_fassungen.json
 * aus scripts/build_karten_fassungen.py, gezählt je (Set, Nummer).
 */
(function () {
    'use strict';
    var daten = null, laeuft = null;

    function schluessel(archetyp) {
        return String(archetyp || '').toLowerCase().replace(/['’‘]/g, '').replace(/[^a-z0-9]+/g, ' ').trim();
    }
    function en() { return typeof getLang === 'function' && getLang() === 'en'; }
    function sicher(s) { return String(s).replace(/[&<>"']/g, function (z) { return '&#' + z.charCodeAt(0) + ';'; }); }

    function karten(quelle, archetyp) {
        var q = daten && daten[quelle === 'cityLeague' ? 'city_league' : 'archetypen'];
        return (q && q[schluessel(archetyp)]) || {};
    }
    function inhalt(quelle, archetyp) {
        var k = karten(quelle, archetyp), namen = Object.keys(k);
        if (!namen.length) return '';
        return '<summary>' + (en() ? 'Same name, different cards' : 'Gleicher Name, verschiedene Karten') + ' (' + namen.length + ')</summary>'
            + '<p>' + (en() ? 'Share of lists playing each version. A list can play both.' : 'Anteil der Listen je Fassung. Eine Liste kann beide spielen.') + '</p>'
            + namen.map(function (name) {
                return '<div data-name="' + sicher(name) + '"><strong>' + sicher(name) + '</strong>' + k[name].map(function (z) {
                    return '<button type="button" data-set="' + sicher(z[0]) + '" data-nr="' + sicher(z[1]) + '">' + sicher(z[0] + ' ' + z[1])
                        + ' <b>' + sicher(z[2].toFixed(0)) + ' %</b></button>';
                }).join('') + '</div>';
            }).join('');
    }
    function lade() {
        if (!laeuft) {
            laeuft = fetch('data/karten_fassungen.json?t=' + Date.now())
                .then(function (r) { if (!r.ok) throw new Error('HTTP ' + r.status); return r.json(); })
                .then(function (d) { daten = d; fuelle(); })
                .catch(function (e) { laeuft = null; console.warn('[karten-fassungen]', e); });
        }
        return laeuft || Promise.resolve();
    }
    function fuelle() {
        document.querySelectorAll('details.karten-fassungen[hidden]').forEach(function (el) {
            var h = inhalt(el.dataset.quelle, el.dataset.archetyp);
            if (h) { el.innerHTML = h; el.hidden = false; }
        });
    }
    /* Aufklapper über den Karten: leer und versteckt, bis die Daten da sind und es mehrere Fassungen gibt.
       In der Kachel selbst ist auf dem Handy kein Platz (84 px Breite, gemessen 26.12.2026). */
    function platz(quelle, archetyp) {
        if (!archetyp || archetyp === 'all' || String(archetyp).indexOf('|') >= 0) return '';
        if (!daten) lade();
        var h = daten ? inhalt(quelle, archetyp) : '';
        if (daten && !h) return '';
        return '<details class="karten-fassungen"' + (h ? '' : ' hidden') + ' data-quelle="' + sicher(quelle) + '" data-archetyp="' + sicher(archetyp) + '">' + h + '</details>';
    }
    if (typeof document !== 'undefined' && document.addEventListener) {
        document.addEventListener('click', function (ev) {
            var b = ev.target && ev.target.closest && ev.target.closest('.karten-fassungen button');
            if (!b) return;
            var name = b.closest('[data-name]').dataset.name, set = b.dataset.set, nr = b.dataset.nr;
            var bild = window.getBestCardImage ? window.getBestCardImage({ card_name: name, set_code: set, set_number: nr }) : '';
            if (bild && typeof window.showSingleCard === 'function') window.showSingleCard(bild, name + ' (' + set + ' ' + nr + ')');
        }, true);
    }
    /* FE-145: Anteil EINER Fassung (Prozent der Listen) oder null. Die Kartenuebersicht legt Abra
       MEG 54 und TWM 80 zusammen; wer die zweite sucht, findet sie nur hier. */
    function anteil(quelle, archetyp, name, set, nr) {
        var z = (karten(quelle, archetyp)[name] || []).filter(function (x) { return x[0] === set && String(x[1]) === String(nr); })[0];
        return z ? z[2] : null;
    }
    window.kartenFassungenLaden = function () { return daten ? Promise.resolve() : lade(); };
    window.kartenFassungenAnteil = anteil;
    window.kartenFassungenPlatz = platz;
    window.kartenFassungenSchluessel = schluessel;
    window._kartenFassungenDaten = function (d) { daten = d; };
})();
