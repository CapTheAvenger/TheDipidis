/*
 * Karten mit Stempel zeigen (UI-184, 02.01.2027): Tauschliste, Sammlungsfenster und Binder zeigten bei jeder Fassung das
 * Bild der Normalkarte. Zuerst das echte Bild: die Play!-Pokémon-Galerie (data/prizepack_official_images.json, nur
 * nachgemessene Einträge). Gibt es keins, liegt der echte Stempel an seiner gedruckten Stelle auf dem Kartenbild.
 * Die Stellen sind an offiziellen Galeriebildern und Produktfotos gemessen (Anteil an Breite und Höhe der Karte).
 * Dazu die Adresse des Cardmarket-Produkts genau dieser Fassung (DA-113).
 */
(function () {
    'use strict';
    const ART = [
        [/play-pokemon|player-rewards-program/, 'play'],
        [/trick-or-trade/, 'halloween'],
        [/snowflake/, 'flocke'],
    ];
    const BILD = { play: 'images/stempel/play.webp', halloween: 'images/stempel/halloween.webp', flocke: 'images/stempel/flocke.svg' };
    const VERHAELTNIS = { play: 240 / 180, halloween: 240 / 216, flocke: 1 };   // Breite : Höhe der Stempelbilder
    const KARTE = 63 / 88;

    /** 'play' | 'halloween' | 'flocke' | null. Andere Stempel (Set-Logo, Staff, WM-Decks) haben wir nicht als Bild. */
    function art(variante) {
        const s = String(variante || '');
        if (s.indexOf('stempel') < 0) return null;
        const t = ART.find((x) => x[0].test(s));
        return t ? t[1] : null;
    }

    /** Wo der Stempel gedruckt ist: { x, y, w } als Anteil der Karte, linke obere Ecke. karte = {name, type}. */
    function lage(a, karte) {
        if (a === 'halloween') return { x: .756, y: .369, w: .23 };
        if (a === 'flocke') return { x: .74, y: .321, w: .235 };
        const name = String((karte && (karte.name_en || karte.name)) || ''), typ = String((karte && karte.type) || '');
        if (/^Basic Energy$/i.test(typ)) return { x: .80, y: .83, w: .18 };
        if (/Energy/i.test(typ)) return { x: .81, y: .547, w: .18 };
        if (/^(Supporter|Item|Stadium|Tool|Trainer|Technical Machine)/i.test(typ)) return { x: .81, y: .42, w: .18 };
        if (/\sex$/.test(name)) return { x: .03, y: .36, w: .18 };
        if (/\s(V|VMAX|VSTAR|V-UNION)$/.test(name) || /^V(MAX|STAR)$/.test(typ)) return { x: .02, y: .388, w: .18 };
        // Besitzer-Karten (N's, Iono's, Team Rocket's) tragen rechts ihre Plakette, der Stempel steht links
        if (/^[^ ]+( [^ ]+)?['’]s\s/.test(name)) return { x: .024, y: .383, w: .18 };
        return { x: .80, y: .384, w: .18 };
    }

    const nummer = (n) => String(n || '').replace(/^0+(?=\w)/, '') || '0';

    /** Aus dem Schlüssel einer Sammlungs-/Tauschzeile: {set, number, variante}. „PPS9ASC“ ist der Play!-Druck von ASC. */
    function teile(id) {
        const t = String(id || '').split('|'), pps = /^PPS\d+([A-Z0-9]+)$/i.exec(t[1] || '');
        return { set: pps ? pps[1].toUpperCase() : (t[1] || ''), number: t[2] || '', variante: pps ? 'stempel-play-pokemon' : (t[3] || '') };
    }

    /** { bild, stempel, echt }: echtes Galeriebild oder Kartenbild mit Stempel. */
    function fassung(set, number, variante, basis, karte, sprache) {
        const a = art(variante);
        if (!a) return { bild: basis || '', stempel: null, echt: true };
        if (a === 'play') {
            const e = (typeof window !== 'undefined' && window.prizePackImagesIndex || {})[String(set || '').toUpperCase() + '-' + nummer(number)];
            const b = e && e.geprueft === true && (sprache === 'de' ? (e.de || e.en) : (e.en || e.de));
            if (b) return { bild: b, stempel: null, echt: true };
        }
        return { bild: basis || '', stempel: Object.assign({ art: a, src: BILD[a], h: lage(a, karte).w * KARTE / VERHAELTNIS[a] }, lage(a, karte)), echt: false };
    }

    const esc = (s) => String(s == null ? '' : s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&#39;');
    const pz = (x) => (Math.round(x * 1e4) / 100) + '%';
    /** Nur der Stempel, für einen Behälter, der genau so groß ist wie das Kartenbild. */
    function stempelHtml(f) {
        const s = f && f.stempel;
        return s ? '<img class="ks-st" src="' + s.src + '" alt="" aria-hidden="true" data-ks="' + [s.x, s.y, s.w, s.h].map((x) => x.toFixed(4)).join(',')
            + '" style="left:' + pz(s.x) + ';top:' + pz(s.y) + ';width:' + pz(s.w) + '">' : '';
    }
    function html(f, alt, attribute) {
        return '<span class="ks-karte"><img class="ks-bild" src="' + esc(f.bild) + '" alt="' + esc(alt) + '" ' + (attribute || '') + '>' + stempelHtml(f) + '</span>';
    }
    /** Denselben Stempel auf eine Zeichenfläche: Karte liegt bei x,y mit Breite b und Höhe h. */
    function malen(ctx, el, x, y, b, h) {
        const d = el && el.dataset && el.dataset.ks;
        if (!d || !el.complete || !el.naturalWidth) return false;
        const z = d.split(',').map(Number);
        ctx.drawImage(el, x + z[0] * b, y + z[1] * h, z[2] * b, z[3] * h);
        return true;
    }

    /** Cardmarket öffnet über die Produktnummer genau diese Fassung; Namen in der Adresse ändern sich dort. */
    function produktLink(cm, sprache, reverse) {
        return cm ? 'https://www.cardmarket.com/' + (sprache === 'en' ? 'en' : 'de') + '/Pokemon/Products?idProduct=' + encodeURIComponent(cm)
            + '&language=1,3' + (reverse ? '&isReverseHolo=Y' : '') : '';
    }

    /** Die Karte groß, mit Stempel; Tippen oder Escape schließt. */
    function gross(f, alt) {
        const d = document.createElement('div');
        d.className = 'ks-gross'; d.setAttribute('role', 'dialog'); d.setAttribute('aria-modal', 'true'); d.setAttribute('aria-label', alt || ''); d.tabIndex = -1;
        d.innerHTML = html(f, alt, 'referrerpolicy="no-referrer"');
        const zu = () => { d.remove(); document.removeEventListener('keydown', taste, true); };
        const taste = (e) => { if (e.key === 'Escape') { e.stopPropagation(); zu(); } };
        d.addEventListener('click', zu);
        document.addEventListener('keydown', taste, true);
        document.body.appendChild(d); d.focus();
    }

    const API = { art, lage, teile, fassung, html, stempelHtml, malen, produktLink, gross };
    if (typeof module === 'object' && module.exports) { module.exports = API; return; }
    window.KartenStempel = API;
})();
