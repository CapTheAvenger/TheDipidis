// =============================================================
// STARTHAND SIMULATOR (Draw Tester)
// =============================================================

let _simulatorDeck = [];   // flattened + shuffled deck
let _simulatorHand = [];   // cards currently on hand
/* FE-46 (03.10.2026, Tiefenanalyse F-19): wie am Tisch — 7 Karten Starthand,
   dann 6 Preiskarten beiseite; gezogen wird danach von Karte 14 an. Vorher
   stand „Deck: 53 verbleibend" statt 47, und Haende ohne Basis-Pokemon
   kamen kommentarlos. */
const SIM_PREISKARTEN = 6;
let _simulatorNaechste = 0; // Index der naechsten Karte im Stapel
let _simulatorPreisBeiseite = false;
let _comboTargets  = [];   // selected target card names for combo calc

// -------------------------------------------------------
// Public entry point – called by onclick buttons in HTML
// -------------------------------------------------------
function openDrawSimulator(source) {
    const deckObj = source === 'cityLeague'  ? (window.cityLeagueDeck  || {})
                  : source === 'currentMeta' ? (window.currentMetaDeck || {})
                  : source === 'pastMeta'    ? (window.pastMetaDeck    || {})
                  : {};

    const totalCards = Object.values(deckObj).reduce((s, c) => s + c, 0);
    if (totalCards === 0) {
        showToast(t('pt.deckEmpty'), 'warning');
        return;
    }

    // Flatten {deckKey: count} → [{name, imageUrl}, ...] (one entry per copy)
    _simulatorDeck = [];
    for (const [deckKey, count] of Object.entries(deckObj)) {
        if (!count || count <= 0) continue;

        let cardName = deckKey;
        let imageUrl = 'images/card-back.png';

        // Parse "CardName (SET NUM)" format
        const setMatch = deckKey.match(/^(.+?)\s+\(([A-Z0-9-]+)\s+([A-Z0-9-]+)\)$/);
        if (setMatch) {
            cardName = setMatch[1];
            const cardData = _simFindCard(setMatch[2], setMatch[3]);
            if (cardData && cardData.image_url) imageUrl = cardData.image_url;
        } else {
            // Legacy name-only key
            const cardData = window.allCardsDatabase &&
                             window.allCardsDatabase.find(c => c.name === cardName);
            if (cardData && cardData.image_url) imageUrl = cardData.image_url;
        }

        // Ist das ein Basis-Pokemon? Ohne diese Angabe kann der
        // Kombo-Rechner die Mulligan-Regel nicht anwenden — siehe die
        // lange Notiz bei _calculateComboChanceSync().
        //
        // null heisst "unbekannt", nicht "nein": wenn die Kartendatenbank
        // noch nicht geladen ist, darf die Regel nicht auf einer
        // geratenen Null stehen.
        const istBasis = _simIstBasis(deckKey, cardName);
        const merkmale = _simMerkmale(setMatch ? _simFindCard(setMatch[2], setMatch[3])
            : (window.allCardsDatabase || []).find(c => c.name === cardName));

        for (let i = 0; i < count; i++) {
            _simulatorDeck.push(Object.assign({ name: cardName, imageUrl, basis: istBasis }, merkmale));
        }
    }

    document.getElementById('drawSimulatorModal').style.display = 'flex';
    if (window.HintergrundSperre) window.HintergrundSperre.sperren('ziehsimulator');
    _comboTargets = [];
    drawNewHand();
    _populateComboDropdowns();
    _renderComboTargets();
    _comboErgebnisLeeren();
}

/** Alle Drucke der Karte (SET-Nr), damit Suchkarten ueber Set und Nummer erkannt werden, nicht ueber den Namen. */
function _simDruckFamilie(schluessel) {
    const [set, nummer] = schluessel.split('-');
    const alle = new Set([schluessel]);
    if (typeof getInternationalPrintsForCard === 'function') {
        (getInternationalPrintsForCard(set, nummer) || []).forEach(p => alle.add(`${p.set}-${p.number}`));
    }
    return alle;
}

/**
 * FE-66: was der Rechenkern ueber eine Karte wissen muss. `such` nennt die Art
 * der Suchkarte (js/starthand-kern.js); Night Stretcher ist bekannt, wird aber
 * nicht gespielt — das steht unter dem Ergebnis.
 */
