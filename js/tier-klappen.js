/* V2-16 (07.10.2026, Hausi): „Es wäre übrigens gut, wenn man die Tierlisten
 * einklappen könnte“ — Entscheidung: alle offen, ein Tipp auf die
 * Überschrift klappt zu (UI-13 „alle Abschnitte immer offen“ bleibt der
 * Startzustand).
 *
 * Der Handler haengt am DOCUMENT: die Tier-Liste wird per innerHTML neu
 * gezeichnet, ein Handler am Element wuerde das nicht ueberleben (siehe
 * js/rangliste-sortieren.js). */
(function () {
    'use strict';
    function kopf(ziel) {
        if (!ziel || !ziel.closest) return null;
        var h = ziel.closest('#current-meta .tier-section > h3');
        return h || null;
    }
    /* UI-169 (Hausi 29.11.2026): „tier1-3 und rogue standardmäßig eingeklappt …
     * die Sprites der Decks zu sehen … auf eine Sprite-Kachel klicken und dann
     * klappen sich die Tier-Daten nur zu dem Deck aus oder man kann das ganze
     * Tier runterklappen“. Zustand je Abschnitt:
     *   tier-zu                nur Ueberschrift + Sprite-Reihe
     *   tier-einzeln           Sprite-Reihe + genau ein Deck (data-gewaehlt)
     *   (keins von beiden)     ganzes Tier offen
     * Ein Tipp auf die gewaehlte Kachel klappt wieder zu. */
    function einzelnZuruecksetzen(sek) {
        sek.classList.remove('tier-einzeln');
        sek.removeAttribute('data-gewaehlt');
        sek.querySelectorAll('[data-tier-deck].tier-nicht-gewaehlt').forEach(function (el) { el.classList.remove('tier-nicht-gewaehlt'); });
        sek.querySelectorAll('.tier-sprite[aria-pressed="true"]').forEach(function (b) { b.setAttribute('aria-pressed', 'false'); });
    }
    function umschalten(h) {
        var sek = h.parentElement;
        if (!sek) return;
        var war = sek.classList.contains('tier-zu') || sek.classList.contains('tier-einzeln');
        einzelnZuruecksetzen(sek);
        sek.classList.toggle('tier-zu', !war);
        h.setAttribute('aria-expanded', war ? 'true' : 'false');
    }
    function deckWaehlen(knopf) {
        var sek = knopf.closest('.tier-section');
        if (!sek) return;
        var name = knopf.getAttribute('data-tier-deck');
        var h = sek.querySelector(':scope > h3');
        if (sek.classList.contains('tier-einzeln') && sek.getAttribute('data-gewaehlt') === name) {
            einzelnZuruecksetzen(sek);
            sek.classList.add('tier-zu');
            if (h) h.setAttribute('aria-expanded', 'false');
            return;
        }
        einzelnZuruecksetzen(sek);
        sek.classList.remove('tier-zu');
        sek.classList.add('tier-einzeln');
        sek.setAttribute('data-gewaehlt', name);
        sek.querySelectorAll(':scope > :not(h3):not(.tier-sprites) [data-tier-deck]').forEach(function (el) {
            if (el.getAttribute('data-tier-deck') !== name) el.classList.add('tier-nicht-gewaehlt');
        });
        knopf.setAttribute('aria-pressed', 'true');
        if (h) h.setAttribute('aria-expanded', 'false');
    }
    /* Sprites, die beim Zeichnen noch nicht geladen waren, nachziehen. */
    function spritesFuellen(wurzel) {
        var AI = typeof window !== 'undefined' ? window.ArchetypeIcons : null;
        if (!AI || typeof AI.getIconHtml !== 'function') return;
        (wurzel || document).querySelectorAll('#current-meta .tier-sprite[data-leer]').forEach(function (b) {
            var bild = AI.getIconHtml(b.getAttribute('data-tier-deck') || '', { size: 'lg', layout: 'inline', alt: '' });
            if (bild) { b.innerHTML = bild; b.removeAttribute('data-leer'); }
        });
    }
    function vorbereiten(wurzel) {
        (wurzel || document).querySelectorAll('#current-meta .tier-section > h3:not([data-klapp])').forEach(function (h) {
            h.setAttribute('data-klapp', '');
            h.setAttribute('role', 'button');
            h.setAttribute('tabindex', '0');
            h.setAttribute('aria-expanded', h.parentElement && h.parentElement.classList.contains('tier-zu') ? 'false' : 'true');
            h.classList.add('tier-klapp-kopf');
        });
    }
    if (typeof document !== 'undefined') {
        document.addEventListener('click', function (e) {
            var k = e.target && e.target.closest ? e.target.closest('#current-meta .tier-section > .tier-sprites > .tier-sprite') : null;
            if (k) { deckWaehlen(k); return; }
            var h = kopf(e.target);
            if (h) { vorbereiten(); umschalten(h); }
        });
        document.addEventListener('keydown', function (e) {
            if (e.key !== 'Enter' && e.key !== ' ') return;
            var h = kopf(e.target);
            if (h) { e.preventDefault(); umschalten(h); }
        });
        var mo = new MutationObserver(function () { vorbereiten(); spritesFuellen(); });
        var start = function () {
            var w = document.getElementById('current-meta');
            if (w) { vorbereiten(w); mo.observe(w, { childList: true, subtree: true }); }
            var AI = window.ArchetypeIcons;
            if (AI && typeof AI.preload === 'function') AI.preload().then(function () { spritesFuellen(); }, function () {});
        };
        if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', start);
        else start();
    }
    if (typeof window !== 'undefined') window._tierKlappen = { umschalten: umschalten, vorbereiten: vorbereiten, deckWaehlen: deckWaehlen, spritesFuellen: spritesFuellen };
})();
