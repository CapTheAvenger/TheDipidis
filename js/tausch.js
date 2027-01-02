/*
 * Tausch und Kauf abschließen (FE-161, FE-162, Hausi 02.01.2027): in der Tauschliste markieren, was weggeht, in der Wunschliste,
 * was dazukommt, je Karte mit Anzahl; oben steht der Wert der markierten Karten. „Abschließen“ zeigt zuerst, was wo gebucht
 * wird, und bucht dann alles auf einmal: Tauschliste, Sammlung, Archetyp-Boxen und Sammelbinder bzw. Wunschliste und Sammlung.
 * „Rückgängig“ rechnet die Buchung zurück, statt einen alten Stand zu schreiben: was danach geändert wurde, bleibt.
 */
(function () {
    'use strict';
    const MAX = 99, FRIST = 24 * 3600 * 1000;
    /**
     * Was eine Buchung ändert. raus/rein: [{id, n, ort:{art,id,key}}], ist(feld, id, key) = Bestand heute, gepackt(id) = davon in Boxen.
     * Aus den Boxen kommt nur, was lose nicht mehr da ist. Rückgabe {felder:[{feld,id,key,von,nach}], boxen:[{id,n}], binder:[{id,n}]}.
     */
    function plane(raus, rein, ist, gepackt) {
        const felder = new Map(), boxen = [], binder = [];
        const aendere = (feld, id, key, d) => {
            const k = [feld, id, key || ''].join('\u0001'), f = felder.get(k) || { feld, id, key: key || '', von: ist(feld, id, key) };
            f.nach = Math.min(MAX, Math.max(0, (f.nach === undefined ? f.von : f.nach) + d)); felder.set(k, f); return f;
        };
        raus.forEach((x) => {
            aendere('tausch', x.id, '', -x.n);
            const f = aendere(x.ort.art, x.ort.id, x.ort.key, -x.n), p = gepackt(x.id);
            if (p > f.nach) boxen.push({ id: x.id, n: Math.min(x.n, p - f.nach) });
            binder.push({ id: x.id, n: x.n });
        });
        rein.forEach((x) => { aendere('wunsch', x.id, '', -x.n); aendere(x.ort.art, x.ort.id, x.ort.key, x.n); });
        return { felder: [...felder.values()].filter((f) => f.von !== f.nach), boxen, binder };
    }
    /** Dieselben Felder zurück, vom heutigen Bestand aus. */
    function zurueck(felder, ist) {
        return felder.map((f) => { const von = ist(f.feld, f.id, f.key); return { feld: f.feld, id: f.id, key: f.key, von, nach: Math.min(MAX, Math.max(0, von + f.von - f.nach)) }; }).filter((f) => f.von !== f.nach);
    }
    const PFAD = { tausch: ['tradelistCounts', 'tradelist'], wunsch: ['wishlistCounts', 'wishlist'], normal: ['collectionCounts', 'collection'], reverse: ['collectionReverseCounts'], variante: ['collectionVariantCounts'] };
    /**
     * Die Felder als möglichst wenige Aufträge für das Kontodokument: {zahlen:[{pfad:[…], wert|null}], rein:{liste:[ids]}, raus:{liste:[ids]}}.
     * Firestore zählt jedes arrayUnion einzeln; je Karte eines wäre bei einigen Hundert Karten zu viel.
     */
    function auftraege(felder) {
        const aus = { zahlen: [], rein: {}, raus: {} };
        felder.forEach((f) => {
            const [zahl, liste] = PFAD[f.feld];
            aus.zahlen.push({ pfad: f.feld === 'variante' ? [zahl, f.id, f.key] : [zahl, f.id], wert: f.nach > 0 ? f.nach : null });
            if (liste) { const w = f.nach > 0 ? aus.rein : aus.raus; (w[liste] = w[liste] || []).push(f.id); }
        });
        return aus;
    }
    /** Summe der Markierten: nur, was noch auf der Liste steht, höchstens in der Anzahl der Liste. */
    function summe(wahl, menge, preis) {
        let karten = 0, wert = 0, ohne = 0;
        wahl.forEach((n, id) => { const m = Math.min(n, menge(id)); if (!(m > 0)) return; karten += m; const p = preis(id); if (p > 0) wert += p * m; else ohne += m; });
        return { karten, wert, ohne };
    }
    const API = { plane, zurueck, summe, auftraege };
    if (typeof module === 'object' && module.exports) { module.exports = API; return; }

    const L = (d, e) => ((typeof window.getLang === 'function' ? window.getLang() : 'de') === 'en' ? e : d);
    const esc = (s) => String(s == null ? '' : s).replace(/[&<>"']/g, (c) => '&#' + c.charCodeAt(0) + ';');
    const euro = (x) => (Number(x) || 0).toFixed(2).replace('.', L(',', '.')) + ' €';
    const AB = () => window.ArchetypBox || {};
    const uid = () => (window.auth && window.auth.currentUser && window.auth.currentUser.uid) || '';
    const merker = (n) => 'tausch-' + n + ':' + uid();
    const lies = (n) => { try { return JSON.parse(localStorage.getItem(merker(n)) || 'null'); } catch (_) { return null; } };
    const schreib = (n, x) => { try { if (x) localStorage.setItem(merker(n), JSON.stringify(x)); else localStorage.removeItem(merker(n)); } catch (_) { /* ohne Speicher gilt die Markierung bis zum Neuladen */ } };
    const WAHL = { raus: new Map(), rein: new Map() }, preise = new Map(), namen = new Map();
    let fuer = null, letzte = null, laeuft = false;
    const LISTE = { raus: 'tradelist', rein: 'wishlist' };
    const menge = (art, id) => (art === 'raus' ? (window.userTradelist && window.userTradelist.has(id) ? (window.userTradelistCounts && window.userTradelistCounts.get(id)) || 1 : 0)
        : (window.userWishlist && window.userWishlist.has(id) ? (window.userWishlistCounts && window.userWishlistCounts.get(id)) || 1 : 0));
    function laden() {
        if (fuer === uid()) return;
        fuer = uid(); const w = lies('wahl') || {};
        for (const a of ['raus', 'rein']) { WAHL[a].clear(); (Array.isArray(w[a]) ? w[a] : []).forEach((x) => { if (Array.isArray(x) && x[1] > 0) WAHL[a].set(x[0], x[1]); }); }
        letzte = lies('letzte'); if (letzte && !(Date.now() - letzte.am < FRIST)) letzte = null;
    }
    const merke = () => schreib('wahl', WAHL.raus.size || WAHL.rein.size ? { raus: [...WAHL.raus], rein: [...WAHL.rein] } : null);
    const stand = (art) => summe(WAHL[art], (id) => menge(art, id), (id) => preise.get(art + id) || 0);

    /* ---------- Markieren auf der Kachel ---------- */
    function inhalt(art, id) {
        const m = menge(art, id), n = Math.min(WAHL[art].get(id) || 0, m), name = namen.get(id) || id.split('|')[0];
        if (!n) return '<button type="button" class="tz-an" data-tz-tat="1" aria-label="' + esc(name + ': ' + L('markieren', 'mark')) + '">' + L('Markieren', 'Mark') + '</button>';
        return '<button type="button" data-tz-tat="-1" aria-label="' + esc(name + ': ' + L('eine weniger', 'one less')) + '">−</button><b>' + n + '/' + m + '</b><button type="button" data-tz-tat="1"' + (n >= m ? ' disabled' : '') + ' aria-label="' + esc(name + ': ' + L('eine mehr', 'one more')) + '">+</button>';
    }
    function knopf(art, id, preis, name) {
        laden(); preise.set(art + id, Number(preis) || 0); namen.set(id, name || '');
        return '<div class="tz-zeile' + (WAHL[art].get(id) ? ' tz-markiert' : '') + '" data-tz="' + art + '" data-tz-id="' + esc(id) + '">' + inhalt(art, id) + '</div>';
    }
    document.addEventListener('click', (e) => {
        const k = e.target.closest && e.target.closest('[data-tz-tat]'); if (!k) return;
        const z = k.closest('[data-tz]'), art = z.dataset.tz, id = z.dataset.tzId, n = Math.min(menge(art, id), Math.max(0, (WAHL[art].get(id) || 0) + Number(k.dataset.tzTat)));
        if (n) WAHL[art].set(id, n); else WAHL[art].delete(id);
        merke(); z.classList.toggle('tz-markiert', n > 0); z.innerHTML = inhalt(art, id); leiste(art);
    });

    /* ---------- Leiste über der Liste ---------- */
    function leiste(art) {
        laden();
        const grid = document.getElementById(LISTE[art] + '-grid'), text = document.getElementById(LISTE[art] + '-search-results'); if (!grid) return;
        let l = document.getElementById('tz-leiste-' + art);
        if (!l) { l = document.createElement('div'); l.id = 'tz-leiste-' + art; l.className = 'tz-leiste'; l.setAttribute('role', 'status'); grid.before(l); l.addEventListener('click', (e) => { const k = e.target.closest('[data-tz-leiste]'); if (k) ({ fertig: uebersicht, leer: () => leeren(art), undo: rueckgaengig, weg: () => { letzte = null; schreib('letzte', null); leisten(); } })[k.dataset.tzLeiste](); }); }
        const s = stand(art), g = stand(art === 'raus' ? 'rein' : 'raus'); if (text) text.hidden = s.karten > 0;
        const teil = (w, t) => '<span><b>' + t + '</b> ' + w.karten + ' ' + (w.karten === 1 ? L('Karte', 'card') : L('Karten', 'cards')) + ' · ' + euro(w.wert) + (w.ohne ? ' <small>(' + w.ohne + L(' ohne Preis', ' without price') + ')</small>' : '') + '</span>';
        const WEG = L('Geht weg:', 'Going out:'), DAZU = L('Kommt dazu:', 'Coming in:');
        if (s.karten) l.innerHTML = '<div class="tz-summen">' + teil(s, art === 'raus' ? WEG : DAZU) + (g.karten ? teil(g, art === 'raus' ? DAZU : WEG) : '') + '</div><div class="tz-knoepfe"><button type="button" class="btn btn-outline" data-tz-leiste="leer">' + L('Abwählen', 'Clear') + '</button><button type="button" class="btn btn-primary" data-tz-leiste="fertig">' + L('Abschließen', 'Complete') + '</button></div>';
        else if (letzte) l.innerHTML = '<div class="tz-summen"><span>' + esc(letzte.text) + '</span></div><div class="tz-knoepfe"><button type="button" class="btn btn-outline" data-tz-leiste="weg">' + L('Ausblenden', 'Hide') + '</button><button type="button" class="btn btn-primary" data-tz-leiste="undo">' + L('Rückgängig', 'Undo') + '</button></div>';
        else l.innerHTML = '';
        l.hidden = !l.innerHTML;
    }
    const leisten = () => { leiste('raus'); leiste('rein'); };
    function leeren(art) { WAHL[art].clear(); merke(); document.querySelectorAll('[data-tz="' + art + '"]').forEach((z) => { z.classList.remove('tz-markiert'); z.innerHTML = inhalt(art, z.dataset.tzId); }); leisten(); }

    /* ---------- Bestand ---------- */
    const karteVon = (m, id) => (m instanceof Map && m.get(id)) || 0;
    function ist(feld, id, key) {
        if (feld === 'tausch') return menge('raus', id);
        if (feld === 'wunsch') return menge('rein', id);
        if (feld === 'normal') return karteVon(window.userCollectionCounts, id);
        if (feld === 'reverse') return karteVon(window.userCollectionReverseCounts, id);
        return (karteVon(window.userCollectionVariantCounts, id) || {})[key] || 0;
    }
    /** Alle Felder in einem Zug ins Konto, erst danach in die Anzeige: lehnt der Server ab, hat sich nichts geändert. */
    async function speichere(felder, boxen, binder) {
        const FV = firebase.firestore.FieldValue, ref = window.db.collection('users').doc(uid()), b = window.db.batch();
        const a = auftraege(felder), werte = a.zahlen.flatMap((z) => [countFieldRef(...z.pfad), z.wert === null ? FV.delete() : z.wert]);
        if (werte.length) b.update(ref, ...werte);
        Object.keys(a.rein).forEach((l) => b.update(ref, l, FV.arrayUnion(...a.rein[l])));
        Object.keys(a.raus).forEach((l) => b.update(ref, l, FV.arrayRemove(...a.raus[l])));
        boxen.concat(binder).forEach((x) => b.set(x.ref, x.daten));
        await b.commit();
        AB().boxenUebernehmen(boxen); if (window.Binder) window.Binder.uebernehmen(binder);
        const setze = (mapName, setName, f) => { if (!(window[mapName] instanceof Map)) window[mapName] = new Map(); if (f.nach > 0) window[mapName].set(f.id, f.nach); else window[mapName].delete(f.id); if (setName) { if (!(window[setName] instanceof Set)) window[setName] = new Set(); if (f.nach > 0) window[setName].add(f.id); else window[setName].delete(f.id); } };
        felder.forEach((f) => {
            if (f.feld === 'tausch') setze('userTradelistCounts', 'userTradelist', f); else if (f.feld === 'wunsch') setze('userWishlistCounts', 'userWishlist', f);
            else if (f.feld === 'normal') setze('userCollectionCounts', 'userCollection', f); else if (f.feld === 'reverse') setze('userCollectionReverseCounts', null, f);
            else { if (!(window.userCollectionVariantCounts instanceof Map)) window.userCollectionVariantCounts = new Map(); const m = Object.assign({}, window.userCollectionVariantCounts.get(f.id) || {}); if (f.nach > 0) m[f.key] = f.nach; else delete m[f.key]; if (Object.keys(m).length) window.userCollectionVariantCounts.set(f.id, m); else window.userCollectionVariantCounts.delete(f.id); }
        });
    }
    function zeichneAlles() {
        for (const f of ['filterTradelist', 'filterWishlist', 'filterCollection']) { try { if (typeof window[f] === 'function') window[f](); } catch (e) { console.warn('[Tausch]', f, e && e.message); } }
        if (typeof window.renderCardDatabase === 'function' && window.filteredCardsData) window.renderCardDatabase(window.filteredCardsData, { scrollToTop: false, wishlistUpdate: true });
        leisten();
    }

    /* ---------- Übersicht und Buchung ---------- */
    /**
     * Boxen und Binder frisch vom Server, weil sie als ganzes Dokument geschrieben werden (zweites Gerät). Antwortet er nicht, wird
     * nicht gebucht. Die Listen selbst haben den Stand vom Öffnen der Seite, wie überall sonst im Profil.
     */
    async function frisch(sets) {
        if (navigator.onLine === false) throw new Error('offline');
        if (window.Binder) await window.Binder.laden(true, true);
        await AB().boxenLaden(true, true); await AB().variantenLaden(sets);
    }
    const sage = (t, art) => { if (typeof window.showToast === 'function') window.showToast(t, art); };
    async function uebersicht() {
        if (!uid()) { if (typeof requireSignIn === 'function') requireSignIn(); return; }
        if (laeuft || document.getElementById('tzDialog')) return;
        const listeVon = (art) => [...WAHL[art]].map(([id, n]) => ({ id, n: Math.min(n, menge(art, id)) })).filter((x) => x.n > 0), raus = listeVon('raus'), rein = listeVon('rein'), A = AB();
        if (!raus.length && !rein.length) return;
        laeuft = true;
        try { await frisch(raus.concat(rein).map((x) => window.KartenStempel.teile(x.id).set.toUpperCase())); }
        catch (e) { console.warn('[Tausch] laden', e && e.message); sage(L('Boxen und Binder ließen sich nicht laden. Versuch es mit Netz noch einmal.', 'Boxes and binders could not be loaded. Try again with a connection.'), 'error'); return; }
        finally { laeuft = false; }
        // Druck ohne Grundfassung: vorgewählt ist die Fassung, die es gibt, nicht „Normal“
        rein.forEach((x) => { x.wahl = /\|PPS\d/.test(x.id) ? [] : A.fassungen(x.id); x.key = !x.wahl.length || x.wahl.some((y) => y.key === 'n') ? 'n' : x.wahl[0].key; });
        const d = document.createElement('div'); d.className = 'abx-dialog'; d.id = 'tzDialog'; d.setAttribute('role', 'dialog'); d.setAttribute('aria-modal', 'true'); d.setAttribute('aria-labelledby', 'tzTitel');
        document.body.appendChild(d);
        let plan = null, boxen = [];
        const zu = () => { d.remove(); document.removeEventListener('keydown', taste); }, taste = (e) => { if (e.key === 'Escape' && !laeuft) zu(); };
        document.addEventListener('keydown', taste);
        const titel = (x) => { const t = window.KartenStempel.teile(x.id); return esc((namen.get(x.id) || x.id.split('|')[0]) + ' ' + t.set + ' ' + t.number + (t.variante ? ' · ' + (A.variantenName ? A.variantenName(t.variante, L(true, false)) : t.variante) : '')); };
        function zeichne() {
            raus.forEach((x) => { x.ort = A.bestandOrt(x.id); }); rein.forEach((x) => { x.ort = A.bestandOrt(x.key === 'n' ? x.id : A.tauschId(x.id, x.key)); });
            plan = plane(raus, rein, ist, (id) => A.boxStellen(id).reduce((a, s) => a + s.n, 0));
            boxen = plan.boxen.flatMap((b) => { let rest = b.n; return A.boxStellen(b.id).map((s) => { const n = Math.min(rest, s.n); rest -= n; return Object.assign({}, s, { id: b.id, n }); }).filter((s) => s.n > 0); });
            const binder = window.Binder ? window.Binder.stellen(plan.binder) : [];
            const pfeil = (feld, x) => { const o = feld === 'tausch' || feld === 'wunsch' ? { art: feld, id: x.id, key: '' } : x.ort, f = plan.felder.find((y) => y.feld === o.art && y.id === o.id && y.key === (o.key || '')); return f ? f.von + ' → ' + f.nach : String(ist(o.art, o.id, o.key)); };
            const zeile = (x, art) => {
                const t = art === 'raus' ? [L('Tauschliste ', 'Trade list ') + pfeil('tausch', x), L('Sammlung ', 'Collection ') + pfeil('s', x)].concat(boxen.filter((b) => b.id === x.id).map((b) => b.name + ' −' + b.n), binder.filter((b) => b.fuer === x.id).map((b) => L('Sammelbinder ', 'Binder ') + '„' + b.name + '“ −' + b.n))
                    : [L('Sammlung ', 'Collection ') + pfeil('s', x), L('Wunschliste ', 'Wishlist ') + pfeil('wunsch', x)];
                const f = art === 'rein' ? x.wahl : [], einzig = f.length === 1 && f[0].key !== 'n' ? ' · ' + esc(f[0].name) : '';
                return '<li><b>' + x.n + '× ' + titel(x) + einzig + '</b>' + (f.length > 1 ? '<select data-tz-fassung="' + rein.indexOf(x) + '" aria-label="' + L('Fassung', 'Version') + '">' + f.map((y) => '<option value="' + esc(y.key) + '"' + (y.key === x.key ? ' selected' : '') + '>' + esc(y.name) + '</option>').join('') + '</select>' : '') + '<small>' + t.map(esc).join(' · ') + '</small></li>';
            };
            const block = (l, art, h) => (l.length ? '<h4>' + h + ' · ' + euro(stand(art).wert) + '</h4><ul>' + l.map((x) => zeile(x, art)).join('') + '</ul>' : '');
            d.innerHTML = '<div class="abx-dialog-inhalt tz-dialog"><h3 id="tzTitel">' + L('Das wird gebucht', 'This will be booked') + '</h3>' + block(raus, 'raus', L('Geht weg', 'Going out')) + block(rein, 'rein', L('Kommt dazu', 'Coming in'))
                + '<div class="abx-dialog-fuss"><button type="button" class="btn btn-outline" data-tz-zu>' + L('Abbrechen', 'Cancel') + '</button><button type="button" class="btn btn-primary" data-tz-los>' + L('Buchen', 'Book') + '</button></div></div>';
            d.querySelector('[data-tz-los]').focus();
        }
        d.addEventListener('change', (e) => { const i = e.target.dataset && e.target.dataset.tzFassung; if (i !== undefined) { rein[+i].key = e.target.value; zeichne(); } });
        d.addEventListener('click', async (e) => {
            if (laeuft) return; if (e.target === d || e.target.closest('[data-tz-zu]')) { zu(); return; }
            if (!e.target.closest('[data-tz-los]')) return;
            laeuft = true; e.target.closest('button').disabled = true;
            try {
                const binder = window.Binder ? window.Binder.stellen(plan.binder) : [];
                await speichere(plan.felder, A.boxenBerechnen(boxen, -1), window.Binder ? window.Binder.berechnen(binder, -1) : []);
                const z = (l) => l.reduce((a, x) => a + x.n, 0), teile = [z(raus) ? z(raus) + L(' weg', ' out') : '', z(rein) ? z(rein) + L(' dazu', ' in') : ''].filter(Boolean);
                letzte = { am: Date.now(), felder: plan.felder, boxen, binder, text: L('Gebucht: ', 'Booked: ') + teile.join(', ') }; schreib('letzte', letzte);
                WAHL.raus.clear(); WAHL.rein.clear(); merke(); zu(); zeichneAlles();
            } catch (f) { console.error('[Tausch] buchen', f); sage(L('Nicht gebucht, es hat sich nichts geändert.', 'Not booked, nothing has changed.'), 'error'); e.target.closest('button').disabled = false; }
            laeuft = false;
        });
        zeichne();
    }
    async function rueckgaengig() {
        if (!letzte || laeuft) return; laeuft = true; const l = letzte;
        try {
            await frisch([]);
            // Erst als erledigt merken, dann schreiben: ein zweiter Tipp bucht nie noch einmal zurück
            letzte = null; schreib('letzte', null); leisten();
            try { await speichere(zurueck(l.felder, ist), AB().boxenBerechnen(l.boxen, 1), window.Binder ? window.Binder.berechnen(l.binder, 1) : []); } catch (e) { letzte = l; schreib('letzte', l); throw e; }
            sage(L('Zurückgebucht.', 'Undone.'), 'success');
        } catch (e) { console.error('[Tausch] rückgängig', e); sage(L('Rückgängig ging nicht, es hat sich nichts geändert.', 'Could not undo, nothing has changed.'), 'error'); }
        laeuft = false; zeichneAlles();
    }
    document.addEventListener('languageChanged', () => { leisten(); });
    window.Tausch = Object.assign({ knopf, leiste, uebersicht, rueckgaengig }, API);
})();
