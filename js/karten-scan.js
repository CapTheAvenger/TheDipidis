/*
 * Karte scannen (FE-154, 31.12.2026): nur in der App „The Dipidis“. Die App liest den Text mit der Kamera auf dem Gerät
 * (apps/nativ/KartenScan.swift), hier wird daraus die Karte: Set-Kürzel und Nummer unten auf der Karte, der Name zur
 * Kontrolle. Verbunden wird über (Set, Nummer); der Name allein entscheidet nie. Im Browser tut die Datei nichts.
 */
(function () {
    'use strict';
    // Was die Texterkennung verwechselt, wird auf beiden Seiten gleich geschrieben
    const grob = (s) => String(s).toUpperCase().replace(/[O]/g, '0').replace(/[IL|]/g, '1').replace(/S/g, '5').replace(/B/g, '8').replace(/Z/g, '2').replace(/G/g, '6');
    const glatt = (s) => String(s || '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^a-z0-9]+/g, ' ').trim();
    const SPRACHE = '(?:EN|DE|FR|IT|ES|PT|JP)';

    /** Verzeichnis einmal aus der Kartendatenbank bauen. */
    function verzeichnis(karten) {
        const sets = new Map(), jeDruck = new Map(), jeNummer = new Map();
        for (const k of karten || []) {
            if (!k.set || !k.number) continue;
            const nr = String(k.number).replace(/^0+(?=\d)/, '').toUpperCase(), g = grob(k.set);
            if (!sets.has(g)) sets.set(g, new Set());
            sets.get(g).add(k.set);
            jeDruck.set(k.set + ' ' + nr, k);
            if (!jeNummer.has(nr)) jeNummer.set(nr, []);
            jeNummer.get(nr).push(k);
        }
        return { sets, jeDruck, jeNummer, groesse: groessen(karten) };
    }
    /**
     * Die Zahl hinter dem Schrägstrich („052/203“) je Set: die letzte Karte vor den geheimen Drucken. Die Datenbank führt sie
     * nicht, sie folgt aus den Seltenheiten; wo Ultra Rares mal davor, mal dahinter zählen, gelten beide Werte.
     */
    const GEHEIM = /^(?:Art|Special Art|Secret|Rainbow) Rare$/;
    function groessen(karten) {
        const je = new Map();
        for (const k of karten || []) if (k.set && /^\d+$/.test(k.number)) { if (!je.has(k.set)) je.set(k.set, []); je.get(k.set).push([+k.number, k.rarity || '']); }
        const aus = new Map();
        for (const [set, l] of je) {
            const geheim = l.filter((x) => GEHEIM.test(x[1])).map((x) => x[0]), normal = l.filter((x) => !GEHEIM.test(x[1]) && x[1] !== 'Ultra Rare').map((x) => x[0]);
            const w = new Set([geheim.length ? Math.min(...geheim) - 1 : Math.max(...l.map((x) => x[0]))]);
            if (normal.length) { w.add(Math.max(...normal)); w.add(Math.max(...normal) + 1); } // + 1: eine Spezial-Energie als Ultra Rare ganz hinten
            aus.set(set, w);
        }
        return aus;
    }
    /** Steht der Name der Karte (englisch oder deutsch) irgendwo im Gelesenen? */
    function nameGelesen(k, text) {
        return [k.name_en || k.name, k.name_de].filter(Boolean).some((n) => { const w = glatt(n).replace(/ (?:ex|v|vmax|vstar|gx)$/, ''); return (w.length > 2 && (' ' + text + ' ').includes(' ' + w + ' ')) || (w.length > 4 && text.replace(/ /g, '').includes(w.replace(/ /g, ''))); });
    }

    /**
     * Welche Karte ist das? { karte, sicher } oder null. sicher = Set, Nummer und Name passen zusammen; ohne Namen
     * muss dieselbe Karte zweimal hintereinander gelesen werden (macht der Aufrufer).
     */
    function finde(texte, v) {
        // „Evolves from Drakloak“ nennt eine andere Karte
        const alles = (texte || []).join('\n'), name = glatt(alles.replace(/(?:evolves from|entwickelt sich aus)[^\n]*/gi, ' ')), treffer = new Map();
        const nimm = (set, nr) => {
            const k = v.jeDruck.get(set + ' ' + nr.replace(/^0+(?=\d)/, '').toUpperCase());
            if (k) treffer.set(k.set + ' ' + k.number, k);
        };
        const ziffern = (x) => x.replace(/[Oo]/g, '0').replace(/[Il]/g, '1');
        const paare = [...alles.matchAll(/(?:^|[^\d/])([0-9OIl]{1,3})\s*\/\s*([0-9OIl]{2,3})/g)].map((m) => [ziffern(m[1]), ziffern(m[2])]), nummern = paare.map((x) => x[0]);
        // „TWM DE 130/167“, „SVP EN 085“, auch über zwei Zeilen: jedes Kürzel, das es gibt, mit jeder Nummer
        const kuerzel = new Set();
        for (const m of alles.toUpperCase().matchAll(new RegExp('(?:^|[^A-Z0-9])([A-Z0-9]{2,4})(?=\\s*' + SPRACHE + '\\b|\\s+[0-9O]{1,3}\\s*/)', 'g'))) for (const s of v.sets.get(grob(m[1])) || []) kuerzel.add(s);
        for (const m of alles.toUpperCase().matchAll(new RegExp('(?:^|[^A-Z0-9])([A-Z0-9]{2,4})\\s*' + SPRACHE + '\\s*([0-9]{3})(?![0-9/])', 'g'))) for (const s of v.sets.get(grob(m[1])) || []) nimm(s, m[2]); // Promos ohne „/“
        for (const s of kuerzel) for (const n of nummern) nimm(s, n);
        let liste = [...treffer.values()];
        const mitName = liste.filter((k) => nameGelesen(k, name));
        if (mitName.length === 1) return { karte: mitName[0], sicher: true };
        // Ohne passenden Namen keine Karte: eine einzige falsch gelesene Ziffer trifft sonst eine andere
        const passt = (k, von) => (v.groesse.get(k.set) || new Set()).has(+von);
        liste = [];
        // Kürzel nicht gelesen (ältere Karten tragen keins): Nummer, Name und die Größe des Sets müssen auf genau eine Karte zeigen
        if (!liste.length) {
            const jede = (l) => { const e = [...new Map(l.filter((k) => nameGelesen(k, name)).map((k) => [k.set + ' ' + k.number, k])).values()]; return e.length === 1 ? { karte: e[0], sicher: false } : null; };
            const mitNr = (n) => v.jeNummer.get(n.replace(/^0+(?=\d)/, '')) || [];
            if (paare.length) return jede(paare.flatMap(([n, von]) => mitNr(n).filter((k) => passt(k, von))));
            // Promos: Nummer allein in ihrer Zeile, das Kürzel oft verklebt („HFSVPENP“)
            const oben = alles.toUpperCase(), promo = [...v.sets.values()].flatMap((x) => [...x]).filter((x) => /^[A-Z]{2}P$/.test(x) && oben.includes(x));
            return jede([...alles.matchAll(/^\D{0,12}(\d{3})\D{0,3}$/gm)].flatMap((m) => mitNr(m[1])).filter((k) => promo.includes(k.set)));
        }
        return null;
    }
    const API = { finde, verzeichnis };
    if (typeof module === 'object' && module.exports) { module.exports = API; return; }

    const A = window.DipidisApp, P = window.Capacitor && window.Capacitor.Plugins && window.Capacitor.Plugins.KartenScan;
    // In einer älteren App fehlt der Teil, der liest: dann gibt es auch keinen Knopf
    if (!A || A.app !== 'dipidis' || !P) return;
    const de = () => (typeof window.getLang === 'function' ? window.getLang() : 'de') !== 'en';
    const T = {
        knopf: () => (de() ? 'Karte scannen' : 'Scan a card'),
        halte: () => (de() ? 'Karte ganz ins Bild halten, vor allem die Zeile mit Set und Nummer unten' : 'Fit the whole card in view, especially the line with set and number at the bottom'),
        nichts: () => (de() ? 'Nicht erkannt. Halte die Karte gerade und nah ins Licht.' : "Couldn't read it. Hold the card straight, close and in good light."),
        kamera: () => (de() ? 'Ohne Kamera geht das nicht. Erlaube sie in den iPhone-Einstellungen unter „The Dipidis“.' : 'This needs the camera. Allow it in iPhone Settings under “The Dipidis”.'),
        laedt: () => (de() ? 'Die Karten laden noch, gleich noch einmal.' : 'Cards are still loading, try again in a moment.'),
        fertig: () => (de() ? 'Fertig' : 'Done'),
    };
    const melde = (t) => { if (typeof window.showNotification === 'function') window.showNotification(t, 'error'); };
    const zeige = (k) => {
        if (navigator.vibrate) navigator.vibrate(30);
        const bild = k.image_url || '', name = k.name_en || k.name || '';
        if (typeof window.showImageView === 'function') window.showImageView(bild, name, k.cardmarket_url || '', k.set, k.number);
        else if (typeof window.showSingleCard === 'function') window.showSingleCard(bild, name, { card_name: name, image_url: bild, set_code: k.set, set_number: k.number });
    };
    let v = null, vonListe = null, vonAnzahl = 0, hoerer = [], laeuft = false;
    const aus = () => { laeuft = false; hoerer.forEach((h) => h && h.remove && h.remove()); hoerer = []; };
    async function vomFoto() {
        const wahl = document.createElement('input'); wahl.type = 'file'; wahl.accept = 'image/*'; wahl.setAttribute('capture', 'environment');
        wahl.onchange = () => {
            const l = new FileReader();
            l.onload = async () => { try { if (!bereit()) { melde(T.laedt()); return; } const e = finde((await P.lies({ bild: String(l.result).split(',')[1] })).texte, v); if (e) zeige(e.karte); else melde(T.nichts()); } catch (_) { melde(T.nichts()); } };
            if (wahl.files[0]) l.readAsDataURL(wahl.files[0]);
        };
        wahl.click();
    }
    /** Verzeichnis der geladenen Karten. Zuerst sind nur die Standard-Karten da, der Rest lädt nach: dann neu aufbauen. */
    function bereit() {
        if (!v || vonListe !== window.allCardsDatabase || vonAnzahl !== (vonListe || []).length) { vonListe = window.allCardsDatabase; vonAnzahl = (vonListe || []).length; v = verzeichnis(vonListe); }
        if (!v.jeDruck.size) v = null;
        return v;
    }
    /** vomWidget: die Kamera geht sofort auf, auch wenn die Karten noch laden; gelesen wird, sobald sie da sind. */
    async function scanne(vomWidget) {
        if (laeuft) return; // Doppeltipp
        if (!bereit() && !vomWidget) { melde(T.laedt()); return; }
        aus();
        laeuft = true;
        let letzte = '', fertig = false;
        hoerer = [await P.addListener('texte', async (e) => {
            const f = !fertig && bereit() && finde(e.texte, v);
            if (!f) return;
            const id = f.karte.set + ' ' + f.karte.number;
            if (!f.sicher && letzte !== id) { letzte = id; return; }
            fertig = true; aus(); await P.stopp(); zeige(f.karte);
        }), await P.addListener('zu', aus)];
        try { const r = await P.start({ text: T.halte(), schliessen: T.fertig() }); if (!r.live) { aus(); vomFoto(); } }
        catch (e) { aus(); melde(/kamera/.test(String(e && e.message)) ? T.kamera() : T.nichts()); }
    }
    const einbauen = () => {
        const feld = document.getElementById('cardSearch');
        if (!feld || document.getElementById('kartenScanKnopf')) return;
        const b = document.createElement('button');
        b.type = 'button'; b.id = 'kartenScanKnopf'; b.className = 'cards-filters-toggle'; b.style.display = 'block'; b.textContent = '📷 ' + T.knopf();
        b.addEventListener('click', () => scanne());
        feld.parentElement.insertAdjacentElement('afterend', b);
        document.addEventListener('languageChanged', () => { b.textContent = '📷 ' + T.knopf(); });
    };
    if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', einbauen); else einbauen();
    // FE-157: das Widget „Karte scannen“ öffnet die App mit diesem Merker (js/app-bruecke.js). Er gilt eine Minute und einmal.
    function vomWidget() {
        let wann = 0;
        try { wann = +sessionStorage.getItem('karten-scan-start') || 0; sessionStorage.removeItem('karten-scan-start'); } catch (_) { /* ohne Speicher */ }
        if (wann && Date.now() - wann < 60000) scanne(true);
    }
    window.addEventListener('dipidis-scan', vomWidget);
    if (document.readyState === 'complete') vomWidget(); else window.addEventListener('load', vomWidget);
    window.KartenScan = Object.assign({ scanne }, API);
})();
