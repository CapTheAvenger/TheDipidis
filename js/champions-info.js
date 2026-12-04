/* Champions — Kurzinfo an Ort und Stelle (UI-175, Hausi 04.12.2026)
 *
 * „Wenn ich in der Pokémon-Ansicht bin und die Attacken sehe, dann wäre es
 * cool, wenn ich auf die Attacke draufdrücken kann und dann öffnet sich ein
 * Modal, wo dann Einzelheiten zu der Attacke stehen … nicht nur für
 * Attacken, sondern auch für die Items und so.“
 *
 * Jede Ansicht macht einen Namen antippbar, indem sie ihm
 *   data-sq-info="move|Endure"   (oder item|… / ability|…)
 * gibt. Ein Klick irgendwo auf der Seite oeffnet dann dieses Fenster mit dem
 * Eintrag aus data/champions_resources.json — derselben Datei wie
 * „Nachschlagen“, damit beide Stellen nie Verschiedenes sagen. Werte und
 * Typ-Plakette kommen aus js/app-side-quest-resources.js (_sqResInternals).
 */
(function () {
    'use strict';
    const URL_RES = 'data/champions_resources.json';
    /* Faehigkeiten, die die Standarddatei nicht fuehrt (z. B. Grassy Surge),
     * stehen geprueft in dieser Datei — derselbe Nachtrag wie im Pokedex. */
    const URL_FAEH = 'data/champions_ability_overrides.json';
    let _index = null;
    let _laedt = null;

    function sprache() {
        try { return (typeof getLang === 'function' && getLang() === 'en') ? 'en' : 'de'; } catch (e) { return 'de'; }
    }
    function esc(s) {
        return String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
    }
    function laden() {
        if (_index) return Promise.resolve(_index);
        if (_laedt) return _laedt;
        const holen = (u) => fetch(u).then(r => (r.ok ? r.json() : null)).catch(() => null);
        _laedt = Promise.all([holen(URL_RES), holen(URL_FAEH)]).then(([j, f]) => {
            _index = baueIndex(j, f);
            return _index;
        });
        return _laedt;
    }
    function baueIndex(j, nachtrag) {
        const m = new Map();
        ((j && j.entries) || []).forEach(e => { if (e && e.cat && e.en) m.set(e.cat + '|' + e.en, e); });
        const faeh = (nachtrag && nachtrag.abilities) || {};
        Object.keys(faeh).forEach(en => {
            const k = 'ability|' + en;
            const o = faeh[en] || {};
            const da = m.get(k);
            if (!da) {
                m.set(k, { cat: 'ability', en, de: o.de || '', de_effect: o.de_effect || '', en_effect: o.en_effect || '' });
            } else if (!(da.de_effect || '').trim() && (o.de_effect || '').trim()) {
                m.set(k, Object.assign({}, da, { de_effect: o.de_effect, de: da.de || o.de || '' }));
            }
        });
        return m;
    }

    const TEXT = {
        de: { move: 'Attacke', item: 'Item', ability: 'Fähigkeit', zu: 'Schließen', fehlt: 'Zu diesem Eintrag liegt keine Beschreibung vor.', flaeche: 'trifft beide Gegner' },
        en: { move: 'Move', item: 'Item', ability: 'Ability', zu: 'Close', fehlt: 'No description available for this entry.', flaeche: 'hits both opponents' },
    };

    /* Der Inhalt — rein, ohne DOM, damit ihn ein Test ausfuehren kann. */
    function inhaltHtml(e, cat, en, lang, intern) {
        const L = TEXT[lang] || TEXT.de;
        if (!e) {
            return `<h3 class="sq-info-titel">${esc(en)}</h3><p class="sq-info-fx sq-info-fehlt">${esc(L.fehlt)}</p>`;
        }
        const erst = lang === 'de' ? (e.de || e.en) : e.en;
        const zweit = lang === 'de' ? e.en : e.de;
        const fxRoh = lang === 'de' ? e.de_effect : e.en_effect;
        const fx = (fxRoh && fxRoh.trim()) ? fxRoh : ((lang === 'de' ? e.en_effect : e.de_effect) || '');
        const plakette = (intern && e.type) ? intern.typeBadge(e.type) : '';
        const werte = (intern && cat === 'move') ? intern.moveStatsHtml(e, intern.t()) : '';
        const flaeche = (cat === 'move' && e.spread) ? `<span class="sq-info-flaeche">${esc(L.flaeche)}</span>` : '';
        return `<div class="sq-info-kopf">
                <span class="sq-info-art">${esc(L[cat] || cat)}</span>
                ${plakette}
            </div>
            <h3 class="sq-info-titel">${esc(erst)}${zweit && zweit !== erst ? `<span class="sq-info-alt">${esc(zweit)}</span>` : ''}</h3>
            ${werte}${flaeche}
            <p class="sq-info-fx">${fx ? esc(fx) : esc(L.fehlt)}</p>`;
    }

    function fenster() {
        let ov = document.getElementById('sqInfoOverlay');
        if (ov) return ov;
        ov = document.createElement('div');
        ov.id = 'sqInfoOverlay';
        ov.className = 'sq-info-overlay';
        ov.hidden = true;
        document.body.appendChild(ov);
        ov.addEventListener('click', ev => {
            if (ev.target === ov || (ev.target.closest && ev.target.closest('.sq-info-zu'))) schliessen();
        });
        document.addEventListener('keydown', ev => {
            if (ev.key === 'Escape' && !ov.hidden) { ev.stopPropagation(); schliessen(); }
        }, true);
        return ov;
    }
    function schliessen() {
        const ov = document.getElementById('sqInfoOverlay');
        if (ov) { ov.hidden = true; ov.innerHTML = ''; }
    }
    function oeffnen(cat, en) {
        const lang = sprache();
        const L = TEXT[lang] || TEXT.de;
        return laden().then(idx => {
            const e = idx.get(cat + '|' + en) || null;
            const ov = fenster();
            ov.innerHTML = `<div class="sq-info-karte" role="dialog" aria-modal="true" aria-label="${esc(en)}">
                    <button type="button" class="sq-info-zu" aria-label="${esc(L.zu)}">×</button>
                    ${inhaltHtml(e, cat, en, lang, window._sqResInternals || null)}
                </div>`;
            ov.hidden = false;
            const zu = ov.querySelector('.sq-info-zu');
            if (zu) zu.focus();
        });
    }

    document.addEventListener('click', ev => {
        const z = ev.target && ev.target.closest ? ev.target.closest('[data-sq-info]') : null;
        if (!z) return;
        const [cat, ...rest] = String(z.getAttribute('data-sq-info')).split('|');
        const en = rest.join('|');
        if (!cat || !en) return;
        ev.preventDefault();
        ev.stopPropagation();
        oeffnen(cat, en);
    }, true);
    document.addEventListener('keydown', ev => {
        if ((ev.key === 'Enter' || ev.key === ' ') && ev.target && ev.target.matches && ev.target.matches('[data-sq-info]')) {
            ev.preventDefault();
            ev.target.click();
        }
    });

    /* Die Markierung fuer jede Ansicht — EINE Stelle, damit Teams, Usage,
     * Rechner, Team-Builder und Pokémon-Detail dieselbe tragen. */
    const ART = { moves: 'move', items: 'item', abilities: 'ability', move: 'move', item: 'item', ability: 'ability' };
    function attr(art, en) {
        const cat = ART[art];
        if (!cat || !en || /^Unknown Item/i.test(String(en))) return '';
        return ` data-sq-info="${esc(cat + '|' + en)}" role="button" tabindex="0"`;
    }

    window.ChampionsInfo = { oeffnen, schliessen, inhaltHtml, baueIndex, attr };
})();
