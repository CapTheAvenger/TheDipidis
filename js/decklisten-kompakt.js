/**
 * Das kompakte Format der Decklisten je Spieler (SC-78, 24.12.2026).
 *
 * data/tournament_decklists_per_player_<META>_<JJJJ-MM>.txt — als CSV stand je
 * KARTE eine Zeile, und jede wiederholte Turnier, Spieler, Platz, Archetyp und
 * Bilanz. Hier steht jede Karte einmal je Datei und jedes Deck in einer Zeile:
 *
 *   #decklisten-kompakt 1
 *   S <alle Spalten in der Reihenfolge der CSV>
 *   K <Kartenspalten>      danach: k <Werte>   = Karte 0, 1, 2 …
 *   D <Deckspalten>        danach: d <Werte> <Nr:Anzahl Nr:Anzahl …>
 *   E <Zahl der Kartenzeilen>   Schlusszeile; fehlt sie, ist die Datei abgeschnitten
 *
 * Getrennt wird mit Tabulator; \t, \n, \r und \ im Wert sind maskiert. Der Weg
 * CSV -> kompakt -> CSV ist verlustfrei, samt Reihenfolge. Geschrieben wird nur
 * in scripts/per_player_auszuege.py; dieser Leser gilt fuer Browser UND Node
 * (scripts/per-player-auszuege.js).
 */
(function (wurzel, bau) {
    const k = bau();
    if (typeof module === 'object' && module.exports) module.exports = k;
    else wurzel.DecklistenKompakt = k;
})(typeof window !== 'undefined' ? window : globalThis, function () {
    'use strict';
    const KENNUNG = '#decklisten-kompakt 1';
    const ZEICHEN = { t: '\t', n: '\n', r: '\r', '\\': '\\' };

    function klar(s) {
        return s.indexOf('\\') < 0 ? s : s.replace(/\\([tnr\\])/g, (_, c) => ZEICHEN[c]);
    }

    /** Ruft jeDeck(deckWerte, karten, kopf) je Deckzeile; karten = [[kartenWerte, anzahl], …]. */
    function decks(text, jeDeck) {
        const kopf = { spalten: null, karte: null, deck: null };
        const karten = [];
        let von = 0;
        let n = 0;
        let soll = null;
        let erste = true;
        while (von < text.length) {
            let bis = text.indexOf('\n', von);
            if (bis < 0) bis = text.length;
            const zeile = text.slice(von, bis);
            von = bis + 1;
            if (erste) {
                if (zeile.replace(/^\uFEFF/, '').trim() !== KENNUNG) throw new Error('kein kompakter Decklisten-Auszug: ' + zeile.slice(0, 60));
                erste = false;
                continue;
            }
            if (!zeile) continue;
            const f = zeile.split('\t');
            const art = f.shift();
            if (soll !== null) throw new Error('Zeilen hinter der Schlusszeile');
            if (art === 'd') {
                if (!kopf.karte || !kopf.deck) throw new Error('Kopfzeilen fehlen');
                const paare = f.pop();
                const liste = paare ? paare.split(' ').map((p) => {
                    const i = p.indexOf(':');
                    const karte = karten[+p.slice(0, i)];
                    if (!karte) throw new Error('Karte ' + p + ' fehlt im Auszug');
                    return [karte, p.slice(i + 1)];
                }) : [];
                n += liste.length;
                jeDeck(f.map(klar), liste, kopf);
            } else if (art === 'k') karten.push(f.map(klar));
            else if (art === 'S') kopf.spalten = f;
            else if (art === 'K') kopf.karte = f;
            else if (art === 'D') kopf.deck = f;
            else if (art === 'E') soll = +f[0];
            else throw new Error('unbekannte Zeilenart ' + art);
        }
        if (erste || !kopf.spalten) throw new Error('leerer Decklisten-Auszug');
        if (soll !== n) throw new Error('Decklisten-Auszug abgeschnitten: ' + n + ' Zeilen gelesen, Schlusszeile sagt ' + soll);
        return kopf;
    }

    /** Eine Zeile je Karte wie in der CSV, als Objekt. `felder` begrenzt die Spalten. */
    function jedeZeile(text, felder, je) {
        let plan = null;
        decks(text, (d, liste, kopf) => {
            if (!plan) {
                const will = felder || kopf.spalten;
                const fehlt = will.find((s) => !kopf.spalten.includes(s));
                if (fehlt) throw new Error('Spalte ' + fehlt + ' fehlt');
                plan = will.map((s) => (s === 'count' ? [s, 0, 0]
                    : kopf.karte.includes(s) ? [s, 1, kopf.karte.indexOf(s)] : [s, 2, kopf.deck.indexOf(s)]));
            }
            for (const [karte, anzahl] of liste) {
                const o = {};
                for (const [s, art, i] of plan) o[s] = art === 0 ? anzahl : (art === 1 ? karte[i] : d[i]);
                je(o);
            }
        });
    }

    function zeilen(text, felder) {
        const aus = [];
        jedeZeile(text, felder, (o) => aus.push(o));
        return aus;
    }

    return { KENNUNG, decks, jedeZeile, zeilen };
});