function _simMerkmale(karte) {
    if (!karte) return { pokemon: false, energie: false, hp: null, regelbox: false, such: '', stretcher: false };
    const typ = String(karte.type || '');
    const name = String(karte.name_en || karte.name || '');
    const druck = `${karte.set}-${karte.number}`;
    const arten = (window.StarthandKern && window.StarthandKern.SUCHKARTEN) || {};
    const suchDruck = Object.keys(arten).find(k => _simDruckFamilie(k).has(druck));
    return {
        pokemon: !/Energy|Item|Supporter|Stadium|Tool|Technical Machine/.test(typ) && typ !== '',
        energie: typ === 'Basic Energy',
        hp: parseInt(karte.hp, 10) || null,
        regelbox: /\s(ex|EX|GX|V|VMAX|VSTAR|V-UNION|LEGEND)$|◇|^Radiant /.test(name),
        such: suchDruck ? arten[suchDruck] : '',
        stretcher: _simDruckFamilie('ASC-196').has(druck),
    };
}

/**
 * Basis-Pokemon oder nicht — aus derselben Quelle und mit demselben
 * Weg wie updateOpeningHandStats() in js/app-features.js: type === 'Basic'
 * in window.allCardsDatabase, erst ueber (Set, Nummer), dann ueber den
 * Namen.
 *
 * Rueckgabe true / false / null. null heisst ausdruecklich "unbekannt":
 * ohne geladene Kartendatenbank waere jedes false geraten, und auf einer
 * geratenen Null darf keine Mulligan-Regel stehen.
 */
function _simIstBasis(deckKey, cardName) {
    const db = window.allCardsDatabase;
    if (!Array.isArray(db) || !db.length) return null;
    const setMatch = String(deckKey).match(/\(([A-Z0-9-]+)\s+([^)]+)\)$/);
    if (setMatch) {
        const hit = (window.cardsBySetNumberMap
            && window.cardsBySetNumberMap[`${setMatch[1]}-${setMatch[2]}`])
            || db.find(c => c.set === setMatch[1] && c.number === setMatch[2]);
        if (hit) return hit.type === 'Basic';
    }
    const name = String(cardName || '').trim();
    const hit = db.find(c => c.name === name);
    if (hit) return hit.type === 'Basic';
    return null;
}

function closeDrawSimulator() {
    document.getElementById('drawSimulatorModal').style.display = 'none';
    if (window.HintergrundSperre) window.HintergrundSperre.freigeben('ziehsimulator');
}

// -------------------------------------------------------
// Card-image lookup helper
// -------------------------------------------------------
function _simFindCard(setCode, setNumber) {
    if (window.cardsBySetNumberMap) {
        const hit = window.cardsBySetNumberMap[`${setCode}-${setNumber}`];
        if (hit) return hit;
    }
    if (window.allCardsDatabase) {
        return window.allCardsDatabase.find(c => c.set === setCode && c.number === setNumber) || null;
    }
    return null;
}

// -------------------------------------------------------
// Core simulator actions
// -------------------------------------------------------
function drawNewHand() {
    _shuffleFisherYates(_simulatorDeck);
    _simulatorHand = _simulatorDeck.slice(0, 7);
    // Preiskarten nur, wenn das Deck dafuer reicht (7 + 6) — und erst NACH
    // dem Mulligan (FE-53, 06.10.2026: Regel — ohne Basis-Pokemon wird neu
    // gemischt, die Preise liegen dann noch nicht).
    _simulatorPreisBeiseite = _simulatorDeck.length >= 7 + SIM_PREISKARTEN
        && _simMulliganLage(_simulatorHand) !== 'mulligan';
    _simulatorNaechste = _simulatorPreisBeiseite ? 7 + SIM_PREISKARTEN : _simulatorHand.length;
    _renderSimulatorHand();
}

function drawExtraCard() {
    if (_simulatorNaechste >= _simulatorDeck.length) {
        showToast(t('draw.noCardsLeft'), 'warning');
        return;
    }
    _simulatorHand.push(_simulatorDeck[_simulatorNaechste]);
    _simulatorNaechste += 1;
    _renderSimulatorHand();
}

/** Mulligan-Lage der Starthand: 'mulligan' (sicher kein Basis-Pokemon),
 *  'ok' (mind. eines), null (unbekannt — Kartendatenbank fehlt). */
function _simMulliganLage(hand) {
    const sieben = (hand || []).slice(0, 7);
    if (sieben.some(c => c && c.basis === true)) return 'ok';
    if (sieben.length && sieben.every(c => c && c.basis === false)) return 'mulligan';
    return null;
}

// Fisher-Yates shuffle (in-place)
if (typeof window !== 'undefined') window._simMulliganLage = _simMulliganLage;

function _shuffleFisherYates(arr) {
    for (let i = arr.length - 1; i > 0; i--) {
        const j = Math.floor(Math.random() * (i + 1));
        [arr[i], arr[j]] = [arr[j], arr[i]];
    }
}

