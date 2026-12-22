/*
 * FE-66: Rechenkern des Starthand-Simulators (Entwurf C, Hausi 22.12.2026).
 *
 * Spielt ein Deck viele tausend Mal allein aus: Starthand mit Mulligan, sechs
 * Preiskarten beiseite, eine Karte je Zug. Mit `suchkarten` werden die Karten
 * gespielt, die SUCHKARTEN kennt — sonst zaehlt nur, was gezogen wird.
 * Ohne DOM: dieselbe Datei laeuft im Web Worker (js/combo-worker.js), auf der
 * Seite als Rueckfall ohne Worker und im Test. EIN Kern, keine Zweitfassung.
 *
 * Karte: { name, basis: true|false|null, pokemon, energie, hp, regelbox, such }
 *   basis null = Kartendatenbank fehlt; dann laeuft die Rechnung ohne
 *   Mulligan-Regel und sagt es (`grund`).
 *   such = Art aus SUCHKARTEN oder ''. Erkannt wird sie ueber Set und Nummer
 *   samt der anderen Drucke derselben Karte, nie ueber den Namen.
 *
 * Mulligan (20.08.2026): eine Hand ohne Basis-Pokemon gibt es im Spiel nicht.
 * Die Regel macht die Zahl KLEINER — eine Hand, die ein Basis-Pokemon enthalten
 * muss, hat einen Platz weniger fuer die Zielkarte (60 Karten, 9 Basics, 4 Ziele:
 * 40,0 % -> 37,5 %, gemessen ueber je 400.000 Ziehungen).
 */
