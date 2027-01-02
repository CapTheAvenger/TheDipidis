/* ============================================================
 * Archetyp-Box (FE-13, Rutsch 15, 28.09.2026)
 * ============================================================
 *
 * Eine Box je Archetyp: welche Karten braucht das Deck ueber ALLE
 * Formate, und welche davon liegen schon in der physischen Box — als
 * Original, als Proxy oder gar nicht. Unabhaengig von "Meine Sammlung",
 * weil dieselbe Karte in mehreren Boxen gebraucht wird.
 *
 * Wo sie entsteht: Reiter Rotationen, Kartenuebersicht, Format
 * "Alle Formate" + Archetyp. Der Knopf nimmt die Karten, die der
 * Kartenanteil-Filter gerade zeigt.
 *
 * Wo sie liegt: users/{uid}/archetypBoxen/{id} — eine Untersammlung wie
 * customBinders, NICHT ein Feld auf users/{uid} (dort liegen Sammlung,
 * Wunschliste und Tauschliste bereits unter EINEM 1-MiB-Limit). Die
 * Regel `match /users/{uid}/{document=**}` in firestore.rules deckt die
 * Untersammlung ab, es braucht keine neue Regel.
 *
 * Aktualisieren: neue Turnierdaten bringen neue Karten — sie kommen als
 * "fehlt" und "neu" dazu. Nichts wird still entfernt: eine Karte, die in
 * den Listen nicht mehr vorkommt, bleibt in der Box und wird benannt.
 *
 * Kartenidentitaet NIE ueber den Namen: (Set, Nummer) des angezeigten
 * Drucks, und beim Abgleich zusaetzlich die internationalen Drucke
 * derselben Karte (international_prints der Kartendatenbank).
 *
 * Aufbau: oben reine Logik (tests/unit/test-archetyp-box.js fuehrt sie
 * aus), darunter Speicher und Oberflaeche.
 */
(function () {
    'use strict';

    const SAMMLUNG = 'archetypBoxen';
    const SPIEGEL_SCHLUESSEL = 'archetypBoxenV1';
    const STATUS = ['fehlt', 'original', 'proxy'];
    const MAX_ANZAHL = 99;
    // Reihenfolge der Kartenarten in jeder Rubrik der Box.
    const TYP_REIHENFOLGE = ['Pokemon', 'Supporter', 'Item', 'Tool', 'Stadium',
        'Ace Spec', 'Special Energy', 'Energy'];

    // ════════════════════════════════════════════════════════
    // Reine Logik
    // ════════════════════════════════════════════════════════

    /** "SET-NUMMER" in einer Schreibweise: Set gross, Nummer ohne fuehrende Nullen. */
    function kartenId(set, nummer) {
        const s = String(set || '').trim().toUpperCase();
        const n = String(nummer || '').trim().toUpperCase().replace(/^0+(?=\w)/, '');
        if (!s || !n) return '';
        return s + '-' + n;
    }

    /** Zwei Eintraege meinen dieselbe Karte, wenn ihre Drucke sich beruehren. */
    function gleicheKarte(a, b) {
        if (!a || !b || !a.id || !b.id) return false;
        if (a.id === b.id) return true;
        const ra = Array.isArray(a.refs) ? a.refs : [];
        const rb = Array.isArray(b.refs) ? b.refs : [];
        return rb.indexOf(a.id) >= 0 || ra.indexOf(b.id) >= 0;
    }

    function anzahlBegrenzen(n) {
        const z = Math.round(Number(n));
        if (!Number.isFinite(z) || z < 1) return 1;
        return Math.min(MAX_ANZAHL, z);
    }

    function nullBis(n) {
        const z = Math.round(Number(n));
        if (!Number.isFinite(z) || z < 0) return 0;
        return Math.min(MAX_ANZAHL, z);
    }

    /*
     * Zwei Zahlen je Karte (Hausi, 28.09.2026, nach dem ersten Live-Blick):
     *
     *   gefordert — wie oft die Karte in einer Liste hoechstens gespielt
     *               wurde (max_count der Turnierdaten). Kommt aus den Daten,
     *               das Aktualisieren zieht sie nach. Von Hand hinzugefuegte
     *               Karten haben keine.
     *   drin      — wie viele Kopien wirklich in der Box liegen, aufgeteilt
     *               nach Druck (`drucke`: [{id, set, number, n}]). Gehoert
     *               dem Nutzer, kein Aktualisieren fasst sie an. Darf ueber
     *               "gefordert" hinausgehen.
     *
     * Aeltere Boxen (Rutsch 15, #859) kannten nur `anzahl` und den Status;
     * normiert() liest sie ohne Verlust in die neue Form.
     */
    function gefordertVon(k) {
        if (k.gefordert != null) return k.gefordert;
        if (k.manuell) return null;
        const m = parseInt(k.maxAnzahl, 10);
        return m > 0 ? m : null;
    }

    function normiert(k) {
        if (!k) return k;
        const aus = Object.assign({}, k);
        aus.gefordert = gefordertVon(k);
        if (!Array.isArray(k.drucke)) {
            const alt = (k.status === 'original' || k.status === 'proxy') ? anzahlBegrenzen(k.anzahl) : 0;
            aus.drucke = alt > 0 ? [{ id: k.id, set: k.set, number: k.number, n: alt }] : [];
        } else {
            aus.drucke = k.drucke.filter(function (d) { return d && d.id && nullBis(d.n) > 0; })
                .map(function (d) { return mitReverse({ id: d.id, set: d.set, number: d.number, n: nullBis(d.n) }, d.r, d.v); });
        }
        delete aus.anzahlEigen;
        return aus;
    }

    /** FE-90: wie viele der n Kopien eines Prints Reverse Holo sind (fehlt = alle Normal). */
    function mitReverse(d, r, v) {
        let rest = d.n;
        const rev = Math.min(rest, nullBis(r));
        if (rev > 0) d.r = rev;
        rest -= rev;
        // FE-94: Varianten mit Muster/Stempel als Teil von n: {schluessel: anzahl}.
        if (v && typeof v === 'object') {
            const neu = {};
            Object.keys(v).sort().forEach(function (k) {
                const m = Math.min(rest, nullBis(v[k]));
                if (m > 0) { neu[k] = m; rest -= m; }
            });
            if (Object.keys(neu).length) d.v = neu;
        }
        return d;
    }
    function variantenSumme(v) {
        return v ? Object.keys(v).reduce(function (a, k) { return a + nullBis(v[k]); }, 0) : 0;
    }
    /** FE-94: wird n kleiner, schrumpfen erst die Varianten, dann der Reverse. */
    function teileKappen(d) {
        let zuviel = nullBis(d.r) + variantenSumme(d.v) - d.n;
        if (zuviel > 0 && d.v) {
            Object.keys(d.v).sort().forEach(function (k) {
                const weg = Math.min(d.v[k], zuviel);
                d.v[k] -= weg; zuviel -= weg;
                if (!(d.v[k] > 0)) delete d.v[k];
            });
            if (!Object.keys(d.v).length) delete d.v;
        }
        if (zuviel > 0) d.r = Math.max(0, nullBis(d.r) - zuviel);
        if (!(d.r > 0)) delete d.r;
        return d;
    }

    /**
     * FE-90: einen Zaehler „In der Box“ im Kartenfenster aendern. art 'n' =
     * Normal, 'r' = Reverse. n ist die Summe des Prints, r der Reverse-Teil;
     * Normal = n − r. Liefert eine NEUE Liste fuer druckeSetzen.
     */
    function druckVariante(liste, i, art, delta) {
        return (liste || []).map(function (x, j) {
            const y = { id: x.id, set: x.set, number: x.number, n: nullBis(x.n), r: Math.min(nullBis(x.n), nullBis(x.r)) };
            const v = {};
            if (x.v) Object.keys(x.v).forEach(function (k) { if (nullBis(x.v[k]) > 0) v[k] = nullBis(x.v[k]); });
            if (Object.keys(v).length) y.v = v;
            if (j !== i) return y;
            const sv = variantenSumme(y.v);
            const normal = Math.max(0, y.n - y.r - sv);
            if (art === 'r') {
                const r = Math.max(0, y.r + delta);
                if (normal + r + sv > MAX_ANZAHL) return y;
                y.r = r;
            } else if (art === 'n') {
                const neu = Math.max(0, normal + delta);
                if (neu + y.r + sv > MAX_ANZAHL) return y;
                y.n = neu + y.r + sv;
                return y;
            } else {
                const alt = (y.v && y.v[art]) || 0;
                const neu = Math.max(0, alt + delta);
                if (normal + y.r + sv - alt + neu > MAX_ANZAHL) return y;
                y.v = Object.assign({}, y.v || {});
                if (neu > 0) y.v[art] = neu; else delete y.v[art];
                if (!Object.keys(y.v).length) delete y.v;
            }
            y.n = normal + y.r + variantenSumme(y.v);
            return y;
        });
    }

    function drin(k) {
        return (normiert(k).drucke || []).reduce(function (a, d) { return a + d.n; }, 0);
    }

    /** Status folgt der Menge: nichts drin = fehlt; etwas drin und bisher fehlt = Original. */
    function statusNachMenge(k, gesamt) {
        if (gesamt <= 0) return 'fehlt';
        return k.status === 'proxy' || k.status === 'original' ? k.status : 'original';
    }

    /** Neue Box aus den Karten der Uebersicht. Keine "neu"-Marken: beim Anlegen ist alles neu. */
    function neueBox(kopf, frische, heute) {
        const karten = [];
        (frische || []).forEach(function (f) {
            if (!f || !f.id) return;
            if (karten.some(function (k) { return gleicheKarte(k, f); })) return;
            karten.push(Object.assign({}, f, {
                gefordert: f.maxAnzahl > 0 ? f.maxAnzahl : null, drucke: [],
                status: 'fehlt', manuell: false, inDaten: true, neu: null
            }));
        });
        return {
            schemaVersion: 2,
            name: String(kopf.name || ''),
            archetyp: String(kopf.archetyp || ''),
            schwelle: String(kopf.schwelle || 'all'),
            datenStand: kopf.datenStand || null,
            erstellt: heute,
            aktualisiert: heute,
            mitFormaten: karten.some(function (k) { return !!k.formate; }),
            karten: karten
        };
    }

    /**
     * Box gegen frische Daten halten. Liefert eine NEUE Box (die alte bleibt
     * unberuehrt) und die Liste der neu hinzugekommenen Karten.
     *
     *  - bekannte Karte: Anteil und Datenzahl nachziehen; die Anzahl nur,
     *    wenn der Nutzer sie nicht selbst gesetzt hat. Status bleibt.
     *  - unbekannte Karte: kommt als "fehlt" mit Marke "neu" dazu.
     *  - Karte, die in den Daten fehlt: bleibt, wird als "nicht mehr in den
     *    Listen" benannt (manuell hinzugefuegte Karten sind davon ausgenommen).
     */
    function abgleichen(box, frische, kopf, heute) {
        const alt = Array.isArray(box && box.karten) ? box.karten : [];
        const karten = alt.map(normiert);
        const getroffen = new Set();
        const neu = [];
        const entfernt = Array.isArray(box && box.entfernt) ? box.entfernt.map(function (e) { return Object.assign({}, e); }) : [];
        const wieder = Array.isArray(box && box.wieder) ? box.wieder.map(function (e) { return Object.assign({}, e); }) : [];
        const wiederNeu = [];
        (frische || []).forEach(function (f) {
            if (!f || !f.id) return;
            // Von Hand entfernt? Dann nicht still wieder hineinlegen — nur
            // anbieten, und nur, wenn die Karte seitdem oefter gespielt wird.
            const weg = entfernt.find(function (e) { return gleicheKarte(e, f); });
            if (weg) {
                const jetzt = Number(f.anteil) || 0;
                const damals = Number(weg.anteil) || 0;
                const schon = wieder.findIndex(function (w) { return gleicheKarte(w, f); });
                if (jetzt > damals) {
                    const angebot = Object.assign({}, f, { anteilVorher: weg.anteil == null ? null : weg.anteil, entferntAm: weg.datum || null });
                    if (schon >= 0) wieder[schon] = angebot;
                    else { wieder.push(angebot); wiederNeu.push(angebot); }
                } else if (schon >= 0) {
                    wieder.splice(schon, 1);
                }
                return;
            }
            let idx = -1;
            for (let i = 0; i < karten.length; i++) {
                if (gleicheKarte(karten[i], f)) { idx = i; break; }
            }
            if (idx >= 0) {
                if (getroffen.has(idx)) return;      // zweiter Druck derselben Karte
                getroffen.add(idx);
                const k = karten[idx];
                // FE-86: eine Basis-Energie aus der Zeit vor der SVE-Regel zieht auf
                // den SVE-Druck um (Kennung, Bild); der alte Druck bleibt als Verweis,
                // was schon drin liegt (drucke) bleibt unberuehrt.
                if (f.set === 'SVE' && k.id !== f.id && basisEnergieNummer(Object.assign({}, k, { typ: 'Energy' }))
                    && basisEnergieNummer(Object.assign({}, k, { typ: 'Energy' })) === String(f.number)) {
                    const altId = k.id;
                    k.id = f.id; k.set = f.set; k.number = f.number;
                    if (f.bild) k.bild = f.bild;
                    k.refs = [].concat(k.refs || [], [altId]);
                }
                k.anteil = f.anteil;
                k.maxAnzahl = f.maxAnzahl;
                if (!k.manuell && f.maxAnzahl > 0) k.gefordert = f.maxAnzahl;
                k.inDaten = true;
                if (f.reihe != null) k.reihe = f.reihe;
                if (f.formate) k.formate = f.formate;
                const refs = new Set([].concat(k.refs || [], f.refs || [], [f.id]));
                refs.delete(k.id);
                k.refs = Array.from(refs);
                if (!k.typ && f.typ) k.typ = f.typ;
            } else {
                const eintrag = Object.assign({}, f, {
                    gefordert: f.maxAnzahl > 0 ? f.maxAnzahl : null, drucke: [],
                    status: 'fehlt', manuell: false, inDaten: true, neu: heute
                });
                karten.push(eintrag);
                getroffen.add(karten.length - 1);
                neu.push(eintrag);
            }
        });
        const nichtMehr = [];
        const mitFormaten = (frische || []).some(function (f) { return f && f.formate; });
        karten.forEach(function (k, i) {
            if (getroffen.has(i) || k.manuell) return;
            if (k.inDaten !== false) nichtMehr.push(k);
            k.inDaten = false;
            // In keinem Format mehr gespielt: auch kein Anteil je Format.
            if (mitFormaten) k.formate = {};
        });
        const ergebnis = Object.assign({}, box, {
            schemaVersion: 2,
            karten: karten,
            entfernt: entfernt,
            wieder: wieder,
            aktualisiert: heute,
            datenStand: (kopf && kopf.datenStand) || (box && box.datenStand) || null,
            mitFormaten: mitFormaten || !!(box && box.mitFormaten)
        });
        return { box: ergebnis, neu: neu, nichtMehr: nichtMehr, wieder: wiederNeu };
    }

    function typRang(typ) {
        const i = TYP_REIHENFOLGE.indexOf(String(typ || ''));
        return i >= 0 ? i : TYP_REIHENFOLGE.length;
    }

    /**
     * Kartenart fuer Sortierung und Filter. getCardType kennt eine ACE SPEC nur
     * bei Item und Tool; die beiden ACE-SPEC-Stadien (Grand Tree, Neutralization
     * Zone) kommen dort als 'Stadium' an und standen bei den Stadien statt bei
     * den ACE SPECs (Hausi, 04.10.2026). Gespeichert wird weiter die alte Art —
     * die Boxen der Nutzer bleiben unberuehrt, nur die Anzeige folgt dem Namen.
     * istAce(k) -> boolean; ohne Angabe die Namensliste der Seite (data/ace_specs.json).
     */
    function istAceSpecKarte(k) {
        if (typeof window === 'undefined' || typeof window.isAceSpec !== 'function') return false;
        const namen = [k.name];
        if (typeof getCanonicalCardRecord === 'function') {
            try {
                const rec = getCanonicalCardRecord(k.set, k.number);
                if (rec) namen.push(rec.name_en, rec.name);
            } catch (_) { /* nur der Name der Box */ }
        }
        return namen.some(function (n) { return !!n && window.isAceSpec(String(n)); });
    }

    function artVon(k, istAce) {
        const typ = String((k && k.typ) || '');
        if (typ !== 'Stadium') return typ;
        return (istAce || istAceSpecKarte)(k) ? 'Ace Spec' : typ;
    }

    /**
     * FE-56 (Hausi, 04.10.2026): Cardmarket-Preis eines Drucks fuer die Druckwahl.
     * Wie ueberall auf der Seite ist die Hauptzahl der TREND (eur_price), "ab" der
     * guenstigste Preis (eur_low) — nur wenn er darunter liegt. Quelle: die Preisdatei
     * der Seite am Datensatz des Drucks (Set, Nummer); fehlt der Preis, gibt es keinen
     * (nie geschaetzt). Rueckgabe { trend, ab, stand } oder null.
     */
    function preisZahl(v) {
        if (typeof v === 'number') return Number.isFinite(v) && v > 0 ? v : null;
        let t = String(v == null ? '' : v).replace(/[€\s]/g, '');
        if (!t) return null;
        if (t.indexOf(',') >= 0) t = t.replace(/\./g, '').replace(',', '.');
        const n = parseFloat(t);
        return Number.isFinite(n) && n > 0 ? n : null;
    }

    function preisVon(rec) {
        if (!rec) return null;
        const trend = preisZahl(rec.eur_price);
        const tief = preisZahl(rec.eur_low);
        const haupt = trend != null ? trend : tief;
        if (haupt == null) return null;
        const stand = String(rec.price_last_updated || rec.last_updated || '').slice(0, 10);
        return { trend: haupt, ab: (trend != null && tief != null && tief < trend) ? tief : null, stand: /^\d{4}-\d{2}-\d{2}$/.test(stand) ? stand : null };
    }

    function euro(n) { return n.toFixed(2).replace('.', ',') + ' €'; }

    /** Die drei Rubriken der Box, in der Reihenfolge, in der sie gezeigt werden. */
    function rubriken(box) {
        const r = { fehlt: [], original: [], proxy: [] };
        (box && box.karten || []).forEach(function (k) {
            const s = STATUS.indexOf(k.status) >= 0 ? k.status : 'fehlt';
            r[s].push(k);
        });
        // Erst die Reihenfolge der Kartenuebersicht (Familie mit dem hoechsten
        // Anteil zuerst, Linie Basic -> Phase 2), dann Kartenart und Anteil.
        const reihe = function (k) { return Number.isFinite(k.reihe) ? k.reihe : 1e9; };
        const ordnung = function (a, b) {
            return reihe(a) - reihe(b)
                || typRang(artVon(a)) - typRang(artVon(b))
                || (Number(b.anteil) || 0) - (Number(a.anteil) || 0)
                || String(a.name || '').localeCompare(String(b.name || ''))
                || String(a.id).localeCompare(String(b.id));
        };
        r.fehlt.sort(ordnung); r.original.sort(ordnung); r.proxy.sort(ordnung);
        return r;
    }

    function zaehlen(box) {
        const z = { fehlt: 0, original: 0, proxy: 0, kopien: { fehlt: 0, original: 0, proxy: 0 }, neu: 0 };
        (box && box.karten || []).forEach(function (k) {
            const s = STATUS.indexOf(k.status) >= 0 ? k.status : 'fehlt';
            z[s] += 1;
            z.kopien[s] += drin(k);
            if (k.neu) z.neu += 1;
        });
        return z;
    }

    /**
     * Groesse einer Box (Hausi, 28.09.2026: „wie gross die Box sein muss“).
     *  karten  — verschiedene Karten
     *  stueck  — Kopien, die die Box fassen muss: je Karte das Hoechste aus
     *            „gefordert“ und „drin“ (von Hand ohne Vorgabe: mindestens 1)
     *  fehlen  — Karten mit Status „fehlt“ (wie die Rubrik)
     *  offen   — Kopien, die noch fehlen: je Karte „gefordert“ minus „drin“
     */
    function umfang(box) {
        const u = { karten: 0, stueck: 0, fehlen: 0, offen: 0 };
        (box && box.karten || []).forEach(function (roh) {
            const k = normiert(roh);
            const soll = gefordertVon(k) > 0 ? gefordertVon(k) : 1;
            const menge = drin(k);
            u.karten += 1;
            u.stueck += Math.max(soll, menge);
            u.offen += Math.max(0, soll - menge);
            if ((STATUS.indexOf(k.status) >= 0 ? k.status : 'fehlt') === 'fehlt') u.fehlen += 1;
        });
        return u;
    }

    /**
     * Angezeigter Name einer Box. Eine Box aus einer Sammelauswahl
     * (archetyp "__familie__|Alakazam") hiess bisher wie der Titel in
     * Rotationen, „Alle Alakazam-Decks“. Hausi, 28.09.2026: das „Alle“ weg —
     * „Alakazam-Decks“ sagt schon, dass es mehrere sind; eine einzelne
     * Variante traegt nur ihren Decknamen. Gespeichert bleibt der alte Name.
     */
    const FAMILIE = '__familie__|';
    function anzeigeName(box, muster) {
        const a = String((box && box.archetyp) || '');
        if (a.indexOf(FAMILIE) === 0 && a.length > FAMILIE.length) {
            return String(muster || '{name}-Decks').replace('{name}', a.slice(FAMILIE.length));
        }
        return String((box && box.name) || '');
    }

    /** Was die Druckfunktion bekommt: jede Proxy-Karte, je Druck mit seiner Anzahl. */
    function proxyListe(box) {
        const aus = [];
        rubriken(box).proxy.forEach(function (k) {
            normiert(k).drucke.forEach(function (d) {
                aus.push({ name: k.name, set: d.set, number: d.number, anzahl: d.n });
            });
        });
        return aus;
    }

    function karteAendern(box, id, fn) {
        return Object.assign({}, box, {
            karten: (box.karten || []).map(function (k) { return k.id === id ? fn(normiert(k)) : k; })
        });
    }

    /**
     * Status setzen. Wer eine Karte einsortiert, hat die Neu-Marke gesehen.
     * "Fehlt" heisst: nichts in der Box. Original/Proxy bei leerer Box
     * legt die geforderte Menge hinein (mindestens eine Kopie).
     */
    function statusSetzen(box, id, status) {
        if (STATUS.indexOf(status) < 0) return box;
        return karteAendern(box, id, function (k) {
            let drucke = k.drucke;
            if (status === 'fehlt') drucke = [];
            else if (!drucke.length) drucke = [{ id: k.id, set: k.set, number: k.number, n: nullBis(k.gefordert || 1) || 1 }];
            return Object.assign(k, { status: status, drucke: drucke, neu: null });
        });
    }

    /**
     * Gesamtmenge in der Box setzen (Knoepfe − und +). Der angezeigte Druck
     * nimmt die Aenderung auf; wird er beim Wegnehmen leer, geben die
     * anderen Drucke ab, der groesste zuerst.
     */
    function drinSetzen(box, id, gesamt) {
        const ziel = nullBis(gesamt);
        return karteAendern(box, id, function (k) {
            let drucke = k.drucke.map(function (d) { return Object.assign({}, d); });
            let delta = ziel - drucke.reduce(function (a, d) { return a + d.n; }, 0);
            let haupt = drucke.find(function (d) { return d.id === k.id; });
            if (delta > 0) {
                if (!haupt) { haupt = { id: k.id, set: k.set, number: k.number, n: 0 }; drucke.unshift(haupt); }
                haupt.n += delta;
            } else if (delta < 0) {
                const reihe = drucke.slice().sort(function (a, b) {
                    return (b.id === k.id) - (a.id === k.id) || b.n - a.n;
                });
                for (let i = 0; i < reihe.length && delta < 0; i++) {
                    const weg = Math.min(reihe[i].n, -delta);
                    reihe[i].n -= weg; delta += weg;
                }
            }
            drucke = drucke.filter(function (d) { return d.n > 0; });
            // FE-90: der Reverse-Teil kann nie groesser sein als der Print.
            drucke.forEach(teileKappen);
            return Object.assign(k, { drucke: drucke, status: statusNachMenge(k, ziel), neu: null });
        });
    }

    /** Tippen auf die Plakette "gefordert": auf die geforderte Menge auffuellen. */
    function auffuellen(box, id) {
        const k = (box.karten || []).find(function (x) { return x.id === id; });
        if (!k) return box;
        const soll = gefordertVon(k);
        if (!(soll > 0) || drin(k) >= soll) return box;
        return drinSetzen(box, id, soll);
    }

    /**
     * "Reingelegt" aus der Zusammen-Ansicht: die Box bekommt ihre geforderte
     * Menge (Status wird Original, wenn er "fehlt" war). Karten ohne
     * geforderte Menge (von Hand) bekommen eine Kopie, wenn noch keine drin ist.
     */
    function reinlegen(box, id) {
        const k = (box.karten || []).find(function (x) { return x.id === id; });
        if (!k) return box;
        const soll = gefordertVon(k);
        if (soll > 0) return auffuellen(box, id);
        return drin(k) > 0 ? box : drinSetzen(box, id, 1);
    }

    /**
     * Wie viele VERSCHIEDENE Karten ueber alle Boxen liegen — je (Set, Nummer)
     * einmal, nie ueber den Namen. Die Zahl oben ("Alle Boxen") zaehlte die
     * Kartenplaetze (jede Karte so oft, wie sie in einer Box liegt) und stand
     * neben der Zusammen-Ansicht, die jede Karte einmal zaehlt: 7547 gegen
     * 1089 bei denselben 15134 Stueck (Hausi, 01.10.2026: "was stimmt jetzt").
     */
    function verschiedeneKarten(liste) {
        const ids = new Set();
        (liste || []).forEach(function (b) {
            ((b && b.karten) || []).forEach(function (k) {
                const n = normiert(k);
                ids.add(kartenId(n.set, n.number) || n.id);
            });
        });
        return ids.size;
    }

    /**
     * Zusammen-Ansicht: je Karte (Set, Nummer) EINE Gruppe ueber alle Boxen —
     * nie ueber den Namen. Reihenfolge = erstes Auftreten (die Sortierung der
     * Eintraege bleibt erhalten). Je Box: soll, drin, offen; die Gruppe summiert.
     */
    function zusammenfassen(eintraege) {
        const gruppen = [];
        const nachId = new Map();
        (eintraege || []).forEach(function (e) {
            if (!e || !e.k) return;
            const k = normiert(e.k);
            const id = kartenId(k.set, k.number) || k.id;
            let g = nachId.get(id);
            if (!g) {
                g = { id: id, k: k, element: e.element, teile: [], soll: 0, drin: 0, offen: 0 };
                nachId.set(id, g);
                gruppen.push(g);
            }
            const soll = k.gefordert > 0 ? k.gefordert : 0;
            const d = drin(k);
            const offen = soll > 0 ? Math.max(0, soll - d) : (d > 0 ? 0 : 1);
            g.teile.push({ box: e.box, k: k, soll: soll, drin: d, offen: offen });
            g.soll += soll; g.drin += d; g.offen += offen;
        });
        return gruppen;
    }

    /**
     * FE-116 (Hausi 18.12.2026): „gezielt raussuchen, was mir noch fehlt“.
     * Je Karte (Gruppe ueber alle Boxen inkl. Spielboxen) die Werte fuer den
     * Filter „Bestand“ und fuer den Export. istSb(box) sagt, ob ein Teil in einer
     * der drei Spielboxen liegt; bestand ist der Sammlungsbestand (null = nicht
     * angemeldet). drinOriginal zaehlt nur echte Karten (Proxys besitzt man nicht).
     */
    function bestandWerte(g, bestand, istSb) {
        let sbOffen = 0;
        let drinOriginal = 0;
        (g.teile || []).forEach(function (t) {
            if (istSb(t.box)) sbOffen += t.offen;
            if (!t.k || t.k.status !== 'proxy') drinOriginal += t.drin;
        });
        return { offen: g.offen, sbOffen: sbOffen, drinOriginal: drinOriginal, bestand: bestand,
            grau: bestand === 0 };
    }
    const BESTAND_WAHL = ['alle', 'grau', 'sb', 'offen', 'fertig'];
    function bestandPasst(w, wahl) {
        if (!wahl || wahl === 'alle') return true;
        if (!w) return false;
        if (wahl === 'grau') return w.grau;
        if (wahl === 'sb') return w.sbOffen > 0;
        if (wahl === 'offen') return w.offen > 0;
        if (wahl === 'fertig') return w.offen === 0;
        return true;
    }
    /** Menge „zu kaufen“ (Hausi: Variante A): was im Filter fehlt, minus was lose in der Sammlung liegt. */
    function zuKaufen(w, wahl) {
        if (!w) return 0;
        const bedarf = wahl === 'sb' ? w.sbOffen : w.offen;
        const lose = Math.max(0, (Number(w.bestand) || 0) - w.drinOriginal);
        return Math.max(0, bedarf - lose);
    }

    /**
     * Sammlung nachziehen: je Druck, wie viele als ORIGINAL in den Boxen
     * liegen (Proxys zaehlen nicht, die besitzt man nicht). Vorgeschlagen wird
     * hoechstens ein Playset (4) und nie weniger als schon in der Sammlung
     * steht — die Sammlung wird nur angehoben, nie gesenkt.
     * Schluessel wie in der Sammlung: "Name|SET|Nummer" (genau dieser Druck).
     */
    function sammlungsBedarf(teile, besitzVon) {
        const proDruck = new Map();
        (teile || []).forEach(function (t) {
            const k = normiert(t.k);
            if (!k || k.status !== 'original') return;
            (k.drucke || []).forEach(function (d) {
                const schluessel = k.name + '|' + String(d.set).toUpperCase() + '|' + d.number;
                const x = proDruck.get(schluessel) || { schluessel: schluessel, set: String(d.set).toUpperCase(), number: String(d.number), inBoxen: 0 };
                x.inBoxen += d.n;
                proDruck.set(schluessel, x);
            });
        });
        const aus = [];
        proDruck.forEach(function (x) {
            const besitz = Math.max(0, parseInt(besitzVon ? besitzVon(x.schluessel) : 0, 10) || 0);
            const ziel = Math.min(4, x.inBoxen);
            if (besitz < ziel) aus.push(Object.assign(x, { besitz: besitz, ziel: ziel }));
        });
        return aus;
    }

    /** Aufteilung nach Druck aus dem Druck-Dialog: [{id, set, number, n}]. */
    function druckeSetzen(box, id, liste) {
        return karteAendern(box, id, function (k) {
            const gesehen = new Set();
            const drucke = (liste || []).filter(function (d) {
                if (!d || !d.id || gesehen.has(d.id) || !(nullBis(d.n) > 0)) return false;
                gesehen.add(d.id); return true;
            }).map(function (d) { return mitReverse({ id: d.id, set: d.set, number: d.number, n: nullBis(d.n) }, d.r, d.v); });
            const gesamt = drucke.reduce(function (a, d) { return a + d.n; }, 0);
            return Object.assign(k, { drucke: drucke, status: statusNachMenge(k, gesamt), neu: null });
        });
    }

    /**
     * FE-64 (Hausi 08./09.10.2026): den gewuenschten Druck einer Karte merken,
     * OHNE dass sie als vorhanden zaehlt. Status und Drucke bleiben, wie sie
     * sind — „Fehlt“ bleibt „Fehlt“. druck = {id, set, number, bild} oder null
     * (Wunsch zuruecknehmen).
     */
    function artworkSetzen(box, id, druck) {
        return karteAendern(box, id, function (k) {
            if (druck && druck.id) {
                k.artwork = { id: druck.id, set: druck.set, number: druck.number, bild: druck.bild || '' };
            } else {
                delete k.artwork;
            }
            return k;
        });
    }

    /** Karte von Hand dazu. Liegt sie (oder ein anderer Druck davon) schon drin, passiert nichts. */
    function manuellHinzufuegen(box, eintrag, heute) {
        if (!eintrag || !eintrag.id) return { box: box, hinzugefuegt: false };
        const karten = box.karten || [];
        if (karten.some(function (k) { return gleicheKarte(k, eintrag); })) {
            return { box: box, hinzugefuegt: false };
        }
        const neuEintrag = Object.assign({}, eintrag, {
            gefordert: null, drucke: [],
            status: 'fehlt', manuell: true, inDaten: null, neu: null,
            hinzugefuegt: heute
        });
        return { box: Object.assign({}, box, {
            karten: karten.concat([neuEintrag]),
            entfernt: (box.entfernt || []).filter(function (e) { return !gleicheKarte(e, eintrag); }),
            wieder: (box.wieder || []).filter(function (w) { return !gleicheKarte(w, eintrag); })
        }), hinzugefuegt: true };
    }

    // ════════════════════════════════════════════════════════
    // Eigene Box und Deckliste einfuegen (Rutsch O, 03.10.2026)
    // ════════════════════════════════════════════════════════

    /** Eine Box ohne Turnierdaten: Name von Hand, Karten aus eingefuegten Listen. */
    function neueEigeneBox(name, heute) {
        return {
            schemaVersion: 2,
            name: String(name || '').trim(),
            archetyp: '',
            eigen: true,
            schwelle: 'all',
            datenStand: null,
            erstellt: heute,
            aktualisiert: heute,
            mitFormaten: false,
            karten: []
        };
    }

    function istEigen(box) { return !!(box && box.eigen === true); }

    /*
     * FE-84 Sammelbox (Hausi 09.12.2026): „eine eigene Box anlegen und dann
     * verschiedene Decks auswaehlen, die da rein sollen" (Cinccino + Doublade,
     * dieselbe Engine) — und „bei der Box Archaludon-Decks noch Poison
     * Archaludon selbst mit aufnehmen". Jede Box (eigene, Archetyp-, Familien-
     * box) fuehrt dafuer `zusatz`: weitere Archetypen aus allen Formaten.
     * Ihre Karten werden mit denen des Hauptarchetyps zusammengelegt: je
     * Karte die HOECHSTE Anzahl, nicht die Summe (dieselbe Regel wie in der
     * Box selbst). Zugeordnet wird ueber gleicheKarte (Set + Nummer, Drucke).
     */
    function zusatzVon(box) {
        const z = Array.isArray(box && box.zusatz) ? box.zusatz : [];
        const gesehen = new Set();
        return z.map(function (x) { return String(x || '').trim(); }).filter(function (x) {
            const k = x.toLowerCase();
            if (!x || gesehen.has(k)) return false;
            gesehen.add(k);
            return true;
        });
    }

    /** Alle Archetypen, aus denen die Box ihre Karten bekommt. */
    function boxArchetypen(box) {
        const haupt = (box && !istEigen(box) && box.archetyp) ? [String(box.archetyp)] : [];
        return haupt.concat(zusatzVon(box).filter(function (z) { return haupt.indexOf(z) < 0; }));
    }

    function zusatzSetzen(box, name, an) {
        const n = String(name || '').trim();
        let z = zusatzVon(box);
        if (an) { if (n && z.map(function (x) { return x.toLowerCase(); }).indexOf(n.toLowerCase()) < 0) z = z.concat([n]); }
        else z = z.filter(function (x) { return x.toLowerCase() !== n.toLowerCase(); });
        return Object.assign({}, box, { zusatz: z });
    }

    /** Frische Eintraege mehrerer Archetypen zu einer Liste: je Karte das Maximum. */
    function frischeZusammenlegen(listen) {
        const aus = [];
        (listen || []).forEach(function (liste) {
            (liste || []).forEach(function (f) {
                if (!f || !f.id) return;
                const da = aus.find(function (x) { return gleicheKarte(x, f); });
                if (!da) { aus.push(Object.assign({}, f, { refs: (f.refs || []).slice(), formate: f.formate ? Object.assign({}, f.formate) : f.formate })); return; }
                const zahl = function (v) { const z = Number(v); return Number.isFinite(z) ? z : 0; };
                da.maxAnzahl = Math.max(zahl(da.maxAnzahl), zahl(f.maxAnzahl));
                da.anzahl = Math.max(zahl(da.anzahl), zahl(f.anzahl));
                if (f.anteil != null && (da.anteil == null || zahl(f.anteil) > zahl(da.anteil))) da.anteil = f.anteil;
                if (f.formate) {
                    da.formate = da.formate || {};
                    Object.keys(f.formate).forEach(function (fmt) {
                        if (da.formate[fmt] == null || zahl(f.formate[fmt]) > zahl(da.formate[fmt])) da.formate[fmt] = f.formate[fmt];
                    });
                }
                const refs = new Set([].concat(da.refs || [], f.refs || [], [f.id]));
                refs.delete(da.id);
                da.refs = Array.from(refs);
                if (!da.typ && f.typ) da.typ = f.typ;
            });
        });
        aus.forEach(function (f, i) { f.reihe = i; });
        return aus;
    }

    /**
     * Nach dem Entfernen eines Zusatz-Archetyps: Karten, die nur noch aus
     * Turnierdaten kamen, jetzt in keinem Archetyp der Box mehr stehen und
     * NICHTS in der Box haben (nichts drin, nicht von Hand, nicht aus einer
     * eingefuegten Liste), gehen raus. Alles andere bleibt und ist als
     * „nicht mehr in den Listen" benannt (abgleichen).
     */
    function verwaisteWeg(box, vorher) {
        const warDa = (vorher && Array.isArray(vorher.karten)) ? vorher.karten : null;
        const karten = (box.karten || []).filter(function (k) {
            if (k.manuell || k.inDaten !== false || drin(k) > 0) return true;
            // nur Karten, die BIS JETZT aus den Daten kamen; schon vorher
            // „nicht mehr in den Listen" Benanntes bleibt benannt
            if (warDa) {
                const alt = warDa.find(function (a) { return gleicheKarte(a, k); });
                if (!alt || alt.inDaten === false) return true;
            }
            return false;
        });
        return Object.assign({}, box, { karten: karten });
    }

    /**
     * Deckliste lesen: "3 Mow Rotom (DRI 9)", "3x Mow Rotom DRI 009",
     * "4 Basic Lightning Energy MEE 12". Zugeordnet wird spaeter NUR ueber
     * Set und Nummer, der Name ist nur Anzeige und Gegenprobe.
     * Ueberschriften ("Pokémon: 12", "Total Cards: 60") und Leerzeilen
     * zaehlen nicht; jede andere Zeile ohne Set + Nummer kommt in `unlesbar`.
     * Liefert { zeilen: [{ n, name, set, number, roh }], unlesbar: [roh] }.
     * FE-30 (03.10.2026): Setkuerzel duerfen mit einer Ziffer beginnen
     * ("30C", das aktuelle Set) — vorher fiel "4 Poké Pad 30C 126" still
     * weg, auch aus der eigenen Kopier-Ausgabe der Box. Mindestens ein
     * Buchstabe bleibt Pflicht, damit eine Zahl nie als Set gilt.
     */
    function deckzeilenLesen(text) {
        const zeilen = [];
        const unlesbar = [];
        String(text == null ? '' : text).split(/\r?\n/).forEach(function (rohZeile) {
            const roh = rohZeile.replace(/\s+/g, ' ').trim();
            if (!roh || /^[#/]/.test(roh)) return;
            if (/^(pok[eé]mon|trainers?|energy|energies|total cards|deck|cards)\b[^0-9]*:?\s*\(?\d*\)?\s*$/i.test(roh)
                && !/^\d/.test(roh)) return;
            const m = roh.match(/^(\d{1,2})\s*[x×]?\s+(.+?)\s+\(?((?=[A-Za-z0-9-]*[A-Za-z])[A-Za-z0-9][A-Za-z0-9-]{1,5})\s+([A-Za-z]{0,3}\d+[A-Za-z]?)\)?$/);
            if (!m) { unlesbar.push(roh); return; }
            const n = parseInt(m[1], 10);
            if (!(n >= 1)) { unlesbar.push(roh); return; }
            zeilen.push({ n: n, name: m[2].replace(/\s*\($/, '').trim(), set: m[3].toUpperCase(), number: m[4], roh: roh });
        });
        return { zeilen: zeilen, unlesbar: unlesbar };
    }

    /**
     * Gelesene und aufgeloeste Listenzeilen in die Box legen. Es kommt nur
     * dazu, was noch fehlt; eine Karte, die (oder ein anderer Druck davon)
     * schon drinliegt, bleibt unberuehrt.
     *   aufgeloest: [{ eintrag: <Karte wie bei manuellHinzufuegen>, n }]
     * Dieselbe Karte mehrfach in der Liste (auch in zwei Drucken) zaehlt
     * zusammen. Die Soll-Anzahl ("gefordert") einer von Hand oder aus einer
     * Liste stammenden Karte steigt auf die hoechste Anzahl aller Listen;
     * Karten aus Turnierdaten behalten ihre Datenzahl. Eine Liste kann
     * nichts abziehen. Liefert { box, hinzu, erhoeht, schon }.
     */
    function listeEinlegen(box, aufgeloest, heute) {
        const gruppen = [];
        (aufgeloest || []).forEach(function (a) {
            if (!a || !a.eintrag || !a.eintrag.id) return;
            const g = gruppen.find(function (x) { return gleicheKarte(x.eintrag, a.eintrag); });
            if (g) {
                g.n += a.n;
                g.eintrag = Object.assign({}, g.eintrag, { refs: Array.from(new Set([].concat(g.eintrag.refs || [], a.eintrag.refs || [], [a.eintrag.id])
                    .filter(function (r) { return r && r !== g.eintrag.id; }))) });
            } else gruppen.push({ eintrag: a.eintrag, n: a.n });
        });
        let aktuell = Object.assign({}, box, { karten: (box.karten || []).map(function (k) { return Object.assign({}, k); }) });
        const hinzu = [];
        const erhoeht = [];
        const schon = [];
        gruppen.forEach(function (g) {
            const n = anzahlBegrenzen(g.n);
            const idx = aktuell.karten.findIndex(function (k) { return gleicheKarte(k, g.eintrag); });
            if (idx >= 0) {
                const k = aktuell.karten[idx];
                const soll = gefordertVon(k);
                if (k.manuell && n > (soll || 0)) {
                    k.gefordert = n;
                    erhoeht.push({ karte: k, von: soll, auf: n });
                } else schon.push(k);
                return;
            }
            const erg = manuellHinzufuegen(aktuell, g.eintrag, heute);
            if (!erg.hinzugefuegt) return;
            aktuell = erg.box;
            const neuK = aktuell.karten[aktuell.karten.length - 1];
            neuK.gefordert = n;
            neuK.aus = 'liste';
            hinzu.push(neuK);
        });
        aktuell.aktualisiert = heute;
        return { box: aktuell, hinzu: hinzu, erhoeht: erhoeht, schon: schon };
    }

    /*
     * FE-135 (Hausi 22.12.2026): das „Aktive Deck“ einer Box — eine fertige
     * Liste, mit der man sofort losspielen kann. Gespeichert wird nur die Liste
     * (`box.aktiv = { stand, karten: [{ id, refs, name, set, number, typ, n, proxy }] }`);
     * wie viele davon echt sind, sagt jedes Mal die Box selbst (drucke/Status).
     * Nimmt jemand ein Original heraus, faellt es deshalb sofort auf.
     */
    /** Zeilen derselben Karte (auch in zwei Drucken) zusammenlegen: [{eintrag, n}]. */
    function listeGruppieren(aufgeloest) {
        const gruppen = [];
        (aufgeloest || []).forEach(function (a) {
            if (!a || !a.eintrag || !a.eintrag.id) return;
            const g = gruppen.find(function (x) { return gleicheKarte(x.eintrag, a.eintrag); });
            if (g) g.n += a.n; else gruppen.push({ eintrag: a.eintrag, n: a.n });
        });
        return gruppen;
    }

    /** Kopien, die als Original in der Box liegen (Proxys zaehlen nicht). */
    function drinOriginal(k) { return k && k.status === 'original' ? drin(k) : 0; }

    /**
     * Die Liste zum Aktiven Deck machen.
     *   weg 'proxy'     — was als Original drinliegt, bleibt; der Rest ist Proxy.
     *                     Karten, von denen nichts in der Box liegt, gelten dort
     *                     als „Proxy drin“.
     *   weg 'sammlung' / 'aufnehmen' — wahl[id] = [{ id, set, number, key, n }]
     *                     kommt als Original dazu; was dann noch fehlt, ist im Deck
     *                     Proxy, in der Box bleibt es „offen“ (Wunschliste, Wants).
     * Liefert { box, hinzu, erhoeht, schon }.
     */
    function aktivesDeckSetzen(box, aufgeloest, weg, wahl, heute) {
        const erg = listeEinlegen(box, aufgeloest, heute);
        let neu = erg.box;
        const aktiv = [];
        listeGruppieren(aufgeloest).forEach(function (g) {
            const k = neu.karten.find(function (x) { return gleicheKarte(x, g.eintrag); });
            if (!k) return;
            const n = anzahlBegrenzen(g.n);
            if (weg === 'proxy') {
                if (k.status !== 'original' && drin(k) < n) {
                    neu = karteAendern(neu, k.id, function (x) {
                        const da = drin(x);
                        const liste = x.drucke.map(function (d) { return Object.assign({}, d); });
                        const haupt = liste.find(function (d) { return d.id === g.eintrag.id; });
                        if (haupt) haupt.n += n - da;
                        else liste.push({ id: g.eintrag.id, set: g.eintrag.set, number: g.eintrag.number, n: n - da });
                        return Object.assign(x, { drucke: liste, status: 'proxy', neu: null });
                    });
                }
            } else {
                const dazu = ((wahl && wahl[g.eintrag.id]) || []).filter(function (w) { return w && w.id && nullBis(w.n) > 0; });
                if (dazu.length) {
                    neu = karteAendern(neu, k.id, function (x) {
                        // Lag die Karte nur als Proxy drin, ersetzen die echten sie.
                        const liste = x.status === 'original' ? x.drucke.map(function (d) { return Object.assign({}, d); }) : [];
                        dazu.forEach(function (w) {
                            let d = liste.find(function (y) { return y.id === w.id; });
                            if (!d) { d = { id: w.id, set: w.set, number: w.number, n: 0 }; liste.push(d); }
                            const m = nullBis(w.n);
                            d.n += m;
                            if (w.key === 'r') d.r = nullBis(d.r) + m;
                            else if (w.key && w.key !== 'n') { d.v = Object.assign({}, d.v || {}); d.v[w.key] = nullBis(d.v[w.key]) + m; }
                        });
                        return Object.assign(x, { drucke: liste, status: 'original', neu: null });
                    });
                }
            }
            const jetzt = neu.karten.find(function (x) { return x.id === k.id; });
            aktiv.push({ id: g.eintrag.id, refs: g.eintrag.refs || [], name: g.eintrag.name, set: g.eintrag.set, number: g.eintrag.number,
                typ: g.eintrag.typ || '', n: n,
                // Nur Proxys, die nicht als „Proxy drin“ in der Box stehen — die zaehlt aktivStand dort selbst.
                proxy: Math.max(0, n - drinOriginal(jetzt) - (jetzt && jetzt.status === 'proxy' ? drin(jetzt) : 0)) });
        });
        neu.aktiv = { stand: heute, karten: aktiv };
        return { box: neu, hinzu: erg.hinzu, erhoeht: erg.erhoeht, schon: erg.schon };
    }

    /** Was vom Aktiven Deck echt, Proxy oder weg ist: { gesamt, original, proxy, fehlt, zeilen }. */
    function aktivStand(box) {
        const karten = (box && box.aktiv && Array.isArray(box.aktiv.karten)) ? box.aktiv.karten : null;
        if (!karten || !karten.length) return null;
        const aus = { gesamt: 0, original: 0, proxy: 0, fehlt: 0, stand: box.aktiv.stand || null, zeilen: [] };
        karten.forEach(function (z) {
            const k = (box.karten || []).find(function (x) { return gleicheKarte(x, z); });
            const n = anzahlBegrenzen(z.n);
            const original = Math.min(n, drinOriginal(k));
            const alsProxy = nullBis(z.proxy) + (k && k.status === 'proxy' ? drin(k) : 0);
            const proxy = Math.min(n - original, alsProxy);
            aus.gesamt += n; aus.original += original; aus.proxy += proxy; aus.fehlt += n - original - proxy;
            // UI-180: gedruckt wird das festgelegte Artwork (FE-64), sonst der Print der Liste
            const art = k && k.artwork && k.artwork.set && k.artwork.number ? k.artwork : z;
            aus.zeilen.push({ karte: z, druck: { set: art.set, number: art.number }, n: n, original: original, proxy: proxy, fehlt: n - original - proxy });
        });
        return aus;
    }

    /**
     * Vorschlag fuer „Aus Sammlung“: brauche Kopien, Fassungen in der Reihenfolge
     * [{ id, key, besitz, frei }] (besitz = ohne die Kopien, die schon in DIESER Box
     * liegen). Zuerst freie Kopien (nicht in anderen Boxen),
     * dann der Rest; nie mehr, als die Sammlung hat. Liefert Mengen je Fassung.
     */
    function sammlungVorschlag(brauche, fassungen) {
        let rest = nullBis(brauche);
        const mengen = (fassungen || []).map(function () { return 0; });
        ['frei', 'besitz'].forEach(function (feld) {
            (fassungen || []).forEach(function (f, i) {
                const m = Math.min(rest, Math.max(0, nullBis(f[feld]) - mengen[i]));
                mengen[i] += m; rest -= m;
            });
        });
        return mengen;
    }

    /** Namen gelten als gleich, wenn einer im anderen steckt (nur Gegenprobe, nie Zuordnung). */
    function namenVertragen(a, b) {
        const k = function (t) { return String(t || '').toLowerCase().replace(/[^a-z0-9]/g, ''); };
        const x = k(a), y = k(b);
        if (!x || !y) return true;
        return x.indexOf(y) >= 0 || y.indexOf(x) >= 0;
    }

    /**
     * Karte aus der Box nehmen. Sie wird gemerkt (Hausi, 28.09.2026): wird
     * sie spaeter oefter gespielt, bietet das Aktualisieren sie wieder an,
     * statt sie still zurueckzulegen oder sie fuer immer zu vergessen.
     */
    function entfernen(box, id, heute) {
        const k = (box.karten || []).find(function (x) { return x.id === id; });
        if (!k) return box;
        const merk = { id: k.id, refs: k.refs || [], name: k.name, set: k.set, number: k.number,
            bild: k.bild || '', typ: k.typ || '', anteil: k.anteil == null ? null : k.anteil, datum: heute || null };
        const entfernt = (box.entfernt || []).filter(function (e) { return !gleicheKarte(e, k); }).concat([merk]);
        return Object.assign({}, box, {
            karten: (box.karten || []).filter(function (x) { return x.id !== id; }),
            entfernt: entfernt,
            wieder: (box.wieder || []).filter(function (w) { return !gleicheKarte(w, k); })
        });
    }

    /** Angebotene Karte wieder aufnehmen: sie kommt als "fehlt" mit Marke "Neu" in die Box. */
    function wiederAufnehmen(box, id, heute) {
        const w = (box.wieder || []).find(function (x) { return x.id === id; });
        if (!w) return box;
        const eintrag = Object.assign({}, w, {
            gefordert: w.maxAnzahl > 0 ? w.maxAnzahl : null, drucke: [],
            status: 'fehlt', manuell: false, inDaten: true, neu: heute
        });
        delete eintrag.anteilVorher; delete eintrag.entferntAm;
        return Object.assign({}, box, {
            karten: (box.karten || []).concat([eintrag]),
            wieder: (box.wieder || []).filter(function (x) { return x.id !== id; }),
            entfernt: (box.entfernt || []).filter(function (e) { return !gleicheKarte(e, w); })
        });
    }

    /** Angebot ablehnen: draussen lassen, und erst wieder anbieten, wenn der Anteil weiter steigt. */
    function draussenLassen(box, id) {
        const w = (box.wieder || []).find(function (x) { return x.id === id; });
        if (!w) return box;
        return Object.assign({}, box, {
            wieder: (box.wieder || []).filter(function (x) { return x.id !== id; }),
            entfernt: (box.entfernt || []).map(function (e) {
                return gleicheKarte(e, w) ? Object.assign({}, e, { anteil: w.anteil == null ? e.anteil : w.anteil }) : e;
            })
        });
    }

    // ── Filter und Sortierung der Box-Ansicht ──

    const ELEMENTE = ['Grass', 'Fire', 'Water', 'Lightning', 'Psychic', 'Fighting',
        'Darkness', 'Metal', 'Fairy', 'Dragon', 'Colorless'];

    /* FE-124 (Hausi 19.12.2026): Kartenart, Regulation Mark und Typ sind Mehrfachauswahl.
       Gespeichert als Liste mit Komma ('G,keine'); 'alle' oder leer = keine Einschraenkung. */
    const MEHRFACH = { art: true, marke: true, element: true };
    function mehrfachListe(v) {
        if (Array.isArray(v)) return v.filter(Boolean);
        const s = String(v == null ? '' : v);
        if (!s || s === 'alle') return [];
        return s.split(',').filter(Boolean);
    }
    /** Ein Knopf einer Mehrfachreihe an/aus; 'alle' setzt zurueck. */
    function mehrfachUmschalten(alt, wert) {
        if (wert === 'alle') return 'alle';
        const l = mehrfachListe(alt);
        const i = l.indexOf(wert);
        if (i >= 0) l.splice(i, 1); else l.push(wert);
        return l.length ? l.join(',') : 'alle';
    }

    /** Passt eine Karte zu den Filtern? filter = {anteil, art, element, marke}. */
    function filterPasst(k, filter, element, markenVon) {
        const f = filter || {};
        const a = k.anteil == null ? null : Number(k.anteil);
        if (f.anteil && f.anteil !== 'alle') {
            if (f.anteil === 'u10') { if (!(a != null && a < 10)) return false; }
            else if (!(a != null && a >= Number(f.anteil))) return false;
        }
        const arten = mehrfachListe(f.art);
        const art = artVon(k);
        if (arten.length && arten.indexOf(art) < 0) return false;
        // Typ greift nur, wenn Pokémon gewaehlt ist, und nur fuer Pokémon-Karten.
        const elemente = mehrfachListe(f.element);
        if (arten.indexOf('Pokemon') >= 0 && art === 'Pokemon' && elemente.length && elemente.indexOf(element) < 0) return false;
        const marken = mehrfachListe(f.marke);
        if (marken.length) {
            // FE-55: Regulation Mark. 'keine' = die Daten kennen keine Marke fuer den Druck.
            const ms = typeof markenVon === 'function' ? (markenVon(k) || []) : [];
            const passt = marken.some(function (m) { return m === 'keine' ? ms.length === 0 : ms.indexOf(m) >= 0; });
            if (!passt) return false;
        }
        return true;
    }

    /*
     * Hauptfilter "Format" (Hausi, 28.09.2026 abends). Alle Zahlen stammen
     * aus den Rotationen-Daten (Anteil der Karte je Format, k.formate) und
     * aus data/format_window.json + data/sets.json (Legalitaet).
     *
     *   aktuell  — im neuesten Format mit Turnierdaten gespielt
     *   standard — mindestens ein Druck ist im aktuellen Standard legal
     *   expanded — kein Druck ist im Standard legal
     *   raus     — vorher >= META_SCHWELLE, jetzt darunter (oder gar nicht)
     *   neu      — jetzt >= META_SCHWELLE, vorher darunter (oder gar nicht)
     *   rotiert  — vor der letzten Rotation legal, jetzt nicht mehr
     *
     * kontext = { aktuell, vorher, legal(k) -> true|false|null, legalVorRotation(k) }
     * Unbekannt (null) passt zu keinem der Legalitaetsfilter — lieber eine
     * Karte zu wenig anzeigen als eine falsch einsortieren.
     */
    const META_SCHWELLE = 10;

    function anteilIn(k, fmt) {
        const f = k && k.formate;
        if (!f || !fmt) return 0;
        const v = Number(f[fmt]);
        return Number.isFinite(v) ? v : 0;
    }

    /**
     * Wurde der Archetyp der Box im Format ueberhaupt gespielt? Abgeleitet aus
     * den Karten: spielt irgendein Deck des Archetyps in diesem Format, hat
     * mindestens eine Karte der Box dort einen Anteil ueber 0.
     */
    function imFormatGespielt(box, fmt) {
        if (!box || !fmt) return false;
        return (box.karten || []).some(function (k) { return anteilIn(k, fmt) > 0; });
    }

    /**
     * UI-51 (Hausi, 30.09.2026): Stufe einer Box, damit man beim Bauen die
     * legalen zuerst sieht.
     *   'gespielt' — der Archetyp hat im neuesten Format mit Turnierdaten
     *                Decks (imFormatGespielt) — gruen
     *   'legal'    — nicht gespielt, aber die HAUPTKARTE hat einen
     *                Standard-legalen Druck — gelb
     *   'raus'     — die Hauptkarte ist nicht mehr legal — grau
     *   null       — unbekannt (Formatdaten noch nicht da, Legalitaet
     *                unbekannt): keine Farbe, lieber keine Aussage als eine
     *                falsche
     *
     * WARUM DIE HAUPTKARTE (live gemessen 30.09.2026, zwei Anlaeufe): eine
     * Box sammelt ueber alle Formate. Mit allen Kernkarten stand Iron Thorns
     * grau da, wegen Arven OBF 186 und Iono PAF 80; mit allen Kern-Pokemon
     * noch Archaludon (Archaludon ex SSP, legal) wegen Radiant Greninja ASR
     * und Iron Bundle PAR. Beides sind Mitspieler, die man tauscht. Das
     * Deck steht und faellt mit seiner Hauptkarte — dieselbe Regel wie bei
     * den Familien in js/app-past-meta.js (FE-19). Hat die Box keine
     * erkennbare Hauptkarte ("Ancient Box"), fragen wir die Kern-Pokemon
     * (Anteil >= 50 %).
     */
    const KERN_SCHWELLE = 50;
    const ZUSATZ_NAME = /\s+(ex|EX|V|VSTAR|VMAX|GX|V-UNION)$/;

    function grundnameKarte(name) {
        let n = String(name || '').trim();
        for (;;) {
            const m = n.match(ZUSATZ_NAME);
            if (!m) return n;
            n = n.slice(0, m.index);
        }
    }

    /** Hauptkarte einer Box: das Pokemon, dessen Name (ganz oder hinterer
     *  Teil) vorne im Archetyp- bzw. Familiennamen steht; der laengste
     *  Treffer, dann der ganze Name, dann der hoechste Anteil. Liefert [] oder
     *  [karte]; die Drucke derselben Karte stecken in k.refs. */
    /* Hauptkarte per Hand (Hausi, 01.10.2026): der Name nennt nicht immer das
       Pokemon, um das sich das Deck baut. "Dudunsparce Control" spielt
       Pidgeot ex als Hauptkarte, die Namensregel fand Dudunsparce (legal).
       Schluessel: Archetypname, Wert: Grundname der Hauptkarte IN DER BOX
       (gesucht unter den Pokemon der Box, nie in fremden Daten). */
    const HAUPTKARTE_PER_HAND = { 'Dudunsparce Control': 'Pidgeot' };

    function hauptkartenDerBox(box) {
        const a = String((box && box.archetyp) || '');
        const name = a.indexOf(FAMILIE) === 0 ? a.slice(FAMILIE.length) : a;
        const hand = HAUPTKARTE_PER_HAND[name];
        if (hand) {
            let beste = null;
            (box && box.karten || []).forEach(function (k) {
                if (k.manuell || k.typ !== 'Pokemon' || grundnameKarte(k.name) !== hand) return;
                if (!beste || (Number(k.anteil) || 0) > (Number(beste.anteil) || 0)) beste = k;
            });
            if (beste) return [beste];
        }
        let best = null;
        (box && box.karten || []).forEach(function (k) {
            if (k.manuell || k.typ !== 'Pokemon') return;
            const woerter = grundnameKarte(k.name).split(' ');
            for (let i = 0; i < woerter.length; i++) {
                const teil = woerter.slice(i).join(' ');
                if (teil && (name === teil || name.indexOf(teil + ' ') === 0)) {
                    const wert = [teil.length, i === 0 ? 1 : 0, Number(k.anteil) || 0];
                    if (!best || wert[0] > best.wert[0] || (wert[0] === best.wert[0] && (wert[1] > best.wert[1]
                        || (wert[1] === best.wert[1] && wert[2] > best.wert[2])))) best = { wert: wert, k: k };
                    break;
                }
            }
        });
        return best ? [best.k] : [];
    }

    function boxStufe(box, kontext) {
        const c = kontext || {};
        // Eigene Box (Hausi, 03.10.2026): hat keinen Archetyp und kein Format, bekommt
        // aber wie die anderen einen Seitenbalken, in eigener Farbe.
        if (box && box.eigen === true) return 'eigen';
        if (!box || !c.aktuell) return null;
        if (imFormatGespielt(box, c.aktuell)) return 'gespielt';
        if (typeof c.legal !== 'function' || !c.legalBekannt) return null;
        const haupt = hauptkartenDerBox(box);
        if (haupt.length) {
            const l = c.legal(haupt[0]);
            return l === true ? 'legal' : (l === false ? 'raus' : null);
        }
        const kern = (box.karten || []).filter(function (k) {
            return !k.manuell && k.typ === 'Pokemon' && Number(k.anteil) >= KERN_SCHWELLE;
        });
        if (!kern.length) return null;
        let unbekannt = false;
        for (let i = 0; i < kern.length; i++) {
            const l = c.legal(kern[i]);
            if (l === false) return 'raus';
            if (l !== true) unbekannt = true;
        }
        return unbekannt ? null : 'legal';
    }

    const STUFEN_RANG = { gespielt: 0, legal: 1, raus: 2, eigen: 3 };

    /**
     * Reihenfolge der Box-Chips (UI-51/UI-52): nach Stufe (gespielt, legal,
     * raus, unbekannt), innerhalb die bisherige Reihenfolge. Eine Box, deren
     * Archetyp zu einer Familie gehoert, fuer die es eine Familienbox gibt,
     * steht direkt unter dieser (Rang 'mitglied'); Familienboxen und Boxen
     * ohne Familie haben Rang 'kopf'. familieVon(archetyp) -> Name|undefined.
     * Liefert [{ box, stufe, rang }].
     */
    function chipReihe(liste, kontext, familieVon) {
        const stufeVon = new Map();
        (liste || []).forEach(function (b) { stufeVon.set(b, boxStufe(b, kontext)); });
        const rang = function (b) { const s = stufeVon.get(b); return s && STUFEN_RANG[s] != null ? STUFEN_RANG[s] : 3; };
        const sortiert = (liste || []).map(function (b, i) { return { b: b, i: i }; })
            .sort(function (x, y) { return rang(x.b) - rang(y.b) || x.i - y.i; })
            .map(function (x) { return x.b; });
        const familienBox = new Map();
        sortiert.forEach(function (b) {
            const a = String(b.archetyp || '');
            if (a.indexOf(FAMILIE) === 0) familienBox.set(a.slice(FAMILIE.length), b);
        });
        const unter = new Map();
        const eingereiht = new Set();
        sortiert.forEach(function (b) {
            const a = String(b.archetyp || '');
            if (a.indexOf(FAMILIE) === 0 || typeof familieVon !== 'function') return;
            const f = familieVon(a);
            const kopf = f && familienBox.get(f);
            if (!kopf) return;
            if (!unter.has(kopf)) unter.set(kopf, []);
            unter.get(kopf).push(b);
            eingereiht.add(b);
        });
        const aus = [];
        sortiert.forEach(function (b) {
            if (eingereiht.has(b)) return;
            aus.push({ box: b, stufe: stufeVon.get(b), rang: 'kopf' });
            (unter.get(b) || []).forEach(function (m) { aus.push({ box: m, stufe: stufeVon.get(m), rang: 'mitglied' }); });
        });
        return aus;
    }

    function formatPasst(k, wahl, kontext, box) {
        if (!wahl || wahl === 'alle') return true;
        const c = kontext || {};
        if (wahl === 'aktuell') return anteilIn(k, c.aktuell) > 0;
        // Hausi, 29.09.2026: „aus dem Meta gefallen“ nur, wenn der Archetyp im
        // neuen Meta gespielt wurde — ohne Deck im neuen Meta faellt nichts heraus.
        if (wahl === 'raus') return (!box || imFormatGespielt(box, c.aktuell))
            && anteilIn(k, c.vorher) >= META_SCHWELLE && anteilIn(k, c.aktuell) < META_SCHWELLE;
        if (wahl === 'neu') return anteilIn(k, c.aktuell) >= META_SCHWELLE && anteilIn(k, c.vorher) < META_SCHWELLE;
        const legal = typeof c.legal === 'function' ? c.legal(k) : null;
        if (wahl === 'standard') return legal === true;
        if (wahl === 'expanded') return legal === false;
        if (wahl === 'rotiert') {
            const vorher = typeof c.legalVorRotation === 'function' ? c.legalVorRotation(k) : null;
            return legal === false && vorher === true;
        }
        return true;
    }

    /** Neuestes und vorletztes Format mit Turnierdaten, nach max_date im Manifest. */
    function formateNachDatum(manifest) {
        const keys = (manifest && manifest.meta_keys) || [];
        const chunks = (manifest && manifest.chunks) || [];
        const daten = (manifest && manifest.chunk_dates) || {};
        return keys.map(function (k, i) {
            const d = daten[chunks[i]] || {};
            return { key: k, bis: d.max_date || '' };
        }).filter(function (x) { return x.bis; })
          .sort(function (a, b) { return a.bis < b.bis ? 1 : (a.bis > b.bis ? -1 : 0); });
    }

    /**
     * Blockanfang vor der letzten Rotation: das juengste Anfangsset aus den
     * Formatschluesseln (BRS-…, SVI-…, TEF-…), das aelter ist als das
     * aktuelle oldest_legal_set. Reihenfolge aus data/sets.json.
     */
    function blockVorRotation(metaKeys, aeltestesLegal, setOrder) {
        const o = setOrder || {};
        const jetzt = o[String(aeltestesLegal || '').toUpperCase()];
        if (jetzt == null) return null;
        let best = null;
        (metaKeys || []).forEach(function (key) {
            const start = String(key).split('-')[0].toUpperCase();
            const v = o[start];
            if (v == null || v >= jetzt) return;
            if (!best || v > o[best]) best = start;
        });
        return best;
    }

    /**
     * Anteil je Format an die frischen Eintraege haengen.
     * jeFormat = { 'TEF-PBL': [{ ids: ['PBL-12', 'SVP-1'], anteil: 80 }], … }
     * Verbunden wird ueber (Set, Nummer) — der Eintrag und alle seine
     * internationalen Drucke —, nie ueber den Namen. Mehrere Treffer in
     * einem Format (zwei Drucke derselben Karte): der hoechste Anteil.
     */
    function formateZuordnen(frische, jeFormat) {
        const formate = Object.keys(jeFormat || {});
        return (frische || []).map(function (f) {
            if (!f || !f.id) return f;
            const ids = new Set([f.id].concat(f.refs || []));
            const aus = {};
            formate.forEach(function (fmt) {
                (jeFormat[fmt] || []).forEach(function (r) {
                    const a = Number(r && r.anteil);
                    if (!Number.isFinite(a)) return;
                    if (!(r.ids || []).some(function (id) { return ids.has(id); })) return;
                    if (aus[fmt] == null || a > aus[fmt]) aus[fmt] = a;
                });
            });
            return Object.assign({}, f, { formate: aus });
        });
    }

    /** Ist eine der Kennungen (Set-Nummer) in einem der Sets? */
    function druckIn(ids, sets) {
        if (!sets) return null;
        return (ids || []).some(function (id) {
            const set = String(id).split('-')[0];
            return sets.has(set);
        });
    }

    /**
     * DA-18 (gemessen 30.09.2026): getFormatLegalSetCodes zaehlt SVP und SVE
     * pauschal als Standard. 36 Karten der Rotationen-Daten haben einen
     * SVP-Druck, aber keinen Druck im Standardfenster — darunter Iono PAF 80
     * (SVP 124) und Charizard ex OBF 125, beide rotiert. Ob ein Promo legal
     * ist, haengt an seiner Regulierungsmarke, und die fuehrt keine unserer
     * Dateien. Deshalb: ein Druck in einem echten Set des Fensters ist
     * legal; stuetzt sich die Legalitaet NUR auf SVP/SVE, gilt sie nur mit
     * Beleg (die Karte liegt in Decks des Formats); ohne Beleg ist ein
     * Nachdruck einer rotierten Set-Karte nicht legal, ein reiner Promo
     * unbekannt (null).
     */
    const PAUSCHAL_LEGAL = { SVP: 1, SVE: 1 };

    /**
     * DA-28 (Hausi, 30.09.2026): die Regulierungsmarke entscheidet, nicht die
     * Pauschale. Datei data/regulation_marks.json (limitlesstcg.com, je Marke
     * G/H/I/J die (Set, Nummer)-Drucke). Gilt nur fuer Promo-Sets aus
     * PAUSCHAL_LEGAL und MEP; ein Druck ohne Marke in den Daten (SVE) bleibt
     * bei der alten Regel. Nie ueber den Namen, nur (Set, Nummer).
     */
    const MARKEN_REIHE = ['G', 'H', 'I', 'J', 'K', 'L'];
    const MARKEN_SETS = { SVP: 1, SVE: 1, MEP: 1 };

    function markenIndex(daten) {
        if (!daten || !daten.marks) return null;
        const mk = {};
        Object.keys(daten.marks).forEach(function (marke) {
            const sets = daten.marks[marke] || {};
            Object.keys(sets).forEach(function (set) {
                (mk[set] = mk[set] || {});
                String(sets[set]).split(',').forEach(function (teil) {
                    const r = /^(\d+)-(\d+)$/.exec(teil);
                    if (r) { for (let n = +r[1]; n <= +r[2]; n++) mk[set][String(n)] = marke; }
                    else if (teil) mk[set][teil] = marke;
                });
            });
        });
        return mk;
    }

    /** Haeufigste Marke der Drucke eines Sets (z. B. TEF -> H), sonst null. */
    function markeDesSets(index, set) {
        const s = index && index[set];
        if (!s) return null;
        const z = {};
        Object.keys(s).forEach(function (n) { z[s[n]] = (z[s[n]] || 0) + 1; });
        const ks = Object.keys(z).sort(function (a, b) { return z[b] - z[a]; });
        return ks[0] || null;
    }

    /**
     * FE-55 (Hausi, 04.10.2026): Regulation Mark je Karte aus data/regulation_marks.json,
     * nur ueber (Set, Nummer), nie ueber den Namen. Liegen Drucke in der Box (Sonderdruck
     * getauscht), zaehlen deren Marken, sonst der Druck der Karte. Leere Liste = unbekannt.
     * index = markenIndex(daten); Rueckgabe z. B. ['H'].
     */
    function markenVonKarte(k, index) {
        if (!index || !k) return [];
        const marke = function (set, nr) {
            const s = index[String(set || '').toUpperCase()];
            if (!s) return null;
            const n = /^\d+$/.test(String(nr)) ? String(nr).replace(/^0+/, '') || '0' : String(nr);
            return s[n] || null;
        };
        const aus = [];
        const dazu = function (set, nr) { const m = marke(set, nr); if (m && aus.indexOf(m) < 0) aus.push(m); };
        const gewaehlt = (k.drucke || []).filter(function (d) { return d && d.n > 0; });
        if (gewaehlt.length) gewaehlt.forEach(function (d) { dazu(d.set, d.number); });
        else dazu(k.set, k.number);
        return aus;
    }

    /** Kontext { index, legal:Set } fuer ein Format, dessen aeltestes legales Set bekannt ist. */
    function markenKontext(daten, aeltestesSet) {
        const index = markenIndex(daten);
        const ab = markeDesSets(index, aeltestesSet);
        if (!index || !ab || MARKEN_REIHE.indexOf(ab) < 0) return null;
        const legal = new Set(MARKEN_REIHE.slice(MARKEN_REIHE.indexOf(ab)));
        return { index: index, legal: legal };
    }

    /**
     * Basis-Energien sind immer legal — ausser Fairy-Energie: den Typ gibt es
     * im Standard nicht mehr (Hausi, 30.09.2026). true / false fuer eine Basis-
     * Energie, null fuer jede andere Karte (dann entscheidet der Druck).
     */
    function basisEnergieRegel(rec) {
        if (!rec || !/^basic energy$/i.test(String(rec.type || ''))) return null;
        return /fairy/i.test(String(rec.name_en || rec.name || '')) ? false : true;
    }

    function druckMarke(markenK, id) {
        const teile = String(id).split('-');
        const set = teile[0];
        /* 01.10.2026 (Hausi: Gholdengo, Iron Valiant, Roaring Moon standen
           gelb): die Marke gilt fuer JEDEN Druck, nicht nur fuer Promos.
           Prismatic Evolutions (PRE) liegt im Standardfenster, traegt aber
           Nachdrucke mit Marke G — Gholdengo ex PRE 164, Iron Valiant ex PRE
           157, Roaring Moon ex PRE 162 — und die zaehlten bisher als legal,
           weil das SET im Fenster liegt. Ein Druck ohne Marke in den Daten
           bleibt bei der Set-Regel. */
        if (!markenK) return null;
        const nr = teile.slice(1).join('-').replace(/^0+(?=\d)/, '');
        return (markenK.index[set] && markenK.index[set][nr]) || null;
    }

    function druckLegal(ids, sets, beleg, markenK) {
        if (!sets) return null;
        if (markenK) {
            let mitMarke = false, markeLegal = false, echtMarke = false;
            (ids || []).forEach(function (id) {
                const set = String(id).split('-')[0];
                const m = druckMarke(markenK, id);
                if (m) { mitMarke = true; if (markenK.legal.has(m)) markeLegal = true; }
                else if (sets.has(set) && !PAUSCHAL_LEGAL[set] && !MARKEN_SETS[set]) echtMarke = true;
            });
            if (markeLegal || echtMarke) return true;
            if (mitMarke) return false;
        }
        let pauschal = false;
        const echt = (ids || []).some(function (id) {
            const set = String(id).split('-')[0];
            if (!sets.has(set)) return false;
            if (PAUSCHAL_LEGAL[set]) { pauschal = true; return false; }
            return true;
        });
        if (echt) return true;
        if (!pauschal) return false;
        if (beleg) return true;
        /* Nachtrag (Hausi, 30.09.2026): Charizard ex OBF/MEW und Miraidon ex
           SVI sind rotiert, ihre SVP-Drucke auch. Ein Promo, der eine Karte
           aus einem Set nachdruckt, das nicht mehr im Fenster liegt, traegt
           deren Marke — also nicht legal. Unbekannt bleibt nur ein reiner
           Promo ohne Set-Druck (z. B. Pecharunt SVP 149), solange ihn kein
           Deck des Formats spielt. */
        const setDruck = (ids || []).some(function (id) {
            const set = String(id).split('-')[0];
            return set && !PAUSCHAL_LEGAL[set];
        });
        return setDruck ? false : null;
    }

    function elementRang(e) {
        const i = ELEMENTE.indexOf(String(e || ''));
        return i >= 0 ? i : ELEMENTE.length;
    }

    /**
     * Eintraege [{box, k, element}] sortieren.
     *  'anteil' — Standard: in einer Box die Reihenfolge der Kartenuebersicht,
     *             ueber mehrere Boxen der Anteil (hoechster zuerst).
     *  'art'    — wie man Karten einsortiert: Pokemon nach Typ (Pflanze,
     *             Feuer, Wasser …), dann Supporter, Items, Tools, Stadien,
     *             Ace Spec, Energie; innerhalb nach Name.
     */
    function sortieren(eintraege, art, eineBox, h) {
        const reihe = function (k) { return Number.isFinite(k.reihe) ? k.reihe : 1e9; };
        const name = function (e) { return String(e.k.name || ''); };
        const boxName = function (e) { return anzeigeName(e.box); };
        /* FE-88 (15.12.2026, Hausi): dazu Name, Set und Regulation Mark.
           „Name“ sortiert nach dem ANGEZEIGTEN Namen (deutsch auf der deutschen
           Seite), damit zwei Drucke derselben Karte nebeneinander stehen —
           neuestes Set zuerst. */
        h = h || {};
        const zeigName = function (e) { return String((h.name ? h.name(e.k) : '') || e.k.name || ''); };
        const setOrd = function (e) { const o = h.setOrd ? Number(h.setOrd(String(e.k.set || '').toUpperCase())) : 0; return Number.isFinite(o) ? o : 0; };
        const nummer = function (a, b) {
            const x = parseInt(a.k.number, 10), y = parseInt(b.k.number, 10);
            if (Number.isFinite(x) && Number.isFinite(y) && x !== y) return x - y;
            return String(a.k.number || '').localeCompare(String(b.k.number || ''));
        };
        const vergleich = function (x, y) { return x.localeCompare(y, h.lang || undefined, { sensitivity: 'base' }); };
        const markeRang = function (e) {
            const m = h.marke ? (h.marke(e.k) || []) : [];
            let best = -1;
            m.forEach(function (x) { best = Math.max(best, MARKEN_REIHE.indexOf(x)); });
            return best;
        };
        /* „Entwicklung“ (Hausi 15.12.2026: „dass die Entwicklungsstufen
           nebeneinander sind“): Pokédex-Nummer, darin Basis → Phase 1 → Phase 2.
           Eine Entwicklungsreihe hat fast immer aufeinanderfolgende Nummern
           (Bidiza 399 → Bidifas 400). Ueber Generationen hinweg (Pichu 172 →
           Pikachu 25) steht sie NICHT beisammen: die Kartendaten kennen kein
           „entwickelt sich aus“. Ohne Pokédex-Nummer (Trainer, Energie) ans Ende. */
        const dex = function (e) { const n = h.dex ? Number(h.dex(e.k)) : NaN; return Number.isFinite(n) && n > 0 ? n : 1e9; };
        const stufe = function (e) { return h.stufe ? Number(h.stufe(e.k)) || 0 : 0; };
        /* FE-117 (Hausi 18.12.2026, Knapfel/Sirapfel/Hydrapfel lagen auseinander):
           mit den Vorstufen-Daten steht jede Entwicklungsreihe beisammen — an der
           kleinsten Pokédex-Nummer der Reihe, darin nach Entwicklungstiefe. */
        const fam = new Map();
        const famDex = new Map();
        if (art === 'entwicklung' && typeof h.familie === 'function') {
            eintraege.forEach(function (e) {
                const f = h.familie(e.k);
                fam.set(e, f);
                if (f) famDex.set(f.id, Math.min(famDex.has(f.id) ? famDex.get(f.id) : 1e9, dex(e)));
            });
        }
        const fDex = function (e) { const f = fam.get(e); return f ? famDex.get(f.id) : dex(e); };
        const fId = function (e) { const f = fam.get(e); return f ? f.id : ''; };
        const fTiefe = function (e) { const f = fam.get(e); return f ? f.tiefe : stufe(e); };
        return eintraege.slice().sort(function (a, b) {
            if (art === 'entwicklung') {
                return fDex(a) - fDex(b) || fId(a).localeCompare(fId(b)) || fTiefe(a) - fTiefe(b)
                    || dex(a) - dex(b) || stufe(a) - stufe(b) || typRang(artVon(a.k)) - typRang(artVon(b.k))
                    || vergleich(zeigName(a), zeigName(b)) || setOrd(b) - setOrd(a) || nummer(a, b)
                    || boxName(a).localeCompare(boxName(b));
            }
            if (art === 'name') {
                return vergleich(zeigName(a), zeigName(b)) || setOrd(b) - setOrd(a) || nummer(a, b)
                    || boxName(a).localeCompare(boxName(b));
            }
            if (art === 'set') {
                return setOrd(b) - setOrd(a) || String(a.k.set || '').localeCompare(String(b.k.set || ''))
                    || nummer(a, b) || vergleich(zeigName(a), zeigName(b)) || boxName(a).localeCompare(boxName(b));
            }
            if (art === 'marke') {
                return markeRang(b) - markeRang(a) || vergleich(zeigName(a), zeigName(b)) || setOrd(b) - setOrd(a)
                    || nummer(a, b) || boxName(a).localeCompare(boxName(b));
            }
            if (art === 'art') {
                return typRang(artVon(a.k)) - typRang(artVon(b.k))
                    || (a.k.typ === 'Pokemon' ? elementRang(a.element) - elementRang(b.element) : 0)
                    || name(a).localeCompare(name(b))
                    || String(a.k.id).localeCompare(String(b.k.id))
                    || boxName(a).localeCompare(boxName(b));
            }
            if (eineBox) {
                return reihe(a.k) - reihe(b.k)
                    || typRang(artVon(a.k)) - typRang(artVon(b.k))
                    || (Number(b.k.anteil) || 0) - (Number(a.k.anteil) || 0)
                    || name(a).localeCompare(name(b));
            }
            return (Number(b.k.anteil) || 0) - (Number(a.k.anteil) || 0)
                || typRang(artVon(a.k)) - typRang(artVon(b.k))
                || name(a).localeCompare(name(b))
                || boxName(a).localeCompare(boxName(b));
        });
    }

    /**
     * FE-88: passt eine Karte zur Suche in der Box? Jedes Wort muss passen
     * (Name englisch und deutsch, Set, Nummer, „SET NR“, auch die anderen
     * Drucke der Karte). h.tokenPasst ist dieselbe Wortregel wie in der
     * Kartendatenbank (kartenSucheTokenPasst: reine Zahl = Kartennummer,
     * bekanntes Set-Kuerzel = Set); ohne sie gilt „Wort steckt im Text“.
     */
    function suchePasst(k, text, h) {
        const worte = String(text || '').toLowerCase().trim().split(/\s+/).filter(Boolean);
        if (!worte.length) return true;
        h = h || {};
        const drucke = [{ set: k.set, number: k.number }].concat((k.drucke || []).filter(Boolean));
        const de = String((h.deName ? h.deName(k) : '') || k.name_de || '');
        const teile = [k.name, k.name_en, de];
        drucke.forEach(function (d) {
            const s = String(d.set || ''), n = String(d.number || '');
            teile.push(s, n, s + ' ' + n, s + n);
        });
        const heu = teile.filter(Boolean).join(' ').toLowerCase();
        return worte.every(function (w) {
            if (typeof h.tokenPasst === 'function') {
                return drucke.some(function (d) {
                    return h.tokenPasst(w, heu, String(d.number || '').toLowerCase(), '', String(d.set || '').toLowerCase(), h.setKuerzel || null);
                });
            }
            return heu.indexOf(w) >= 0;
        });
    }

    /*
     * FE-93 (Hausi 16.12.2026): „+ Entwicklungsreihe“ in der Box-Suche.
     * Die Vorstufen kommen aus data/pokemon_vorstufen.json (Name -> Liste).
     * Eine Art ist der Name ohne Zusatz (ex, V, VMAX, -GX …); die Familie
     * ist alles, was ueber „entwickelt sich aus“ zusammenhaengt.
     */
    const ART_ZUSATZ = /(\s+(ex|EX|GX|V|VMAX|VSTAR|V-UNION|BREAK|LV\.X|Prime|LEGEND|δ|◇|☆|Star)|-GX|-EX)+$/;
    function artName(name) {
        return String(name || '').replace(/[\u200b-\u200d\ufeff]/g, '').trim().replace(ART_ZUSATZ, '').trim();
    }
    let familienGraph = null;
    let familienGraphVon = null;
    let reiheMerker = null;   // FE-117, fuer familieVon
    function entwicklungsFamilie(startNamen, vorstufen) {
        if (familienGraphVon !== vorstufen) {
            familienGraph = new Map();
            familienGraphVon = vorstufen;
            const kante = function (a, b) {
                if (!a || !b || a === b) return;
                if (!familienGraph.has(a)) familienGraph.set(a, new Set());
                if (!familienGraph.has(b)) familienGraph.set(b, new Set());
                familienGraph.get(a).add(b);
                familienGraph.get(b).add(a);
            };
            Object.keys(vorstufen || {}).forEach(function (n) {
                (vorstufen[n] || []).forEach(function (v) { kante(artName(n), artName(v)); });
            });
        }
        const familie = new Set();
        const stapel = (startNamen || []).map(artName).filter(Boolean);
        while (stapel.length) {
            const x = stapel.pop();
            if (familie.has(x)) continue;
            familie.add(x);
            (familienGraph.get(x) || []).forEach(function (y) { stapel.push(y); });
        }
        return familie;
    }
    /*
     * FE-93 (Hausi 16.12.2026, ASC 18 in der Hand): ein fehlender Reverse-
     * PREIS heisst nicht, dass es keinen Reverse gibt. Gesperrt wird nur,
     * wenn weder ein Preis da ist noch die Seltenheit einen Reverse kennt
     * (Common, Uncommon, Rare, Rare Holo).
     */
    const REVERSE_SELTENHEIT = /^(common|uncommon|rare|rare holo)$/i;
    function reverseMoeglich(seltenheit, preis) {
        return preis != null || REVERSE_SELTENHEIT.test(String(seltenheit || '').trim());
    }
    /*
     * FE-94 (Hausi 16.12.2026): alle Varianten eines Prints einzeln.
     * Schluessel aus data/kartenvarianten/<SET>.json: typ[-muster][-stempel[-art]],
     * dazu „stempel-play-pokemon“ (Prize Packs). Gespeichert wird:
     *   'n' = Grundfassung (Normal oder Holo)   — Sammlung collectionCounts, Box n−r−Σv
     *   'r' = Reverse ohne Muster               — collectionReverseCounts, Box r
     *   sonst der Schluessel                    — collectionVariantCounts, Box v[schluessel]
     */
    const MUSTER_DE = { energy: 'Energie', 'team-rocket': 'Team Rocket', pokeball: 'Pokéball', masterball: 'Meisterball',
        duskball: 'Finsterball', loveball: 'Sympaball', friendball: 'Freundesball', quickball: 'Flottball', cosmos: 'Cosmos',
        rainbow: 'Regenbogen', gold: 'Gold', 'cracked-ice': 'Cracked Ice', firework: 'Feuerwerk', league: 'Liga' };
    const STEMPEL_DE = { 'set-logo': 'Set-Logo', '1st-edition': '1. Edition', 'player-rewards-program': 'Play! Pokémon',  // TCGdex-Name fuer den Play!-Stempel der Prize Packs
        '30th-anniversary': '30 Jahre', '25th-celebration': '25 Jahre', 'pre-release': 'Prerelease', staff: 'Staff',
        'set-logo-staff': 'Set-Logo Staff', 'pokemon-center': 'Pokémon Center', 'play-pokemon': 'Play! Pokémon',
        'professor-program': 'Professor', 'regional-championships': 'Regionals',
        // FE-106: Halloween-Stempel (Pikachu-Kuerbis) aus den Trick-or-Trade-Boostern
        'trick-or-trade-2022': 'Halloween 2022', 'trick-or-trade-2023': 'Halloween 2023', 'trick-or-trade-2024': 'Halloween 2024' };
    function wortGross(t) {
        return String(t || '').split('-').filter(Boolean).map(function (w) { return w.charAt(0).toUpperCase() + w.slice(1); }).join(' ');
    }
    function variantenName(schluessel, deutsch) {
        const s = String(schluessel || '');
        const i = s.indexOf('stempel');
        const vorne = (i >= 0 ? s.slice(0, i) : s).replace(/-$/, '');
        const stempel = i >= 0 ? s.slice(i + 'stempel'.length).replace(/^-/, '') : null;
        const teile = vorne ? vorne.split('-') : [];
        const typ = teile.shift() || '';
        const muster = teile.join('-');
        const TYP = { normal: 'Normal', holo: 'Holo', reverse: 'Reverse' };
        let name = TYP[typ] || '';
        if (muster) name += ' ' + (deutsch ? (MUSTER_DE[muster] || wortGross(muster)) : wortGross(muster));
        if (stempel !== null) {
            const art = stempel ? (deutsch ? (STEMPEL_DE[stempel] || wortGross(stempel)) : wortGross(stempel)) : '';
            // FE-107: Play!-, Prize-Pack- und Halloween-Stempel heissen so, wie Sammler sie
            // nennen: „Play! Pokémon Stempel“, nicht „Stempel Player Rewards“.
            const nachgestellt = /^(player-rewards-program|play-pokemon|trick-or-trade-)/.test(stempel || '');
            const st = nachgestellt && art ? art + ' ' + (deutsch ? 'Stempel' : 'Stamp')
                : (deutsch ? 'Stempel' : 'Stamp') + (art ? ' ' + art : '');
            name = name ? name + ' · ' + st : (art ? art + ' ' + (deutsch ? 'Stempel' : 'Stamp') : st);
        }
        return name.trim();
    }
    /**
     * Zeilen des Kartenfensters fuer einen Print. daten = [[schluessel, preis], …]
     * oder null (keine Quelle: Normal + Reverse wie bisher). alt = {r: Reverse-
     * Bestand ohne Muster aus Sammlung oder Box} — wird nie verschwiegen.
     */
    function variantenZeilen(daten, revOk, alt, deutsch) {
        const zeilen = [];
        const altR = nullBis(alt && alt.r);
        if (!Array.isArray(daten) || !daten.length) {
            zeilen.push({ key: 'n', schluessel: 'normal', preis: null, gesperrt: false });
            // DA-105 (Hausi 28.12.2026): eine Fassung, die es nicht gibt, bekommt keine Zeile
            // (vorher ausgegraut mit „kein Reverse“). Bestand darauf bleibt sichtbar.
            if (revOk || altR) zeilen.push({ key: 'r', schluessel: 'reverse', preis: null, gesperrt: false });
        } else {
            let grund = false;
            let rev = false;
            daten.forEach(function (z) {
                const sch = String(z[0] || '');
                const preis = typeof z[1] === 'number' ? z[1] : null;
                const meta = z[2] && typeof z[2] === 'object' ? z[2] : null;
                const cm = (meta && meta.cm) || null;   // DA-113: Cardmarket-Produkt genau dieser Fassung
                if (meta && sch !== 'normal' && sch !== 'holo' && sch !== 'reverse') {
                    zeilen.push({ key: sch, schluessel: sch, preis: preis, gesperrt: false, serie: meta.serie || null, folie: meta.folie || null, unklar: !!meta.unklar, cm: cm });
                    return;
                }
                if (!grund && (sch === 'normal' || sch === 'holo')) { grund = true; zeilen.push({ key: 'n', schluessel: sch, preis: preis, gesperrt: false, cm: cm }); }
                else if (!rev && sch === 'reverse') { rev = true; zeilen.push({ key: 'r', schluessel: sch, preis: preis, gesperrt: false, cm: cm }); }
                else zeilen.push({ key: sch, schluessel: sch, preis: preis, gesperrt: false, herkunft: (meta && meta.herkunft) || null, cm: cm });
            });
            // FE-122 (Hausi 18.12.2026): ohne Grundfassung in den Daten (nur Cosmos, nur
            // Stempel, nur Gold …) ist „Normal“ keine verfuegbare Version. Die Zeile bleibt
            // nur als Ersatz fuer Bestand, der schon darauf liegt (ersatzAusblenden).
            if (!grund) zeilen.unshift({ key: 'n', schluessel: 'normal', preis: null, gesperrt: false, ersatz: true });
            // Gibt es Reverse nur als Muster (Poké Ball, Master Ball …) oder als Druck mit Set-Logo (EX-Sets: DS, LM, HP,
            // PK, CG fuehren sie als „…-stempel-set-logo“), gehoert der Bestand auf eines davon; gibt es
            // gar keine Reverse (Radiant Collection, Shiny Vault), auf die echte Fassung (Release 28.12.2026).
            if (!rev && altR) {
                const muster = daten.some(function (z) { return /^reverse|-stempel-set-logo$/.test(String(z[0] || '')); });
                zeilen.push({ key: 'r', schluessel: 'reverse', preis: null, gesperrt: false, ohneMuster: muster, ersatz: !muster });
            }
        }
        // Grundfassung zuerst, dann der schlichte Reverse, dann Muster/Stempel; „ohne Muster“ ans Ende.
        const rang = function (z) { return z.ohneMuster ? 3 : (z.key === 'n' ? 0 : (z.key === 'r' ? 1 : 2)); };
        zeilen.forEach(function (z, i) { z.pos = i; });
        zeilen.sort(function (a, b) { return rang(a) - rang(b) || a.pos - b.pos; });
        zeilen.forEach(function (z) {
            z.name = z.ohneMuster ? (deutsch ? 'Reverse ohne Muster' : 'Reverse (no pattern)')
                : variantenName(z.folie ? z.folie + '-' + z.schluessel : z.schluessel, deutsch);
            // FE-107: aus welcher Prize-Pack-Serie der Druck stammt (wo bekannt)
            if (z.serie) z.name += ' · ' + (deutsch ? 'Serie ' : 'Series ') + z.serie;
            // DA-91: Fassung aus einem Fertigdeck („Normal · League Battle Deck“)
            if (z.herkunft) z.name += ' · ' + z.herkunft;
        });
        return zeilen;
    }
    /** FE-93: Sammlungsbestand einer Karte ueber alle ihre Drucke (Normal + Reverse). */
    function bestandSumme(drucke, schluesselVon, besitz) {
        const gesehen = new Set();
        let summe = 0;
        (drucke || []).forEach(function (d) {
            const id = kartenId(d.set, d.number);
            if (!id || gesehen.has(id)) return;
            gesehen.add(id);
            summe += besitz(schluesselVon(d)) || 0;
        });
        return summe;
    }

    /**
     * Anzahl, die die Kartenuebersicht auf dem Kaertchen zeigt — dieselbe
     * Regel wie getPastMetaDisplayCount in js/app-past-meta.js, aber mit
     * eigenem Umfang, weil die Box auch ohne sichtbare Uebersicht rechnet.
     * Die Gleichheit beider Regeln prueft tests/unit/test-archetyp-box.js,
     * indem es beide ausfuehrt.
     */
    function anzahlWieUebersicht(card, totalDecklists, repraesentativ) {
        const maxCount = parseInt((card && card.max_count) || 0, 10) || 0;
        if (!(totalDecklists > 1)) return maxCount;
        const r = Number(repraesentativ);
        if (r > 0) return Math.max(1, Math.round(r));
        return maxCount;
    }

    /** ISO-Datum (JJJJ-MM-TT) aus Millisekunden, sonst null. */
    function isoTag(ms) {
        if (!Number.isFinite(ms) || ms <= 0) return null;
        const d = new Date(ms);
        const p = function (n) { return String(n).padStart(2, '0'); };
        return d.getFullYear() + '-' + p(d.getMonth() + 1) + '-' + p(d.getDate());
    }

    /** Juengstes max_date im Manifest der Rotationen-Daten, sonst null. */
    function neuestesDatumImManifest(manifest) {
        const daten = manifest && manifest.chunk_dates;
        if (!daten || typeof daten !== 'object') return null;
        let best = null;
        Object.keys(daten).forEach(function (k) {
            const m = daten[k] && daten[k].max_date;
            if (typeof m === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(m) && (!best || m > best)) best = m;
        });
        return best;
    }

    /** Gibt es Turnierdaten, die juenger sind als der letzte Abgleich der Box? */
    function neueDatenDa(box, manifestDatum) {
        if (!box || !manifestDatum) return false;
        if (!box.datenStand) return true;
        return manifestDatum > box.datenStand;
    }

    /**
     * Deckliste aus den sichtbaren Karten, im Format fuer den Deckbuilder
     * ("3 Mow Rotom DRI 9", eine Zeile je Karte). Je Karte nur einmal (ueber
     * die Karten-ID, nie ueber den Namen), so oft wie sie in einer Liste
     * hoechstens gespielt wird (gefordert), mindestens einmal.
     */
    function deckzeilenAus(karten) {
        /* Je Karte-ID eine Zeile; kommt dieselbe Karte in mehreren Boxen vor,
           gilt die GROESSTE Anzahl (nicht die der ersten Box). */
        const nachId = new Map();
        const reihe = [];
        (karten || []).forEach(function (k) {
            if (!k) return;
            const n = Math.max(1, Number(k.gefordert) || 0);
            const alt = nachId.get(k.id);
            if (alt) { if (n > alt.n) alt.n = n; return; }
            const z = { n: n, text: k.name + ' ' + k.set + ' ' + k.number, basis: istBasisEnergie(k) };
            nachId.set(k.id, z);
            reihe.push(z);
        });
        return reihe.map(function (z) { return z.n + ' ' + z.text; });
    }

    /** Basis-Energie (Gras bis Fee): zaehlt beim Stueck-Umfang nicht mit, steht aber in der Kopie. */
    function istBasisEnergie(k) {
        return !!k && k.typ === 'Energy'
            && /^(basic )?(grass|fire|water|lightning|psychic|fighting|darkness|metal|fairy)( basic)? energy$/i.test(String(k.name || '').trim());
    }

    /**
     * Umfang der Auswahl: verschiedene Karten und Stueck mit Kopien, ohne
     * Basis-Energien (Hausi, 03.10.2026). Gleiche Zeilen wie beim Kopieren.
     */
    function auswahlUmfang(karten) {
        const zeilen = deckzeilenAus(karten);
        const basis = new Set();
        (karten || []).forEach(function (k) { if (k && istBasisEnergie(k)) basis.add(k.name + ' ' + k.set + ' ' + k.number); });
        let stueck = 0;
        zeilen.forEach(function (z) {
            if (basis.has(z.replace(/^\d+ /, ''))) return;
            stueck += parseInt(z, 10) || 0;
        });
        return { karten: zeilen.length, stueck: stueck };
    }

    /** Hoechstens so viele Kopien einer Karte (ausser Basis-Energien) zaehlen in der Alle-Karten-Box. */
    const KOPIEN_MAX = 4;
    /** Virtuelle Box "Alle Karten" (Hausi, 03.10.2026): kein gespeicherter Eintrag, nur eine Ansicht. */
    const ALLE_KARTEN = '__alle_karten__';
    const ALLE_ROTIERT = '__alle_rotiert__';   // FE-99: Chip der Spielbox mit den rotierten Karten
    const ALLE_LEGAL = '__alle_legal__';       // FE-108: Chip „Legal · nicht im Meta“

    /**
     * Basis-Energien haben viele Drucke (SVE, MEE, Jubilaeums-Drucke ...); in der
     * Sammelbox zaehlt je Typ EIN Druck: der SVE-Druck, den die Seite ueberall als
     * Standard fuer Basis-Energien nimmt (js/app-utils.js, getPreferredVersionForCard:
     * Grass 17 ... Metal 24). Fairy hat keinen (Hausi, 04.10.2026).
     */
    const BASIS_ENERGIE_SVE = { grass: '17', fire: '18', water: '19', lightning: '20',
        psychic: '21', fighting: '22', darkness: '23', metal: '24' };

    function basisEnergieNummer(k) {
        if (!istBasisEnergie(k)) return null;
        const m = String(k.name || '').trim().toLowerCase().match(/(grass|fire|water|lightning|psychic|fighting|darkness|metal|fairy)/);
        return (m && BASIS_ENERGIE_SVE[m[1]]) || null;
    }

    /**
     * Alle-Karten-Box: je Karte (Set, Nummer) EINE Zeile ueber alle Eintraege mit
     * der GROESSTEN gespielten Anzahl, gedeckelt auf KOPIEN_MAX (Basis-Energien
     * ohne Deckel, je Typ ein Druck). Eingabe: Eintraege {box, k}; Reihenfolge =
     * erstes Auftreten. `ersatz(k)` darf fuer eine Basis-Energie die Karte des
     * Einheitsdrucks liefern (mit Bild); ohne sie bleibt nur der Schluessel einheitlich.
     */
    function groessteAnzahl(eintraege, ersatz) {
        const nachId = new Map();
        const aus = [];
        (eintraege || []).forEach(function (e) {
            if (!e || !e.k) return;
            let k = e.k;
            const sve = basisEnergieNummer(k);
            let id = kartenId(k.set, k.number) || k.id;
            if (sve) {
                id = 'SVE-' + sve;
                const neu = typeof ersatz === 'function' ? ersatz(k, sve) : null;
                if (neu) k = neu;
            }
            const n = Math.max(1, Number(e.k.gefordert) || 0);
            let g = nachId.get(id);
            if (!g) {
                g = { id: id, k: k, max: n, boxen: new Set(), basis: !!sve };
                nachId.set(id, g);
                aus.push(g);
            }
            if (n > g.max) g.max = n;
            g.boxen.add(e.box && e.box.id);
            // FE-109 (Hausi 17.12.2026): der Share einer Karte gilt je Archetyp (Anteil der
            // Decklisten DES Archetyps mit der Karte). Die Spielbox fuehrt den hoechsten
            // Wert ueber alle Boxen, in denen die Karte liegt — je Format ebenso.
            const a = e.k.anteil == null ? NaN : Number(e.k.anteil);
            if (Number.isFinite(a) && (g.anteil == null || a > g.anteil)) g.anteil = a;
            const f = e.k.formate;
            if (f && typeof f === 'object') {
                g.formate = g.formate || {};
                Object.keys(f).forEach(function (key) {
                    const v = Number(f[key]);
                    if (Number.isFinite(v) && !(g.formate[key] >= v)) g.formate[key] = v;
                });
            }
        });
        return aus.map(function (g) {
            const gedeckelt = g.basis ? g.max : Math.min(KOPIEN_MAX, g.max);
            const extra = { gefordert: gedeckelt };
            if (g.anteil != null) extra.anteil = g.anteil;
            if (g.formate) extra.formate = g.formate;
            return { id: g.id, k: Object.assign({}, g.k, extra), max: g.max, boxen: g.boxen.size };
        });
    }

    /**
     * Nur das, was im Standard gebraucht wird (Hausi, 04.10.2026): Karten der Boxen,
     * deren Archetyp im neuesten Meta gespielt wird (gruen) oder dessen Hauptkarte
     * noch legal ist (gelb), dazu die eigenen Boxen — und davon nur Karten, die
     * Standard-legal sind. Unbekannte Legalitaet zaehlt NICHT dazu (keine Karte
     * raten). Ohne Formatdaten bleibt die Liste leer. Liefert die Eintraege und
     * die Zahl der beteiligten Boxen.
     */
    function standardEintraege(eintraege, kontext, art) {
        const c = kontext || {};
        const boxen = new Set();
        const nurLegal = art === 'legal';
        const aus = (eintraege || []).filter(function (e) {
            if (!e || !e.box || !e.k) return false;
            if (istSpielbox(e.box)) return false;   // FE-54: die Spielbox ist das Ziel, nie die Quelle
            // FE-104/FE-108 (Hausi 17.12.2026): JEDE Box liefert, auch graue und eigene —
            // die Stufe der Box zaehlt nicht, nur die Karte.
            if (!c.legalBekannt || typeof c.legal !== 'function') return false;
            if (c.legal(e.k) !== true) return false;
            // FE-108: Spielbox = im aktuellen Meta gespielt, „Legal · nicht im Meta“ = der Rest.
            // Ohne Meta-Daten: Spielbox wie bisher (alle legalen), die Legal-Box leer.
            const meta = typeof c.imMeta === 'function' ? c.imMeta(e.k) : null;
            if (nurLegal ? meta !== false : meta === false) return false;
            boxen.add(e.box.id);
            return true;
        });
        return { eintraege: aus, boxen: boxen.size };
    }
    function legalEintraege(eintraege, kontext) { return standardEintraege(eintraege, kontext, 'legal'); }
    /** FE-108: Kennungen (Set-Nummer) aller Drucke, die in einer Turnierliste stehen, aus einer CSV (;-getrennt). */
    function metaIdsAusCsv(text, ziel) {
        const aus = ziel || new Set();
        const zeilen = String(text || '').replace(/^\uFEFF/, '').split(/\r?\n/);
        if (!zeilen.length) return aus;
        const kopf = zeilen[0].split(';');
        const iSet = kopf.indexOf('set_code');
        const iNr = kopf.indexOf('set_number');
        if (iSet < 0 || iNr < 0) return aus;
        for (let i = 1; i < zeilen.length; i++) {
            const t = zeilen[i].split(';');
            const id = kartenId(t[iSet], t[iNr]);
            if (id) aus.add(id);
        }
        return aus;
    }

    /**
     * FE-54 (Hausi, 04.10.2026): die Spielbox. Eine EIGENE Box (gespeichert im Konto,
     * Fehlt/Original/Proxy, Wunschliste, Sammlung, Karten von Hand — alles wie bei den
     * anderen), die einmal aus "Alle Standard-Karten" befuellt wird und danach Hausi
     * gehoert: Sonderdrucke tauschen, Karten von Hand zu- und wegnehmen. Das Befuellen
     * legt NUR an, was fehlt (auch ein anderer Druck derselben Karte zaehlt als da);
     * es entfernt nichts, hebt keine Anzahl an und tauscht keinen Druck zurueck.
     * ak = groessteAnzahl(...) der Standard-Karten; vorhanden = die Spielbox oder null.
     * Eine Box passt nur bis ~1 MB in ein Firestore-Dokument: wird es mehr, kommt
     * { zuGross: true } und nichts wird geaendert (keine Karte still weglassen).
     */
    const SPIELBOX_NAME = 'Spielbox Standard';
    const BOX_BYTES_MAX = 900000;

    function istSpielbox(box) { return !!(box && box.spielbox === true); }

    function spielboxBefuellen(ak, vorhanden, heute) {
        const basis = vorhanden || Object.assign(neueEigeneBox(SPIELBOX_NAME, heute), { spielbox: true });
        const karten = basis.karten || [];
        const liste = ak || [];
        const neu = liste.filter(function (g) { return !karten.some(function (k) { return gleicheKarte(k, g.k); }); });
        const aufgeloest = neu.map(function (g) {
            const k = g.k;
            return { eintrag: { id: k.id, name: k.name, set: k.set, number: k.number, bild: k.bild || '', typ: k.typ || '',
                element: k.element || '', anzahl: 1, maxAnzahl: 0, anteil: null, refs: k.refs || [] }, n: k.gefordert };
        });
        const erg = listeEinlegen(basis, aufgeloest, heute);
        if (JSON.stringify(erg.box).length > BOX_BYTES_MAX) return { box: basis, hinzu: [], schon: liste.length - neu.length, zuGross: true };
        return { box: erg.box, hinzu: erg.hinzu, schon: liste.length - neu.length, zuGross: false };
    }

    /**
     * FE-63 (Hausi, 05.10.2026): "Alle Standard-Karten" IST die Spielbox — keine
     * Box zum Anlegen. Hinter der Ansicht liegt ein Konto-Dokument mit fester Id
     * (SPIELBOX_AUTO_ID), das nur die Haken traegt (fehlt/Original/Proxy, Drucke).
     * Bei jedem Oeffnen gleicht es sich ab:
     *   - neue Standard-Karte  -> kommt als "fehlt" dazu
     *   - Karte nicht mehr in der Liste (rotiert, nicht mehr gespielt) -> faellt raus
     *   - Anzahl folgt der groessten gespielten Anzahl (gefordert)
     *   - von Hand entfernte Karte (box.entfernt) kommt nicht still zurueck
     * Beim ersten Anlegen werden die Haken einer alten FE-54-Spielbox (`alt`)
     * EINMAL uebernommen; die alte Box selbst wird nie geaendert.
     * Liefert { box, hinzu, raus, geaendert, zuGross }.
     */
    const SPIELBOX_AUTO_ID = 'spielbox-auto';
    function istAutoSpielbox(box) { return !!(box && box.spielboxAuto === true); }
    /*
     * FE-99 (Hausi 16.12.2026: „1x Spielebox legal und 1x Spielebox rotated
     * cards“): eine zweite automatische Spielbox mit fester Id. Quelle sind
     * ALLE Boxen (auch rotierte Archetypen), aufgenommen wird jede Karte,
     * die im aktuellen Standard NICHT legal ist — ausdruecklich `false`,
     * ein unbekannter Stand (null) zaehlt nicht. Sonst wie die Spielbox.
     */
    const SPIELBOX_ROT_ID = 'spielbox-rotiert';
    const SPIELBOX_ROT_NAME = 'Spielbox Rotiert';
    function istRotSpielbox(box) { return !!(box && box.id === SPIELBOX_ROT_ID && istAutoSpielbox(box)); }
    const SPIELBOX_LEGAL_ID = 'spielbox-legal';
    const SPIELBOX_LEGAL_NAME = 'Legal · nicht im Meta';
    function istLegalSpielbox(box) { return !!(box && box.id === SPIELBOX_LEGAL_ID && istAutoSpielbox(box)); }
    /**
     * FE-108 (Hausi 17.12.2026): eingepackte Karten einer Auto-Spielbox, die laut
     * Abgleich nicht mehr hierher gehoeren (inDaten === false), und wohin sie
     * gehoeren. ziel = 'meta' | 'legal' | 'rot' | null (unbekannt).
     */
    function umzugsKandidaten(box, kontext) {
        const c = kontext || {};
        return ((box && box.karten) || []).map(normiert).filter(function (k) {
            return k.inDaten === false && (drin(k) > 0 || (k.status || 'fehlt') !== 'fehlt');
        }).map(function (k) {
            let ziel = null;
            const l = typeof c.legal === 'function' ? c.legal(k) : null;
            if (l === false) ziel = 'rot';
            else if (l === true) {
                const m = typeof c.imMeta === 'function' ? c.imMeta(k) : null;
                ziel = m === true ? 'meta' : (m === false ? 'legal' : null);
            }
            return { k: k, ziel: ziel };
        });
    }
    function rotierteEintraege(eintraege, kontext) {
        const c = kontext || {};
        const boxen = new Set();
        const aus = (eintraege || []).filter(function (e) {
            if (!e || !e.box || !e.k) return false;
            if (istSpielbox(e.box)) return false;
            if (!c.legalBekannt || typeof c.legal !== 'function') return false;
            if (c.legal(e.k) !== false) return false;
            boxen.add(e.box.id);
            return true;
        });
        return { eintraege: aus, boxen: boxen.size };
    }

    function spielboxAbgleichen(ak, auto, alt, heute, opt) {
        const zielId = (opt && opt.id) || SPIELBOX_AUTO_ID;
        const zielName = (opt && opt.name) || SPIELBOX_NAME;
        const basis = auto
            ? Object.assign({}, auto, { karten: (auto.karten || []).map(normiert) })
            : Object.assign(neueEigeneBox(zielName, heute), { spielbox: true, spielboxAuto: true, id: zielId });
        const entfernt = basis.entfernt || [];
        const altKarten = (!auto && alt) ? (alt.karten || []).map(normiert) : [];
        const liste = (ak || []).filter(function (g) {
            return g && g.k && !entfernt.some(function (e) { return gleicheKarte(e, g.k); });
        });
        const hinzu = [];
        const karten = [];
        let geaendert = !auto;
        liste.forEach(function (g) {
            const soll = Math.max(1, Number(g.k.gefordert) || 1);
            const da = basis.karten.find(function (k) { return gleicheKarte(k, g.k); });
            if (da) {
                if (karten.indexOf(da) >= 0) return;
                if (da.gefordert !== soll) { da.gefordert = soll; geaendert = true; }
                // FE-109: Share und Formatanteile aus den Quellboxen nachfuehren
                if (g.k.anteil != null && da.anteil !== g.k.anteil) { da.anteil = g.k.anteil; geaendert = true; }
                if (g.k.formate && JSON.stringify(da.formate || null) !== JSON.stringify(g.k.formate)) { da.formate = Object.assign({}, g.k.formate); geaendert = true; }
                karten.push(da);
                return;
            }
            const k = g.k;
            const eintrag = { id: k.id, name: k.name, set: k.set, number: k.number, bild: k.bild || '', typ: k.typ || '',
                element: k.element || '', refs: k.refs || [], gefordert: soll, drucke: [],
                status: 'fehlt', manuell: false, inDaten: true, neu: null };
            if (k.anteil != null) eintrag.anteil = k.anteil;          // FE-109
            if (k.formate) eintrag.formate = Object.assign({}, k.formate);
            const vorlage = altKarten.find(function (a) { return gleicheKarte(a, eintrag); });
            if (vorlage && STATUS.indexOf(vorlage.status) >= 0) {
                eintrag.status = vorlage.status;
                eintrag.drucke = (vorlage.drucke || []).map(function (d) { return Object.assign({}, d); });
            }
            if (vorlage && vorlage.artwork) eintrag.artwork = Object.assign({}, vorlage.artwork);   // FE-64
            karten.push(eintrag);
            hinzu.push(eintrag);
            geaendert = true;
        });
        // Notfall 17.12.2026: eine Karte, die schon (teilweise) in der Box liegt,
        // faellt beim Abgleich NIE heraus — sonst gehen ihre Prints verloren, wenn
        // die Liste einmal kuerzer ist (Formatdaten noch nicht geladen). Sie bleibt
        // und ist als „nicht mehr gespielt“ markiert; entfernen geht von Hand (✕).
        basis.karten.forEach(function (k) {
            if (karten.indexOf(k) >= 0) return;
            if (!(drin(k) > 0) && (k.status || 'fehlt') === 'fehlt') return;
            if (k.inDaten !== false) { k.inDaten = false; geaendert = true; }
            karten.push(k);
        });
        karten.forEach(function (k) {
            if (k.inDaten === false && liste.some(function (g) { return gleicheKarte(k, g.k); })) { k.inDaten = true; geaendert = true; }
        });
        const raus = basis.karten.filter(function (k) { return karten.indexOf(k) < 0; });
        if (raus.length) geaendert = true;
        const box = Object.assign({}, basis, { karten: karten, id: zielId });
        if (geaendert) box.aktualisiert = heute;
        // FE-108: nicht eingepackte Karten ziehen automatisch um — die Zahl steht im Kopf.
        if (auto && raus.length) box.umgezogen = { am: heute, n: raus.length };
        if (JSON.stringify(box).length > BOX_BYTES_MAX) return { box: auto || null, hinzu: [], raus: [], geaendert: false, zuGross: true };
        return { box: box, hinzu: hinzu, raus: raus, geaendert: geaendert, zuGross: false };
    }

    const Logik = {
        auswahlUmfang: auswahlUmfang,
        deckzeilenAus: deckzeilenAus,
        istBasisEnergie: istBasisEnergie, groessteAnzahl: groessteAnzahl, standardEintraege: standardEintraege,
        legalEintraege: legalEintraege, metaIdsAusCsv: metaIdsAusCsv, umzugsKandidaten: umzugsKandidaten,
        SPIELBOX_LEGAL_ID: SPIELBOX_LEGAL_ID, istLegalSpielbox: istLegalSpielbox, ALLE_LEGAL: ALLE_LEGAL, basisEnergieNummer: basisEnergieNummer, BASIS_ENERGIE_SVE: BASIS_ENERGIE_SVE, artVon: artVon, markenVonKarte: markenVonKarte, istSpielbox: istSpielbox, spielboxBefuellen: spielboxBefuellen, spielboxAbgleichen: spielboxAbgleichen, istAutoSpielbox: istAutoSpielbox, SPIELBOX_AUTO_ID: SPIELBOX_AUTO_ID, SPIELBOX_ROT_ID: SPIELBOX_ROT_ID, istRotSpielbox: istRotSpielbox, rotierteEintraege: rotierteEintraege, ALLE_ROTIERT: ALLE_ROTIERT, raritaetRang: raritaetRang, druckeNachRaritaet: druckeNachRaritaet, hoechsterDruck: hoechsterDruck, druckVariante: druckVariante, SPIELBOX_NAME: SPIELBOX_NAME, preisVon: preisVon, markenIndex: markenIndex, KOPIEN_MAX: KOPIEN_MAX, ALLE_KARTEN: ALLE_KARTEN,
        kartenId, gleicheKarte, neueBox, abgleichen, rubriken, zaehlen, proxyListe,
        statusSetzen, drinSetzen, auffuellen, reinlegen, zusammenfassen, verschiedeneKarten, sammlungsBedarf, druckeSetzen, artworkSetzen, drin, normiert, gefordertVon, umfang, anzeigeName,
        manuellHinzufuegen, neueEigeneBox, istEigen, zusatzVon, boxArchetypen, zusatzSetzen, frischeZusammenlegen, verwaisteWeg, zusatzTreffer, deckzeilenLesen, listeEinlegen, listeGruppieren, aktivesDeckSetzen, aktivStand, sammlungVorschlag, namenVertragen, entfernen, wiederAufnehmen, draussenLassen, filterPasst, sortieren, suchePasst, druckVariante, ELEMENTE, reverseMoeglich, artName, entwicklungsFamilie, bestandSumme, variantenName, variantenZeilen, teileKappen,
        markenKontext, basisEnergieRegel, formatPasst, imFormatGespielt, boxStufe, hauptkartenDerBox, chipReihe, KERN_SCHWELLE, formateNachDatum, blockVorRotation, druckIn, druckLegal, anteilIn, META_SCHWELLE, formateZuordnen,
        anzahlWieUebersicht, eintragAusUebersicht,
        isoTag, neuestesDatumImManifest, neueDatenDa, anzahlBegrenzen, STATUS,
        familieVon, tauschKappen, mehrfachListe, mehrfachUmschalten
    };

    // Im Test gibt es kein document: dann nur die Logik ausliefern.
    if (typeof document === 'undefined') {
        if (typeof module !== 'undefined' && module.exports) module.exports = Logik;
        else if (typeof globalThis !== 'undefined') globalThis.ArchetypBoxLogik = Logik;
        return;
    }

    // ════════════════════════════════════════════════════════
    // Hilfen fuer die Seite
    // ════════════════════════════════════════════════════════

    function tx(key, vars, rueckfall) {
        if (typeof t === 'function') {
            const s = t(key, vars);
            if (s && s !== key) return s;
        }
        let r = rueckfall || key;
        if (vars) r = r.replace(/\{(\w+)\}/g, function (g, n) { return n in vars ? String(vars[n]) : g; });
        return r;
    }

    function nameVon(b) { return anzeigeName(b, tx('abx.familieName', null, '{name}-Decks')); }

    function esc(s) {
        return String(s == null ? '' : s)
            .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
            .replace(/"/g, '&quot;').replace(/'/g, '&#39;');
    }

    function toast(text, art) {
        if (typeof showToast === 'function') showToast(text, art || 'info');
    }

    function heuteIso() { return isoTag(Date.now()); }

    function datumLesbar(iso) {
        const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(String(iso || ''));
        if (!m) return '–';
        return m[3] + '.' + m[2] + '.' + m[1];
    }

    function prozent(x) {
        const n = Number(x);
        if (!Number.isFinite(n)) return '';
        if (typeof zahlKomma === 'function') return zahlKomma(n) + ' %';
        return String(Math.round(n * 10) / 10) + ' %';
    }

    function nutzer() {
        try { return (window.auth && window.auth.currentUser) || null; } catch (_) { return null; }
    }

    function sammlung() {
        const u = nutzer();
        if (!u || !window.db) return null;
        try { return window.db.collection('users').doc(u.uid).collection(SAMMLUNG); }
        catch (_) { return null; }
    }

    // ════════════════════════════════════════════════════════
    // Speicher
    // ════════════════════════════════════════════════════════

    let boxen = [];            // [{id, ...box}]
    let boxenStand = 0;        // FE-96: zaehlt jede Aenderung an `boxen` (Merker der Spielbox)
    let autoBox = null;        // FE-63: die Spielbox hinter "Alle Standard-Karten" (nie in `boxen`)
    let autoBoxRot = null;     // FE-99: die Spielbox mit den rotierten Karten (nie in `boxen`)
    let autoBoxLegal = null;   // FE-108: „Legal · nicht im Meta“ (nie in `boxen`)
    let metaIds = null;        // FE-108: Kennungen aller im aktuellen Meta gespielten Drucke
    let geladenFuer = null;    // uid, fuer die `boxen` gilt
    let ladeLauf = null;
    let aktiveId = null;
    let letztesErgebnis = null; // {id, neu:[], nichtMehr:[]}
    let bestandListe = [];      // FE-116: [{k, n}] — was im Filter zu kaufen ist (Cardmarket, Bild)
    let sichtbareKarten = [];   // Karten der aktuellen (gefilterten) Ansicht, fuer "Gefilterte kopieren"
    const offeneGruppen = new Set();  // aufgeklappte Gruppen der Boxliste (nur diese Sitzung)
    let ansichtKontext = null;  // Formatkontext der aktuellen Ansicht, fuer die Standard-Marke an der Kachel
    let manifestDatum = null;

    function spiegelLesen(uid) {
        try {
            const roh = JSON.parse(localStorage.getItem(SPIEGEL_SCHLUESSEL + ':' + uid) || '[]');
            return Array.isArray(roh) ? roh : [];
        } catch (_) { return []; }
    }

    function spiegelSchreiben() {
        if (!geladenFuer) return;
        try { localStorage.setItem(SPIEGEL_SCHLUESSEL + ':' + geladenFuer, JSON.stringify(boxen.concat([autoBox, autoBoxLegal, autoBoxRot].filter(Boolean)))); }
        catch (_) { /* voll oder gesperrt */ }
        // UI-55: die Haken in der Archetyp-Auswahl folgen jeder Aenderung der Boxen.
        if (typeof window._pmBoxMarkenAktualisieren === 'function') {
            try { window._pmBoxMarkenAktualisieren(); } catch (_) { /* Auswahl nicht da */ }
        }
    }

    /** streng: nur der Stand vom Server zählt. Ohne Antwort wirft es, statt auf den Spiegel zu fallen (js/tausch.js bucht darauf). */
    async function laden(erzwingen, streng) {
        const u = nutzer();
        if (!u) { boxen = []; boxenStand++; autoBox = null; autoBoxRot = null; autoBoxLegal = null; geladenFuer = null; return boxen; }
        if (geladenFuer === u.uid && !erzwingen) return boxen;
        if (ladeLauf) { if (!streng) return ladeLauf; await ladeLauf; }
        ladeLauf = (async function () {
            const col = sammlung();
            try {
                if (!col) throw new Error('keine Datenbank');
                const snap = await (streng ? col.get({ source: 'server' }) : col.get());
                boxen = snap.docs.map(function (d) { return Object.assign({ id: d.id }, d.data()); });
                boxenStand++;
                geladenFuer = u.uid;
                spiegelSchreiben();
            } catch (e) {
                console.warn('[ArchetypBox] Boxen nicht ladbar:', e && e.message);
                if (streng) throw e;
                boxen = spiegelLesen(u.uid);
                boxenStand++;
                geladenFuer = u.uid;
            }
            // FE-63: die automatische Spielbox ist keine Box in der Liste, nur die Haken hinter der Ansicht.
            autoBox = boxen.find(function (b) { return istAutoSpielbox(b) && !istRotSpielbox(b) && !istLegalSpielbox(b); }) || null;
            autoBoxRot = boxen.find(istRotSpielbox) || null;
            autoBoxLegal = boxen.find(istLegalSpielbox) || null;
            boxen = boxen.filter(function (b) { return !istAutoSpielbox(b); });
            boxenStand++;
            boxen.sort(function (a, b) { return nameVon(a).localeCompare(nameVon(b)); });
            return boxen;
        })();
        try { return await ladeLauf; } finally { ladeLauf = null; }
    }

    /** Schreiben: sofort in der Liste, im Hintergrund ins Konto. Fehler werden gemeldet. */
    function schreiben(box) {
        tauschNachPackenPlanen();   // FE-117
        if (istRotSpielbox(box)) autoBoxRot = box;
        else if (istLegalSpielbox(box)) autoBoxLegal = box;
        else if (istAutoSpielbox(box)) autoBox = box;
        else {
            const i = boxen.findIndex(function (b) { return b.id === box.id; });
            if (i >= 0) boxen[i] = box; else boxen.push(box);
            boxenStand++;
        }
        spiegelSchreiben();
        const col = sammlung();
        if (!col) {
            toast(tx('abx.nichtGespeichert', null, 'Die Box konnte nicht im Konto gespeichert werden.'), 'error');
            return Promise.resolve(false);
        }
        // Firestore lehnt `undefined` ab — ueber JSON gehen, dann fehlt so ein Feld einfach.
        const nutzlast = JSON.parse(JSON.stringify(box));
        delete nutzlast.id;
        return col.doc(box.id).set(nutzlast).then(function () { return true; }, function (err) {
            console.warn('[ArchetypBox] nicht gespeichert:', err && err.message);
            toast(tx('abx.nichtGespeichert', null, 'Die Box konnte nicht im Konto gespeichert werden.'), 'error');
            return false;
        });
    }

    function neueId() {
        const col = sammlung();
        if (col) { try { return col.doc().id; } catch (_) { /* unten */ } }
        return 'abx-' + Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
    }

    function boxFuerArchetyp(archetyp) {
        return boxen.find(function (b) { return b.archetyp === archetyp; }) || null;
    }

    /* UI-55: Hat der Nutzer fuer diesen Auswahlwert eine Box? `wert` ist der
       Wert der Zeile in der Archetyp-Auswahl (Archetypname oder
       "__familie__|Name"). Ohne Anmeldung nie. */
    function hatBox(wert) {
        if (!geladenFuer || !nutzer()) return false;
        return boxen.some(function (b) { return b.archetyp === wert; });
    }

    // ════════════════════════════════════════════════════════
    // Karten der Uebersicht -> Eintraege der Box
    // ════════════════════════════════════════════════════════

    /** Druck einer Uebersichtskarte, so wie die Kartenuebersicht ihn im Modus "Low Rarity" zeigt. */
    /** Name, Set und Nummer einer Uebersichtskarte. */
    function setNummerVon(card) {
        const vollName = String(card.full_card_name || card.card_name || '').trim();
        let name = vollName;
        let set = String(card.set_code || card.set || '').trim().toUpperCase();
        let nummer = String(card.set_number || card.number || '').trim();
        if ((!set || !nummer) && card.card_identifier) {
            const m = String(card.card_identifier).trim().match(/^([A-Z0-9]{2,6})\s+([A-Z0-9-]+)$/i);
            if (m) { if (!set) set = m[1].toUpperCase(); if (!nummer) nummer = m[2]; }
        }
        if (!set || !nummer) {
            const m = vollName.match(/^(.+?)\s+([A-Z0-9]{2,4})\s+([A-Z0-9]+)$/);
            if (m) { name = m[1].trim(); set = m[2]; nummer = m[3]; }
        }
        return { name: name, set: set, nummer: nummer };
    }

    function anteilVon(card) {
        const roh = (typeof parseLocaleNumber === 'function')
            ? parseLocaleNumber(card.percentage_in_archetype || card.share_percent || '', NaN)
            : parseFloat(String(card.percentage_in_archetype || '').replace(',', '.'));
        return Number.isFinite(roh) ? Math.round(roh * 10) / 10 : null;
    }

    /**
     * Anteil je Format: die Decks nach deck.format getrennt, jede Gruppe
     * mit derselben Statistik wie die Kartenuebersicht zusammengefasst.
     * Liefert { format: [{ ids, anteil }] } fuer formateZuordnen.
     */
    function jeFormatAus(matchingDecks) {
        if (typeof _pmAggregiereDecks !== 'function') return {};
        const gruppen = {};
        (matchingDecks || []).forEach(function (d) {
            const f = String((d && d.format) || '');
            if (!f) return;
            (gruppen[f] = gruppen[f] || []).push(d);
        });
        const aus = {};
        Object.keys(gruppen).forEach(function (fmt) {
            let karten = [];
            try { karten = _pmAggregiereDecks(gruppen[fmt], { jeKarte: true }).aggregatedCards || []; } catch (_) { karten = []; }
            aus[fmt] = karten.map(function (c) {
                const sn = setNummerVon(c);
                const id = kartenId(sn.set, sn.nummer);
                if (!id) return null;
                let ids = [id];
                if (typeof getInternationalPrintsForCard === 'function') {
                    try {
                        ids = ids.concat((getInternationalPrintsForCard(sn.set, sn.nummer) || [])
                            .map(function (p) { return kartenId(p.set, p.number); }).filter(Boolean));
                    } catch (_) { /* nur der eigene Druck */ }
                }
                return { ids: ids, anteil: anteilVon(c) };
            }).filter(Boolean);
        });
        return aus;
    }

    function eintragAusUebersicht(card, totalDecklists) {
        const sn = setNummerVon(card);
        const name = sn.name;
        const set = sn.set;
        const nummer = sn.nummer;
        if (!set || !nummer) return null;   // ohne (Set, Nummer) keine Identitaet

        let druck = null;
        const imDb = (typeof getCanonicalCardRecord === 'function') ? getCanonicalCardRecord(set, nummer) : null;
        if (imDb && typeof getPreferredVersionForCard === 'function') {
            let vorher;
            let gesetzt = false;
            try {
                // Dieselbe Wahl wie die Uebersicht im Modus "Low Rarity".
                if (typeof globalRarityPreference !== 'undefined') {
                    vorher = globalRarityPreference;
                    globalRarityPreference = 'min';
                    gesetzt = true;
                }
                druck = getPreferredVersionForCard(name, imDb.set, imDb.number);
            } catch (_) {
                druck = null;
            } finally {
                if (gesetzt) globalRarityPreference = vorher;
            }
        }
        if (!druck) druck = imDb;
        /* FE-86 (Hausi 09.12.2026: „Warum wird bei den Boxen nicht die Regel
           fuer die Energien eingehalten"): die Turnierlisten fuehren Basis-
           Energie als MEE 9–16; diese Drucke stehen nicht in der Datenbank,
           also blieb der Turnierdruck stehen. Festlegung: Basis-Energie immer
           SVE 17–24 — sofern die Datenbank den Druck unter demselben Namen hat. */
        const be = String(name || '').trim().match(/^(?:basic\s+)?(grass|fire|water|lightning|psychic|fighting|darkness|metal)\s+energy$/i);
        if (be && typeof getCanonicalCardRecord === 'function') {
            const sve = getCanonicalCardRecord('SVE', BASIS_ENERGIE_SVE[be[1].toLowerCase()]);
            const sveName = sve ? String(sve.name_en || sve.name || '').replace(/^basic\s+/i, '').trim().toLowerCase() : '';
            if (sve && sveName === be[1].toLowerCase() + ' energy') druck = sve;
        }
        const dSet = String((druck && druck.set) || set).toUpperCase();
        const dNummer = String((druck && druck.number) || nummer);
        const id = kartenId(dSet, dNummer);
        if (!id) return null;

        let refs = [];
        if (typeof getInternationalPrintsForCard === 'function') {
            try {
                refs = (getInternationalPrintsForCard(dSet, dNummer) || [])
                    .map(function (p) { return kartenId(p.set, p.number); }).filter(Boolean);
            } catch (_) { refs = []; }
        }
        const eigen = kartenId(set, nummer);
        if (eigen && refs.indexOf(eigen) < 0) refs.push(eigen);
        refs = refs.filter(function (r) { return r !== id; });

        const anzeigeName = (typeof getDisplayCardName === 'function')
            ? getDisplayCardName(name, dSet, dNummer) : name;
        let bild = '';
        if (typeof getBestCardImage === 'function') {
            try {
                bild = getBestCardImage(Object.assign({}, druck || {}, {
                    set_code: dSet, set_number: dNummer, card_name: name,
                    image_url: (druck && druck.image_url) || card.image_url || ''
                })) || '';
            } catch (_) { bild = ''; }
        }
        if (!bild) bild = (druck && druck.image_url) || card.image_url || '';
        const typ = ((typeof getCardType === 'function') ? getCardType(name, dSet, dNummer) : '') || (be ? 'Energy' : '');
        const rep = (typeof getPastMetaRepresentativeCardCopies === 'function')
            ? getPastMetaRepresentativeCardCopies(card) : 0;

        return {
            id: id,
            name: anzeigeName || name,
            set: dSet,
            number: dNummer,
            bild: bild,
            typ: typ || '',
            element: typ === 'Pokemon' ? String((druck && druck.energy_type) || (imDb && imDb.energy_type) || '') : '',
            anzahl: anzahlWieUebersicht(card, totalDecklists, rep),
            maxAnzahl: parseInt(card.max_count || 0, 10) || 0,
            anteil: anteilVon(card),
            refs: refs
        };
    }

    /** In der Reihenfolge der Kartenuebersicht (sortCardsByType), mit Platznummer. */
    function eintraegeAus(karten, totalDecklists) {
        let liste = (karten || []).slice();
        if (typeof sortCardsByType === 'function') {
            try { liste = sortCardsByType(liste); } catch (_) { /* Reihenfolge wie geliefert */ }
        }
        const aus = [];
        liste.forEach(function (c) {
            const e = eintragAusUebersicht(c, totalDecklists);
            if (e) { e.reihe = aus.length; aus.push(e); }
        });
        return aus;
    }

    // ════════════════════════════════════════════════════════
    // Rotationen: der Knopf in der Kartenuebersicht
    // ════════════════════════════════════════════════════════

    function el(id) { return document.getElementById(id); }

    function uebersichtZustand() {
        const format = el('pastMetaFormatFilter');
        const deck = el('pastMetaDeckSelect');
        const filter = el('pastMetaFilterSelect');
        const archetyp = deck ? String(deck.value || '').trim() : '';
        const karten = (typeof pastMetaCurrentCards !== 'undefined' && Array.isArray(pastMetaCurrentCards))
            ? pastMetaCurrentCards : [];
        const aktuellesDeck = (typeof pastMetaCurrentDeck !== 'undefined') ? pastMetaCurrentDeck : null;
        const umfang = (typeof pastMetaCurrentScope !== 'undefined') ? pastMetaCurrentScope : null;
        return {
            alleFormate: !!format && format.value === 'all',
            archetyp: archetyp,
            name: (aktuellesDeck && aktuellesDeck.deck_name) || archetyp,
            schwelle: filter ? String(filter.value || 'all') : 'all',
            karten: karten,
            umfang: umfang,
            passt: !!aktuellesDeck && karten.length > 0 && umfang && umfang.format === 'all'
        };
    }

    function gefilterteKarten(karten, schwelle) {
        if (typeof applyShareFilterWithAceSpecBoost === 'function') {
            return applyShareFilterWithAceSpecBoost(karten, schwelle);
        }
        return karten.slice();
    }

    function schwelleText(schwelle) {
        return schwelle === 'all'
            ? tx('abx.schwelleAlle', null, 'alle Karten')
            : tx('abx.schwelleAb', { n: schwelle }, 'Karten ab {n} %');
    }

    async function uebersichtGezeichnet() {
        const knopf = el('pastMetaArchetypBoxBtn');
        if (!knopf) return;
        const z = uebersichtZustand();
        const zeigen = z.alleFormate && z.passt && !!z.archetyp;
        knopf.classList.toggle('d-none', !zeigen);
        if (!zeigen) { hinweisSetzen(''); return; }
        // Die Rueckmeldung gehoert zu EINEM Archetyp — beim Wechsel weg damit.
        if (hinweisFuer && hinweisFuer !== z.archetyp) hinweisSetzen('');
        if (nutzer()) { try { await laden(); } catch (_) { /* Liste bleibt leer */ } }
        const box = boxFuerArchetyp(z.archetyp);
        if (box) {
            knopf.textContent = tx('abx.knopfAktualisieren', null, 'Archetyp-Box aktualisieren');
            knopf.title = tx('abx.knopfAktualisierenTitel', { schwelle: schwelleText(box.schwelle || 'all') },
                'Neue Karten aus den Turnierdaten übernehmen ({schwelle})');
        } else {
            const n = gefilterteKarten(z.karten, z.schwelle).length;
            knopf.textContent = tx('abx.knopfAnlegen', { n: n }, 'Zu Archetyp-Box hinzufügen ({n})');
            knopf.title = tx('abx.knopfAnlegenTitel', { schwelle: schwelleText(z.schwelle) },
                'Eine Box für diesen Archetyp anlegen ({schwelle})');
        }
    }

    let hinweisFuer = null;   // Archetyp, zu dem die Rueckmeldung gehoert

    function hinweisSetzen(html, archetyp) {
        const h = el('pastMetaArchetypBoxHinweis');
        if (!h) return;
        hinweisFuer = html ? (archetyp || null) : null;
        h.innerHTML = html || '';
        h.classList.toggle('d-none', !html);
    }

    function oeffnenKnopf(id) {
        return '<button type="button" class="btn-modern abx-oeffnen" onclick="ArchetypBox.oeffnen(\''
            + esc(id) + '\')">' + esc(tx('abx.boxOeffnen', null, 'Box öffnen')) + '</button>';
    }

    function namenListe(eintraege, max) {
        const namen = eintraege.slice(0, max).map(function (e) { return e.name + ' (' + e.set + ' ' + e.number + ')'; });
        if (eintraege.length > max) namen.push(tx('abx.undWeitere', { n: eintraege.length - max }, 'und {n} weitere'));
        return namen.join(', ');
    }

    function ergebnisSatz(erg) {
        const teile = [];
        if (erg.neu.length === 0) {
            teile.push(tx('abx.keineNeuen', null, 'Keine neuen Karten — die Box kennt alle Karten der Turnierdaten.'));
        } else {
            teile.push(tx('abx.neueKarten', { n: erg.neu.length, liste: namenListe(erg.neu, 8) },
                '{n} neue Karten: {liste}'));
        }
        if (erg.wieder && erg.wieder.length) {
            teile.push(tx('abx.wiederSatz', { n: erg.wieder.length },
                '{n} früher entfernte Karten werden wieder öfter gespielt — unten entscheiden.'));
        }
        if (erg.nichtMehr.length) {
            teile.push(tx('abx.nichtMehrSatz', { n: erg.nichtMehr.length },
                '{n} Karten kommen in den Listen nicht mehr vor — sie bleiben in der Box.'));
        }
        return teile.join(' ');
    }

    async function ausUebersicht() {
        if (!nutzer()) {
            toast(tx('abx.anmelden', null, 'Bitte melde dich an — die Archetyp-Box liegt in deinem Konto.'), 'warning');
            return;
        }
        const z = uebersichtZustand();
        if (!(z.alleFormate && z.passt && z.archetyp)) return;
        await laden();
        const vorhanden = boxFuerArchetyp(z.archetyp);
        const schwelle = vorhanden ? String(vorhanden.schwelle || 'all') : z.schwelle;
        const datenStand = isoTag(stichtagFuer(z.archetyp));
        const decks = (typeof _pmDeckAuswahl === 'function') ? (_pmDeckAuswahl('all', 'all', z.archetyp).matchingDecks || []) : [];
        // FE-118: dieselbe Zaehlung je Karte wie beim Aktualisieren — nicht die Namensliste der Uebersicht.
        const jeKarte = decks.length && typeof _pmAggregiereDecks === 'function' ? frischeFuerArchetyp(z.archetyp, schwelle) : null;
        const frische = jeKarte ? jeKarte.frische
            : formateZuordnen(eintraegeAus(gefilterteKarten(z.karten, schwelle), z.umfang && z.umfang.totalDecklists), jeFormatAus(decks));
        if (frische.length === 0) {
            toast(tx('abx.keineKarten', null, 'Keine Karten mit Set und Nummer gefunden.'), 'warning');
            return;
        }
        const heute = heuteIso();
        if (vorhanden) {
            // FE-84: die Zusatz-Archetypen der Box gehoeren zum Abgleich dazu.
            const teile = [frische];
            zusatzVon(vorhanden).forEach(function (n) {
                if (n === z.archetyp) return;
                const t = frischeFuerArchetyp(n, schwelle);
                if (t) teile.push(t.frische);
            });
            const erg = abgleichen(vorhanden, teile.length > 1 ? frischeZusammenlegen(teile) : frische, { datenStand: datenStand }, heute);
            await schreiben(erg.box);
            letztesErgebnis = { id: vorhanden.id, neu: erg.neu, nichtMehr: erg.nichtMehr, wieder: erg.wieder };
            hinweisSetzen('<span>' + esc(ergebnisSatz(erg)) + '</span> ' + oeffnenKnopf(vorhanden.id), z.archetyp);
        } else {
            const box = neueBox({ name: z.name, archetyp: z.archetyp, schwelle: schwelle, datenStand: datenStand },
                frische, heute);
            box.id = neueId();
            await schreiben(box);
            letztesErgebnis = null;
            hinweisSetzen('<span>' + esc(tx('abx.angelegt', { name: nameVon(box), n: box.karten.length },
                'Archetyp-Box „{name}“ angelegt: {n} Karten, alle als „fehlt“ markiert.')) + '</span> '
                + oeffnenKnopf(box.id), z.archetyp);
        }
        uebersichtGezeichnet();
    }

    /** Juengstes Turnierdatum der Decks, aus denen die Karten stammen. */
    function stichtagFuer(archetyp) {
        if (typeof _pmDeckAuswahl !== 'function' || typeof parsePastMetaDateMs !== 'function') return 0;
        try {
            const decks = _pmDeckAuswahl('all', 'all', archetyp).matchingDecks || [];
            let best = 0;
            decks.forEach(function (d) {
                const ms = parsePastMetaDateMs(d.tournament_date);
                if (Number.isFinite(ms) && ms > best) best = ms;
            });
            return best;
        } catch (_) { return 0; }
    }

    // ════════════════════════════════════════════════════════
    // Aktualisieren ohne sichtbare Uebersicht (aus dem Profil)
    // ════════════════════════════════════════════════════════

    function warten(ms) { return new Promise(function (r) { setTimeout(r, ms); }); }

    async function kartenDbVoll(maxMs) {
        if (typeof loadAllCardsDatabase === 'function'
            && (!window.allCardsDatabase || window.allCardsDatabase.length === 0)) {
            try { await loadAllCardsDatabase(); } catch (_) { /* weiter */ }
        }
        const bis = Date.now() + maxMs;
        while (window.cardDBFullyLoaded !== true && Date.now() < bis) await warten(400);
    }

    async function rotationenDatenLaden(fortschritt) {
        if (typeof loadPastMeta !== 'function' || typeof _loadPastMetaChunksIfNeeded !== 'function') {
            throw new Error('Rotationen-Daten nicht verfügbar');
        }
        fortschritt(tx('abx.ladeUebersicht', null, 'Lade Turnierübersicht …'));
        await loadPastMeta();
        await _loadPastMetaChunksIfNeeded('all', window._pastMetaSetOrderMap, window._pastMetaTournamentsByDate,
            function (n, g) {
                fortschritt(tx('abx.ladeFormate', { n: n, g: g }, 'Lade Turnierdaten aller Formate … {n} von {g}'));
            });
        fortschritt(tx('abx.ladeKarten', null, 'Lade Kartendatenbank …'));
        await kartenDbVoll(60000);
    }

    let aktualisiertGerade = false;

    /** Karten eines Archetyps (alle Formate) als frische Eintraege; null, wenn er nicht vorkommt. */
    function frischeFuerArchetyp(archetyp, schwelle) {
        const auswahl = _pmDeckAuswahl('all', 'all', archetyp);
        if (!auswahl.matchingDecks.length) return null;
        const summe = _pmAggregiereDecks(auswahl.matchingDecks, { jeKarte: true });   // FE-118: je Karte, nicht je Name
        const karten = gefilterteKarten(summe.aggregatedCards, String(schwelle || 'all'));
        return {
            frische: formateZuordnen(eintraegeAus(karten, summe.totalDecklists), jeFormatAus(auswahl.matchingDecks)),
            letztesDatumMs: summe.letztesDatumMs || 0,
            listen: summe.totalDecklists || auswahl.matchingDecks.length
        };
    }

    /** Eine Box gegen die geladenen Rotationen-Daten halten und speichern. null = kein Archetyp der Box in den Daten. */
    async function abgleichSpeichern(box, ohneVerwaiste) {
        const namen = boxArchetypen(box);
        if (!namen.length) return null;
        const teile = [];
        const fehlen = [];
        let letztes = 0;
        namen.forEach(function (n) {
            const t = frischeFuerArchetyp(n, box.schwelle);
            if (!t) { fehlen.push(n); return; }
            teile.push(t.frische);
            if (t.letztesDatumMs > letztes) letztes = t.letztesDatumMs;
        });
        if (!teile.length) return null;
        const erg = abgleichen(box, frischeZusammenlegen(teile), { datenStand: letztes ? isoTag(letztes) : null }, heuteIso());
        if (ohneVerwaiste) erg.box = verwaisteWeg(erg.box, box);
        erg.box.id = box.id;
        erg.fehlen = fehlen;
        await schreiben(erg.box);
        return erg;
    }

    /**
     * Aktualisieren: eine Box (id) oder, mit id null, alle Boxen nacheinander —
     * die Turnierdaten werden dafuer nur einmal geladen.
     */
    async function aktualisieren(id) {
        if (aktualisiertGerade) return;
        const liste = (id ? boxen.filter(function (b) { return b.id === id; }) : boxen.slice())
            .filter(function (b) { return boxArchetypen(b).length > 0; });   // eigene Boxen ohne Zusatz-Archetypen haben keine Turnierdaten
        if (!liste.length) return;
        aktualisiertGerade = true;
        const zeile = function (text) {
            const f = el('abxFortschritt');
            if (f) { f.textContent = text; f.classList.toggle('d-none', !text); }
        };
        const knopf = el('abxAktualisierenBtn');
        if (knopf) knopf.disabled = true;
        try {
            await rotationenDatenLaden(zeile);
            const weg = [];
            let neuSumme = 0;
            for (let i = 0; i < liste.length; i++) {
                if (liste.length > 1) zeile(tx('abx.ladeBox', { n: i + 1, g: liste.length, name: nameVon(liste[i]) }, 'Gleiche ab: {name} ({n} von {g}) …'));
                const erg = await abgleichSpeichern(liste[i]);
                if (!erg) { weg.push(nameVon(liste[i])); continue; }
                neuSumme += erg.neu.length;
                if (id) letztesErgebnis = { id: liste[i].id, neu: erg.neu, nichtMehr: erg.nichtMehr, wieder: erg.wieder };
            }
            zeile('');
            if (weg.length) {
                toast(tx('abx.archetypWeg', { name: weg.join(', ') },
                    '„{name}“ kommt in den Turnierdaten nicht mehr vor — die Box bleibt unverändert.'), 'warning');
            }
            if (!id) {
                toast(tx('abx.alleAktualisiert', { n: liste.length - weg.length, neu: neuSumme },
                    '{n} Boxen abgeglichen, {neu} neue Karten.'), 'success');
            }
            zeichnen();
        } catch (e) {
            console.warn('[ArchetypBox] Aktualisieren gescheitert:', e);
            zeile('');
            toast(tx('abx.aktualisierenFehler', null, 'Aktualisieren gescheitert — bitte später erneut versuchen.'), 'error');
        } finally {
            aktualisiertGerade = false;
            const k = el('abxAktualisierenBtn');
            if (k) k.disabled = false;
        }
    }

    let manifestDaten = null;   // tournament_cards_manifest.json
    let formatFenster = null;   // data/format_window.json
    let markenDaten = null;     // data/regulation_marks.json (DA-28)

    async function jsonHolen(datei) {
        try {
            const basis = (typeof BASE_PATH !== 'undefined') ? BASE_PATH : './data/';
            const r = await fetch(basis + datei + '?t=' + Date.now());
            if (!r.ok) return null;
            return await r.json();
        } catch (_) { return null; }
    }

    async function formatDatenHolen() {
        const erg = await Promise.all([jsonHolen('tournament_cards_manifest.json'),
            window._formatWindow && window._formatWindow.oldest_legal_set ? Promise.resolve(window._formatWindow) : jsonHolen('format_window.json')]);
        manifestDaten = erg[0];
        formatFenster = erg[1];
        if (!markenDaten) markenDaten = await jsonHolen('regulation_marks.json');
        manifestDatum = neuestesDatumImManifest(manifestDaten);
        if (!metaIds) metaIds = await metaIdsHolen();
    }
    /**
     * FE-108: „im aktuellen Meta“ = der Druck steht in einer Turnierliste des
     * aktuellen Meta (Meta Live + Meta Play!, current_meta_card_data.csv) oder des
     * neuesten Formats mit Turnierdaten (dessen Stueck aus dem Manifest).
     * Verbunden ueber (Set, Nummer), nie ueber den Namen. Fehlt beides: null.
     */
    async function textHolen(datei) {
        try {
            const basis = (typeof BASE_PATH !== 'undefined') ? BASE_PATH : './data/';
            const r = await fetch(basis + datei + '?t=' + Date.now());
            return r.ok ? await r.text() : null;
        } catch (_) { return null; }
    }
    async function metaIdsHolen() {
        const reihe = formateNachDatum(manifestDaten);
        const keys = (manifestDaten && manifestDaten.meta_keys) || [];
        const chunks = (manifestDaten && manifestDaten.chunks) || [];
        const i = reihe[0] ? keys.indexOf(reihe[0].key) : -1;
        const dateien = ['current_meta_card_data.csv'].concat(i >= 0 && chunks[i] ? [chunks[i]] : []);
        const texte = await Promise.all(dateien.map(textHolen));
        const ids = new Set();
        texte.forEach(function (t) { if (t) metaIdsAusCsv(t, ids); });
        return ids.size ? ids : null;
    }

    /** Kontext fuer formatPasst: welche Formate "aktuell"/"vorher" sind und was legal ist. */
    function formatKontext() {
        const reihe = formateNachDatum(manifestDaten);
        const fw = formatFenster || {};
        const legalSets = function (von) {
            if (!von || !fw.current_set || typeof getFormatLegalSetCodes !== 'function') return null;
            try { return getFormatLegalSetCodes(von + '-' + fw.current_set); } catch (_) { return null; }
        };
        const jetzt = legalSets(fw.oldest_legal_set);
        const vorBlock = blockVorRotation(manifestDaten && manifestDaten.meta_keys, fw.oldest_legal_set, window.setOrderMap);
        const vorher = legalSets(vorBlock);
        const ids = function (k) {
            return [k.id].concat(k.refs || [], (k.drucke || []).map(function (d) { return d.id; }));
        };
        const markeJetzt = markenKontext(markenDaten, fw.oldest_legal_set);
        const markeVorher = markenKontext(markenDaten, vorBlock);
        const energieRegel = function (k) {
            if (k.typ !== 'Energy' || typeof getCanonicalCardRecord !== 'function') return null;
            return basisEnergieRegel(getCanonicalCardRecord(k.set, k.number));
        };
        return {
            aktuell: reihe[0] ? reihe[0].key : null,
            aktuellBis: reihe[0] ? reihe[0].bis : null,
            vorher: reihe[1] ? reihe[1].key : null,
            vorherBis: reihe[1] ? reihe[1].bis : null,
            standard: fw.oldest_legal_set && fw.current_set ? fw.oldest_legal_set + '-' + fw.current_set : null,
            vorBlock: vorBlock || null,
            fensterSet: fw.current_set || null,
            legalBekannt: !!jetzt,
            metaBekannt: !!(metaIds && metaIds.size),
            imMeta: function (k) {
                if (!metaIds || !metaIds.size) return null;
                if (istBasisEnergie(k)) return true;   // Basis-Energie gehoert immer in die Spielbox
                return ids(k).some(function (id) { const t = String(id).split('-'); return metaIds.has(kartenId(t[0], t.slice(1).join('-'))); });
            },
            legal: function (k) {
                const e = energieRegel(k);
                return e !== null ? e : druckLegal(ids(k), jetzt, anteilIn(k, reihe[0] && reihe[0].key) > 0, markeJetzt);
            },
            legalVorRotation: function (k) {
                const imBlock = Object.keys(k.formate || {}).some(function (f) {
                    return vorBlock && String(f).indexOf(vorBlock + '-') === 0 && anteilIn(k, f) > 0;
                });
                const e = energieRegel(k);
                return e !== null ? e : druckLegal(ids(k), vorher, imBlock, markeVorher);
            }
        };
    }

    // ════════════════════════════════════════════════════════
    // Profil: die Boxen ansehen und pflegen
    // ════════════════════════════════════════════════════════

    async function profilOeffnen() {
        const wurzel = el('abxInhalt');
        if (!wurzel) return;
        if (!nutzer()) {
            wurzel.innerHTML = '<p class="abx-leer">' + esc(tx('abx.anmelden', null,
                'Bitte melde dich an — die Archetyp-Box liegt in deinem Konto.')) + '</p>';
            leisteZeichnen();
            return;
        }
        // Frisch aus dem Konto: wer die Box am Handy gepflegt hat, sieht es am Rechner.
        await laden(true);
        // Ohne ausdrueckliche Wahl: alle Boxen zusammen (Hausi, 28.09.2026) —
        // dann sucht man z. B. alle Pflanzen-Pokemon fuer alle Decks in einem Gang.
        if (aktiveId && !boxen.some(function (b) { return b.id === aktiveId; })) aktiveId = null;
        zeichnen();
        await formatDatenHolen();
        zeichnen();
    }

    // ── Filter (je Betrachter gemerkt) ──

    const ANSICHT_SCHLUESSEL = 'archetypBoxAnsichtV1';
    let ansicht = { gruppe: 'getrennt', format: 'alle', anteil: 'alle', art: 'alle', element: 'alle', marke: 'alle', sort: 'anteil', bestand: 'alle' };
    try {
        const g = JSON.parse(localStorage.getItem(ANSICHT_SCHLUESSEL) || 'null');
        if (g && typeof g === 'object') ansicht = Object.assign(ansicht, g);
    } catch (_) { /* ohne Speicher */ }

    let markenIdx = null;
    let markenIdxVon = null;
    /** Marken je Karte fuer den Filter; der Index wird je Datei einmal gebaut. */
    function markenVonEintrag(k) {
        if (markenDaten !== markenIdxVon) { markenIdx = markenIndex(markenDaten); markenIdxVon = markenDaten; }
        return markenVonKarte(k, markenIdx);
    }

    /* FE-88: Suche in der Box (nicht gemerkt) und deutsche Kartennamen. */
    let boxSuchText = '';
    let boxSuchTakt = null;
    function seiteDeutsch() {
        try { return (typeof getLang === 'function' ? getLang() : 'de') === 'de'; } catch (_) { return true; }
    }
    /** Deutscher Name ueber (Set, Nummer) aus der Kartendatenbank, sonst leer. */
    function deutscherName(k) {
        if (!k) return '';
        if (k.name_de) return String(k.name_de);
        const rec = (typeof getCanonicalCardRecord === 'function') ? getCanonicalCardRecord(k.set, k.number) : null;
        return rec && rec.name_de ? String(rec.name_de) : '';
    }
    /** Name auf der Kachel: auf der deutschen Seite deutsch, sonst englisch. */
    function kartenName(k) {
        const en = String((k && k.name) || '');
        if (!seiteDeutsch()) return en;
        return deutscherName(k) || en;
    }
    function nameHtml(k) {
        const zeig = kartenName(k);
        const en = String(k.name || '');
        return '<div class="abx-name" title="' + esc(en) + '">' + esc(zeig) + '</div>'
            + (zeig !== en ? '<div class="abx-name-en">' + esc(en) + '</div>' : '');
    }
    function sucheHilfen() {
        const ord = window.setOrderMap || {};
        return {
            deName: deutscherName,
            tokenPasst: typeof window.kartenSucheTokenPasst === 'function' ? window.kartenSucheTokenPasst : null,
            setKuerzel: new Set(Object.keys(ord).map(function (x) { return x.toLowerCase(); }))
        };
    }
    function sortHilfen() {
        const ord = window.setOrderMap || {};
        const rec = function (k) { return (typeof getCanonicalCardRecord === 'function') ? getCanonicalCardRecord(k.set, k.number) : null; };
        const STUFE = { 'Basic': 0, 'Stage 1': 1, 'Stage 2': 2, 'VSTAR': 2, 'VMAX': 2, 'Level Up': 1, 'Mega Evolution': 1 };
        return {
            name: kartenName, setOrd: function (s) { return ord[s] || 0; }, marke: markenVonEintrag, lang: seiteDeutsch() ? 'de' : 'en',
            dex: function (k) {
                if (k.typ !== 'Pokemon') return null;
                const r = rec(k);
                const v = (typeof window.cardPokedexSearchValue === 'function') ? window.cardPokedexSearchValue(r || { name: k.name }) : (r && r.pokedex_number);
                return parseInt(v, 10) || null;
            },
            stufe: function (k) { const r = rec(k); return r && STUFE[r.type] != null ? STUFE[r.type] : 0; },
            familie: vorstufenDaten ? function (k) { return k.typ === 'Pokemon' ? familieVon(k.name, vorstufenDaten.vorstufen) : null; } : null
        };
    }
    /** FE-117: Reihe einer Karte — {id: erster Name der Reihe, tiefe: Stufen bis zur Basis}. */
    function familieVon(name, vorstufen) {
        if (!reiheMerker || reiheMerker.von !== vorstufen) {
            const vor = new Map();
            Object.keys(vorstufen || {}).forEach(function (n) {
                const v = (vorstufen[n] || [])[0];
                if (v && artName(n) !== artName(v)) vor.set(artName(n), artName(v));
            });
            reiheMerker = { von: vorstufen, vor: vor, cache: new Map() };
        }
        const n = artName(name);
        if (!n) return null;
        if (reiheMerker.cache.has(n)) return reiheMerker.cache.get(n);
        let tiefe = 0;
        let x = n;
        const gesehen = new Set([x]);
        while (reiheMerker.vor.has(x) && tiefe < 5) {
            x = reiheMerker.vor.get(x);
            if (gesehen.has(x)) break;
            gesehen.add(x);
            tiefe++;
        }
        const id = Array.from(entwicklungsFamilie([n], vorstufen)).sort()[0] || n;
        const f = { id: id, tiefe: tiefe };
        reiheMerker.cache.set(n, f);
        return f;
    }
    function boxSucheSetzen(wert) {
        boxSuchText = String(wert || '');
        clearTimeout(boxSuchTakt);
        boxSuchTakt = setTimeout(function () {
            zeichnen();
            const feld = document.getElementById('abxBoxSuche');
            if (feld) { feld.focus(); try { const n = feld.value.length; feld.setSelectionRange(n, n); } catch (_) { /* egal */ } }
        }, 180);
    }

    /* FE-93: Vorstufen werden erst geladen, wenn der Schalter an ist. */
    let vorstufenDaten = null;
    let vorstufenFehler = false;
    let vorstufenLaeuft = false;
    let reiheHinweis = '';
    function vorstufenLaden() {
        if (vorstufenDaten || vorstufenLaeuft) return;
        vorstufenLaeuft = true;
        jsonHolen('pokemon_vorstufen.json').then(function (d) {
            vorstufenLaeuft = false;
            if (d && d.vorstufen) vorstufenDaten = d; else vorstufenFehler = true;
            zeichnen();
        });
    }
    function reiheUmschalten() {
        ansichtSetzen('reihe', !ansicht.reihe);
        if (ansicht.reihe) vorstufenLaden();
    }

    function ansichtSetzen(feld, wert) {
        ansicht[feld] = MEHRFACH[feld] ? mehrfachUmschalten(ansicht[feld], wert) : wert;
        if (feld === 'art' && mehrfachListe(ansicht.art).indexOf('Pokemon') < 0) ansicht.element = 'alle';
        try { localStorage.setItem(ANSICHT_SCHLUESSEL, JSON.stringify(ansicht)); } catch (_) { /* egal */ }
        zeichnen();
    }

    /** FE-124: Filterreihen ein-/ausklappen (gemerkt wie die uebrigen Filter). */
    function filterKlappen() {
        ansicht.zu = !ansicht.zu;
        try { localStorage.setItem(ANSICHT_SCHLUESSEL, JSON.stringify(ansicht)); } catch (_) { /* egal */ }
        zeichnen();
    }

    /** Pokemon-Typ einer Karte: gespeichert, sonst aus der Kartendatenbank (Set, Nummer). */
    function elementVon(k) {
        if (k.element) return k.element;
        if (k.typ !== 'Pokemon') return '';
        const rec = (typeof getCanonicalCardRecord === 'function') ? getCanonicalCardRecord(k.set, k.number) : null;
        if (!rec) return '';
        if (rec.energy_type) return String(rec.energy_type);
        if (typeof getCardElementType === 'function') { try { return getCardElementType(rec) || ''; } catch (_) { return ''; } }
        return '';
    }

    /* UI-52: zu welcher Familie gehoert ein Archetyp? Nur wenn die
       Rotationen-Daten ALLER Formate geladen sind (dieselbe Regel und Menge
       wie im Auswahlfeld, js/app-past-meta.js) — sonst keine Aussage. */
    let familienMerker = null;
    function familieVonArchetyp(a) {
        if (typeof familienNachHauptkarte !== 'function' || typeof _pmNachArchetyp !== 'function') return undefined;
        const man = window._pastMetaManifest;
        const geladen = window._pastMetaLoadedChunks;
        if (!man || !geladen || !Array.isArray(man.meta_keys) || !man.meta_keys.every(function (k) { return geladen.has(k); })) return undefined;
        const decks = (typeof pastMetaDecks !== 'undefined') ? pastMetaDecks : [];
        const schl = decks.length + '|' + (window.cardsBySetNumberMap ? 1 : 0);
        if (!familienMerker || familienMerker.schl !== schl) {
            familienMerker = { schl: schl, von: familienNachHauptkarte(_pmNachArchetyp(decks), _pmDruckeVon) };
        }
        return familienMerker.von.get(a);
    }

    function leisteZeichnen() {
        const leiste = el('abxLeiste');
        if (!leiste) return;
        if (!boxen.length) { leiste.innerHTML = ''; return; }
        const alle = boxen.reduce(function (a, b) {
            const u = umfang(b);
            return { karten: a.karten + u.karten, stueck: a.stueck + u.stueck, fehlen: a.fehlen + u.fehlen, offen: a.offen + u.offen };
        }, { karten: 0, stueck: 0, fehlen: 0, offen: 0 });
        alle.verschieden = verschiedeneKarten(boxen);
        alle.boxen = boxen.length;
        const chip = function (id, name, u, stufe, rang, texte) {
            const aktiv = boxen.length === 1 || (id || null) === (aktiveId || null);
            const stufeText = stufe ? tx('abx.stufe.' + stufe, { fmt: (kontext && kontext.aktuell) || '' }, stufe) : '';
            return '<button type="button" class="abx-chip' + (aktiv ? ' is-active' : '')
                + (stufe ? ' abx-stufe-' + stufe : '') + (rang === 'mitglied' ? ' abx-chip-mitglied' : '')
                + '" aria-pressed="'
                + (aktiv ? 'true' : 'false') + '"' + (stufeText ? ' title="' + esc(stufeText) + '"' : '')
                + ' onclick="ArchetypBox.waehlen(' + (id ? '\'' + esc(id) + '\'' : 'null') + ')">'
                + '<span class="abx-chip-name">' + (stufe ? '<span class="abx-stufe-punkt" aria-hidden="true"></span>' : '')
                + esc(name) + (stufeText ? '<span class="visually-hidden"> (' + esc(stufeText) + ')</span>' : '') + '</span>'
                + '<span class="abx-chip-zahl">' + esc(texte ? texte[0] : (u.verschieden != null
                    ? tx('abx.chipUmfangAlle', { boxen: u.boxen, karten: u.verschieden, stueck: u.stueck }, '{boxen} Boxen · {karten} verschiedene Karten · {stueck} Stück')
                    : tx('abx.chipUmfang', { karten: u.karten, stueck: u.stueck }, '{karten} Karten · {stueck} Stück'))) + '</span>'
                + '<span class="abx-chip-zahl">' + esc(texte ? texte[1] : (u.verschieden != null
                    ? tx('abx.chipOffenAlle', { offen: u.offen }, '{offen} Stück noch nicht drin')
                    : tx('abx.chipFehlen', { n: u.fehlen, offen: u.offen }, '{n} fehlen · {offen} Stück noch nicht drin'))) + '</span></button>';
        };
        const kontext = manifestDaten ? formatKontext() : null;
        const reihe = chipReihe(boxen, kontext, familieVonArchetyp);
        // FE-32 (Hausi, 03.10.2026): bei vielen Boxen nur die beiden Sammel-Chips fest, die Boxen je Stufe zum Aufklappen.
        const gruppen = {};
        let aktuelleStufe = 'sonst';
        reihe.forEach(function (r) {
            if (r.rang !== 'mitglied') aktuelleStufe = r.stufe || 'sonst';
            (gruppen[aktuelleStufe] = gruppen[aktuelleStufe] || []).push(r);
        });
        const gruppenHtml = ['gespielt', 'legal', 'raus', 'eigen', 'sonst'].filter(function (g) { return gruppen[g]; }).map(function (g) {
            const eintraege = gruppen[g];
            const mitAktiv = eintraege.some(function (r) { return boxen.length === 1 || r.box.id === aktiveId; });
            const name = tx('abx.stufe.' + g, { fmt: (kontext && kontext.aktuell) || '' }, g);
            return '<details class="abx-gruppe abx-stufe-' + g + '"' + (mitAktiv || offeneGruppen.has(g) ? ' open' : '') + '>'
                + '<summary onclick="ArchetypBox.gruppeKlappen(\'' + g + '\', this.parentNode)"><span class="abx-stufe-punkt" aria-hidden="true"></span>'
                + '<span class="abx-gruppe-name">' + esc(name) + '</span> <span class="abx-gruppe-zahl">' + eintraege.length + '</span></summary>'
                + '<div class="abx-gruppe-chips">'
                + eintraege.map(function (r) { return chip(r.box.id, nameVon(r.box), umfang(r.box), r.stufe, r.rang); }).join('')
                + '</div></details>';
        }).join('');
        let alleKartenChip = '';
        if (boxen.length > 1 && kontext && kontext.legalBekannt) {
            const alleEintraege = [];
            boxen.forEach(function (b) { (b.karten || []).forEach(function (roh) { alleEintraege.push({ box: b, k: normiert(roh) }); }); });
            const ak = groessteAnzahl(standardEintraege(alleEintraege, kontext).eintraege, einheitsEnergie);
            const au = auswahlUmfang(ak.map(function (g) { return g.k; }));
            alleKartenChip = chip(ALLE_KARTEN, tx('abx.spielboxChip', null, 'Spielbox'), { karten: au.karten, stueck: au.stueck }, null, null, [
                tx('abx.chipAlleKarten', { karten: au.karten, stueck: au.stueck, max: KOPIEN_MAX }, '{karten} Karten · {stueck} Stück'),
                tx('abx.chipAlleKartenZeile', { max: KOPIEN_MAX }, 'höchstens {max} je Karte, ohne Basis-Energien')]);
        }
        let rotChip = '';
        if (boxen.length > 1 && kontext && kontext.legalBekannt) {
            const alleE = [];
            boxen.forEach(function (b) { (b.karten || []).forEach(function (roh) { alleE.push({ box: b, k: normiert(roh) }); }); });
            const rk = groessteAnzahl(rotierteEintraege(alleE, kontext).eintraege, einheitsEnergie);
            const ru = auswahlUmfang(rk.map(function (g) { return g.k; }));
            if (ru.karten) rotChip = chip(ALLE_ROTIERT, tx('abx.rotChip', null, 'Spielbox Rotiert'), { karten: ru.karten, stueck: ru.stueck }, null, null, [
                tx('abx.chipAlleKarten', { karten: ru.karten, stueck: ru.stueck, max: KOPIEN_MAX }, '{karten} Karten · {stueck} Stück'),
                tx('abx.rotChipZeile', { max: KOPIEN_MAX }, 'nicht mehr Standard-legal, aus allen Boxen, höchstens {max} je Karte')]);
        }
        let legalChip = '';
        if (boxen.length > 1 && kontext && kontext.legalBekannt && kontext.metaBekannt) {
            const alleL = [];
            boxen.forEach(function (b) { (b.karten || []).forEach(function (roh) { alleL.push({ box: b, k: normiert(roh) }); }); });
            const lk = groessteAnzahl(legalEintraege(alleL, kontext).eintraege, einheitsEnergie);
            const lu = auswahlUmfang(lk.map(function (g) { return g.k; }));
            if (lu.karten) legalChip = chip(ALLE_LEGAL, tx('abx.legalChip', null, 'Legal · nicht im Meta'), { karten: lu.karten, stueck: lu.stueck }, null, null, [
                tx('abx.chipAlleKarten', { karten: lu.karten, stueck: lu.stueck, max: KOPIEN_MAX }, '{karten} Karten · {stueck} Stück'),
                tx('abx.legalChipZeile', { max: KOPIEN_MAX }, 'legal, im aktuellen Meta nicht gespielt, aus allen Boxen, höchstens {max} je Karte')]);
        }
        leiste.innerHTML = '<div class="abx-leiste-fest">' + (boxen.length > 1 ? chip(null, tx('abx.alleBoxen', null, 'Alle Boxen'), alle) : '')
            + alleKartenChip + legalChip + rotChip + '</div>' + gruppenHtml;
    }

    /** Einheitsdruck einer Basis-Energie als Box-Eintrag (SVE, siehe BASIS_ENERGIE_SVE), sonst null. */
    function einheitsEnergie(k, nummer) {
        if (typeof getCanonicalCardRecord !== 'function') return null;
        const rec = getCanonicalCardRecord('SVE', nummer);
        return rec ? normiert(eintragAusKarte(rec)) : null;
    }

    function gruppeKlappen(g, details) {
        // Der Klick kommt vor dem Umschalten: ist sie jetzt offen, wird sie gleich zu.
        if (details && details.open) offeneGruppen.delete(g); else offeneGruppen.add(g);
    }

    /** Standard-Marke an der Karte: Standard-legal (mindestens ein Druck) oder nur Expanded; unbekannt -> keine. */
    function legalMarke(k) {
        const c = ansichtKontext;
        if (!c || typeof c.legal !== 'function' || !c.legalBekannt) return '';
        const l = c.legal(k);
        if (l === true) return '<span class="abx-legal abx-legal-standard" title="' + esc(tx('abx.legalStandardTitel', { fmt: c.standard || '' },
            'Mindestens ein Print ist in {fmt} legal.')) + '">' + esc(tx('abx.legalStandard', null, 'Standard')) + '</span>';
        if (l === false) return '<span class="abx-legal abx-legal-expanded" title="' + esc(tx('abx.legalExpandedTitel', null,
            'Nicht Standard-legal, nur Expanded.')) + '">' + esc(tx('abx.legalExpanded', null, 'Expanded')) + '</span>';
        return '';
    }

    /*
     * FE-100 (Hausi 17.12.2026): die Spielbox zeigt standardmaessig den
     * Print mit der hoechsten Raritaet, der in der Box liegt; „Alle Prints“
     * zeigt jeden Print als eigene Kachel (Entwurf A). Raritaet aus der
     * Kartendatenbank (Set, Nummer); unbekannt = 0. Gleich hoch: Reihenfolge
     * der Box bleibt. Ein von Hand festgelegtes Artwork geht vor.
     */
    // als Funktion: die Logik wird auch ohne Oberflaeche (Tests) aufgerufen, bevor diese Zeile laeuft
    function raritaetTabelle() { return { 'Common': 1, 'Uncommon': 2, 'Rare': 3, 'Promo': 4, 'Holo Rare': 5,
        'Double Rare': 6, 'Triple Rare': 6, 'Radiant Rare': 6, 'Ultra Rare': 7, 'Character Holo Rare': 7,
        'Shiny Rare': 7, 'Amazing Rare': 7, 'Art Rare': 8, 'Character Super Rare': 8, 'Shiny Ultra Rare': 9,
        'Rainbow Rare': 9, 'Special Art Rare': 10, 'Secret Rare': 11 }; }
    function raritaetRang(seltenheit) { return raritaetTabelle()[String(seltenheit || '').trim()] || 0; }
    function druckeNachRaritaet(k, raritaetVon) {
        const von = raritaetVon || function (d) { const r = rec(d.set, d.number); return r && r.rarity; };
        return ((k && k.drucke) || []).filter(function (d) { return nullBis(d.n) > 0; })
            .map(function (d, i) { return { d: d, i: i, r: raritaetRang(von(d)) }; })
            .sort(function (a, b) { return b.r - a.r || a.i - b.i; })
            .map(function (x) { return x.d; });
    }
    function hoechsterDruck(k, raritaetVon) { return druckeNachRaritaet(k, raritaetVon)[0] || null; }
    function druckBild(d) { const r = rec(d.set, d.number); return (r && r.image_url) || d.bild || ''; }

    /** FE-100: eine Kachel fuer EINEN Print einer Karte (Ansicht „Alle Prints“). */
    function druckKachel(eintrag) {
        const b = eintrag.box;
        const k = eintrag.k;
        const d = eintrag.druck;
        const arg = '\'' + esc(b.id) + '\',\'' + esc(k.id) + '\',\'' + esc(d.id) + '\'';
        const bildUrl = druckBild(d);
        const bild = bildUrl
            ? '<img src="' + esc(bildUrl) + '" alt="' + esc(k.name) + '" loading="lazy" referrerpolicy="no-referrer">'
            : '<div class="abx-kein-bild">' + esc(d.set + ' ' + d.number) + '</div>';
        const r = rec(d.set, d.number);
        return '<div class="abx-karte abx-karte-druck abx-karte-' + (STATUS.indexOf(k.status) >= 0 ? k.status : 'fehlt') + '" data-karte="' + esc(k.id) + '" data-druck="' + esc(d.id) + '" data-box="' + esc(b.id) + '">'
            + '<div class="abx-bild">' + bild + '<span class="abx-anzahl is-voll" title="' + esc(tx('abx.anzahlDruckTitel', null, 'Kopien dieses Prints in der Box')) + '">' + esc(nullBis(d.n)) + '</span></div>'
            + '<div class="abx-text">' + nameHtml(k)
            + '<div class="abx-druck"><span>' + esc(d.set + ' ' + d.number) + '</span>' + legalMarke(k) + '</div>'
            + (r && r.rarity ? '<div class="abx-formatzeile">' + esc(r.rarity) + '</div>' : '') + '</div>'
            + '<div class="abx-zeile2">'
            + '<button type="button" class="abx-mini" onclick="ArchetypBox.druckAnzahl(' + arg + ',-1)" aria-label="'
            + esc(tx('abx.wenigerAria', null, 'Eine Kopie weniger')) + '">−</button>'
            + '<button type="button" class="abx-mini" onclick="ArchetypBox.druckAnzahl(' + arg + ',1)" aria-label="'
            + esc(tx('abx.mehrAria', null, 'Eine Kopie mehr')) + '">+</button>'
            + '<button type="button" class="abx-mini abx-drucke-btn" onclick="ArchetypBox.druckeOeffnen(\'' + esc(b.id) + '\',\'' + esc(k.id) + '\')" title="'
            + esc(tx('abx.druckeTitel', null, 'Prints: welcher Print wie oft in der Box liegt')) + '" aria-label="'
            + esc(tx('abx.druckeTitel', null, 'Prints: welcher Print wie oft in der Box liegt')) + '">★</button>'
            + '</div></div>';
    }

    function kachel(eintrag, mitBoxName) {
        if (eintrag.druck) return druckKachel(eintrag);
        const b = eintrag.box;
        const k = eintrag.k;
        const status = STATUS.indexOf(k.status) >= 0 ? k.status : 'fehlt';
        const arg = '\'' + esc(b.id) + '\',\'' + esc(k.id) + '\'';
        const menge = drin(k);
        const soll = k.gefordert;
        const marken = [];
        if (k.neu) marken.push('<span class="abx-marke abx-marke-neu">' + esc(tx('abx.markeNeu', null, 'Neu')) + '</span>');
        if (k.manuell) marken.push('<span class="abx-marke">' + (k.aus === 'liste' ? esc(tx('abx.markeListe', null, 'aus Liste')) : esc(tx('abx.markeManuell', null, 'von Hand'))) + '</span>');
        if (k.inDaten === false) marken.push('<span class="abx-marke abx-marke-alt" title="'
            + esc(tx('abx.markeNichtMehrTitel', null, 'Kommt in den aktuellen Turnierlisten nicht mehr vor.')) + '">'
            + esc(tx('abx.markeNichtMehr', null, 'nicht mehr gespielt')) + '</span>');
        const knoepfe = STATUS.map(function (s) {
            const text = tx('abx.status.' + s, null, s === 'fehlt' ? 'Fehlt' : (s === 'original' ? 'Original' : 'Proxy'));
            return '<button type="button" class="abx-seg abx-seg-' + s + (s === status ? ' is-active' : '')
                + '" aria-pressed="' + (s === status ? 'true' : 'false') + '" onclick="ArchetypBox.status('
                + arg + ',\'' + s + '\')">' + esc(text) + '</button>';
        }).join('');
        // FE-64: ein festgelegtes Artwork zeigt sein Bild; der Status bleibt davon unberuehrt.
        const art = k.artwork && k.artwork.id ? k.artwork : null;
        const oben = !art && eintrag.hoechste ? hoechsterDruck(k) : null;
        const bildUrl = (art && art.bild) || (oben && oben.id !== k.id && druckBild(oben)) || k.bild;
        const bild = bildUrl
            ? '<img src="' + esc(bildUrl) + '" alt="' + esc(k.name) + '" loading="lazy" referrerpolicy="no-referrer">'
            : '<div class="abx-kein-bild">' + esc(k.set + ' ' + k.number) + '</div>';
        const artZeile = art
            ? '<div class="abx-artwork-zeile">' + esc(tx('abx.artworkZeile', { druck: art.set + ' ' + art.number }, 'Artwork: {druck}')) + '</div>' : '';
        const anteil = (k.anteil != null && k.inDaten !== false && !k.manuell)
            ? '<span class="abx-anteil">' + esc(prozent(k.anteil)) + '</span>' : '';
        const sollTitel = tx('abx.sollTitel', { n: soll }, 'Höchstens {n}× in einer Liste gespielt — tippen, um {n} in die Box zu legen');
        // data-klein: nimmt den Knopf aus der Tippflaechen-Regel in
        // css/tippziele.css (pointer: coarse → min-height 44 px), die ihn am
        // Handy zu einem hohen Oval zog (Hausi, Screenshot 28.09.2026 19:54).
        const sollKnopf = soll > 0
            ? '<button type="button" data-klein class="abx-soll' + (menge >= soll ? ' is-voll' : '') + '" onclick="ArchetypBox.auffuellen('
                + arg + ')" title="' + esc(sollTitel) + '" aria-label="' + esc(sollTitel) + '">' + esc(soll) + '</button>'
            : '';
        const drinKlasse = menge === 0 ? ' is-leer' : (soll > 0 && menge >= soll ? ' is-voll' : '');
        const drinPlakette = '<span class="abx-anzahl' + drinKlasse + '" title="'
            + esc(tx('abx.anzahlTitel', null, 'Kopien in der Box')) + '">' + esc(menge) + '</span>';
        const wunschId = k.name + '|' + k.set + '|' + k.number;
        const aufListe = !!(window.userWishlist && window.userWishlist.has(wunschId));
        const herz = '<button type="button" data-klein class="wishlist-heart-badge abx-herz' + (aufListe ? ' wishlisted' : '')
            + '" data-card-id="' + esc(wunschId) + '" onclick="event.stopPropagation(); ArchetypBox.wunsch(this,' + arg + ')" title="'
            + esc(aufListe ? tx('wishBadge.remove', null, 'Von der Wunschliste nehmen') : tx('abx.wunschTitel', null, 'Fehlende auf die Wunschliste'))
            + '">' + (aufListe ? '&#9829;' : '&#9825;') + '</button>';
        const weitere = k.drucke.filter(function (d) { return d.id !== k.id; }).length;
        const druckZusatz = weitere
            ? ' <span class="abx-weitere">' + esc(tx('abx.weitereDrucke', { n: weitere }, '+{n} Print')) + '</span>' : '';
        const boxZeile = mitBoxName ? '<div class="abx-boxname" title="' + esc(nameVon(b)) + '">' + esc(nameVon(b)) + '</div>' : '';
        const bestand = sammlungsBestand(k);
        return '<div class="abx-karte abx-karte-' + status + (bestand === 0 ? ' abx-ohne-sammlung' : '') + '" data-karte="' + esc(k.id) + '" data-box="' + esc(b.id) + '">'
            + '<div class="abx-bild">' + bild + sollKnopf + herz + drinPlakette
            + (marken.length ? '<div class="abx-marken">' + marken.join('') + '</div>' : '') + '</div>'
            + '<div class="abx-text">' + boxZeile + nameHtml(k)
            + '<div class="abx-druck"><span>' + esc(oben && oben.id !== k.id ? oben.set + ' ' + oben.number : k.set + ' ' + k.number) + druckZusatz + '</span>' + legalMarke(k) + anteil + '</div>'
            + artZeile
            + (eintrag.formatZeile ? '<div class="abx-formatzeile">' + esc(eintrag.formatZeile) + '</div>' : '') + sammlungZeile(bestand) + '</div>'
            + '<div class="abx-segmente" role="group" aria-label="' + esc(tx('abx.statusAria', null, 'Status in der Box')) + '">' + knoepfe + '</div>'
            + '<div class="abx-zeile2">'
            + '<button type="button" class="abx-mini" onclick="ArchetypBox.anzahl(' + arg + ',-1)" aria-label="'
            + esc(tx('abx.wenigerAria', null, 'Eine Kopie weniger')) + '">−</button>'
            + '<button type="button" class="abx-mini" onclick="ArchetypBox.anzahl(' + arg + ',1)" aria-label="'
            + esc(tx('abx.mehrAria', null, 'Eine Kopie mehr')) + '">+</button>'
            + '<button type="button" class="abx-mini abx-drucke-btn" onclick="ArchetypBox.druckeOeffnen(' + arg + ')" title="'
            + esc(tx('abx.druckeTitel', null, 'Prints: welcher Print wie oft in der Box liegt')) + '" aria-label="'
            + esc(tx('abx.druckeTitel', null, 'Prints: welcher Print wie oft in der Box liegt')) + '">★</button>'
            + '<button type="button" class="abx-mini abx-weg" onclick="ArchetypBox.entfernen(' + arg + ')" title="'
            + esc(tx('abx.entfernenTitel', null, 'Aus der Box entfernen')) + '" aria-label="'
            + esc(tx('abx.entfernenTitel', null, 'Aus der Box entfernen')) + '">✕</button>'
            + '</div></div>';
    }

    function spielboxKacheln(eintraege) {
        if (ansicht.prints === 'alle') {
            const aus = [];
            eintraege.forEach(function (e) {
                const ds = druckeNachRaritaet(e.k);
                if (!ds.length) { aus.push(e); return; }
                ds.forEach(function (d) { aus.push(Object.assign({}, e, { druck: d })); });
            });
            return aus;
        }
        return eintraege.map(function (e) { return Object.assign({}, e, { hoechste: true }); });
    }
    function printsUmschalter() {
        const alle = ansicht.prints === 'alle';
        const knopf = function (wert, text, an) {
            return '<button type="button" class="abx-seg' + (an ? ' is-active' : '') + '" aria-pressed="' + (an ? 'true' : 'false')
                + '" onclick="ArchetypBox.ansicht(\'prints\',\'' + wert + '\')">' + esc(text) + '</button>';
        };
        return '<div class="abx-segmente abx-prints-umschalter" role="group" aria-label="' + esc(tx('abx.printsAria', null, 'Welche Prints zeigen')) + '">'
            + knopf('hoechste', tx('abx.printsHoechste', null, 'Höchste Rarität'), !alle)
            + knopf('alle', tx('abx.printsAlle', null, 'Alle Prints'), alle) + '</div>';
    }

    function rubrik(schluessel, titel, eintraege, mitBoxName) {
        if (spielboxRubrik) eintraege = spielboxKacheln(eintraege);
        return '<section class="abx-rubrik abx-rubrik-' + schluessel + '">'
            + '<div class="abx-rubrik-kopf"><h3>' + esc(titel) + ' <span class="abx-rubrik-zahl">' + eintraege.length + '</span></h3></div>'
            + (eintraege.length
                ? '<div class="abx-gitter">' + eintraege.map(function (e) { return kachel(e, mitBoxName); }).join('') + '</div>'
                : '<p class="abx-leer">' + esc(tx('abx.rubrikLeer', null, 'Keine Karten.')) + '</p>')
            + '</section>';
    }

    /** Zusammen-Ansicht: eine Kachel je Karte ueber alle Boxen (Tipp oeffnet die Verteilung). */
    function gruppenKachel(g) {
        const k = g.k;
        const arg = '\'' + esc(g.id) + '\'';
        const titel = tx('abx.verteilungTitel', null, 'Verteilung auf die Boxen');
        const bild = k.bild
            ? '<img src="' + esc(k.bild) + '" alt="' + esc(k.name) + '" loading="lazy" referrerpolicy="no-referrer">'
            : '<div class="abx-kein-bild">' + esc(k.set + ' ' + k.number) + '</div>';
        const sollTitel = tx('abx.sollZusammenTitel', { n: g.soll }, 'Zusammen in allen Boxen: {n}');
        const soll = g.soll > 0 ? '<span class="abx-soll abx-soll-zusammen" title="' + esc(sollTitel) + '">' + esc(g.soll) + '</span>' : '';
        const drinKlasse = g.drin === 0 ? ' is-leer' : (g.offen === 0 ? ' is-voll' : '');
        const n = g.teile.length;
        const bestand = sammlungsBestand(k);
        return '<div class="abx-karte abx-karte-zusammen' + (g.offen === 0 ? ' abx-karte-original' : '') + (bestand === 0 ? ' abx-ohne-sammlung' : '') + '" data-karte="' + esc(g.id) + '">'
            + '<button type="button" class="abx-bild abx-bild-knopf" onclick="ArchetypBox.verteilung(' + arg + ')" title="' + esc(titel)
            + '" aria-label="' + esc(titel + ': ' + k.name) + '">' + bild + soll
            + '<span class="abx-anzahl' + drinKlasse + '">' + esc(g.drin) + '</span></button>'
            + '<div class="abx-text"><div class="abx-boxname">' + esc(n === 1 ? tx('abx.inEinerBox', null, 'in 1 Box')
                : tx('abx.inBoxen', { n: n }, 'in {n} Boxen')) + '</div>'
            + nameHtml(k)
            + '<div class="abx-druck"><span>' + esc(k.set + ' ' + k.number) + '</span>' + legalMarke(k) + '</div>'
            + '<div class="abx-offen-zeile">' + esc(tx('abx.drinOffen', { drin: g.drin, offen: g.offen }, '{drin} drin · {offen} offen')) + '</div>'
            + sammlungZeile(bestand) + '</div>'
            + '<button type="button" class="abx-mini abx-vert-btn" onclick="ArchetypBox.verteilung(' + arg + ')">' + esc(titel) + '</button>'
            + '</div>';
    }

    /** Alle-Karten-Box: eine Kachel je Karte, nur zum Ansehen (Anzahl = gedeckelte groesste Anzahl). */
    function alleKartenKachel(g) {
        const k = g.k;
        const bild = k.bild
            ? '<img src="' + esc(k.bild) + '" alt="' + esc(k.name) + '" loading="lazy" referrerpolicy="no-referrer">'
            : '<div class="abx-kein-bild">' + esc(k.set + ' ' + k.number) + '</div>';
        const titel = g.max > k.gefordert
            ? tx('abx.alleKartenSollTitelGedeckelt', { n: k.gefordert, max: g.max }, 'Höchstens {n} (in einer Liste bis zu {max} gespielt)')
            : tx('abx.alleKartenSollTitel', { n: k.gefordert }, 'Höchstens {n} je Liste gespielt');
        return '<div class="abx-karte abx-karte-alle" data-karte="' + esc(g.id) + '">'
            + '<div class="abx-bild">' + bild + '<span class="abx-soll abx-soll-zusammen" title="' + esc(titel) + '">' + esc(k.gefordert) + '</span></div>'
            + '<div class="abx-text"><div class="abx-boxname">' + esc(g.boxen === 1 ? tx('abx.inEinerBox', null, 'in 1 Box')
                : tx('abx.inBoxen', { n: g.boxen }, 'in {n} Boxen')) + '</div>'
            + nameHtml(k)
            + '<div class="abx-druck"><span>' + esc(k.set + ' ' + k.number) + '</span>' + legalMarke(k) + '</div></div></div>';
    }

    function gruppenRubrik(schluessel, titel, gruppen) {
        return '<section class="abx-rubrik abx-rubrik-' + schluessel + '">'
            + '<div class="abx-rubrik-kopf"><h3>' + esc(titel) + ' <span class="abx-rubrik-zahl">' + gruppen.length + '</span></h3></div>'
            + (gruppen.length ? '<div class="abx-gitter">' + gruppen.map(gruppenKachel).join('') + '</div>'
                : '<p class="abx-leer">' + esc(tx('abx.rubrikLeer', null, 'Keine Karten.')) + '</p>')
            + '</section>';
    }

    /** Frueher entfernte Karten, die das Aktualisieren wieder anbietet. */
    function wiederBereich(gewaehlt, mitBoxName) {
        const liste = [];
        gewaehlt.forEach(function (b) { (b.wieder || []).forEach(function (w) { liste.push({ box: b, w: w }); }); });
        if (!liste.length) return '';
        const kacheln = liste.map(function (e) {
            const arg = '\'' + esc(e.box.id) + '\',\'' + esc(e.w.id) + '\'';
            const bild = e.w.bild
                ? '<img src="' + esc(e.w.bild) + '" alt="' + esc(e.w.name) + '" loading="lazy" referrerpolicy="no-referrer">'
                : '<div class="abx-kein-bild">' + esc(e.w.set + ' ' + e.w.number) + '</div>';
            const zeile = e.w.anteilVorher != null
                ? tx('abx.wiederAnteil', { jetzt: prozent(e.w.anteil), vorher: prozent(e.w.anteilVorher) }, 'jetzt {jetzt} · beim Entfernen {vorher}')
                : tx('abx.wiederAnteilOhne', { jetzt: prozent(e.w.anteil) }, 'jetzt {jetzt}');
            return '<div class="abx-karte abx-wieder-karte" data-karte="' + esc(e.w.id) + '" data-box="' + esc(e.box.id) + '">'
                + '<div class="abx-bild">' + bild + '</div>'
                + '<div class="abx-text">' + (mitBoxName ? '<div class="abx-boxname">' + esc(nameVon(e.box)) + '</div>' : '')
                + '<div class="abx-name" title="' + esc(e.w.name) + '">' + esc(e.w.name) + '</div>'
                + '<div class="abx-druck"><span>' + esc(e.w.set + ' ' + e.w.number) + '</span></div>'
                + '<div class="abx-wieder-zeile">' + esc(zeile) + '</div></div>'
                + '<div class="abx-wieder-knoepfe">'
                + '<button type="button" class="abx-seg abx-seg-original" onclick="ArchetypBox.wieder(' + arg + ',true)">'
                + esc(tx('abx.wiederJa', null, 'Aufnehmen')) + '</button>'
                + '<button type="button" class="abx-seg" onclick="ArchetypBox.wieder(' + arg + ',false)">'
                + esc(tx('abx.wiederNein', null, 'Draußen lassen')) + '</button></div></div>';
        }).join('');
        return '<section class="abx-rubrik abx-rubrik-wieder">'
            + '<div class="abx-rubrik-kopf"><h3>' + esc(tx('abx.wiederTitel', null, 'Schon mal entfernt — wieder öfter gespielt'))
            + ' <span class="abx-rubrik-zahl">' + liste.length + '</span></h3>'
            + '<div class="abx-wieder-alle">'
            + '<button type="button" class="btn btn-primary" onclick="ArchetypBox.wiederAlle(true)">'
            + esc(tx('abx.wiederAlleJa', null, 'Alle aufnehmen')) + '</button>'
            + '<button type="button" class="btn btn-outline" onclick="ArchetypBox.wiederAlle(false)">'
            + esc(tx('abx.wiederAlleNein', null, 'Alle draußen lassen')) + '</button></div></div>'
            + '<p class="abx-leer">' + esc(tx('abx.wiederText', null,
                'Diese Karten hast du aus der Box genommen. Seit dem letzten Aktualisieren werden sie öfter gespielt — willst du sie wieder aufnehmen?'))
            + '</p><div class="abx-gitter">' + kacheln + '</div></section>';
    }

    /** Kleine Zeile auf der Kachel: Anteil im aktuellen (und vorigen) Format. */
    function formatZeileVon(k, wahl, c) {
        if (!c.aktuell) return '';
        const jetzt = c.aktuell + ' ' + prozent(anteilIn(k, c.aktuell));
        if (wahl === 'aktuell' || !c.vorher) return jetzt;
        return c.vorher + ' ' + prozent(anteilIn(k, c.vorher)) + ' → ' + jetzt;
    }

    const FORMAT_WAHL = ['alle', 'aktuell', 'standard', 'expanded', 'raus', 'neu', 'rotiert'];
    const BESTAND_TEXT = { alle: 'Alle', grau: 'Nicht in der Sammlung', sb: 'Fehlt in der Spielbox', offen: 'Noch offen', fertig: 'Überall drin' };

    /** Erklaerzeile zur Formatwahl — nennt die Formate und Daten, auf die sie sich stuetzt. */
    function formatHinweis(wahl, c) {
        const v = { aktuell: c.aktuell || '?', vorher: c.vorher || '?', bis: datumLesbar(c.aktuellBis), bisV: datumLesbar(c.vorherBis),
            n: META_SCHWELLE, standard: c.standard || '?', block: c.vorBlock || '?', fenster: c.fensterSet || '?' };
        const meta = wahl === 'aktuell' || wahl === 'raus' || wahl === 'neu';
        if (meta && !c.aktuell) return tx('abx.fmtKeineDaten', null, 'Keine Turnierdaten je Format geladen.');
        if (!meta && wahl !== 'alle' && !c.legalBekannt) return tx('abx.fmtLegalUnbekannt', null, 'Die Legalität ist noch nicht geladen — gleich noch einmal versuchen.');
        let satz = '';
        if (wahl === 'aktuell') satz = tx('abx.fmtAktuell', v, 'Gespielt in {aktuell}, dem neuesten Format mit Turnierdaten (bis {bis}).');
        else if (wahl === 'raus') satz = tx('abx.fmtRaus', v, 'In {vorher} (bis {bisV}) in mindestens {n} % der Listen, in {aktuell} (bis {bis}) darunter.');
        else if (wahl === 'neu') satz = tx('abx.fmtNeu', v, 'In {aktuell} (bis {bis}) in mindestens {n} % der Listen, in {vorher} (bis {bisV}) darunter.');
        else if (wahl === 'standard') satz = tx('abx.fmtStandard', v, 'Mindestens ein Print ist in {standard} legal.');
        else if (wahl === 'expanded') satz = tx('abx.fmtExpanded', v, 'Kein Print ist in {standard} legal — nur noch in Expanded spielbar.');
        else if (wahl === 'rotiert') satz = tx('abx.fmtRotiert', v, 'War vor der letzten Rotation legal (ab {block}), ist in {standard} nicht mehr legal.');
        if (meta && c.fensterSet && c.aktuell && String(c.aktuell).split('-')[1] !== String(c.fensterSet)) {
            satz += ' ' + tx('abx.fmtFensterOhne', v, 'Für {fenster} gibt es noch keine Turnierdaten.');
        }
        return satz;
    }

    function filterLeiste(kontext, ohneFormate, gewaehlt, mitBoxName) {
        const knopf = function (feld, wert, text) {
            const an = MEHRFACH[feld]
                ? (wert === 'alle' ? !mehrfachListe(ansicht[feld]).length : mehrfachListe(ansicht[feld]).indexOf(wert) >= 0)
                : ansicht[feld] === wert;
            return '<button type="button" class="abx-filter' + (an ? ' is-active' : '') + '" aria-pressed="' + (an ? 'true' : 'false')
                + '" onclick="ArchetypBox.ansicht(\'' + feld + '\',\'' + esc(wert) + '\')">' + esc(text) + '</button>';
        };
        const reihe = function (label, inhalt) {
            return '<div class="abx-filter-reihe"><span class="abx-filter-label">' + esc(label) + '</span><div class="abx-filter-knoepfe">' + inhalt + '</div></div>';
        };
        const anteil = [['alle', tx('abx.fAlle', null, 'Alle')], ['90', tx('abx.fAb', { n: 90 }, 'ab {n} %')],
            ['70', tx('abx.fAb', { n: 70 }, 'ab {n} %')], ['50', tx('abx.fAb', { n: 50 }, 'ab {n} %')],
            ['u10', tx('abx.fUnter', { n: 10 }, 'unter {n} %')]];
        const arten = [['alle', tx('abx.fAlle', null, 'Alle')], ['Pokemon', tx('cl.typePokemon', null, 'Pokémon')],
            ['Supporter', tx('cl.typeSupporter', null, 'Supporter')], ['Item', tx('cl.typeItem', null, 'Item')],
            ['Tool', tx('cl.typeTool', null, 'Tool')], ['Stadium', tx('cl.typeStadium', null, 'Stadion')],
            ['Ace Spec', tx('cl.typeAceSpec', null, 'Ace Spec')], ['Energy', tx('cl.typeEnergy', null, 'Energie')]];
        const fmtText = {
            alle: tx('abx.fAlle', null, 'Alle'), aktuell: tx('abx.fmt.aktuell', null, 'Aktuelles Meta'),
            standard: tx('abx.fmt.standard', null, 'Standard-legal'), expanded: tx('abx.fmt.expanded', null, 'Nur Expanded'),
            raus: tx('abx.fmt.raus', null, 'Aus dem Meta gefallen'), neu: tx('abx.fmt.neu', null, 'Neu im Meta'),
            rotiert: tx('abx.fmt.rotiert', null, 'Bei der Rotation raus')
        };
        const c = kontext || {};
        let fmtZeile = ansicht.format && ansicht.format !== 'alle' ? formatHinweis(ansicht.format, c) : '';
        if (ansicht.format === 'raus' && c.aktuell) {
            const ohne = (gewaehlt || []).filter(function (b) { return !imFormatGespielt(b, c.aktuell); });
            if (ohne.length) fmtZeile += ' ' + tx('abx.fmtRausOhne', { aktuell: c.aktuell, liste: ohne.map(nameVon).join(', ') },
                'Ohne Deck in {aktuell} fällt nichts heraus: {liste}.');
        }
        if (ohneFormate && (ansicht.format === 'aktuell' || ansicht.format === 'raus' || ansicht.format === 'neu')) {
            fmtZeile += ' ' + tx('abx.fmtAlteBox', null, 'Mindestens eine Box kennt die Shares je Format noch nicht — bitte einmal aktualisieren („Alle Boxen“ → „Alle Boxen aktualisieren“).');
        }
        const suche = '<div class="abx-filter-reihe abx-boxsuche"><label class="abx-filter-label" for="abxBoxSuche">'
            + esc(tx('abx.fSuche', null, 'In der Box suchen')) + '</label><input type="search" id="abxBoxSuche" class="input-system" autocomplete="off" value="'
            + esc(boxSuchText) + '" placeholder="' + esc(tx('abx.fSuchePlatzhalter', null, 'z. B. Haspiror, Buneary oder MEG 107'))
            + '" oninput="ArchetypBox.boxSuche(this.value)">'
            + '<button type="button" class="abx-filter abx-reihe-knopf' + (ansicht.reihe ? ' is-active' : '') + '" aria-pressed="' + (ansicht.reihe ? 'true' : 'false')
            + '" onclick="ArchetypBox.reihe()">' + esc(tx('abx.reihe', null, '+ Entwicklungsreihe')) + '</button>'
            + '__KLAPPKNOPF__'
            + (reiheHinweis ? '<p class="abx-filter-hinweis abx-reihe-hinweis">' + esc(reiheHinweis) + '</p>' : '') + '</div>';
        let html = suche + (mitBoxName ? reihe(tx('abx.fAnsicht', null, 'Ansicht'),
            knopf('gruppe', 'getrennt', tx('abx.gruppeGetrennt', null, 'Getrennt')) + knopf('gruppe', 'zusammen', tx('abx.gruppeZusammen', null, 'Zusammen'))) : '')
            + (mitBoxName ? reihe(tx('abx.fBestand', null, 'Bestand'), BESTAND_WAHL.map(function (w) {
                return knopf('bestand', w, tx('abx.bestand.' + w, null, BESTAND_TEXT[w]));
            }).join('')) : '')
            + reihe(tx('abx.fFormat', null, 'Format'), FORMAT_WAHL.map(function (w) { return knopf('format', w, fmtText[w]); }).join(''))
            + (fmtZeile ? '<p class="abx-filter-hinweis">' + esc(fmtZeile) + '</p>' : '')
            + reihe(tx('abx.fAnteil', null, 'Share'), anteil.map(function (a) { return knopf('anteil', a[0], a[1]); }).join(''))
            + reihe(tx('abx.fArt', null, 'Kartenart'), arten.map(function (a) { return knopf('art', a[0], a[1]); }).join(''));
        if (markenDaten && markenDaten.marks) {
            const vorhanden = MARKEN_REIHE.filter(function (m) { return markenDaten.marks[m]; });
            html += reihe(tx('abx.fMarke', null, 'Regulation Mark'), [knopf('marke', 'alle', tx('abx.fAlle', null, 'Alle'))]
                .concat(vorhanden.map(function (m) { return knopf('marke', m, m); }))
                .concat([knopf('marke', 'keine', tx('abx.fMarkeKeine', null, 'Ohne Marke'))]).join(''));
        }
        if (mehrfachListe(ansicht.art).indexOf('Pokemon') >= 0) {
            html += reihe(tx('abx.fTyp', null, 'Typ'), [knopf('element', 'alle', tx('abx.fAlle', null, 'Alle'))].concat(
                ELEMENTE.map(function (e) { return knopf('element', e, tx('abx.el.' + e, null, e)); })).join(''));
        }
        html += reihe(tx('abx.fSort', null, 'Sortierung'),
            knopf('sort', 'anteil', tx('abx.sortAnteil', null, 'Share')) + knopf('sort', 'name', tx('abx.sortName', null, 'Name'))
            + knopf('sort', 'entwicklung', tx('abx.sortEntwicklung', null, 'Entwicklung'))
            + knopf('sort', 'art', tx('abx.sortArt', null, 'Kartenart und Typ')) + knopf('sort', 'set', tx('abx.sortSet', null, 'Set'))
            + knopf('sort', 'marke', tx('abx.sortMarke', null, 'Regulation Mark')));
        // FE-124: was nicht auf der Vorgabe steht, als eine Zeile; eingeklappt bleibt nur die Suche.
        const sortText = { anteil: tx('abx.sortAnteil', null, 'Share'), name: tx('abx.sortName', null, 'Name'),
            entwicklung: tx('abx.sortEntwicklung', null, 'Entwicklung'), art: tx('abx.sortArt', null, 'Kartenart und Typ'),
            set: tx('abx.sortSet', null, 'Set'), marke: tx('abx.sortMarke', null, 'Regulation Mark') };
        const artText = {}; arten.forEach(function (a) { artText[a[0]] = a[1]; });
        const anteilText = {}; anteil.forEach(function (a) { anteilText[a[0]] = a[1]; });
        const aktiv = [];
        if (mitBoxName && ansicht.gruppe === 'zusammen') aktiv.push(tx('abx.gruppeZusammen', null, 'Zusammen'));
        if (mitBoxName && ansicht.bestand && ansicht.bestand !== 'alle') aktiv.push(tx('abx.bestand.' + ansicht.bestand, null, BESTAND_TEXT[ansicht.bestand] || ansicht.bestand));
        if (ansicht.format && ansicht.format !== 'alle') aktiv.push(fmtText[ansicht.format] || ansicht.format);
        if (ansicht.anteil && ansicht.anteil !== 'alle') aktiv.push(anteilText[ansicht.anteil] || ansicht.anteil);
        mehrfachListe(ansicht.art).forEach(function (a) { aktiv.push(artText[a] || a); });
        if (mehrfachListe(ansicht.art).indexOf('Pokemon') >= 0) mehrfachListe(ansicht.element).forEach(function (e) { aktiv.push(tx('abx.el.' + e, null, e)); });
        mehrfachListe(ansicht.marke).forEach(function (m) { aktiv.push(m === 'keine' ? tx('abx.fMarkeKeine', null, 'Ohne Marke') : m); });
        if (ansicht.sort && ansicht.sort !== 'anteil') aktiv.push(tx('abx.fSort', null, 'Sortierung') + ': ' + (sortText[ansicht.sort] || ansicht.sort));
        const zu = !!ansicht.zu;
        const klappKnopf = '<button type="button" class="abx-filter abx-klapp-knopf' + (zu ? '' : ' is-offen') + '" aria-expanded="' + (zu ? 'false' : 'true')
            + '" onclick="ArchetypBox.filterKlappen()">' + esc(tx('abx.filterKnopf', null, 'Filter')) + ' ' + (zu ? '▾' : '▴')
            + (aktiv.length ? ' <span class="abx-klapp-zahl">' + aktiv.length + '</span>' : '') + '</button>';
        const zusammenfassung = zu && aktiv.length
            ? '<p class="abx-filter-aktiv"><span class="abx-filter-aktiv-label">' + esc(tx('abx.filterAktiv', null, 'Aktiv:')) + '</span> '
                + aktiv.map(function (a) { return '<span class="abx-filter-aktiv-chip">' + esc(a) + '</span>'; }).join('') + '</p>'
            : '';
        const sucheMitKnopf = suche.replace('__KLAPPKNOPF__', klappKnopf);
        const rest = html.slice(suche.length);
        const inhalt = zu ? sucheMitKnopf + zusammenfassung : sucheMitKnopf + rest;
        return '<div class="abx-filterblock' + (zu ? ' is-zu' : '') + '" role="group" aria-label="' + esc(tx('abx.fAria', null, 'Filter und Sortierung')) + '">' + inhalt + '</div>';
    }

    /**
     * FE-63: die Spielbox hinter "Alle Standard-Karten" abgleichen und liefern —
     * oder null (nicht angemeldet, Formatdaten fehlen, zu gross: dann nur Ansicht).
     * Geschrieben wird nur, wenn sich etwas geaendert hat.
     */
    let spielboxMerker = null;
    function spielboxBereitstellen() {
        if (!nutzer() || !geladenFuer) return null;
        // FE-96: dieselben Boxen, dieselben Formatdaten -> dieselbe Spielbox (nicht je Klick neu rechnen).
        if (spielboxMerker && autoBox && spielboxMerker.stand === boxenStand && spielboxMerker.manifest === manifestDaten
            && spielboxMerker.fenster === formatFenster && spielboxMerker.meta === metaIds) return autoBox;
        // Notfall 17.12.2026: ohne Manifest ist keine Box „gespielt“ -> die Liste waere zu kurz.
        if (!manifestDaten) return null;
        const kontext = formatKontext();
        if (!kontext || !kontext.legalBekannt || !kontext.metaBekannt) return null;   // FE-108: ohne Meta-Daten kein Abgleich
        const alle = [];
        boxen.forEach(function (b) { (b.karten || []).forEach(function (roh) { alle.push({ box: b, k: normiert(roh) }); }); });
        const ak = groessteAnzahl(standardEintraege(alle, kontext).eintraege, einheitsEnergie);
        const erg = spielboxAbgleichen(ak, autoBox, boxen.find(istSpielbox) || null, heuteIso());
        if (erg.zuGross) return null;
        if (erg.geaendert) schreiben(erg.box);
        spielboxMerker = { stand: boxenStand, manifest: manifestDaten, fenster: formatFenster, meta: metaIds };
        return autoBox;
    }

    let legalMerker = null;
    function legalBereitstellen() {
        if (!nutzer() || !geladenFuer) return null;
        if (legalMerker && autoBoxLegal && legalMerker.stand === boxenStand && legalMerker.manifest === manifestDaten
            && legalMerker.fenster === formatFenster && legalMerker.meta === metaIds) return autoBoxLegal;
        if (!manifestDaten) return null;
        const kontext = formatKontext();
        if (!kontext || !kontext.legalBekannt || !kontext.metaBekannt) return null;
        const alle = [];
        boxen.forEach(function (b) { (b.karten || []).forEach(function (roh) { alle.push({ box: b, k: normiert(roh) }); }); });
        const ak = groessteAnzahl(legalEintraege(alle, kontext).eintraege, einheitsEnergie);
        const erg = spielboxAbgleichen(ak, autoBoxLegal, null, heuteIso(), { id: SPIELBOX_LEGAL_ID, name: SPIELBOX_LEGAL_NAME });
        if (erg.zuGross) return null;
        if (erg.geaendert) schreiben(erg.box);
        legalMerker = { stand: boxenStand, manifest: manifestDaten, fenster: formatFenster, meta: metaIds };
        return autoBoxLegal;
    }

    let rotMerker = null;
    function rotiertBereitstellen() {
        if (!nutzer() || !geladenFuer) return null;
        if (rotMerker && autoBoxRot && rotMerker.stand === boxenStand && rotMerker.manifest === manifestDaten
            && rotMerker.fenster === formatFenster) return autoBoxRot;
        if (!manifestDaten) return null;
        const kontext = formatKontext();
        if (!kontext || !kontext.legalBekannt) return null;
        const alle = [];
        boxen.forEach(function (b) { (b.karten || []).forEach(function (roh) { alle.push({ box: b, k: normiert(roh) }); }); });
        const ak = groessteAnzahl(rotierteEintraege(alle, kontext).eintraege, einheitsEnergie);
        const erg = spielboxAbgleichen(ak, autoBoxRot, null, heuteIso(), { id: SPIELBOX_ROT_ID, name: SPIELBOX_ROT_NAME });
        if (erg.zuGross) return null;
        if (erg.geaendert) schreiben(erg.box);
        rotMerker = { stand: boxenStand, manifest: manifestDaten, fenster: formatFenster };
        return autoBoxRot;
    }

    function zeichnen() {
        leisteZeichnen();
        tauschNachPackenPlanen();   // FE-117: auch fuer schon eingepackte Karten
        const wurzel = el('abxInhalt');
        if (!wurzel) return;
        if (!boxen.length) {
            wurzel.innerHTML = '<div class="abx-leer-block"><p>' + esc(tx('abx.keineBox', null,
                'Noch keine Archetyp-Box. Öffne Rotationen, wähle „Alle Formate“ und einen Archetyp und tippe in der Kartenübersicht auf „Zu Archetyp-Box hinzufügen“.'))
                + '</p><button type="button" class="btn btn-primary" onclick="switchTabAndUpdateMenu(\'past-meta\')">'
                + esc(tx('abx.zuRotationen', null, 'Zu Rotationen')) + '</button></div>' + eigeneBoxBlock();
            return;
        }
        // Eine Box gilt als gewaehlt, wenn es nur eine gibt oder eine angetippt wurde.
        // FE-63: "Alle Standard-Karten" ist die Spielbox — angemeldet mit Haken, sonst nur Ansicht.
        const rotAnsicht = aktiveId === ALLE_ROTIERT && boxen.length > 1;
        const legalAnsicht = aktiveId === ALLE_LEGAL && boxen.length > 1;
        const sbAnsicht = (aktiveId === ALLE_KARTEN || rotAnsicht || legalAnsicht) && boxen.length > 1;
        const spielboxJetzt = rotAnsicht ? rotiertBereitstellen() : (legalAnsicht ? legalBereitstellen() : (sbAnsicht ? spielboxBereitstellen() : null));
        const eine = spielboxJetzt || (aktiveId ? boxen.find(function (b) { return b.id === aktiveId; }) : (boxen.length === 1 ? boxen[0] : null));
        const gewaehlt = eine ? [eine] : boxen.slice();
        const mitBoxName = !eine;
        const alleKarten = sbAnsicht && !spielboxJetzt;  // Rueckfall ohne Anmeldung/Formatdaten: nur Ansicht

        let eintraege = [];
        gewaehlt.forEach(function (b) {
            (b.karten || []).forEach(function (roh) {
                const k = normiert(roh);
                eintraege.push({ box: b, k: k, element: elementVon(k) });
            });
        });
        const kontext = formatKontext();
        let standardBoxen = 0;
        let standardGruppen = [];
        if (alleKarten) {
            const st = rotAnsicht ? rotierteEintraege(eintraege, kontext) : (legalAnsicht ? legalEintraege(eintraege, kontext) : standardEintraege(eintraege, kontext));
            eintraege = st.eintraege;
            standardBoxen = st.boxen;
            standardGruppen = groessteAnzahl(st.eintraege, einheitsEnergie);   // ungefiltert: Grundlage der Spielbox
        }
        const gesamt = eintraege.length;
        const suchH = sucheHilfen();
        // FE-93: mit „+ Entwicklungsreihe“ zaehlt auch jede Karte derselben Reihe.
        const sucheAn = !!String(boxSuchText || '').trim();
        if (sucheAn && ansicht.reihe && !vorstufenDaten && !vorstufenFehler) vorstufenLaden();
        const mitReihe = sucheAn && ansicht.reihe && !!vorstufenDaten;
        const familie = mitReihe ? entwicklungsFamilie(eintraege.filter(function (e) {
            return e.k.typ === 'Pokemon' && suchePasst(e.k, boxSuchText, suchH);
        }).map(function (e) { return e.k.name; }), vorstufenDaten.vorstufen) : null;
        const sucheOk = function (e) {
            return suchePasst(e.k, boxSuchText, suchH) || (familie !== null && e.k.typ === 'Pokemon' && familie.has(artName(e.k.name)));
        };
        const vorFilter = eintraege;
        eintraege = eintraege.filter(function (e) {
            return filterPasst(e.k, ansicht, e.element, markenVonEintrag) && formatPasst(e.k, ansicht.format, kontext, e.box)
                && sucheOk(e);
        });
        // FE-116: Filter „Bestand“ nur in „Alle Boxen“ — gerechnet ueber ALLE Boxen der Karte.
        const mitBestand = mitBoxName && !alleKarten;
        bestandListe = [];
        if (mitBestand) {
            const werte = new Map();
            zusammenfassen(vorFilter.concat(spielboxEintraege(vorFilter))).forEach(function (g) {
                werte.set(g.id, { g: g, w: bestandWerte(g, sammlungsBestand(g.k), istAutoSpielbox) });
            });
            const idVon = function (e) { return kartenId(e.k.set, e.k.number) || e.k.id; };
            if (ansicht.bestand && ansicht.bestand !== 'alle') {
                eintraege = eintraege.filter(function (e) { const x = werte.get(idVon(e)); return bestandPasst(x && x.w, ansicht.bestand); });
            }
            const gesehen = new Set();
            eintraege.forEach(function (e) {
                const id = idVon(e);
                if (gesehen.has(id)) return;
                gesehen.add(id);
                const x = werte.get(id);
                const n = x ? zuKaufen(x.w, ansicht.bestand) : 0;
                if (n > 0 && !istBasisEnergie(x.g.k)) bestandListe.push({ k: x.g.k, n: n });
            });
        }
        reiheHinweis = '';
        if (sucheAn && ansicht.reihe && !vorstufenDaten) reiheHinweis = vorstufenFehler ? tx('abx.reiheFehlt', null, 'Entwicklungsdaten nicht geladen.') : '';
        else if (familie && familie.size > 1) {
            const st = sortHilfen().stufe;
            const namen = [];
            eintraege.filter(function (e) { return e.k.typ === 'Pokemon' && familie.has(artName(e.k.name)); })
                .sort(function (a, b) { return st(a.k) - st(b.k); })
                .forEach(function (e) { const n = kartenName(e.k); if (namen.indexOf(n) < 0) namen.push(n); });
            if (namen.length > 1) reiheHinweis = namen.slice(0, 8).join(' → ') + (namen.length > 8 ? ' …' : '');
        }
        if (ansicht.format === 'aktuell' || ansicht.format === 'raus' || ansicht.format === 'neu') {
            eintraege.forEach(function (e) { e.formatZeile = formatZeileVon(e.k, ansicht.format, kontext); });
        }
        const ohneFormate = gewaehlt.some(function (b) { return !b.mitFormaten && !istEigen(b); });
        if (ansicht.sort === 'entwicklung' && !vorstufenDaten && !vorstufenFehler) vorstufenLaden();   // FE-117
        eintraege = sortieren(eintraege, ansicht.sort, !!eine, sortHilfen());
        const groesste = alleKarten ? groessteAnzahl(eintraege, einheitsEnergie) : null;
        sichtbareKarten = groesste ? groesste.map(function (g) { return g.k; }) : eintraege.map(function (e) { return e.k; });
        ansichtKontext = kontext;
        const zusammen = mitBoxName && !alleKarten && ansicht.gruppe === 'zusammen';
        const r = { fehlt: [], original: [], proxy: [] };
        eintraege.forEach(function (e) { r[STATUS.indexOf(e.k.status) >= 0 ? e.k.status : 'fehlt'].push(e); });
        const proxyKopien = r.proxy.reduce(function (a, e) { return a + drin(e.k); }, 0);

        let kopf;
        if (legalAnsicht) {
            kopf = '<div class="abx-kopf"><h3 class="abx-titel">' + esc(tx('abx.legalTitel', null, 'Legal · nicht im Meta')) + '</h3>'
                + '<p class="abx-meta">' + esc(tx('abx.legalMeta', { max: KOPIEN_MAX },
                    'Alle noch Standard-legalen Karten deiner Boxen, die im aktuellen Meta nicht gespielt werden — größte gespielte Anzahl (höchstens {max}), aktualisiert sich selbst.')) + '</p></div>';
        } else if (rotAnsicht) {
            kopf = '<div class="abx-kopf"><h3 class="abx-titel">' + esc(tx('abx.rotTitel', null, 'Spielbox Rotiert')) + '</h3>'
                + '<p class="abx-meta">' + esc(tx('abx.rotMeta', { max: KOPIEN_MAX },
                    'Alle nicht mehr Standard-legalen Karten deiner Boxen in der größten gespielten Anzahl (höchstens {max}) — aktualisiert sich selbst.')) + '</p></div>';
        } else if (spielboxJetzt) {
            kopf = '<div class="abx-kopf"><h3 class="abx-titel">' + esc(tx('abx.spielboxTitel', null, 'Spielbox')) + '</h3>'
                + '<p class="abx-meta">' + esc(tx('abx.spielboxMeta', { max: KOPIEN_MAX },
                    'Alle legalen Karten deiner Boxen, die im aktuellen Meta gespielt werden, in der größten gespielten Anzahl (höchstens {max}) — aktualisiert sich selbst.')) + '</p></div>';
        } else if (eine) {
            kopf = '<div class="abx-kopf"><h3 class="abx-titel">' + esc(nameVon(eine)) + '</h3>'
                + '<p class="abx-meta">' + esc(istEigen(eine)
                    ? tx('abx.metaEigen', { erstellt: datumLesbar(eine.erstellt), datum: datumLesbar(eine.aktualisiert) },
                        'Eigene Box · angelegt am {erstellt} · zuletzt ergänzt am {datum}')
                    : tx('abx.metaZeile', {
                        schwelle: schwelleText(eine.schwelle || 'all'),
                        daten: datumLesbar(eine.datenStand),
                        datum: datumLesbar(eine.aktualisiert)
                    }, 'Alle Formate · {schwelle} · Turnierdaten bis {daten} · abgeglichen am {datum}')) + '</p></div>';
        } else if (alleKarten) {
            kopf = '<div class="abx-kopf"><h3 class="abx-titel">' + esc(tx('abx.spielboxTitel', null, 'Spielbox')) + '</h3>'
                + '<p class="abx-meta">' + esc(tx('abx.alleKartenText', { n: standardBoxen, max: KOPIEN_MAX },
                    'Die größte gespielte Anzahl je Karte aus den {n} Boxen, die im Standard gespielt werden oder noch legal sind (dazu deine eigenen Boxen). Nur Standard-legale Karten, höchstens {max} Kopien; Basis-Energien ohne Grenze, je Typ ein Print (SVE).')) + '</p></div>';
        } else {
            // Keine Namensliste mehr (Hausi, 03.10.2026: "viel zu viel Text"): die Chips oben nennen jede Box.
            kopf = '<div class="abx-kopf"><h3 class="abx-titel">' + esc(tx('abx.alleBoxen', null, 'Alle Boxen')) + '</h3></div>';
        }
        if (spielboxJetzt) kopf += umzugsBand(spielboxJetzt, kontext);
        const alt = gewaehlt.filter(function (b) { return !istEigen(b) && neueDatenDa(b, manifestDatum); });
        const hinweis = alt.length
            ? '<p class="abx-neudaten">' + esc(eine
                ? tx('abx.neueDaten', { datum: datumLesbar(manifestDatum) },
                    'Es gibt Turnierdaten bis {datum}, die diese Box noch nicht kennt — „Archetyp-Box aktualisieren“ übernimmt neue Karten.')
                : tx('abx.neueDatenAlle', { datum: datumLesbar(manifestDatum), n: alt.length },
                    'Turnierdaten bis {datum} — bei {n} Boxen noch nicht abgeglichen. „Alle Boxen aktualisieren“ holt sie nach.')) + '</p>'
            : '';
        const erg = (eine && letztesErgebnis && letztesErgebnis.id === eine.id)
            ? '<p class="abx-ergebnis" role="status">' + esc(ergebnisSatz(letztesErgebnis)) + '</p>' : '';
        const druckId = eine ? '\'' + esc(eine.id) + '\'' : 'null';
        const mitDaten = boxen.filter(function (b) { return boxArchetypen(b).length > 0; }).length;
        const aktionen = alleKarten ? '<div class="abx-aktionen">' + (sichtbareKarten.length
            ? '<button type="button" class="btn btn-outline abx-kopieren-btn" onclick="ArchetypBox.kopieren()">'
                + esc(tx('abx.kopieren', { n: deckzeilenAus(sichtbareKarten).length }, 'Gefilterte Karten kopieren ({n})')) + '</button>' : '')
            + '</div><p id="abxFortschritt" class="abx-fortschritt d-none" role="status" aria-live="polite"></p>'
            : '<div class="abx-aktionen">'
            + (eine ? (boxArchetypen(eine).length === 0 ? '' : '<button type="button" id="abxAktualisierenBtn" class="btn btn-primary" onclick="ArchetypBox.aktualisieren(\''
                + esc(eine.id) + '\')">' + esc(tx('abx.knopfAktualisieren', null, 'Archetyp-Box aktualisieren')) + '</button>')
                : (mitDaten ? '<button type="button" id="abxAktualisierenBtn" class="btn btn-primary" onclick="ArchetypBox.aktualisieren(null)">'
                + esc(tx('abx.alleAktualisieren', { n: mitDaten }, 'Alle {n} Boxen mit Turnierdaten aktualisieren')) + '</button>' : ''))
            + (r.proxy.length
                ? '<button type="button" class="btn btn-outline abx-druck-btn" onclick="ArchetypBox.proxysDrucken(' + druckId + ')">'
                    + esc(tx('abx.proxysDrucken', { n: proxyKopien }, 'In die Proxy-Liste ({n})')) + '</button>'
                : '')
            + (deckzeilenAus(sichtbareKarten).length
                ? '<button type="button" class="btn btn-outline abx-kopieren-btn" onclick="ArchetypBox.kopieren()">'
                    + esc(tx('abx.kopieren', { n: deckzeilenAus(sichtbareKarten).length }, 'Gefilterte Karten kopieren ({n})')) + '</button>'
                : '')
            + (mitBestand && bestandListe.length
                ? '<button type="button" class="btn btn-outline abx-wants-btn" onclick="ArchetypBox.cardmarketWants()" title="'
                    + esc(tx('abx.wantsTitel', null, 'Was im Filter fehlt, minus was lose in deiner Sammlung liegt')) + '">'
                    + esc(tx('abx.wants', { n: bestandListe.length }, 'Cardmarket-Wants ({n})')) + '</button>'
                    + '<button type="button" class="btn btn-outline abx-bild-btn" onclick="ArchetypBox.fehltBild()">'
                    + esc(tx('abx.bildTeilen', null, 'Als Bild teilen')) + '</button>'
                : '')
            + (eine && !spielboxJetzt ? '<button type="button" class="btn btn-outline" onclick="ArchetypBox.loeschen(\'' + esc(eine.id) + '\')">'
                + esc(tx('abx.loeschen', null, 'Box löschen')) + '</button>' : '')
            + '</div><p id="abxFortschritt" class="abx-fortschritt d-none" role="status" aria-live="polite"></p>';
        const suche = eine && !spielboxJetzt
            ? '<div class="abx-suche"><label for="abxSuche">' + esc(tx('abx.sucheLabel', null, 'Karte von Hand hinzufügen'))
                + '</label><input type="text" id="abxSuche" class="input-system" autocomplete="off" placeholder="'
                + esc(tx('abx.suchePlatzhalter', null, 'Name oder Set + Nummer, z. B. TWM 130'))
                + '" oninput="ArchetypBox.suchen(this.value)"><div id="abxTreffer" class="abx-treffer"></div></div>'
            : '';
        const liste = eine && !spielboxJetzt ? zusatzBlock(eine) + listeBlock(eine) : '';
        const summe = '<p class="abx-summe">' + esc(tx('abx.summe', {
            fehlt: r.fehlt.length, original: r.original.length, proxy: r.proxy.length
        }, '{fehlt} fehlen · {original} als Original drin · {proxy} als Proxy drin'))
            + (eintraege.length < gesamt ? ' <span class="abx-gefiltert">' + esc(tx('abx.gefiltert', { n: eintraege.length, g: gesamt },
                '({n} von {g} nach Filter)')) + '</span>' : '') + '</p>';
        // Hausi, 03.10.2026: nicht nur die verschiedenen Karten, auch wie viele Stueck mit Kopien.
        const au = auswahlUmfang(sichtbareKarten);
        const umfangZeile = au.karten
            ? '<p class="abx-umfang">' + esc(tx('abx.auswahlUmfang', { karten: au.karten, stueck: au.stueck },
                '{karten} verschiedene Karten · {stueck} Stück mit Kopien (ohne Basis-Energien)')) + '</p>'
            : '';
        let hauptteil;
        if (alleKarten) {
            hauptteil = '<section class="abx-rubrik abx-rubrik-alle-karten"><div class="abx-rubrik-kopf"><h3>'
                + esc(tx('abx.alleKartenRubrik', null, 'Größte Anzahl je Karte')) + ' <span class="abx-rubrik-zahl">' + groesste.length + '</span></h3></div>'
                + (groesste.length ? '<div class="abx-gitter">' + groesste.map(alleKartenKachel).join('') + '</div>'
                    : '<p class="abx-leer">' + esc(tx('abx.rubrikLeer', null, 'Keine Karten.')) + '</p>')
                + '</section>';
        } else if (zusammen) {
            const gruppen = zusammenfassen(eintraege.concat(spielboxEintraege(eintraege))).map(spielboxZuerst);
            const raus = gruppen.filter(function (g) { return g.offen > 0; });
            const fertig = gruppen.filter(function (g) { return g.offen === 0; });
            const offen = raus.reduce(function (a, g) { return a + g.offen; }, 0);
            hauptteil = '<p class="abx-summe">' + esc(tx('abx.summeZusammen', { n: gruppen.length, offen: offen },
                    '{n} Karten · {offen} Stück noch raussuchen'))
                + (eintraege.length < gesamt ? ' <span class="abx-gefiltert">' + esc(tx('abx.gefiltert', { n: eintraege.length, g: gesamt },
                    '({n} von {g} nach Filter)')) + '</span>' : '') + '</p>'
                + gruppenRubrik('raus', tx('abx.rubrikRaus', null, 'Noch raussuchen'), raus)
                + gruppenRubrik('fertig', tx('abx.rubrikFertig', null, 'Überall drin'), fertig);
        } else {
            spielboxRubrik = !!spielboxJetzt;
            hauptteil = summe + (spielboxJetzt ? printsUmschalter() : '')
                + rubrik('fehlt', tx('abx.rubrikFehlt', null, 'Noch nicht in der Box'), r.fehlt, mitBoxName)
                + rubrik('original', tx('abx.rubrikOriginal', null, 'Schon drin (Original)'), r.original, mitBoxName)
                + rubrik('proxy', tx('abx.rubrikProxy', null, 'Als Proxy drin'), r.proxy, mitBoxName);
            spielboxRubrik = false;
        }
        // N-23 (07.10.2026): eine leere Box zeigte alle Filter und dreimal „Keine Karten.“ —
        // jetzt nur der Weg hinein (Deckliste einfuegen, Karte von Hand).
        const leereBox = !!(eine && !alleKarten && !zusammen && gesamt === 0);
        if (leereBox) {
            hauptteil = '<p class="abx-leer abx-leer-box">' + esc(tx('abx.leereBox', null,
                'Diese Box ist noch leer — Deckliste einfügen oder eine Karte von Hand hinzufügen.')) + '</p>';
        }
        // Eigene Box oben (nicht ans Ende): bei "Alle Boxen" liegen darunter ueber tausend Karten.
        wurzel.innerHTML = kopf + hinweis + aktionen + eigeneBoxBlock() + erg + liste + suche + (alleKarten ? '' : wiederBereich(gewaehlt, mitBoxName))
            + (leereBox ? '' : filterLeiste(kontext, ohneFormate, gewaehlt, mitBoxName && !alleKarten) + umfangZeile) + hauptteil;
    }

    let spielboxRubrik = false;

    /* FE-108 (Hausi 17.12.2026): eingepackte Karten ziehen nie von selbst um —
       ein Hinweis nennt sie, „Umziehen“ nimmt die Prints mit. Nicht eingepackte
       ziehen beim Abgleich automatisch um; die Zahl steht hier. */
    const ZIEL_CHIP = { meta: 'abx.spielboxChip', legal: 'abx.legalChip', rot: 'abx.rotChip' };
    const ZIEL_NAME = { meta: 'Spielbox', legal: 'Legal · nicht im Meta', rot: 'Spielbox Rotiert' };
    function umzugsBand(box, kontext) {
        const liste = umzugsKandidaten(box, kontext).filter(function (u) { return u.ziel; });
        let html = '';
        if (liste.length) {
            // FE-110 (Hausi 17.12.2026): mit Bild, damit man die Karte sofort erkennt.
            const kacheln = liste.slice(0, 12).map(function (u) {
                const r = rec(u.k.set, u.k.number);
                const bild = (r && r.image_url) || u.k.bild || '';
                return '<span class="abx-umzug-karte">' + (bild ? '<img src="' + esc(bild) + '" alt="" loading="lazy" referrerpolicy="no-referrer">' : '')
                    + '<span><b>' + esc(kartenName(u.k)) + '</b> ' + esc(u.k.set + ' ' + u.k.number)
                    + '<br>→ ' + esc(tx(ZIEL_CHIP[u.ziel], null, ZIEL_NAME[u.ziel])) + '</span></span>';
            }).join('') + (liste.length > 12 ? '<span class="abx-umzug-mehr">+' + (liste.length - 12) + '</span>' : '');
            html += '<div class="abx-umzug" role="status"><p class="abx-umzug-text">'
                + esc(liste.length === 1 ? tx('abx.umzugSatz1', null, 'Eine eingepackte Karte gehört jetzt in eine andere Spielbox:')
                    : tx('abx.umzugSatz', { n: liste.length }, '{n} eingepackte Karten gehören jetzt in eine andere Spielbox:')) + ' '
                + '</p><button type="button" class="btn btn-primary abx-umzug-btn" onclick="ArchetypBox.umziehen(\'' + esc(box.id) + '\')">'
                + esc(tx('abx.umzugKnopf', { n: liste.length }, 'Umziehen ({n})')) + '</button>'
                + '<div class="abx-umzug-karten">' + kacheln + '</div></div>';
        }
        if (box.umgezogen && box.umgezogen.n) {
            html += '<p class="abx-umgezogen">' + esc(tx('abx.umgezogen', { n: box.umgezogen.n, datum: datumLesbar(box.umgezogen.am) },
                'Am {datum} automatisch umgezogen: {n} Karten, die noch nicht eingepackt waren.')) + '</p>';
        }
        return html;
    }
    function umziehen(vonId) {
        const von = boxVon(vonId);
        if (!von || !istAutoSpielbox(von)) return;
        const kontext = formatKontext();
        const ziele = { meta: spielboxBereitstellen(), legal: legalBereitstellen(), rot: rotiertBereitstellen() };
        const liste = umzugsKandidaten(von, kontext).filter(function (u) { return u.ziel && ziele[u.ziel] && ziele[u.ziel].id !== von.id; });
        if (!liste.length) return;
        const geaendert = {};
        let rest = (von.karten || []).map(normiert);
        liste.forEach(function (u) {
            const zb = geaendert[u.ziel] || Object.assign({}, ziele[u.ziel], { karten: (ziele[u.ziel].karten || []).map(normiert) });
            const da = zb.karten.find(function (k) { return gleicheKarte(k, u.k); });
            if (da) {
                // Prints zusammenlegen, Status uebernehmen, wenn das Ziel noch „fehlt“
                const drucke = (da.drucke || []).map(function (d) { return Object.assign({}, d); });
                (u.k.drucke || []).forEach(function (d) {
                    const gleich = drucke.find(function (x) { return x.id === d.id; });
                    if (gleich) { gleich.n = nullBis(gleich.n) + nullBis(d.n); gleich.r = nullBis(gleich.r) + nullBis(d.r); }
                    else drucke.push(Object.assign({}, d));
                });
                da.drucke = drucke;
                if ((da.status || 'fehlt') === 'fehlt') da.status = u.k.status;
                if (!da.artwork && u.k.artwork) da.artwork = Object.assign({}, u.k.artwork);
            } else {
                zb.karten.push(Object.assign({}, u.k, { inDaten: true }));
            }
            geaendert[u.ziel] = zb;
            rest = rest.filter(function (k) { return !gleicheKarte(k, u.k); });
        });
        const heute = heuteIso();
        Object.keys(geaendert).forEach(function (z) { schreiben(Object.assign(geaendert[z], { aktualisiert: heute })); });
        schreiben(Object.assign({}, von, { karten: rest, aktualisiert: heute }));
        spielboxMerker = null; legalMerker = null; rotMerker = null;
        zeichnen();
    }

    function boxVon(boxId) {
        if (autoBox && autoBox.id === boxId) return autoBox;
        if (autoBoxRot && autoBoxRot.id === boxId) return autoBoxRot;
        if (autoBoxLegal && autoBoxLegal.id === boxId) return autoBoxLegal;
        return boxen.find(function (b) { return b.id === boxId; }) || null;
    }

    function aendern(boxId, fn) {
        const box = boxVon(boxId);
        if (!box) return;
        const neu = fn(box);
        neu.id = box.id;
        schreiben(neu);
        // FE-96: bei offenem Kartenfenster zeichnet erst das Schliessen die Ansicht neu.
        if (fenster) return;
        zeichnen();
    }

    function status(boxId, id, s) { aendern(boxId, function (b) { return statusSetzen(b, id, s); }); }

    function anzahl(boxId, id, delta) {
        aendern(boxId, function (b) {
            const k = (b.karten || []).find(function (x) { return x.id === id; });
            if (!k) return b;
            return drinSetzen(b, id, drin(k) + delta);
        });
    }

    /** FE-100: −/+ auf einer Print-Kachel aendert nur diesen Print (zuerst Normal, sonst Reverse). */
    function druckAnzahl(boxId, id, druckId, delta) {
        aendern(boxId, function (b) {
            const k = (b.karten || []).find(function (x) { return x.id === id; });
            if (!k) return b;
            const liste = (normiert(k).drucke || []);
            const i = liste.findIndex(function (d) { return d.id === druckId; });
            if (i < 0) return b;
            const d = liste[i];
            const normal = nullBis(d.n) - nullBis(d.r) - variantenSumme(d.v);
            const art = delta < 0 && normal <= 0 && nullBis(d.r) > 0 ? 'r' : 'n';
            return druckeSetzen(b, id, druckVariante(liste, i, art, delta));
        });
    }

    function fuellen(boxId, id) { aendern(boxId, function (b) { return auffuellen(b, id); }); }

    function wieder(boxId, id, ja) {
        aendern(boxId, function (b) { return ja ? wiederAufnehmen(b, id, heuteIso()) : draussenLassen(b, id); });
    }

    function wiederAlle(ja) {
        const eine = aktiveId ? boxVon(aktiveId) : (boxen.length === 1 ? boxen[0] : null);
        (eine ? [eine] : boxen.slice()).forEach(function (b) {
            if (!(b.wieder || []).length) return;
            let neu = b;
            (b.wieder || []).slice().forEach(function (w) {
                neu = ja ? wiederAufnehmen(neu, w.id, heuteIso()) : draussenLassen(neu, w.id);
            });
            neu.id = b.id;
            schreiben(neu);
        });
        zeichnen();
    }

    async function wunsch(knopf, boxId, id) {
        const wunschId = knopf && knopf.getAttribute('data-card-id');
        if (!wunschId) return;
        const box = boxVon(boxId);
        const k = box && (box.karten || []).find(function (x) { return x.id === id; });
        const drauf = window.userWishlist && window.userWishlist.has(wunschId);
        try {
            if (drauf) {
                if (typeof removeFromWishlist === 'function') await removeFromWishlist(wunschId);
            } else if (typeof addToWishlistWithCount === 'function') {
                const soll = k ? gefordertVon(k) : null;
                const fehlt = soll > 0 ? soll - drin(k) : 1;
                await addToWishlistWithCount(wunschId, Math.max(1, fehlt));
            }
        } catch (e) { console.warn('[ArchetypBox] Wunschliste:', e && e.message); }
        const jetzt = !!(window.userWishlist && window.userWishlist.has(wunschId));
        document.querySelectorAll('.wishlist-heart-badge[data-card-id="' + CSS.escape(wunschId) + '"]').forEach(function (b) {
            b.classList.toggle('wishlisted', jetzt);
            b.innerHTML = jetzt ? '&#9829;' : '&#9825;';
        });
    }

    // ── Drucke: welcher Druck wie oft in der Box liegt ──

    function druckeDerKarte(k) {
        const liste = [];
        const gesehen = new Set();
        const dazu = function (set, number, extra) {
            const id = kartenId(set, number);
            if (!id || gesehen.has(id)) return;
            gesehen.add(id);
            liste.push(Object.assign({ id: id, set: String(set).toUpperCase(), number: String(number) }, extra || {}));
        };
        let prints = [];
        if (typeof getInternationalPrintsForCard === 'function') {
            try { prints = getInternationalPrintsForCard(k.set, k.number) || []; } catch (_) { prints = []; }
        }
        dazu(k.set, k.number, { bild: k.bild, rarity: '' });
        prints.forEach(function (p) {
            let bild = p.image_url || '';
            if (typeof getBestCardImage === 'function') {
                try { bild = getBestCardImage(Object.assign({}, p, { set_code: p.set, set_number: p.number, card_name: k.name })) || bild; }
                catch (_) { /* Datenbankbild */ }
            }
            if (kartenId(p.set, p.number) === k.id) {
                const erst = liste[0]; erst.rarity = p.rarity || ''; if (!erst.bild) erst.bild = bild;
                return;
            }
            dazu(p.set, p.number, { bild: bild, rarity: p.rarity || '' });
        });
        // Drucke, die schon in der Box liegen, aber die Datenbank nicht (mehr) kennt.
        k.drucke.forEach(function (d) { dazu(d.set, d.number, { bild: '', rarity: '' }); });
        const n = {};
        k.drucke.forEach(function (d) { n[d.id] = d.n; });
        liste.forEach(function (d) { d.n = n[d.id] || 0; });
        return liste;
    }

    // ── FE-90 (16.12.2026, Hausi): EIN Fenster je Karte ─────────────────
    // Prints der Karte (auch internationale), je Print Normal und ✦ Reverse
    // fuer die SAMMLUNG und fuer die gewaehlte BOX. Oeffnet aus der
    // Zusammen-Ansicht (Kachel) und aus einer einzelnen Box (★). Ersetzt den
    // Druck-Dialog und die Verteilungstabelle — ein Weg, nicht zwei.

    let fenster = null;   // { id: Gruppen-ID, boxId }

    function besitzIn(schluessel) {
        return (window.userCollectionCounts && window.userCollectionCounts.get(schluessel)) || 0;
    }
    /*
     * FE-96 (Hausi 16.12.2026: „nach jeder Eingabe immer etwas gelaggt“):
     * gemessen mit 88 Boxen × 45 Karten 13 s je Box-Klick — fast alles in
     * getInternationalPrintsForCard je Kachel (der Cache dort fasst 500,
     * die Ansicht hat Tausende Kacheln und raeumt ihn jedes Mal leer).
     * Die Drucke einer Karte aendern sich in einer Sitzung nicht: einmal
     * je Karte holen und hier merken (nur Set und Nummer).
     */
    const bestandsDruckeCache = new Map();
    function bestandsDrucke(k) {
        const id = kartenId(k.set, k.number) || k.id;
        if (bestandsDruckeCache.has(id)) return bestandsDruckeCache.get(id);
        let prints = [];
        if (typeof getInternationalPrintsForCard === 'function') {
            try { prints = getInternationalPrintsForCard(k.set, k.number) || []; } catch (_) { prints = []; }
        }
        const kurz = prints.map(function (p) { return { set: p.set, number: p.number }; });
        if (kurz.length) bestandsDruckeCache.set(id, kurz);   // leer = Index noch nicht geladen, spaeter erneut
        return kurz;
    }
    /** FE-93: Bestand der Karte in der Sammlung ueber alle Drucke; null = nicht angemeldet. */
    function sammlungsBestand(k) {
        if (sammlungOhneAnmeldung()) return null;
        const drucke = [{ set: k.set, number: k.number }].concat(bestandsDrucke(k), k.drucke || []);
        // FE-95: gestempelte Prize-Pack-Prints zaehlen mit (eigener Schluessel der Kartendatenbank).
        const stempel = bestandSumme(drucke, function (d) { return prizePackSchluessel(d, k) || ''; },
            function (pk) { return pk ? besitzIn(pk) : 0; });
        return stempel + bestandSumme(drucke, function (d) { return sammlungsSchluessel(d, k); },
            function (sk) {
                const v = window.userCollectionVariantCounts instanceof Map ? window.userCollectionVariantCounts.get(sk) : null;
                return besitzIn(sk) + besitzReverseIn(sk) + variantenSumme(v);
            });
    }
    function sammlungZeile(n) {
        if (n === null || n === undefined) return '';
        return '<div class="abx-sammlung-zeile' + (n > 0 ? ' is-da' : '') + '">'
            + esc(n > 0 ? tx('abx.sammlungZahl', { n: n }, 'Sammlung: {n} Stück') : tx('abx.sammlungKeine', null, 'Sammlung: keine')) + '</div>';
    }
    function besitzReverseIn(schluessel) {
        return (window.userCollectionReverseCounts && window.userCollectionReverseCounts.get(schluessel)) || 0;
    }

    /* FE-91 (Hausi 16.12.2026: „die Spielbox ist die, die ich als erstes
       befüllen möchte“): das Fenster kennt auch die Spielbox hinter „Alle
       Standard-Karten“ (`autoBox`, nie in `boxen`) — und nennt sie zuerst. */
    function fensterBoxen() {
        let sb = null;
        let rot = null;
        let lg = null;
        try { sb = spielboxBereitstellen(); } catch (_) { sb = null; }
        try { lg = legalBereitstellen(); } catch (_) { lg = null; }
        try { rot = rotiertBereitstellen(); } catch (_) { rot = null; }
        return [sb, lg, rot].filter(Boolean).concat(boxen);
    }
    function fensterEintraege() {
        const alle = [];
        fensterBoxen().forEach(function (b) { (b.karten || []).forEach(function (roh) { alle.push({ box: b, k: roh }); }); });
        return alle;
    }
    /**
     * FE-92: die Zusammen-Ansicht zaehlt die Spielbox mit, wie das Kartenfenster.
     * Nur Karten, die schon eine Kachel haben (Filter und Suche gelten weiter).
     */
    function spielboxEintraege(eintraege) {
        const autos = fensterBoxen().filter(istAutoSpielbox);
        if (!autos.length) return [];
        const ids = new Set(eintraege.map(function (e) { return kartenId(e.k.set, e.k.number) || e.k.id; }));
        const aus = [];
        autos.forEach(function (sb) {
            (sb.karten || []).map(normiert)
                .filter(function (k) { return ids.has(kartenId(k.set, k.number) || k.id); })
                .forEach(function (k) { aus.push({ box: sb, k: k, element: elementVon(k) }); });
        });
        return aus;
    }
    function fensterName(b) {
        if (istRotSpielbox(b)) return tx('abx.rotChip', null, 'Spielbox Rotiert');
        if (istLegalSpielbox(b)) return tx('abx.legalChip', null, 'Legal · nicht im Meta');
        return istAutoSpielbox(b) ? tx('abx.spielboxChip', null, 'Spielbox') : nameVon(b);
    }
    function spielboxZuerst(g) {
        const rang = function (box) { return istRotSpielbox(box) ? 1 : (istLegalSpielbox(box) ? 2 : (istAutoSpielbox(box) ? 3 : 0)); };
        if (g) g.teile.sort(function (a, b) { return rang(b.box) - rang(a.box); });
        return g;
    }

    /** Alle Boxen, nicht gefiltert: das Fenster kennt jede Box, in die die Karte gehoert. */
    function gruppeVon(id) {
        return spielboxZuerst(zusammenfassen(fensterEintraege()).find(function (g) { return g.id === id; }) || null);
    }
    function gruppeMitTeil(boxId, kartenIdInBox) {
        return zusammenfassen(fensterEintraege()).find(function (g) {
            return g.teile.some(function (t) { return t.box.id === boxId && t.k.id === kartenIdInBox; });
        }) || null;
    }

    function rec(set, number) {
        return (typeof getCanonicalCardRecord === 'function') ? getCanonicalCardRecord(set, number) : null;
    }
    function reversePreis(r) {
        const n = parseFloat(String((r && r.eur_price_reverse) || '').replace(/[^\d,.-]/g, '').replace(',', '.'));
        return isFinite(n) && n > 0 ? n : null;
    }
    function sammlungsSchluessel(x, k) {
        const r = rec(x.set, x.number);
        return ((r && r.name) || k.name) + '|' + x.set + '|' + x.number;
    }

    function zaehlerHtml(art, i, wert, label, gesperrt, key, plusAus) {
        const sch = key === true || key === 1 ? 'r' : (key === false || key === 0 || key == null ? 'n' : String(key));
        const a = '\'' + art + '\',' + i + ',\'' + esc(sch) + '\'';
        const istReverse = sch !== 'n';
        return '<span class="abx-z' + (istReverse ? ' is-rev' : '') + (gesperrt ? ' is-aus' : '') + '"><i>' + esc(label) + '</i>'
            + '<button type="button" ' + (gesperrt ? 'disabled ' : '') + 'onclick="ArchetypBox._fz(' + a + ',-1)" aria-label="'
            + esc(label + ' ' + tx('abx.zWeniger', null, 'weniger')) + '">−</button>'
            + '<input type="number" class="abx-z-zahl" inputmode="numeric" min="0" max="' + (art === 's' ? 999 : MAX_ANZAHL) + '" value="' + esc(wert) + '"'
            + (gesperrt ? ' disabled' : '') + ' onchange="ArchetypBox._fzSetzen(' + a + ',this.value)" onfocus="this.select()" aria-label="'
            + esc(label + ' ' + tx('abx.zAnzahl', null, 'Anzahl')) + '">'
            + '<button type="button" ' + (gesperrt || plusAus ? 'disabled ' : '') + 'onclick="ArchetypBox._fz(' + a + ',1)" aria-label="'
            + esc(label + ' ' + tx('abx.zMehr', null, 'mehr')) + '">+</button></span>';
    }

    /* FE-94: Variantendaten je Set, erst beim Oeffnen des Fensters geladen. */
    let variantenIndex = null;
    let variantenIndexLaeuft = false;
    const variantenCache = {};
    function variantenVon(set, nummer) {
        const s = String(set || '').toUpperCase();
        if (!variantenIndex) {
            if (!variantenIndexLaeuft) {
                variantenIndexLaeuft = true;
                jsonHolen('kartenvarianten/_index.json').then(function (d) {
                    variantenIndex = (d && d.sets) || {};
                    if (fenster) fensterZeichnen();
                });
            }
            return undefined;
        }
        if (!(s in variantenIndex)) return null;
        if (!(s in variantenCache)) {
            variantenCache[s] = undefined;
            jsonHolen('kartenvarianten/' + s + '.json').then(function (d) {
                variantenCache[s] = d || {};
                if (fenster) fensterZeichnen();
            });
            return undefined;
        }
        const daten = variantenCache[s];
        if (daten === undefined) return undefined;
        return daten[String(nummer || '').replace(/^0+(?=\w)/, '').toUpperCase()] || null;
    }
    /** Die Zeile einer Fassung; ohne Schlüssel oder mit 'n' die Grundfassung. 30th Celebration: jeder Druck trägt den Stempel, die einzige Fassung ist die Grundfassung. */
    function fassungVon(set, number, key) {
        const d = variantenVon(set, number) || [], grund = !key || key === 'n';
        return d.find(function (x) { return grund ? x[0] === 'normal' || x[0] === 'holo' : x[0] === key; }) || (grund && d.length === 1 ? d[0] : null);
    }
    /** Alle Fassungen dieser Sets holen; true, wenn etwas Neues dazukam. Die Tauschliste zeichnet danach EINMAL neu. */
    async function variantenLaden(sets) {
        let neu = false;
        if (!variantenIndex) { variantenIndexLaeuft = true; variantenIndex = ((await jsonHolen('kartenvarianten/_index.json')) || {}).sets || {}; neu = true; }
        await Promise.all(Array.from(new Set(sets)).filter(function (s) { return s in variantenIndex && variantenCache[s] === undefined; }).map(async function (s) {
            variantenCache[s] = (await jsonHolen('kartenvarianten/' + s + '.json')) || {}; neu = true;
        }));
        return neu;
    }
    /*
     * FE-95 (Hausi 16.12.2026, DRI 20 mit Play!-Stempel): der Play! Pokémon
     * Stempel ist in der Kartendatenbank eine EIGENE Karte (Prize-Pack-Kachel)
     * mit dem Schluessel „Name|PPS<Serie><SET>|<Nr>“ in collectionCounts
     * (js/app-cards-db.js). Das Fenster liest und schreibt genau dort — sonst
     * zaehlt dieselbe Karte an zwei Stellen verschieden.
     */
    const PLAY_STEMPEL = 'stempel-play-pokemon';
    function prizePackSchluessel(x, k) {
        const idx = window.prizePackImagesIndex;
        if (!idx || !x) return null;
        const s = String(x.set || '').toUpperCase();
        const n = String(x.number || '').replace(/^0+/, '') || '0';
        const e = idx[s + '-' + n];
        if (!e || !e.series) return null;
        const r = rec(x.set, x.number);
        return ((r && r.name) || (k && k.name) || '') + '|PPS' + e.series + s + '|' + x.number;
    }
    function alterPlayStempel(sk) {
        return typeof window.sammlungVarianteVon === 'function' ? window.sammlungVarianteVon(sk, PLAY_STEMPEL) : 0;
    }
    /** Bestand, den das Fenster seit FE-94 unter der Variante abgelegt hat, an den Platz der Kartendatenbank. */
    const playUmgezogen = new Set();
    function playStempelUmziehen(x, sk) {
        const alt = alterPlayStempel(sk);
        const pk = x.pk;
        if (!alt || !pk || playUmgezogen.has(sk) || typeof window.sammlungZahlSetzen !== 'function'
            || typeof window.sammlungVarianteSetzen !== 'function') return;
        playUmgezogen.add(sk);
        window.sammlungZahlSetzen(pk, besitzIn(pk) + alt, 'normal');
        window.sammlungVarianteSetzen(sk, PLAY_STEMPEL, 0);
    }
    function sammlungWert(sk, key, x) {
        if (key === PLAY_STEMPEL && x && x.pk) return besitzIn(x.pk) + alterPlayStempel(sk);
        if (key === 'n') return besitzIn(sk);
        if (key === 'r') return besitzReverseIn(sk);
        return typeof window.sammlungVarianteVon === 'function' ? window.sammlungVarianteVon(sk, key) : 0;
    }
    function boxWert(x, key) {
        if (key === 'r') return nullBis(x.r);
        if (key === 'n') return Math.max(0, x.n - nullBis(x.r) - variantenSumme(x.v));
        return nullBis(x.v && x.v[key]);
    }
    /**
     * FE-114 (Hausi 18.12.2026, Skarabaks TEF 24 „6 in der Box, obwohl ich nur
     * 4 drin habe“): Bestand unter einem Variantenschluessel, den die Daten nicht
     * mehr fuehren (z. B. „holo-cosmos-stempel-player-rewards-program“ vor der
     * Umbenennung in FE-107), zaehlte mit, hatte aber keine Zeile. Er bekommt eine
     * eigene Zeile — nur „−“, nichts wird von selbst umgebucht oder geloescht.
     */
    function verwaisteZeilen(zeilen, x, sk, deutsch) {
        const bekannt = new Set(zeilen.map(function (z) { return z.key; }));
        bekannt.add('n'); bekannt.add('r');
        const dazu = [];
        const box = (x && x.v) || {};
        Object.keys(box).forEach(function (k) { if (nullBis(box[k]) > 0 && !bekannt.has(k)) dazu.push(k); });
        const m = (window.userCollectionVariantCounts instanceof Map && window.userCollectionVariantCounts.get(sk)) || {};
        Object.keys(m).forEach(function (k) {
            if (nullBis(m[k]) > 0 && !bekannt.has(k) && dazu.indexOf(k) < 0) dazu.push(k);
        });
        dazu.forEach(function (k) {
            zeilen.push({ key: k, schluessel: k, preis: null, gesperrt: false, verwaist: true,
                name: variantenName(k, deutsch) + ' ' + (deutsch ? '(alt)' : '(old)') });
        });
        return zeilen;
    }
    /**
     * FE-115 (Hausi 18.12.2026): liegt eine Karte in derselben Prize-Pack-Serie
     * normal UND als Folie, weiss niemand, welche der beiden das Cardmarket-
     * Produkt unserer Play!-Zeile ist. Beide Arten haben ihre eigene Zeile; die
     * unklare Zeile erscheint nur, solange dort noch Bestand liegt — mit Hinweis
     * und nur „−“, damit er auf die richtige Zeile umgebucht werden kann.
     */
    function unklareAusblenden(zeilen, x, sk) {
        for (let j = zeilen.length - 1; j >= 0; j--) {
            const z = zeilen[j];
            if (!z.unklar) continue;
            if (!(sammlungWert(sk, z.key, x) > 0 || boxWert(x, z.key) > 0)) zeilen.splice(j, 1);
        }
        return zeilen;
    }
    /**
     * FE-122: die Ersatzzeile „Normal“ einer Karte ohne Grundfassung erscheint nur,
     * solange in Sammlung oder Box noch Bestand darauf liegt — als alte Zeile mit
     * Hinweis und nur „−“, damit er auf die echte Fassung umgebucht werden kann.
     */
    function ersatzAusblenden(zeilen, x, sk, deutsch) {
        for (let j = zeilen.length - 1; j >= 0; j--) {
            const z = zeilen[j];
            if (!z.ersatz) continue;
            if (!(sammlungWert(sk, z.key, x) > 0 || boxWert(x, z.key) > 0)) zeilen.splice(j, 1);
            else z.name = z.name + ' ' + (deutsch ? '(alt)' : '(old)');
        }
        return zeilen;
    }
    /** Gibt es nur EINE Fassung, ist der allgemeine Trendpreis der Karte ihr Preis (Shiny Vault aus Hidden Fates, 28.12.2026). */
    function einzigerPreis(zeilen, daten, p) {
        if (daten.length !== 1 || !p) return;
        const einzige = zeilen.find(function (z) { return z.key === 'n' && !z.ersatz; });
        if (einzige && einzige.preis == null) einzige.preis = p.trend;
    }
    /** UI-184: eine gestempelte Fassung zeigt ihr eigenes Bild; Tippen zeigt es groß. */
    function stempelKnopf(x, i, z) {
        const K = window.KartenStempel;
        if (!K || !K.art(z.schluessel)) return '';
        const f = K.fassung(x.set, x.number, z.schluessel, x.bild, rec(x.set, x.number), seiteDeutsch() ? 'de' : 'en');
        return '<button type="button" class="abx-vt-bild" aria-label="' + esc(tx('abx.fassungGross', { name: z.name }, '{name} groß zeigen')) + '" onclick="ArchetypBox._fGross(' + i + ',\'' + esc(z.schluessel) + '\')">'
            + K.html(f, '', 'loading="lazy" referrerpolicy="no-referrer"') + '</button>';
    }
    function fassungGross(i, schluessel) {
        const x = fenster && fenster.liste && fenster.liste[i];
        const K = window.KartenStempel;
        if (!x || !K) return;
        K.gross(K.fassung(x.set, x.number, schluessel, x.bild, rec(x.set, x.number), seiteDeutsch() ? 'de' : 'en'), x.set + ' ' + x.number + ' · ' + variantenName(schluessel, seiteDeutsch()));
    }
    function variantenTabelle(x, i, sk, revOk, p, rp, nurSammlung) {
        const daten = variantenVon(x.set, x.number);
        playStempelUmziehen(x, sk);
        const deutsch = seiteDeutsch();
        const altR = Math.max(besitzReverseIn(sk), nullBis(x.r));
        const zeilen = variantenZeilen(daten, revOk, { r: altR }, deutsch);
        if (!daten) {
            zeilen.forEach(function (z) { z.preis = z.key === 'n' ? (p ? p.trend : null) : rp; });
        } else {
            einzigerPreis(zeilen, daten, p);
        }
        verwaisteZeilen(zeilen, x, sk, deutsch);
        unklareAusblenden(zeilen, x, sk);
        ersatzAusblenden(zeilen, x, sk, deutsch);
        const kopf = '<span class="abx-vt-k">' + esc(tx('abx.variante', null, 'Variante')) + '</span><span class="abx-vt-k">'
            + esc(tx('abx.fensterSammlung', null, 'Sammlung')) + '</span>'
            + (nurSammlung ? '<span class="abx-vt-k">' + esc(fenster && fenster.boxTeile && fenster.boxTeile.length ? tx('abx.tauschBoxSpalte', null, 'Tausch · Box') : tx('abx.tauschSpalte', null, 'Tausch')) + '</span>'
                : '<span class="abx-vt-k">' + esc(tx('abx.fensterBoxZeile', null, 'In der Box')) + '</span>');
        return '<div class="abx-vt' + (nurSammlung ? ' is-sammlung' : '') + '">' + kopf + zeilen.map(function (z) {
            const sw = sammlungWert(sk, z.key, x);
            const bw = boxWert(x, z.key);
            const unter = z.ersatz ? tx('abx.ersatzHinweis', null, 'diese Fassung gibt es nicht — bitte umbuchen')
                : z.verwaist ? tx('abx.verwaistHinweis', null, 'alter Eintrag — bitte prüfen, ob doppelt')
                : z.unklar ? tx('abx.unklarHinweis', null, 'Folie unbekannt — bitte auf Normal oder Holo umbuchen')
                : z.ohneMuster ? tx('abx.ohneMusterHinweis', null, 'bitte einem Muster zuordnen')
                : (z.preis != null ? euro(z.preis) : tx('abx.preisKein', null, 'kein Preis'));
            const alt = z.ohneMuster || z.verwaist || z.unklar || z.ersatz;
            // DA-113: der Preis führt zu dem Produkt, von dem er stammt
            const link = !alt && z.preis != null && z.cm && window.KartenStempel
                ? window.KartenStempel.produktLink(z.cm, deutsch ? 'de' : 'en', z.key === 'r') : '';
            const preisHtml = link ? '<a class="abx-vt-preis" href="' + esc(link) + '" target="_blank" rel="noopener noreferrer" title="'
                + esc(tx('abx.fassungCardmarket', null, 'Diese Fassung auf Cardmarket')) + '">' + esc(unter) + ' ↗</a>' : esc(unter);
            return '<span class="abx-vt-name' + (alt ? ' is-alt' : '') + '">' + stempelKnopf(x, i, z) + '<span>' + esc(z.name) + '<small>' + preisHtml + '</small></span></span>'
                + zaehlerHtml('s', i, sw, z.name, (z.gesperrt || z.verwaist || z.unklar || z.ersatz) && !sw, z.key, alt)
                + (nurSammlung ? tauschZeile(tauschId(sk, z.key), i, z.name, z.gesperrt || z.verwaist || z.unklar || z.ersatz, alt ? '' : boxKnopf(i, z))
                    : zaehlerHtml('b', i, bw, z.name, (z.gesperrt || z.verwaist || z.unklar || z.ersatz) && !bw, z.key, alt));
        }).join('') + '</div>';
    }

    /** Die Prints der Karte in der gewaehlten Box: [{id,set,number,bild,rarity,n,r,v}]. */
    function fensterListe(k) {
        const liste = druckeDerKarte(k);
        const r = {};
        const v = {};
        (k.drucke || []).forEach(function (d) { r[d.id] = d.r || 0; if (d.v) v[d.id] = d.v; });
        liste.forEach(function (x) {
            x.r = Math.min(x.n, r[x.id] || 0);
            if (v[x.id]) x.v = Object.assign({}, v[x.id]);
        });
        return liste;
    }

    function fensterZeichnen() {
        const d = el('abxVertDialog');
        if (!d || !fenster) return;
        if (fenster.modus === 'sammlung') { sammlungFensterZeichnen(d); return; }
        if (fenster.modus === 'deck') { deckFensterZeichnen(d); return; }
        const g = gruppeVon(fenster.id);
        if (!g) { fensterSchliessen(); return; }
        let t = g.teile.find(function (x) { return x.box.id === fenster.boxId; });
        if (!t) { t = g.teile.find(function (x) { return x.offen > 0; }) || g.teile[0]; fenster.boxId = t.box.id; }
        const k = normiert(t.k);
        const liste = fensterListe(k);
        fenster.liste = liste;
        fenster.kartenId = t.k.id;
        const artId = t.k.artwork && t.k.artwork.id ? t.k.artwork.id : null;
        const boxDrin = liste.reduce(function (a, x) { return a + x.n; }, 0);
        const boxOffen = Math.max(0, t.soll - boxDrin);
        // FE-93: Wunschliste je Print in der Menge, die die gewaehlte Box braucht (hoechstens 4).
        const wunschMenge = Math.min(4, Math.max(1, t.soll || 1));
        fenster.wunschMenge = wunschMenge;
        const wahl = g.teile.length > 1
            ? '<label class="abx-fenster-boxwahl">' + esc(tx('abx.fensterBox', null, 'Box')) + ' <select onchange="ArchetypBox._fBox(this.value)">'
                + g.teile.map(function (x) {
                    return '<option value="' + esc(x.box.id) + '"' + (x.box.id === fenster.boxId ? ' selected' : '') + '>'
                        + esc(fensterName(x.box) + ' · ' + x.drin + '/' + (x.soll > 0 ? x.soll : '–')) + '</option>';
                }).join('') + '</select></label>'
            : '';
        const summe = '<div class="abx-fenster-summe"><span>' + esc(tx('abx.fensterInBox', { box: fensterName(t.box), n: boxDrin, soll: t.soll > 0 ? t.soll : '–' },
                'In „{box}“: {n} von {soll}')) + '</span><span class="' + (boxOffen ? 'is-offen' : 'is-ok') + '">'
            + esc(boxOffen ? tx('abx.fensterOffen', { n: boxOffen }, '{n} offen') : tx('abx.fensterKomplett', null, 'komplett ✓')) + '</span></div>';
        const drucke = liste.map(function (x, i) {
            const r = rec(x.set, x.number);
            const p = preisVon(r);
            const rp = reversePreis(r);
            const revOk = reverseMoeglich(x.rarity || (r && r.rarity), rp);
            const sk = sammlungsSchluessel(x, k);
            const istArt = artId === x.id;
            x.sk = sk;
            x.pk = prizePackSchluessel(x, k);
            return '<div class="abx-fenster-druck' + (x.n > 0 ? ' is-drin' : '') + '">'
                + (x.bild ? '<img src="' + esc(x.bild) + '" alt="" loading="lazy" referrerpolicy="no-referrer">' : '<div class="abx-dialog-ohne"></div>')
                + '<div class="abx-fenster-text"><div class="abx-fenster-kopf"><strong>' + esc(x.set + ' ' + x.number) + '</strong>'
                + (x.rarity ? '<span>' + esc(x.rarity) + '</span>' : '') + '</div>'
                + '<div class="abx-fenster-knoepfe"><button type="button" class="abx-artwork-btn' + (istArt ? ' is-an' : '') + '" aria-pressed="' + (istArt ? 'true' : 'false')
                + '" onclick="ArchetypBox._artwork(' + i + ')">'
                + esc(istArt ? tx('abx.artworkGewaehlt', null, '✓ Artwork') : tx('abx.artworkFestlegen', null, 'Artwork wählen')) + '</button>'
                + wunschKnopf(sk, wunschMenge, i) + '</div></div>'
                + variantenTabelle(x, i, sk, revOk, p, rp)
                + '</div>';
        }).join('');
        const restAlle = g.offen - boxOffen;
        d.querySelector('.abx-dialog-inhalt').innerHTML =
            '<h3 id="abxVertTitel">' + esc(kartenName(g.k)) + ' <span class="abx-vert-druck">' + esc(g.k.set + ' ' + g.k.number) + '</span></h3>'
            + '<p class="abx-dialog-zeile">' + esc(tx('abx.verteilungZeile', { n: g.teile.length, soll: g.soll, drin: g.drin, offen: g.offen },
                'Gehört in {n} Boxen, zusammen {soll} Stück · {drin} drin · {offen} offen')) + '</p>'
            + wahl + summe
            + '<div class="abx-fenster-liste">' + drucke + '</div>'
            + (sammlungOhneAnmeldung() ? '<p class="abx-fenster-hinweis">' + esc(tx('abx.fensterAnmelden', null, 'Für die Sammlung anmelden.')) + '</p>' : '')
            + '<div class="abx-dialog-fuss">'
            + '<button type="button" class="btn btn-outline" onclick="ArchetypBox.verteilungSchliessen()">'
            + esc(tx('abx.schliessen', null, 'Schließen')) + '</button>'
            + (boxOffen > 0 ? '<button type="button" class="btn btn-primary" onclick="ArchetypBox.reinlegen(\'' + esc(t.box.id) + '\',\'' + esc(t.k.id) + '\')">'
                + esc(tx('abx.restNormal', { n: boxOffen }, 'Rest als Normal reinlegen ({n})')) + '</button>' : '')
            + (restAlle > 0 ? '<button type="button" class="btn btn-outline" onclick="ArchetypBox.alleReinlegen()">'
                + esc(tx('abx.alleReingelegt', { n: g.offen }, 'Alle reingelegt ({n})')) + '</button>' : '')
            + '</div>';
    }

    function wunschKnopf(sk, menge, i, ohneZahl) {
        const drauf = !!(window.userWishlist && window.userWishlist.has(sk));
        const n = drauf ? ((window.userWishlistCounts && window.userWishlistCounts.get(sk)) || menge) : menge;
        const text = ohneZahl
            ? (drauf ? tx('abx.wunschDraufKurz', null, 'auf der Wunschliste') : tx('abx.wunschKurz', null, 'Wunschliste'))
            : (drauf ? tx('abx.wunschDrauf', { n: n }, 'auf der Wunschliste ×{n}') : tx('abx.wunschFenster', { n: n }, 'Wunschliste ×{n}'));
        return '<button type="button" class="abx-artwork-btn abx-wunsch-btn' + (drauf ? ' is-an' : '') + '" aria-pressed="' + (drauf ? 'true' : 'false')
            + '" onclick="ArchetypBox._fWunsch(' + i + ')">' + (drauf ? '&#9829; ' : '&#9825; ') + esc(text) + '</button>';
    }
    async function fensterWunsch(i) {
        if (!fenster || !fenster.liste || !fenster.liste[i]) return;
        const sk = fenster.liste[i].sk;
        if (!sk) return;
        const drauf = !!(window.userWishlist && window.userWishlist.has(sk));
        try {
            if (drauf) { if (typeof removeFromWishlist === 'function') await removeFromWishlist(sk); }
            else if (typeof addToWishlistWithCount === 'function') await addToWishlistWithCount(sk, fenster.wunschMenge || 1);
        } catch (e) { console.warn('[ArchetypBox] Wunschliste:', e && e.message); }
        fensterZeichnen();
    }

    /*
     * FE-103 (Hausi 17.12.2026): Tauschliste je Print UND je Variante
     * („in meiner Tauschliste ist der Reverse-Pokéball, nicht der Meisterball“).
     * Normal/Holo = der bisherige Schluessel Name|SET|Nr; jede andere Variante
     * haengt ihren Schluessel an: Name|SET|Nr|reverse, …|reverse-masterball.
     * Leser, die nur die ersten drei Teile lesen, bleiben heil.
     */
    function tauschId(sk, key) {
        if (!sk) return '';
        if (key === 'n' || key == null) return sk;
        return sk + '|' + (key === 'r' ? 'reverse' : String(key));
    }
    /*
     * FE-120 (Hausi 18.12.2026, „Team Rockets Lavados-ex DRI 31 laesst sich nicht
     * auf die Tauschliste setzen“): der Browser entschluesselt &#39; im Attribut
     * zurueck zu ' und beendete damit die JS-Zeichenkette — jeder Name mit
     * Apostroph warf einen Syntaxfehler. Das Argument geht deshalb als
     * JSON-Zeichenkette in doppelten Anfuehrungszeichen hinein.
     */
    function jsArg(s) { return esc(JSON.stringify(String(s == null ? '' : s))); }
    function tauschZeile(id, i, label, gesperrt, dazu) {
        const n = (window.userTradelist && window.userTradelist.has(id))
            ? ((window.userTradelistCounts && window.userTradelistCounts.get(id)) || 1) : 0;
        const titel = n ? tx('abx.tauschAn', { n: n }, '{n}× auf der Tauschliste — tippen nimmt eine weg')
            : tx('abx.tauschAus', null, 'Auf die Tauschliste');
        return '<span class="abx-tausch-zelle"><button type="button" class="abx-tausch-z' + (n ? ' is-an' : '') + '"' + (gesperrt || !id ? ' disabled' : '')
            + ' aria-pressed="' + (n ? 'true' : 'false') + '" title="' + esc(titel) + '" aria-label="' + esc(label + ': ' + titel) + '"'
            + ' onclick="ArchetypBox._fTausch(' + jsArg(id) + ')">&#8644;' + (n ? ' ' + esc(n) : '') + '</button>'
            + (n ? '<button type="button" class="abx-tausch-plus" aria-label="' + esc(label + ': ' + tx('abx.tauschMehr', null, 'eine mehr tauschen')) + '"'
                + ' onclick="ArchetypBox._fTauschPlus(' + jsArg(id) + ')">+</button>' : '') + (dazu || '') + '</span>';
    }
    async function fensterTausch(id) {
        if (!id) return;
        try {
            if (window.userTradelist && window.userTradelist.has(id)) {
                if (typeof window.removeFromTradelist === 'function') await window.removeFromTradelist(id);
            } else if (typeof window.addToTradelist === 'function') await window.addToTradelist(id);
        } catch (e) { console.warn('[ArchetypBox] Tauschliste:', e && e.message); }
        fensterZeichnen();
    }
    async function fensterTauschPlus(id) {
        if (!id) return;
        try { if (typeof window.addToTradelist === 'function') await window.addToTradelist(id); }
        catch (e) { console.warn('[ArchetypBox] Tauschliste:', e && e.message); }
        fensterZeichnen();
    }

    /*
     * FE-117 (Hausi 18.12.2026, Forstellka-ex PAF 2: auf der Tauschliste, dann in
     * die Spielbox gepackt): „wenn ich sie in die Box packe, muss sie aus der
     * Tauschliste rausfliegen — keine manuelle Arbeit“. Je Druck und Fassung
     * gilt: tauschbar ist hoechstens, was in der Sammlung liegt minus was in
     * irgendeiner Box steckt. Nur Eintraege mit eingepackten Karten werden
     * angefasst; die Tauschliste wird nur gesenkt, nie erhoeht.
     */
    function tauschKappen(tausch, gepackt, besitz) {
        const aus = [];
        tausch.forEach(function (n, id) {
            const p = gepackt.get(id) || 0;
            if (!(p > 0)) return;
            const frei = Math.max(0, (Number(besitz(id)) || 0) - p);
            if (n > frei) aus.push({ id: id, neu: frei });
        });
        return aus;
    }
    function gepacktJeTausch(alleBoxen) {
        const m = new Map();
        const dazu = function (id, n) { if (id && n > 0) m.set(id, (m.get(id) || 0) + n); };
        (alleBoxen || []).forEach(function (b) {
            ((b && b.karten) || []).forEach(function (roh) {
                const k = normiert(roh);
                // Ein Proxy ist nicht die echte Karte: er nimmt nichts von der Tauschliste (FE-135).
                if (k.status === 'proxy') return;
                (k.drucke || []).forEach(function (d) {
                    const sk = sammlungsSchluessel(d, k);
                    const r = nullBis(d.r);
                    const vs = variantenSumme(d.v);
                    dazu(tauschId(sk, 'n'), Math.max(0, nullBis(d.n) - r - vs));
                    dazu(tauschId(sk, 'r'), r);
                    if (d.v) Object.keys(d.v).forEach(function (key) { dazu(tauschId(sk, key), nullBis(d.v[key])); });
                });
            });
        });
        return m;
    }
    function besitzVonTausch(id) {
        const teile = String(id || '').split('|');
        const sk = teile.slice(0, 3).join('|');
        const key = teile[3];
        // Der Play!-Stempel liegt unter dem Schlüssel der Kartendatenbank (FE-95), nicht bei den Fassungen
        if (key === PLAY_STEMPEL) { const o = bestandOrt(id); return (o.art === 'normal' ? besitzIn(o.id) : 0) + alterPlayStempel(sk); }
        if (!key) return besitzIn(sk);
        if (key === 'reverse') return besitzReverseIn(sk);
        return typeof window.sammlungVarianteVon === 'function' ? window.sammlungVarianteVon(sk, key) : 0;
    }
    /** Wo der Bestand dieser Kennung liegt: {art: 'normal'|'reverse'|'variante', id, key} (js/tausch.js). */
    function bestandOrt(id) {
        const t = String(id || '').split('|'), sk = t.slice(0, 3).join('|'), key = t[3];
        if (!key) return { art: 'normal', id: sk, key: '' };
        if (key === 'reverse') return { art: 'reverse', id: sk, key: '' };
        const pk = key === PLAY_STEMPEL && !alterPlayStempel(sk) ? prizePackSchluessel({ set: t[1], number: t[2] }, { name: t[0] }) : null;
        return pk ? { art: 'normal', id: pk, key: '' } : { art: 'variante', id: sk, key: key };
    }
    /** Die Boxen, in denen genau diese Fassung als echte Karte steckt: [{boxId, name, kartenId, druckId, key, n}], Spielboxen zuletzt. */
    function boxStellen(id) {
        const t = String(id || '').split('|'), pps = /^PPS\d+([A-Z0-9]+)$/i.exec(t[1] || '');
        const ziel = pps ? [t[0], pps[1].toUpperCase(), t[2], PLAY_STEMPEL].join('|') : id, aus = [];
        boxen.concat([autoBox, autoBoxLegal, autoBoxRot].filter(Boolean)).forEach(function (b) {
            (b.karten || []).forEach(function (roh) {
                const k = normiert(roh);
                if (k.status === 'proxy') return;
                (k.drucke || []).forEach(function (d) {
                    const sk = sammlungsSchluessel(d, k);
                    const nimm = function (key, n) { if (n > 0 && tauschId(sk, key) === ziel) aus.push({ boxId: b.id, name: fensterName(b), kartenId: roh.id, druckId: d.id, key: key, n: n }); };
                    nimm('n', Math.max(0, nullBis(d.n) - nullBis(d.r) - variantenSumme(d.v))); nimm('r', nullBis(d.r));
                    if (d.v) Object.keys(d.v).forEach(function (key) { nimm(key, nullBis(d.v[key])); });
                });
            });
        });
        return aus;
    }
    /**
     * Die Boxen, wie sie nach dem Leeren (richtung -1) oder Zurücklegen (1) der Stellen aussehen: [{box, ref, daten}]. Geschrieben
     * wird nichts; js/tausch.js legt ref und daten in denselben Schreibvorgang wie die Sammlung und ruft danach boxenUebernehmen.
     */
    function boxenBerechnen(stellen, richtung) {
        const neu = new Map(), col = sammlung();
        stellen.forEach(function (s) {
            const box = neu.get(s.boxId) || boxVon(s.boxId), roh = box && (box.karten || []).find(function (k) { return k.id === s.kartenId; });
            if (!roh) return;
            const liste = fensterListe(normiert(roh)), j = liste.findIndex(function (x) { return x.id === s.druckId; });
            if (j < 0) return;
            const b = druckeSetzen(box, s.kartenId, druckVariante(liste, j, s.key, richtung * s.n)); b.id = box.id; neu.set(s.boxId, b);
        });
        return Array.from(neu.values()).map(function (b) { const daten = JSON.parse(JSON.stringify(b)); delete daten.id; return { box: b, ref: col.doc(b.id), daten: daten }; });
    }
    function boxenUebernehmen(liste) {
        liste.forEach(function (x) {
            const b = x.box;
            if (istRotSpielbox(b)) autoBoxRot = b; else if (istLegalSpielbox(b)) autoBoxLegal = b; else if (istAutoSpielbox(b)) autoBox = b;
            else boxen = boxen.map(function (y) { return y.id === b.id ? b : y; });
        });
        boxenStand++;
        spiegelSchreiben();
    }
    /** Auswahl der Fassungen eines Prints für js/tausch.js: [{key, name}], Grundfassung zuerst. */
    function fassungsWahl(id) {
        const t = String(id || '').split('|'), r = rec(t[1], t[2]), daten = variantenVon(t[1], t[2]);
        return variantenZeilen(daten, reverseMoeglich(r && r.rarity, reversePreis(r)), null, seiteDeutsch()).filter(function (z) { return !z.ersatz && !z.unklar && !z.ohneMuster; });
    }
    let tauschTakt = null;
    let tauschLaeuft = false;
    let tauschPause = false;
    function tauschNachPackenPlanen() {
        clearTimeout(tauschTakt);
        tauschTakt = setTimeout(tauschNachPacken, 1500);
    }
    async function tauschNachPacken() {
        // Waehrend „In Sammlung aufnehmen“ laeuft, fehlen die neuen Karten noch in der Sammlung.
        if (tauschPause) { tauschNachPackenPlanen(); return; }
        if (tauschLaeuft || sammlungOhneAnmeldung() || typeof window.tauschlisteSetzen !== 'function') return;
        // Ohne geladene Sammlung wuerde alles als „nicht frei“ gelten — dann nichts tun.
        if (!(window.userCollectionCounts instanceof Map) || !window.userCollectionCounts.size) return;
        if (!(window.userTradelist instanceof Set) || !window.userTradelist.size || !geladenFuer) return;
        const tausch = new Map();
        window.userTradelist.forEach(function (id) {
            tausch.set(id, (window.userTradelistCounts && window.userTradelistCounts.get(id)) || 1);
        });
        const alle = boxen.concat([autoBox, autoBoxLegal, autoBoxRot].filter(Boolean));
        const liste = tauschKappen(tausch, gepacktJeTausch(alle), besitzVonTausch);
        if (!liste.length) return;
        tauschLaeuft = true;
        let raus = 0;
        try {
            for (const x of liste) {
                if (await window.tauschlisteSetzen(x.id, x.neu)) raus++;
            }
        } catch (e) { console.warn('[ArchetypBox] Tauschliste nach dem Packen:', e && e.message); }
        tauschLaeuft = false;
        if (raus) {
            toast(raus === 1 ? tx('abx.tauschRaus1', null, 'Eine Karte liegt jetzt in einer Box und ist von der Tauschliste genommen.')
                : tx('abx.tauschRaus', { n: raus }, '{n} Karten liegen jetzt in einer Box und sind von der Tauschliste genommen.'), 'info');
            if (typeof window.updateTradelistUI === 'function') { try { window.updateTradelistUI(); } catch (_) { /* egal */ } }
        }
    }

    function sammlungOhneAnmeldung() {
        try { return !(window.auth && window.auth.currentUser); } catch (_) { return true; }
    }

    /** Zaehler im Fenster: art 's' = Sammlung, 'b' = Box; rev 1 = ✦ Reverse. */
    function zaehlerSchluessel(rev) {
        return rev === 1 || rev === true || rev === '1' ? 'r' : (rev === 0 || rev === false || rev === '0' || rev == null ? 'n' : String(rev));
    }
    /** Zaehler im Fenster: art 's' = Sammlung, 'b' = Box; key 'n' Grundfassung, 'r' Reverse, sonst Variante (FE-94). */
    function fensterZaehler(art, i, rev, delta) {
        if (!fenster || !fenster.liste || !fenster.liste[i]) return;
        const key = zaehlerSchluessel(rev);
        const x = fenster.liste[i];
        const jetzt = art === 's' ? sammlungWert(x.sk || '', key, x) : boxWert(x, key);
        fensterZahlSetzen(art, i, key, jetzt + delta);
    }

    /** FE-91/FE-94: Zahl direkt eintragen (Eingabefeld im Zaehler). */
    function fensterZahlSetzen(art, i, rev, wert) {
        if (!fenster || !fenster.liste || !fenster.liste[i]) return;
        const key = zaehlerSchluessel(rev);
        const ziel = Math.max(0, Math.floor(Number(String(wert).replace(',', '.'))) || 0);
        const x = fenster.liste[i];
        if (art === 's') {
            const sk = x.sk;
            if (!sk) return;
            if (key === PLAY_STEMPEL && x.pk) {
                if (typeof window.sammlungZahlSetzen !== 'function') return;
                window.sammlungZahlSetzen(x.pk, ziel, 'normal');
                if (alterPlayStempel(sk) && typeof window.sammlungVarianteSetzen === 'function') window.sammlungVarianteSetzen(sk, PLAY_STEMPEL, 0);
            } else if (key === 'n' || key === 'r') {
                if (typeof window.sammlungZahlSetzen !== 'function') return;
                window.sammlungZahlSetzen(sk, ziel, key === 'r' ? 'reverse' : 'normal');
            } else {
                if (typeof window.sammlungVarianteSetzen !== 'function') return;
                window.sammlungVarianteSetzen(sk, key, ziel);
            }
            fensterZeichnen();
            return;
        }
        const neu = druckVariante(fenster.liste, i, key, ziel - boxWert(x, key));
        aendern(fenster.boxId, function (b) { return druckeSetzen(b, fenster.kartenId, neu); });
        fensterZeichnen();
    }

    function fensterBoxWaehlen(boxId) {
        if (!fenster) return;
        fenster.boxId = boxId;
        fensterZeichnen();
    }

    /** FE-64: Artwork am Print merken bzw. wieder abwaehlen — sofort, die Karte zaehlt dadurch nicht als vorhanden. */
    function artworkWaehlen(i) {
        if (!fenster || !fenster.liste || !fenster.liste[i]) return;
        const x = fenster.liste[i];
        const box = boxVon(fenster.boxId);
        const roh = box && (box.karten || []).find(function (y) { return y.id === fenster.kartenId; });
        const schonGewaehlt = !!(roh && roh.artwork && roh.artwork.id === x.id);
        aendern(fenster.boxId, function (b) { return artworkSetzen(b, fenster.kartenId, schonGewaehlt ? null : x); });
        fensterZeichnen();
    }

    function verteilungOeffnen(id, boxId) {
        fenster = { id: id, boxId: boxId || null };
        const d = dialogHolen();
        d.classList.remove('is-sammlung');
        d.style.zIndex = '';
        d.classList.remove('d-none');
        fensterZeichnen();
    }
    function dialogHolen() {
        let d = el('abxVertDialog');
        if (!d) {
            d = document.createElement('div');
            d.id = 'abxVertDialog';
            d.className = 'abx-dialog';
            d.setAttribute('role', 'dialog');
            d.setAttribute('aria-modal', 'true');
            d.setAttribute('aria-labelledby', 'abxVertTitel');
            d.innerHTML = '<div class="abx-dialog-inhalt abx-fenster"></div>';
            d.addEventListener('click', function (e) { if (e.target === d) fensterSchliessen(); });
            document.addEventListener('keydown', function (e) {
                if (e.key === 'Escape' && fenster) fensterSchliessen();
            });
            document.body.appendChild(d);
        }
        return d;
    }

    /*
     * FE-97 (Hausi 16.12.2026: „in der Sammlung das gleiche Eingabefeld …
     * wie in der Archetyp-Box“): dasselbe Fenster ohne Box — je Print alle
     * Varianten mit Zahlenfeld, dazu je Print Wunschliste, Limitless, Proxy
     * und Cardmarket. Geoeffnet aus der Kartendatenbank (Bildansicht, Bestand).
     */
    function sammlungOeffnen(set, number, name) {
        if (!set || !number) return;
        fenster = { modus: 'sammlung', set: String(set).toUpperCase(), number: String(number), name: name || '' };
        const d = dialogHolen();
        d.classList.add('is-sammlung');
        // ueber der Einzelkartenansicht, aus der es geoeffnet wird
        const ueber = el('singleCardModal');
        const z = ueber ? parseInt(getComputedStyle(ueber).zIndex, 10) : NaN;
        d.style.zIndex = isFinite(z) ? String(z + 1) : '';
        d.classList.remove('d-none');
        fensterZeichnen();
        // FE-156: ob die Karte in eine Box gehört, weiß das Fenster erst mit geladenen Boxen
        if (nutzer() && !geladenFuer) laden().then(function () { if (fenster && fenster.modus === 'sammlung') fensterZeichnen(); });
    }

    /*
     * FE-156 (Hausi 01.01.2027): im Sammlungsfenster, auch nach „Karte scannen“, neben „Tauschen“ der Knopf „Box“.
     * Er zeigt nur die Boxen, in denen die Karte vorkommt, und packt die gewählte Menge genau dieser Fassung ein.
     * Gelesen werden die gespeicherten Boxen; das Fenster gleicht dabei keine Spielbox ab.
     */
    function boxTeileVon(liste) {
        if (!nutzer() || !geladenFuer) return [];
        const ids = new Set(liste.map(function (x) { return x.id; }));
        const aus = [];
        [autoBox, autoBoxLegal, autoBoxRot].filter(Boolean).concat(boxen).forEach(function (b) {
            const roh = (b.karten || []).find(function (k) { return ids.has(kartenId(k.set, k.number)) || (k.drucke || []).some(function (d) { return ids.has(d.id); }); });
            if (roh) aus.push({ boxId: b.id, kartenId: roh.id });
        });
        return aus;
    }
    function boxKnopf(i, z) {
        if (!fenster || !fenster.boxTeile || !fenster.boxTeile.length) return '';
        return '<button type="button" class="abx-tausch-z abx-box-z" aria-label="' + esc(z.name + ': ' + tx('abx.boxEinpacken', null, 'In eine Archetyp-Box packen')) + '" title="'
            + esc(tx('abx.boxEinpacken', null, 'In eine Archetyp-Box packen')) + '" onclick="ArchetypBox._fBoxWahl(' + i + ',' + jsArg(z.key) + ')">' + esc(tx('abx.boxKurz', null, 'Box')) + '</button>';
    }
    function boxWahlOeffnen(i, key) {
        if (!fenster || !fenster.liste || !fenster.liste[i]) return;
        fenster.boxWahl = { i: i, key: key, menge: {} };
        let d = el('abxBoxWahl');
        if (!d) {
            d = document.createElement('div');
            d.id = 'abxBoxWahl'; d.className = 'abx-dialog';
            d.setAttribute('role', 'dialog'); d.setAttribute('aria-modal', 'true'); d.setAttribute('aria-labelledby', 'abxBoxWahlTitel');
            d.innerHTML = '<div class="abx-dialog-inhalt abx-fenster"></div>';
            d.addEventListener('click', function (e) { if (e.target === d) boxWahlSchliessen(); });
            document.addEventListener('keydown', function (e) { if (e.key === 'Escape' && fenster && fenster.boxWahl) { e.stopImmediatePropagation(); boxWahlSchliessen(); } }, true);
            document.body.appendChild(d);
        }
        const unten = el('abxVertDialog');
        const z = unten ? parseInt(getComputedStyle(unten).zIndex, 10) : NaN;
        d.style.zIndex = isFinite(z) ? String(z + 1) : '';
        d.classList.remove('d-none');
        boxWahlZeichnen();
    }
    function boxWahlSchliessen() {
        const d = el('abxBoxWahl');
        if (d) d.classList.add('d-none');
        if (fenster) { fenster.boxWahl = null; fensterZeichnen(); }
    }
    /** Stand einer Box für die gewählte Fassung: {box, k, liste, j, drin, soll, offen, fassung}. */
    function boxWahlTeil(t) {
        const w = fenster.boxWahl, x = fenster.liste[w.i], box = boxVon(t.boxId);
        const roh = box && (box.karten || []).find(function (k) { return k.id === t.kartenId; });
        if (!roh) return null;
        const k = normiert(roh), liste = fensterListe(k), j = liste.findIndex(function (y) { return y.id === x.id; });
        if (j < 0) return null;
        const drinZahl = drin(k), soll = gefordertVon(k);
        return { box: box, k: k, liste: liste, j: j, drin: drinZahl, soll: soll, proxy: k.status === 'proxy', offen: Math.max(0, soll - drinZahl), fassung: boxWert(liste[j], w.key) };
    }
    function boxWahlZeichnen() {
        const d = el('abxBoxWahl');
        if (!d || !fenster || !fenster.boxWahl) return;
        const w = fenster.boxWahl, x = fenster.liste[w.i];
        const name = w.key === 'n' ? '' : ' · ' + variantenName(w.key === 'r' ? 'reverse' : w.key, seiteDeutsch());
        const zeilen = fenster.boxTeile.map(function (t, n) {
            const s = boxWahlTeil(t);
            if (!s) return '';
            const menge = w.menge[n] || Math.max(1, s.offen);
            w.menge[n] = menge;
            return '<div class="abx-bw-zeile"><span class="abx-vt-name"><span>' + esc(fensterName(s.box)) + '<small>'
                + esc(tx('abx.bwStand', { n: s.drin, soll: s.soll > 0 ? s.soll : '–' }, '{n} von {soll} drin')
                    + (s.proxy ? ' (Proxy)' : s.soll > 0 && !s.offen ? ' · ' + tx('abx.bwKomplett', null, 'komplett') : '')
                    + (s.fassung ? ' · ' + tx('abx.bwFassung', { n: s.fassung }, 'davon {n}× diese Fassung') : '')) + '</small></span></span>'
                + '<span class="abx-z"><button type="button" onclick="ArchetypBox._fBoxMenge(' + n + ',-1)" aria-label="' + esc(fensterName(s.box) + ' ' + tx('abx.zWeniger', null, 'weniger')) + '">−</button>'
                + '<b class="abx-bw-n">' + menge + '</b><button type="button" onclick="ArchetypBox._fBoxMenge(' + n + ',1)" aria-label="' + esc(fensterName(s.box) + ' ' + tx('abx.zMehr', null, 'mehr')) + '">+</button></span>'
                + '<button type="button" class="btn ' + (s.soll > 0 && !s.offen ? 'btn-outline' : 'btn-primary') + ' abx-bw-los" onclick="ArchetypBox._fBoxPacken(' + n + ')">' + esc(tx('abx.bwPacken', null, 'Einpacken')) + '</button></div>';
        }).join('');
        d.querySelector('.abx-dialog-inhalt').innerHTML = '<h3 id="abxBoxWahlTitel">' + esc(tx('abx.bwTitel', null, 'In welche Box?')) + '</h3>'
            + '<p class="abx-dialog-zeile">' + esc(x.set + ' ' + x.number + name) + '</p>' + zeilen
            + '<div class="abx-dialog-fuss"><button type="button" class="btn btn-outline" onclick="ArchetypBox._fBoxZu()">' + esc(tx('abx.fertig', null, 'Fertig')) + '</button></div>';
    }
    function boxMenge(n, delta) {
        const w = fenster && fenster.boxWahl;
        if (!w) return;
        w.menge[n] = Math.min(MAX_ANZAHL, Math.max(1, (w.menge[n] || 1) + delta));
        boxWahlZeichnen();
    }
    function boxPacken(n) {
        const w = fenster && fenster.boxWahl, t = w && fenster.boxTeile[n], s = t && boxWahlTeil(t);
        if (!s) return;
        const neu = druckVariante(s.liste, s.j, w.key, w.menge[n]);
        if (neu[s.j].n === nullBis(s.liste[s.j].n)) { toast(tx('abx.bwVoll', { n: MAX_ANZAHL }, 'Mehr als {n} Stück passen nicht in eine Box.'), 'warning'); return; }
        aendern(t.boxId, function (b) { return druckeSetzen(b, t.kartenId, neu); });
        toast(tx('abx.bwGepackt', { n: w.menge[n], box: fensterName(s.box) }, '{n}× in „{box}“ gepackt'), 'success');
        w.menge[n] = 0;
        boxWahlZeichnen();
    }
    function sammlungsKarte(set, number, name) {
        const r0 = rec(set, number);
        return normiert({ id: kartenId(set, number), set: set, number: number, name: (r0 && r0.name) || name || '',
            bild: (r0 && r0.image_url) || '', typ: 'Pokemon', drucke: [] });
    }
    /** Bestand ueber alle Prints und Varianten (fuer den Knopf „Sammlung bearbeiten (n×)“). */
    function sammlungsZahl(set, number) {
        const n = sammlungsBestand(sammlungsKarte(String(set || '').toUpperCase(), String(number || '')));
        return n || 0;
    }
    function sammlungFensterZeichnen(d) {
        const k = sammlungsKarte(fenster.set, fenster.number, fenster.name);
        const liste = druckeDerKarte(k);
        fenster.liste = liste;
        fenster.wunschMenge = 1;
        fenster.boxTeile = boxTeileVon(liste);
        const drucke = liste.map(function (x, i) {
            const r = rec(x.set, x.number);
            const p = preisVon(r);
            const rp = reversePreis(r);
            const revOk = reverseMoeglich(x.rarity || (r && r.rarity), rp);
            const sk = sammlungsSchluessel(x, k);
            x.sk = sk;
            x.pk = prizePackSchluessel(x, k);
            const lim = 'https://limitlesstcg.com/cards/' + encodeURIComponent(x.set) + '/' + encodeURIComponent(x.number);
            return '<div class="abx-fenster-druck">'
                + (x.bild ? '<img src="' + esc(x.bild) + '" alt="" loading="lazy" referrerpolicy="no-referrer">' : '<div class="abx-dialog-ohne"></div>')
                + '<div class="abx-fenster-text"><div class="abx-fenster-kopf"><strong>' + esc(x.set + ' ' + x.number) + '</strong>'
                + (x.rarity ? '<span>' + esc(x.rarity) + '</span>' : '') + '</div>'
                + '<div class="abx-fenster-knoepfe">' + wunschKnopf(sk, 1, i, true)
                + '<a class="abx-artwork-btn abx-knopf-limitless" href="' + esc(lim) + '" target="_blank" rel="noopener noreferrer">Limitless</a>'
                + '<button type="button" class="abx-artwork-btn abx-knopf-proxy" onclick="ArchetypBox._fAktion(\'proxy\',' + i + ')">'
                + esc(tx('abx.knopfProxy', null, 'Proxy')) + '</button>'
                // Nennt eine Fassung ihr Produkt, führt ihr Preis dorthin; der Knopf bliebe ein zweiter Weg zum selben Ziel
                + ((variantenVon(x.set, x.number) || []).some(function (z) { return z[1] != null && z[2] && z[2].cm; }) ? ''
                    : '<button type="button" class="abx-artwork-btn abx-knopf-cardmarket" onclick="ArchetypBox._fAktion(\'cardmarket\',' + i + ')">Cardmarket</button>')
                + '</div></div>'
                + variantenTabelle(x, i, sk, revOk, p, rp, true)
                + '</div>';
        }).join('');
        const gesamt = sammlungsBestand(k) || 0;
        d.querySelector('.abx-dialog-inhalt').innerHTML =
            '<h3 id="abxVertTitel">' + esc(kartenName(k)) + ' <span class="abx-vert-druck">' + esc(k.set + ' ' + k.number) + '</span></h3>'
            + '<p class="abx-dialog-zeile">' + esc(liste.length === 1
                ? tx('abx.sammlungFensterZeile1', { n: gesamt }, 'In deiner Sammlung: {n} Stück')
                : tx('abx.sammlungFensterZeile', { n: gesamt, m: liste.length }, 'In deiner Sammlung: {n} Stück über {m} Prints')) + '</p>'
            + '<div class="abx-fenster-liste">' + drucke + '</div>'
            + (sammlungOhneAnmeldung() ? '<p class="abx-fenster-hinweis">' + esc(tx('abx.fensterAnmelden', null, 'Für die Sammlung anmelden.')) + '</p>' : '')
            + '<div class="abx-dialog-fuss"><button type="button" class="btn btn-primary" onclick="ArchetypBox.verteilungSchliessen()">'
            + esc(tx('abx.fertig', null, 'Fertig')) + '</button></div>';
    }
    function fensterAktion(art, i) {
        if (!fenster || !fenster.liste || !fenster.liste[i]) return;
        const x = fenster.liste[i];
        const r = rec(x.set, x.number);
        const name = (r && r.name) || fenster.name || '';
        if (art === 'proxy' && typeof window.addCardToProxy === 'function') window.addCardToProxy(name, x.set, x.number, 1);
        else if (art === 'proxy' && typeof addCardToProxy === 'function') addCardToProxy(name, x.set, x.number, 1);
        if (art === 'cardmarket') {
            const url = (r && r.cardmarket_url) || '';
            if (typeof window.openCardmarket === 'function') window.openCardmarket(url, name, true);
            else if (typeof openCardmarket === 'function') openCardmarket(url, name, true);
        }
    }

    /** ★ in einer einzelnen Box: dasselbe Fenster, mit dieser Box gewaehlt. */
    function druckeOeffnen(boxId, id) {
        const g = gruppeMitTeil(boxId, id);
        if (!g) return;
        verteilungOeffnen(g.id, boxId);
    }

    function fensterSchliessen() {
        const warSammlung = !!(fenster && fenster.modus === 'sammlung');
        const nachher = warSammlung ? { set: fenster.set, number: fenster.number } : null;
        fenster = null;
        const d = el('abxVertDialog');
        if (d) d.classList.add('d-none');
        if (warSammlung) {
            // Knopf der Einzelkartenansicht nachziehen („Sammlung bearbeiten (n×)“)
            document.querySelectorAll('.sc-action-collect .sc-action-label').forEach(function (l) {
                l.textContent = tx('action.sammlungBearbeiten', { n: sammlungsZahl(nachher.set, nachher.number) }, 'Sammlung bearbeiten ({n}×)');
            });
            if (typeof window.renderCardDatabase === 'function' && window.filteredCardsData) {
                try { window.renderCardDatabase(window.filteredCardsData, { scrollToTop: false, wishlistUpdate: true }); } catch (_) { /* egal */ }
            }
            return;
        }
        zeichnen();
    }

    function reinlegenKarte(boxId, id) {
        aendern(boxId, function (b) { return reinlegen(b, id); });
        fensterZeichnen();
    }

    function alleReinlegen() {
        const g = fenster && gruppeVon(fenster.id);
        if (!g) return;
        g.teile.forEach(function (t) {
            if (t.offen <= 0) return;
            const box = boxVon(t.box.id);
            if (!box) return;
            const neu = reinlegen(box, t.k.id);
            neu.id = box.id;
            schreiben(neu);
        });
        zeichnen();
        fensterZeichnen();
    }

    async function entfernenKarte(boxId, id) {
        const box = boxVon(boxId);
        const k = box && (box.karten || []).find(function (x) { return x.id === id; });
        if (!k) return;
        const frage = tx('abx.entfernenFrage', { name: k.name }, '„{name}“ aus der Box entfernen?');
        if (window.zeigeBestaetigung) { if (!(await window.zeigeBestaetigung({ text: frage, gefaehrlich: true, ok: tx('abx.entfernenOk', null, 'Entfernen') }))) return; }
        else if (typeof window.confirm === 'function' && !window.confirm(frage)) return;
        aendern(boxId, function (b) { return entfernen(b, id, heuteIso()); });
    }

    async function loeschen(id) {
        const box = boxen.find(function (b) { return b.id === id; });
        if (!box) return;
        const frage = tx('abx.loeschenFrage', { name: nameVon(box) },
            'Archetyp-Box „{name}“ löschen? Deine Sammlung bleibt unberührt.');
        if (window.zeigeBestaetigung) { if (!(await window.zeigeBestaetigung({ text: frage, gefaehrlich: true }))) return; }
        else if (typeof window.confirm === 'function' && !window.confirm(frage)) return;
        boxen = boxen.filter(function (b) { return b.id !== id; });
        boxenStand++;
        spiegelSchreiben();
        const col = sammlung();
        if (col) col.doc(id).delete().catch(function (err) {
            console.warn('[ArchetypBox] Löschen gescheitert:', err && err.message);
            toast(tx('abx.nichtGespeichert', null, 'Die Box konnte nicht im Konto gespeichert werden.'), 'error');
        });
        if (aktiveId === id) aktiveId = null;
        if (letztesErgebnis && letztesErgebnis.id === id) letztesErgebnis = null;
        zeichnen();
    }

    /** Proxys drucken: eine Box, oder (id null) alle Boxen zusammen — gefiltert wie gerade gezeigt. */
    function proxysDrucken(id) {
        if (typeof addCardToProxy !== 'function') return;
        const quelle = id ? [boxVon(id)].filter(Boolean) : boxen.slice();
        const kontext = formatKontext();
        const liste = [];
        quelle.forEach(function (b) {
            const sichtbar = Object.assign({}, b, { karten: (b.karten || []).filter(function (roh) {
                const k = normiert(roh); return filterPasst(k, ansicht, elementVon(k), markenVonEintrag) && formatPasst(k, ansicht.format, kontext, b);
            }) });
            proxyListe(sichtbar).forEach(function (p) { liste.push(p); });
        });
        let kopien = 0;
        liste.forEach(function (p) { addCardToProxy(p.name, p.set, p.number, p.anzahl, true); kopien += p.anzahl; });
        if (typeof renderProxyQueue === 'function') renderProxyQueue();
        toast(tx('abx.proxysUebergeben', { n: kopien }, '{n} Proxys in die Druckliste übernommen.'), 'success');
        if (typeof switchTabAndUpdateMenu === 'function') switchTabAndUpdateMenu('proxy');
    }

    // ── Von Hand hinzufuegen ──

    let sucheTakt = null;

    function sucheTreffer(text) {
        const q = String(text || '').trim();
        const db = window.allCardsDatabase || [];
        if (q.length < 2 || !db.length) return [];
        const mSetNr = q.match(/^([A-Za-z0-9]{2,6})[\s-]+([A-Za-z0-9]+)$/);
        const treffer = [];
        const gesehen = new Set();
        if (mSetNr) {
            const k = (typeof getCanonicalCardRecord === 'function')
                ? getCanonicalCardRecord(mSetNr[1].toUpperCase(), mSetNr[2]) : null;
            if (k) { treffer.push(k); gesehen.add(kartenId(k.set, k.number)); }
        }
        const klein = q.toLowerCase();
        for (let i = 0; i < db.length && treffer.length < 12; i++) {
            const c = db[i];
            const en = String(c.name_en || c.name || '').toLowerCase();
            const de = String(c.name_de || '').toLowerCase();
            if (en.indexOf(klein) < 0 && de.indexOf(klein) < 0) continue;
            const id = kartenId(c.set, c.number);
            if (!id || gesehen.has(id)) continue;
            gesehen.add(id);
            treffer.push(c);
        }
        return treffer;
    }

    function suchen(text) {
        clearTimeout(sucheTakt);
        sucheTakt = setTimeout(async function () {
            const ziel = el('abxTreffer');
            if (!ziel) return;
            if (String(text || '').trim().length < 2) { ziel.innerHTML = ''; return; }
            if ((!window.allCardsDatabase || !window.allCardsDatabase.length) && typeof loadAllCardsDatabase === 'function') {
                ziel.innerHTML = '<p class="abx-leer">' + esc(tx('abx.ladeKarten', null, 'Lade Kartendatenbank …')) + '</p>';
                try { await loadAllCardsDatabase(); } catch (_) { /* unten leer */ }
            }
            const t2 = sucheTreffer(text);
            ziel.innerHTML = t2.length
                ? t2.map(function (c) {
                    const name = c.name_en || c.name || '';
                    const de = c.name_de && c.name_de !== name ? ' · ' + c.name_de : '';
                    return '<button type="button" class="abx-treffer-zeile" onclick="ArchetypBox.hinzufuegen(\''
                        + esc(String(c.set).toUpperCase()) + '\',\'' + esc(c.number) + '\')">'
                        + '<span class="abx-treffer-name">' + esc(name + de) + '</span>'
                        + '<span class="abx-treffer-druck">' + esc(String(c.set).toUpperCase() + ' ' + c.number
                            + (c.rarity ? ' · ' + c.rarity : '')) + '</span></button>';
                }).join('')
                : '<p class="abx-leer">' + esc(tx('abx.keinTreffer', null, 'Keine Karte gefunden.')) + '</p>';
        }, 180);
    }

    /** Box-Eintrag aus einem Datensatz der Kartendatenbank (Set und Nummer sind der Schluessel). */
    function eintragAusKarte(k) {
        const id = kartenId(k.set, k.number);
        let refs = [];
        if (typeof getInternationalPrintsForCard === 'function') {
            try {
                refs = (getInternationalPrintsForCard(k.set, k.number) || [])
                    .map(function (p) { return kartenId(p.set, p.number); }).filter(function (r) { return r && r !== id; });
            } catch (_) { refs = []; }
        }
        const name = k.name_en || k.name || '';
        let bild = k.image_url || '';
        if (typeof getBestCardImage === 'function') {
            try { bild = getBestCardImage(Object.assign({}, k, { set_code: k.set, set_number: k.number, card_name: name })) || bild; }
            catch (_) { /* Datenbankbild */ }
        }
        return {
            id: id, name: name, set: String(k.set).toUpperCase(), number: String(k.number), bild: bild,
            typ: (typeof getCardType === 'function') ? getCardType(name, k.set, k.number) : '',
            element: k.energy_type || '',
            anzahl: 1, maxAnzahl: 0, anteil: null, refs: refs
        };
    }

    function hinzufuegen(set, nummer) {
        const box = aktiveId ? boxVon(aktiveId) : (boxen.length === 1 ? boxen[0] : null);
        if (!box) return;
        const k = (typeof getCanonicalCardRecord === 'function') ? getCanonicalCardRecord(set, nummer) : null;
        if (!k) return;
        const name = k.name_en || k.name || '';
        const eintrag = eintragAusKarte(k);
        const erg = manuellHinzufuegen(box, eintrag, heuteIso());
        if (!erg.hinzugefuegt) {
            toast(tx('abx.schonDrin', { name: name }, '„{name}“ liegt schon in der Box.'), 'info');
            return;
        }
        erg.box.id = box.id;
        schreiben(erg.box);
        const eingabe = el('abxSuche');
        if (eingabe) eingabe.value = '';
        const ziel = el('abxTreffer');
        if (ziel) ziel.innerHTML = '';
        toast(tx('abx.hinzugefuegt', { name: name }, '„{name}“ hinzugefügt.'), 'success');
        zeichnen();
    }

    // ── Eigene Box und Deckliste einfuegen ──

    let letzteListe = null;   // { id, hinzu, erhoeht, schon, unbekannt, unlesbar, abweichend }

    function eigeneBoxBlock() {
        return '<details class="abx-eigen"><summary class="btn btn-primary abx-eigen-knopf">' + esc(tx('abx.eigenKnopf', null, 'Eigene Box anlegen')) + '</summary>'
            + '<p class="abx-leer">' + esc(tx('abx.eigenText', null,
                'Name eintragen, Deckliste einfügen, fertig: Alle Karten der Liste kommen als „fehlt“ in die Box.')) + '</p>'
            + '<label for="abxEigenName">' + esc(tx('abx.eigenName', null, 'Name der Box')) + '</label>'
            + '<input type="text" id="abxEigenName" class="input-system" maxlength="60" autocomplete="off" placeholder="'
            + esc(tx('abx.eigenPlatzhalter', null, 'z. B. Rotom-Tool-Deck')) + '">'
            + '<label for="abxEigenListe">' + esc(tx('abx.eigenListe', null, 'Deckliste (kann auch später kommen)')) + '</label>'
            + '<textarea id="abxEigenListe" class="input-system" rows="8" spellcheck="false" placeholder="'
            + esc(tx('abx.listePlatzhalter', null, '3 Mow Rotom DRI 9\n2 Rotom ex PFL 29\n4 Arven OBF 186')) + '"></textarea>'
            + '<button type="button" class="btn btn-primary" onclick="ArchetypBox.eigeneAnlegen()">'
            + esc(tx('abx.eigenAnlegen', null, 'Box anlegen')) + '</button></details>';
    }

    /* FE-84: Archetypen aus allen Formaten in eine Box legen. */
    let zusatzNamen = null;   // [{ name, turniere }] aus den Rotationen-Daten

    function zusatzBlock(box) {
        const haupt = (!istEigen(box) && box.archetyp) ? box.archetyp : '';
        const zusatz = zusatzVon(box);
        const chips = zusatz.map(function (n, i) {
            return '<span class="abx-zusatz-chip">' + esc(n)
                + '<button type="button" class="abx-zusatz-weg" aria-label="' + esc(tx('abx.zusatzWeg', { name: n }, '„{name}“ aus der Box nehmen'))
                + '" onclick="ArchetypBox.zusatzEntfernen(\'' + esc(box.id) + '\',' + i + ')">×</button></span>';
        }).join('');
        return '<details class="abx-liste abx-zusatz"' + (zusatz.length ? ' open' : '') + '><summary class="btn btn-primary abx-eigen-knopf">'
            + esc(tx('abx.zusatzKnopf', null, 'Archetypen hinzufügen')) + '</summary>'
            + '<p class="abx-leer">' + esc(haupt
                ? tx('abx.zusatzTextMit', { name: nameVon(box) }, 'Weitere Archetypen aus allen Formaten in „{name}“ legen. Je Karte zählt die höchste Anzahl, die einer der Archetypen spielt.')
                : tx('abx.zusatzTextOhne', null, 'Archetypen aus allen Formaten in diese Box legen. Je Karte zählt die höchste Anzahl, die einer der Archetypen spielt.')) + '</p>'
            + (zusatz.length ? '<div class="abx-zusatz-chips">' + chips + '</div>' : '')
            + '<label for="abxZusatz">' + esc(tx('abx.zusatzLabel', null, 'Archetyp (alle Formate)')) + '</label>'
            + '<input type="search" id="abxZusatz" class="input-system" autocomplete="off" autocorrect="off" autocapitalize="off" spellcheck="false" placeholder="'
            + esc(tx('abx.zusatzPlatzhalter', null, 'Suchen, z. B. Doublade')) + '" data-box="' + esc(box.id) + '"'
            + ' onfocus="ArchetypBox.zusatzListe(this.dataset.box, this.value, this)" oninput="ArchetypBox.zusatzListe(this.dataset.box, this.value)">'
            + '<div id="abxZusatzTreffer" class="abx-treffer abx-zusatz-treffer" role="listbox" aria-label="'
            + esc(tx('abx.zusatzLabel', null, 'Archetyp (alle Formate)')) + '">' + zusatzZeilen(box, '') + '</div></details>';
    }

    /* FE-85 (Hausi 09.12.2026, iPhone): statt der Datalist eine eigene
       Auswahlliste aller Archetypen, das Suchfeld grenzt sie ein; ein Tipp
       legt den Archetyp in die Box (kein zweiter Knopf fuer dasselbe). */
    function zusatzTreffer(namen, box, suche) {
        const drin = boxArchetypen(box).map(function (n) { return n.toLowerCase(); });
        const q = String(suche || '').trim().toLowerCase();
        return (namen || []).filter(function (z) {
            return drin.indexOf(z.name.toLowerCase()) < 0 && (!q || z.name.toLowerCase().indexOf(q) >= 0);
        });
    }

    function zusatzZeilen(box, suche) {
        if (!zusatzNamen) {
            return '<p class="abx-leer">' + esc(tx('abx.zusatzTippen', null, 'Ins Suchfeld tippen — die Liste aller Archetypen lädt beim ersten Mal ein paar Sekunden.')) + '</p>';
        }
        const t = zusatzTreffer(zusatzNamen, box, suche);
        if (!t.length) return '<p class="abx-leer">' + esc(tx('abx.zusatzKeine', null, 'Kein Archetyp gefunden.')) + '</p>';
        return t.map(function (z) {
            return '<button type="button" class="abx-treffer-zeile" role="option" data-name="' + esc(z.name) + '" data-box="' + esc(box.id) + '"'
                + ' onclick="ArchetypBox.zusatzHinzufuegen(this.dataset.box, this.dataset.name)">'
                + '<span class="abx-treffer-name">' + esc(z.name) + '</span><span class="abx-treffer-druck">'
                + esc(tx('abx.zusatzTurniere', { n: z.turniere }, '{n} Turniere')) + '</span></button>';
        }).join('');
    }

    async function zusatzListe(id, suche, fokus) {
        // iPhone: das Feld nach oben holen, damit die Liste ueber der Tastatur Platz hat.
        if (fokus && fokus.scrollIntoView) setTimeout(function () { try { fokus.scrollIntoView({ block: 'start', behavior: (window.scrollVerhalten ? window.scrollVerhalten() : 'smooth') }); } catch (_) { /* egal */ } }, 250);
        const box = boxVon(id);
        const ziel = el('abxZusatzTreffer');
        if (!box || !ziel) return;
        if (!zusatzNamen) {
            ziel.innerHTML = '<p class="abx-leer">' + esc(tx('abx.zusatzLaedt', null, 'Lade alle Archetypen …')) + '</p>';
            await zusatzVorschlaege();
        }
        const feld = el('abxZusatz');
        ziel.innerHTML = zusatzZeilen(box, feld ? feld.value : suche);
    }

    let zusatzLaedt = null;
    async function zusatzVorschlaege() {
        if (zusatzNamen) return zusatzNamen;
        if (!zusatzLaedt) {
            zusatzLaedt = (async function () {
                const zeile = function (text) {
                    const f = el('abxFortschritt');
                    if (f) { f.textContent = text; f.classList.toggle('d-none', !text); }
                };
                try {
                    await rotationenDatenLaden(zeile);
                    const je = new Map();
                    (typeof pastMetaDecks !== 'undefined' ? pastMetaDecks : []).forEach(function (d) {
                        const n = String((d && d.deck_name) || '').trim();
                        if (!n) return;
                        je.set(n, (je.get(n) || 0) + 1);
                    });
                    zusatzNamen = Array.from(je.entries()).map(function (e) { return { name: e[0], turniere: e[1] }; })
                        .sort(function (a, b) { return b.turniere - a.turniere || a.name.localeCompare(b.name); });
                } catch (e) {
                    console.warn('[ArchetypBox] Archetypen laden gescheitert:', e);
                    zusatzNamen = null;
                } finally {
                    zeile('');
                    zusatzLaedt = null;
                }
                return zusatzNamen;
            })();
        }
        return zusatzLaedt;
    }

    async function zusatzHinzufuegen(id, gewaehlt) {
        const box = boxVon(id);
        if (!box) return;
        const eingabe = String(gewaehlt || '').trim();
        if (!eingabe) { toast(tx('abx.zusatzLeer', null, 'Bitte einen Archetyp wählen.'), 'warning'); return; }
        const namen = (await zusatzVorschlaege()) || [];
        const treffer = namen.find(function (z) { return z.name.toLowerCase() === eingabe.toLowerCase(); });
        if (!treffer) {
            toast(tx('abx.zusatzUnbekannt', { name: eingabe }, '„{name}“ kommt in den Turnierdaten nicht vor.'), 'warning');
            return;
        }
        if (boxArchetypen(box).some(function (n) { return n.toLowerCase() === treffer.name.toLowerCase(); })) {
            toast(tx('abx.zusatzSchon', { name: treffer.name }, '„{name}“ ist schon in der Box.'), 'info');
            return;
        }
        const erg = await abgleichSpeichern(zusatzSetzen(box, treffer.name, true));
        if (!erg) { toast(tx('abx.aktualisierenFehler', null, 'Aktualisieren gescheitert — bitte später erneut versuchen.'), 'error'); return; }
        letztesErgebnis = { id: box.id, neu: erg.neu, nichtMehr: erg.nichtMehr, wieder: erg.wieder };
        toast(tx('abx.zusatzDazu', { name: treffer.name, n: erg.neu.length }, '„{name}“ hinzugefügt: {n} neue Karten.'), 'success');
        zeichnen();
    }

    async function zusatzEntfernen(id, i) {
        const box = boxVon(id);
        if (!box) return;
        const name = zusatzVon(box)[i];
        if (!name) return;
        const ohne = zusatzSetzen(box, name, false);
        let erg = null;
        if (boxArchetypen(ohne).length) {
            await zusatzVorschlaege();
            erg = await abgleichSpeichern(ohne, true);
        }
        if (!erg) {
            // Keine Turnierdaten mehr in der Box (eigene Box ohne Zusatz): nur die Liste kuerzen,
            // Karten aus Daten ohne Inhalt gehen raus, alles andere bleibt.
            const k = verwaisteWeg(Object.assign({}, ohne, { karten: (ohne.karten || []).map(function (x) {
                return x.manuell ? x : Object.assign({}, x, { inDaten: false });
            }) }), box);
            k.id = box.id;
            await schreiben(k);
        }
        letztesErgebnis = null;
        toast(tx('abx.zusatzRaus', { name: name }, '„{name}“ aus der Box genommen.'), 'success');
        zeichnen();
    }

    function listeBlock(box) {
        const r = (letzteListe && letzteListe.id === box.id) ? letzteListe : null;
        const namen = function (a) { return a.map(function (k) { return k.name + ' (' + k.set + ' ' + k.number + ')'; }).join(', '); };
        let erg = '';
        if (r) {
            const teile = [];
            teile.push(tx('abx.listeErgebnis', { neu: r.hinzu.length, schon: r.schon.length, mehr: r.erhoeht.length, nein: r.unbekannt.length + r.unlesbar.length },
                '{neu} Karten ergänzt · {schon} schon drin · {mehr} Anzahl angehoben · {nein} nicht erkannt'));
            let html = '<p class="abx-ergebnis" role="status">' + esc(teile.join(' ')) + '</p>';
            if (r.hinzu.length) html += '<p class="abx-ergebnis-zeile">' + esc(tx('abx.listeHinzu', null, 'Neu in der Box:')) + ' ' + esc(namen(r.hinzu)) + '</p>';
            if (r.erhoeht.length) html += '<p class="abx-ergebnis-zeile">' + esc(tx('abx.listeMehr', null, 'Anzahl angehoben:')) + ' '
                + esc(r.erhoeht.map(function (e) { return e.karte.name + ' (' + (e.von || 0) + ' → ' + e.auf + ')'; }).join(', ')) + '</p>';
            if (r.unbekannt.length) html += '<p class="abx-ergebnis-zeile abx-warn">' + esc(tx('abx.listeUnbekannt', null,
                'Nicht in der Kartendatenbank (Set + Nummer unbekannt), nicht übernommen:')) + ' ' + esc(r.unbekannt.join('; ')) + '</p>';
            if (r.unlesbar.length) html += '<p class="abx-ergebnis-zeile abx-warn">' + esc(tx('abx.listeUnlesbar', null,
                'Nicht gelesen (erwartet: Anzahl, Name, Set, Nummer):')) + ' ' + esc(r.unlesbar.join('; ')) + '</p>';
            if (r.abweichend.length) html += '<p class="abx-ergebnis-zeile abx-warn">' + esc(tx('abx.listeAbweichend', null,
                'Name in der Liste weicht von der Datenbankkarte ab (zugeordnet wurde über Set + Nummer):')) + ' ' + esc(r.abweichend.join('; ')) + '</p>';
            erg = html;
        }
        const knopf = function (aufruf, klasse, key, text, hinweisKey, hinweis) {
            return '<button type="button" class="btn ' + klasse + ' abx-weg" onclick="ArchetypBox.' + aufruf + '">'
                + '<strong>' + esc(tx(key, null, text)) + '</strong><small>' + esc(tx(hinweisKey, null, hinweis)) + '</small></button>';
        };
        const weg = function (art, key, text, hinweisKey, hinweis) { return knopf('deckEinlegen(\'' + art + '\')', 'btn-outline', key, text, hinweisKey, hinweis); };
        return '<section class="abx-aktiv">' + aktivKopf(box)
            + '<details class="abx-liste"' + (r ? ' open' : '') + '><summary class="btn btn-primary abx-eigen-knopf">' + esc(tx('abx.listeKnopf', null, 'Neue Liste einfügen (PTCGL oder Limitless)')) + '</summary>'
            + '<label for="abxListe">' + esc(tx('abx.listeLabel', null, 'Deckliste (eine Karte je Zeile)')) + '</label>'
            + '<textarea id="abxListe" class="input-system" rows="10" spellcheck="false" placeholder="'
            + esc(tx('abx.listePlatzhalter', null, '3 Mow Rotom DRI 9\n2 Rotom ex PFL 29\n4 Arven OBF 186')) + '"></textarea>'
            // FE-143: der einfachste Weg steht oben und sieht aus wie ein Knopf (vorher ein
            // unterstrichener Satz unter drei grossen Knoepfen, Hausi hat ihn nicht gefunden).
            + '<div class="abx-aktiv-wege">'
            + knopf('listeEinfuegen()', 'btn-primary', 'abx.listeAbgleichen', 'Karten in die Box', 'abx.listeAbgleichenText', 'Fehlende Karten kommen als „fehlt“ dazu.')
            + '<p class="abx-weg-titel">' + esc(tx('abx.wegTitel', null, 'Oder als Aktives Deck einlegen')) + '</p>'
            + weg('proxy', 'abx.wegProxy', 'Als Proxy in die Box', 'abx.wegProxyText', 'Alle Karten als Proxy, deine Sammlung bleibt unverändert.')
            + weg('sammlung', 'abx.wegSammlung', 'Aus Sammlung in die Box', 'abx.wegSammlungText', 'Was du hast, kommt aus der Sammlung, der Rest als Proxy.')
            + weg('aufnehmen', 'abx.wegAufnehmen', 'In Sammlung aufnehmen und in die Box', 'abx.wegAufnehmenText', 'Karten, die du neu hast und gleich einpackst.')
            + '</div>' + erg + '</details></section>';
    }

    /** FE-135: Kopfzeile des Aktiven Decks und seine Liste. */
    function aktivKopf(box) {
        const a = aktivStand(box);
        const titel = '<strong>' + esc(tx('abx.aktivTitel', null, 'Aktives Deck')) + '</strong>';
        if (!a) return '<p class="abx-aktiv-kopf">' + titel + ' · ' + esc(tx('abx.aktivKeins', null, 'noch keins')) + '</p>';
        const teile = [];
        if (a.original) teile.push(tx('abx.aktivOriginal', { n: a.original }, '{n} Original'));
        if (a.proxy) teile.push(tx('abx.aktivProxy', { n: a.proxy }, '{n} Proxy'));
        if (a.fehlt) teile.push(tx('abx.aktivFehlt', { n: a.fehlt }, '{n} fehlen'));
        const zeilen = a.zeilen.map(function (z) {
            const art = [];
            if (z.proxy) art.push(tx('abx.aktivProxy', { n: z.proxy }, '{n} Proxy'));
            if (z.fehlt) art.push(tx('abx.aktivFehlt', { n: z.fehlt }, '{n} fehlen'));
            return '<li><span>' + esc(z.n + ' ' + kartenName(z.karte)) + ' <small>' + esc(z.karte.set + ' ' + z.karte.number) + '</small></span>'
                + (art.length ? '<b class="' + (z.fehlt ? 'is-weg' : 'is-proxy') + '">' + esc(art.join(' · ')) + '</b>' : '') + '</li>';
        }).join('');
        return '<p class="abx-aktiv-kopf">' + titel + ' · ' + esc((a.gesamt - a.fehlt) + '/' + a.gesamt + ' · ' + teile.join(', ')) + '</p>'
            + '<details class="abx-aktiv-liste"><summary>' + esc(tx('abx.aktivAnsehen', null, 'Liste ansehen')) + '</summary><ul>' + zeilen + '</ul>'
            + '<div class="abx-aktiv-fuss">'
            + (a.proxy ? '<button type="button" class="btn btn-outline" onclick="ArchetypBox.aktivDrucken()">'
                + esc(tx('abx.aktivDrucken', { n: a.proxy }, 'Proxys in die Druckliste ({n})')) + '</button>' : '')
            + '<button type="button" class="btn btn-outline" onclick="ArchetypBox.aktivLeeren()">'
            + esc(tx('abx.aktivLeeren', null, 'Aktives Deck auflösen')) + '</button></div></details>';
    }

    /** Legt die gerade sichtbaren (gefilterten) Karten als Deckliste in die Zwischenablage. */
    async function kopieren() {
        const zeilen = deckzeilenAus(sichtbareKarten);
        if (!zeilen.length) {
            toast(tx('abx.kopierenLeer', null, 'Keine Karten zum Kopieren.'), 'warning');
            return;
        }
        const text = zeilen.join('\n');
        let ok = false;
        try {
            if (navigator.clipboard && navigator.clipboard.writeText) { await navigator.clipboard.writeText(text); ok = true; }
        } catch (_) { ok = false; }
        if (!ok) {
            try {
                const ta = document.createElement('textarea');
                ta.value = text; ta.setAttribute('readonly', ''); ta.style.position = 'fixed'; ta.style.opacity = '0';
                document.body.appendChild(ta); ta.select(); ta.setSelectionRange(0, text.length);
                ok = document.execCommand('copy');
                document.body.removeChild(ta);
            } catch (_) { ok = false; }
        }
        toast(ok ? tx('abx.kopiert', { n: zeilen.length }, '{n} Karten kopiert — im Deckbuilder einfügen.')
                 : tx('abx.kopierenFehler', null, 'Kopieren hat nicht geklappt.'), ok ? 'success' : 'error');
    }

    /* FE-116: Export der gefilterten fehlenden Karten (Menge „zu kaufen“). */
    function cardmarketWants() {
        if (!bestandListe.length) { toast(tx('abx.kopierenLeer', null, 'Keine Karten zum Kopieren.'), 'warning'); return; }
        if (typeof window.cardmarketWantsOeffnen !== 'function') return;
        window.cardmarketWantsOeffnen(bestandListe.map(function (x) {
            return { cardId: x.k.name + '|' + String(x.k.set).toUpperCase() + '|' + x.k.number, count: x.n };
        }));
    }
    function bildVon(k) {
        const r = rec(k.set, k.number);
        return (r && r.image_url) || k.bild || '';
    }
    function ueberProxy(url) {
        try { if (new URL(url, location.href).origin === location.origin) return url; } catch (_) { return url; }
        return 'https://images.weserv.nl/?url=' + encodeURIComponent(url);
    }
    function bildLaden(url) {
        return new Promise(function (fertig) {
            if (!url) { fertig(null); return; }
            const img = new Image();
            let aus = false;
            const t = setTimeout(function () { if (!aus) { aus = true; fertig(null); } }, 10000);
            img.crossOrigin = 'anonymous';
            img.onload = function () { if (!aus) { aus = true; clearTimeout(t); fertig(img); } };
            img.onerror = function () { if (!aus) { aus = true; clearTimeout(t); fertig(null); } };
            img.src = ueberProxy(url);
        });
    }
    /** Maße des Bildes: Spalten nach Anzahl, hoechstens BILD_MAX Karten. */
    const BILD_MAX = 60;
    function bildRaster(n) {
        const spalten = n <= 4 ? Math.max(1, n) : (n <= 10 ? 5 : (n <= 24 ? 6 : 8));
        const breite = 1080, rand = 40, luecke = 14, kopf = 130, fuss = 70, text = 46;
        const w = Math.floor((breite - 2 * rand - (spalten - 1) * luecke) / spalten);
        const h = Math.round(w * 88 / 63);
        const zeilen = Math.ceil(Math.min(n, BILD_MAX) / spalten);
        return { spalten: spalten, breite: breite, rand: rand, luecke: luecke, kopf: kopf, fuss: fuss, text: text, w: w, h: h,
            hoehe: kopf + zeilen * (h + text + luecke) + fuss };
    }
    async function fehltBild() {
        if (!bestandListe.length) { toast(tx('abx.kopierenLeer', null, 'Keine Karten zum Kopieren.'), 'warning'); return; }
        toast(tx('abx.bildBaut', null, 'Bild wird erstellt …'), 'info');
        const c = await bildMalen(bestandListe);
        if (window.DsBildvorschau && typeof window.DsBildvorschau.zeige === 'function') {
            window.DsBildvorschau.zeige(c, { titel: tx('abx.bildTitel', null, 'Ich suche noch'), dateiname: 'fehlende-karten-' + heuteIso() + '.png' });
        }
    }
    async function bildMalen(alle, bilderVorgabe) {
        const bestandListe = alle;
        const liste = alle.slice(0, BILD_MAX);
        const r = bildRaster(liste.length);
        const bilder = bilderVorgabe || await Promise.all(liste.map(function (x) { return bildLaden(bildVon(x.k)); }));
        const c = document.createElement('canvas');
        c.width = r.breite; c.height = r.hoehe;
        const g = c.getContext('2d');
        g.fillStyle = '#0b1024'; g.fillRect(0, 0, c.width, c.height);
        const stueck = bestandListe.reduce(function (a, x) { return a + x.n; }, 0);
        g.fillStyle = '#ffffff'; g.font = '700 44px system-ui, sans-serif'; g.textBaseline = 'top';
        g.fillText(tx('abx.bildTitel', null, 'Ich suche noch'), r.rand, 34);
        g.fillStyle = '#aab3d9'; g.font = '500 24px system-ui, sans-serif';
        g.fillText(tx('abx.bildUnter', { karten: bestandListe.length, stueck: stueck }, '{karten} Karten · {stueck} Stück'), r.rand, 88);
        liste.forEach(function (x, i) {
            const sp = i % r.spalten, ze = Math.floor(i / r.spalten);
            const px = r.rand + sp * (r.w + r.luecke), py = r.kopf + ze * (r.h + r.text + r.luecke);
            if (bilder[i]) g.drawImage(bilder[i], px, py, r.w, r.h);
            else { g.fillStyle = '#1c2450'; g.fillRect(px, py, r.w, r.h); }
            const marke = x.n + '×';
            g.font = '800 ' + Math.round(r.w * 0.16) + 'px system-ui, sans-serif';
            const mb = g.measureText(marke).width + 16, mh = Math.round(r.w * 0.2);
            g.fillStyle = '#e5484d'; g.fillRect(px + r.w - mb - 6, py + 6, mb, mh);
            g.fillStyle = '#ffffff'; g.fillText(marke, px + r.w - mb + 2, py + 6 + Math.round(mh * 0.12));
            g.fillStyle = '#ffffff'; g.font = '600 ' + Math.max(13, Math.round(r.w * 0.085)) + 'px system-ui, sans-serif';
            const name = kartenName(x.k);
            let t = name;
            while (t.length > 3 && g.measureText(t).width > r.w) t = t.slice(0, -2);
            g.fillText(t === name ? t : t + '…', px, py + r.h + 6);
            g.fillStyle = '#aab3d9'; g.font = '500 ' + Math.max(12, Math.round(r.w * 0.075)) + 'px system-ui, sans-serif';
            g.fillText(x.k.set + ' ' + x.k.number, px, py + r.h + 26);
        });
        g.fillStyle = '#aab3d9'; g.font = '500 22px system-ui, sans-serif';
        const mehr = bestandListe.length > BILD_MAX ? tx('abx.bildMehr', { n: bestandListe.length - BILD_MAX }, '+ {n} weitere · ') : '';
        g.fillText(mehr + 'thedipidis.app · ' + datumLesbar(heuteIso()), r.rand, r.hoehe - 48);
        return c;
    }

    async function eigeneAnlegen() {
        if (!nutzer()) {
            toast(tx('abx.anmelden', null, 'Bitte melde dich an — die Archetyp-Box liegt in deinem Konto.'), 'warning');
            return;
        }
        const feld = el('abxEigenName');
        const name = feld ? String(feld.value || '').trim() : '';
        const listenFeld = el('abxEigenListe');
        const liste = listenFeld ? String(listenFeld.value || '') : '';
        if (!name) {
            toast(tx('abx.eigenNameFehlt', null, 'Bitte gib der Box einen Namen.'), 'warning');
            return;
        }
        await laden();
        if (boxen.some(function (b) { return nameVon(b).toLowerCase() === name.toLowerCase(); })) {
            toast(tx('abx.eigenNameDoppelt', { name: name }, 'Eine Box „{name}“ gibt es schon.'), 'warning');
            return;
        }
        const box = neueEigeneBox(name, heuteIso());
        box.id = neueId();
        if (!(await schreiben(box))) return;
        aktiveId = box.id;
        letzteListe = null;
        // FE-143 (Hausi 28.12.2026): Name und Liste in einem Schritt.
        if (liste.trim()) {
            const g = await listeAufloesen(box, liste);
            if (g) await listeInBox(g);
        }
        toast(liste.trim() ? tx('abx.eigenAngelegtListe', { name: name }, 'Box „{name}“ mit deiner Liste angelegt.')
            : tx('abx.eigenAngelegt', { name: name }, 'Box „{name}“ angelegt — füge jetzt eine Deckliste ein.'), 'success');
        zeichnen();
        zurNeuenBox();
    }

    /* UI-93 (03.10.2026, Tiefenanalyse F-17): nach „Box anlegen" blieb die
       Seite oben (scrollY 0), die neue Box stand bei y≈3.230 px — einzige
       Rueckmeldung war die Kopfzahl. Jetzt: das Feld „Deckliste einfuegen"
       der neuen Box aufklappen, hinscrollen, Fokus hinein. */
    function zurNeuenBox() {
        const los = function () {
            const liste = el('abxListe');
            if (!liste) return false;
            const d = liste.closest ? liste.closest('details') : null;
            if (d) d.open = true;
            if (liste.scrollIntoView) liste.scrollIntoView({ block: 'center' });
            try { liste.focus({ preventScroll: true }); } catch (_) { /* egal */ }
            return true;
        };
        if (typeof setTimeout === 'function') setTimeout(los, 0); else los();
        return true;
    }

    /** Das Listenfeld lesen und jede Zeile ueber Set + Nummer zuordnen; null = nichts zu tun. */
    async function listeAufloesen(zielBox, text) {
        const box = zielBox || (aktiveId ? boxVon(aktiveId) : (boxen.length === 1 ? boxen[0] : null));
        const feld = el('abxListe');
        if (!box || (text == null && !feld)) return null;
        const gelesen = deckzeilenLesen(text == null ? feld.value : text);
        if (!gelesen.zeilen.length && !gelesen.unlesbar.length) {
            toast(tx('abx.listeLeer', null, 'Die Liste ist leer.'), 'warning');
            return null;
        }
        if ((!window.allCardsDatabase || !window.allCardsDatabase.length) && typeof loadAllCardsDatabase === 'function') {
            try { await loadAllCardsDatabase(); } catch (_) { /* unten: nicht erkannt */ }
        }
        const aufgeloest = [];
        const unbekannt = [];
        const abweichend = [];
        gelesen.zeilen.forEach(function (z) {
            const k = (typeof getCanonicalCardRecord === 'function') ? getCanonicalCardRecord(z.set, z.number) : null;
            if (!k) { unbekannt.push(z.roh); return; }
            if (!namenVertragen(z.name, k.name_en || k.name) && !namenVertragen(z.name, k.name_de)) {
                abweichend.push(z.name + ' ≠ ' + (k.name_en || k.name) + ' (' + z.set + ' ' + z.number + ')');
            }
            aufgeloest.push({ eintrag: eintragAusKarte(k), n: z.n });
        });
        return { box: box, aufgeloest: aufgeloest, unbekannt: unbekannt, unlesbar: gelesen.unlesbar, abweichend: abweichend };
    }

    function listeMerken(liste, erg) {
        letzteListe = { id: liste.box.id, hinzu: erg.hinzu, erhoeht: erg.erhoeht, schon: erg.schon,
            unbekannt: liste.unbekannt, unlesbar: liste.unlesbar, abweichend: liste.abweichend };
    }

    async function listeEinfuegen() {
        const liste = await listeAufloesen();
        if (!liste) return;
        if (await listeInBox(liste)) zeichnen();
    }

    /** Die Karten der Liste in die Box legen, ohne Aktives Deck. */
    async function listeInBox(liste) {
        const erg = listeEinlegen(liste.box, liste.aufgeloest, heuteIso());
        erg.box.id = liste.box.id;
        if (erg.hinzu.length || erg.erhoeht.length) {
            if (!(await schreiben(erg.box))) return false;
        }
        listeMerken(liste, erg);
        return true;
    }

    // ── FE-135: die drei Wege zum Aktiven Deck ──

    async function deckEinlegen(weg) {
        const liste = await listeAufloesen();
        if (!liste) return;
        if (!liste.aufgeloest.length) {
            listeMerken(liste, { hinzu: [], erhoeht: [], schon: [] });
            zeichnen();
            return;
        }
        if (weg === 'proxy') { await deckSchreiben(liste, 'proxy', null); return; }
        if (sammlungOhneAnmeldung()) {
            toast(tx('abx.fensterAnmelden', null, 'Für die Sammlung anmelden.'), 'warning');
            return;
        }
        fenster = { modus: 'deck', weg: weg, liste0: liste, karten: deckZeilen(liste, weg) };
        const d = dialogHolen();
        d.classList.remove('is-sammlung');
        d.style.zIndex = '';
        d.classList.remove('d-none');
        fensterZeichnen();
        const inhalt = d.querySelector('.abx-dialog-inhalt');
        if (inhalt) inhalt.scrollTop = 0;
    }

    /** Box schreiben, dann erst die Sammlung: scheitert die Box, bleibt auch die Sammlung, wie sie war. */
    async function deckSchreiben(liste, weg, wahl) {
        const box = boxVon(liste.box.id) || liste.box;
        const erg = aktivesDeckSetzen(box, liste.aufgeloest, weg, wahl, heuteIso());
        erg.box.id = box.id;
        if (!(await schreiben(erg.box))) {
            // schreiben() hat die Box hier schon ersetzt: zurueck, sonst legt ein zweiter Versuch alles doppelt hinein.
            const i = boxen.findIndex(function (b) { return b.id === box.id; });
            // Nur, wenn die Box seither niemand geaendert hat.
            if (i >= 0 && boxen[i] === erg.box) { boxen[i] = box; boxenStand++; spiegelSchreiben(); }
            return false;
        }
        // Alles erkannt: das Feld klappt zu, die Kopfzeile sagt das Ergebnis.
        if (liste.unbekannt.length || liste.unlesbar.length || liste.abweichend.length) listeMerken(liste, erg);
        else letzteListe = null;
        const a = aktivStand(erg.box);
        toast(tx('abx.aktivFertig', { n: a.gesamt - a.fehlt, von: a.gesamt, orig: a.original, proxy: a.proxy },
            'Aktives Deck liegt bereit: {n}/{von} · {orig} Original, {proxy} Proxy'), 'success');
        zeichnen();
        return true;
    }

    /**
     * Die Zeilen des Fensters. „Aus Sammlung“: je Karte nur Drucke und Fassungen,
     * die in der Sammlung liegen, vorbelegt mit freien Kopien (nicht in anderen
     * Boxen). „In Sammlung aufnehmen“: Druck und Fassung waehlbar, vorbelegt mit
     * dem Druck der Liste.
     */
    function deckZeilen(liste, weg) {
        const box = boxVon(liste.box.id) || liste.box;
        const gepackt = gepacktJeTausch(boxen.concat([autoBox, autoBoxLegal, autoBoxRot].filter(Boolean)));
        const hier = gepacktJeTausch([box]);   // was schon in dieser Box liegt, laesst sich nicht noch einmal hineinlegen
        return listeGruppieren(liste.aufgeloest).map(function (g) {
            const e = g.eintrag;
            const inBox = (box.karten || []).find(function (x) { return gleicheKarte(x, e); });
            const n = anzahlBegrenzen(g.n);
            const schon = Math.min(n, inBox ? drinOriginal(normiert(inBox)) : 0);
            const k = { id: e.id, set: e.set, number: e.number, name: e.name, bild: e.bild, drucke: [] };
            const drucke = druckeDerKarte(k);
            const z = { id: e.id, eintrag: e, n: n, schon: schon, brauche: n - schon, drucke: drucke,
                proxyDrin: inBox && inBox.status === 'proxy' ? drin(normiert(inBox)) : 0 };
            if (weg === 'aufnehmen') {
                z.wahl = z.brauche ? [{ druck: 0, key: '', n: z.brauche }] : [];
                return z;
            }
            z.fassungen = [];
            drucke.forEach(function (x) {
                const sk = sammlungsSchluessel(x, k);
                x.pk = prizePackSchluessel(x, k);
                const keys = ['n', 'r'];
                const m = (window.userCollectionVariantCounts instanceof Map && window.userCollectionVariantCounts.get(sk)) || {};
                Object.keys(m).forEach(function (key) { keys.push(key); });
                if (x.pk && keys.indexOf(PLAY_STEMPEL) < 0) keys.push(PLAY_STEMPEL);
                keys.forEach(function (key) {
                    const besitz = sammlungWert(sk, key, x) - (hier.get(tauschId(sk, key)) || 0);
                    if (!(besitz > 0)) return;
                    z.fassungen.push({ id: x.id, set: x.set, number: x.number, rarity: x.rarity, key: key, besitz: besitz,
                        frei: Math.max(0, sammlungWert(sk, key, x) - (gepackt.get(tauschId(sk, key)) || 0)) });
                });
            });
            const vor = sammlungVorschlag(z.brauche, z.fassungen);
            z.fassungen.forEach(function (f, i) { f.n = vor[i]; });
            return z;
        });
    }

    function fassungsName(key) {
        return variantenName(key === 'n' ? 'normal' : (key === 'r' ? 'reverse' : key), seiteDeutsch());
    }
    /** Fassungen eines Drucks fuer „In Sammlung aufnehmen“ — nur, was es wirklich gibt. */
    function fassungenDesDrucks(x) {
        const daten = variantenVon(x.set, x.number);
        const r0 = rec(x.set, x.number);
        return variantenZeilen(daten, reverseMoeglich(x.rarity || (r0 && r0.rarity), reversePreis(r0)), { r: 0 }, seiteDeutsch())
            .filter(function (z) { return !z.gesperrt && !z.ersatz && !z.unklar && !z.ohneMuster; });
    }
    function gewaehlt(z) {
        return (z.fassungen || z.wahl || []).reduce(function (a, w) { return a + nullBis(w.n); }, 0);
    }

    function deckFensterZeichnen(d) {
        const auf = fenster.weg === 'aufnehmen';
        const zahl = function (i, j, w, max, label) {
            return '<span class="abx-z"><i>' + esc(label) + '</i><button type="button"' + (w.n > 0 ? '' : ' disabled') + ' onclick="ArchetypBox._dz(' + i + ',' + j + ',-1)" aria-label="'
                + esc(label + ' ' + tx('abx.zWeniger', null, 'weniger')) + '">−</button><b class="abx-deck-n">' + esc(w.n) + '</b>'
                + '<button type="button"' + (w.n < max ? '' : ' disabled') + ' onclick="ArchetypBox._dz(' + i + ',' + j + ',1)" aria-label="'
                + esc(label + ' ' + tx('abx.zMehr', null, 'mehr')) + '">+</button></span>';
        };
        let original = 0;
        let proxy = 0;
        const zeilen = fenster.karten.map(function (z, i) {
            const da = gewaehlt(z);
            const rest = Math.max(0, z.brauche - da);
            original += z.schon + da; proxy += rest;
            let innen = '';
            if (z.schon) innen += '<p class="abx-deck-hinweis">' + esc(tx('abx.deckSchon', { n: z.schon }, '{n} schon als Original in der Box')) + '</p>';
            if (z.brauche && !auf) {
                innen += z.fassungen.length ? z.fassungen.map(function (f, j) {
                    const name = f.set + ' ' + f.number + ' · ' + fassungsName(f.key);
                    const frei = f.frei < f.besitz ? tx('abx.deckFrei', { n: f.besitz, m: f.frei }, '{n} da, {m} frei') : tx('abx.deckDa', { n: f.besitz }, '{n} da');
                    return '<div class="abx-deck-wahl"><span>' + esc(name) + ' <small>' + esc(frei) + '</small></span>'
                        + zahl(i, j, f, Math.min(f.besitz, f.n + rest), name) + '</div>';
                }).join('') : '<p class="abx-deck-hinweis">' + esc(z.schon ? tx('abx.deckKeineWeiteren', null, 'Keine weiteren in der Sammlung') : tx('abx.deckKeine', null, 'Nicht in der Sammlung')) + '</p>';
            }
            if (z.brauche && auf) {
                innen += z.wahl.map(function (w, j) {
                    const x = z.drucke[w.druck];
                    const fs = fassungenDesDrucks(x);
                    if (!fs.some(function (f) { return f.key === w.key; })) w.zeigt = fs.length ? fs[0].key : 'n'; else w.zeigt = w.key;
                    const name = x.set + ' ' + x.number;
                    return '<div class="abx-deck-wahl is-auf"><select aria-label="' + esc(tx('abx.deckDruck', null, 'Print')) + '" onchange="ArchetypBox._dd(' + i + ',' + j + ',this.value)">'
                        + z.drucke.map(function (y, q) { return '<option value="' + q + '"' + (q === w.druck ? ' selected' : '') + '>' + esc(y.set + ' ' + y.number + (y.rarity ? ' · ' + y.rarity : '')) + '</option>'; }).join('')
                        + '</select><select aria-label="' + esc(tx('abx.variante', null, 'Variante')) + '" onchange="ArchetypBox._df(' + i + ',' + j + ',this.value)">'
                        + (fs.length ? fs : [{ key: 'n', name: fassungsName('n') }]).map(function (f) { return '<option value="' + esc(f.key) + '"' + (f.key === w.zeigt ? ' selected' : '') + '>' + esc(f.name) + '</option>'; }).join('')
                        + '</select>' + zahl(i, j, w, w.n + rest, name) + '</div>';
                }).join('') + (rest ? '<button type="button" class="abx-aktiv-still" onclick="ArchetypBox._dplus(' + i + ')">'
                    + esc(tx('abx.deckWeitere', null, 'Andere Fassung dazu')) + '</button>' : '');
            }
            if (z.proxyDrin && da) innen += '<p class="abx-deck-hinweis is-proxy">' + esc(tx('abx.deckErsetzt', { n: z.proxyDrin }, '{n} Proxys in der Box werden ersetzt')) + '</p>';
            if (rest) innen += '<p class="abx-deck-hinweis is-proxy">' + esc(tx('abx.deckRest', { n: rest }, '{n} als Proxy')) + '</p>';
            return '<div class="abx-fenster-druck">'
                + (z.eintrag.bild ? '<img src="' + esc(z.eintrag.bild) + '" alt="" loading="lazy" referrerpolicy="no-referrer">' : '<div class="abx-dialog-ohne"></div>')
                + '<div class="abx-fenster-text"><strong>' + esc(z.n + '× ' + kartenName(z.eintrag)) + '</strong>' + innen + '</div></div>';
        }).join('');
        d.querySelector('.abx-dialog-inhalt').innerHTML = '<h3 id="abxVertTitel">'
            + esc(auf ? tx('abx.wegAufnehmen', null, 'In Sammlung aufnehmen und in die Box') : tx('abx.wegSammlung', null, 'Aus Sammlung in die Box')) + '</h3>'
            + '<p class="abx-dialog-zeile">' + esc(auf
                ? tx('abx.deckTextAuf', null, 'Print und Fassung je Karte wählen. Die Karten kommen neu in deine Sammlung.')
                : tx('abx.deckTextAus', null, 'Angezeigt wird nur, was du besitzt. Was fehlt, füllt ein Proxy auf und bleibt in der Box offen.')) + '</p>'
            + '<div class="abx-fenster-liste">' + zeilen + '</div>'
            + '<div class="abx-dialog-fuss abx-deck-fuss"><span role="status">' + esc(tx('abx.deckSumme', { orig: original, proxy: proxy }, '{orig} Original, {proxy} Proxy')) + '</span>'
            + '<button type="button" class="btn btn-outline" onclick="ArchetypBox.verteilungSchliessen()">' + esc(tx('abx.abbrechen', null, 'Abbrechen')) + '</button>'
            + '<button type="button" class="btn btn-primary" onclick="ArchetypBox.deckFertig()"' + (fenster.laeuft ? ' disabled' : '') + '>' + esc(tx('abx.deckFertig', null, 'In die Box')) + '</button></div>';
    }

    function deckZahl(i, j, delta) {
        const z = fenster && fenster.karten && fenster.karten[i];
        const w = z && (z.fassungen || z.wahl)[j];
        if (!w) return;
        const rest = Math.max(0, z.brauche - gewaehlt(z));
        const oben = Math.min(w.besitz === undefined ? MAX_ANZAHL : w.besitz, w.n + rest);
        w.n = Math.max(0, Math.min(oben, w.n + delta));
        fensterZeichnen();
    }
    function deckDruck(i, j, wert) {
        const w = fenster && fenster.karten && fenster.karten[i] && fenster.karten[i].wahl[j];
        if (!w) return;
        w.druck = nullBis(wert); w.key = '';
        fensterZeichnen();
    }
    function deckFassung(i, j, wert) {
        const w = fenster && fenster.karten && fenster.karten[i] && fenster.karten[i].wahl[j];
        if (!w) return;
        w.key = String(wert);
        fensterZeichnen();
    }
    function deckWeitere(i) {
        const z = fenster && fenster.karten && fenster.karten[i];
        if (!z) return;
        z.wahl.push({ druck: 0, key: '', n: Math.max(0, z.brauche - gewaehlt(z)) });
        fensterZeichnen();
    }

    async function deckFertig() {
        if (!fenster || fenster.modus !== 'deck' || fenster.laeuft) return;
        const f = fenster;
        f.laeuft = true;
        fensterZeichnen();
        const wahl = {};
        f.karten.forEach(function (z) {
            wahl[z.id] = (z.fassungen || z.wahl).filter(function (w) { return nullBis(w.n) > 0; }).map(function (w) {
                const x = z.wahl ? z.drucke[w.druck] : w;
                return { id: x.id, set: x.set, number: x.number, key: z.wahl ? (w.zeigt || 'n') : w.key, n: w.n };
            });
        });
        tauschPause = true;
        try {
            const ok = await deckSchreiben(f.liste0, f.weg, wahl);
            if (!ok) { f.laeuft = false; if (fenster === f) fensterZeichnen(); return; }
            if (f.weg === 'aufnehmen') {
                f.karten.forEach(function (z) { (wahl[z.id] || []).forEach(function (w) { sammlungDazu(w, z.eintrag); }); });
            }
        } finally { tauschPause = false; }
        if (fenster === f) fensterSchliessen();
    }
    /** n Kopien dieser Fassung zur Sammlung — an denselben Platz, an dem das Kartenfenster zaehlt. */
    function sammlungDazu(w, eintrag) {
        const sk = sammlungsSchluessel(w, eintrag);
        if (w.key === 'n' || w.key === 'r') {
            const da = w.key === 'r' ? besitzReverseIn(sk) : besitzIn(sk);
            window.sammlungZahlSetzen(sk, da + w.n, w.key === 'r' ? 'reverse' : 'normal');
            return;
        }
        const pk = w.key === PLAY_STEMPEL ? prizePackSchluessel(w, eintrag) : null;
        if (pk) { window.sammlungZahlSetzen(pk, besitzIn(pk) + w.n, 'normal'); return; }
        window.sammlungVarianteSetzen(sk, w.key, sammlungWert(sk, w.key, null) + w.n);
    }

    function aktiveBox() { return aktiveId ? boxVon(aktiveId) : (boxen.length === 1 ? boxen[0] : null); }

    function aktivDrucken() {
        const a = aktivStand(aktiveBox());
        if (!a || typeof addCardToProxy !== 'function') return;
        let n = 0;
        a.zeilen.forEach(function (z) {
            if (z.proxy) { addCardToProxy(z.karte.name, z.druck.set, z.druck.number, z.proxy, true); n += z.proxy; }
        });
        toast(tx('abx.aktivGedruckt', { n: n }, '{n} Proxys liegen in der Druckliste.'), 'success');
    }

    /** Nur die Liste weg; die Karten bleiben in der Box, wie sie sind. */
    async function aktivLeeren() {
        const box = aktiveBox();
        if (!box || !box.aktiv) return;
        const frage = tx('abx.aktivLeerenFrage', null, 'Aktives Deck auflösen? Die Karten bleiben in der Box.');
        if (window.zeigeBestaetigung && !(await window.zeigeBestaetigung({ text: frage, ok: tx('abx.aktivLeerenOk', null, 'Auflösen') }))) return;
        const neu = Object.assign({}, box);
        delete neu.aktiv;
        await schreiben(neu);
        zeichnen();
    }

    // ── Oeffnen von aussen ──

    function oeffnen(id) {
        if (id) aktiveId = id;
        if (typeof openProfileSection === 'function') openProfileSection('archetypbox');
        else if (typeof switchProfileTab === 'function') switchProfileTab('archetypbox');
    }

    function waehlen(id) {
        aktiveId = id || null;
        if (!letztesErgebnis || letztesErgebnis.id !== id) letztesErgebnis = null;
        zeichnen();
    }

    // Wer sich ab- oder ummeldet, sieht nicht die Boxen des Vorgaengers.
    function abmelden() { boxen = []; boxenStand++; autoBox = null; autoBoxRot = null; autoBoxLegal = null; geladenFuer = null; aktiveId = null; letztesErgebnis = null; }
    if (window.auth && typeof window.auth.onAuthStateChanged === 'function') {
        try { window.auth.onAuthStateChanged(function (u) { if (!u || u.uid !== geladenFuer) abmelden(); }); }
        catch (_) { /* kein Beobachter */ }
    }

    document.addEventListener('languageChanged', function () {
        if (el('profile-archetypbox') && !el('profile-archetypbox').classList.contains('d-none')) zeichnen();
        uebersichtGezeichnet();
    });

    window.ArchetypBox = Object.assign({}, Logik, {
        // UI-54: die Kartenuebersicht benutzt dieselbe Marken-Rechnung (DA-28).
        marken: { kontext: markenKontext, druckMarke: druckMarke },
        hatBox: hatBox,
        boxenLaden: laden,
        uebersichtGezeichnet: uebersichtGezeichnet,
        ausUebersicht: ausUebersicht,
        profilOeffnen: profilOeffnen,
        oeffnen: oeffnen,
        waehlen: waehlen,
        status: status,
        anzahl: anzahl,
        druckAnzahl: druckAnzahl,
        auffuellen: fuellen,
        wunsch: wunsch,
        kopieren: kopieren,
        deckEinlegen: deckEinlegen, deckFertig: deckFertig, aktivDrucken: aktivDrucken, aktivLeeren: aktivLeeren,
        _dz: deckZahl, _dd: deckDruck, _df: deckFassung, _dplus: deckWeitere,
        cardmarketWants: cardmarketWants,
        fehltBild: fehltBild,
        _fe117: { tauschKappen: tauschKappen },
        _fe116: { bestandWerte: bestandWerte, bestandPasst: bestandPasst, zuKaufen: zuKaufen, bildRaster: bildRaster, bildMalen: bildMalen },
        wieder: wieder,
        wiederAlle: wiederAlle,
        ansicht: ansichtSetzen,
        filterKlappen: filterKlappen,
        reihe: reiheUmschalten,
        boxSuche: boxSucheSetzen,
        gruppeKlappen: gruppeKlappen,
        druckeOeffnen: druckeOeffnen,
        verteilung: verteilungOeffnen,
        verteilungSchliessen: fensterSchliessen,
        reinlegen: reinlegenKarte,
        alleReinlegen: alleReinlegen,
        _fz: fensterZaehler,
        _fzSetzen: fensterZahlSetzen,
        _fWunsch: fensterWunsch,
        _fTausch: fensterTausch,
        umziehen: umziehen,
        _fTauschPlus: fensterTauschPlus,
        tauschId: tauschId,
        variantenName: variantenName,
        variantenPreis: function (set, number, key) { const z = fassungVon(set, number, key); return z ? z[1] : null; },
        variantenLaden: variantenLaden,
        bestandOrt: bestandOrt, boxStellen: boxStellen, boxenBerechnen: boxenBerechnen, boxenUebernehmen: boxenUebernehmen, fassungen: fassungsWahl,
        variantenProdukt: function (set, number, key) { const z = fassungVon(set, number, key); return (z && z[2] && z[2].cm) || null; },
        _fGross: fassungGross, _fBoxWahl: boxWahlOeffnen, _fBoxMenge: boxMenge, _fBoxPacken: boxPacken, _fBoxZu: boxWahlSchliessen,
        _fAktion: fensterAktion,
        sammlungOeffnen: sammlungOeffnen,
        sammlungsZahl: sammlungsZahl,
        _fBox: fensterBoxWaehlen,
        _artwork: artworkWaehlen,
        entfernen: entfernenKarte,
        loeschen: loeschen,
        aktualisieren: aktualisieren,
        proxysDrucken: proxysDrucken,
        suchen: suchen,
        hinzufuegen: hinzufuegen,
        eigeneAnlegen: eigeneAnlegen,
        listeEinfuegen: listeEinfuegen,
        zusatzVorschlaege: zusatzVorschlaege,
        zusatzListe: zusatzListe,
        _zusatzBlock: zusatzBlock,
        zusatzHinzufuegen: zusatzHinzufuegen,
        zusatzEntfernen: zusatzEntfernen,
        zurNeuenBox: zurNeuenBox,
        _eintragAusUebersicht: eintragAusUebersicht
    });
})();