// -------------------------------------------------------
// Render
// -------------------------------------------------------
function _renderSimulatorHand() {
    const grid = document.getElementById('simulatorHandGrid');
    if (!grid) return;
    grid.innerHTML = '';

    _simulatorHand.forEach((card, index) => {
        const img = document.createElement('img');
        img.src       = card.imageUrl;
        img.alt       = card.name;
        img.title     = card.name;
        img.className = 'simulator-card';
        img.style.animationDelay = `${index * 0.08}s`;
        img.onerror   = function () { this.src = 'images/card-back.png'; };
        grid.appendChild(img);
    });

    const remaining = Math.max(0, _simulatorDeck.length - _simulatorNaechste);
    const el = document.getElementById('simulatorDeckCount');
    if (el) el.innerText = remaining;

    let hinweis = document.getElementById('simulatorMulligan');
    if (!hinweis && grid.parentNode) {
        hinweis = document.createElement('p');
        hinweis.id = 'simulatorMulligan';
        hinweis.className = 'simulator-mulligan';
        grid.parentNode.insertBefore(hinweis, grid.nextSibling);
    }
    if (hinweis) {
        const lage = _simMulliganLage(_simulatorHand);
        const preis = _simulatorPreisBeiseite;
        hinweis.textContent = (lage === 'mulligan' ? t('draw.mulliganHinweis') + ' ' : '')
            + (preis ? t('draw.preisHinweis') : '');
    }
}

// -------------------------------------------------------
// Combo probability (Monte Carlo)
// -------------------------------------------------------

function _getUniqueDeckCardNames() {
    const unique = [...new Set(_simulatorDeck.map(c => c.name))];
    unique.sort((a, b) => a.localeCompare(b));
    return unique;
}

function _populateComboDropdowns() {
    const cardNames = _getUniqueDeckCardNames();
    for (let i = 1; i <= 4; i++) {
        const select = document.getElementById(`comboTarget${i}`);
        if (!select) continue;

        const currentValue = select.value;
        select.innerHTML = `<option value="">-- ${t('draw.selectTarget')} --</option>`;
        cardNames.forEach(name => {
            const option = document.createElement('option');
            option.value = name;
            option.textContent = name;
            select.appendChild(option);
        });

        if (currentValue && cardNames.includes(currentValue)) {
            select.value = currentValue;
        } else {
            select.value = '';
        }
    }
}

function onComboDropdownChange() {
    const selected = [];
    for (let i = 1; i <= 4; i++) {
        const value = document.getElementById(`comboTarget${i}`)?.value || '';
        if (value && !selected.includes(value)) selected.push(value);
    }

    if (selected.length > 4) {
        showToast(t('draw.max4Cards'), 'warning');
        return;
    }

    _comboTargets = selected;
    _renderComboTargets();
    _comboErgebnisLeeren();
}

function _renderComboTargets() {
    const container = document.getElementById('comboTargetBadges');
    if (!container) return;
    container.innerHTML = '';

    if (_comboTargets.length === 0) {
        container.innerHTML = `<span style="font-size:12px;color:#666;font-style:italic;">${t('draw.noCardsSelected')}</span>`;
        return;
    }

    _comboTargets.forEach(name => {
        // Ein Knopf, kein span: die Marke ist anklickbar, also muss sie
        // mit der Tastatur erreichbar sein und sich als Bedienelement
        // ansagen. Das Aussehen liegt in .draw-sim-combo-badge
        // (ui-components.css) statt in einer Stil-Zeichenkette hier.
        const badge = document.createElement('button');
        badge.type = 'button';
        badge.className = 'draw-sim-combo-badge';
        badge.title = t('draw.clickToRemove');
        badge.setAttribute('aria-label', name + ' — ' + t('draw.clickToRemove'));
        badge.textContent = name + ' ✕';
        badge.addEventListener('click', () => _removeComboTarget(name));
        container.appendChild(badge);
    });
}

// Die Marken versprachen seit jeher "zum Entfernen klicken" und riefen
// dabei _toggleComboTarget() auf - eine Funktion, die es in dieser
// Datei nie gab. Jeder Klick war ein ReferenceError in der Konsole und
// sonst nichts. Entfernen heisst zweierlei: aus der Liste raus UND das
// Auswahlfeld leeren, das den Namen gesetzt hat. Sonst holt der
// naechste onComboDropdownChange() ihn sofort zurueck.
function _removeComboTarget(name) {
    _comboTargets = _comboTargets.filter(n => n !== name);
    for (let i = 1; i <= 4; i++) {
        const select = document.getElementById(`comboTarget${i}`);
        if (select && select.value === name) select.value = '';
    }
    _renderComboTargets();
    _comboErgebnisLeeren();   // die alte Tabelle gehoert zu einer anderen Auswahl
}