(function (wurzel) {
    'use strict';
    const STARTHAND = 7;
    const PREISE = 6;
    const MULLIGAN_MAX = 100;   // Sicherheitsnetz gegen eine Endlosschleife

    // Ein Druck je Karte; die uebrigen findet der Aufrufer ueber die Kartendatenbank.
    const SUCHKARTEN = {
        'TEF-144': 'poffin',     // Buddy-Buddy Poffin: bis zu 2 Basis-Pokemon mit hoechstens 70 KP auf die Bank
        'MEG-131': 'ultraball',  // Ultra Ball: 2 andere Handkarten ablegen, 1 Pokemon suchen
        'POR-81': 'pokepad',     // Poke Pad: 1 Pokemon ohne Regelbox suchen
        'MEG-119': 'lillie',     // Lillie's Determination: Hand ins Deck, 6 ziehen (8 bei 6 Preiskarten)
        'SCR-133': 'crispin',    // Crispin: bis zu 2 Basis-Energien verschiedener Typen, 1 auf die Hand, 1 anlegen
    };

    /**
     * opts: { deck, ziele: [Name…] (alle muessen da sein), zuege, iterationen,
     *         suchkarten, beginnt: 'first'|'second', zufall }
     * Liefert { quote: [Starthand, Zug 1 … Zug n] in %, mulliganRate, mulliganAngewendet, grund }.
     */
    function simuliere(opts) {
        const zufall = opts.zufall || Math.random;
        const zuege = opts.zuege === undefined ? 3 : opts.zuege;
        const iter = opts.iterationen || 10000;
        const first = opts.beginnt !== 'second';
        const ziele = Array.from(new Set(opts.ziele || []));
        const deck = (opts.deck || []).map(function (k) {
            return Object.assign({}, k, { ziel: ziele.indexOf(k.name) });
        });
        const n = deck.length;
        const unbekannt = deck.some(function (k) { return k.basis !== true && k.basis !== false; });
        const hatBasis = deck.some(function (k) { return k.basis === true; });
        const mulligan = !unbekannt && hatBasis;
        const grund = unbekannt ? 'kartendaten-fehlen' : (hatBasis ? '' : 'keine-basis');
        const mitSuche = !!opts.suchkarten;
        const treffer = new Array(zuege + 1).fill(0);
        let gezogen = 0;
        let verworfen = 0;

        const mische = function (a) {
            for (let i = a.length - 1; i > 0; i--) {
                const j = Math.floor(zufall() * (i + 1));
                const t = a[i]; a[i] = a[j]; a[j] = t;
            }
            return a;
        };

        for (let it = 0; it < iter; it++) {
            let stapel = null;
            let hand = null;
            const versuche = mulligan ? MULLIGAN_MAX : 1;
            for (let v = 0; v < versuche; v++) {
                stapel = mische(deck.slice());
                hand = stapel.splice(0, STARTHAND);
                gezogen++;
                if (!mulligan || hand.some(function (k) { return k.basis === true; })) break;
                verworfen++;
            }
            if (n >= STARTHAND + PREISE) stapel.splice(0, PREISE);
            const imSpiel = [];   // auf der Bank oder angelegt: zaehlt als vorhanden

            const fehlt = function (z) {
                return !hand.some(function (k) { return k.ziel === z; }) && !imSpiel.some(function (k) { return k.ziel === z; });
            };
            const komplett = function () { return ziele.every(function (_, z) { return !fehlt(z); }); };
            /** Eine fehlende Zielkarte aus dem Deck nehmen, die `passt`; danach wird gemischt. */
            const suche = function (passt) {
                const i = stapel.findIndex(function (k) { return k.ziel >= 0 && passt(k) && fehlt(k.ziel); });
                if (i < 0) return null;
                const k = stapel.splice(i, 1)[0];
                mische(stapel);
                return k;
            };
            const kann = function (passt) { return stapel.some(function (k) { return k.ziel >= 0 && passt(k) && fehlt(k.ziel); }); };
            // Eine Suchkarte, die selbst gesucht ist, bleibt liegen, solange es die einzige auf der Hand ist.
            const aufHand = function (art) {
                return hand.findIndex(function (k, i) {
                    return k.such === art && (k.ziel < 0 || hand.some(function (l, j) { return j !== i && l.ziel === k.ziel; }));
                });
            };

            let supporterZug = 0;
            const spiele = function (zug) {
                const fuerPoffin = function (k) { return k.basis === true && k.hp > 0 && k.hp <= 70; };
                const fuerPad = function (k) { return k.pokemon && !k.regelbox; };
                const fuerBall = function (k) { return !!k.pokemon; };
                const fuerCrispin = function (k) { return !!k.energie; };
                for (;;) {
                    if (komplett()) return;
                    let i = aufHand('poffin');
                    if (i >= 0 && kann(fuerPoffin)) {
                        hand.splice(i, 1);
                        for (let x = 0; x < 2; x++) { const k = suche(fuerPoffin); if (k) imSpiel.push(k); }
                        continue;
                    }
                    i = aufHand('pokepad');
                    if (i >= 0 && kann(fuerPad)) {
                        hand.splice(i, 1);
                        hand.push(suche(fuerPad));
                        continue;
                    }
                    i = aufHand('ultraball');
                    if (i >= 0 && kann(fuerBall)) {
                        // Abgelegt wird nur, was weder Ziel noch Suchkarte ist.
                        const abwurf = [];
                        hand.forEach(function (k, j) { if (j !== i && k.ziel < 0 && !k.such) abwurf.push(j); });
                        if (abwurf.length >= 2) {
                            hand = hand.filter(function (_, j) { return j !== i && j !== abwurf[0] && j !== abwurf[1]; });
                            hand.push(suche(fuerBall));
                            continue;
                        }
                    }
                    // Ein Supporter je Zug; wer beginnt, spielt in Zug 1 keinen.
                    if (supporterZug === zug || (first && zug === 1)) return;
                    i = aufHand('crispin');
                    if (i >= 0 && kann(fuerCrispin)) {
                        hand.splice(i, 1);
                        supporterZug = zug;
                        imSpiel.push(suche(fuerCrispin));
                        const zwei = suche(fuerCrispin);
                        if (zwei) hand.push(zwei);
                        continue;
                    }
                    i = aufHand('lillie');
                    // Nur, wenn dabei keine Zielkarte zurueck ins Deck ginge.
                    if (i >= 0 && !hand.some(function (k) { return k.ziel >= 0; })) {
                        hand.splice(i, 1);
                        supporterZug = zug;
                        stapel = mische(stapel.concat(hand));
                        hand = stapel.splice(0, 8);   // allein ausgespielt liegen immer noch alle 6 Preiskarten
                        continue;
                    }
                    return;
                }
            };

            if (komplett()) treffer[0]++;
            for (let zug = 1; zug <= zuege; zug++) {
                if (stapel.length) hand.push(stapel.shift());
                if (mitSuche) spiele(zug);
                if (komplett()) treffer[zug]++;
            }
        }
        return {
            quote: treffer.map(function (x) { return x / iter * 100; }),
            mulliganRate: gezogen ? verworfen / gezogen * 100 : 0,
            mulliganAngewendet: mulligan,
            grund: grund,
        };
    }

    /**
     * Die Tabelle: nur gezogen, First, Second. Ohne Suchkarte im Deck sind alle
     * drei Spalten dieselbe Rechnung — nicht drei Zufallslaeufe mit Rauschen.
     */
    function tabelle(deck, ziele, iterationen, zufall) {
        const lauf = function (extra) {
            return simuliere(Object.assign({ deck: deck, ziele: ziele, iterationen: iterationen, zufall: zufall }, extra));
        };
        const gezogen = lauf({});
        const such = deck.some(function (k) { return !!k.such; });
        const mitFirst = such ? lauf({ suchkarten: true, beginnt: 'first' }) : gezogen;
        const mitSecond = such ? lauf({ suchkarten: true, beginnt: 'second' }) : gezogen;
        // Die Starthand ist in allen drei Spalten dieselbe Frage — dieselbe Zahl.
        const mitStart = function (r) { return [gezogen.quote[0]].concat(r.quote.slice(1)); };
        return { gezogen: gezogen.quote, first: mitStart(mitFirst), second: mitStart(mitSecond), suchkarten: such,
            mulliganRate: gezogen.mulliganRate, mulliganAngewendet: gezogen.mulliganAngewendet, grund: gezogen.grund };
    }

    const api = { simuliere: simuliere, tabelle: tabelle, SUCHKARTEN: SUCHKARTEN };
    if (typeof module !== 'undefined' && module.exports) module.exports = api;
    else wurzel.StarthandKern = api;
})(typeof self !== 'undefined' ? self : globalThis);
