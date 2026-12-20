/*
 * FE-125 Hall of Fame (Hausi 19.12.2026, Vergleich FE-125, „Top“).
 *
 * Je Meta die Majors vom neuesten zum aeltesten. Je Turnier die Archetypen
 * nach bester Platzierung; ein Klick zeigt die drei besten Listen dieses
 * Archetyps im Turnier. Oben die Konsens-Liste des Metas je Archetyp
 * (gerechnet vom Deckbau-Motor „Most consistent“, scripts/build_hall_of_fame.js).
 * Jede Liste: Umschalter „Text | Bild“, „Als Text kopieren“, „Als Bild kopieren“.
 *
 * Daten: data/hall_of_fame/index.json und data/hall_of_fame/<META>.json.
 */
(function (global) {
    'use strict';

    const BASIS = 'data/hall_of_fame/';
    const SPEICHER_META = 'hofMetaV1';
    const ARCH_SICHTBAR = 12;

    let index = null;
    let daten = null;            // aktuelles Meta
    let metaWahl = '';
    let offen = null;            // { turnier, archetyp }
    let offenAlle = {};          // turnier-id -> true (alle Archetypen zeigen)
    let konsensWahl = '';
    let ansicht = {};            // listen-schluessel -> 'text' | 'bild'
    let laedt = null;

    function tx(k, v, fb) {
        let s = '';
        try { s = typeof global.t === 'function' ? global.t(k) : ''; } catch (_) { s = ''; }
        if (!s || s === k) s = fb == null ? k : fb;
        return String(s).replace(/\{(\w+)\}/g, (m, x) => (v && v[x] != null ? v[x] : m));
    }
    function esc(s) {
        return String(s == null ? '' : s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
    }
    function jsArg(s) { return esc(JSON.stringify(String(s == null ? '' : s))); }
    function lesen(k, fb) { try { const v = localStorage.getItem(k); return v == null ? fb : JSON.parse(v); } catch (_) { return fb; } }
    function schreiben(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch (_) { /* egal */ } }
    function datumDe(iso) {
        const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(String(iso || ''));
        return m ? m[3] + '.' + m[2] + '.' + m[1] : String(iso || '');
    }
    function host() { return document.getElementById('hallOfFameHost'); }

    /** Kartengruppe fuer Text, Bild und Kopie: Pokemon, Trainer, Energie. */
    function gruppe(typ, name) {
        const t = String(typ || '').toLowerCase();
        if (/ energy$/i.test(String(name || '')) || /energy/.test(t)) return 'energie';
        if (/supporter|item|tool|stadium|trainer/.test(t)) return 'trainer';
        if (/basic|stage|mega|vstar|vmax|v-union|vunion|level up|ex|^v$|pokemon|pokémon|break|legend|restored/.test(t)) return 'pokemon';
        return 'trainer';
    }
    const GRUPPEN = [['pokemon', 'Pokémon'], ['trainer', 'Trainer'], ['energie', 'Energy']];

    function gruppiert(karten) {
        const g = { pokemon: [], trainer: [], energie: [] };
        (karten || []).forEach((k) => g[gruppe(k[0], k[1])].push(k));
        return g;
    }

    /** Text im Limitless-/PTCGL-Format (die Kopfzeilen bleiben englisch, sonst liest PTCGL sie nicht). */
    function listeAlsText(karten) {
        const g = gruppiert(karten);
        return GRUPPEN.filter(([k]) => g[k].length).map(([k, kopf]) => {
            const summe = g[k].reduce((s, c) => s + (Number(c[4]) || 0), 0);
            return kopf + ': ' + summe + '\n' + g[k].map((c) => c[4] + ' ' + c[1] + (c[2] ? ' ' + c[2] + ' ' + c[3] : '')).join('\n');
        }).join('\n\n');
    }

    function bildUrl(set, nr) {
        try {
            if (typeof global.getCanonicalCardRecord === 'function') {
                const r = global.getCanonicalCardRecord(set, nr);
                if (r && r.image_url) return r.image_url;
            }
        } catch (_) { /* weiter ohne Bild */ }
        return '';
    }

    function textHtml(karten) {
        const g = gruppiert(karten);
        const kopfDe = { pokemon: 'Pokémon', trainer: 'Trainer', energie: tx('hof.energie', null, 'Energie') };
        return GRUPPEN.filter(([k]) => g[k].length).map(([k]) => {
            const summe = g[k].reduce((s, c) => s + (Number(c[4]) || 0), 0);
            return '<div class="hof-gruppe">' + esc(kopfDe[k]) + ' (' + summe + ')</div>'
                + g[k].map((c) => '<div class="hof-zeile"><span>' + esc(c[4]) + ' ' + esc(c[1]) + '</span><span class="hof-druck">'
                    + esc(c[2] ? c[2] + ' ' + c[3] : '') + '</span></div>').join('');
        }).join('');
    }

    function bildHtml(karten) {
        const g = gruppiert(karten);
        const alle = g.pokemon.concat(g.trainer, g.energie);
        return '<div class="hof-bild">' + alle.map((c) => {
            const url = bildUrl(c[2], c[3]);
            const titel = esc(c[4] + ' ' + c[1] + (c[2] ? ' (' + c[2] + ' ' + c[3] + ')' : ''));
            return '<div class="hof-karte compact-card" title="' + titel + '">'
                + (url ? '<img src="' + esc(url) + '" alt="' + titel + '" loading="lazy" onerror="this.remove()">' : '')
                + '<span class="hof-karte-name">' + esc(c[1]) + '</span>'
                + '<span class="hof-karte-zahl compact-badge">' + esc(c[4]) + '</span></div>';
        }).join('') + '</div>';
    }

    /** Eine Liste mit Umschalter, Inhalt und Kopierknoepfen. */
    function listeHtml(schluessel, kopf, unter, karten, extraKlasse) {
        const modus = ansicht[schluessel] === 'bild' ? 'bild' : 'text';
        return '<div class="hof-liste ' + (extraKlasse || '') + '" data-hof-liste="' + esc(schluessel) + '">'
            + '<div class="hof-liste-kopf"><div class="hof-liste-titel">' + kopf + (unter ? '<div class="hof-liste-unter">' + unter + '</div>' : '') + '</div>'
            + '<div class="hof-umschalter" role="group" aria-label="' + esc(tx('hof.ansicht', null, 'Ansicht')) + '">'
            + '<button type="button" class="' + (modus === 'text' ? 'is-an' : '') + '" aria-pressed="' + (modus === 'text') + '" onclick="HallOfFame.modus(' + jsArg(schluessel) + ',\'text\')">' + esc(tx('hof.text', null, 'Text')) + '</button>'
            + '<button type="button" class="' + (modus === 'bild' ? 'is-an' : '') + '" aria-pressed="' + (modus === 'bild') + '" onclick="HallOfFame.modus(' + jsArg(schluessel) + ',\'bild\')">' + esc(tx('hof.bild', null, 'Bild')) + '</button>'
            + '</div></div>'
            + '<div class="hof-liste-inhalt">' + (modus === 'bild' ? bildHtml(karten) : textHtml(karten)) + '</div>'
            + '<div class="hof-knoepfe">'
            + '<button type="button" class="btn btn-secondary" onclick="HallOfFame.textKopieren(' + jsArg(schluessel) + ')">' + esc(tx('hof.textKopieren', null, 'Als Text kopieren')) + '</button>'
            + '<button type="button" class="btn btn-secondary" onclick="HallOfFame.bildKopieren(' + jsArg(schluessel) + ')">' + esc(tx('hof.bildKopieren', null, 'Als Bild kopieren')) + '</button>'
            + '</div></div>';
    }

    /** Alle Listen der aktuellen Ansicht, damit Kopieren sie per Schluessel findet. */
    let listenIndex = {};

    function icon(name) {
        // FE-127: Archetypen alter Formate bringen ihre Bilder in der
        // Datei mit (aus den Pokemon ihrer Listen); eine leere Liste heisst
        // "kein Bild", dann bleibt der Anfangsbuchstabe — nie geraten.
        const eigene = daten && daten.icons ? daten.icons[name] : undefined;
        if (Array.isArray(eigene)) {
            const ai = global.ArchetypeIcons;
            if (eigene.length && ai && typeof ai.slugIconHtml === 'function') {
                const h = eigene.map((s) => ai.slugIconHtml(s, { size: 'sm' })).join('');
                if (h) return '<span class="hof-icon"><span class="tcg-pokemon-icon-group tcg-pokemon-icon-group--inline">' + h + '</span></span>';
            }
            return '<span class="hof-icon hof-icon-leer" aria-hidden="true">' + esc(String(name || '?').trim().charAt(0)) + '</span>';
        }
        try {
            if (global.ArchetypeIcons && typeof global.ArchetypeIcons.getIconHtml === 'function') {
                const h = global.ArchetypeIcons.getIconHtml(name, { size: 'sm', layout: 'inline' });
                if (h) return '<span class="hof-icon">' + h + '</span>';
            }
        } catch (_) { /* ohne Bild */ }
        return '<span class="hof-icon hof-icon-leer" aria-hidden="true">' + esc(String(name || '?').trim().charAt(0)) + '</span>';
    }

    function konsensHtml() {
        const k = daten && daten.konsens ? daten.konsens : {};
        const namen = Object.keys(k).sort((a, b) => (k[b].listen || 0) - (k[a].listen || 0) || a.localeCompare(b));
        if (!namen.length) return '';
        if (!konsensWahl || !k[konsensWahl]) konsensWahl = namen[0];
        const eintrag = k[konsensWahl];
        const sch = 'konsens|' + metaWahl + '|' + konsensWahl;
        listenIndex[sch] = { titel: konsensWahl + ' · ' + tx('hof.konsens', null, 'Konsens-Liste') + ' ' + metaWahl, karten: eintrag.karten };
        const auswahl = '<select id="hofKonsensWahl" class="hof-auswahl" aria-label="' + esc(tx('hof.konsensArchetyp', null, 'Archetyp der Konsens-Liste')) + '" onchange="HallOfFame.konsens(this.value)">'
            + namen.map((n) => '<option value="' + esc(n) + '"' + (n === konsensWahl ? ' selected' : '') + '>' + esc(n) + ' (' + (k[n].listen || 0) + ')</option>').join('') + '</select>';
        return '<section class="hof-konsens"><div class="hof-konsens-kopf"><h3>' + esc(tx('hof.konsensTitel', null, 'Konsens-Liste des Metas')) + '</h3>' + auswahl + '</div>'
            + '<p class="hof-hinweis">' + esc(tx('hof.konsensHinweis', { n: eintrag.listen || 0, meta: metaWahl },
                'Aus {n} Major-Listen in {meta} gerechnet, wie der Deckbau „Most consistent“ – so wurde sie nie gespielt.')) + '</p>'
            + listeHtml(sch, icon(konsensWahl) + ' ' + esc(konsensWahl), '', eintrag.karten, 'hof-liste-konsens') + '</section>';
    }

    function turnierHtml(t) {
        const zeigen = offenAlle[t.id] ? t.archetypen : t.archetypen.slice(0, ARCH_SICHTBAR);
        const info = [datumDe(t.datum), t.spieler ? tx('hof.spieler', { n: t.spieler }, '{n} Spieler') : '',
            tx('hof.listen', { n: t.listen }, '{n} Listen'), tx('hof.archetypen', { n: t.archetypen.length }, '{n} Archetypen')].filter(Boolean).join(' · ');
        let html = '<section class="hof-turnier" id="hof-t-' + esc(t.id) + '"><div class="hof-turnier-kopf"><h3>' + esc(t.name) + '</h3><span>' + esc(info) + '</span></div>'
            + '<div class="hof-archetypen">' + zeigen.map((a) => {
                const an = offen && offen.turnier === t.id && offen.archetyp === a.name;
                return '<button type="button" class="hof-arch' + (an ? ' is-an' : '') + '" aria-expanded="' + an + '" onclick="HallOfFame.oeffnen(' + jsArg(t.id) + ',' + jsArg(a.name) + ')">'
                    + icon(a.name) + '<span class="hof-arch-text"><span class="hof-arch-name">' + esc(a.name) + '</span><span class="hof-arch-info">'
                    + esc(tx('hof.besterPlatz', { p: a.bester, n: a.listen }, 'bester Platz {p} · {n} Listen')) + '</span></span></button>';
            }).join('') + '</div>';
        if (t.archetypen.length > ARCH_SICHTBAR) {
            html += '<button type="button" class="hof-mehr" onclick="HallOfFame.alle(' + jsArg(t.id) + ')">'
                + esc(offenAlle[t.id] ? tx('hof.weniger', null, 'Weniger anzeigen') : tx('hof.alleZeigen', { n: t.archetypen.length }, 'Alle {n} Archetypen anzeigen')) + '</button>';
        }
        if (offen && offen.turnier === t.id) {
            const a = t.archetypen.find((x) => x.name === offen.archetyp);
            if (a) {
                html += '<div class="hof-listen">' + a.top.map((l) => {
                    const sch = 'liste|' + t.id + '|' + a.name + '|' + l.platz + '|' + l.spieler;
                    listenIndex[sch] = { titel: a.name + ' · ' + l.spieler + ' · ' + tx('hof.platz', { p: l.platz }, 'Platz {p}') + ' · ' + t.name, karten: l.karten };
                    const kopf = '<span class="hof-platz">' + esc(l.platz) + '.</span> ' + esc(l.spieler);
                    const unter = esc(a.name + ' · ' + t.name + ' · ' + (l.bilanz || []).join('-'));
                    return listeHtml(sch, kopf, unter, l.karten);
                }).join('') + '</div>';
            }
        }
        return html + '</section>';
    }

    function zeichnen() {
        const h = host();
        if (!h) return;
        if (!index) { h.innerHTML = '<p class="hof-hinweis">' + esc(tx('hof.laedt', null, 'Lade…')) + '</p>'; return; }
        if (!index.metas || !index.metas.length) {
            h.innerHTML = '<p class="hof-hinweis">' + esc(tx('hof.leer', null, 'Noch keine Major-Listen vorhanden.')) + '</p>';
            return;
        }
        listenIndex = {};
        const chips = '<div class="hof-metas" role="group" aria-label="Meta">' + index.metas.map((m) =>
            '<button type="button" class="hof-meta' + (m.meta === metaWahl ? ' is-an' : '') + '" aria-pressed="' + (m.meta === metaWahl) + '" onclick="HallOfFame.meta(' + jsArg(m.meta) + ')">'
            + esc(m.meta) + ' <span>' + esc(m.turniere) + '</span></button>').join('') + '</div>';
        if (!daten || daten.meta !== metaWahl) { h.innerHTML = chips + '<p class="hof-hinweis">' + esc(tx('hof.laedt', null, 'Lade…')) + '</p>'; return; }
        h.innerHTML = chips + konsensHtml() + (daten.turniere || []).map(turnierHtml).join('');
    }

    async function metaLaden(meta) {
        const eintrag = (index && index.metas || []).find((m) => m.meta === meta);
        if (!eintrag) return;
        metaWahl = meta;
        schreiben(SPEICHER_META, meta);
        offen = null; offenAlle = {}; konsensWahl = '';
        zeichnen();
        try {
            const r = await fetch(BASIS + eintrag.datei + '?t=' + Date.now());
            const d = await r.json();
            if (metaWahl === meta) { daten = d; zeichnen(); }
        } catch (e) {
            const h = host();
            if (h) h.insertAdjacentHTML('beforeend', '<p class="hof-hinweis">' + esc(tx('hof.fehler', null, 'Daten nicht lesbar.')) + '</p>');
        }
    }

    async function init() {
        if (index) { zeichnen(); return; }
        if (laedt) return laedt;
        zeichnen();
        laedt = (async () => {
            try {
                if (global.ArchetypeIcons && typeof global.ArchetypeIcons.preload === 'function') {
                    global.ArchetypeIcons.preload().then(zeichnen).catch(() => {});
                }
                const r = await fetch(BASIS + 'index.json?t=' + Date.now());
                index = await r.json();
            } catch (e) {
                index = { metas: [] };
            }
            const gemerkt = lesen(SPEICHER_META, '');
            const start = (index.metas || []).some((m) => m.meta === gemerkt) ? gemerkt : ((index.metas || [])[0] || {}).meta;
            if (start) await metaLaden(start); else zeichnen();
        })();
        return laedt;
    }

    function hinweis(text, art) {
        if (typeof global.showToast === 'function') global.showToast(text, art || 'success');
    }

    async function textKopieren(sch) {
        const l = listenIndex[sch];
        if (!l) return;
        const text = listeAlsText(l.karten);
        try {
            await navigator.clipboard.writeText(text);
            hinweis(tx('hof.textKopiert', null, 'Liste als Text kopiert'));
        } catch (e) {
            hinweis(tx('hof.kopierFehler', null, 'Kopieren nicht möglich'), 'error');
        }
    }

    async function bildKopieren(sch) {
        const l = listenIndex[sch];
        if (!l) return;
        // Das Bild entsteht aus einem Kartenraster — dasselbe wie im Deckbau.
        const raster = document.createElement('div');
        raster.style.cssText = 'position:fixed;left:-99999px;top:0;width:1px;height:1px;overflow:hidden';
        raster.innerHTML = bildHtml(l.karten);
        document.body.appendChild(raster);
        try {
            if (typeof global._buildDeckCanvas !== 'function') throw new Error('kein Bildbauer');
            hinweis(tx('hof.bildEntsteht', null, 'Bild wird erstellt…'), 'info');
            const canvas = await global._buildDeckCanvas(raster.firstChild, l.titel);
            if (!canvas) throw new Error('leer');
            const blob = await new Promise((res) => canvas.toBlob(res, 'image/png'));
            if (navigator.clipboard && global.ClipboardItem && blob) {
                try {
                    await navigator.clipboard.write([new global.ClipboardItem({ 'image/png': blob })]);
                    hinweis(tx('hof.bildKopiert', null, 'Liste als Bild kopiert'));
                    return;
                } catch (_) { /* weiter mit Teilen / Speichern */ }
            }
            if (typeof global.exportDeckAsImage === 'function') await global.exportDeckAsImage(raster.firstChild, l.titel);
        } catch (e) {
            hinweis(tx('hof.kopierFehler', null, 'Kopieren nicht möglich'), 'error');
        } finally {
            raster.remove();
        }
    }

    global.HallOfFame = {
        init,
        meta: (m) => metaLaden(m),
        oeffnen(tid, arch) {
            offen = offen && offen.turnier === tid && offen.archetyp === arch ? null : { turnier: tid, archetyp: arch };
            zeichnen();
        },
        alle(tid) { offenAlle[tid] = !offenAlle[tid]; zeichnen(); },
        konsens(name) { konsensWahl = name; zeichnen(); },
        modus(sch, m) { ansicht[sch] = m; zeichnen(); },
        textKopieren,
        bildKopieren,
        _logik: { listeAlsText, gruppe, gruppiert, datumDe, icon, _setDaten: (d) => { daten = d; } }
    };
    if (typeof module !== 'undefined' && module.exports) module.exports = global.HallOfFame;
})(typeof window !== 'undefined' ? window : globalThis);