function clearComboTargets() {
    _comboTargets = [];
    for (let i = 1; i <= 4; i++) {
        const select = document.getElementById(`comboTarget${i}`);
        if (select) select.value = '';
    }
    _renderComboTargets();
    _comboErgebnisLeeren();
}

const KOMBO_ITERATIONEN = 30000;
let _comboLauf = 0;   // nur der juengste Lauf darf seine Tabelle zeigen

function _comboErgebnisLeeren() {
    _comboLauf++;
    const el = document.getElementById('comboResultDisplay');
    if (el) el.innerHTML = '';
}

/** Rechnet im Web Worker; ohne Worker (oder wenn er scheitert) mit demselben Kern auf der Seite. */
function calculateComboChance(deck, targetCardNames) {
    if (!targetCardNames || targetCardNames.length === 0) return Promise.resolve(null);
    const karten = deck.map(c => ({ name: c.name, basis: typeof c.basis === 'boolean' ? c.basis : null,
        pokemon: !!c.pokemon, energie: !!c.energie, hp: c.hp || null, regelbox: !!c.regelbox, such: c.such || '' }));
    const synchron = () => window.StarthandKern.tabelle(karten, targetCardNames, KOMBO_ITERATIONEN);
    if (!window.Worker) return Promise.resolve(synchron());
    return new Promise((resolve) => {
        // Mit Versionsstempel: der Worker haengt an keinem <script>-Tag und
        // bekaeme sonst nie einen Cache-Bruch. Er reicht ihn an den Kern weiter.
        const worker = new Worker('js/combo-worker.js'
            + (window.APP_VERSION ? '?v=' + window.APP_VERSION : ''));
        worker.onmessage = function (e) {
            worker.terminate();
            resolve(e.data && !e.data.error ? e.data : synchron());
        };
        worker.onerror = function () {
            worker.terminate();
            resolve(synchron());
        };
        worker.postMessage({ deck: karten, targetCardNames: targetCardNames, iterations: KOMBO_ITERATIONEN });
    });
}

/** Die Tabelle „bis Ende von | nur gezogen | First | Second“ samt dem, was mitgerechnet ist. */
function _comboTabelleHtml(erg, deck) {
    const esc = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
    const prozent = (wert) => window.formatPercent(wert, 1);
    const kopf = ['draw.bisEnde', 'draw.nurGezogen', 'draw.first', 'draw.second']
        .map(k => `<th scope="col">${esc(t(k))}</th>`).join('');
    const zeilen = erg.gezogen.map((_, i) => `<tr><th scope="row">${esc(i ? t('draw.zug', { n: i }) : t('draw.starthand'))}</th>`
        + [erg.gezogen, erg.first, erg.second].map(sp => `<td>${prozent(sp[i])}</td>`).join('') + '</tr>').join('');
    const namen = Array.from(new Set(deck.filter(c => c.such).map(c => c.name)));
    const stretcher = deck.find(c => c.stretcher);
    const saetze = [
        namen.length ? t('draw.mitgerechnet', { karten: namen.join(', ') }) : t('draw.keineSuchkarte'),
        t(stretcher ? 'draw.nichtMitgerechnetStretcher' : 'draw.nichtMitgerechnet', { karte: stretcher ? stretcher.name : '' }),
        erg.mulliganAngewendet ? t('draw.mitMulligan', { p: window.formatPercent(erg.mulliganRate || 0, 0) })
            : t(erg.grund === 'keine-basis' ? 'draw.ohneMulliganBasis' : 'draw.ohneMulliganDaten'),
    ];
    return `<table class="combo-tabelle"><thead><tr>${kopf}</tr></thead><tbody>${zeilen}</tbody></table>`
        + `<p class="combo-result-hinweis">${saetze.map(esc).join(' ')}</p>`;
}

function runComboCalculation() {
    if (_comboTargets.length === 0) {
        showToast(t('draw.selectAtLeastOne'), 'warning');
        return;
    }
    const display = document.getElementById('comboResultDisplay');
    if (display) display.textContent = t('draw.calculating');
    const lauf = ++_comboLauf;
    const deck = _simulatorDeck.slice();
    calculateComboChance(deck, _comboTargets).then(erg => {
        if (!display || !erg || lauf !== _comboLauf) return;
        display.innerHTML = _comboTabelleHtml(erg, deck);
    });
}
