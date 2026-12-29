/* „Warum diese Karten?“ in der Deck-Analyse (FE-138, Hausi 23.12.2026, freigegeben 26.12.2026).
 *
 * Die Gruende sind von Hand gepflegt (data/karten_gruende.json) und stehen auf Kartentexten.
 * Der Anteil kommt NICHT aus dieser Datei, sondern aus den Karten, die die Seite gerade
 * geladen hat — er kann also nie von der Kachel darunter abweichen. Ausnahme (FE-145): eine
 * Fassung, die die Uebersicht unter einem gleichnamigen Pokemon mitzaehlt (Abra TWM 80), hat
 * dort keine Kachel; ihr Anteil gilt fuer das ganze Format und sagt das dazu. Eine Karte, die
 * in keiner Liste steht, wird weggelassen.
 */
(function () {
    'use strict';
    const URL_GRUENDE = 'data/karten_gruende.json';
    let _daten = null, _laedt = null;

    const en = () => { try { return typeof getLang === 'function' && getLang() === 'en'; } catch (e) { return false; } };
    const esc = (s) => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
    const zahl = (x) => parseFloat(String(x == null ? '' : x).replace(',', '.')) || 0;
    const nummer = (n) => String(n == null ? '' : n).replace(/^0+(?=\d)/, '');

    function laden() {
        if (!_laedt) _laedt = fetch(URL_GRUENDE).then(r => (r.ok ? r.json() : null)).catch(() => null).then(j => (_daten = j || { decks: {} }));
        return _laedt;
    }

    /* Trainer und Energie sind ueber alle Drucke dieselbe Karte (Festlegung 18.12.2026),
       Pokemon nicht: dort zaehlt der Druck oder ein international gleicher. */
    function anteil(eintrag, karten, drucke) {
        const id = eintrag.set + '-' + nummer(eintrag.nr);
        const gleiche = new Set([id].concat(drucke || []));
        let best = null;
        (karten || []).forEach(function (k) {
            const pokemon = !/supporter|item|tool|stadium|trainer|energy/i.test(String(k.type || k.card_type || ''));
            const kid = String(k.set_code || '').toUpperCase() + '-' + nummer(k.set_number);
            const passt = gleiche.has(kid) || (!pokemon && k.card_name === eintrag.name);
            if (!passt) return;
            const p = zahl(k.percentage_in_archetype);
            if (best === null || p > best) best = p;
        });
        return best;
    }

    /* fassung(set, nr, name): Anteil einer Fassung, die die Uebersicht unter einem gleichnamigen
       Pokemon mitzaehlt (Abra TWM 80 unter MEG 54). Nur Ersatz, wenn die Karte dort fehlt. */
    function html(eintraege, karten, hilfe) {
        const e = en();
        const zeilen = (eintraege || []).map(function (x) {
            const kachel = anteil(x, karten, hilfe.drucke(x.set, x.nr));
            const p = kachel || (hilfe.fassung ? hilfe.fassung(x.set, x.nr, x.name) : null);
            if (!p) return '';
            const wert = p.toFixed(0) + (kachel ? (e ? '% of the lists' : ' % der Listen') : (e ? '% of all lists in this format' : ' % aller Listen im Format'));
            return `<li class="kg-zeile"><img src="${esc(hilfe.bild(x.set, x.nr))}" alt="" loading="lazy">
                <div><div class="kg-name"><b>${esc(x.name)}</b> <span>${esc(x.set)} ${esc(x.nr)} · ${wert}</span></div>
                <div class="kg-grund">${esc(e ? x.en : x.de)}</div>
                <div class="kg-grenze">${esc(e ? x.grenze_en : x.grenze_de)}</div></div></li>`;
        }).filter(Boolean);
        if (!zeilen.length) return '';
        return `<h3 class="kg-titel">${e ? 'Why these cards?' : 'Warum diese Karten?'}</h3><ul class="kg-liste">${zeilen.join('')}</ul>`;
    }

    const HILFE = {
        bild: (s, n) => (typeof getUnifiedCardImage === 'function' ? getUnifiedCardImage(s, n) : ''),
        drucke: function (s, n) {
            const c = typeof getCanonicalCardRecord === 'function' ? getCanonicalCardRecord(s, n) : null;
            return String((c && c.international_prints) || '').split(',').map(x => x.trim()).filter(Boolean)
                .map(x => x.replace(/-0+(?=\d)/, '-'));
        }
    };

    /* variante: karten kommen aus Einzellisten einer Variante. Dort heisst „fehlt“ wirklich fehlt. */
    function zeichnen(ziel, archetyp, karten, variante) {
        if (!ziel) return Promise.resolve();
        ziel.dataset.deck = archetyp || '';
        const fassungen = !variante && typeof window.kartenFassungenLaden === 'function';
        return Promise.all([laden(), fassungen ? window.kartenFassungenLaden() : null]).then(function (r) {
            const d = r[0];
            if (ziel.dataset.deck !== (archetyp || '')) return;      // inzwischen anderes Deck
            const hilfe = fassungen ? Object.assign({}, HILFE, {
                fassung: (s, n, name) => window.kartenFassungenAnteil('currentMeta', archetyp, name, s, n)
            }) : HILFE;
            const h = html((d.decks || {})[archetyp], karten, hilfe);
            ziel.innerHTML = h;
            ziel.hidden = !h;
        });
    }

    window.KartenGruende = { zeichnen: zeichnen, html: html, anteil: anteil };
})();
