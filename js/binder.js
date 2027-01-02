/*
 * Eigene Binder im Profil (FE-158): Liste, Füllen aus Tauschliste oder Sammlung, Speichern im Konto, Link zum Zeigen (FE-159).
 * Das Buch selbst zeichnet js/binder-buch.js. Gespeichert wird users/<uid>/binder/<id>: Name, Farbe, Fächer, Reihenfolge und je
 * Karte ihre Kennung (Name|SET|Nr[|Fassung], wie in Sammlung und Tauschliste) mit Anzahl. Sammlung und Tauschliste bleiben unberührt.
 * Nicht zu verwechseln mit „Custom Binder“ (js/custom-binder.js): der plant Karten für Decks und druckt Proxys.
 */
(function () {
    'use strict';
    const MAX_TEILEN = 2500;
    /** Was der geteilte Link zeigt, als eine Zeichenkette: nur der Binder, keine Kennung des Kontos, ohne „Preise zeigen“ keine Preise. */
    function packe(b, karten, stand) {
        const index = new Map(karten.map((k, i) => [k.id, i]));
        return JSON.stringify({ v: 1, name: b.name, farbe: b.farbe, c: b.c, r: b.r, einzeln: b.einzeln, neu: b.neu, preise: b.preise, ordnung: b.ordnung, stand,
            plan: b.ordnung === 'hand' ? (b.plan || []).map((id) => (index.has(id) ? index.get(id) : -1)) : [],
            k: karten.map((k) => [k.n, k.s, k.nr, k.v || '', k.c, k.p == null || !b.preise ? null : k.p, k.e, k.b, k.cm || '', k.st ? [k.st.art, k.st.x, k.st.y, k.st.w] : 0]) });
    }
    /** Gegenstück für die Gästeseite. Der Inhalt kann von jedem stammen: nur bekannte Felder, Zahlen als Zahlen, Bilder und Links nur https. */
    function entpacke(text) {
        let d; try { d = JSON.parse(text); } catch (_) { return null; }
        if (!d || d.v !== 1 || !Array.isArray(d.k)) return null;
        const t = (x, n) => String(x == null ? '' : x).slice(0, n), z = (x, a, b) => Math.min(b, Math.max(a, +x || 0));
        const https = (u) => (/^https:\/\/(limitlesstcg\.nyc3\.cdn\.digitaloceanspaces\.com|images\.pokemontcg\.io|(www\.)?pokemonproxies\.com|d1wx537rtdixyy\.cloudfront\.net|thedipidis\.app)\/[^\s"'<>]+$/.test(u || '') ? u : ''), cm = (u) => (/^https:\/\/www\.cardmarket\.com\/[^\s"'<>]+$/.test(u || '') ? u : '');
        const BILD = { play: 'images/stempel/play.webp', halloween: 'images/stempel/halloween.webp', flocke: 'images/stempel/flocke.svg' };
        const karten = d.k.slice(0, MAX_TEILEN).filter(Array.isArray).map((k, i) => ({ id: 'k' + i, n: t(k[0], 80), s: t(k[1], 12), nr: t(k[2], 12), v: t(k[3], 60), c: Math.round(z(k[4], 1, 999)),
            p: typeof k[5] === 'number' && k[5] >= 0 ? k[5] : null, e: t(k[6], 12), b: https(k[7]), cm: cm(k[8]),
            st: Array.isArray(k[9]) && Object.prototype.hasOwnProperty.call(BILD, k[9][0]) ? { src: BILD[k[9][0]], x: z(k[9][1], 0, 1), y: z(k[9][2], 0, 1), w: z(k[9][3], 0, 1) } : null }));
        return { name: t(d.name, 40) || 'Binder', stand: t(d.stand, 10), karten, binder: { farbe: t(d.farbe, 12), c: d.c, r: d.r, einzeln: d.einzeln, neu: d.neu, preise: d.preise, ordnung: d.ordnung,
            plan: (Array.isArray(d.plan) ? d.plan : []).slice(0, 20000).map((i) => (Number.isInteger(i) && i >= 0 && i < karten.length ? 'k' + i : null)) } };
    }
    /** Karten dazulegen: was schon drin ist, bekommt die neue Anzahl, nichts kommt doppelt. */
    function dazu(karten, neue) {
        const je = new Map(karten.map((k) => [k.id, k]));
        neue.forEach((k) => je.set(k.id, { id: k.id, n: k.n }));
        return [...je.values()];
    }
    /** Dieselbe Karte, egal ob sie aus der Kartendatenbank („…|PPS9JTG|97“) oder der Tauschliste kommt („…|JTG|97|stempel-play-pokemon“). */
    function einheitlich(id) { const t = String(id || '').split('|'), m = /^PPS\d+([A-Z0-9]+)$/i.exec(t[1] || ''); return m ? [t[0], m[1].toUpperCase(), t[2], 'stempel-play-pokemon'].join('|') : t.join('|'); }
    const gleich = (a, b) => einheitlich(a).split('|').slice(1).join('|') === einheitlich(b).split('|').slice(1).join('|');
    /** Wo die Karten eines Tauschs in den Bindern stecken, höchstens in der Anzahl, die weggeht. */
    function stellenIn(binder, liste) {
        const weg = new Map(), aus = [];
        liste.forEach((x) => binder.forEach((b) => { let soll = x.n; b.karten.filter((k) => gleich(k.id, x.id)).forEach((k) => {
            const platz = b.id + ' ' + k.id, n = Math.min(k.n - (weg.get(platz) || 0), soll); if (n <= 0) return;
            weg.set(platz, (weg.get(platz) || 0) + n); soll -= n; aus.push({ binder: b.id, name: b.name, id: k.id, fuer: x.id, n });
        }); }));
        return aus;
    }
    /** Die Binder danach: richtung -1 nimmt heraus, 1 legt zurück. Die übergebenen Binder bleiben, wie sie sind. */
    function gebucht(binder, stellen, richtung) {
        return binder.filter((b) => stellen.some((x) => x.binder === b.id)).map((b) => {
            const karten = b.karten.map((k) => Object.assign({}, k));
            stellen.filter((x) => x.binder === b.id).forEach((x) => { const k = karten.find((y) => y.id === x.id), n = (k ? k.n : 0) + richtung * x.n; if (k) k.n = n; else if (n > 0) karten.push({ id: x.id, n }); });
            return Object.assign({}, b, { karten: karten.filter((k) => k.n > 0) });
        });
    }
    const API = { packe, entpacke, dazu, einheitlich, stellenIn, gebucht, MAX_TEILEN };
    if (typeof module === 'object' && module.exports) { module.exports = API; return; }
    window.BinderDaten = API;
    if (!document.getElementById('profile-binder')) return;     // Gästeseite: nur entpacken

    const de = () => (typeof window.getLang === 'function' ? window.getLang() : 'de') !== 'en', L = (d, e) => (de() ? d : e);
    const esc = (s) => String(s == null ? '' : s).replace(/[&<>"']/g, (c) => '&#' + c.charCodeAt(0) + ';');
    const nutzer = () => (window.auth && window.auth.currentUser) || null;
    const ablage = () => { const u = nutzer(); return u && window.db ? window.db.collection('users').doc(u.uid).collection('binder') : null; };
    const melde = (t, art) => { if (typeof window.showToast === 'function') window.showToast(t, art || 'success'); };
    const zahl = (x) => (typeof parseLocaleNumber === 'function' ? parseLocaleNumber(x, 0) : parseFloat(x) || 0);
    let binder = [], geladenFuer = null, offen = null, buch = null;

    /* ---------- Karten auflösen ---------- */
    const fassungen = new Map();
    let index = null;
    async function fassungenLaden(sets) {
        const hole = (n) => fetch('./data/kartenvarianten/' + n + '.json').then((r) => (r.ok ? r.json() : null)).catch(() => null);
        index = index || ((await hole('_index')) || {}).sets || {};
        await Promise.all([...new Set(sets)].filter((s) => s in index && !fassungen.has(s)).map(async (s) => { const d = await hole(s); if (d) fassungen.set(s, d); }));
    }
    const satz = (set, nr) => (typeof _lookupCardBySetNumber === 'function' && _lookupCardBySetNumber(set, nr)) || (typeof getCanonicalCardRecord === 'function' && getCanonicalCardRecord(set, nr)) || null;
    function karteAus(id, n) {
        const KS = window.KartenStempel, roh = id.split('|'), t = KS.teile(id), r = satz(t.set, t.number), eigen = roh[1] !== t.set ? satz(roh[1], t.number) : null, lang = de() ? 'de' : 'en';
        const zeilen = (fassungen.get(t.set.toUpperCase()) || {})[String(t.number).replace(/^0+(?=\w)/, '').toUpperCase()] || [];
        const z = zeilen.find((x) => (t.variante ? x[0] === t.variante : x[0] === 'normal' || x[0] === 'holo')) || (!t.variante && zeilen.length === 1 ? zeilen[0] : null), cm = z && z[2] && z[2].cm;
        let p = z && typeof z[1] === 'number' ? z[1] : null;
        if (p == null && !t.variante && r && zahl(r.eur_price) > 0) p = zahl(r.eur_price);
        if (t.variante === 'reverse' && p == null && r && zahl(r.eur_price_reverse) > 0) p = zahl(r.eur_price_reverse);
        if (eigen && zahl(eigen.eur_price) > 0) p = zahl(eigen.eur_price);
        const typ = String((r && r.type) || ''), e = /Energy/i.test(typ) ? 'Energy' : /^(Supporter|Item|Stadium|Tool|Trainer|Technical Machine)/i.test(typ) ? 'Trainer' : (r && typeof getCardElementType === 'function' && getCardElementType(r)) || '';
        const f = KS.fassung(t.set, t.number, t.variante, (r && r.image_url) || '', r, lang), AB = window.ArchetypBox;
        return { id, n: (r && (r.name || r.name_en)) || roh[0], s: t.set, nr: t.number, v: t.variante ? (AB && AB.variantenName ? AB.variantenName(t.variante, de()) : t.variante) : '', c: n, p, e, b: f.bild,
            st: f.stempel ? { art: f.stempel.art, src: f.stempel.src, x: f.stempel.x, y: f.stempel.y, w: f.stempel.w } : null, cm: cm ? KS.produktLink(cm, lang, t.variante === 'reverse') : '', such: (r && r.name_de) || '' };
    }
    async function karten(b) {
        if (typeof _ensureEnergyTypeMap === 'function') await _ensureEnergyTypeMap().catch(() => null);
        await fassungenLaden(b.karten.map((k) => window.KartenStempel.teile(k.id).set.toUpperCase()));
        return b.karten.map((k) => karteAus(k.id, k.n));
    }
    /** Dieselbe Karte unter zwei Kennungen ist ein Eintrag mit der Summe. */
    function zusammen(l) { const m = new Map(); l.forEach((k) => { const id = einheitlich(k.id); m.set(id, (m.get(id) || 0) + k.n); }); return [...m].map(([id, n]) => ({ id, n })); }
    function tauschliste() { const aus = []; (window.userTradelist || new Set()).forEach((id) => aus.push({ id, n: (window.userTradelistCounts && window.userTradelistCounts.get(id)) || 1 })); return zusammen(aus); }
    function sammlung() {
        const aus = [], nimm = (id, n) => { if (n > 0) aus.push({ id, n }); };
        (window.userCollectionCounts || new Map()).forEach((n, id) => nimm(id, n));
        (window.userCollectionReverseCounts || new Map()).forEach((n, id) => nimm(id + '|reverse', n));
        (window.userCollectionVariantCounts || new Map()).forEach((v, id) => Object.keys(v || {}).forEach((k) => nimm(id + '|' + k, v[k])));
        return zusammen(aus);
    }

    /* ---------- Konto ---------- */
    /** streng: nur der Stand vom Server zählt, sonst wirft es (js/tausch.js bucht darauf). */
    async function laden(erzwingen, streng) {
        const u = nutzer(); if (!u) { binder = []; geladenFuer = null; return; }
        if (geladenFuer === u.uid && !erzwingen) return;
        const s = await (streng ? ablage().get({ source: 'server' }) : ablage().get());
        // Tote Leitung: Firestore meldet dann „nichts da“ aus dem leeren Zwischenspeicher
        if (s.empty && s.metadata && s.metadata.fromCache) { if (geladenFuer === u.uid) return; throw new Error('offline'); }
        binder = s.docs.map((d) => Object.assign({}, d.data(), { id: d.id })).filter((b) => Array.isArray(b.karten)).sort((a, b) => String(a.name).localeCompare(String(b.name)));
        geladenFuer = u.uid;
    }
    function speichern(b) {
        const c = ablage(); if (!c) return;
        b.aktualisiert = Date.now(); const d = Object.assign({}, b); delete d.id;
        c.doc(b.id).set(d).catch((e) => { console.error('[Binder] speichern', e); melde(L('Der Binder ließ sich nicht speichern.', 'The binder could not be saved.'), 'error'); });
    }

    /* ---------- Liste im Profil ---------- */
    function zeichne() {
        const ort = document.getElementById('binderListe'); if (!ort) return;
        if (!nutzer()) { ort.innerHTML = '<p class="color-grey">' + L('Melde dich an, dann liegen deine Binder in deinem Konto.', 'Sign in to keep your binders in your account.') + '</p>'; return; }
        const F = window.BinderBuch.FARBEN;
        ort.innerHTML = '<div class="binder-liste">' + binder.map((b) => '<div class="binder-eintrag"><button type="button" class="binder-deckel" data-auf="' + esc(b.id) + '" style="--c:' + esc(F[b.farbe] ? F[b.farbe][0] : /^#[0-9a-f]{6}$/i.test(b.farbe || '') ? b.farbe : F.Beere[0]) + '"><img src="images/binder/logo.webp" alt="" loading="lazy">'
            + esc(b.name) + '<small>' + b.karten.reduce((s, k) => s + k.n, 0) + ' ' + (b.karten.reduce((s, k) => s + k.n, 0) === 1 ? L('Karte', 'card') : L('Karten', 'cards')) + '</small></button><button type="button" class="btn btn-outline" data-weg="' + esc(b.id) + '">' + L('Löschen', 'Delete') + '</button></div>').join('') + '</div>'
            + (binder.length ? '' : '<p class="color-grey">' + L('Noch kein Binder. Leg einen an und füll ihn mit deiner Tauschliste oder Sammlung.', 'No binder yet. Create one and fill it from your trade list or collection.') + '</p>');
    }
    async function profilOeffnen() {
        zeichne();
        // Immer frisch: ein zweites Gerät kann inzwischen etwas geändert haben, und gespeichert wird der ganze Binder
        try { await laden(true); } catch (e) { console.error('[Binder] laden', e); melde(L('Deine Binder ließen sich nicht laden.', 'Your binders could not be loaded.'), 'error'); }
        zeichne();
    }
    async function neuerBinder() {
        if (!nutzer()) { if (typeof requireSignIn === 'function') requireSignIn(); return; }
        const name = await window.showInputModal({ title: L('Neuer Binder', 'New binder'), message: L('Der Name steht in Gold auf dem Einband.', 'The name goes on the cover in gold.'), defaultValue: L('Trade-Binder', 'Trade binder') });
        const n = String(name || '').trim().slice(0, 40); if (!n) return;
        await laden().catch(() => {});
        const b = Object.assign(window.BinderBuch.einstellung({ c: 3, r: 3 }), { id: ablage().doc().id, name: n, karten: [] });
        binder.push(b); speichern(b); zeichne(); await oeffnen(b.id); if (buch) hinzufuegen();
    }
    async function loeschen(id) {
        const b = binder.find((x) => x.id === id); if (!b) return;
        if (!(await window.zeigeBestaetigung({ text: L(`Binder „${b.name}“ löschen? Sammlung und Tauschliste bleiben, wie sie sind.`, `Delete binder “${b.name}”? Collection and trade list stay as they are.`), gefaehrlich: true }))) return;
        if (b.link) await linkLoeschen(b, true);
        binder = binder.filter((x) => x !== b); zeichne();
        ablage().doc(id).delete().catch((e) => { console.error('[Binder] löschen', e); melde(L('Löschen ging nicht.', 'Could not delete.'), 'error'); });
    }

    /* ---------- Buch ---------- */
    async function oeffnen(id) {
        if (buch) return; try { await laden(true); } catch (e) { console.warn('[Binder] laden', e && e.message); }
        const b = binder.find((x) => x.id === id); if (!b || buch) return;
        offen = b; const l = await karten(b); if (offen !== b || buch) return;
        if (window.HintergrundSperre) window.HintergrundSperre.sperren('binder');
        buch = window.BinderBuch.oeffne({ wurzel: document.body, name: b.name, karten: l, binder: b, sprache: de() ? 'de' : 'en',
            aendern: (s) => { Object.assign(b, s); speichern(b); }, hinzufuegen, teilen,
            entfernen: async (kid) => { b.karten = b.karten.filter((k) => k.id !== kid); b.plan = (b.plan || []).map((x) => (x === kid ? null : x)); speichern(b); const l = await karten(b); if (offen === b && buch) buch.karten(l, b.plan); },
            schliessen: () => { buch = null; offen = null; if (window.HintergrundSperre) window.HintergrundSperre.freigeben('binder'); zeichne(); } });
    }

    /* ---------- Fenster über dem Buch ---------- */
    function fenster(html) {
        const d = document.createElement('dialog'); d.className = 'bb-d'; d.innerHTML = html; document.body.appendChild(d);
        d.addEventListener('close', () => d.remove()); d.addEventListener('click', (e) => { if (e.target === d || e.target.closest('[data-zu]')) d.close(); });
        d.showModal(); return d;
    }
    function hinzufuegen() {
        const b = offen; if (!b) return;
        let quelle = tauschliste().length ? 'tausch' : 'sammlung', q = '', geaendert = false; const eur = (p) => (p == null ? L('offen', 'open') : p.toFixed(2).replace('.', de() ? ',' : '.') + ' €');
        const d = fenster('<h2>' + L('Karten hinzufügen', 'Add cards') + '</h2><div class="bb-zu"><button type="button" data-q="tausch">' + L('Tauschliste', 'Trade list') + '</button><button type="button" data-q="sammlung">' + L('Sammlung', 'Collection') + '</button></div>'
            + '<input class="bb-feld" type="search" placeholder="' + L('Name, Set oder Nummer', 'Name, set or number') + '" aria-label="' + L('Karten suchen', 'Search cards') + '"><div class="bb-zu bb-alle"></div><div class="bb-neu"></div><div class="bb-zu"><button type="button" class="bb-voll" data-zu>' + L('Fertig', 'Done') + '</button></div>');
        let liste = [];
        async function zeig() {
            d.querySelectorAll('[data-q]').forEach((k) => k.setAttribute('aria-pressed', String(k.dataset.q === quelle)));
            const da = new Map(b.karten.map((k) => [k.id, k.n])), w = q.toLowerCase(), alle = (quelle === 'tausch' ? tauschliste() : sammlung()).filter((k) => da.get(k.id) !== k.n);
            liste = alle.filter((k) => { if (!w) return true; const t = window.KartenStempel.teile(k.id), r = satz(t.set, t.number); return (k.id.split('|')[0] + ' ' + t.set + ' ' + t.number + ' ' + ((r && r.name_de) || '')).toLowerCase().includes(w); });
            const ort = d.querySelector('.bb-neu'), vorn = liste.slice(0, 40), stand = quelle + q;
            await fassungenLaden(vorn.map((k) => window.KartenStempel.teile(k.id).set.toUpperCase())); if (stand !== quelle + q) return;
            d.querySelector('.bb-alle').innerHTML = liste.length ? '<button type="button" class="bb-zart" data-alle>' + L(`Alle ${liste.length} übernehmen`, `Add all ${liste.length}`) + '</button>' : '';
            ort.innerHTML = vorn.map((k, i) => { const x = karteAus(k.id, k.n); return '<button type="button" class="bb-neuzeile" data-n="' + i + '">' + window.KartenStempel.html({ bild: x.b, stempel: x.st && Object.assign({ h: 0 }, x.st) }, '', 'loading="lazy" referrerpolicy="no-referrer"')
                + '<span>' + esc(x.n) + '<small>' + esc(x.s + ' ' + x.nr + (x.v ? ', ' + x.v : '')) + ' · ' + k.n + '× · ' + eur(x.p) + '</small></span><em aria-hidden="true">+</em></button>'; }).join('')
                + (liste.length > vorn.length ? '<p>' + L(`Noch ${liste.length - vorn.length} weitere, such nach einem Namen oder übernimm alle.`, `${liste.length - vorn.length} more, search by name or add all.`) + '</p>' : '')
                || '<p>' + (q ? L('Nichts gefunden.', 'Nothing found.') : quelle === 'tausch' ? L('Alles von deiner Tauschliste ist schon im Binder.', 'Everything on your trade list is already in the binder.') : L('Alles aus deiner Sammlung ist schon im Binder.', 'Your whole collection is already in the binder.')) + '</p>';
        }
        const nimm = (l) => { b.karten = dazu(b.karten, l); geaendert = true; speichern(b); zeig(); };
        let uhr; d.querySelector('input').oninput = (e) => { clearTimeout(uhr); uhr = setTimeout(() => { q = e.target.value.trim(); zeig(); }, 250); };
        d.addEventListener('click', (e) => { const k = e.target.closest('button'); if (!k) return; if (k.dataset.q) { quelle = k.dataset.q; zeig(); } else if ('alle' in k.dataset) nimm(liste); else if (k.dataset.n) nimm([liste[+k.dataset.n]]); });
        d.addEventListener('close', async () => { if (geaendert && offen === b && buch) { const l = await karten(b); if (offen === b && buch) buch.karten(l); } });
        zeig();
    }

    /* ---------- Teilen: derselbe Speicher und dasselbe Löschrecht wie geteilte Decks (VP-37, firestore.rules) ---------- */
    const adresse = (id) => 'https://thedipidis.app/binder.html?b=' + id;
    async function linkAnlegen(b) {
        const l = await karten(b), stand = new Date().toISOString().slice(0, 10), text = packe(b, l, stand);
        if (l.length > MAX_TEILEN || text.length > 900000) { melde(L(`Zum Teilen sind höchstens ${MAX_TEILEN} verschiedene Karten möglich.`, `Sharing is limited to ${MAX_TEILEN} different cards.`), 'error'); return false; }
        const id = Array.from(crypto.getRandomValues(new Uint8Array(12)), (x) => 'ABCDEFGHJKLMNPQRSTUVWXYZabcdefghjkmnpqrstuvwxyz23456789'[x % 55]).join(''), u = nutzer(), link = window.db.collection('shared_decks').doc(id), s = window.db.batch();
        s.set(link, { deck: {}, order: text, archetype: 'Binder „' + b.name + '“', source: 'binder', timestamp: Date.now() });
        s.set(link.collection('besitz').doc('konto'), { uid: u.uid });
        s.set(window.db.collection('users').doc(u.uid).collection('geteilteDecks').doc(id), { archetype: 'Binder „' + b.name + '“', karten: l.reduce((a, k) => a + k.c, 0), timestamp: Date.now() });
        await s.commit();
        const alt = b.link; b.link = { id, am: stand }; speichern(b); if (alt) await linkWeg(alt.id).catch(() => {});
        return true;
    }
    async function linkWeg(id) { const s = window.db.batch(); s.delete(window.db.collection('shared_decks').doc(id)); s.delete(window.db.collection('users').doc(nutzer().uid).collection('geteilteDecks').doc(id)); await s.commit(); }
    async function linkLoeschen(b, still) {
        try { await linkWeg(b.link.id); } catch (e) { console.warn('[Binder] Link', e && e.message); if (!still) { melde(L('Der Link ließ sich nicht löschen.', 'The link could not be deleted.'), 'error'); return; } }
        b.link = null; speichern(b);
    }
    function teilen() {
        const b = offen; if (!b) return;
        const d = fenster('<div></div>'), ort = d.firstChild;
        const zeig = () => {
            ort.innerHTML = '<h2>' + L('Binder teilen', 'Share binder') + '</h2>' + (b.link ? '<p>' + L('Der Link zeigt den Stand vom ', 'The link shows the binder as of ') + esc(b.link.am.split('-').reverse().join('.')) + '. ' + L('„Erneuern“ legt einen neuen Link an, der alte gilt dann nicht mehr.', '“Renew” creates a new link, the old one stops working.') + '</p><p><a href="' + adresse(b.link.id) + '" target="_blank" rel="noopener">' + adresse(b.link.id).replace('https://', '') + '</a></p>'
                + '<div class="bb-zu"><button type="button" class="bb-voll" data-raus>' + L('Link schicken', 'Send link') + '</button><button type="button" class="bb-zart" data-neu>' + L('Mit heutigem Stand erneuern', 'Renew with today’s cards') + '</button><button type="button" class="bb-zart" data-weg>' + L('Link löschen', 'Delete link') + '</button>'
                : '<p>' + L('Wer den Link hat, sieht nur diesen Binder: blättern, Karten aussuchen und dir die Auswahl zurückschicken. Ändern kann er nichts.', 'Anyone with the link sees only this binder: they can flip pages, pick cards and send the selection back. They cannot change anything.') + '</p><div class="bb-zu"><button type="button" class="bb-voll" data-neu>' + L('Link erstellen', 'Create link') + '</button>')
                + '<button type="button" class="bb-zart" data-zu>' + L('Schließen', 'Close') + '</button></div>';
        };
        d.addEventListener('click', async (e) => {
            const k = e.target.closest('button'); if (!k) return;
            if ('neu' in k.dataset) { k.disabled = true; try { await linkAnlegen(b); } catch (f) { console.error('[Binder] teilen', f); melde(L('Der Link ließ sich nicht erstellen.', 'The link could not be created.'), 'error'); } zeig(); }
            else if ('weg' in k.dataset) { k.disabled = true; await linkLoeschen(b); zeig(); }
            else if ('raus' in k.dataset) { const url = adresse(b.link.id); try { if (navigator.share) await navigator.share({ title: b.name, url }); else { await navigator.clipboard.writeText(url); k.textContent = L('Kopiert', 'Copied'); } } catch (_) { /* abgebrochen */ } }
        });
        zeig();
        // Unter „Meine Decks“ gelöscht? Dann gibt es hier auch keinen Link mehr
        if (b.link) window.db.collection('shared_decks').doc(b.link.id).get().then((s) => { if (!s.exists && b.link) { b.link = null; speichern(b); zeig(); } }).catch(() => {});
    }

    document.addEventListener('click', (e) => { const k = e.target.closest && e.target.closest('#profile-binder button'); if (!k) return; if (k.dataset.auf) oeffnen(k.dataset.auf); else if (k.dataset.weg) loeschen(k.dataset.weg); else if (k.id === 'binderNeu') neuerBinder(); });
    document.addEventListener('languageChanged', () => { const p = document.getElementById('profile-binder'); if (p && !p.classList.contains('d-none')) zeichne(); });
    /* Ein abgeschlossener Tausch nimmt die Karten auch aus den Bindern (js/tausch.js). Geschrieben wird dort, in einem Zug mit der Sammlung. */
    const stellen = (liste) => stellenIn(binder, liste);
    const berechnen = (st, richtung) => gebucht(binder, st, richtung).map((b) => { const daten = JSON.parse(JSON.stringify(Object.assign({}, b, { aktualisiert: Date.now() }))); delete daten.id; return { binder: b, ref: ablage().doc(b.id), daten }; });
    const uebernehmen = (l) => { l.forEach((x) => { binder = binder.map((b) => (b.id === x.binder.id ? x.binder : b)); }); zeichne(); };
    window.Binder = Object.assign({ profilOeffnen, oeffnen, laden, stellen, berechnen, uebernehmen }, API);
})();
