/* Kartenkorrelation in der Deck-Analyse (FE-73 bis FE-75, Hausi 06.12.2026)
 *
 * „Wenn man bei der Deckanalyse auf das Usage-Feld raufdrückt … eine Tabelle
 * … von den 100 % der Listen spielen 70 % mit einer Karte, 25 % mit 2 …
 * und wenn möglich die Winrate.“ Dazu ein grüner/roter Rahmen für situative
 * Karten, „Kombi prüfen“ im Deck Builder und Karten, die zusammen oder
 * statt einander gespielt werden. Vergleichsseite „Vergleich
 * Kartenkorrelation“, Antwort: „Sieht gut aus — bitte alles bauen“.
 *
 * Die Zahlen kommen aus data/karten_korrelation.json, die
 * scripts/build_karten_korrelation.py bei jedem Deploy aus den Einzellisten
 * des aktuellen Formats baut. „Kombi prüfen“ lädt die Kurzform der Listen
 * (data/karten_korrelation_listen.json) erst beim Antippen.
 *
 * Die Rechen- und HTML-Funktionen sind rein (ohne DOM), damit ein Test sie
 * ausführen kann: quote, zeilen, paareTeilen, fensterHtml, rahmen,
 * kombiZaehlen, deckNamen.
 */
(function () {
    'use strict';
    const URL_AGG = 'data/karten_korrelation.json';
    const URL_LISTEN = 'data/karten_korrelation_listen.json';
    const MIN_SPIELE = 100;   // darunter zeigt eine Zeile keine WR
    const MIN_Z_ZEILE = 2;    // Färbung einer Zeile nur bei klarem Abstand zum Rest
    const KOMBI_MAX = 4;

    let _agg = null, _aggLaedt = null, _listen = null, _listenLaedt = null;

    function sprache() {
        try { return (typeof getLang === 'function' && getLang() === 'en') ? 'en' : 'de'; } catch (e) { return 'de'; }
    }
    function esc(s) {
        return String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
    }
    function holen(u) { return fetch(u).then(r => (r.ok ? r.json() : null)).catch(() => null); }
    function laden() {
        if (_agg) return Promise.resolve(_agg);
        if (!_aggLaedt) _aggLaedt = holen(URL_AGG).then(j => { _agg = j || { decks: {} }; return _agg; });
        return _aggLaedt;
    }
    function listenLaden() {
        if (_listen) return Promise.resolve(_listen);
        if (!_listenLaedt) _listenLaedt = holen(URL_LISTEN).then(j => { _listen = j || { decks: {} }; return _listen; });
        return _listenLaedt;
    }

    const TEXT = {
        de: {
            in: 'in', liste: 'Liste', listen: 'Listen', deckWr: 'WR des Decks', spiele: 'Spiele', kopien: 'Kopien',
            anteil: 'Anteil', wr: 'WR', zuWenig: 'zu wenig', mit: 'Wird oft gespielt mit',
            statt: 'Wird selten zusammen gespielt', immer: 'immer zusammen', oft: 'oft zusammen',
            selten: 'selten zusammen', keine: 'Keine auffällige Kopplung',
            fuss: 'Zeilen unter {n} Spielen zeigen keine WR. Grün oder rot nur bei einer selteneren Wahl (unter 50 % der Listen) mit klarem Abstand zum Rest (z ≥ 2). Eine WR zeigt einen Zusammenhang, keine Ursache.',
            basis: 'Basis: Einzellisten aller Turniere im Format {f} (online und vor Ort), WR = W / (W + L + T). Kann von der Kachel abweichen, die ihre eigene Listenauswahl zählt.',
            ohneDaten: 'Für dieses Deck liegen im aktuellen Format keine Einzellisten mit Bilanz vor.',
            ohneKarte: 'Diese Karte steht in höchstens einer Einzelliste dieses Decks.',
            zu: 'Schließen', laedt: 'Lädt …',
            rahmenGut: 'Listen mit dieser Karte gewinnen klar öfter ({m} gegen {o})',
            rahmenSchlecht: 'Listen mit dieser Karte gewinnen klar seltener ({m} gegen {o})',
            legende: 'grüner / roter Rahmen = Listen mit der Karte gewinnen klar öfter / seltener',
            kombiTitel: 'Kombi prüfen', kombiSub: '2 bis {n} Karten aus deinem Deck wählen',
            kombiLeerDeck: 'Leg zuerst Karten in dein Deck.',
            kombiKeinDeck: 'Wähle oben ein einzelnes Deck — die Prüfung zählt dessen Listen.',
            kombiWaehle: 'Wähle mindestens zwei Karten.',
            kombiVon: '{t} von {n} Listen',
            kombiZusammen: '{p} spielen diese Karten zusammen',
            kombiNie: 'Diese Kombination hat bisher niemand gespielt.',
            kombiNichtInListen: 'nie in einer Liste dieses Decks',
            tauschWeniger: '{k}× statt {m}× ({n} {l}) — dafür mehr gespielt',
            tauschMehr: '{k}× statt {m}× ({n} {l}) — dafür weggelassen',
            tauschZeile: '{n} {l}',
            tauschFuss: 'Verglichen mit den Listen, die die übliche Zahl ({m}×) spielen. WR = die Listen, die diese Karte öfter (bzw. seltener) spielen als üblich.',
        },
        en: {
            in: 'in', liste: 'list', listen: 'lists', deckWr: 'deck WR', spiele: 'games', kopien: 'Copies',
            anteil: 'Share', wr: 'WR', zuWenig: 'too few', mit: 'Often played with',
            statt: 'Rarely played together with', immer: 'always together', oft: 'often together',
            selten: 'rarely together', keine: 'No notable pairing',
            fuss: 'Rows under {n} games show no WR. Green or red only for a less common choice (under 50 % of lists) with a clear gap to the rest (z ≥ 2). A WR shows a correlation, not a cause.',
            basis: 'Basis: individual lists of all events in format {f} (online and in person), WR = W / (W + L + T). May differ from the tile, which counts its own list selection.',
            ohneDaten: 'No individual lists with records exist for this deck in the current format.',
            ohneKarte: 'This card appears in at most one individual list of this deck.',
            zu: 'Close', laedt: 'Loading …',
            rahmenGut: 'Lists with this card win clearly more often ({m} vs {o})',
            rahmenSchlecht: 'Lists with this card win clearly less often ({m} vs {o})',
            legende: 'green / red frame = lists with the card win clearly more / less often',
            kombiTitel: 'Check combo', kombiSub: 'Pick 2 to {n} cards from your deck',
            kombiLeerDeck: 'Add cards to your deck first.',
            kombiKeinDeck: 'Pick a single deck above — the check counts its lists.',
            kombiWaehle: 'Pick at least two cards.',
            kombiVon: '{t} of {n} lists',
            kombiZusammen: '{p} play these cards together',
            kombiNie: 'Nobody has played this combination so far.',
            kombiNichtInListen: 'never in a list of this deck',
            tauschWeniger: '{k}× instead of {m}× ({n} {l}) — played more of',
            tauschMehr: '{k}× instead of {m}× ({n} {l}) — left out',
            tauschZeile: '{n} {l}',
            tauschFuss: 'Compared with the lists playing the usual count ({m}×). WR = the lists playing this card more (or less) often than usual.',
        },
    };
    function T(lang) { return TEXT[lang] || TEXT.de; }
    function fuell(s, o) { return String(s).replace(/\{(\w+)\}/g, (m, k) => (o && o[k] != null ? o[k] : m)); }

    function zahl(x, stellen, lang) {
        const s = Number(x).toFixed(stellen);
        return lang === 'en' ? s : s.replace('.', ',');
    }
    function tausend(x, lang) {
        return String(Math.round(x)).replace(/\B(?=(\d{3})+(?!\d))/g, lang === 'en' ? ',' : '.');
    }
    function prozent(x, lang) { return zahl(x, 1, lang) + ' %'; }

    /* WR in Prozent oder null, wenn zu wenig Spiele. */
    function quote(s, sp, min) {
        const m = (min == null) ? MIN_SPIELE : min;
        if (!(sp > 0) || sp < m) return null;
        return s / sp * 100;
    }
    function zWert(s1, n1, s2, n2) {
        if (!(n1 > 0) || !(n2 > 0)) return 0;
        const p = (s1 + s2) / (n1 + n2);
        const se = Math.sqrt(p * (1 - p) * (1 / n1 + 1 / n2));
        return se ? (s1 / n1 - s2 / n2) / se : 0;
    }

    /* Die Zeilen der Verteilung: je Kopienzahl Listen, Anteil, WR und die
     * Färbung gegen den Rest des Decks. Eintrag 'v' = [[kopien, listen,
     * siege, spiele], …]. Kopienzahlen mit null Listen kommen nicht vor. */
    function zeilen(eintrag, deck) {
        const n = deck.n;
        return (eintrag.v || []).map(([k, l, s, sp]) => {
            const restS = deck.s - s, restSp = deck.sp - sp;
            const wr = quote(s, sp);
            let ton = 0;
            /* Gefärbt wird nur die seltenere Wahl (unter 50 % der Listen) —
               sonst wäre bei zwei Kopienzahlen die häufige automatisch das
               Spiegelbild der seltenen. */
            if (wr != null && restSp >= MIN_SPIELE && n && l / n < 0.5) {
                const z = zWert(s, sp, restS, restSp);
                ton = z >= MIN_Z_ZEILE ? 1 : (z <= -MIN_Z_ZEILE ? -1 : 0);
            }
            return { kopien: k, listen: l, anteil: n ? l / n * 100 : 0, wr, spiele: sp, ton };
        }).filter(z => z.listen > 0);
    }

    /* Paare in „mit“ (φ > 0) und „statt“ (φ < 0), je höchstens drei. */
    function paareTeilen(eintrag) {
        const p = eintrag.p || [];
        return {
            mit: p.filter(x => x[1] > 0).slice(0, 3),
            statt: p.filter(x => x[1] < 0).slice(0, 3),
        };
    }

    /* FE-76 (Hausi 06.12.2026, 02:43): „die nur 1 Knospi gespielt haben,
     * gegen was haben sie das zweite getauscht — je Karte die WR". Eintrag
     * 't' = { modus, g: { '<kopien>': [[karte, delta, listen, siege, spiele], …] } }. */
    function tauschHtml(eintrag, lang) {
        const L = T(lang);
        const t = eintrag && eintrag.t;
        if (!t || !t.g) return '';
        const groesse = {};
        (eintrag.v || []).forEach(([k, l]) => { groesse[k] = l; });
        const ks = Object.keys(t.g).map(Number).sort((a, b) => (groesse[b] || 0) - (groesse[a] || 0) || a - b);
        if (!ks.length) return '';
        const bloecke = ks.map(k => {
            const n = groesse[k] || 0;
            const kopf = fuell(k < t.modus ? L.tauschWeniger : L.tauschMehr,
                { k, m: t.modus, n: tausend(n, lang), l: n === 1 ? L.liste : L.listen });
            const zeilen = t.g[String(k)].map(([x, , l, s, sp]) => {
                const wr = quote(s, sp);
                return `<div class="kk-paar"><b>${esc(x)}</b><span class="kk-r">${esc(fuell(L.tauschZeile,
                    { n: tausend(l, lang), l: l === 1 ? L.liste : L.listen }))} · ${wr == null ? '–' : prozent(wr, lang)}<span class="kk-spiele">${tausend(sp, lang)} ${esc(L.spiele)}${wr == null ? ', ' + esc(L.zuWenig) : ''}</span></span></div>`;
            }).join('');
            return `<div class="kk-abschnitt">${esc(kopf)}</div>${zeilen}`;
        }).join('');
        return bloecke + `<p class="kk-fuss">${esc(fuell(L.tauschFuss, { m: t.modus }))}</p>`;
    }

    function fensterHtml(deck, eintrag, karte, arch, lang, format) {
        const L = T(lang);
        const kopf = `<h3 class="kk-titel">${esc(karte)} <span class="kk-titel-deck">· ${esc(L.in)} ${esc(arch)}</span></h3>`;
        if (!deck) return kopf + `<p class="kk-leer">${esc(L.ohneDaten)}</p>`;
        const deckWr = quote(deck.s, deck.sp, 1);
        const sub = `<div class="kk-sub">${tausend(deck.n, lang)} ${esc(L.listen)}${deckWr != null
            ? ` · ${esc(L.deckWr)} ${prozent(deckWr, lang)} (${tausend(deck.sp, lang)} ${esc(L.spiele)})` : ''}</div>`;
        if (!eintrag) return kopf + sub + `<p class="kk-leer">${esc(L.ohneKarte)}</p>`;
        const reihen = zeilen(eintrag, deck).map(z => {
            const wrZelle = z.wr == null
                ? `–<span class="kk-spiele">${tausend(z.spiele, lang)} ${esc(L.spiele)}, ${esc(L.zuWenig)}</span>`
                : `<span class="kk-wr${z.ton > 0 ? ' kk-gut' : z.ton < 0 ? ' kk-schlecht' : ''}">${prozent(z.wr, lang)}</span><span class="kk-spiele">${tausend(z.spiele, lang)} ${esc(L.spiele)}</span>`;
            return `<tr><td class="kk-kopien">${z.kopien}×</td>
                <td class="kk-balken-zelle"><span class="kk-balken"><span style="width:${Math.max(0.5, z.anteil).toFixed(1)}%"></span></span></td>
                <td class="kk-r">${prozent(z.anteil, lang)}<span class="kk-spiele">${tausend(z.listen, lang)} ${esc(z.listen === 1 ? L.liste : L.listen)}</span></td>
                <td class="kk-r">${wrZelle}</td></tr>`;
        }).join('');
        const tabelle = `<table class="kk-tabelle"><thead><tr><th>${esc(L.kopien)}</th><th></th><th class="kk-r">${esc(L.anteil)}</th><th class="kk-r">${esc(L.wr)}</th></tr></thead><tbody>${reihen}</tbody></table>`;
        const { mit, statt } = paareTeilen(eintrag);
        const paar = (x) => {
            const art = x[1] >= 0.95 ? L.immer : (x[1] > 0 ? L.oft : L.selten);
            return `<div class="kk-paar"><b>${esc(x[0])}</b><span class="${x[1] > 0 ? 'kk-pos' : 'kk-neg'}">${esc(art)}</span></div>`;
        };
        const paare = (mit.length || statt.length)
            ? (mit.length ? `<div class="kk-abschnitt">${esc(L.mit)}</div>${mit.map(paar).join('')}` : '')
              + (statt.length ? `<div class="kk-abschnitt">${esc(L.statt)}</div>${statt.map(paar).join('')}` : '')
            : `<div class="kk-abschnitt">${esc(L.mit)} / ${esc(L.statt)}</div><div class="kk-paar"><span>${esc(L.keine)}</span></div>`;
        return kopf + sub + tabelle + tauschHtml(eintrag, lang) + paare
            + `<p class="kk-fuss">${esc(fuell(L.fuss, { n: MIN_SPIELE }))}</p>`
            + `<p class="kk-fuss">${esc(fuell(L.basis, { f: format || '—' }))}</p>`;
    }

    /* Rahmen einer Karte: 'gut', 'schlecht' oder '' — die Regel steht im
     * Bauskript; hier nur ihr Ergebnis plus der Abstand für die Marke. */
    function rahmen(eintrag) {
        if (!eintrag || !eintrag.r) return null;
        const m = quote(eintrag.m[0], eintrag.m[1], 1);
        const o = quote(eintrag.o[0], eintrag.o[1], 1);
        if (m == null || o == null) return null;
        return { art: eintrag.r > 0 ? 'gut' : 'schlecht', abstand: m - o, mit: m, ohne: o };
    }

    /* Kartennamen aus einem Deck-Objekt ({"Budew (PRE 4)": 2, …}). */
    function deckNamen(deck) {
        const s = new Set();
        Object.keys(deck || {}).forEach(k => {
            if (!(Number(deck[k]) > 0)) return;
            s.add(String(k).replace(/\s*\([A-Z0-9-]+\s+[A-Za-z0-9-]+\)\s*$/, '').trim());
        });
        return [...s].filter(Boolean);
    }

    /* Wie viele Listen spielen ALLE genannten Karten? Kurzform siehe
     * scripts/build_karten_korrelation.py (listen_kurzform). */
    function kombiZaehlen(kurz, namen) {
        if (!kurz || !Array.isArray(kurz.l)) return null;
        const immer = new Set(kurz.immer || []);
        const idx = new Map((kurz.karten || []).map((k, i) => [k, i]));
        const noetig = [];
        for (const n of namen) {
            if (immer.has(n)) continue;
            if (!idx.has(n)) return { treffer: 0, n: kurz.l.length, s: 0, sp: 0 };
            noetig.push(String(idx.get(n)));
        }
        let treffer = 0, s = 0, sp = 0;
        kurz.l.forEach(([ls, lsp, ids]) => {
            const set = new Set(String(ids || '').split('.'));
            if (noetig.every(i => set.has(i))) { treffer++; s += ls; sp += lsp; }
        });
        return { treffer, n: kurz.l.length, s, sp };
    }

    /* ── DOM ─────────────────────────────────────────────────────── */
    function overlay() {
        let ov = document.getElementById('kkOverlay');
        if (ov) return ov;
        ov = document.createElement('div');
        ov.id = 'kkOverlay';
        ov.className = 'kk-overlay';
        ov.hidden = true;
        document.body.appendChild(ov);
        ov.addEventListener('click', ev => {
            if (ev.target === ov || (ev.target.closest && ev.target.closest('.kk-zu'))) schliessen();
        });
        document.addEventListener('keydown', ev => {
            if (ev.key === 'Escape' && !ov.hidden) { ev.stopPropagation(); schliessen(); }
        }, true);
        return ov;
    }
    function zeigen(inhalt, titel) {
        const L = T(sprache());
        const ov = overlay();
        ov.innerHTML = `<div class="kk-karte" role="dialog" aria-modal="true" aria-label="${esc(titel)}">
            <button type="button" class="kk-zu" aria-label="${esc(L.zu)}">×</button>${inhalt}</div>`;
        ov.hidden = false;
        const zu = ov.querySelector('.kk-zu');
        if (zu) zu.focus();
        return ov;
    }
    function schliessen() {
        const ov = document.getElementById('kkOverlay');
        if (ov) { ov.hidden = true; ov.innerHTML = ''; }
    }

    function archetyp() {
        const a = String(window.currentMetaArchetype || '').trim();
        return a && a !== 'all' ? a : '';
    }
    function kartenIndex(deck) {
        const m = new Map();
        Object.keys((deck && deck.k) || {}).forEach(k => m.set(k.toLowerCase(), k));
        return m;
    }


    /* ── FE-77: dieselbe Rechnung wie scripts/build_karten_korrelation.py
     * (deck_auswerten / listen_kurzform), für die Listen einer VARIANTE
     * im Browser. Eingabe: [{ karten: {Name: Kopien}, s, sp }]
     * (DeckVariante.kurzListen). Regeln und Schwellen wie im Skript; die
     * Werte stehen im Kopf der Datei (_meta.regel_*), hier als Rückfall. */
    const R = {
        RAHMEN_MAX_ANTEIL: 90, RAHMEN_MIN_SPIELE: 300, RAHMEN_MIN_Z: 2,
        PAAR_MIN_PHI: 0.3, PAAR_ANTEIL: [8, 92], PAARE_JE_KARTE: 6,
        MIN_LISTEN_KARTE: 2,
        TAUSCH_MIN_GRUPPE: 10, TAUSCH_MIN_LISTEN: 5, TAUSCH_MIN_DELTA: 0.1, TAUSCH_JE_GRUPPE: 3,
    };
    const rund2 = (x) => Math.round(x * 100) / 100;
    function phiWert(n, n11, na, nb) {
        const den = Math.sqrt(na * (n - na) * nb * (n - nb));
        return den ? (n * n11 - na * nb) / den : 0;
    }
    function deckAusListen(liste) {
        const n = liste.length;
        const deck = { n, s: 0, sp: 0, k: {} };
        if (!n) return deck;
        liste.forEach(d => { deck.s += d.s; deck.sp += d.sp; });
        const zaehl = {};
        liste.forEach(d => Object.keys(d.karten).forEach(k => { zaehl[k] = (zaehl[k] || 0) + 1; }));
        Object.keys(zaehl).forEach(name => {
            if (zaehl[name] < R.MIN_LISTEN_KARTE) return;
            const vert = {};
            liste.forEach(d => {
                const k = d.karten[name] || 0;
                const v = vert[k] || (vert[k] = [k, 0, 0, 0]);
                v[1]++; v[2] += d.s; v[3] += d.sp;
            });
            let sm = 0, spm = 0;
            Object.keys(vert).forEach(k => { if (Number(k) > 0) { sm += vert[k][2]; spm += vert[k][3]; } });
            const o = vert[0] || [0, 0, 0, 0];
            const anteil = zaehl[name] / n * 100;
            let r = 0;
            if (anteil < R.RAHMEN_MAX_ANTEIL && spm >= R.RAHMEN_MIN_SPIELE && o[3] > 0) {
                const z = zWert(sm, spm, o[2], o[3]);
                r = z >= R.RAHMEN_MIN_Z ? 1 : (z <= -R.RAHMEN_MIN_Z ? -1 : 0);
            }
            deck.k[name] = {
                v: Object.keys(vert).map(Number).sort((a, b) => a - b).map(k => vert[k]),
                m: [sm, spm], o: [o[2], o[3]], r,
            };
        });
        // Tauschkarten
        Object.keys(deck.k).forEach(name => {
            const gruppen = {};
            liste.forEach(d => { const k = d.karten[name] || 0; (gruppen[k] || (gruppen[k] = [])).push(d); });
            const ks = Object.keys(gruppen).map(Number);
            if (ks.length < 2) return;
            const modus = ks.sort((a, b) => (gruppen[b].length - gruppen[a].length) || (a - b))[0];
            const M = gruppen[modus];
            const tausch = {};
            ks.forEach(k => {
                const G = gruppen[k];
                if (k === modus || G.length < R.TAUSCH_MIN_GRUPPE) return;
                const weniger = k < modus;
                const andere = new Set();
                G.concat(M).forEach(d => Object.keys(d.karten).forEach(x => { if (x !== name) andere.add(x); }));
                const res = [];
                andere.forEach(x => {
                    const ak = G.reduce((a, d) => a + (d.karten[x] || 0), 0) / G.length;
                    const am = M.reduce((a, d) => a + (d.karten[x] || 0), 0) / M.length;
                    const delta = weniger ? ak - am : am - ak;
                    if (delta < R.TAUSCH_MIN_DELTA) return;
                    const ueblich = Math.round(am);
                    const betr = G.filter(d => weniger ? (d.karten[x] || 0) > ueblich : (d.karten[x] || 0) < ueblich);
                    if (betr.length < R.TAUSCH_MIN_LISTEN) return;
                    res.push([x, rund2(delta), betr.length, betr.reduce((a, d) => a + d.s, 0), betr.reduce((a, d) => a + d.sp, 0)]);
                });
                res.sort((a, b) => (b[2] - a[2]) || (b[1] - a[1]) || (a[0] < b[0] ? -1 : a[0] > b[0] ? 1 : 0));
                if (res.length) tausch[String(k)] = res.slice(0, R.TAUSCH_JE_GRUPPE);
            });
            if (Object.keys(tausch).length) deck.k[name].t = { modus, g: tausch };
        });
        // Paare
        const sit = Object.keys(zaehl).filter(k => {
            const p = zaehl[k] / n * 100; return p >= R.PAAR_ANTEIL[0] && p <= R.PAAR_ANTEIL[1];
        }).sort();
        const paare = {};
        for (let i = 0; i < sit.length; i++) {
            for (let j = i + 1; j < sit.length; j++) {
                const a = sit[i], b = sit[j];
                let n11 = 0;
                liste.forEach(d => { if (d.karten[a] && d.karten[b]) n11++; });
                const f = phiWert(n, n11, zaehl[a], zaehl[b]);
                if (Math.abs(f) >= R.PAAR_MIN_PHI) {
                    (paare[a] || (paare[a] = [])).push([b, rund2(f), n11]);
                    (paare[b] || (paare[b] = [])).push([a, rund2(f), n11]);
                }
            }
        }
        Object.keys(paare).forEach(name => {
            if (!deck.k[name]) return;
            deck.k[name].p = paare[name].sort((x, y) => Math.abs(y[1]) - Math.abs(x[1])).slice(0, R.PAARE_JE_KARTE);
        });
        return deck;
    }
    function kurzformAusListen(liste) {
        const n = liste.length;
        const zaehl = {};
        liste.forEach(d => Object.keys(d.karten).forEach(k => { zaehl[k] = (zaehl[k] || 0) + 1; }));
        const immer = Object.keys(zaehl).filter(k => zaehl[k] === n).sort();
        const rest = Object.keys(zaehl).filter(k => zaehl[k] < n).sort();
        const idx = new Map(rest.map((k, i) => [k, i]));
        return { immer, karten: rest, l: liste.map(d => [d.s, d.sp, Object.keys(d.karten).filter(k => idx.has(k)).map(k => idx.get(k)).sort((a, b) => a - b).join('.')]) };
    }
    /* Unter aktiver Variante: Deck und Kurzform aus deren Listen. */
    function variantenDeck(arch) {
        const V = window.DeckVariante;
        if (!V || !V.aktiv(arch)) return null;
        return deckAusListen(V.kurzListen(V.listenDerVariante(arch)));
    }
    function variantenKurz(arch) {
        const V = window.DeckVariante;
        if (!V || !V.aktiv(arch)) return null;
        return kurzformAusListen(V.kurzListen(V.listenDerVariante(arch)));
    }

    function fensterOeffnen(karteKlein, arch) {
        const lang = sprache();
        zeigen(`<p class="kk-leer">${esc(T(lang).laedt)}</p>`, karteKlein);
        return laden().then(agg => {
            const deck = variantenDeck(arch) || (agg.decks || {})[arch] || null;
            const name = deck ? (kartenIndex(deck).get(karteKlein) || karteKlein) : karteKlein;
            const eintrag = deck ? deck.k[name] : null;
            const ov = document.getElementById('kkOverlay');
            if (!ov || ov.hidden) return;
            zeigen(fensterHtml(deck, eintrag, anzeigeName(name, karteKlein), arch, lang, agg._meta && agg._meta.format), name);
        });
    }
    function anzeigeName(name, klein) {
        if (name !== klein) return name;
        const el = document.querySelector(`#currentMetaDeckGrid .city-league-card-item[data-card-name="${CSS && CSS.escape ? CSS.escape(klein) : klein}"] .city-league-card-title-mobile`);
        return el ? el.textContent.trim() : klein;
    }

    /* Rahmen, Marke und antippbares Band für ein gerendertes Raster. */
    function markiere(grid, arch) {
        if (!grid || !arch) return Promise.resolve(0);
        return laden().then(agg => {
            const deck = variantenDeck(arch) || (agg.decks || {})[arch];
            const L = T(sprache());
            const idx = deck ? kartenIndex(deck) : new Map();
            let zahl = 0;
            grid.querySelectorAll('.city-league-card-item').forEach(item => {
                const band = item.querySelector('.city-league-card-info-text');
                if (band && !band.hasAttribute('data-kk')) {
                    band.setAttribute('data-kk', '1');
                    band.setAttribute('role', 'button');
                    band.setAttribute('tabindex', '0');
                    /* css/tippziele.css zieht am Telefon jedes [role=button]
                       auf 44 px — das Band ist 17 px hoch und lag dann
                       zweizeilig (Hausi 06.12.2026, 01:32). data-klein ist
                       die vorgesehene Ausnahme dort. */
                    band.setAttribute('data-klein', '');
                }
                item.classList.remove('kk-rahmen-gut', 'kk-rahmen-schlecht');
                const alt = item.querySelector('.kk-marke');
                if (alt) alt.remove();
                const name = idx.get(String(item.getAttribute('data-card-name') || ''));
                const r = name ? rahmen(deck.k[name]) : null;
                if (!r) return;
                zahl++;
                item.classList.add('kk-rahmen-' + r.art);
                const lang = sprache();
                const titel = fuell(r.art === 'gut' ? L.rahmenGut : L.rahmenSchlecht,
                    { m: prozent(r.mit, lang), o: prozent(r.ohne, lang) });
                const marke = document.createElement('div');
                marke.className = 'kk-marke kk-marke-' + r.art;
                marke.title = titel;
                marke.textContent = (r.abstand > 0 ? '+' : '−') + zahl1(Math.abs(r.abstand), lang);
                const box = item.querySelector('.city-league-card-image-container') || item;
                box.appendChild(marke);
            });
            const leg = grid.querySelector('.karten-knopf-legende');
            if (leg) {
                let z = leg.querySelector('.kk-legende');
                if (zahl && !z) {
                    z = document.createElement('span');
                    z.className = 'kk-legende';
                    z.textContent = ' · ' + L.legende;
                    leg.appendChild(z);
                } else if (!zahl && z) z.remove();
            }
            return zahl;
        });
    }
    function zahl1(x, lang) { return zahl(x, 1, lang); }

    /* ── Kombi prüfen ───────────────────────────────────────────── */
    let _kombiWahl = new Set();
    function kombiOeffnen() {
        const lang = sprache();
        const L = T(lang);
        const arch = archetyp();
        const namen = deckNamen(window.currentMetaDeck);
        const kopf = `<h3 class="kk-titel">${esc(L.kombiTitel)}${arch ? ` <span class="kk-titel-deck">· ${esc(L.in)} ${esc(arch)}</span>` : ''}</h3>`;
        if (!arch) return zeigen(kopf + `<p class="kk-leer">${esc(L.kombiKeinDeck)}</p>`, L.kombiTitel);
        if (!namen.length) return zeigen(kopf + `<p class="kk-leer">${esc(L.kombiLeerDeck)}</p>`, L.kombiTitel);
        _kombiWahl = new Set();
        zeigen(kopf + `<p class="kk-leer">${esc(L.laedt)}</p>`, L.kombiTitel);
        return listenLaden().then(j => {
            const kurz = variantenKurz(arch) || (j.decks || {})[arch] || null;
            const ov = document.getElementById('kkOverlay');
            if (!ov || ov.hidden) return;
            if (!kurz) return zeigen(kopf + `<p class="kk-leer">${esc(L.ohneDaten)}</p>`, L.kombiTitel);
            const chips = namen.sort((a, b) => a.localeCompare(b)).map(n =>
                `<button type="button" class="kk-chip" data-kk-kombi="${esc(n)}" aria-pressed="false">${esc(n)}</button>`).join('');
            zeigen(kopf + `<div class="kk-sub">${esc(fuell(L.kombiSub, { n: KOMBI_MAX }))}</div>
                <div class="kk-chips">${chips}</div><div class="kk-ergebnis" aria-live="polite">${esc(L.kombiWaehle)}</div>`, L.kombiTitel);
            const ov2 = document.getElementById('kkOverlay');
            ov2.querySelectorAll('[data-kk-kombi]').forEach(b => b.addEventListener('click', () => {
                const n = b.getAttribute('data-kk-kombi');
                if (_kombiWahl.has(n)) _kombiWahl.delete(n);
                else if (_kombiWahl.size < KOMBI_MAX) _kombiWahl.add(n);
                ov2.querySelectorAll('[data-kk-kombi]').forEach(x => {
                    const an = _kombiWahl.has(x.getAttribute('data-kk-kombi'));
                    x.classList.toggle('kk-chip-an', an);
                    x.textContent = (an ? '✓ ' : '') + x.getAttribute('data-kk-kombi');
                    x.setAttribute('aria-pressed', an ? 'true' : 'false');
                });
                ov2.querySelector('.kk-ergebnis').innerHTML = kombiErgebnisHtml(kurz, [..._kombiWahl], lang);
            }));
        });
    }
    function kombiErgebnisHtml(kurz, namen, lang) {
        const L = T(lang);
        if (namen.length < 2) return esc(L.kombiWaehle);
        const e = kombiZaehlen(kurz, namen);
        if (!e) return esc(L.ohneDaten);
        const fremd = namen.filter(n => !(kurz.immer || []).includes(n) && !(kurz.karten || []).includes(n));
        const auswahl = `<div class="kk-auswahl">${namen.map(esc).join(' + ')}</div>`;
        const groß = auswahl + `<div class="kk-gross${e.treffer ? '' : ' kk-neg'}">${esc(fuell(L.kombiVon, { t: tausend(e.treffer, lang), n: tausend(e.n, lang) }))}</div>`;
        if (!e.treffer) {
            return groß + `<div>${esc(L.kombiNie)}</div>`
                + (fremd.length ? `<div class="kk-fuss">${fremd.map(esc).join(', ')}: ${esc(L.kombiNichtInListen)}</div>` : '');
        }
        const wr = quote(e.s, e.sp);
        return groß + `<div>${esc(fuell(L.kombiZusammen, { p: prozent(e.treffer / e.n * 100, lang) }))}${wr != null
            ? ` · ${esc(L.wr)} ${prozent(wr, lang)} (${tausend(e.sp, lang)} ${esc(L.spiele)})`
            : ` · ${esc(L.wr)} – (${tausend(e.sp, lang)} ${esc(L.spiele)}, ${esc(L.zuWenig)})`}</div>`;
    }

    /* Tipp auf das Band einer Kachel in der Deck-Analyse. */
    document.addEventListener('click', ev => {
        const band = ev.target && ev.target.closest ? ev.target.closest('#currentMetaDeckGrid [data-kk]') : null;
        if (!band) return;
        const item = band.closest('.city-league-card-item');
        const arch = archetyp();
        if (!item || !arch) return;
        ev.preventDefault();
        ev.stopPropagation();
        fensterOeffnen(String(item.getAttribute('data-card-name') || ''), arch);
    }, true);
    document.addEventListener('keydown', ev => {
        if ((ev.key === 'Enter' || ev.key === ' ') && ev.target && ev.target.matches && ev.target.matches('[data-kk]')) {
            ev.preventDefault();
            ev.target.click();
        }
    });

    window.KartenKorrelation = {
        laden, listenLaden, markiere, fensterOeffnen, kombiOeffnen, schliessen,
        quote, zeilen, paareTeilen, tauschHtml, fensterHtml, deckAusListen, kurzformAusListen, rahmen, kombiZaehlen, kombiErgebnisHtml, deckNamen,
    };
})();
