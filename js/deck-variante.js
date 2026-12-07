/* Variante in der Deck-Analyse (FE-77, Hausi 07.12.2026)
 *
 * „Bei der Deckanalyse oben ein Deck auswählen und dazu 1, 2, 3, 4 Karten,
 * die man unbedingt spielen möchte, und dann bezieht sich die Analyse
 * darunter auf die ausgewählten Karten.“ Vergleichsseite „Vergleich
 * Variante“; Antworten: 1. ja (so bauen), 2. ja („ohne“ per zweitem
 * Tippen), 3. „auf jeden Fall“ (der Consistency-Bau geht mit).
 *
 * Quelle sind die Einzellisten, die der Consistency-Bau ohnehin geladen
 * hat (MostConsistencyBuilder.listsForArchetypeMitBruecke), samt Bilanz
 * je Liste. Damit lassen sich eingrenzen: Kartenübersicht (Anteil, Ø),
 * Kopfzahlen (Listen, WR), Usage-Fenster/Rahmen, Consistency-Bau und
 * Referenz-Listen. NICHT eingrenzen lassen sich Matchups, Share und
 * Conversion — die liegen nur je Archetyp vor; das sagt ein Hinweis.
 *
 * Rein (ohne DOM, testbar): passt, filtere, statistik, bilanz,
 * variantenKarten, kurzListen, vorschlaege, naechsteArt.
 */
