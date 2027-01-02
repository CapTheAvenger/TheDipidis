/*
 * Der Binder zum Blättern (FE-158, FE-159; Entwurf Fassung 4 vom 01.01.2027): matter Ledereinband mit The-Dipidis-Logo und
 * Goldprägung, Stoffseiten, Preise unter der Karte; das Blatt biegt sich und folgt dem Finger (WebGL, ohne geht es auch).
 * Dieselbe Datei zeigt den eigenen Binder (js/binder.js) und den geteilten (binder.html): Gäste bekommen keine Aufrufe zum
 * Ändern mit. Karten: [{id, n Name, s Set, nr, v Fassung, c Anzahl, p Preis, e Element, b Bildadresse, cm Link, st Stempel}].
 */
(function () {
    'use strict';
    // Ohne Prototyp: „constructor“ aus einem fremden Link ist weder Element noch Farbe
    const E = Object.assign(Object.create(null), { Grass: ['Pflanze', 'Grass', '#4fa86a'], Fire: ['Feuer', 'Fire', '#d9583a'], Water: ['Wasser', 'Water', '#3f8fd2'], Lightning: ['Elektro', 'Lightning', '#e0b02e'],
        Psychic: ['Psycho', 'Psychic', '#a86bc4'], Fighting: ['Kampf', 'Fighting', '#b5703c'], Darkness: ['Finsternis', 'Darkness', '#56788a'], Metal: ['Metall', 'Metal', '#9aa4ad'],
        Dragon: ['Drache', 'Dragon', '#b59a3c'], Fairy: ['Fee', 'Fairy', '#d977a8'], Colorless: ['Farblos', 'Colorless', '#c9c1b4'], Trainer: ['Trainer', 'Trainer', '#7f8fc9'],
        Energy: ['Energie', 'Energy', '#cfae5c'], '': ['Weitere', 'Other', '#8a5a78'] });
    const REIHE = Object.keys(E);
    const FARBEN = Object.assign(Object.create(null), { Beere: ['#3a142c', 'Berry'], 'Tannengrün': ['#0f3324', 'Fir green'], Nachtblau: ['#131f45', 'Night blue'], Schwarz: ['#1b1a1d', 'Black'], Bordeaux: ['#4a0f1b', 'Bordeaux'], Petrol: ['#0b363f', 'Petrol'], Cognac: ['#5f3115', 'Cognac'] });
    const MAX_FACH = 6, NX = 44, NY = 10;
    const gr = (x, a, b) => Math.min(b, Math.max(a, x)), weich = (x) => x * x * (3 - 2 * x);
    const esc = (s) => String(s == null ? '' : s).replace(/[&<>"']/g, (c) => '&#' + c.charCodeAt(0) + ';');

    /** Fächer füllen. Gibt Seiten zurück, jede mit höchstens c×r Einträgen (Karte oder null). Ohne Zeichnen, darum prüfbar. */
    function seitenBauen(karten, S) {
        const n = S.c * S.r, seiten = [];
        const schneide = (l) => { for (let i = 0; i < l.length; i += n) seiten.push(l.slice(i, i + n)); };
        if (S.ordnung === 'hand') {
            const je = new Map(karten.map((k) => [k.id, k])), l = [];
            (S.plan || []).forEach((id) => { const k = id && je.get(id); l.push(k || null); if (k) je.delete(id); });
            while (l.length && !l[l.length - 1]) l.pop();
            je.forEach((k) => l.push(k));           // neu dazugekommen: hinten ins nächste freie Fach
            schneide(l);
        } else {
            let st = [];
            REIHE.forEach((e) => {
                let l = karten.filter((k) => (E[k.e] ? k.e : '') === e).sort((a, b) => (b.p ?? -1) - (a.p ?? -1) || a.n.localeCompare(b.n) || String(a.id).localeCompare(String(b.id)));
                if (S.einzeln) l = l.flatMap((k) => Array(Math.max(1, k.c)).fill(k));
                if (S.neu) schneide(l); else st = st.concat(l);
            });
            schneide(st);
        }
        if (!seiten.length) seiten.push([]);
        return seiten;
    }
    /** Der aktuelle Aufbau als Plan von Hand: jede Seite auf ihre Fächer aufgefüllt, damit nichts verrutscht. */
    function planAus(seiten, n) {
        const gesehen = new Set();
        const l = seiten.flatMap((s) => Array.from({ length: n }, (_, i) => (s[i] && !gesehen.has(s[i].id) ? (gesehen.add(s[i].id), s[i].id) : null)));
        while (l.length && !l[l.length - 1]) l.pop();
        return l;
    }
    /** Zwei Fächer tauschen; ein leeres Ziel nimmt die Karte auf. */
    function tausche(plan, von, nach) {
        const l = plan.slice();
        while (l.length <= Math.max(von, nach)) l.push(null);
        const x = l[von]; l[von] = l[nach]; l[nach] = x;
        while (l.length && !l[l.length - 1]) l.pop();
        return l;
    }
    /** Nur was wir kennen, in Grenzen; ein geteilter Binder kann von jedem geschrieben sein. */
    function einstellung(b) {
        const z = (x, v) => gr(Math.round(+x) || v, 1, MAX_FACH);
        return { c: z(b.c, 3), r: z(b.r, 3), einzeln: !!b.einzeln, neu: b.neu !== false, preise: b.preise !== false,
            farbe: FARBEN[b.farbe] || /^#[0-9a-f]{6}$/i.test(b.farbe || '') ? b.farbe : 'Beere', ordnung: b.ordnung === 'hand' ? 'hand' : 'auto', plan: Array.isArray(b.plan) ? b.plan.slice(0, 20000) : [] };
    }

    const API = { seitenBauen, planAus, tausche, einstellung, FARBEN, ELEMENTE: REIHE };
    if (typeof module === 'object' && module.exports) { module.exports = API; return; }

    const ICON = { zu: '<path d="M6 6l12 12M18 6 6 18"/>', lupe: '<circle cx="10.5" cy="10.5" r="6.5"/><path d="m15.5 15.5 5 5"/>', plus: '<path d="M12 5v14M5 12h14"/>',
        teilen: '<path d="M12 15V4M8 8l4-4 4 4M5 12v7h14v-7"/>', ein: '<rect x="4" y="3" width="6.5" height="8" rx="1.2"/><rect x="13.5" y="3" width="6.5" height="8" rx="1.2"/><rect x="4" y="13.5" width="6.5" height="8" rx="1.2"/><rect x="13.5" y="13.5" width="6.5" height="8" rx="1.2"/>',
        zur: '<path d="m14.5 5-7 7 7 7"/>', vor: '<path d="m9.5 5 7 7-7 7"/>' };
    const knopf = (id, text) => '<button type="button" class="bb-ic" data-bb="' + id + '" aria-label="' + esc(text) + '"><svg viewBox="0 0 24 24" aria-hidden="true">' + ICON[id] + '</svg></button>';
    const ladeBild = (u) => new Promise((ok) => { const i = new Image(); i.crossOrigin = 'anonymous'; const t = setTimeout(() => ok(null), 20000); i.onload = () => { clearTimeout(t); ok(i); }; i.onerror = () => { clearTimeout(t); ok(null); }; i.src = u; });
    const hex = (h) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16));

    /**
     * Binder öffnen. o = {wurzel, name, karten, binder (Einstellungen), gast, sprache, basis ('' oder '/'), auswahl [Index], stand,
     *   aendern(einstellung), hinzufuegen(), entfernen(id), teilen(), auswahlTeilen(indizes, text), schliessen()}.
     * Rückgabe {karten(neu), zu()}.
     */
    function oeffne(o) {
        const de = o.sprache !== 'en', L = (d, e) => (de ? d : e), basis = o.basis || '', gast = !!o.gast;
        const eur = (p) => (p == null ? L('offen', 'open') : (de ? p.toFixed(2).replace('.', ',') + ' €' : '€' + p.toFixed(2)));
        const eName = (e) => (E[e] || E[''])[de ? 0 : 1], eFarbe = (e) => (E[e] || E[''])[2];
        let K = o.karten.map((k, i) => Object.assign({}, k, { i })), S = einstellung(o.binder || {}), ton = true;
        try { ton = localStorage.getItem('binder-ton') !== 'aus'; } catch (_) { /* ohne Speicher */ }
        const ruhig = window.matchMedia('(prefers-reduced-motion:reduce)');
        const will = new Set((o.auswahl || []).filter((i) => K[i]));
        const W = document.createElement('div');
        W.className = 'bb'; W.setAttribute('role', 'dialog'); W.setAttribute('aria-modal', 'true'); W.setAttribute('aria-label', o.name);
        W.innerHTML = '<header class="bb-band"><div class="bb-reihe">' + (o.schliessen ? knopf('zu', L('Binder schließen', 'Close binder')) : '')
            + '<div class="bb-titel"><h1></h1><p aria-live="polite"></p></div><input class="bb-suche" type="search" placeholder="' + L('Karte suchen', 'Find a card') + '" aria-label="' + L('Karte suchen', 'Find a card') + '" hidden>'
            + knopf('lupe', L('Suche', 'Search')) + (gast ? '' : knopf('plus', L('Karten hinzufügen', 'Add cards')) + knopf('teilen', L('Binder teilen', 'Share binder'))) + knopf('ein', L('Binder einstellen', 'Binder settings')) + '</div></header>'
            + '<main class="bb-tisch"><div class="bb-huelle"></div><div class="bb-huelle"></div><canvas class="bb-gl"></canvas><div class="bb-tasten"></div></main>'
            + '<div class="bb-hinweis" hidden><span></span><button type="button" class="bb-zart" data-bb="abbruch">' + L('Abbrechen', 'Cancel') + '</button></div>'
            + '<footer class="bb-band"><div class="bb-reihe">' + knopf('zur', L('Zurückblättern', 'Previous page')) + '<div class="bb-weg"></div><button type="button" class="bb-wahl" hidden></button>' + knopf('vor', L('Weiterblättern', 'Next page')) + '</div></footer><dialog class="bb-d"></dialog>';
        o.wurzel.appendChild(W);
        const $ = (s) => W.querySelector(s), bb = (n) => $('[data-bb="' + n + '"]');
        const T = $('.bb-tisch'), cv = $('.bb-gl'), d = $('.bb-d'), suche = $('.bb-suche'), titel = $('.bb-titel'), weg = $('.bb-weg'), hL = W.querySelectorAll('.bb-huelle')[0], hR = W.querySelectorAll('.bb-huelle')[1];

        let tx = {}, ort = {}, seiten = [], F = [], pos = 0, zwei = false, M = {}, dreht = null, treffer = null, tn = 0, zieh = null, geschlossen = false;
        const sichere = () => { if (o.aendern) o.aendern(JSON.parse(JSON.stringify(S))); };

        /* ---------- Bilder: nur die Seiten, die man gerade braucht ---------- */
        const bild = new Map(), stempelBild = new Map();
        const klein = (u) => (/^(data:|blob:)/.test(u) || u.startsWith(location.origin) || !/^https?:/.test(u) ? u : 'https://images.weserv.nl/?url=' + encodeURIComponent(u) + '&w=' + (Math.ceil(M.k * M.q / 120) * 120) + '&output=webp');
        function holeBilder(f) {
            const l = Array.isArray(F[f]) ? F[f].filter((k) => k && k.b && !bild.has(k.b)) : [];
            if (!l.length) return;
            const neu = [...new Set(l.map((k) => k.b))];
            neu.forEach((b) => bild.set(b, null));
            Promise.all(neu.map(async (b) => { bild.set(b, await ladeBild(klein(b)) || false); })).then(() => {
                // Inzwischen können die Fächer anders liegen: jede Seite neu malen, auf der eins dieser Bilder steht
                const fertig = () => { if (geschlossen) return; if (dreht) { setTimeout(fertig, 120); return; } const da = new Set(neu); F.forEach((s, i) => { if (Array.isArray(s) && s.some((k) => k && da.has(k.b))) wirf(i); }); bild1(); };
                fertig();
            });
            while (bild.size > 260) bild.delete(bild.keys().next().value);
        }

        /* ---------- Leder und Futter liegen grau vor und werden eingefärbt; sehr helle Farben dämpfen, damit das Gold lesbar bleibt ---------- */
        function faerbe() {
            let c = hex(FARBEN[S.farbe] ? FARBEN[S.farbe][0] : S.farbe); const m = Math.max(...c); if (m > 125) c = c.map((v) => v * 125 / m);
            for (const [t, f] of [['leder', 1], ['futter', .8]]) {
                const k = document.createElement('canvas'), g = k.getContext('2d'); k.width = k.height = 512;
                if (tx[t + '0']) g.drawImage(tx[t + '0'], 0, 0, 512, 512); else { g.fillStyle = '#bbb'; g.fillRect(0, 0, 512, 512); }
                g.globalCompositeOperation = 'multiply'; g.fillStyle = `rgb(${c.map((v) => Math.min(255, v * f * 1.34)).join(',')})`; g.fillRect(0, 0, 512, 512); tx[t] = k;
            }
            W.style.setProperty('--leder', `url(${tx.leder.toDataURL('image/jpeg', .85)})`);
        }
        function teile() {
            const n = S.c * S.r;
            seiten = seitenBauen(K, S); ort = {};
            // Von Hand sortiert gehört hinten eine freie Seite dazu, sonst ließe sich nichts dorthin legen
            if (!gast && S.ordnung === 'hand' && seiten[seiten.length - 1].length) seiten.push([]);
            seiten.forEach((s, a) => s.forEach((k, b) => { if (k) ort[k.i] ??= [a + 1, b + 1]; }));
            F = ['deckel', 'inhalt', ...seiten, ...(seiten.length % 2 ? [[]] : []), 'futter', 'ruecken']; F.leer = [];
        }
        function mass() {
            const aw = T.clientWidth, ah = T.clientHeight; zwei = aw >= 760; const rand = 18, g = 8, cap = S.preise ? 21 : 0, W0 = (aw - (zwei ? 70 : 34)) / (zwei ? 2 : 1), H0 = ah - 46;
            const k = Math.max(28, Math.min((W0 - 2 * rand - (S.c - 1) * g) / S.c, ((H0 - 2 * rand - (S.r - 1) * g) / S.r - cap) * 63 / 88, 230)), kh = k * 88 / 63;
            const w = Math.round(2 * rand + S.c * k + (S.c - 1) * g), h = Math.round(2 * rand + S.r * (kh + cap) + (S.r - 1) * g);
            M = { aw, ah, w, h, k, kh, g, cap, rand, sx: zwei ? aw / 2 : (aw - w) / 2, y: (ah - h) / 2 - 4, dpr: Math.min(devicePixelRatio || 1, 3) }; M.q = Math.min(M.dpr * (M.dpr < 2 ? 1.5 : 1), 2040 / Math.max(w, h));
        }
        const fach = (b) => [M.rand + (b % S.c) * (M.k + M.g), M.rand + Math.floor(b / S.c) * (M.kh + M.cap + M.g)];

        /* ---------- Eine Seite malen ---------- */
        const lw = document.createElement('canvas'), x = lw.getContext('2d');
        const rr = (a, b, c, e, r) => { x.beginPath(); x.roundRect(a, b, c, e, r); };
        function gold(h0, h1) { const g = x.createLinearGradient(0, h0, M.w, h1); [[0, '#a47c3c'], [.25, '#f0d9a2'], [.45, '#c79c55'], [.65, '#f7e6b8'], [1, '#9c7434']].forEach((a) => g.addColorStop(...a)); return g; }
        function praege(f, h0, h1) { x.save(); x.translate(0, -.8); f('#12050dcc'); x.translate(0, 1.7); f('#ffffff24'); x.translate(0, -.9); f(gold(h0, h1)); x.restore(); }
        function grund(t) { const p = tx[t] && x.createPattern(tx[t], 'repeat'); if (p) { p.setTransform(new DOMMatrix().scale(.5)); x.fillStyle = p; } else x.fillStyle = '#1a171a'; x.fillRect(0, 0, M.w, M.h); }
        function bluete(cx, cy, r, f) { x.strokeStyle = f; x.lineWidth = Math.max(1.2, r * .035); x.lineJoin = 'round'; for (let a = 0; a < 5; a++) { x.save(); x.translate(cx, cy); x.rotate(a * Math.PI * .4); x.beginPath(); x.moveTo(0, -r * .16); x.bezierCurveTo(-r * .5, -r * .36, -r * .42, -r * .92, -r * .1, -r); x.lineTo(0, -r * .86); x.lineTo(r * .1, -r); x.bezierCurveTo(r * .42, -r * .92, r * .5, -r * .36, 0, -r * .16); x.moveTo(0, -r * .22); x.lineTo(0, -r * .5); x.stroke(); x.restore(); } x.beginPath(); x.arc(cx, cy, r * .09, 0, 7); x.stroke(); }
        const passend = (text, breite, gross) => { let p = gross; for (; p > 9; p -= 1) { x.font = `400 ${p}px Marcellus,Georgia,serif`; if (x.measureText(text).width <= breite) break; } return p; };
        const inhalt = () => { const l = REIHE.filter((e) => K.some((k) => (E[k.e] ? k.e : '') === e)), h = Math.min(68, (M.h - 84) / Math.max(1, l.length)); return l.map((e, i) => [e, 70 + i * h, h]); };
        const vomElement = (e) => K.filter((k) => (E[k.e] ? k.e : '') === e && ort[k.i]);
        function male(f) {
            const s = F[f], li = zwei && f % 2, { w, h, k, kh } = M; lw.width = Math.round(w * M.q); lw.height = Math.round(h * M.q); x.setTransform(lw.width / w, 0, 0, lw.height / h, 0, 0); x.imageSmoothingQuality = 'high';
            x.save(); rr(0, 0, w, h, li ? [9, 0, 0, 9] : [zwei ? 0 : 4, 9, 9, zwei ? 0 : 4]); x.clip(); x.textBaseline = 'middle';
            if (s === 'deckel' || s === 'ruecken') {
                grund('leder'); let g = x.createRadialGradient(w * .35, h * .18, 0, w * .35, h * .18, h); g.addColorStop(0, '#ffffff26'); g.addColorStop(.5, '#0000'); g.addColorStop(1, '#0008'); x.fillStyle = g; x.fillRect(0, 0, w, h);
                g = x.createLinearGradient(li ? w : 0, 0, li ? w - 34 : 34, 0); [[0, '#0009'], [.55, '#0002'], [.72, '#0008'], [.8, '#ffffff18'], [1, '#0000']].forEach((a) => g.addColorStop(...a)); x.fillStyle = g; x.fillRect(0, 0, w, h);
                const m = w / 2 + (li ? -9 : 9), r = w * .15;
                if (s === 'deckel') {
                    praege((c) => { x.strokeStyle = c; x.lineWidth = 1; rr(44, 24, w - 68, h - 48, 3); x.stroke(); }, 0, h);
                    const Lo = tx.logo; if (Lo) { const bw = Math.min(w - 22, h * 1.15), bh = bw * Lo.height / Lo.width, by = h * .4 - bh / 2; x.save(); x.shadowColor = '#000c'; x.shadowBlur = w * .045 * M.q; x.shadowOffsetY = w * .014 * M.q; x.drawImage(Lo, gr(m - bw / 2, 12, w - bw - 4), by, bw, bh); x.restore(); }
                    praege((c) => { x.fillStyle = c; x.textAlign = 'center'; passend(o.name, w - 84, w * .115); x.fillText(o.name, m, h * .74); }, h * .66, h * .82);
                } else praege((c) => bluete(m, h * .5, r * .5, c), 0, h);
            } else if (s === 'inhalt' || s === 'futter') {
                grund('futter'); const p = li ? 22 : 30;
                if (s === 'inhalt') {
                    x.textAlign = 'left'; x.fillStyle = '#f4eef1'; x.font = '400 28px Marcellus,Georgia,serif'; x.fillText(L('Inhalt', 'Contents'), p, 42);
                    inhalt().forEach(([e, y, zh]) => {
                        const l = vomElement(e), st = Math.min(...l.map((q) => ort[q.i][0])), eng = zh < 50; x.fillStyle = eFarbe(e); x.beginPath(); x.arc(p + 5, y + zh * .44, 5, 0, 7); x.fill();
                        const gz = gr(zh * .31, 13, 21); x.textAlign = 'left'; x.fillStyle = '#f4eef1'; x.font = `400 ${gz}px Marcellus,Georgia,serif`; x.fillText(eName(e), p + 24, y + zh * (eng ? .44 : .31));
                        const zahl = l.reduce((a, q) => a + q.c, 0), wert = l.reduce((a, q) => a + q.c * (q.p || 0), 0);
                        if (!eng) { x.fillStyle = '#b9a5b0'; x.font = '400 14px Figtree,sans-serif'; x.fillText(`${zahl} ${zahl === 1 ? L('Karte', 'card') : L('Karten', 'cards')}` + (S.preise ? ', ' + eur(wert) : ''), p + 24, y + zh * .63); }
                        x.textAlign = 'right'; x.fillStyle = '#d9b878'; x.font = `400 ${gz}px Marcellus,Georgia,serif`; x.fillText(st, w - p, y + zh * .44); x.fillStyle = '#ffffff14'; x.fillRect(p, y + zh * .93, w - 2 * p, 1);
                    });
                }
            } else {
                grund('stoff');
                for (let b = 0; b < S.c * S.r; b++) {
                    const [a, y] = fach(b), c = s[b], r = k * .046;
                    rr(a - 2, y - 2, k + 4, kh + 4, r + 2); x.fillStyle = c ? '#0005' : '#0003'; x.fill(); x.lineWidth = .8; x.strokeStyle = '#0009'; x.stroke(); rr(a - 2, y - 1.2, k + 4, kh + 4, r + 2); x.strokeStyle = '#ffffff0d'; x.stroke(); if (!c) continue;
                    const aus = treffer && !treffer.has(c.i); x.globalAlpha = aus ? .16 : 1;
                    x.save(); x.shadowColor = '#000d'; x.shadowBlur = k * .09 * M.q; x.shadowOffsetY = k * .035 * M.q; rr(a, y, k, kh, r); x.fillStyle = '#211c20'; x.fill(); x.restore();
                    x.save(); rr(a, y, k, kh, r); x.clip(); const im = bild.get(c.b);
                    if (im) {
                        x.drawImage(im, a, y, k, kh);
                        const st = c.st && stempelBild.get(c.st.src); if (st) x.drawImage(st, a + c.st.x * k, y + c.st.y * kh, c.st.w * k, c.st.w * k * st.height / st.width);
                    } else { x.fillStyle = '#b9a5b0'; x.textAlign = 'center'; x.font = `500 ${gr(k * .12, 9, 15)}px Figtree,sans-serif`; zeilen(c.n, k - 10).forEach((z, i, l) => x.fillText(z, a + k / 2, y + kh / 2 + (i - (l.length - 1) / 2) * gr(k * .15, 11, 19))); }
                    const g = x.createLinearGradient(a, y, a + k * .5, y + kh); g.addColorStop(0, '#ffffff1c'); g.addColorStop(.35, '#ffffff00'); g.addColorStop(1, '#00000022'); x.fillStyle = g; x.fillRect(a, y, k, kh); x.restore();
                    rr(a + .3, y + .3, k - .6, kh - .6, r); x.strokeStyle = '#ffffff30'; x.lineWidth = .6; x.stroke();
                    if (will.has(c.i) || (treffer && treffer.has(c.i)) || (zieh && zieh.i === c.i)) { rr(a - 1.5, y - 1.5, k + 3, kh + 3, r + 1.5); x.strokeStyle = '#e3c182'; x.lineWidth = 2.4; x.stroke(); }
                    if (M.cap) { x.font = `500 ${gr(k * .16, 11, 14)}px Figtree,sans-serif`; x.textAlign = 'left'; x.fillStyle = c.p == null ? '#8d858c' : '#e9e2e6'; x.fillText(eur(c.p), a + 1, y + kh + 14); if (c.c > 1 && !(S.einzeln && S.ordnung === 'auto')) { x.textAlign = 'right'; x.fillStyle = '#d9b878'; x.fillText(c.c + '×', a + k - 1, y + kh + 14); } }
                    x.globalAlpha = 1;
                }
            }
            const g = x.createLinearGradient(li ? w : 0, 0, li ? w * .84 : w * .16, 0); g.addColorStop(0, s === 'deckel' || s === 'ruecken' ? '#0000' : '#000b'); g.addColorStop(.35, '#0003'); g.addColorStop(1, '#0000'); x.fillStyle = g; x.fillRect(0, 0, w, h); x.restore(); return lw;
        }
        function zeilen(text, breite) { const aus = []; let z = ''; String(text).split(' ').forEach((t) => { if (z && x.measureText(z + ' ' + t).width > breite) { aus.push(z); z = t; } else z = z ? z + ' ' + t : t; }); return aus.concat(z).slice(0, 4); }

        /* ---------- WebGL: zwei ruhende Seiten und ein Blatt, das sich biegt ---------- */
        let gl, P, U, buf, tex = new Map();
        function start() {
            tex = new Map(); gl = cv.getContext('webgl2', { antialias: true, alpha: true, premultipliedAlpha: true }); if (!gl) return;
            const sh = (t, s) => { const q = gl.createShader(t); gl.shaderSource(q, s); gl.compileShader(q); if (!gl.getShaderParameter(q, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(q)); return q; }; P = gl.createProgram();
            gl.attachShader(P, sh(gl.VERTEX_SHADER, `#version 300 es
in vec3 a;in vec3 b;uniform vec2 R,O;uniform float D,Y;out vec2 t;out float f,X;void main(){float s=D/(D-a.z);vec2 c=vec2(0.,Y);vec2 p=c+(a.xy-c)*s+O;gl_Position=vec4((p.x/R.x*2.-1.),1.-p.y/R.y*2.,-a.z/D*.5,1.);t=b.xy;f=b.z;X=a.x;}`));
            gl.attachShader(P, sh(gl.FRAGMENT_SHADER, `#version 300 es
precision highp float;in vec2 t;in float f,X;uniform sampler2D V,H;uniform float A,K,W;uniform int m;out vec4 o;void main(){vec4 c;
if(m==0){c=texture(V,t);float d=X>=0.?X-max(K,0.):min(K,0.)-X;float s=A*(1.-smoothstep(0.,W*.55,d));c.rgb*=1.-.72*s;}
else{bool v=gl_FrontFacing;c=v?texture(V,t):texture(H,vec2(1.-t.x,t.y));float n=abs(cos(f));c.rgb*=mix(.5,1.,pow(n,.7));float g=pow(max(0.,cos(f-.75)),36.)+pow(max(0.,cos(f-2.35)),36.);c.rgb+=vec3(1.,.95,.9)*g*.2*c.a;}o=c;}`));
            gl.bindAttribLocation(P, 0, 'a'); gl.bindAttribLocation(P, 1, 'b'); gl.linkProgram(P); gl.useProgram(P); U = {}; for (const n of ['R', 'O', 'D', 'Y', 'V', 'H', 'A', 'K', 'W', 'm']) U[n] = gl.getUniformLocation(P, n);
            buf = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, buf); gl.enableVertexAttribArray(0); gl.enableVertexAttribArray(1); gl.vertexAttribPointer(0, 3, gl.FLOAT, false, 24, 0); gl.vertexAttribPointer(1, 3, gl.FLOAT, false, 24, 12);
            gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA); gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, true); gl.uniform1i(U.V, 0); gl.uniform1i(U.H, 1);
        }
        function textur(f) {
            if (tex.has(f)) { const t = tex.get(f); tex.delete(f); tex.set(f, t); return t; }
            const t = gl.createTexture(); gl.activeTexture(gl.TEXTURE2); gl.bindTexture(gl.TEXTURE_2D, t); gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, male(f));
            for (const [a, b] of [[gl.TEXTURE_MIN_FILTER, gl.LINEAR], [gl.TEXTURE_MAG_FILTER, gl.LINEAR], [gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE]]) gl.texParameteri(gl.TEXTURE_2D, a, b);
            tex.set(f, t); if (tex.size > 9) { const [k, v] = tex.entries().next().value; gl.deleteTexture(v); tex.delete(k); } return t;
        }
        const wirf = (f) => { if (gl && tex.has(f)) { gl.deleteTexture(tex.get(f)); tex.delete(f); } };
        const vergiss = () => { if (gl) tex.forEach((t) => gl.deleteTexture(t)); tex.clear(); }, binde = (e, t) => { gl.activeTexture(gl.TEXTURE0 + e); gl.bindTexture(gl.TEXTURE_2D, t); };
        function flach(f, l) { if (f == null || F[f] === undefined) return; binde(0, textur(f)); const a = l ? -M.w : 0, b = l ? 0 : M.w, h = M.h; gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([a, 0, 0, 0, 0, 0, b, 0, 0, 1, 0, 0, a, h, 0, 0, 1, 0, b, h, 0, 1, 1, 0]), gl.STREAM_DRAW); gl.uniform1i(U.m, 0); gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4); }
        // Winkel je Streifen: die Außenkante eilt voraus, der Rücken folgt
        const phi = (p, u, v) => Math.PI * weich(gr(p * 1.6 - .6 * (1 - u) + (v - .35) * .16 * Math.sin(Math.PI * p) * (1 - p), 0, 1));
        function kante(p, v = .5) { let X = 0; for (let i = 0; i < NX; i++) X += Math.cos(phi(p, (i + .5) / NX, v)); return X / NX * M.w; }
        function blatt(vf, hf, p) {
            const g = []; for (let j = 0; j <= NY; j++) { let X = 0, Z = 0; const v = j / NY, r = [[0, 0, phi(p, 0, v)]]; for (let i = 0; i < NX; i++) { const f = phi(p, (i + .5) / NX, v); X += Math.cos(f) * M.w / NX; Z += Math.sin(f) * M.w / NX; r.push([X, Z, phi(p, (i + 1) / NX, v)]); } g.push(r); }
            const q = new Float32Array(NX * NY * 36); let n = 0; const s = (i, j) => { const [a, z, f] = g[j][i]; q.set([a, j / NY * M.h, z + .5, i / NX, j / NY, f], n); n += 6; };
            for (let j = 0; j < NY; j++) for (let i = 0; i < NX; i++) { s(i, j); s(i, j + 1); s(i + 1, j); s(i + 1, j); s(i, j + 1); s(i + 1, j + 1); }
            binde(1, textur(hf)); binde(0, textur(vf)); gl.bufferData(gl.ARRAY_BUFFER, q, gl.STREAM_DRAW); gl.uniform1i(U.m, 1); gl.enable(gl.DEPTH_TEST); gl.drawArrays(gl.TRIANGLES, 0, NX * NY * 6); gl.disable(gl.DEPTH_TEST);
        }
        const ende = () => (zwei ? F.length / 2 : F.length - 1), zuPos = (f) => (zwei ? Math.floor((f + 1) / 2) : f), versatz = (p) => (!zwei ? 0 : p === 0 ? -M.w / 2 : p === ende() ? M.w / 2 : 0);
        function bild1() {
            if (!M.w || geschlossen) return; const { aw, ah, dpr, w, h } = M, D = dreht, p = D ? (D.v ? D.p : 1 - D.p) : 0, a = D ? Math.min(pos, D.z) : pos, b = D ? Math.max(pos, D.z) : pos, ox = M.sx + (D ? versatz(a) + (versatz(b) - versatz(a)) * weich(p) : versatz(pos));
            const ch = ah + 180, Wp = Math.round(aw * dpr), H = Math.round(ch * dpr); if (cv.width !== Wp || cv.height !== H) { cv.width = Wp; cv.height = H; }
            const hu = (e, l, an) => Object.assign(e.style, { left: ox + (l ? -w - 5 : zwei ? 0 : -5) + 'px', top: M.y - 5 + 'px', width: w + (zwei ? 5 : 10) + 'px', height: h + 10 + 'px', opacity: an ? 1 : 0 });
            hu(hL, 1, zwei && (D ? a > 0 || p > .97 : pos > 0)); hu(hR, 0, zwei ? (D ? b < ende() || p < .03 : pos < ende()) : 1);
            if (!gl) { const c = cv.getContext('2d'); c.setTransform(dpr, 0, 0, dpr, 0, 90 * dpr); c.clearRect(0, -90, aw, ch); if (zwei && pos > 0) c.drawImage(male(2 * pos - 1), ox - w, M.y, w, h); const f = zwei ? 2 * pos : pos; if (F[f] !== undefined) c.drawImage(male(f), ox, M.y, w, h); return; }
            const Li = zwei && a > 0 ? 2 * a - 1 : null, R = zwei ? 2 * b : b, vf = zwei ? 2 * a : a, hf = zwei ? 2 * b - 1 : a ? 'leer' : F.length - 2; if (D) { textur(vf); textur(hf); }
            gl.viewport(0, 0, Wp, H); gl.clearColor(0, 0, 0, 0); gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT); gl.uniform2f(U.R, aw, ch); gl.uniform2f(U.O, ox, M.y + 90); gl.uniform1f(U.D, w * 5.5); gl.uniform1f(U.Y, h / 2); gl.uniform1f(U.W, w); gl.uniform1f(U.A, D ? Math.sin(Math.PI * p) ** .7 : 0); gl.uniform1f(U.K, D ? kante(p) : 0);
            flach(Li, 1); flach(R, 0); if (D) blatt(vf, hf, p);
        }

        /* ---------- Ruhezustand: Titel, Tasten, Leiste ---------- */
        const wo = (i) => { const t = ort[i]; if (!t) return ''; const [s, f] = t; return L(`Seite ${s}, Reihe ${Math.ceil(f / S.c)}, Fach ${(f - 1) % S.c + 1}`, `Page ${s}, row ${Math.ceil(f / S.c)}, slot ${(f - 1) % S.c + 1}`); };
        const sicht = () => (zwei ? [2 * pos - 1, 2 * pos] : [pos]).filter((f) => F[f] !== undefined);
        function zeige() {
            sicht().forEach(holeBilder); bild1(); const ox = M.sx + versatz(pos), sn = sicht().filter((f) => Array.isArray(F[f])), Ta = [], n = S.c * S.r;
            for (const f of sicht()) {
                const l = ox + (zwei && f % 2 ? -M.w : 0), s = F[f]; const kn = (a, y, w, h, at, t) => Ta.push(`<button type="button" ${at} aria-label="${esc(t)}" style="left:${l + a}px;top:${M.y + y}px;width:${w}px;height:${h}px"></button>`);
                if (s === 'deckel' || s === 'ruecken') kn(0, 0, M.w, M.h, 'class="bb-deck" data-auf', s === 'deckel' ? L('Binder öffnen', 'Open binder') : L('Zurückblättern', 'Previous page'));
                else if (s === 'inhalt') inhalt().forEach(([e, y, h]) => kn(12, y, M.w - 24, h - 4, `data-s="${Math.min(...vomElement(e).map((k) => ort[k.i][0])) + 1}"`, eName(e)));
                else if (Array.isArray(s)) for (let b = 0; b < n; b++) { const k = s[b], platz = (f - 2) * n + b, [a, y] = fach(b); if (zieh && f - 2 < seiten.length) kn(a, y, M.k, M.kh + M.cap, `class="bb-ziel" data-p="${platz}"`, L(`Hierhin, Fach ${b + 1}`, `Here, slot ${b + 1}`)); else if (k) kn(a, y, M.k, M.kh + M.cap, `data-i="${k.i}" data-platz="${platz}"`, `${k.n}, ${k.s} ${k.nr}${S.preise ? ', ' + eur(k.p) : ''}`); }
            }
            $('.bb-tasten').innerHTML = Ta.join('');
            const es = [...new Set(sn.flatMap((f) => F[f].filter(Boolean).map((k) => k.e)))], N = seiten.length; W.style.setProperty('--e', es.length ? eFarbe(es[0]) : '#8a5a78');
            const z = sn.map((f) => f - 1).filter((i) => i <= N), menge = K.reduce((s, k) => s + k.c, 0);
            titel.firstChild.textContent = es.length && es.length < 3 ? es.map(eName).join(L(' und ', ' and ')) : o.name;
            titel.lastChild.textContent = treffer ? trefferText() : z.length ? L(`Seite ${z.join(' und ')} von ${N}`, `Page ${z.join(' and ')} of ${N}`) : K.length ? L(`${menge} ${menge === 1 ? 'Karte' : 'Karten'}`, `${menge} ${menge === 1 ? 'card' : 'cards'}`) : L('Noch keine Karten', 'No cards yet');
            // Bis 20 Seiten ein Strich je Seite, darüber ein Regler: so viele Striche träfe niemand
            weg.innerHTML = N > 20 ? `<input type="range" min="1" max="${N}" value="${z[0] || 1}" aria-label="${L('Seite', 'Page')}">`
                : seiten.map((s, i) => `<button type="button" data-s="${i + 2}" style="--f:${eFarbe((s.find(Boolean) || {}).e)}"${z.includes(i + 1) ? ' class="bb-an"' : ''} aria-label="${L('Seite', 'Page')} ${i + 1}"></button>`).join('');
            bb('zur').disabled = pos === 0; bb('vor').disabled = pos === ende();
            setTimeout(() => { if (dreht || geschlossen) return; for (const p of [pos + 1, pos - 1]) for (const f of zwei ? [2 * p - 1, 2 * p] : [p]) if (F[f] !== undefined) { holeBilder(f); if (gl) textur(f); } if (gl && !zwei) textur(pos < 2 ? F.length - 2 : 'leer'); }, 60);
        }
        const beginne = (z) => { dreht = { z, v: z > pos, p: 0 }; $('.bb-tasten').innerHTML = ''; bild1(); };
        function lauf(ziel, ms, sanft) { return new Promise((ok) => { const D = dreht, a = D.p, t0 = performance.now(), dauer = ms * Math.max(.45, Math.abs(ziel - a)); const f = (t) => { if (geschlossen) return; const u = gr((t - t0) / dauer, 0, 1), e = sanft ? (u < .5 ? 4 * u * u * u : 1 - (2 - 2 * u) ** 3 / 2) : 1 - (1 - u) ** 3; D.p = a + (ziel - a) * e; if (u < 1) { bild1(); requestAnimationFrame(f); } else { if (ziel) pos = D.z; dreht = null; zeige(); ok(); } }; requestAnimationFrame(f); }); }
        function gehe(z) { z = gr(z, 0, ende()); if (z === pos || dreht) return Promise.resolve(); if (ruhig.matches || !gl) { pos = z; zeige(); return Promise.resolve(); } rascheln(); beginne(z); return lauf(1, 950, true); }
        let ak; function rascheln() { if (!ton) return; try { ak ??= new AudioContext(); ak.resume(); const Ta = .5, n = ak.sampleRate * Ta | 0, b = ak.createBuffer(1, n, ak.sampleRate), D = b.getChannelData(0); let l = 0; for (let i = 0; i < n; i++) { const t = i / n; l = .82 * l + .18 * (Math.random() * 2 - 1); D[i] = l * Math.sin(Math.PI * t) ** 2.4; } const s = ak.createBufferSource(), f = ak.createBiquadFilter(), g = ak.createGain(); s.buffer = b; f.type = 'bandpass'; f.Q.value = .5; f.frequency.setValueAtTime(700, ak.currentTime); f.frequency.linearRampToValueAtTime(2100, ak.currentTime + Ta); g.gain.value = .22; s.connect(f).connect(g).connect(ak.destination); s.start(); } catch (_) { /* ohne Ton */ } }

        /* ---------- Der Finger führt die Blattkante ---------- */
        let zug = null, sperre = 0;
        T.addEventListener('pointerdown', (e) => { if (!dreht && e.button === 0) zug = { x: e.clientX, y: e.clientY, id: e.pointerId, l: e.clientX, v: 0 }; });
        T.addEventListener('pointermove', (e) => {
            if (!zug || e.pointerId !== zug.id) return; const dx = e.clientX - zug.x;
            if (!zug.an) { if (Math.abs(dx) < 8 || Math.abs(dx) < Math.abs(e.clientY - zug.y)) return; const z = pos + (dx < 0 ? 1 : -1); if (z < 0 || z > ende()) { zug = null; return; } if (ruhig.matches || !gl) { zug = null; sperre = Date.now(); gehe(z); return; } zug.an = true; zug.r = dx < 0 ? -1 : 1; try { T.setPointerCapture(e.pointerId); } catch (_) { /* egal */ } beginne(z); }
            zug.v = .6 * zug.v + .4 * (e.clientX - zug.l) * zug.r; zug.l = e.clientX; const strecke = Math.max(0, dx * zug.r) * (zwei ? 1.5 : 1.55), ziel = dreht.v ? M.w - strecke : strecke - M.w; let a = 0, b = 1; for (let i = 0; i < 14; i++) { const m = (a + b) / 2; if (kante(m) > ziel) a = m; else b = m; } dreht.p = dreht.v ? a : 1 - a; zug.raf ||= requestAnimationFrame(() => { if (zug) zug.raf = 0; if (dreht) bild1(); });
        });
        const los = (e) => { if (!zug || e.pointerId !== zug.id) return; const z = zug; zug = null; if (!z.an) return; sperre = Date.now(); const w = e.type !== 'pointercancel' && z.v > -3 && (z.v > 2.5 || dreht.p > .4); if (w) rascheln(); lauf(w ? 1 : 0, 800, false); };
        T.addEventListener('pointerup', los); T.addEventListener('pointercancel', los);
        T.addEventListener('click', (e) => { if (Date.now() - sperre < 350) return; const kn = e.target.closest('button'), b = kn && kn.dataset; if (!b) return; if (b.p) ablegen(+b.p); else if (b.i) karte(+b.i, +b.platz); else if (b.s) gehe(zuPos(+b.s)); else gehe(pos === 0 ? 1 : pos - 1); });
        weg.addEventListener('click', (e) => { const b = e.target.closest('button'); if (b) gehe(zuPos(+b.dataset.s)); });
        weg.addEventListener('change', (e) => gehe(zuPos(+e.target.value + 1)));
        bb('vor').onclick = () => gehe(pos + 1); bb('zur').onclick = () => gehe(pos - 1);
        const taste = (e) => { if (e.target.matches('input,textarea') || document.querySelector('dialog[open]') || !W.isConnected || (document.activeElement && document.activeElement.closest('.modal-overlay,.abx-dialog,.ks-gross'))) return; if (e.key === 'ArrowRight') gehe(pos + 1); if (e.key === 'ArrowLeft') gehe(pos - 1); if (e.key === 'Escape') { if (zieh) ziehEnde(); else if (o.schliessen) zu(); } };
        document.addEventListener('keydown', taste);
        // „Zurück“ im Browser schließt das Buch, statt darunter die Seite zu wechseln: das Buch bekommt einen eigenen Verlaufseintrag
        const fort = () => zu(true);
        if (o.schliessen) { try { history.pushState({ dsBinder: 1 }, ''); } catch (_) { /* dann ohne */ } window.addEventListener('popstate', fort); }

        /* ---------- Suche ---------- */
        let uhr; const frisch = () => { vergiss(); zeige(); };
        const liste1 = () => K.filter((k) => treffer && treffer.has(k.i) && ort[k.i]).sort((a, b) => ort[a.i][0] - ort[b.i][0] || ort[a.i][1] - ort[b.i][1]);
        const trefferText = () => { const l = liste1(); return l.length ? L(`${tn + 1} von ${l.length}: `, `${tn + 1} of ${l.length}: `) + wo(l[tn].i) : L('Nicht in diesem Binder', 'Not in this binder'); };
        const springe = () => { const k = liste1()[tn]; if (k) gehe(zuPos(ort[k.i][0] + 1)); };
        const fundzeile = () => { let f = $('.bb-fund'); if (!f) { f = document.createElement('p'); f.className = 'bb-fund'; f.setAttribute('aria-live', 'polite'); T.before(f); } f.hidden = !treffer; if (treffer) f.textContent = trefferText(); };
        bb('lupe').onclick = () => { const a = suche.hidden; suche.hidden = !a; titel.hidden = a; W.classList.toggle('bb-sucht', a); if (a) suche.focus(); else { suche.value = ''; if (treffer) { treffer = null; frisch(); } fundzeile(); } };
        suche.oninput = () => { clearTimeout(uhr); uhr = setTimeout(() => { if (dreht) { suche.oninput(); return; } const q = suche.value.trim().toLowerCase(); treffer = q ? new Set(K.filter((k) => (k.n + ' ' + k.s + ' ' + k.nr + ' ' + (k.such || '')).toLowerCase().includes(q)).map((k) => k.i)) : null; tn = 0; frisch(); springe(); fundzeile(); }, 320); };
        suche.onkeydown = (e) => { if (e.key === 'Enter' && treffer && liste1().length) { tn = (tn + 1) % liste1().length; springe(); fundzeile(); } };

        /* ---------- Fenster ---------- */
        const auf = (h, k = '') => { d.className = 'bb-d ' + k; d.innerHTML = h; if (!d.open) d.showModal(); };
        const zeigWahl = () => { const w = $('.bb-wahl'); w.hidden = !will.size; w.textContent = L('Auswahl ', 'Selected ') + will.size; };
        function karte(i, platz) {
            const k = K[i], st = k.st ? `<img class="ks-st" alt="" src="${esc(k.st.src)}" style="left:${k.st.x * 100}%;top:${k.st.y * 100}%;width:${k.st.w * 100}%">` : '';
            auf(`<div class="bb-gross" style="--f:${eFarbe(k.e)}"><div>${k.b ? `<img alt="${esc(k.n)}" draggable="false" referrerpolicy="no-referrer" src="${esc(k.b)}">` : ''}${st}</div></div><h2>${esc(k.n)}</h2><p>${esc(k.s)} ${esc(k.nr)}${k.v ? ', ' + esc(k.v) : ''}<br>`
                + `${!S.preise ? '' : k.p == null ? L('Preis offen', 'Price open') : k.cm ? `<a href="${esc(k.cm)}" target="_blank" rel="noopener noreferrer">${eur(k.p)} ↗</a>` : eur(k.p)}${k.c > 1 ? ', ' + k.c + L('× vorhanden', '× available') : ''}</p><div class="bb-ort">${wo(i)}</div><div class="bb-zu">`
                + (gast ? `<button type="button" class="bb-voll" data-w="${i}">${will.has(i) ? L('Aus der Auswahl nehmen', 'Remove from selection') : L('Will ich haben', 'I want this')}</button>`
                    : `<button type="button" class="bb-voll" data-zieh="${i},${platz}">${L('Verschieben', 'Move')}</button><button type="button" class="bb-zart" data-raus="${i}">${L('Aus dem Binder nehmen', 'Take out')}</button>`)
                + `<button type="button" class="bb-zart" data-zu>${L('Schließen', 'Close')}</button></div>`, 'bb-karte');
            const g = d.querySelector('.bb-gross'), b = g.firstChild;
            g.onpointermove = (e) => { if (ruhig.matches) return; const r = g.getBoundingClientRect(), X = gr((e.clientX - r.left - r.width / 2) / b.offsetWidth, -.6, .6), Y = gr((e.clientY - r.top) / r.height - .5, -.6, .6); b.style.transition = 'transform .08s'; b.style.transform = `rotateY(${X * 32}deg) rotateX(${-Y * 24}deg) scale(1.03)`; };
            g.onpointerup = g.onpointerleave = g.onpointercancel = () => { b.style.transition = ''; b.style.transform = ''; };
        }
        const gewaehlt = () => [...will].map((i) => K[i]).filter((k) => ort[k.i]).sort((a, b) => ort[a.i][0] - ort[b.i][0] || ort[a.i][1] - ort[b.i][1]);
        function liste(angekommen) {
            const l = gewaehlt(), preis = (k) => (S.preise ? ', ' + eur(k.p) : ''), text = () => L('Aus dem Binder ', 'From the binder ') + `„${o.name}“:\n` + l.map((k) => `${k.n} (${k.s} ${k.nr}${k.v ? ', ' + k.v : ''})${preis(k)}: ${wo(k.i)}`).join('\n');
            auf(`<h2>${angekommen ? L('Diese Karten wurden ausgesucht', 'These cards were picked') : L('Diese Karten möchte ich', 'I want these cards')}</h2>${S.preise ? `<p>${L('Zusammen', 'Total')} ${eur(l.reduce((s, k) => s + (k.p || 0), 0))}</p>` : ''}<ul>${l.map((k) => `<li>${esc(k.n)}${k.v ? ', ' + esc(k.v) : ''}${preis(k)}<small>${wo(k.i)}</small></li>`).join('')}</ul>`
                + `<div class="bb-zu">${o.auswahlTeilen && !angekommen ? `<button type="button" class="bb-voll" data-senden>${L('Auswahl zurückschicken', 'Send selection back')}</button>` : ''}<button type="button" class="bb-zart" data-kopie>${L('Liste kopieren', 'Copy list')}</button>${angekommen ? '' : `<button type="button" class="bb-zart" data-leer>${L('Leeren', 'Clear')}</button>`}<button type="button" class="bb-zart" data-zu>${L('Schließen', 'Close')}</button></div>`);
            d.querySelector('[data-kopie]').onclick = async (e) => { try { await navigator.clipboard.writeText(text()); e.target.textContent = L('Kopiert', 'Copied'); } catch (_) { e.target.textContent = L('Kopieren ging nicht', 'Copy failed'); } };
            const s = d.querySelector('[data-senden]'); if (s) s.onclick = () => o.auswahlTeilen(l.map((k) => k.i), text(), (t) => { s.textContent = t; });
        }
        function richte() {
            const an = (a, t, w) => `<button type="button" data-t="${a}" aria-pressed="${w === undefined ? S[a] : w}">${t}</button>`;
            if (gast) { auf(`<h2>${esc(o.name)}</h2><p>${o.stand ? L('Preise und Karten vom ', 'Prices and cards as of ') + esc(o.stand) + '. ' : ''}${L('„Offen“ heißt: für diese Fassung ist kein Preis bekannt.', '“Open” means no price is known for this version.')}</p><div class="bb-zu">${an('ton', L('Blättergeräusch', 'Page sound'), ton)}</div><div class="bb-zu"><button type="button" class="bb-voll" data-zu>${L('Fertig', 'Done')}</button></div>`); return; }
            const st = (a, t) => `<div class="bb-stell"><span>${t}</span><div><button type="button" data-m="${a}" aria-label="${t} ${L('weniger', 'less')}"${S[a] < 2 ? ' disabled' : ''}>−</button><b>${S[a]}</b><button type="button" data-plus="${a}" aria-label="${t} ${L('mehr', 'more')}"${S[a] >= MAX_FACH ? ' disabled' : ''}>+</button></div></div>`, eigen = S.farbe[0] === '#';
            auf(`<h2>${L('Farbe', 'Colour')}</h2><div class="bb-farben">${Object.entries(FARBEN).map(([n, h]) => `<button type="button" data-k="${n}" aria-pressed="${S.farbe === n}" style="--c:${h[0]}"><i></i>${de ? n : h[1]}</button>`).join('')}<label${eigen ? ' class="bb-an"' : ''} style="--c:${eigen ? S.farbe : 'conic-gradient(#a33,#a83,#3a5,#38a,#63a,#a33)'}"><i></i>${L('Eigene', 'Custom')}<input type="color" aria-label="${L('Eigene Farbe', 'Custom colour')}" value="${eigen ? S.farbe : '#3a142c'}"></label></div>`
                + `<h2>${L('Fächer je Seite', 'Slots per page')}</h2>${st('c', L('Nebeneinander', 'Across'))}${st('r', L('Untereinander', 'Down'))}<div class="bb-zu">${[[2, 2], [3, 3], [4, 3], [4, 4]].map(([a, b]) => `<button type="button" data-f="${a},${b}" aria-pressed="${S.c === a && S.r === b}">${a}×${b}</button>`).join('')}</div>`
                + `<h2 class="bb-ab">${L('Reihenfolge', 'Order')}</h2><div class="bb-zu"><button type="button" data-o="auto" aria-pressed="${S.ordnung === 'auto'}">${L('Je Element, teuerste zuerst', 'By element, most expensive first')}</button><button type="button" data-o="hand" aria-pressed="${S.ordnung === 'hand'}">${L('Von Hand', 'By hand')}</button></div>`
                + (S.ordnung === 'auto' ? `<div class="bb-zu">${an('neu', L('Neue Seite je Element', 'New page per element'))}${an('einzeln', L('Doppelte einzeln', 'Duplicates separately'))}</div>` : `<p>${L('Karte antippen, „Verschieben“, dann das Fach antippen.', 'Tap a card, “Move”, then tap a slot.')}</p>`)
                + `<h2 class="bb-ab">${L('Anzeige', 'Display')}</h2><div class="bb-zu">${an('preise', L('Preise zeigen', 'Show prices'))}${an('ton', L('Blättergeräusch', 'Page sound'), ton)}</div><div class="bb-zu"><button type="button" class="bb-voll" data-zu>${L('Fertig', 'Done')}</button></div>`);
            d.querySelector('input[type=color]').onchange = (e) => nimm(e.target.value);
        }
        const behalte = (f) => { const y = d.scrollTop; f(); richte(); d.scrollTop = y; };
        function nimm(f) { behalte(() => { S.farbe = f; sichere(); faerbe(); frisch(); }); }
        function neu() { const f = zwei ? 2 * pos : pos, s = F[f], k = Array.isArray(s) ? s.find(Boolean) : null, warZu = pos === 0, alt = pos; mass(); teile(); pos = warZu ? 0 : k && ort[k.i] ? zuPos(ort[k.i][0] + 1) : Math.min(alt, ende() - 1); vergiss(); zeige(); zeigWahl(); }

        /* ---------- Von Hand verschieben ---------- */
        function ziehStart(i, platz) {
            const n = S.c * S.r;
            if (S.ordnung !== 'hand') { S.plan = planAus(seiten, n); S.ordnung = 'hand'; platz = S.plan.indexOf(K[i].id); sichere(); teile(); pos = zuPos(Math.floor(platz / n) + 2); }
            zieh = { i, platz: S.plan.indexOf(K[i].id) < 0 ? platz : S.plan.indexOf(K[i].id) };
            const h = $('.bb-hinweis'); h.hidden = false; h.firstChild.textContent = L('Blättern und das neue Fach antippen', 'Turn pages and tap the new slot'); frisch();
        }
        function ziehEnde() { zieh = null; $('.bb-hinweis').hidden = true; frisch(); }
        function ablegen(ziel) {
            if (!zieh) return; const n = S.c * S.r;
            // Der Plan kennt neu dazugekommene Karten noch nicht: erst vollständig aufschreiben
            S.plan = planAus(seiten, n); S.plan = tausche(S.plan, zieh.platz, ziel); sichere(); teile(); pos = Math.min(zuPos(Math.floor(ziel / n) + 2), ende()); ziehEnde();
        }
        bb('abbruch').onclick = ziehEnde;

        d.addEventListener('click', (e) => {
            if (e.target === d) { d.close(); return; } const kn = e.target.closest('button'), a = kn && kn.dataset; if (!a) return;
            if (a.w) { const i = +a.w; if (will.has(i)) will.delete(i); else will.add(i); d.close(); frisch(); zeigWahl(); } else if ('zu' in a) d.close(); else if ('leer' in a) { will.clear(); d.close(); frisch(); zeigWahl(); }
            else if (a.zieh) { d.close(); const [i, p] = a.zieh.split(',').map(Number); ziehStart(i, p); } else if (a.raus) { d.close(); o.entfernen(K[+a.raus].id); }
            else if (a.k) nimm(a.k); else if (a.t === 'ton') { ton = !ton; try { localStorage.setItem('binder-ton', ton ? 'an' : 'aus'); } catch (_) { /* egal */ } richte(); }
            else if (a.o) behalte(() => { if (a.o === 'hand' && S.ordnung !== 'hand') S.plan = planAus(seiten, S.c * S.r); S.ordnung = a.o; sichere(); neu(); });
            else if (a.m || a.plus || a.f || a.t) behalte(() => { if (a.m) S[a.m]--; if (a.plus) S[a.plus]++; if (a.f) [S.c, S.r] = a.f.split(',').map(Number); if (a.t) S[a.t] = !S[a.t]; sichere(); neu(); });
        });
        bb('ein').onclick = richte; $('.bb-wahl').onclick = () => liste(false);
        if (!gast) { bb('plus').onclick = () => o.hinzufuegen(); bb('teilen').onclick = () => o.teilen(); }
        if (o.schliessen) bb('zu').onclick = () => zu();
        cv.addEventListener('webglcontextlost', (e) => { e.preventDefault(); dreht = null; }); cv.addEventListener('webglcontextrestored', () => { if (!geschlossen) { start(); zeige(); } });

        let waechter = null;
        function zu(ausVerlauf) {
            if (geschlossen) return; geschlossen = true; document.querySelectorAll('dialog.bb-d[open]').forEach((x) => x.close()); document.removeEventListener('keydown', taste); window.removeEventListener('popstate', fort); if (waechter) waechter.disconnect(); vergiss(); if (ak) ak.close().catch(() => {});
            if (gl) { const e = gl.getExtension('WEBGL_lose_context'); if (e) e.loseContext(); } W.remove(); if (o.schliessen) o.schliessen();
            if (o.schliessen && ausVerlauf !== true && history.state && history.state.dsBinder) history.back();
        }
        const stempelLaden = () => Promise.all([...new Set(K.filter((k) => k.st).map((k) => k.st.src))].filter((s) => !stempelBild.has(s)).map(async (s) => stempelBild.set(s, await ladeBild(s))));
        (async () => {
            [tx.leder0, tx.futter0, tx.stoff, tx.logo] = await Promise.all(['leder.webp', 'futter.webp', 'stoff.webp', 'logo.webp'].map((n) => ladeBild(basis + 'images/binder/' + n)));
            if (geschlossen) return; faerbe();
            await Promise.race([Promise.all(['400 30px Marcellus', '500 14px Figtree'].map((f) => document.fonts.load(f))).catch(() => {}), new Promise((r) => setTimeout(r, 1500))]); await stempelLaden();
            if (geschlossen) return; try { start(); } catch (e) { console.error('[Binder]', e); gl = null; }
            let b0 = 0, h0 = 0; const passe = () => { const b = T.clientWidth, h = T.clientHeight; if (dreht || !b || (b === b0 && (Math.abs(h - h0) < 3 || document.activeElement === suche))) return; b0 = b; h0 = h; neu(); };
            waechter = new ResizeObserver(passe); waechter.observe(T); passe();
            W.dataset.fertig = '1'; if (will.size && gast) liste(true);
        })();
        return {
            karten(l, plan) { K = l.map((k, i) => Object.assign({}, k, { i })); if (plan) S.plan = plan.slice(); will.clear(); zieh = null; stempelLaden().then(() => { if (!geschlossen) neu(); }); },
            zu, einstellung: () => JSON.parse(JSON.stringify(S)),
        };
    }
    window.BinderBuch = Object.assign({ oeffne }, API);
})();