(function () {
    'use strict';
    const MAX_KARTEN = 4;
    const VORSCHLAG_MIN = 5;    // Prozent der Listen
    const VORSCHLAG_MAX = 95;
    const MIN_SPIELE_WR = 100;  // wie im Usage-Fenster

    /* Zustand: { arch, karten: [{ name, art: 'mit'|'ohne' }] } */
    let _zustand = { arch: '', karten: [] };

    function sprache() {
        try { return (typeof getLang === 'function' && getLang() === 'en') ? 'en' : 'de'; } catch (e) { return 'de'; }
    }
    function esc(s) {
        return String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
    }
    const klein = (s) => String(s || '').trim().toLowerCase();

    const TEXT = {
        de: {
            titel: 'Variante', plus: '+ Karte', leer: 'Alle Listen des Decks',
            listenVon: '{t} von {n} Listen', wr: 'WR', spiele: 'Spiele', zuWenig: 'zu wenig Spiele',
            gilt: 'Kartenübersicht, Win-Rate der Deck-Statistiken, Usage-Fenster, Consistency-Bau und Referenz-Listen gelten für diese Listen. Die Deck-Kachel oben (Share, Win Rate, Conversion) und die Matchups gelten für alle Listen des Decks.',
            keine: 'Keine Liste spielt diese Variante.',
            waehlen: 'Karte wählen', suche: 'Karte suchen …', zu: 'Schließen',
            hilfe: 'Antippen schaltet zwischen mit und ohne · × entfernt die Karte',
            umschalten: 'Antippen: zwischen mit und ohne umschalten', entfernen: '{k} entfernen',
            mit: 'mit', ohne: 'ohne', voll: 'Höchstens {n} Karten.',
            keineDaten: 'Für dieses Deck liegen keine Einzellisten vor.',
            laedt: 'Lädt …', inListen: 'in {p} der Listen',
            matchupHinweis: 'Variante aktiv: Matchups gelten für alle Listen des Decks — je Variante liegen keine Gegnerdaten vor.',
            bauLeer: 'Für diese Variante reichen die Listen nicht für einen Bau ({n} Listen). Variante lockern oder entfernen.',
            online: 'online', onlineListen: '{n} Online-Listen', bezug: 'alle {n} Online-Listen', major: 'Major: {n} Listen, {b}',
            ganzesDeck: 'Ganzes Deck · alle Ergebnisse', markeVariante: 'Variante: {v} · {n} Listen',
            wrFuss: 'nur Online-Listen der Variante · alle Online-Listen: {b}',
        },
        en: {
            titel: 'Variant', plus: '+ Card', leer: 'All lists of the deck',
            listenVon: '{t} of {n} lists', wr: 'WR', spiele: 'games', zuWenig: 'too few games',
            gilt: 'Card overview, deck-statistics win rate, usage window, consistency build and reference lists use these lists. The deck tile above (share, win rate, conversion) and the matchups use all lists of the deck.',
            keine: 'No list plays this variant.',
            waehlen: 'Pick a card', suche: 'Search card …', zu: 'Close',
            hilfe: 'Tap switches between with and without · × removes the card',
            umschalten: 'Tap: switch between with and without', entfernen: 'Remove {k}',
            mit: 'with', ohne: 'without', voll: 'At most {n} cards.',
            keineDaten: 'No individual lists exist for this deck.',
            laedt: 'Loading …', inListen: 'in {p} of lists',
            matchupHinweis: 'Variant active: matchups cover all lists of the deck — no opponent data exists per variant.',
            bauLeer: 'This variant does not have enough lists for a build ({n} lists). Loosen or remove the variant.',
            online: 'online', onlineListen: '{n} online lists', bezug: 'all {n} online lists', major: 'Major: {n} lists, {b}',
            ganzesDeck: 'Whole deck · all results', markeVariante: 'Variant: {v} · {n} lists',
            wrFuss: 'online lists of the variant only · all online lists: {b}',
        },
    };
    const T = (lang) => TEXT[lang] || TEXT.de;
    const fuell = (s, o) => String(s).replace(/\{(\w+)\}/g, (m, k) => (o && o[k] != null ? o[k] : m));
    function zahl(x, st, lang) { const s = Number(x).toFixed(st); return lang === 'en' ? s : s.replace('.', ','); }
    function tausend(x, lang) { return String(Math.round(x)).replace(/\B(?=(\d{3})+(?!\d))/g, lang === 'en' ? ',' : '.'); }

    /* ── rein ─────────────────────────────────────────────────────── */

    /* Kopien je Kartenname (klein geschrieben) einer Builder-Liste. */
    function kopienJeName(liste) {
        const m = new Map();
        (liste && liste.cards || []).forEach(c => {
            const k = klein(c && c.name);
            const n = Number(c && c.count) || 0;
            if (k && n > 0) m.set(k, (m.get(k) || 0) + n);
        });
        return m;
    }

    /* Passt eine Liste zur Variante? „mit“ = mindestens eine Kopie,
       „ohne“ = keine. Leere Variante: jede Liste passt. */
    function passt(liste, karten) {
        if (!karten || !karten.length) return true;
        const k = kopienJeName(liste);
        return karten.every(v => (v.art === 'ohne') ? !k.has(klein(v.name)) : k.has(klein(v.name)));
    }
    function filtere(listen, karten) { return (listen || []).filter(l => passt(l, karten)); }

    function bilanz(listen) {
        let s = 0, sp = 0, n = 0, u = 0;
        (listen || []).forEach(l => {
            const w = Number(l.wins) || 0, ni = Number(l.losses) || 0, ui = Number(l.ties) || 0;
            s += w; n += ni; u += ui; sp += w + ni + ui;
        });
        return { s, n, u, sp };
    }

    /* Hausi 07.12.2026 („Wie kann der Durchschnitt bei 50,7 % sein, wenn
       mit und ohne höher sind?“): die Kachel heißt „Limitless Online
       Turniere“, zählte unter einer Variante aber auch die Major-Listen
       mit (Ethan's Typhlosion: 4 Major-Listen 32-11-13, alle „mit
       Drakloak“). Die Win Rate der Variante kommt deshalb nur aus
       Online-Listen und steht neben dem Bezug aus DENSELBEN Listen (alle
       Online-Listen des Decks) — nicht neben der Kopfzahl, die über alle
       Online-Ergebnisse geht, auch die ohne Deckliste. */
    function nurOnline(listen) { return (listen || []).filter(l => String(l && l.quelle || '').trim() === 'online'); }
    function vergleich(alle, karten) {
        const v = filtere(alle, karten);
        const vOn = nurOnline(v), aOn = nurOnline(alle);
        const vMa = v.filter(l => String(l && l.quelle || '').trim() !== 'online');
        return { v, vOn, aOn, vMa, bVar: bilanz(vOn), bAlle: bilanz(aOn), bMajor: bilanz(vMa) };
    }
    function wrText(b, lang, st) { return b.sp >= MIN_SPIELE_WR ? `${zahl(b.s / b.sp * 100, st, lang)} %` : '–'; }
    function variantenName(karten, L) {
        return (karten || []).map(k => (k.art === 'ohne' ? '✗ ' + L.ohne + ' ' : '✓ ') + k.name).join(' + ');
    }

    /* Je Kartenname (klein): in wie vielen Listen, wie viele Kopien
       gesamt, die meisten in einer Liste. */
    function statistik(listen) {
        const st = new Map();
        (listen || []).forEach(l => {
            kopienJeName(l).forEach((n, k) => {
                const e = st.get(k) || { listen: 0, kopien: 0, max: 0 };
                e.listen++; e.kopien += n; e.max = Math.max(e.max, n);
                st.set(k, e);
            });
        });
        return st;
    }

    /* Die Kartenübersicht unter einer Variante: dieselben Kartenzeilen
       (Druck, Bild, Typ bleiben), aber Anteil, Ø und Zählfelder aus den
       Listen der Variante. Karten, die keine Liste der Variante spielt,
       fallen heraus. */
    function variantenKarten(original, listen) {
        const n = (listen || []).length;
        if (!n) return [];
        const st = statistik(listen);
        const aus = [];
        (original || []).forEach(c => {
            const e = st.get(klein(c && c.card_name));
            if (!e) return;
            const anteil = e.listen / n * 100;
            aus.push(Object.assign({}, c, {
                percentage_in_archetype: anteil,
                share_percent: anteil,
                deck_count: e.listen,
                deck_inclusion_count: e.listen,
                total_decks_in_archetype: n,
                total_count: e.kopien,
                average_count: e.kopien / e.listen,
                avg_count: e.kopien / e.listen,
                average_count_overall: e.kopien / n,
                max_count: e.max,
                _variante: true,
            }));
        });
        return aus;
    }

    /* Für das Usage-Fenster (js/karten-korrelation.js, deckAusListen):
       Listen in der Form { karten: {Name: Kopien}, s, sp }. Der Name kommt
       in der Schreibweise der Liste. */
    function kurzListen(listen) {
        return (listen || []).map(l => {
            const karten = {};
            (l.cards || []).forEach(c => {
                const n = Number(c && c.count) || 0;
                const name = String((c && c.name) || '').trim();
                if (name && n > 0) karten[name] = (karten[name] || 0) + n;
            });
            const w = Number(l.wins) || 0;
            return { karten, s: w, sp: w + (Number(l.losses) || 0) + (Number(l.ties) || 0) };
        });
    }

    /* Wählbare Karten: Anteil zwischen 5 und 95 % der Listen — eine Karte,
       die (fast) jede Liste spielt, grenzt nichts ein. Mit Anzeigename. */
    function vorschlaege(listen) {
        const n = (listen || []).length;
        if (!n) return [];
        const anzeige = new Map();
        (listen || []).forEach(l => (l.cards || []).forEach(c => {
            const k = klein(c && c.name);
            if (k && !anzeige.has(k)) anzeige.set(k, String(c.name).trim());
        }));
        const aus = [];
        statistik(listen).forEach((e, k) => {
            const p = e.listen / n * 100;
            if (p >= VORSCHLAG_MIN && p <= VORSCHLAG_MAX) aus.push({ name: anzeige.get(k) || k, anteil: p, listen: e.listen });
        });
        return aus.sort((a, b) => b.anteil - a.anteil || a.name.localeCompare(b.name));
    }

    /* mit ↔ ohne (Hausi 07.12.2026: „zwischen dem immer hin und her
       schalten“); entfernt wird nur über das × */
    function naechsteArt(art) { return art === 'mit' ? 'ohne' : 'mit'; }

    /* ── Zustand ──────────────────────────────────────────────────── */

    function builder() { return window.MostConsistencyBuilder || null; }
    function archetyp() {
        const a = String(window.currentMetaArchetype || '').trim();
        return a && a !== 'all' ? a : '';
    }
    function aktiv(arch) {
        return !!(_zustand.karten.length && _zustand.arch && (!arch || arch === _zustand.arch));
    }
    function zustand() { return { arch: _zustand.arch, karten: _zustand.karten.map(k => Object.assign({}, k)) }; }
    function alleListen(arch) {
        const B = builder();
        if (!B) return [];
        const f = typeof B.listsForArchetypeMitBruecke === 'function' ? B.listsForArchetypeMitBruecke : B.listsForArchetype;
        try { return (f(arch) || []).slice(); } catch (e) { return []; }
    }
    function listenDerVariante(arch) {
        const a = arch || _zustand.arch;
        return filtere(alleListen(a), aktiv(a) ? _zustand.karten : []);
    }

    /* Wird vom Archetypwechsel gerufen: eine Variante gehört zu EINEM Deck. */
    function zuruecksetzen(arch) {
        if (_zustand.arch !== arch) _zustand = { arch: arch || '', karten: [] };
    }

    /* ── Oberfläche ──────────────────────────────────────────────── */

    function zeile() { return document.getElementById('cmVariante'); }

    async function zeichnen() {
        const host = zeile();
        if (!host) return;
        const arch = archetyp();
        zuruecksetzen(arch);
        const lang = sprache();
        const L = T(lang);
        if (!arch) { host.hidden = true; host.innerHTML = ''; return; }
        host.hidden = false;
        /* Hausi 07.12.2026: Antippen schaltet zwischen mit und ohne hin und
           her (zum schnellen Vergleichen), Entfernen gezielt über das ×. */
        const chips = _zustand.karten.map(k =>
            `<span class="cmv-paar"><button type="button" class="cmv-chip cmv-${k.art}" data-cmv-karte="${esc(k.name)}" aria-pressed="${k.art === 'mit'}" title="${esc(L.umschalten)}">${k.art === 'ohne' ? '✗ ' + esc(L.ohne) : '✓'} ${esc(k.name)}</button><button type="button" class="cmv-weg" data-cmv-weg="${esc(k.name)}" aria-label="${esc(fuell(L.entfernen, { k: k.name }))}" title="${esc(fuell(L.entfernen, { k: k.name }))}">×</button></span>`).join('');
        const plus = _zustand.karten.length < MAX_KARTEN
            ? `<button type="button" class="cmv-chip cmv-plus" data-cmv-plus>${esc(L.plus)}</button>` : '';
        host.innerHTML = `<div class="cmv-kopf"><span class="cmv-titel">${esc(L.titel)}</span>
            <div class="cmv-chips">${chips}${plus}</div></div>
            <div class="cmv-leiste" aria-live="polite"${_zustand.karten.length ? '' : ' hidden'}></div>`;
        if (_zustand.karten.length) await leisteZeichnen();
    }

    async function leisteZeichnen() {
        const host = zeile();
        const leiste = host && host.querySelector('.cmv-leiste');
        if (!leiste) return;
        const lang = sprache();
        const L = T(lang);
        const B = builder();
        if (B && typeof B.loadData === 'function') { try { await B.loadData(); } catch (e) { /* unten ehrlich */ } }
        const alle = alleListen(_zustand.arch);
        if (!alle.length) { leiste.innerHTML = esc(L.keineDaten); return; }
        const g = vergleich(alle, _zustand.karten);
        if (!g.v.length) { leiste.innerHTML = `<b>${esc(L.keine)}</b>`; return; }
        const b = g.bVar;
        const zeileOnline = g.vOn.length
            ? `<span class="cmv-zeile-wr">${esc(L.online)}: ${esc(L.wr)} <b>${wrText(b, lang, 1)}</b> (${esc(fuell(L.onlineListen, { n: tausend(g.vOn.length, lang) }))}, ${tausend(b.sp, lang)} ${esc(L.spiele)}${b.sp < MIN_SPIELE_WR ? ', ' + esc(L.zuWenig) : ''}) · ${esc(fuell(L.bezug, { n: tausend(g.aOn.length, lang) }))}: ${wrText(g.bAlle, lang, 1)}</span>`
            : '';
        const zeileMajor = g.vMa.length
            ? `<span class="cmv-zeile-wr">${esc(fuell(L.major, { n: tausend(g.vMa.length, lang), b: `${g.bMajor.s}-${g.bMajor.n}-${g.bMajor.u}` }))}</span>`
            : '';
        leiste.innerHTML = `<b>${esc(fuell(L.listenVon, { t: tausend(g.v.length, lang), n: tausend(alle.length, lang) }))}</b>
            ${zeileOnline}${zeileMajor}
            <span class="cmv-gilt">${esc(L.gilt)}</span>`;
    }

    /* Nach jeder Änderung: alles, was an der Variante hängt, neu. */
    async function anwenden() {
        await zeichnen();
        const arch = archetyp();
        try { if (typeof applyCurrentMetaFilter === 'function') applyCurrentMetaFilter(); } catch (e) { console.error('[Variante]', e); }
        try { kopfzahlen(arch); } catch (e) { console.error('[Variante]', e); }
        try { matchupHinweis(); } catch (e) { /* best effort */ }
        try { if (typeof renderCurrentMetaQuickRef === 'function') renderCurrentMetaQuickRef(arch); } catch (e) { /* best effort */ }
    }

    /* Win-Rate-Kachel der Deck-Statistiken: unter einer Variante die der
       Variante, mit Satz; ohne Variante bleibt der Wert der Seite stehen
       (gemerkt beim ersten Überschreiben). */
    let _wrOriginal = null;
    /* Marken (Hausi 07.12.2026, Vergleichsseite „Vergleich Varianten-WR“):
       am Deckkopf „ganzes Deck“, an „Deck-Statistiken“ die Variante. Als
       data-Attribut an Elementen, die beim Neuzeichnen stehen bleiben
       (der Kopf wird asynchron in #currentMetaArchetypeCard gezeichnet);
       die CSS zeigt den Text über ::before/::after. */
    function marken(arch) {
        const kopf = document.getElementById('currentMetaArchetypeCard');
        const sec = document.getElementById('currentMetaStatsSection');
        const titel = sec && sec.querySelector('.current-meta-stats-title');
        const L = T(sprache());
        if (!aktiv(arch)) {
            if (kopf) kopf.removeAttribute('data-cmv-ganz');
            if (titel) titel.removeAttribute('data-cmv-variante');
            return;
        }
        const n = listenDerVariante(arch).length;
        if (kopf) kopf.setAttribute('data-cmv-ganz', L.ganzesDeck);
        if (titel) titel.setAttribute('data-cmv-variante',
            fuell(L.markeVariante, { v: variantenName(_zustand.karten, L), n: tausend(n, sprache()) }));
    }
    function kopfzahlen(arch) {
        try { marken(arch); } catch (e) { /* best effort */ }
        const el = document.getElementById('currentMetaStatWinrate');
        if (!el) return;
        const fussAlt = document.getElementById('cmvWrBezug');
        if (!aktiv(arch)) {
            if (_wrOriginal != null && el.dataset.cmvGesetzt === '1') { el.textContent = _wrOriginal; delete el.dataset.cmvGesetzt; }
            _wrOriginal = null;
            if (fussAlt) fussAlt.remove();
            return;
        }
        if (el.dataset.cmvGesetzt !== '1') _wrOriginal = el.textContent;
        const g = vergleich(alleListen(arch), _zustand.karten);
        const lang = sprache();
        el.textContent = wrText(g.bVar, lang, 2);
        el.dataset.cmvGesetzt = '1';
        let fuss = fussAlt;
        if (!fuss) {
            fuss = document.createElement('div');
            fuss.id = 'cmvWrBezug';
            fuss.className = 'cmv-wr-bezug';
            el.insertAdjacentElement('afterend', fuss);
        }
        fuss.textContent = fuell(T(lang).wrFuss, { b: wrText(g.bAlle, lang, 2) });
    }

    function matchupHinweis() {
        const titel = document.getElementById('currentMetaMatchupsTitle');
        let h = document.getElementById('cmvMatchupHinweis');
        if (!aktiv(archetyp())) { if (h) h.remove(); return; }
        if (!titel) return;
        if (!h) {
            h = document.createElement('p');
            h.id = 'cmvMatchupHinweis';
            h.className = 'cmv-hinweis';
            titel.insertAdjacentElement('afterend', h);
        }
        h.textContent = T(sprache()).matchupHinweis;
    }

    function overlay() {
        let ov = document.getElementById('cmvOverlay');
        if (ov) return ov;
        ov = document.createElement('div');
        ov.id = 'cmvOverlay';
        /* Hausi 07.12.2026 (iPhone, Bildschirmfoto): das Suchfeld saß als
           Blatt am unteren Rand und rutschte unter die Tastatur. Die Auswahl
           steht deshalb OBEN und folgt dem sichtbaren Bereich
           (visualViewport), der beim Öffnen der Tastatur schrumpft. */
        ov.className = 'kk-overlay kk-overlay--oben';
        ov.hidden = true;
        document.body.appendChild(ov);
        const vv = window.visualViewport;
        if (vv && typeof vv.addEventListener === 'function') {
            const folgen = () => { if (!ov.hidden) sichtbarFolgen(ov); };
            vv.addEventListener('resize', folgen);
            vv.addEventListener('scroll', folgen);
        }
        ov.addEventListener('click', ev => {
            if (ev.target === ov || (ev.target.closest && ev.target.closest('.kk-zu'))) schliessen();
        });
        document.addEventListener('keydown', ev => {
            if (ev.key === 'Escape' && !ov.hidden) { ev.stopPropagation(); schliessen(); }
        }, true);
        return ov;
    }
    /* Overlay auf den sichtbaren Bereich legen: Höhe = sichtbare Höhe,
       oben = dessen Versatz (iOS schiebt beim Tippen die Seite). */
    function sichtbarFolgen(ov) {
        const vv = window.visualViewport;
        if (!vv || !ov || !ov.style) return;
        ov.style.top = Math.round(vv.offsetTop) + 'px';
        ov.style.bottom = 'auto';
        ov.style.height = Math.round(vv.height) + 'px';
    }
    function schliessen() { const ov = document.getElementById('cmvOverlay'); if (ov) { ov.hidden = true; ov.innerHTML = ''; } }

    async function auswahlOeffnen() {
        const lang = sprache();
        const L = T(lang);
        const ov = overlay();
        ov.innerHTML = `<div class="kk-karte" role="dialog" aria-modal="true" aria-label="${esc(L.waehlen)}">
            <button type="button" class="kk-zu" aria-label="${esc(L.zu)}">×</button>
            <h3 class="kk-titel">${esc(L.waehlen)} <span class="kk-titel-deck">· ${esc(_zustand.arch)}</span></h3>
            <p class="kk-sub">${esc(L.hilfe)}</p>
            <input type="search" class="cmv-suche" placeholder="${esc(L.suche)}" aria-label="${esc(L.suche)}">
            <div class="cmv-liste"><p class="kk-leer">${esc(L.laedt)}</p></div></div>`;
        ov.hidden = false;
        sichtbarFolgen(ov);
        const B = builder();
        if (B && typeof B.loadData === 'function') { try { await B.loadData(); } catch (e) { /* unten ehrlich */ } }
        const basis = filtere(alleListen(_zustand.arch), _zustand.karten);
        const gewaehlt = new Set(_zustand.karten.map(k => klein(k.name)));
        const vs = vorschlaege(basis).filter(v => !gewaehlt.has(klein(v.name)));
        const liste = ov.querySelector('.cmv-liste');
        const malen = (q) => {
            const qq = klein(q);
            const t = vs.filter(v => !qq || klein(v.name).indexOf(qq) !== -1);
            liste.innerHTML = t.length
                ? t.map(v => `<button type="button" class="cmv-zeile" data-cmv-neu="${esc(v.name)}"><b>${esc(v.name)}</b><span>${esc(fuell(L.inListen, { p: zahl(v.anteil, 1, lang) + ' %' }))}</span></button>`).join('')
                : `<p class="kk-leer">${esc(basis.length ? '—' : L.keineDaten)}</p>`;
        };
        malen('');
        const suche = ov.querySelector('.cmv-suche');
        suche.addEventListener('input', () => malen(suche.value));
        liste.addEventListener('click', ev => {
            const b = ev.target.closest && ev.target.closest('[data-cmv-neu]');
            if (!b) return;
            if (_zustand.karten.length >= MAX_KARTEN) return;
            _zustand.karten.push({ name: b.getAttribute('data-cmv-neu'), art: 'mit' });
            schliessen();
            anwenden();
        });
        try { suche.focus(); } catch (e) { /* iOS */ }
    }

    document.addEventListener('click', ev => {
        const t = ev.target;
        if (!t || !t.closest) return;
        if (t.closest('#cmVariante [data-cmv-plus]')) { ev.preventDefault(); auswahlOeffnen(); return; }
        const weg = t.closest('#cmVariante [data-cmv-weg]');
        if (weg) {
            ev.preventDefault();
            const i = _zustand.karten.findIndex(k => k.name === weg.getAttribute('data-cmv-weg'));
            if (i !== -1) { _zustand.karten.splice(i, 1); anwenden(); }
            return;
        }
        const chip = t.closest('#cmVariante [data-cmv-karte]');
        if (chip) {
            ev.preventDefault();
            const i = _zustand.karten.findIndex(k => k.name === chip.getAttribute('data-cmv-karte'));
            if (i === -1) return;
            _zustand.karten[i].art = naechsteArt(_zustand.karten[i].art);
            anwenden();
        }
    });

    window.DeckVariante = {
        // rein
        passt, filtere, bilanz, statistik, variantenKarten, kurzListen, vorschlaege, naechsteArt,
        MAX_KARTEN,
        // Zustand
        aktiv, zustand, listenDerVariante, zuruecksetzen,
        setzen(arch, karten) { _zustand = { arch: arch || '', karten: (karten || []).slice(0, MAX_KARTEN) }; return anwenden(); },
        // Oberfläche
        zeichnen, anwenden, auswahlOeffnen, schliessen, sichtbarFolgen, kopfzahlen, matchupHinweis, vergleich, nurOnline, variantenName,
        texte: T,
    };
})();
