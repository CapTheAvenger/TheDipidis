if (!window.__firebaseRuntimeInitialized) {
  throw new Error('Firebase not initialized! Ensure firebase-config.js is loaded first.');
}
/**
 * User Collection Management
 * ==========================
 * Track owned cards, wishlist, and deck building
 */

// escapeHtml is now provided globally by app-utils.js (window.escapeHtml).
// Local fallback kept for safety if load order changes.
if (typeof escapeHtml !== 'function') {
  function escapeHtml(value) {
    return String(value || '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  }
}

// Deck-action overflow menu — opens the "more actions" popover next to the
// ⋯ button on a saved-deck row. Closes any other open overflow first so
// only one is visible at a time. The click-outside listener at the bottom
// of this block dismisses the popover when the user clicks elsewhere.
function toggleDeckOverflow(menuId) {
  const menu = document.getElementById(menuId);
  if (!menu) return;
  // Close any other open overflows so only one is visible at a time.
  document.querySelectorAll('.deck-overflow-menu.deck-overflow-menu--open').forEach(other => {
    if (other.id !== menuId) {
      other.classList.remove('deck-overflow-menu--open');
      other.setAttribute('aria-hidden', 'true');
      const trig = other.previousElementSibling;
      if (trig && trig.classList && trig.classList.contains('deck-btn-overflow')) {
        trig.setAttribute('aria-expanded', 'false');
      }
    }
  });
  const isOpen = menu.classList.toggle('deck-overflow-menu--open');
  menu.setAttribute('aria-hidden', String(!isOpen));
  const trigger = menu.previousElementSibling;
  if (trigger && trigger.classList && trigger.classList.contains('deck-btn-overflow')) {
    trigger.setAttribute('aria-expanded', String(isOpen));
  }
}
function closeDeckOverflow(menuId) {
  const menu = document.getElementById(menuId);
  if (!menu) return;
  menu.classList.remove('deck-overflow-menu--open');
  menu.setAttribute('aria-hidden', 'true');
  const trigger = menu.previousElementSibling;
  if (trigger && trigger.classList && trigger.classList.contains('deck-btn-overflow')) {
    trigger.setAttribute('aria-expanded', 'false');
  }
}
window.toggleDeckOverflow = toggleDeckOverflow;
window.closeDeckOverflow  = closeDeckOverflow;
document.addEventListener('click', function(e) {
  // Click outside any open deck-overflow menu → close them.
  const opens = document.querySelectorAll('.deck-overflow-menu.deck-overflow-menu--open');
  if (!opens.length) return;
  opens.forEach(menu => {
    const wrap = menu.closest('.deck-overflow-wrap');
    if (wrap && !wrap.contains(e.target)) {
      menu.classList.remove('deck-overflow-menu--open');
      menu.setAttribute('aria-hidden', 'true');
      const trigger = menu.previousElementSibling;
      if (trigger && trigger.classList && trigger.classList.contains('deck-btn-overflow')) {
        trigger.setAttribute('aria-expanded', 'false');
      }
    }
  });
});

/* UI-114 (Hausi, 05.10.2026): "Post/Post-Seite nur fuer mein Konto". Nur Anzeige,
 * keine Sicherheitsgrenze — die Firebase-Uid ist kein Geheimnis. */
const DS_BETREIBER_UID = 'SUSCeMi8oSd7likomxIC6z3qAqf2';
function dsIstBetreiber() {
  try { return !!(window.auth && window.auth.currentUser && window.auth.currentUser.uid === DS_BETREIBER_UID); }
  catch (_) { return false; }
}
window.dsIstBetreiber = dsIstBetreiber;

function escapeJsSingleQuoted(value) {
  return String(value)
    .replace(/\\/g, '\\\\')
    .replace(/'/g, "\\'")
    .replace(/\r/g, '\\r')
    .replace(/\n/g, '\\n');
}

// Shared helper: lookup card by set+number via the global cardIndexBySetNumber Map
// (the function getIndexedCardBySetNumber lives inside app-city-league.js and is NOT on window)
function _lookupCardBySetNumber(setCode, number) {
  const idx = window.cardIndexBySetNumber;
  if (!(idx instanceof Map) || idx.size === 0) return null;
  const s = String(setCode || '').toUpperCase().trim();
  const n = String(number || '').trim();
  if (!s || !n) return null;
  return idx.get(`${s}-${n}`)
    || idx.get(`${s}-${(n.replace(/^0+/, '') || '0')}`)
    || idx.get(`${s}-${(n.replace(/^0+/, '') || '0').padStart(3, '0')}`)
    || null;
}

// One-time migration of the first Prize Pack identity shape.
//
// Stamped prints were originally keyed "Name|PPS{series}|{number}". That is not
// unique — a Prize Pack series spans several sets, so 26 card pairs collided
// (ASC-150 Dratini vs JTG-150 Levincia). The id now carries the base set:
// "Name|PPS{series}{baseSet}|{number}". Entries written under the old shape
// would otherwise be orphaned: still stored, never resolvable, invisible.
//
// The remap is unambiguous — (series, number, name) identifies exactly one of
// the 225 prints, verified against data/prizepack_official_images.json.
// Idempotent: once no legacy key remains it does nothing.
async function migrateLegacyPrizePackKeys() {
  const idx = window.prizePackImagesIndex;
  if (!idx || typeof idx !== 'object') return 0;

  // (series|number|lowercased name) -> base set
  const lookup = new Map();
  for (const [k, e] of Object.entries(idx)) {
    const dash = k.indexOf('-');
    if (dash < 0 || !e || !e.series) continue;
    const baseSet = k.slice(0, dash);
    const num = k.slice(dash + 1);
    const nm = String(e.name_en || e.name_de || '').toLowerCase().trim();
    lookup.set(`${e.series}|${num}|${nm}`, baseSet);
  }
  if (!lookup.size) return 0;

  const LEGACY = /^PPS(\d+)$/;
  const remapKey = (cardId) => {
    if (typeof cardId !== 'string') return null;
    const parts = cardId.split('|');
    if (parts.length !== 3) return null;
    const m = LEGACY.exec(parts[1]);
    if (!m) return null;  // already migrated, or not a Prize Pack key
    const baseSet = lookup.get(`${m[1]}|${parts[2]}|${parts[0].toLowerCase().trim()}`);
    return baseSet ? `${parts[0]}|PPS${m[1]}${baseSet}|${parts[2]}` : null;
  };

  const migrateSetMap = (setRef, countsRef) => {
    const moves = [];
    if (setRef instanceof Set) {
      for (const id of Array.from(setRef)) {
        const next = remapKey(id);
        if (next) moves.push([id, next]);
      }
    }
    for (const [oldId, newId] of moves) {
      setRef.delete(oldId); setRef.add(newId);
      if (countsRef instanceof Map && countsRef.has(oldId)) {
        countsRef.set(newId, countsRef.get(oldId));
        countsRef.delete(oldId);
      }
    }
    return moves.length;
  };

  const moved =
    migrateSetMap(window.userCollection, window.userCollectionCounts) +
    migrateSetMap(window.userWishlist, window.userWishlistCounts) +
    migrateSetMap(window.userTradelist, window.userTradelistCounts);

  if (!moved) return 0;

  const user = auth.currentUser;
  if (user) {
    const payload = {};
    // Only write a counts map that is actually loaded: update() REPLACES the
    // field, so shipping "{}" because the Map happened to be missing would
    // silently reset every quantity to 1 on the next load.
    const put = (listKey, countsKey, set, counts) => {
      if (!(set instanceof Set)) return;
      payload[listKey] = [...set];
      if (counts instanceof Map) payload[countsKey] = Object.fromEntries(counts);
    };
    put('collection', 'collectionCounts', window.userCollection, window.userCollectionCounts);
    put('wishlist',   'wishlistCounts',   window.userWishlist,   window.userWishlistCounts);
    put('tradelist',  'tradelistCounts',  window.userTradelist,  window.userTradelistCounts);
    // update(), not set({merge:true}) — these maps are the full intended state.
    try {
      await updateUserDoc(payload);
    } catch (err) {
      console.error('[prizepack] key migration could not be persisted:', err);
      return 0;
    }
  }
  console.info(`[prizepack] migrated ${moved} legacy Prize Pack key(s) to the set-qualified id`);
  return moved;
}
window.migrateLegacyPrizePackKeys = migrateLegacyPrizePackKeys;

// Add card to collection (increment count, max 4)
// Firestore parses a dotted string key as a field PATH, so any cardId holding
// '[' or ']' throws "Paths must not contain '~', '*', '/', '[', or ']'" and the
// card can never be added. 58 cards are affected (e.g. "Unown [J]|LA|76",
// "ナッシー[Exeggutor]|EVO|109"), all of them browsable in the Card Database.
// A FieldPath with explicit segments is literal and accepts any character.
// Falls back to the dotted string if FieldPath is somehow unavailable, so this
// can never be worse than before.
function countFieldRef(...segments) {
  const FP = (typeof firebase !== 'undefined') && firebase.firestore && firebase.firestore.FieldPath;
  return FP ? new FP(...segments) : segments.join('.');
}

// update() replaces a map field outright — that is exactly what the clear /
// replace paths need (a merge of an empty map is a no-op, see clearCollection).
// But update() also rejects with 'not-found' when the profile document does not
// exist yet, which is possible if createUserProfile() failed silently at first
// sign-in. Falling back to set({merge:true}) in that one case creates the doc;
// there is nothing to overwrite, so the merge semantics are harmless there.
async function updateUserDoc(payload) {
  const user = auth.currentUser;
  if (!user) throw new Error('not signed in');
  const ref = db.collection('users').doc(user.uid);
  try {
    await ref.update(payload);
  } catch (err) {
    if (err && err.code === 'not-found') await ref.set(payload, { merge: true });
    else throw err;
  }
}
window.updateUserDoc = updateUserDoc;

/**
 * Ein Klick auf eine Sammlungsfunktion ohne Anmeldung.
 *
 * Gezaehlt am 18.08.2026 in der Kartendatenbank, ausgeloggt: 180 von 291
 * Knoepfen gehoeren zur Sammlung, zur Wunschliste oder zur Tauschliste.
 * Jeder davon hat auf einen Klick geantwortet mit
 *
 *     showNotification(t('toast.signInNeeded'), 'error')
 *
 * Drei Dinge daran sind falsch. Es ist kein Fehler, sondern eine
 * Voraussetzung — rote Meldung fuer "du bist nicht angemeldet" ist
 * dieselbe Sprache wie fuer "das ging schief". Die Meldung stand nur auf
 * Englisch, auf einer deutschsprachigen Seite. Und sie liess den Nutzer
 * dort stehen, wo er war: er weiss jetzt, dass er sich anmelden muss,
 * und muss den Weg dahin selbst suchen.
 *
 * Jetzt oeffnet derselbe Klick die Anmeldung. Wer sie wegklickt, ist da,
 * wo er vorher war.
 */
/* Kurzform von t() mit Rueckfalltext.
 *
 * Befund K (30.08.2026): von den fest verdrahteten showNotification-
 * Texten in dieser Datei standen 31 auf Englisch und 3 auf Deutsch —
 * derselbe Nutzer bekam je nach Knopf mal "Deck deleted", mal
 * "Ordner gelöscht". Alle laufen jetzt ueber i18n; der Rueckfalltext
 * bleibt der bisherige englische Wortlaut, damit ein fehlender
 * Schluessel nie den Schluesselnamen im Hinweis zeigt.
 */
function fcText(key, fallback) {
  if (typeof t === 'function') {
    const v = t(key);
    if (v && v !== key) return v;
  }
  return fallback;
}

function requireSignIn() {
  const user = (typeof auth !== 'undefined' && auth) ? auth.currentUser : null;
  if (user) return true;
  if (typeof window.showAuthModal === 'function') {
    window.showAuthModal('signin');
  } else if (typeof showNotification === 'function') {
    showNotification(
      (typeof getLang === 'function' && getLang() === 'de')
        ? 'Dafür musst du angemeldet sein.'
        : 'Please sign in to use this feature.',
      'info');
  }
  return false;
}
window.requireSignIn = requireSignIn;

/* FE-91 (16.12.2026, Hausi): die Sammlung zaehlt, was zu Hause liegt —
   „wenn ich 50 Kopien von der Karte zu Hause habe, dann soll ich eintragen,
   dass ich 50 habe“. Die alte Grenze 4 (Playset) gilt nur noch fuer Decks
   und Wunschliste, seit 28.12.2026 (FE-142) nicht mehr fuer die Tauschliste. 999 faengt Tippfehler ab. */
const SAMMLUNG_MAX = 999;

async function addToCollection(cardId) {
  if (!requireSignIn()) return;
  const user = auth.currentUser;

  const currentCount = window.userCollectionCounts ? (window.userCollectionCounts.get(cardId) || 0) : 0;
  if (currentCount >= SAMMLUNG_MAX) {
    showNotification(getLang() === 'de' ? `Höchstens ${SAMMLUNG_MAX} je Karte` : `Maximum ${SAMMLUNG_MAX} per card`, 'info');
    return;
  }

  const newCount = currentCount + 1;

  try {
    // Local-first, then persist WITHOUT awaiting. Awaiting the round-trip meant
    // that offline (or on a flaky mobile connection) the badge never moved and
    // no toast appeared, and because currentCount was re-read from the
    // un-updated map, three taps queued "count = 1" three times instead of
    // reaching 3. Same reasoning as the deck-save path further down this file.
    window.userCollection.add(cardId);
    if (!window.userCollectionCounts) window.userCollectionCounts = new Map();
    window.userCollectionCounts.set(cardId, newCount);
    updateCardUI(cardId);
    showNotification(getLang() === 'de'
      ? `Zur Sammlung hinzugefügt (${newCount}×)`
      : `Added to collection (${newCount}×)`, 'success');

    db.collection('users').doc(user.uid).update(
      'collection', firebase.firestore.FieldValue.arrayUnion(cardId),
      countFieldRef('collectionCounts', cardId), newCount
    ).catch(err => {
      // Eine echte Ablehnung durch den Server (NICHT offline — offline
      // schreibt Firestore in die Warteschlange und liefert spaeter nach).
      // Die optimistische Aenderung wird zurueckgenommen, damit die
      // Oberflaeche nie Besitz behauptet, den der Server verweigert hat.
      console.error('[collection] persist failed, reverting:', err);
      // RUECKNAHME: diesen einen Tipper abziehen — nicht den Zaehlerstand
      // zurueckspielen, den er beim Start gesehen hat. Zwei schnelle Tipper
      // auf dem Telefon schicken zwei Schreibvorgaenge gleichzeitig los;
      // spielt jede Ruecknahme ihre eigene Momentaufnahme zurueck, sagt die
      // Zaehlkarte am Ende 1, waehrend der Server 0 haelt.
      //
      // Die Zugehoerigkeit zur Menge wird aus dem zurueckgerechneten
      // Zaehlerstand ABGELEITET: >0 heisst besessen, 0 heisst nicht besessen.
      // Genau das war bis zum 07.09.2026 kaputt — dort hing die Loeschung an
      // einem je Tipper gemerkten `hadBefore`. Der zweite von zwei
      // gleichzeitigen Tippern sah die Karte durch die optimistische
      // Aenderung des ersten schon in der Menge, merkte sich
      // `hadBefore = true`, und seine Ruecknahme loeschte nichts: die Karte
      // galt als besessen, trug aber keine Anzahl. Nachgemessen mit zwei
      // addToCollection('Iono|PAL|185') ohne Warten dazwischen, beide
      // abgelehnt -> Zaehlkarte leer, Menge enthielt die Karte.
      //
      // WAS DAS ZUSICHERT und was nicht: Menge und Zaehlkarte sagen nach
      // jeder Ruecknahme dasselbe, egal wie viele Ruecknahmen sich
      // verschachteln (Zugehoerigkeit == Zaehlerstand > 0). Es sichert NICHT
      // zu, dass der Stand nach einem verschachtelten Hinzufuegen UND
      // Entfernen dem Server entspricht: das Entfernen nimmt selbst keine
      // Ruecknahme vor, sein Abzug und der hiesige koennen sich addieren.
      // Der naechste Ladevorgang raeumt das auf; ein widerspruechlicher
      // Zustand in der Oberflaeche tut es nicht.
      const counts = window.userCollectionCounts;
      const reverted = (counts.get(cardId) || 0) - 1;
      if (reverted > 0) {
        counts.set(cardId, reverted);
        window.userCollection.add(cardId);
      } else {
        counts.delete(cardId);
        window.userCollection.delete(cardId);
      }
      updateCardUI(cardId);
      showNotification(getLang() === 'de'
        ? 'Konnte nicht gespeichert werden'
        : 'Could not be saved', 'error');
      if (typeof filterCollection === 'function') filterCollection();
      else updateCollectionUI();
    });

    // Auto-decrement wishlist: if the card is on the wishlist, reduce by 1
    if (window.userWishlist && window.userWishlist.has(cardId)) {
      await removeFromWishlist(cardId);
    }
    
    // Update collection display and stats — go via filterCollection so
    // any active search/filter the user typed in #collection-search
    // survives the +/- click. Plain updateCollectionUI() would reset
    // both filter args to '' and snap the grid back to the full set.
    if (typeof filterCollection === 'function') filterCollection();
    else updateCollectionUI();

    // Update Meta Binder ownership visuals
    if (typeof refreshMetaBinderOwnership === 'function') refreshMetaBinderOwnership();
    if (typeof refreshCustomBinderOwnership === 'function') refreshCustomBinderOwnership();

    // Update button states only (no grid rebuild)
    if (typeof renderCardDatabase === 'function' && window.filteredCardsData) {
      renderCardDatabase(window.filteredCardsData, { scrollToTop: false, wishlistUpdate: true });
    }
  } catch (error) {
    console.error('Error adding to collection:', error);
    showNotification(fcText('notif.collectionError', 'Error updating collection'), 'error');
  }
}

// ── Reverse Holo als eigene Fassung (UI-165, Hausi 24.11.2026) ──────────
// Eigener Zaehler `collectionReverseCounts` neben `collectionCounts`; der
// bisherige Bestand gilt als Normal (Hausi: „ja“). Gleiche Grenze 4, gleicher
// Weg wie addToCollection: erst lokal, dann schreiben, bei Ablehnung genau
// diesen Tipper zuruecknehmen. Kein Eintrag in `collection` — die Liste
// fuehrt weiter, was als Normal im Besitz ist.
function _reverseZaehler() {
  if (!(window.userCollectionReverseCounts instanceof Map)) window.userCollectionReverseCounts = new Map();
  return window.userCollectionReverseCounts;
}
function _reverseNachAenderung() {
  if (typeof renderCardDatabase === 'function' && window.filteredCardsData) {
    renderCardDatabase(window.filteredCardsData, { scrollToTop: false, wishlistUpdate: true });
  }
}
async function addReverseToCollection(cardId) {
  if (!requireSignIn()) return;
  const user = auth.currentUser;
  const zaehler = _reverseZaehler();
  const vorher = zaehler.get(cardId) || 0;
  const de = getLang() === 'de';
  if (vorher >= SAMMLUNG_MAX) {
    showNotification(de ? `Höchstens ${SAMMLUNG_MAX} Reverse Holo je Karte` : `Maximum ${SAMMLUNG_MAX} reverse holos per card`, 'info');
    return;
  }
  const neu = vorher + 1;
  zaehler.set(cardId, neu);
  _reverseNachAenderung();
  showNotification(de ? `Reverse Holo in der Sammlung (${neu}×)` : `Reverse holo added (${neu}×)`, 'success');
  db.collection('users').doc(user.uid).update(
    countFieldRef('collectionReverseCounts', cardId), neu
  ).catch(err => {
    console.error('[collection] reverse persist failed, reverting:', err);
    const zurueck = (zaehler.get(cardId) || 0) - 1;
    if (zurueck > 0) zaehler.set(cardId, zurueck); else zaehler.delete(cardId);
    _reverseNachAenderung();
    showNotification(de ? 'Konnte nicht gespeichert werden' : 'Could not be saved', 'error');
  });
}
async function removeReverseFromCollection(cardId) {
  const user = auth.currentUser;
  if (!user) return;
  const zaehler = _reverseZaehler();
  const vorher = zaehler.get(cardId) || 0;
  if (vorher <= 0) return;
  const neu = vorher - 1;
  const de = getLang() === 'de';
  if (neu <= 0) {
    zaehler.delete(cardId);
    db.collection('users').doc(user.uid).update(
      countFieldRef('collectionReverseCounts', cardId), firebase.firestore.FieldValue.delete()
    ).catch(err => console.error('[collection] reverse remove failed:', err));
  } else {
    zaehler.set(cardId, neu);
    db.collection('users').doc(user.uid).update(
      countFieldRef('collectionReverseCounts', cardId), neu
    ).catch(err => console.error('[collection] reverse decrement failed:', err));
  }
  _reverseNachAenderung();
  showNotification(de
    ? (neu > 0 ? `Reverse Holo: ${neu}×` : 'Reverse Holo aus der Sammlung entfernt')
    : (neu > 0 ? `Reverse holo: ${neu}×` : 'Reverse holo removed'), 'success');
}
window.addReverseToCollection = addReverseToCollection;
window.removeReverseFromCollection = removeReverseFromCollection;

/**
 * FE-91: die Zahl direkt setzen (Eingabefeld im Kartenfenster der
 * Archetyp-Box). art 'normal' → collectionCounts (+ Liste `collection`),
 * 'reverse' → collectionReverseCounts. 0 entfernt den Eintrag. Oertlich
 * zuerst; lehnt der Server ab, kommt der alte Stand zurueck.
 */
function sammlungZahlSetzen(cardId, ziel, art) {
  if (!requireSignIn()) return false;
  const user = auth.currentUser;
  const reverse = art === 'reverse';
  const n = Math.max(0, Math.min(SAMMLUNG_MAX, Math.floor(Number(ziel)) || 0));
  if (reverse && !(window.userCollectionReverseCounts instanceof Map)) window.userCollectionReverseCounts = new Map();
  if (!reverse && !window.userCollectionCounts) window.userCollectionCounts = new Map();
  const zaehler = reverse ? window.userCollectionReverseCounts : window.userCollectionCounts;
  const vorher = zaehler.get(cardId) || 0;
  if (n === vorher) return true;
  const feld = reverse ? 'collectionReverseCounts' : 'collectionCounts';
  const anwenden = function (wert) {
    if (wert > 0) zaehler.set(cardId, wert); else zaehler.delete(cardId);
    if (!reverse && window.userCollection) {
      if (wert > 0) window.userCollection.add(cardId); else window.userCollection.delete(cardId);
    }
    if (typeof updateCardUI === 'function') updateCardUI(cardId);
  };
  anwenden(n);
  const args = n > 0
    ? (reverse ? [countFieldRef(feld, cardId), n]
               : ['collection', firebase.firestore.FieldValue.arrayUnion(cardId), countFieldRef(feld, cardId), n])
    : (reverse ? [countFieldRef(feld, cardId), firebase.firestore.FieldValue.delete()]
               : ['collection', firebase.firestore.FieldValue.arrayRemove(cardId), countFieldRef(feld, cardId), firebase.firestore.FieldValue.delete()]);
  const ref = db.collection('users').doc(user.uid);
  ref.update.apply(ref, args).catch(function (err) {
    console.error('[collection] set failed, reverting:', err);
    anwenden(vorher);
    showNotification(getLang() === 'de' ? 'Konnte nicht gespeichert werden' : 'Could not be saved', 'error');
  });
  return true;
}
window.sammlungZahlSetzen = sammlungZahlSetzen;

/**
 * FE-94: Varianten mit Muster oder Stempel (Reverse Energie, Reverse Team
 * Rocket, Play! Pokémon Stempel …) als eigener Zaehler je Karte:
 * collectionVariantCounts[cardId][schluessel]. Normal/Holo bleibt in
 * collectionCounts, der schlichte Reverse in collectionReverseCounts —
 * der bisherige Bestand wandert also nicht.
 */
function _variantenZaehler() {
  if (!(window.userCollectionVariantCounts instanceof Map)) window.userCollectionVariantCounts = new Map();
  return window.userCollectionVariantCounts;
}
/* FE-111 (Hausi 17.12.2026, Olini DRI 21 mit einer Reverse zeigte „0/4“):
   alles, was von diesem Print in der Sammlung liegt — Normal/Holo, Reverse
   und jede Variante (Pokeball-, Meisterball-Reverse, Stempel …). */
function sammlungGesamt(cardId) {
  const n = (window.userCollectionCounts instanceof Map && window.userCollectionCounts.get(cardId)) || 0;
  const r = (window.userCollectionReverseCounts instanceof Map && window.userCollectionReverseCounts.get(cardId)) || 0;
  const m = (window.userCollectionVariantCounts instanceof Map && window.userCollectionVariantCounts.get(cardId)) || {};
  let summe = (Number(n) || 0) + (Number(r) || 0);
  Object.keys(m).forEach(function (k) { summe += Number(m[k]) || 0; });
  return summe;
}
window.sammlungGesamt = sammlungGesamt;
function sammlungVarianteVon(cardId, schluessel) {
  const m = _variantenZaehler().get(cardId);
  return (m && m[schluessel]) || 0;
}
function sammlungVarianteSetzen(cardId, schluessel, ziel) {
  if (!requireSignIn()) return false;
  const user = auth.currentUser;
  const n = Math.max(0, Math.min(SAMMLUNG_MAX, Math.floor(Number(ziel)) || 0));
  const zaehler = _variantenZaehler();
  const vorher = sammlungVarianteVon(cardId, schluessel);
  if (n === vorher) return true;
  const anwenden = function (wert) {
    const m = Object.assign({}, zaehler.get(cardId) || {});
    if (wert > 0) m[schluessel] = wert; else delete m[schluessel];
    if (Object.keys(m).length) zaehler.set(cardId, m); else zaehler.delete(cardId);
    if (typeof updateCardUI === 'function') updateCardUI(cardId);
  };
  anwenden(n);
  const ref = db.collection('users').doc(user.uid);
  ref.update(countFieldRef('collectionVariantCounts', cardId, schluessel),
    n > 0 ? n : firebase.firestore.FieldValue.delete()).catch(function (err) {
    console.error('[collection] variant set failed, reverting:', err);
    anwenden(vorher);
    showNotification(getLang() === 'de' ? 'Konnte nicht gespeichert werden' : 'Could not be saved', 'error');
  });
  return true;
}
window.sammlungVarianteVon = sammlungVarianteVon;
window.sammlungVarianteSetzen = sammlungVarianteSetzen;

// Remove card from collection (decrement count)
async function removeFromCollection(cardId) {
  const user = auth.currentUser;
  if (!user) return;

  const currentCount = window.userCollectionCounts ? (window.userCollectionCounts.get(cardId) || 0) : 0;
  const newCount = currentCount - 1;

  try {
    // Local-first + FieldPath, same reasoning as addToCollection.
    if (newCount <= 0) {
      window.userCollection.delete(cardId);
      if (window.userCollectionCounts) window.userCollectionCounts.delete(cardId);
      db.collection('users').doc(user.uid).update(
        'collection', firebase.firestore.FieldValue.arrayRemove(cardId),
        countFieldRef('collectionCounts', cardId), firebase.firestore.FieldValue.delete()
      ).catch(err => console.error('[collection] remove failed:', err));
    } else {
      if (window.userCollectionCounts) window.userCollectionCounts.set(cardId, newCount);
      db.collection('users').doc(user.uid).update(
        countFieldRef('collectionCounts', cardId), newCount
      ).catch(err => console.error('[collection] decrement failed:', err));
    }

    updateCardUI(cardId);
    showNotification(getLang() === 'de'
      ? (newCount > 0 ? `Sammlung: ${newCount} Exemplare` : 'Aus Sammlung entfernt')
      : (newCount > 0 ? `Collection: ${newCount} copies` : 'Removed from collection'), 'success');

    // Update collection display and stats — preserve any active search
    // filter the user has in #collection-search (see addToCollection).
    if (typeof filterCollection === 'function') filterCollection();
    else updateCollectionUI();
    
    // Update Meta Binder ownership visuals
    if (typeof refreshMetaBinderOwnership === 'function') refreshMetaBinderOwnership();
    if (typeof refreshCustomBinderOwnership === 'function') refreshCustomBinderOwnership();

    // Update button states only (no grid rebuild)
    if (typeof renderCardDatabase === 'function' && window.filteredCardsData) {
      renderCardDatabase(window.filteredCardsData, { scrollToTop: false, wishlistUpdate: true });
    }
  } catch (error) {
    console.error('Error removing from collection:', error);
    showNotification(fcText('notif.collectionError', 'Error updating collection'), 'error');
  }
}

// Toggle card in collection (add-only from deck views, removes handled via collection UI)
async function toggleCollection(cardId) {
  // Always add (increment) — never remove from the + button
  await addToCollection(cardId);
}

// Add card to wishlist with a specific count (used by Meta Binder to set missing qty)
async function addToWishlistWithCount(cardId, count) {
  if (!requireSignIn()) return;
  const user = auth.currentUser;
  const qty = Math.max(1, Math.min(count, 4));
  try {
    await db.collection('users').doc(user.uid).update(
      'wishlist', firebase.firestore.FieldValue.arrayUnion(cardId),
      countFieldRef('wishlistCounts', cardId), qty
    );
    if (!window.userWishlist) window.userWishlist = new Set();
    window.userWishlist.add(cardId);
    if (!window.userWishlistCounts) window.userWishlistCounts = new Map();
    window.userWishlistCounts.set(cardId, qty);
    showNotification(fcText('notif.wishlistAdded', 'Added to wishlist ({n}x)').replace('{n}', qty), 'success');
    if (typeof filterWishlist === 'function') filterWishlist();
    else updateWishlistUI();
    if (typeof renderCardDatabase === 'function' && window.filteredCardsData) {
      renderCardDatabase(window.filteredCardsData, { scrollToTop: false, wishlistUpdate: true });
    }
    if (typeof refreshMetaBinderOwnership === 'function') refreshMetaBinderOwnership();
    if (typeof refreshCustomBinderOwnership === 'function') refreshCustomBinderOwnership();
  } catch (error) {
    console.error('Error adding to wishlist:', error);
    showNotification(fcText('notif.wishlistError', 'Error updating wishlist'), 'error');
  }
}

// Add card to wishlist (or increment count)
async function addToWishlist(cardId) {
  if (!requireSignIn()) return;
  const user = auth.currentUser;
  
  const currentCount = window.userWishlistCounts ? (window.userWishlistCounts.get(cardId) || 0) : 0;
  if (currentCount >= 4) {
    showNotification(fcText('notif.maxCopies', 'Maximum 4 copies per card'), 'info');
    return;
  }

  const newCount = currentCount + 1;

  try {
    await db.collection('users').doc(user.uid).update(
      'wishlist', firebase.firestore.FieldValue.arrayUnion(cardId),
      countFieldRef('wishlistCounts', cardId), newCount
    );
    
    if (!window.userWishlist) window.userWishlist = new Set();
    window.userWishlist.add(cardId);
    if (!window.userWishlistCounts) window.userWishlistCounts = new Map();
    window.userWishlistCounts.set(cardId, newCount);
    showNotification(fcText('notif.wishlistAdded', 'Added to wishlist ({n}x)').replace('{n}', newCount), 'success');

    // Update wishlist display — preserve any active search/set filter.
    if (typeof filterWishlist === 'function') filterWishlist();
    else updateWishlistUI();

    // Update button states only (no grid rebuild)
    if (typeof renderCardDatabase === 'function' && window.filteredCardsData) {
      renderCardDatabase(window.filteredCardsData, { scrollToTop: false, wishlistUpdate: true });
    }
  } catch (error) {
    console.error('Error adding to wishlist:', error);
    showNotification(fcText('notif.wishlistError', 'Error updating wishlist'), 'error');
  }
}

// Remove from wishlist (decrement count, remove if 0)
async function removeFromWishlist(cardId) {
  const user = auth.currentUser;
  if (!user) return;
  
  const currentCount = window.userWishlistCounts ? (window.userWishlistCounts.get(cardId) || 1) : 1;
  const newCount = currentCount - 1;

  try {
    if (newCount <= 0) {
      await db.collection('users').doc(user.uid).update(
        'wishlist', firebase.firestore.FieldValue.arrayRemove(cardId),
        countFieldRef('wishlistCounts', cardId), firebase.firestore.FieldValue.delete()
      );
      window.userWishlist.delete(cardId);
      if (window.userWishlistCounts) window.userWishlistCounts.delete(cardId);
    } else {
      await db.collection('users').doc(user.uid).update(
        countFieldRef('wishlistCounts', cardId), newCount
      );
      if (window.userWishlistCounts) window.userWishlistCounts.set(cardId, newCount);
    }
    showNotification(newCount > 0
      ? fcText('notif.wishlistCount', 'Wishlist: {n}x').replace('{n}', newCount)
      : fcText('notif.wishlistRemoved', 'Removed from wishlist'), 'success');

    // Update wishlist display — preserve any active search/set filter.
    if (typeof filterWishlist === 'function') filterWishlist();
    else updateWishlistUI();

    // Update button states only (no grid rebuild)
    if (typeof renderCardDatabase === 'function' && window.filteredCardsData) {
      renderCardDatabase(window.filteredCardsData, { scrollToTop: false, wishlistUpdate: true });
    }
  } catch (error) {
    console.error('Error removing from wishlist:', error);
  }
}

/* N-25 (07.10.2026): Entfernen ging nur ueber „−“ bis 0. Ein Knopf, der die
   Karte ganz von der Wunschliste nimmt — mit Rueckfrage und Kartennamen. */
async function wunschlisteKarteEntfernen(cardId, name) {
  const user = auth.currentUser;
  if (!user) return;
  const de = getLang() === 'de';
  const ok = (typeof zeigeBestaetigung === 'function')
    ? await zeigeBestaetigung({
        titel: de ? 'Von der Wunschliste entfernen' : 'Remove from wishlist',
        text: (de ? '„{n}“ ganz von der Wunschliste nehmen?' : 'Remove "{n}" from the wishlist?').replace('{n}', name || cardId),
        ok: de ? 'Entfernen' : 'Remove', gefaehrlich: true })
    : true;
  if (!ok) return;
  try {
    await db.collection('users').doc(user.uid).update(
      'wishlist', firebase.firestore.FieldValue.arrayRemove(cardId),
      countFieldRef('wishlistCounts', cardId), firebase.firestore.FieldValue.delete()
    );
    window.userWishlist.delete(cardId);
    if (window.userWishlistCounts) window.userWishlistCounts.delete(cardId);
    showNotification(fcText('notif.wishlistRemoved', 'Removed from wishlist'), 'success');
    if (typeof filterWishlist === 'function') filterWishlist();
    else updateWishlistUI();
    if (typeof renderCardDatabase === 'function' && window.filteredCardsData) {
      renderCardDatabase(window.filteredCardsData, { scrollToTop: false, wishlistUpdate: true });
    }
  } catch (error) {
    console.error('Error removing from wishlist:', error);
  }
}
window.wunschlisteKarteEntfernen = wunschlisteKarteEntfernen;

// Toggle wishlist
async function toggleWishlist(cardId) {
  if (!window.userWishlist) {
    window.userWishlist = new Set();
  }
  
  if (window.userWishlist.has(cardId)) {
    await removeFromWishlist(cardId);
  } else {
    await addToWishlist(cardId);
  }
}

// Save current deck to My Decks
async function saveCurrentDeckToProfile(source) {
  const user = auth.currentUser;
  if (!user) {
    showNotification(fcText('notif.signInSaveDecks', 'Please sign in to save decks'), 'error');
    showAuthModal('signin');
    return;
  }
  
  // Get deck data based on source
  let deck, archetype;
  if (source === 'cityLeague') {
    deck = window.cityLeagueDeck || {};
    archetype = (window.cityLeagueArchetypName ? window.cityLeagueArchetypName(window.currentCityLeagueArchetype) : window.currentCityLeagueArchetype);
  } else if (source === 'currentMeta') {
    deck = window.currentMetaDeck || {};
    archetype = window.currentMetaArchetype;
  } else if (source === 'pastMeta') {
    deck = window.pastMetaDeck || {};
    archetype = window.pastMetaCurrentArchetype;
  } else {
    showNotification(fcText('notif.invalidDeckSource', 'Invalid deck source'), 'error');
    return;
  }
  
  // Check if deck is empty
  const totalCards = Object.values(deck).reduce((sum, count) => sum + count, 0);
  if (totalCards === 0) {
    showNotification(fcText('notif.emptyDeck', 'Cannot save empty deck'), 'error');
    return;
  }
  
  // Ask for deck name
  // UI-75 (03.10.2026): die beiden Dialoge waren fest englisch.
  const deckName = await showInputModal({ title: fcText('deck.saveTitle', 'Save deck'), message: fcText('deck.saveMessage', 'Name of the deck:'), defaultValue: archetype || fcText('deck.saveDefaultName', 'My deck') });
  if (!deckName || deckName.trim() === '') {
    return; // User cancelled
  }

  const selectedFolder = await chooseDeckFolderWithCreate({
    title: fcText('deck.saveFolderTitle', 'Folder for the deck'),
    currentFolder: '',
    includeNoFolder: true
  });

  if (selectedFolder === null) {
    return; // User cancelled folder selection
  }
  
  // Check for duplicate deck name
  const trimmedName = deckName.trim();
  if (window.userDecks && window.userDecks.some(d => d.name === trimmedName)) {
    const _frageDoppelt = t('deck.duplicateConfirm').replace('${name}', trimmedName);
    const overwrite = await (window.zeigeBestaetigung ? window.zeigeBestaetigung({ text: _frageDoppelt }) : confirm(_frageDoppelt));
    if (!overwrite) return;
  }
  
  // Prepare deck data. Generate a Firestore-compatible ID up-front
  // via .doc().id so we don't have to await an .add() call — that
  // pattern hung indefinitely when Firestore's IndexedDB persistence
  // was unavailable (no write queue to drain), which surfaced as
  // "saved a new deck offline → never appeared anywhere".
  const deckCol = db.collection('users').doc(user.uid).collection('decks');
  const newId = deckCol.doc().id;
  const nowMs = Date.now();
  // F2-01 (04.10.2026, Nachpruefung): gespeichert wird eine KOPIE. Vorher
  // war userDecks[i].cards dasselbe Objekt wie der Baukasten — jedes
  // Weiterprobieren in der Deck-Analyse aenderte still das gespeicherte Deck
  // (und die naechste Bearbeitung in Meine Decks schrieb es auf den Server).
  const gespeicherteKarten = Object.assign({}, deck);
  const deckData = {
    id: newId,
    name: trimmedName,
    archetype: archetype || 'Custom',
    cards: gespeicherteKarten, // Exact prints: "CardName (SET NUMBER)" format
    totalCards: totalCards,
    folder: selectedFolder,
    source: source,
    createdAtMs: nowMs,
    updatedAtMs: nowMs
  };

  // Update in-memory + mirror IMMEDIATELY so the new deck shows up
  // in My Decks even when the network round-trip never completes.
  if (!Array.isArray(window.userDecks)) window.userDecks = [];
  window.userDecks.unshift(deckData);
  if (typeof _writeDeckBackup === 'function') _writeDeckBackup(user.uid, window.userDecks);
  // UI-82: dieser Stand ist gespeichert — die Warnung beim Verlassen schweigt dafuer.
  window.__deckZuletztGespeichert = window.__deckZuletztGespeichert || {};
  window.__deckZuletztGespeichert[source] = (typeof window._deckFingerabdruck === 'function')
    ? window._deckFingerabdruck(gespeicherteKarten) : JSON.stringify(gespeicherteKarten);

  showNotification(fcText('notif.deckSavedNamed', 'Deck "{name}" saved successfully!').replace('{name}', trimmedName), 'success');
  if (typeof updateDecksUI === 'function') updateDecksUI();

  // Fire Firestore write fire-and-forget. set() WITHOUT merge to
  // ensure the cards map fully replaces what's on the server — a
  // print-swap inside the deck must drop the old key, and
  // set({merge:true}) deep-merges nested maps which leaves the old
  // print stuck on the server. The mirror has the full intended
  // state already, so a clean replace is safe.
  const firestorePayload = {
    name: trimmedName,
    archetype: archetype || 'Custom',
    cards: Object.assign({}, gespeicherteKarten),
    totalCards: totalCards,
    folder: selectedFolder,
    source: source,
    createdAt: firebase.firestore.FieldValue.serverTimestamp(),
    createdAtMs: nowMs,
    updatedAt: firebase.firestore.FieldValue.serverTimestamp()
  };
  deckCol.doc(newId).set(firestorePayload)
    .catch(function (err) {
      console.warn('[saveCurrentDeckToProfile] Firestore write deferred / failed:', err && err.message);
    });
}

// ── Price-alert settings (Phase 2) ───────────────────────────────
//
// Save / load the user's Telegram price-alert preferences. The daily
// cron job (.github/workflows/daily-price-alerts.yml) queries Firestore
// for users with priceAlerts.telegram.enabled == true and pushes alerts
// to the stored chatId. The lastNotified per-card map is written by
// the Python alert script and read here only for diagnostic display.
async function savePriceAlerts() {
  const user = auth.currentUser;
  if (!user) {
    showNotification(fcText('notif.signInFirst', 'Please log in first'), 'error');
    return;
  }
  const enabledEl   = document.getElementById('settings-price-alerts-enabled');
  const chatIdEl    = document.getElementById('settings-price-alerts-chatid');
  const thresholdEl = document.getElementById('settings-price-alerts-threshold');
  const enabled = !!(enabledEl && enabledEl.checked);
  const chatIdRaw = (chatIdEl && chatIdEl.value || '').trim();
  const thresholdPct = Math.max(0, Math.min(100, parseInt(thresholdEl && thresholdEl.value || '10', 10) || 10));

  if (enabled && !/^\d{4,}$/.test(chatIdRaw)) {
    showNotification(fcText('notif.chatIdInvalid', 'Please enter a valid Telegram chat ID (e.g. 123456789). Get it by sending /myid to the bot.'), 'error');
    return;
  }

  try {
    await db.collection('users').doc(user.uid).set({
      priceAlerts: {
        telegram: {
          enabled,
          chatId: chatIdRaw || null,
          tradelistThresholdPct: thresholdPct,
          // lastNotified is written by the cron, NOT here. Don't
          // overwrite an existing map with empty {} on save.
        },
      },
      updatedAt: firebase.firestore.FieldValue.serverTimestamp(),
    }, { merge: true });
    if (window.userProfile) {
      window.userProfile.priceAlerts = window.userProfile.priceAlerts || {};
      window.userProfile.priceAlerts.telegram = {
        ...(window.userProfile.priceAlerts.telegram || {}),
        enabled,
        chatId: chatIdRaw || null,
        tradelistThresholdPct: thresholdPct,
      };
    }
    showNotification(enabled
      ? fcText('notif.priceAlertsOn', '✅ Price alerts enabled')
      : fcText('notif.priceAlertsOff', '🔕 Price alerts disabled'), 'success');
  } catch (error) {
    console.error('Error saving price alerts:', error);
    showNotification(fcText('notif.saveFailed', 'Saving failed'), 'error');
  }
}

function loadPriceAlertsIntoSettings() {
  const alerts = window.userProfile && window.userProfile.priceAlerts && window.userProfile.priceAlerts.telegram;
  const enabledEl   = document.getElementById('settings-price-alerts-enabled');
  const chatIdEl    = document.getElementById('settings-price-alerts-chatid');
  const thresholdEl = document.getElementById('settings-price-alerts-threshold');
  if (enabledEl)   enabledEl.checked   = !!(alerts && alerts.enabled);
  if (chatIdEl)    chatIdEl.value      = (alerts && alerts.chatId) || '';
  if (thresholdEl) thresholdEl.value   = (alerts && Number.isFinite(alerts.tradelistThresholdPct)) ? alerts.tradelistThresholdPct : 10;
}
window.savePriceAlerts = savePriceAlerts;
window.loadPriceAlertsIntoSettings = loadPriceAlertsIntoSettings;

// Save display name
async function saveDisplayName() {
  const user = auth.currentUser;
  if (!user) {
    showNotification(fcText('notif.signInProfile', 'Please sign in to update your profile'), 'error');
    return;
  }
  
  const nameInput = document.getElementById('settings-display-name');
  const displayName = nameInput.value.trim();
  
  if (!displayName) {
    showNotification(fcText('notif.enterName', 'Please enter a name'), 'error');
    return;
  }
  
  try {
    // Use set with merge to create document if it doesn't exist
    await db.collection('users').doc(user.uid).set({
      displayName: displayName,
      updatedAt: firebase.firestore.FieldValue.serverTimestamp()
    }, { merge: true });
    
    // Update local profile
    if (window.userProfile) {
      window.userProfile.displayName = displayName;
    }
    
    // Update UI
    const nameEl = document.getElementById('profile-user-name');
    if (nameEl) {
      nameEl.textContent = displayName;
    }
    
    showNotification(fcText('notif.nameUpdated', 'Name updated!'), 'success');
  } catch (error) {
    console.error('Error updating name:', error);
    showNotification(fcText('notif.nameError', 'Error updating name'), 'error');
  }
}

// Save deck to cloud. Optimistic: writes the mirror + updates the
// UI synchronously, fires the Firestore write fire-and-forget.
//
// Previously this function awaited deckRef.add() / .update(), which
// hangs forever when offline + Firestore's IndexedDB persistence is
// unavailable (the SDK has no write queue to drain). The user reported
// 2026-05-29: editing a deck offline appeared to work but the changes
// vanished on the next reload, and saving a new deck offline never
// surfaced even after going back online — both symptoms of writes
// that never reached the persistent layer.
//
// IMPORTANT: we use set() WITHOUT merge here. set({merge:true}) does
// a *deep* merge on nested map fields, so swapping a deck's
// "Meowth ex (POR 62)" for "Meowth ex (ASR 205)" would leave BOTH
// keys present on the server (the user's actual reproduction
// 2026-05-29 16:53). The mirror has the full intended deck state
// after the in-memory mutations, so a full replace is what we want.
function saveDeck(deckData, optionen) {
  /* N2-10 (07.10.2026): der Profil-Builder meldet selbst, mit Namen und
     Kartenzahl — zwei Meldungen gleichzeitig waren eine zu viel. */
  const stumm = !!(optionen && optionen.stumm);
  const user = auth.currentUser;
  if (!user) {
    showNotification(fcText('notif.signInSaveDecks', 'Please sign in to save decks'), 'error');
    return;
  }

  const deckCol = db.collection('users').doc(user.uid).collection('decks');
  const isNew = !deckData.id;

  // Generate a Firestore-compatible ID locally so we don't have to
  // await the server. doc() with no args returns a DocumentReference
  // whose .id is a fresh auto-ID without committing anything.
  if (isNew) {
    deckData.id = deckCol.doc().id;
  }

  // Update in-memory + mirror IMMEDIATELY — single source of truth.
  const nowMs = Date.now();
  const idx = (window.userDecks || []).findIndex(d => d.id === deckData.id);
  const localCopy = Object.assign({}, deckData, {
    createdAtMs: idx >= 0 ? (window.userDecks[idx].createdAtMs || nowMs) : nowMs,
    updatedAtMs: nowMs
  });
  if (!Array.isArray(window.userDecks)) window.userDecks = [];
  if (idx >= 0) window.userDecks[idx] = Object.assign({}, window.userDecks[idx], localCopy);
  else window.userDecks.unshift(localCopy);
  if (typeof _writeDeckBackup === 'function') _writeDeckBackup(user.uid, window.userDecks);

  if (!stumm) showNotification(isNew
    ? fcText('notif.deckSaved', 'Deck saved!')
    : fcText('notif.deckUpdated', 'Deck updated!'), 'success');
  if (typeof updateDecksUI === 'function') updateDecksUI();

  // Build the Firestore payload — full state, ready for a non-merging
  // .set(). The id lives in the doc path, not in the doc body.
  const payload = Object.assign({}, deckData);
  delete payload.id;
  // Translate the *Ms millisecond timestamps into Firestore Timestamps
  // so server-side sort + reads stay correct. createdAt is preserved
  // from the mirror so re-saving an existing deck doesn't reset it.
  if (payload.createdAtMs && !payload.createdAt) {
    payload.createdAt = firebase.firestore.Timestamp.fromMillis(payload.createdAtMs);
  }
  delete payload.createdAtMs;
  delete payload.updatedAtMs;
  payload.updatedAt = firebase.firestore.FieldValue.serverTimestamp();

  // set() WITHOUT merge — full replace. See header comment.
  deckCol.doc(deckData.id).set(payload)
    .catch(function (err) {
      console.warn('[saveDeck] Firestore write deferred / failed:', err && err.message);
    });
}

// Delete deck
async function deleteDeck(deckId) {
  const user = auth.currentUser;
  if (!user) return;

  // UI-83: die Rueckfrage nennt das Deck — „Dieses Deck loeschen?" sagte nicht, welches.
  const _zuLoeschen = (window.userDecks || []).find(d => d && d.id === deckId);
  const _deckName = (_zuLoeschen && _zuLoeschen.name) || deckId;
  // UI-104: App-Dialog statt confirm() — der native Dialog fror den Tab ein.
  const _frage = t('deck.deleteConfirm').replace('{name}', _deckName);
  if (!(await (window.zeigeBestaetigung ? window.zeigeBestaetigung({ text: _frage, gefaehrlich: true }) : confirm(_frage)))) return;

  // Update mirror + in-memory immediately so the UI doesn't show
  // the deck again on the next reload (it would, otherwise — the
  // Firestore delete is fire-and-forget and might not have committed
  // before app close).
  if (Array.isArray(window.userDecks)) {
    window.userDecks = window.userDecks.filter(d => d.id !== deckId);
    if (typeof _writeDeckBackup === 'function') _writeDeckBackup(user.uid, window.userDecks);
  }

  showNotification(fcText('notif.deckDeleted', 'Deck deleted'), 'success');
  if (typeof updateDecksUI === 'function') updateDecksUI();

  // FE-18: Löschmarke lokal UND am Server, zusammen mit dem Löschen des Decks in
  // einem Batch. Ohne Marke brachte ein Gerät mit altem Spiegel das Deck zurück.
  if (typeof _addLocalTombstone === 'function') _addLocalTombstone(user.uid, deckId);
  const userDoc = db.collection('users').doc(user.uid);
  const delBatch = db.batch();
  delBatch.set(userDoc.collection('deckTombstones').doc(deckId), { deletedAtMs: Date.now() });
  delBatch.delete(userDoc.collection('decks').doc(deckId));
  delBatch.commit().catch(function (err) {
    console.warn('[deleteDeck] Firestore delete deferred / failed:', err && err.message);
  });
}

// Load deck from profile for comparison (removed old loadDeckFromProfile function)
async function loadSavedDeckForComparison(deckId) {
  if (!window.userDecks) {
    showNotification(fcText('notif.noDecksLoaded', 'No decks loaded'), 'error');
    return null;
  }
  
  const deck = window.userDecks.find(d => d.id === deckId);
  if (!deck) {
    showNotification(fcText('notif.deckNotFound', 'Deck not found'), 'error');
    return null;
  }
  
  // Return deck cards for comparison
  return deck.cards || {};
}

// Get collection statistics
function getCollectionStats() {
  const collection = window.userCollection || new Set();
  const allCards = window.allCardsDatabase || [];
  const counts = window.userCollectionCounts || new Map();
  
  let totalValue = 0;
  let cardCount = 0;
  // Woraus die Summe besteht.
  //
  // Die Kachel "Collection Value" addierte bis zum 20.08.2026 blind jeden
  // eur_price. Katalogweit tragen 3.015 Zeilen einen Preis, zu dem es gar
  // keine Zuordnung gibt — 66.549 EUR, also 24,8 % des Katalogwerts, alle
  // seit dem 01.04.2026 unberuehrt. In einer Summe sieht man davon nichts.
  // Deshalb kommen die Bestandteile mit zurueck, und die Kachel schreibt
  // sie darunter.
  let unsicherValue = 0;      // ohne Zuordnung, doppelte Nummer, Heuristik
  let unsicherCount = 0;
  let aeltester = '';         // aeltester last_updated, der einfliesst

  // Calculate total value based on actual card prices
  collection.forEach(cardId => {
    if (typeof cardId !== 'string' || !cardId.includes('|')) return;
    const [cardName, cardSet, cardNumber] = cardId.split('|');
    const ownedCount = Math.max(1, parseInt(counts.get(cardId), 10) || 1);
    cardCount += ownedCount;

    const card = allCards.find(c => 
      c.name === cardName && 
      c.set === cardSet && 
      c.number === cardNumber
    );
    
    if (card && card.eur_price) {
      const price = parseLocaleNumber(card.eur_price, 0);
      if (!isNaN(price)) {
        totalValue += price * ownedCount;
        const ms = card.mapping_status;
        if (ms === 'unverified' || ms === 'unmapped' || ms === 'collision') {
          unsicherValue += price * ownedCount;
          unsicherCount += ownedCount;
        }
        const stand = String(card.price_last_updated || card.last_updated || '');
        if (stand && (!aeltester || stand < aeltester)) aeltester = stand;
      }
    }
  });
  
  return {
    cardCount,
    totalValue,
    uniqueCards: cardCount,
    unsicherValue,
    unsicherCount,
    aeltesterPreisstand: aeltester
  };
}

/**
 * Ein Satz unter die Summe: wie viel davon auf ungesicherten Preisen steht
 * und wie alt der aelteste einfliessende Stand ist. Leer, wenn es nichts
 * zu sagen gibt — eine Kachel ohne Vorbehalt ist besser als eine mit
 * einem leeren.
 */
function collectionValueNote(stats) {
  try {
    if (!stats || !(stats.totalValue > 0)) return '';
    const de = (typeof window.getLang === 'function' && window.getLang() === 'de');
    const teile = [];
    if (stats.unsicherValue > 0) {
      const anteil = (stats.unsicherValue / stats.totalValue) * 100;
      const betrag = stats.unsicherValue.toFixed(2).replace('.', ',');
      teile.push(de
        ? `davon ${betrag} € (${anteil.toFixed(0)} %) auf ungesicherter Produktzuordnung`
        : `of which ${betrag} € (${anteil.toFixed(0)} %) rests on an unproven product mapping`);
    }
    if (stats.aeltesterPreisstand) {
      const d = new Date(stats.aeltesterPreisstand);
      if (!isNaN(d.getTime())) {
        const tage = Math.floor((Date.now() - d.getTime()) / 86400000);
        if (tage > 14) {
          teile.push(de
            ? `ältester einfließender Preisstand: ${d.toLocaleDateString('de-DE')} (${tage} Tage)`
            : `oldest price feeding in: ${d.toLocaleDateString('en-GB')} (${tage} days)`);
        }
      }
    }
    return teile.join(' · ');
  } catch (_) {
    return '';
  }
}
if (typeof window !== 'undefined') window.collectionValueNote = collectionValueNote;

/** Die Notizzeile unter der Wert-Kachel setzen — oder verstecken. */
function setzeSammlungsNotiz(text) {
  const el = document.getElementById('profile-collection-value-note');
  if (!el) return;
  if (text) { el.textContent = text; el.hidden = false; }
  else { el.textContent = ''; el.hidden = true; }
}

// Update card UI to show ownership status
function updateCardUI(cardId) {
  const elements = document.querySelectorAll(`[data-card-id="${cardId}"]`);
  const isOwned = window.userCollection.has(cardId);
  
  elements.forEach(el => {
    if (isOwned) {
      el.classList.add('card-owned');
      el.classList.remove('card-not-owned');
    } else {
      el.classList.add('card-not-owned');
      el.classList.remove('card-owned');
    }
  });
}

function getCollectionSortMode() {
  return window.collectionSortMode || 'set-newest';
}

function getCollectionFilterMode() {
  return window.collectionFilterMode || 'all';
}

function updateCollectionTypeLoadingIndicator() {
  const el = document.getElementById('collection-type-loading');
  if (!el) return;
  const pending = window._pendingPokemonTypeFetches ? window._pendingPokemonTypeFetches.size : 0;
  if (pending > 0) {
    el.style.display = 'block';
    el.textContent = (typeof getLang === 'function' && getLang() === 'de')
      ? `Elementtypen werden geladen... (${pending})`
      : `Loading element types... (${pending})`;
  } else {
    el.style.display = 'none';
  }
}

// Regional / form prefixes that pokemon_dex_numbers.json doesn't index
// ("Bloodmoon Ursaluna ex" → bare "ursaluna" = #901; without the strip
// the card falls to MAX_SAFE_INTEGER and lands at the wrong sort
// position). Keep this string in sync with the matching strip in
// app-deck-builder.js _getDexNum and the inline _getDexNum further down
// in this file.
const POKEMON_FORM_PREFIX_RE = /^(?:bloodmoon|origin\s+forme|origin|dusk\s+mane|dawn\s+wings|crowned\s+sword|crowned\s+shield|crowned|hisuian|hisui|paldean|paldea|galarian|galar|alolan|alola)\s+/;

function normalizePokemonNameForDexLookup(name) {
  return String(name || '')
    .toLowerCase()
    .replace(/^[a-zäöüß]+'s\s+/, '')          // trainer possessive: "Cynthia's Garchomp" → "garchomp"
    .replace(POKEMON_FORM_PREFIX_RE, '')      // form prefix: "Bloodmoon Ursaluna" → "ursaluna"
    .replace(/\b(ex|vmax|vstar|v-union|v|gx|radiant|mega)\b/g, '')
    .replace(/[^a-z0-9\s-]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function getPokemonDexNumber(card) {
  if (!card) return null;
  const direct = parseInt(card.pokedex_number || card.pokedex || card.dex_number, 10);
  if (!isNaN(direct) && direct > 0) return direct;

  const dexMap = window.pokedexNumbers || {};
  const normalized = normalizePokemonNameForDexLookup(card.name);
  const mapped = parseInt(dexMap[normalized], 10);
  if (!isNaN(mapped) && mapped > 0) return mapped;
  return null;
}

function isPokemonLikeType(typeLower) {
  return typeLower.includes('basic')
    || typeLower.includes('stage')
    || typeLower.includes('vmax')
    || typeLower.includes('vstar')
    || typeLower.includes('mega')
    || typeLower.includes('break')
    || typeLower.includes('legend')
    || typeLower.includes('restored');
}

function getCollectionCardCategory(card) {
  const typeLower = String((card && card.type) || '').toLowerCase();
  if (typeLower.includes('supporter')) return 'supporter';
  if (typeLower.includes('item')) return 'item';
  if (typeLower.includes('tool')) return 'tool';
  if (typeLower.includes('special energy')) return 'special-energy';
  if (typeLower.includes('basic energy')) return 'basic-energy';
  if (typeLower.includes('stadium')) return 'stadium';
  if (typeLower.includes('energy')) return 'energy';
  return 'pokemon';
}

function getPokemonElementFromCard(card) {
  if (!card) return 'unknown';

  // Primary: use energy_type from card data (scraped from Limitless ptcg-symbol)
  if (card.energy_type) return card.energy_type.toLowerCase();

  const typeLower = String((card.type || '')).toLowerCase();

  const explicitMap = {
    grass: 'grass', fire: 'fire', water: 'water', lightning: 'lightning',
    psychic: 'psychic', fighting: 'fighting', darkness: 'darkness',
    metal: 'metal', dragon: 'dragon', colorless: 'colorless'
  };
  for (const [needle, mapped] of Object.entries(explicitMap)) {
    if (typeLower.includes(needle)) return mapped;
  }

  const dex = getPokemonDexNumber(card);
  if (!dex) return 'unknown';

  const cache = window.pokemonTypeCache || (window.pokemonTypeCache = {});
  const cached = cache[String(dex)];
  if (cached) {
    const typeToElement = {
      grass: 'grass', fire: 'fire', water: 'water', electric: 'lightning',
      psychic: 'psychic', fighting: 'fighting', dark: 'darkness', steel: 'metal',
      dragon: 'dragon', normal: 'colorless'
    };
    return typeToElement[cached] || 'unknown';
  }

  if (window._pokemonTypeFetchDisabled) {
    return 'unknown';
  }

  if (!window._pendingPokemonTypeFetches) window._pendingPokemonTypeFetches = new Set();
  if (!window._pendingPokemonTypeFetches.has(String(dex))) {
    window._pendingPokemonTypeFetches.add(String(dex));
    updateCollectionTypeLoadingIndicator();
    fetch(`https://pokeapi.co/api/v2/pokemon/${dex}`)
      .then(r => r.ok ? r.json() : null)
      .then(data => {
        if (!data || !Array.isArray(data.types) || data.types.length === 0) return;
        const primary = data.types.slice().sort((a, b) => (a.slot || 99) - (b.slot || 99))[0];
        const typeName = primary && primary.type ? String(primary.type.name || '').toLowerCase() : '';
        if (!typeName) return;
        window.pokemonTypeCache[String(dex)] = typeName;
        try { localStorage.setItem('pokemonTypeCacheV1', JSON.stringify(window.pokemonTypeCache)); } catch (_) {}
      })
      .catch(error => {
        const message = String((error && error.message) || error || '').toLowerCase();
        if (message.includes('content security policy') || message.includes('violates the following content security policy directive') || message.includes('refused to connect')) {
          window._pokemonTypeFetchDisabled = true;
          console.warn('[Collection] PokéAPI type lookup disabled because CSP blocks external requests.');
        }
      })
      .finally(() => {
        window._pendingPokemonTypeFetches.delete(String(dex));
        updateCollectionTypeLoadingIndicator();
        // Re-render after async type resolution to apply element sort/filter.
        if (typeof filterCollection === 'function') filterCollection();
      });
  }

  return 'unknown';
}

function getCollectionPrice(card) {
  if (!card || !card.eur_price) return 0;
  const parsed = parseLocaleNumber(card.eur_price, 0);
  return isNaN(parsed) ? 0 : parsed;
}

function getCardSetOrder(card) {
  if (!card || !card.set) return 0;
  const map = window.setOrderMap || {};
  return parseInt(map[card.set], 10) || 0;
}

function compareCardsByNewestSet(aCard, bCard, collator) {
  const aSet = getCardSetOrder(aCard);
  const bSet = getCardSetOrder(bCard);
  if (aSet !== bSet) return bSet - aSet;

  const aSetCode = String((aCard && aCard.set) || '').toUpperCase();
  const bSetCode = String((bCard && bCard.set) || '').toUpperCase();
  if (aSetCode !== bSetCode) return collator.compare(bSetCode, aSetCode);

  const aNum = parseInt((aCard && aCard.number) || '', 10);
  const bNum = parseInt((bCard && bCard.number) || '', 10);
  if (!isNaN(aNum) && !isNaN(bNum) && aNum !== bNum) return aNum - bNum;

  const aName = String((aCard && aCard.name) || '');
  const bName = String((bCard && bCard.name) || '');
  return collator.compare(aName, bName);
}

function getCardElementBucket(card) {
  const category = getCollectionCardCategory(card);
  if (category === 'pokemon') {
    const element = getPokemonElementFromCard(card);
    const rankMap = {
      grass: 1, fire: 2, water: 3, lightning: 4, psychic: 5,
      fighting: 6, darkness: 7, metal: 8, dragon: 9, colorless: 10,
      unknown: 11
    };
    return { key: `pokemon-${element}`, rank: rankMap[element] || 11 };
  }
  if (category === 'supporter') return { key: 'supporter', rank: 20 };
  if (category === 'item') return { key: 'item', rank: 21 };
  if (category === 'tool') return { key: 'tool', rank: 22 };
  if (category === 'stadium') return { key: 'stadium', rank: 23 };
  if (category === 'special-energy') return { key: 'special-energy', rank: 24 };
  if (category === 'basic-energy') return { key: 'basic-energy', rank: 25 };
  if (category === 'energy') return { key: 'energy', rank: 26 };
  return { key: 'other', rank: 99 };
}

function getCardPokedexNumber(card) {
  if (!card) return Number.MAX_SAFE_INTEGER;
  const direct = parseInt(card.pokedex_number || card.pokedex || card.dex_number, 10);
  if (!isNaN(direct) && direct > 0) return direct;

  const dexMap = window.pokedexNumbers || {};
  const rawName = String(card.name || '').trim();
  if (!rawName) return Number.MAX_SAFE_INTEGER;

  const rawLower = rawName.toLowerCase();
  const directMap = parseInt(dexMap[rawLower], 10);
  if (!isNaN(directMap) && directMap > 0) return directMap;

  // Strip trainer possessive + form prefix + common TCG suffixes so the
  // National Dex lookup matches the bare base-Pokémon name. See
  // POKEMON_FORM_PREFIX_RE comment for the prefix list.
  const baseName = rawLower
    .replace(/^[a-zäöüß]+'s\s+/, '')
    .replace(POKEMON_FORM_PREFIX_RE, '')
    .replace(/\b(ex|vmax|vstar|v-union|v|gx|radiant|mega)\b/g, '')
    .replace(/[^a-z0-9\s-]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  const baseMap = parseInt(dexMap[baseName], 10);
  if (!isNaN(baseMap) && baseMap > 0) return baseMap;

  return Number.MAX_SAFE_INTEGER;
}

function sortCollectionEntries(entries) {
  const mode = getCollectionSortMode();
  const collator = new Intl.Collator('de', { sensitivity: 'base', numeric: true });

  entries.sort((a, b) => {
    if (mode === 'price-desc') {
      const aPrice = getCollectionPrice(a.card);
      const bPrice = getCollectionPrice(b.card);
      if (aPrice !== bPrice) return bPrice - aPrice;
      return compareCardsByNewestSet(a.card, b.card, collator);
    }

    if (mode === 'element-set-newest') {
      const aEl = getCardElementBucket(a.card);
      const bEl = getCardElementBucket(b.card);
      if (aEl.rank !== bEl.rank) return aEl.rank - bEl.rank;
      if (aEl.key !== bEl.key) return collator.compare(aEl.key, bEl.key);

      return compareCardsByNewestSet(a.card, b.card, collator);
    }

    if (mode === 'pokedex') {
      // Pokédex sort: Pokémon first by dex number; then non-Pokémon
      // grouped by sub-category in a TCG-natural order:
      //   Supporter → Item → Tool → Stadium → Special Energy → Basic Energy
      // Within each sub-category: alphabetical, then newest set first
      // for prints of the same card.
      const trainerOrder = {
        'supporter': 1,
        'item': 2,
        'tool': 3,
        'stadium': 4,
        'special-energy': 5,
        'basic-energy': 6,
        'energy': 7            // generic fallback after Basic Energy
      };
      const aCat = getCollectionCardCategory(a.card);
      const bCat = getCollectionCardCategory(b.card);
      const aIsPoke = aCat === 'pokemon';
      const bIsPoke = bCat === 'pokemon';

      // Pokémon always before any non-Pokémon
      if (aIsPoke !== bIsPoke) return aIsPoke ? -1 : 1;

      if (aIsPoke && bIsPoke) {
        const aDex = getCardPokedexNumber(a.card);
        const bDex = getCardPokedexNumber(b.card);
        if (aDex !== bDex) return aDex - bDex;
        return compareCardsByNewestSet(a.card, b.card, collator);
      }

      // Both non-Pokémon — apply sub-category order, alphabetical, set.
      const aRank = trainerOrder[aCat] ?? 99;
      const bRank = trainerOrder[bCat] ?? 99;
      if (aRank !== bRank) return aRank - bRank;

      const aName = String(a.card.name || '');
      const bName = String(b.card.name || '');
      const nameCmp = collator.compare(aName, bName);
      if (nameCmp !== 0) return nameCmp;

      return compareCardsByNewestSet(a.card, b.card, collator);
    }

    // Default: newest set first
    return compareCardsByNewestSet(a.card, b.card, collator);
  });
}

// Update collection UI
function updateCollectionUI(searchFilter = '', filterMode = '') {
  if (!window.pokemonTypeCache) {
    try { window.pokemonTypeCache = JSON.parse(localStorage.getItem('pokemonTypeCacheV1') || '{}'); }
    catch (_) { window.pokemonTypeCache = {}; }
  }
  const activeFilterMode = filterMode || getCollectionFilterMode();
  updateCollectionTypeLoadingIndicator();

  // Update all card elements
  if (window.userCollection) {
    window.userCollection.forEach(cardId => {
      updateCardUI(cardId);
    });
  }

  // If the card database hasn't loaded yet, schedule a re-render once it arrives
  if ((!window.allCardsDatabase || window.allCardsDatabase.length === 0) && window.userCollection && window.userCollection.size > 0) {
    if (!window._collectionUIPendingRetry) {
      window._collectionUIPendingRetry = true;
      const retryHandler = () => {
        window._collectionUIPendingRetry = false;
        updateCollectionUI(searchFilter, filterMode);
      };
      if (window.__appResourcesSettled) {
        // Resources already settled but DB still empty – use a short timeout fallback
        setTimeout(retryHandler, 500);
      } else {
        window.addEventListener('app:resources-settled', retryHandler, { once: true });
      }
    }
  }
  
  // Update collection grid in profile
  const collectionGrid = document.getElementById('collection-grid');
  if (collectionGrid && window.userCollection && window.userCollection.size > 0) {
    // Get all cards database
    const allCards = window.allCardsDatabase || [];
    
    // Build collection display
    const collectionHtml = [];
    let totalCards = 0;
    let matchingCards = 0;
    const entries = [];
    
    window.userCollection.forEach(cardId => {
      // cardId format: "Card Name|SET|NUMBER"
      const [cardName, cardSet, cardNumber] = cardId.split('|');
      if (!cardName || !cardSet || !cardNumber) return;
      
      // Find card in database
      let card = allCards.find(c => 
        c.name === cardName && 
        c.set === cardSet && 
        c.number === cardNumber
      );

      // Fallback lookup via prebuilt set+number index (handles name mismatches and number normalization)
      if (!card) {
        card = _lookupCardBySetNumber(cardSet, cardNumber);
      }
      
      if (card && card.image_url) {
        totalCards++;
        
        // Apply search filter - Omni-Search: name (EN/DE), set+number, Pokédex number
        if (searchFilter) {
          const searchLower = searchFilter.toLowerCase();
          const nameEn = (card.name_en || card.name || '').toLowerCase();
          const nameDe = (card.name_de || card.card_name_de || '').toLowerCase();
          const setCode = String(cardSet || '').toLowerCase();
          const number = String(cardNumber || '').toLowerCase();
          const dexNum = String(card.pokedex_number || '').toLowerCase();
          const setNumSpace = `${setCode} ${number}`;
          const setNumCombined = `${setCode}${number}`;

          const matchesSearch =
            nameEn.includes(searchLower) ||
            nameDe.includes(searchLower) ||
            setNumSpace.includes(searchLower) ||
            setNumCombined.includes(searchLower) ||
            (dexNum !== '' && dexNum === searchLower) ||
            (searchLower.length >= 3 && dexNum !== '' && dexNum.includes(searchLower));

          if (!matchesSearch) {
            return; // Skip this card
          }
        }

        // Apply type/element filter
        if (activeFilterMode && activeFilterMode !== 'all') {
          const category = getCollectionCardCategory(card);
          if (activeFilterMode.startsWith('pokemon-')) {
            if (category !== 'pokemon') return;
            const wantedEl = activeFilterMode.replace('pokemon-', '');
            const cardEl = getPokemonElementFromCard(card);
            if (cardEl !== wantedEl) return;
          } else if (activeFilterMode === 'pokemon') {
            if (category !== 'pokemon') return;
          } else if (category !== activeFilterMode) {
            return;
          }
        }
        
        matchingCards++;
        const ownedCount = window.userCollectionCounts ? (window.userCollectionCounts.get(cardId) || 1) : 1;
        entries.push({ cardId, card, cardSet, cardNumber, ownedCount });
      }
    });

    sortCollectionEntries(entries);

    entries.forEach(({ cardId, card, cardSet, cardNumber, ownedCount }) => {
      const safeNameHtml = escapeHtml(card.name);
      const safeSetHtml = escapeHtml(cardSet);
      const safeNumberHtml = escapeHtml(cardNumber);
      const safeImageAttr = escapeHtml(card.image_url);
      const safeImageJs = escapeJsSingleQuoted(card.image_url);
      const safeNameJs = escapeJsSingleQuoted(card.name);
      const safeCardIdJs = escapeJsSingleQuoted(cardId);

      const price = card.eur_price ? parseLocaleNumber(card.eur_price, 0) : 0;
      const priceDisplay = (!isNaN(price) && price > 0) ? `${price.toFixed(2).replace('.', ',')} €` : 'N/A';

      collectionHtml.push(`
          <div style="position: relative; border-radius: 8px; overflow: hidden; box-shadow: 0 2px 8px rgba(0,0,0,0.1); transition: transform 0.2s;" onmouseover="this.style.transform='translateY(-4px)'" onmouseout="this.style.transform=''">
            <img src="${safeImageAttr}" alt="${safeNameHtml}" style="width: 100%; display: block; cursor: pointer;" loading="lazy" decoding="async" onerror="if(!this.dataset.retried){this.dataset.retried='1';var s=this.src;this.src='';setTimeout(()=>{this.src=s;},3000);}" onclick="showImageView('${safeImageJs}', '${safeNameJs}', '${escapeJsSingleQuoted(card.cardmarket_url || '')}', '${escapeJsSingleQuoted(cardSet || '')}', '${escapeJsSingleQuoted(cardNumber || '')}')">
            <div style="position: absolute; top: 5px; left: 5px; background: #377e39; color: white; min-width: 25px; height: 25px; border-radius: 50%; display: flex; align-items: center; justify-content: center; font-size: 13px; font-weight: bold; box-shadow: 0 2px 8px rgba(0,0,0,0.3); padding: 0 4px;" title="${ownedCount}x owned">${ownedCount}x</div>
            <div style="position: absolute; top: 5px; right: 5px; display: flex; gap: 4px;">
              <button onclick="addToCollection('${safeCardIdJs}')" style="background: var(--solid-ok); color: white; border: none; width: 26px; height: 26px; border-radius: 50%; cursor: pointer; font-size: 16px; font-weight: bold; box-shadow: 0 2px 8px rgba(0,0,0,0.3); display: flex; align-items: center; justify-content: center;" title="Add copy (${ownedCount})">+</button>
              <button onclick="removeFromCollection('${safeCardIdJs}')" style="background: var(--solid-bad); color: white; border: none; width: 26px; height: 26px; border-radius: 50%; cursor: pointer; font-size: 16px; font-weight: bold; box-shadow: 0 2px 8px rgba(0,0,0,0.3); display: flex; align-items: center; justify-content: center;" title="${getLang()==='de' ? 'Eine Kopie entfernen' : 'Remove copy'}">−</button>
            </div>
            <div style="padding: 8px; background: var(--surface-1);">
              <div style="font-size: max(11px, 0.85em); font-weight: 600; margin-bottom: 4px;">${safeNameHtml}</div>
              <div style="font-size: max(11px, 0.75em); color: var(--ink-2);">${safeSetHtml} ${safeNumberHtml}</div>
              <div style="font-size: max(11px, 0.8em); color: var(--tint-ok-ink); font-weight: 600; margin-top: 4px;">${priceDisplay}</div>
            </div>
          </div>
        `);
    });
    
    // Update search results display
    const searchResults = document.getElementById('collection-search-results');
    if (searchResults && searchFilter) {
      searchResults.textContent = (getLang() === 'de') ? `${matchingCards} von ${totalCards} Karten` : `Showing ${matchingCards} of ${totalCards} cards`;
    } else if (searchResults) {
      searchResults.textContent = '';
    }
    
    if (collectionHtml.length > 0) {
      collectionGrid.innerHTML = collectionHtml.join('');
    } else if (searchFilter) {
      collectionGrid.innerHTML = getEmptyStateBoxHtml({ title: getLang() === 'de' ? 'Keine Karten gefunden' : 'No cards found', description: getLang() === 'de' ? 'Keine Karte passt zum Suchbegriff.' : 'No cards match your current search filter.', icon: 'cards' });
    } else {
      collectionGrid.innerHTML = getEmptyStateBoxHtml({ title: t('leer.collectionTitle'), description: t('leer.collectionDesc'), icon: 'professor', buttonText: t('leer.collectionCta'), buttonOnclick: "switchTab('cards')" });
    }
  } else if (collectionGrid) {
    collectionGrid.innerHTML = getEmptyStateBoxHtml({ title: t('leer.collectionTitle'), description: t('leer.collectionDesc'), icon: 'professor', buttonText: t('leer.collectionCta'), buttonOnclick: "switchTab('cards')" });
  }

  // Update tab counter
  const tabCount = document.getElementById('tab-count-collection');
  if (tabCount) {
    const n = window.userCollection ? window.userCollection.size : 0;
    tabCount.textContent = n > 0 ? `(${n})` : '';
  }
  
  // Update stats
  const stats = getCollectionStats();
  const statsEl = document.getElementById('collection-stats');
  if (statsEl) {
    statsEl.innerHTML = `
      <div class="stat-item">
        <span class="stat-value">${stats.cardCount}</span>
        <span class="stat-label">Cards Owned</span>
      </div>
      <div class="stat-item"${collectionValueNote(stats)
            ? ` title="${escapeHtml(collectionValueNote(stats))}"` : ''}>
        <span class="stat-value">${zahlLokal(stats.totalValue, 2)} €</span>
        <span class="stat-label">Collection Value</span>
      </div>
    `;
  }

  // Keep profile summary counters in sync with collection changes/reloads.
  const profileCardsCountEl = document.getElementById('profile-cards-count');
  if (profileCardsCountEl) {
    profileCardsCountEl.textContent = stats.cardCount;
  }
  const profileCollectionValueEl = document.getElementById('profile-collection-value');
  if (profileCollectionValueEl) {
    profileCollectionValueEl.textContent = `${zahlLokal(stats.totalValue, 2)} €`;
    setzeSammlungsNotiz(collectionValueNote(stats));
  }
}

function setCollectionSort(mode) {
  window.collectionSortMode = mode || 'set-newest';
  filterCollection();
}

function setCollectionFilter(mode) {
  window.collectionFilterMode = mode || 'all';
  filterCollection();
}

async function clearCollection() {
  if (!requireSignIn()) return;
  const user = auth.currentUser;

  if (!window.userCollection || window.userCollection.size === 0) {
    showNotification(fcText('notif.collectionAlreadyEmpty', 'Collection is already empty'), 'info');
    return;
  }

  const _frageSammlung = getLang()==='de' ? 'Wirklich die gesamte Sammlung zurücksetzen? Alle Karten werden auf „nicht im Besitz“ gesetzt.' : 'Really reset the entire collection? All cards will be set to "not owned".';
  const ok = await (window.zeigeBestaetigung ? window.zeigeBestaetigung({ text: _frageSammlung, gefaehrlich: true }) : confirm(_frageSammlung));
  if (!ok) return;

  try {
    // update(), NOT set({merge:true}): merging an EMPTY map is a no-op, so the
    // server kept every collectionCounts key. `collection` (an array) was
    // replaced, but the loader falls back to the count keys when the array is
    // empty (firebase-globals.js), so the whole collection came back on the next
    // reload — the reset only ever looked like it worked.
    await updateUserDoc({
      collection: [],
      collectionCounts: {},
      collectionReverseCounts: {},
      collectionVariantCounts: {}
    });

    window.userCollection = new Set();
    window.userCollectionCounts = new Map();
    window.userCollectionReverseCounts = new Map();
    window.userCollectionVariantCounts = new Map();
    updateCollectionUI();

    if (typeof renderCardDatabase === 'function' && window.filteredCardsData) {
      renderCardDatabase(window.filteredCardsData);
    }

    showNotification(fcText('notif.collectionCleared', 'Collection cleared'), 'success');
  } catch (error) {
    console.error('Error clearing collection:', error);
    showNotification(getLang()==='de' ? 'Fehler beim Leeren der Collection' : 'Error clearing the collection', 'error');
  }
}

async function clearWishlist() {
  if (!requireSignIn()) return;
  const user = auth.currentUser;

  if (!window.userWishlist || window.userWishlist.size === 0) {
    showNotification(getLang()==='de' ? 'Wishlist ist bereits leer' : 'Wishlist is already empty', 'info');
    return;
  }

  const _frageWunsch = getLang()==='de' ? 'Wirklich die gesamte Wunschliste leeren?' : 'Really clear the entire wishlist?';
  const ok = await (window.zeigeBestaetigung ? window.zeigeBestaetigung({ text: _frageWunsch, gefaehrlich: true }) : confirm(_frageWunsch));
  if (!ok) return;

  try {
    // update(), not set({merge:true}) — see clearCollection: merging an empty
    // map leaves every server-side count in place.
    await updateUserDoc({
      wishlist: [],
      wishlistCounts: {}
    });

    window.userWishlist = new Set();
    window.userWishlistCounts = new Map();
    updateWishlistUI();

    if (typeof renderCardDatabase === 'function' && window.filteredCardsData) {
      renderCardDatabase(window.filteredCardsData, { scrollToTop: false, wishlistUpdate: true });
    }
    if (typeof refreshMetaBinderOwnership === 'function') refreshMetaBinderOwnership();
    if (typeof refreshCustomBinderOwnership === 'function') refreshCustomBinderOwnership();

    showNotification(getLang()==='de' ? 'Wishlist wurde geleert' : 'Wishlist cleared', 'success');
  } catch (error) {
    console.error('Error clearing wishlist:', error);
    showNotification(getLang()==='de' ? 'Fehler beim Leeren der Wishlist' : 'Error clearing the wishlist', 'error');
  }
}

// ── Price-alert helpers ──────────────────────────────────────────
//
// Two pill styles surface deal/risk states in the Wishlist + Trade List
// grids without needing the user to read the price input field next to
// the live Cardmarket number:
//
//   buildWishlistTargetPill(cmPrice, userMaxPrice)
//     Green "🎯 Unter deinem Ziel!" when the live Cardmarket low price
//     has dropped to (or below) the user's wishlist max. Mirrors the
//     bot's wishlist notification trigger — same logic, in-page
//     version for the manual scroll-through case.
//
//   buildTradelistUnderpricedPill(cmPrice, userMinPrice)
//     Red "⚠ Preis Check" when the live Cardmarket trend price is far
//     enough above the user's listed trade price — staffelt seit FE-121
//     nach dem eigenen Preis (preisCheckSchwelle). Der Bot-Alarm
//     (scripts/send_price_alerts.py) hat seine eigene Nutzerschwelle.
const TRADELIST_NOTIFY_THRESHOLD_PCT = 10;

// (2026-06-10 audit) Wraps window.parseLocaleNumber with the
// price-specific "0 or negative → null" convention this file relies on.
function _parsePriceNum(raw) {
  if (raw === undefined || raw === null || raw === '') return null;
  const n = window.parseLocaleNumber(raw, NaN);
  return (isNaN(n) || n <= 0) ? null : n;
}

function buildWishlistTargetPill(cmPriceRaw, userMaxRaw) {
  const cm = _parsePriceNum(cmPriceRaw);
  const max = _parsePriceNum(userMaxRaw);
  if (cm === null || max === null) return '';
  if (cm > max) return '';
  // 29.08.2026: Text und Titel kommen aus der Sprachtabelle. Vorher
  // standen sie fest auf Deutsch und erschienen so auch im englischen
  // Modus — im Browser nachgemessen.
  const titel = t('preis.zielPillTitel')
    .replace('{cm}', `${cm.toFixed(2).replace('.', ',')} €`)
    .replace('{max}', `${max.toFixed(2).replace('.', ',')} €`);
  return `<div style="margin-top:4px;display:inline-flex;align-items:center;gap:4px;padding:2px 8px;background:linear-gradient(135deg,var(--solid-ok),#15803d);color:#fff;border-radius:999px;font-size: max(11px, 0.70em);font-weight:800;letter-spacing:0.02em;box-shadow:0 1px 4px rgba(22,163,74,0.35);" title="${escapeHtml(titel)}">${escapeHtml(t('preis.zielPill').replace('{cm}', `${cm.toFixed(2).replace('.', ',')} €`))}</div>`;
}

/*
 * FE-121 (Hausi 18.12.2026): der Preis Check staffelt nach DEINEM Preis.
 * Unter 3 € nur, wenn der Markt mindestens 5 € UND mindestens das Doppelte
 * deines Preises erreicht (FE-122, Hausi 23:46); ab 3 € ab 20 % Abstand zum
 * Markt; ab 10 € ab 10 %.
 */
function preisCheckSchwelle(eigenerPreis) {
  const p = Number(eigenerPreis);
  if (!(p >= 3)) return null;
  return p < 10 ? 20 : 10;
}
function preisCheckNoetig(markt, eigenerPreis) {
  const m = Number(markt), p = Number(eigenerPreis);
  if (!(m > 0) || !(p > 0)) return false;
  const pct = preisCheckSchwelle(p);
  if (pct === null) return m >= 5 && m >= 2 * p;
  return m >= p * (1 + pct / 100);
}
window.preisCheckSchwelle = preisCheckSchwelle;
window.preisCheckNoetig = preisCheckNoetig;

function buildTradelistUnderpricedPill(cmPriceRaw, userMinRaw) {
  const cm = _parsePriceNum(cmPriceRaw);
  const min = _parsePriceNum(userMinRaw);
  if (cm === null || min === null) return '';
  if (!preisCheckNoetig(cm, min)) return '';
  const deltaPct = ((cm - min) / min) * 100;
  // Pill text reads "⚠ Preis Check" rather than "+N % über Markt"
  // because the latter parsed visually as "(my price is) +43 % over
  // market" — exactly the opposite of what the trigger actually means
  // (market is N % above the user's listed minimum, so the user is
  // *underselling*). "Preis Check" is a neutral nudge: tap me and
  // look at the numbers. The hover title still surfaces the full
  // explanation including the delta for users who want the detail.
  const titel2 = t('preis.checkPillTitel')
    .replace('{cm}', `${cm.toFixed(2).replace('.', ',')} €`)
    .replace('{pct}', deltaPct.toFixed(0))
    .replace('{min}', `${min.toFixed(2).replace('.', ',')} €`);
  return `<div style="margin-top:4px;display:inline-flex;align-items:center;gap:4px;padding:2px 8px;background:linear-gradient(135deg,#dc2626,#b91c1c);color:#fff;border-radius:999px;font-size: max(11px, 0.70em);font-weight:800;letter-spacing:0.02em;box-shadow:0 1px 4px rgba(220,38,38,0.35);" title="${escapeHtml(titel2)}">${escapeHtml(t('preis.checkPill'))}</div>`;
}
// Expose for the cron-side reuse + bot tooling.
window.buildWishlistTargetPill = buildWishlistTargetPill;
window.buildTradelistUnderpricedPill = buildTradelistUnderpricedPill;
window.TRADELIST_NOTIFY_THRESHOLD_PCT = TRADELIST_NOTIFY_THRESHOLD_PCT;

// Select-all-on-focus for the Wishlist/Trade-List price inputs. On
// iOS the focus handler fires BEFORE the tap-driven cursor placement,
// so calling input.select() inline gets immediately undone. Deferring
// to a microtask via setTimeout(0) lets the tap-cursor settle, then
// the explicit setSelectionRange covers the cases (Safari + standalone
// PWA) where plain .select() still gets ignored. Side effect: tapping
// an already-focused field re-selects all — also what the user wants.
function selectPriceInput(el) {
  if (!el) return;
  setTimeout(() => {
    try {
      el.select();
      if (typeof el.setSelectionRange === 'function') {
        el.setSelectionRange(0, (el.value || '').length);
      }
    } catch (_) { /* iOS sometimes throws on type=text quirks */ }
  }, 0);
}
window.selectPriceInput = selectPriceInput;

// Update wishlist UI
/**
 * Trust marker for a displayed price.
 *
 * A price is only as good as the product it was read from. ~1.560 of our
 * (set,number) -> Cardmarket idProduct rows still come from the positional
 * heuristic, which provably mis-paired same-named siblings (OBF 223<->228,
 * 812 corrections in the live-verification sweep). Those rows now carry
 * mapping_status='unverified' and get a visible marker.
 *
 * The marker sits NEXT TO the number, never instead of it: the very card
 * that triggered this work (N's Darmanitan SVP 181) is unverified and its
 * price is correct — suppressing it would replace a right answer with no
 * answer. Of the 1.544 unverified rows only 390 are above 5 EUR; blanking
 * all of them would hide 1.154 numbers whose error cost is cents.
 *
 * Feature-detected, not per-card: cards from a service-worker-cached chunk
 * built before mapping_status existed carry no field at all, and "missing"
 * must not read as "unverified" (Prize Pack prints are synthesised in JS
 * and never carry it either). window.cardDBHasMappingStatus is true only
 * when the loaded dataset knows the field.
 */
// 29.08.2026: Beschriftung und Titel kommen aus der Sprachtabelle statt
// aus festem Deutsch. Die Schluessel stehen hier, die Texte dort — sonst
// waere die Tabelle zwar vollstaendig und die Anzeige trotzdem deutsch,
// genau der Zustand, den die Messung im englischen Modus gefunden hat.
const PRICE_TRUST_CASES = {
  unverified: {
    label: 'preis.unverifiziert',
    title: 'preis.unverifiziertTitel',
  },
  // Bis zum 20.08.2026 trugen 3.015 Preiszeilen ohne jede Zuordnungszeile
  // den Wert 'ok' — der Vorgabewert eines fehlenden Eintrags im Mischer.
  // Sie machen 24,8 % des Katalogwerts aus und sind seit dem 01.04.2026
  // nicht mehr angefasst worden. 'ok' hiess dort nicht "geprueft", sondern
  // "nichts bekannt".
  unmapped: {
    label: 'preis.ohneZuordnung',
    title: 'preis.ohneZuordnungTitel',
  },
  // 100 Produktnummern bedienen je zwei verschiedene Karten. Beide zeigen
  // denselben Preis, obwohl ihre Cardmarket-Links auf verschiedene Produkte
  // zeigen — mindestens eine der beiden Zahlen ist zwangslaeufig falsch.
  collision: {
    label: 'preis.nummerDoppelt',
    title: 'preis.nummerDoppeltTitel',
  },
};

function priceTrustBadge(card, cmUrl) {
  /* "2026-04-01..." -> "01.04.2026", wenn mehr als 30 Tage vor `jetzt`; sonst ''.
     Steht innen, weil Tests die Funktion einzeln ausschneiden. */
  function _preisDatumWennAlt(stand, jetzt) {
    const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(String(stand || ''));
    if (!m) return '';
    const d = Date.UTC(+m[1], +m[2] - 1, +m[3]);
    const alter = (jetzt.getTime() - d) / 86400000;
    return alter > 30 ? m[3] + '.' + m[2] + '.' + m[1] : '';
  }
  try {
    if (!window.cardDBHasMappingStatus) return '';
    if (!card) return '';
    const fall = PRICE_TRUST_CASES[card.mapping_status];
    if (!fall) return '';
    // DA-37 (03.10.2026, Tiefenanalyse D-11): 3.026 Preise ohne Zuordnung
    // stammen vom 01./02.04.2026 und standen ohne Datum da. Ist der Preis
    // aelter als 30 Tage, nennt die Plakette sein Datum.
    const datum = _preisDatumWennAlt(card.price_last_updated, new Date());
    const label = escapeHtml(t(fall.label) + (datum ? ' · ' + t('preis.vom').replace('{datum}', datum) : ''));
    const title = t(fall.title);
    if (cmUrl) {
      return `<a href="${escapeHtml(cmUrl)}" target="_blank" rel="noopener noreferrer" `
        + `class="price-unverified-badge" title="${escapeHtml(title)}">${label}</a>`;
    }
    return `<span class="price-unverified-badge" title="${escapeHtml(title)}">${label}</span>`;
  } catch (_) {
    return '';
  }
}
if (typeof window !== 'undefined') window.priceTrustBadge = priceTrustBadge;

/* UI-166 (Hausi 25.11.2026): „damit ich immer die richtige Menge in der
 * Wishlist setzen kann“ — wie oft die Karte auf Majors gespielt wird, in den
 * Listen, die sie spielen: meist N× · max M×. Zahlen aus
 * data/major_kartenmengen.json (scripts/build_major_kartenmengen.py). */
function wunschMajorZeile(set, nummer, gewuenscht) {
  const de = !(typeof getLang === 'function' && getLang() === 'en');
  const daten = window.majorKartenmengen;
  if (!daten || !daten.karten) return '';
  const k = daten.karten[`${String(set || '').toUpperCase()}-${String(nummer || '')}`];
  if (!k) {
    return `<div class="wunsch-major leer">${de ? 'Majors: nicht gespielt' : 'Majors: not played'}</div>`;
  }
  const zuViel = gewuenscht > k.max;
  const titel = de
    ? `In ${k.decks} Major-Listen: am häufigsten ${k.meist}×, höchstens ${k.max}×` + (zuViel ? ` — auf der Wunschliste stehen ${gewuenscht}×` : '')
    : `In ${k.decks} major lists: most often ${k.meist}×, at most ${k.max}×` + (zuViel ? ` — your wishlist has ${gewuenscht}×` : '');
  return `<div class="wunsch-major${zuViel ? ' zu-viel' : ''}" title="${escapeHtml(titel)}">`
    + `<span class="wunsch-major-titel">Majors</span> <span class="wunsch-major-werte">${de ? 'meist' : 'usually'} <b>${k.meist}×</b> · max <b>${k.max}×</b></span></div>`;
}
/* UI-168 (Hausi 25.11.2026): Schnellfilter „Nur Meta-Karten“ — dieselben Daten
   wie die Majors-Zeile. Solange die Daten fehlen, wird nichts weggefiltert. */
function wunschIstMeta(set, nummer) {
  const daten = window.majorKartenmengen;
  if (!daten || !daten.karten) return true;
  return !!daten.karten[`${String(set || '').toUpperCase()}-${String(nummer || '')}`];
}
function wunschMetaFilterUmschalten() {
  window.wunschNurMeta = !window.wunschNurMeta;
  const knopf = document.getElementById('wishlist-meta-filter');
  if (knopf) {
    knopf.setAttribute('aria-pressed', window.wunschNurMeta ? 'true' : 'false');
    knopf.classList.toggle('toolbar-action--green', !!window.wunschNurMeta);
  }
  if (typeof filterWishlist === 'function') filterWishlist();
}
window.wunschMetaFilterUmschalten = wunschMetaFilterUmschalten;

function majorKartenmengenLaden() {
  if (window.majorKartenmengen || window._majorKartenmengenLaedt) return;
  window._majorKartenmengenLaedt = true;
  fetch('data/major_kartenmengen.json', { cache: 'no-cache' })
    .then(r => (r.ok ? r.json() : null))
    .then(d => {
      window.majorKartenmengen = d || { karten: {} };
      const such = document.getElementById('wishlist-search');
      const set = document.getElementById('wishlist-set-filter');
      if (typeof updateWishlistUI === 'function') updateWishlistUI(such ? such.value : '', set ? set.value : '');
    })
    .catch(() => { window.majorKartenmengen = { karten: {} }; });
}

/* UI-167 (25.11.2026, Hausi am iPhone): „+“ auf einer Wunschlisten-Karte baut
   das ganze Raster neu; die Seite sprang, man musste zur Karte zurueckscrollen.
   Zwei Sicherungen: das Bild reserviert seine Hoehe (aspect-ratio), und die
   zuletzt angetippte Kachel — sonst die erste sichtbare — steht nach dem
   Neuaufbau an derselben Stelle im Fenster. */
function wunschKacheln(grid) {
  return Array.prototype.filter.call(grid.children, k => k.dataset && k.dataset.wunschId);
}
function wunschAnkerMerken(grid) {
  if (!grid._wunschAnkerHoerer) {
    grid._wunschAnkerHoerer = true;
    grid.addEventListener('pointerdown', e => {
      const k = e.target && e.target.closest ? e.target.closest('[data-wunsch-id]') : null;
      if (k) grid._wunschZuletzt = k.dataset.wunschId;
    }, true);
  }
  const kacheln = wunschKacheln(grid);
  const k = kacheln.find(x => x.dataset.wunschId === grid._wunschZuletzt)
    || kacheln.find(x => x.getBoundingClientRect().bottom > 0);
  return k ? { id: k.dataset.wunschId, top: k.getBoundingClientRect().top } : null;
}
function wunschAnkerHalten(grid, anker) {
  if (!anker) return;
  const k = wunschKacheln(grid).find(x => x.dataset.wunschId === anker.id);
  if (!k) return;
  const d = k.getBoundingClientRect().top - anker.top;
  if (Math.abs(d) > 1) window.scrollBy({ top: d, behavior: 'instant' });
}

function updateWishlistUI(searchFilter = '', setFilter = '') {
  if (typeof window.staplesHerzenAbgleichen === 'function') window.staplesHerzenAbgleichen();
  const wishlistGrid = document.getElementById('wishlist-grid');
  if (!wishlistGrid) return;
  majorKartenmengenLaden();

  // Update tab counter (always reflects total size)
  const tabCount = document.getElementById('tab-count-wishlist');
  if (tabCount) {
    const n = window.userWishlist ? window.userWishlist.size : 0;
    tabCount.textContent = n > 0 ? `(${n})` : '';
  }

  if (!window.userWishlist || window.userWishlist.size === 0) {
    const t = (typeof window.t === 'function') ? window.t : (k) => k;
    const isDe = (typeof getLang === 'function') ? getLang() === 'de' : false;
    wishlistGrid.innerHTML = window.getEmptyStateHtml({
      icon:  'heart',
      title: t('emptyState.wishlist') || (isDe ? 'Deine Wunschliste ist leer' : 'Your wishlist is empty'),
      body:  isDe
        ? 'Finde Karten in der Karten-Datenbank und tippe auf das Herz, um sie hinzuzufügen.'
        : 'Find cards in the Card Database and tap the heart to add them.',
      cta:   { label: isDe ? 'Karten finden' : 'Find Cards', onclick: "switchTabAndUpdateMenu('cards')" },
      // The other reason this list is empty: the user already has a list from
      // the Telegram bot and nothing to browse for. Sending them to the Card
      // Database in that case is the wrong next step.
      cta2:  { label: isDe ? '📋 Liste einfügen' : '📋 Paste list', onclick: "wishlistBotImportOpen()" },
    });
    const searchResults = document.getElementById('wishlist-search-results');
    if (searchResults) searchResults.textContent = '';
    if (window.Tausch) window.Tausch.leiste('rein');
    return;
  }

  const allCards = window.allCardsDatabase || [];

  // Populate set dropdown from current wishlist cards (once per call)
  const setDropdown = document.getElementById('wishlist-set-filter');
  if (setDropdown) {
    const setsInWishlist = new Set();
    window.userWishlist.forEach(cardId => {
      const [, cardSet] = cardId.split('|');
      if (cardSet) setsInWishlist.add(cardSet);
    });
    const currentVal = setDropdown.value;
    // Was hardcoded English, so a German user saw "All Sets" on a German page.
    const allSetsLabel = (typeof window.t === 'function' && window.t('profile.allSets'))
      || ((typeof getLang === 'function' && getLang() === 'de') ? 'Alle Sets' : 'All Sets');
    setDropdown.innerHTML = '<option value="">' + escapeHtml(allSetsLabel) + '</option>';
    [...setsInWishlist].sort().forEach(s => {
      const opt = document.createElement('option');
      opt.value = s;
      opt.textContent = s;
      if (s === currentVal) opt.selected = true;
      setDropdown.appendChild(opt);
    });
  }

  const wishlistHtml = [];
  let totalCards = 0;
  let matchingCards = 0;
  let totalValue = 0;

  window.userWishlist.forEach(cardId => {
    const [cardName, cardSet, cardNumber] = cardId.split('|');

    const card = allCards.find(c =>
      c.name === cardName &&
      c.set === cardSet &&
      c.number === cardNumber
    );

    if (card && card.image_url) {
      totalCards++;
      const wantedCount = window.userWishlistCounts ? (window.userWishlistCounts.get(cardId) || 1) : 1;

      // Apply set filter
      if (setFilter && cardSet !== setFilter) return;
      if (window.wunschNurMeta && !wunschIstMeta(cardSet, cardNumber)) return;

      // Apply search filter
      if (searchFilter) {
        const searchLower = searchFilter.toLowerCase();
        if (!card.name.toLowerCase().includes(searchLower) &&
            !cardSet.toLowerCase().includes(searchLower) &&
            !cardNumber.toLowerCase().includes(searchLower)) return;
      }

      matchingCards++;

      const safeNameHtml = escapeHtml(card.name);
      const safeSetHtml = escapeHtml(cardSet);
      const safeNumberHtml = escapeHtml(cardNumber);
      const safeImageAttr = escapeHtml(card.image_url);
      const safeImageJs = escapeJsSingleQuoted(card.image_url);
      const safeNameJs = escapeJsSingleQuoted(card.name);
      const safeCardIdJs = escapeJsSingleQuoted(cardId);

      // Headline price = TREND (eur_price), like every other surface.
      //
      // This used to be eur_low, and that is what produced the reported
      // "4,66 € on a 16 € card": eur_low is Cardmarket's cheapest offer
      // across ALL conditions, languages and countries, while the link
      // right next to it opens the DE/EN-filtered page (starting at
      // 14,99 €). The displayed number was therefore not findable on the
      // linked page — the documented 13,07-vs-4,89 trap. Trend is above
      // low on 15.040 of 17.346 priced rows, so the wishlist total was
      // systematically far below reality.
      //
      // eur_low stays visible as a secondary "ab X €" line and keeps
      // driving the budget pill + the Telegram alert (both answer "can I
      // buy it at my target now?", where the floor is the right number
      // and must stay byte-identical between the two).
      const lowRaw = card.eur_low;
      const trendRaw = card.eur_price || card.eur_low;
      const wishlistPriceRaw = lowRaw;   // pill/bot semantics — unchanged
      const price = trendRaw ? parseLocaleNumber(trendRaw, 0) : 0;
      const lowPrice = lowRaw ? parseLocaleNumber(lowRaw, 0) : 0;
      const priceDisplay = (!isNaN(price) && price > 0) ? `${price.toFixed(2).replace('.', ',')} €` : 'N/A';
      const lowDisplay = (!isNaN(lowPrice) && lowPrice > 0 && lowPrice < price)
        ? `ab ${lowPrice.toFixed(2).replace('.', ',')} €` : '';
      if (!isNaN(price) && price > 0) totalValue += price * wantedCount;

      // Cardmarket link
      const rawCmUrl = card.cardmarket_url || '';
      const cmUrl = rawCmUrl ? rawCmUrl.split('?')[0] + '?sellerCountry=7&language=1,3' : '';
      const safeCmUrl = escapeHtml(cmUrl);

      // Owned count from collection — FE-111: jede Fassung dieses Prints zaehlt
      const ownedCount = sammlungGesamt(cardId);

      // Max copies allowed in a deck
      const maxCopies = (typeof getLegalMaxCopies === 'function') ? getLegalMaxCopies(card) : 4;
      const maxLabel = maxCopies >= 59 ? '∞' : maxCopies;

      // User's max price (budget)
      const maxPrice = window.userWishlistMaxPrices ? (window.userWishlistMaxPrices.get(cardId) || '') : '';
      const maxPriceVal = maxPrice ? parseFloat(maxPrice).toFixed(2).replace('.', ',') : '';

      wishlistHtml.push(`
        <div data-wunsch-id="${escapeHtml(cardId)}" style="position: relative; border-radius: 8px; overflow: hidden; box-shadow: 0 2px 8px rgba(0,0,0,0.1); transition: transform 0.2s;" onmouseover="this.style.transform='translateY(-4px)'" onmouseout="this.style.transform=''">
          <img src="${safeImageAttr}" alt="${safeNameHtml}" style="width: 100%; aspect-ratio: 2.5 / 3.5; object-fit: cover; display: block; cursor: pointer;" loading="lazy" decoding="async" onerror="if(!this.dataset.retried){this.dataset.retried='1';var s=this.src;this.src='';setTimeout(()=>{this.src=s;},3000);}" onclick="showImageView('${safeImageJs}', '${safeNameJs}', '${escapeJsSingleQuoted(card.cardmarket_url || '')}', '${escapeJsSingleQuoted(cardSet || '')}', '${escapeJsSingleQuoted(cardNumber || '')}')">
          <div style="position: absolute; top: 5px; left: 5px; background: #aa5a13; color: white; min-width: 25px; height: 25px; border-radius: 50%; display: flex; align-items: center; justify-content: center; font-size: 13px; font-weight: bold; box-shadow: 0 2px 8px rgba(0,0,0,0.3); padding: 0 4px;" title="${wantedCount}× ${getLang()==='de' ? 'gesucht' : 'wanted'}">${wantedCount}x</div>
          <div style="position: absolute; top: 5px; right: 5px; display: flex; gap: 4px;">
            <button onclick="addToWishlist('${safeCardIdJs}')" style="background: #aa5a13; color: white; border: none; width: 26px; height: 26px; border-radius: 50%; cursor: pointer; font-size: 16px; font-weight: bold; box-shadow: 0 2px 8px rgba(0,0,0,0.3); display: flex; align-items: center; justify-content: center;" title="${getLang()==='de' ? 'Noch eine gesucht' : 'Need more'} (${wantedCount}/4)">+</button>
            <button onclick="removeFromWishlist('${safeCardIdJs}')" style="background: var(--solid-bad); color: white; border: none; width: 26px; height: 26px; border-radius: 50%; cursor: pointer; font-size: 16px; font-weight: bold; box-shadow: 0 2px 8px rgba(0,0,0,0.3); display: flex; align-items: center; justify-content: center;" title="${getLang()==='de' ? 'Eine Kopie entfernen' : 'Remove copy'}">−</button>
          </div>
          <div class="wunsch-info">
            <div class="wunsch-name">${safeNameHtml}</div>
            <div class="wunsch-set">${safeSetHtml} ${safeNumberHtml}</div>
            <div class="wunsch-preis">${cmUrl
              ? `<a href="${safeCmUrl}" target="_blank" rel="noopener noreferrer" class="wunsch-trend" title="${getLang() === 'de' ? 'Auf Cardmarket ansehen' : 'View on Cardmarket'}">${priceDisplay}</a>${priceTrustBadge(card, cmUrl)}`
              : `<span class="wunsch-trend ohne">${priceDisplay}</span>${priceTrustBadge(card, cmUrl)}`}${lowDisplay ? `<span class="wunsch-ab">${lowDisplay}</span>` : ''}</div>
            ${wunschMajorZeile(cardSet, cardNumber, wantedCount)}
            <div class="wunsch-ziel">
              <span class="wunsch-ziel-label">${getLang()==='de' ? 'Ziel' : 'Target'}</span>
              <input data-klein class="wunsch-ziel-input" inputmode="decimal" value="${maxPriceVal}" placeholder="—"
                aria-label="${(typeof getLang === 'function' && getLang() === 'en') ? `Maximum price for ${safeNameHtml}` : `Höchstpreis für ${safeNameHtml}`}"
                onfocus="selectPriceInput(this)" onblur="saveWishlistMaxPrice('${safeCardIdJs}', this.value)"
                onkeydown="if(event.key==='Enter'){this.blur();}">
              <span class="wunsch-ziel-eur">€</span>
              ${buildWishlistTargetPill(wishlistPriceRaw, maxPrice)}
            </div>
            ${window.Tausch ? window.Tausch.knopf('rein', cardId, price, card.name) : ''}
            <div class="wunsch-knoepfe">
              <button type="button" data-klein class="wunsch-knopf wunsch-prints" onclick="openRaritySwitcherFromDB('${safeNameJs}', '${escapeJsSingleQuoted(cardSet || '')}', '${escapeJsSingleQuoted(cardNumber || '')}', 'wunschliste')" title="${getLang()==='de' ? 'Andere Prints dieser Karte — einzeln auf die Wunschliste' : 'Other prints of this card — add individually to the wishlist'}">★<span class="wunsch-knopf-text"> Prints</span></button>
              <button type="button" data-klein class="wunsch-knopf wunsch-sammlung${ownedCount > 0 ? ' hat' : ''}" onclick="addOwnedFromWishlist('${safeCardIdJs}')" title="${escapeHtml(t('akt.addCollectionOwned').replace('{n}', ownedCount))}">+<span class="wunsch-knopf-text"> ${getLang()==='de' ? 'Sammlung' : 'Owned'}</span> ${ownedCount}/${maxLabel}</button>
              <button type="button" data-klein class="wunsch-knopf wunsch-entfernen" onclick="wunschlisteKarteEntfernen('${safeCardIdJs}', '${escapeHtml(safeNameJs)}')" title="${getLang()==='de' ? 'Von der Wunschliste entfernen' : 'Remove from wishlist'}" aria-label="${getLang()==='de' ? 'Entfernen' : 'Remove'}">✕</button>
            </div>
          </div>
        </div>
      `);
    }
  });

  // Update search results info
  const searchResults = document.getElementById('wishlist-search-results');
  if (searchResults) {
    const isFiltered = searchFilter || setFilter || window.wunschNurMeta;
    const valueStr = totalValue > 0 ? ` · ~${totalValue.toFixed(2).replace('.', ',')} €` : '';
    searchResults.textContent = isFiltered
      ? ((getLang() === 'de') ? `${matchingCards} von ${totalCards} Karten${valueStr}` : `Showing ${matchingCards} of ${totalCards} cards${valueStr}`)
      : (totalCards > 0 ? ((getLang() === 'de') ? `${totalCards} ${totalCards === 1 ? 'Karte' : 'Karten'}${valueStr}` : `${totalCards} ${totalCards === 1 ? 'card' : 'cards'}${valueStr}`) : '');
  }

  if (wishlistHtml.length > 0) {
    const anker = wunschAnkerMerken(wishlistGrid);
    wishlistGrid.innerHTML = wishlistHtml.join('');
    wunschAnkerHalten(wishlistGrid, anker);
  } else if (searchFilter || setFilter || window.wunschNurMeta) {
    wishlistGrid.innerHTML = getEmptyStateBoxHtml({ title: getLang() === 'de' ? 'Keine Karten gefunden' : 'No cards found', description: getLang() === 'de' ? 'Zu diesen Filtern passt keine Karte.' : 'No cards match your current filters.', icon: 'cards' });
  } else {
    wishlistGrid.innerHTML = getEmptyStateBoxHtml({ title: t('leer.wishlistTitle'), description: t('leer.wishlistDesc'), icon: 'pokeball' });
  }
  if (window.Tausch) window.Tausch.leiste('rein');
}

// Open wishlist as compact grid modal (for screenshot / sharing)
function openWishlistGridModal() {
  if (!window.userWishlist || window.userWishlist.size === 0) {
    showNotification(fcText('notif.wishlistEmpty', 'Wishlist is empty'), 'info');
    return;
  }

  const modal = document.getElementById('wishlistGridModal');
  const grid = document.getElementById('wishlistCompactGrid');
  if (!modal || !grid) return;

  const allCards = window.allCardsDatabase || [];
  let html = '';

  window.userWishlist.forEach(cardId => {
    const [cardName, cardSet, cardNumber] = cardId.split('|');
    // Index lookup, not a linear scan: Prize Pack prints live in
    // cardIndexBySetNumber only, so allCards.find() never saw them and every
    // stamped card exported without a price. Also O(1) instead of O(20k) per row.
    const card = _lookupCardBySetNumber(cardSet, cardNumber)
      || allCards.find(c => c.name === cardName && c.set === cardSet && c.number === cardNumber);
    if (!card || !card.image_url) return;

    const wantedCount = window.userWishlistCounts ? (window.userWishlistCounts.get(cardId) || 1) : 1;
    const maxPrice = window.userWishlistMaxPrices ? (window.userWishlistMaxPrices.get(cardId) || 0) : 0;
    const safeImage = escapeHtml(card.image_url);
    const safeName = escapeHtml(card.name);

    // Soft budget chip at bottom of the card image. Reads "ca" (circa)
    // rather than "max" so the buyer leaves room for negotiation when
    // they hand the screenshot to a seller via WhatsApp / Telegram —
    // user feedback after the first export round. Matches the tradelist
    // export's "ca …" chip styling.
    const maxPriceStrip = maxPrice > 0
      ? `<div style="position:absolute;bottom:0;left:0;right:0;background:rgba(142,68,173,0.85);color:#fff;text-align:center;font-size:8px;font-weight:700;padding:2px 0;border-radius:0 0 5px 5px;white-space:nowrap;overflow:hidden;">ca ${maxPrice.toFixed(2).replace('.',',')} €</div>`
      : '';

    html += `<div class="compact-card" data-export-card${maxPrice > 0 ? ` data-max-price="${maxPrice.toFixed(2)}"` : ''}>
      <img src="${safeImage}" alt="${safeName}" style="width:100%;display:block;border-radius:5px;" loading="lazy" decoding="async" onerror="if(!this.dataset.retried){this.dataset.retried='1';var s=this.src;this.src='';setTimeout(()=>{this.src=s;},3000);}">
      ${wantedCount > 1 ? `<span class="compact-badge" style="position:absolute;top:2px;right:2px;background:#aa5a13;color:#fff;border-radius:50%;min-width:20px;height:20px;display:flex;align-items:center;justify-content:center;font-size:11px;font-weight:bold;box-shadow:0 1px 4px rgba(0,0,0,.4);padding:0 3px;">${wantedCount}x</span>` : ''}
      ${maxPriceStrip}
    </div>`;
  });

  grid.innerHTML = html || `<p style="color: var(--ink-3);">${t('ui.noCardsShow')}</p>`;
  modal.classList.add('show');
  if (window.HintergrundSperre) window.HintergrundSperre.sperren('wunschliste-bilder');
}

function closeWishlistGridModal() {
  const modal = document.getElementById('wishlistGridModal');
  if (modal) modal.classList.remove('show');
  if (window.HintergrundSperre) window.HintergrundSperre.freigeben('wunschliste-bilder');
}

function exportWishlistAsImage() {
  const grid = document.getElementById('wishlistCompactGrid');
  if (!grid) return;
  if (typeof exportDeckAsImage === 'function') {
    exportDeckAsImage(grid, 'Wishlist');
  } else {
    showNotification(fcText('notif.imageExportUnavailable', 'Image export not available'), 'error');
  }
}

// Add a copy to collection AND auto-decrement wishlist count
async function addOwnedFromWishlist(cardId) {
  if (!requireSignIn()) return;
  const user = auth.currentUser;
  // Add to collection (respects 4-max internally)
  await addToCollection(cardId);

  // Auto-decrement wishlist if still on it
  if (window.userWishlist && window.userWishlist.has(cardId)) {
    const wantedCount = window.userWishlistCounts ? (window.userWishlistCounts.get(cardId) || 1) : 1;
    if (wantedCount > 0) {
      await removeFromWishlist(cardId);
    }
  }
}

// Save max price user is willing to pay for a wishlist card.
// Also clears the per-card snooze marker so the next daily Telegram
// run re-evaluates this card without the 48 h cool-down blocking it.
// A price change is a new intent — if the user just bumped their max
// from 5 € to 100 €, they want the next run to ping them about it
// even if the bot pinged them about this same card two hours ago.
async function saveWishlistMaxPrice(cardId, rawValue) {
  const user = auth.currentUser;
  if (!user) return;

  // Parse: accept comma or dot as decimal separator
  const cleaned = rawValue.replace(',', '.').trim();
  const val = parseFloat(cleaned);

  try {
    // Varargs + FieldPath: a cardId containing '[' or ']' would otherwise be
    // parsed as a field path and rejected (see countFieldRef).
    const alertPath = countFieldRef('priceAlerts', 'telegram', 'lastNotified', cardId);
    const pricePath = countFieldRef('wishlistMaxPrices', cardId);
    if (!cleaned || isNaN(val) || val <= 0) {
      await db.collection('users').doc(user.uid).update(
        alertPath, firebase.firestore.FieldValue.delete(),
        pricePath, firebase.firestore.FieldValue.delete());
      if (window.userWishlistMaxPrices) window.userWishlistMaxPrices.delete(cardId);
    } else {
      const rounded = Math.round(val * 100) / 100;
      await db.collection('users').doc(user.uid).update(
        alertPath, firebase.firestore.FieldValue.delete(),
        pricePath, rounded);
      if (!window.userWishlistMaxPrices) window.userWishlistMaxPrices = new Map();
      window.userWishlistMaxPrices.set(cardId, rounded);
    }
  } catch (error) {
    console.error('Error saving wishlist max price:', error);
  }
}

// Copy wishlist data to clipboard as text
function copyWishlistToClipboard() {
  if (!window.userWishlist || window.userWishlist.size === 0) {
    showNotification(fcText('notif.wishlistEmpty', 'Wishlist is empty'), 'info');
    return;
  }
  const allCards = window.allCardsDatabase || [];
  const lines = [];
  let totalVal = 0;

  window.userWishlist.forEach(cardId => {
    const [cardName, cardSet, cardNumber] = cardId.split('|');
    // Index lookup, not a linear scan: Prize Pack prints live in
    // cardIndexBySetNumber only, so allCards.find() never saw them and every
    // stamped card exported without a price. Also O(1) instead of O(20k) per row.
    const card = _lookupCardBySetNumber(cardSet, cardNumber)
      || allCards.find(c => c.name === cardName && c.set === cardSet && c.number === cardNumber);
    const count = window.userWishlistCounts ? (window.userWishlistCounts.get(cardId) || 1) : 1;
    const price = card && card.eur_price ? parseLocaleNumber(card.eur_price, 0) : 0;
    const priceStr = (!isNaN(price) && price > 0) ? `${price.toFixed(2).replace('.', ',')} €` : '';
    const maxP = window.userWishlistMaxPrices ? (window.userWishlistMaxPrices.get(cardId) || 0) : 0;
    const maxPStr = maxP > 0 ? ` (max ${maxP.toFixed(2).replace('.', ',')} €)` : '';
    if (!isNaN(price) && price > 0) totalVal += price * count;
    lines.push(`${count}x ${cardName} (${cardSet} ${cardNumber})${priceStr ? ' - ' + priceStr : ''}${maxPStr}`);
  });

  const totalStr = totalVal > 0 ? `\n\nTotal: ~${totalVal.toFixed(2).replace('.', ',')} €` : '';
  const text = `Wishlist (${window.userWishlist.size} cards):\n${lines.join('\n')}${totalStr}`;

  if (navigator.clipboard && typeof navigator.clipboard.writeText === 'function') {
    navigator.clipboard.writeText(text).then(() => {
      showNotification(fcText('notif.wishlistCopied', 'Wishlist copied to clipboard!'), 'success');
    }).catch(() => _fallbackCopyWishlist(text));
  } else {
    _fallbackCopyWishlist(text);
  }
}

function _fallbackCopyWishlist(text) {
  const ta = document.createElement('textarea');
  ta.value = text;
  ta.style.cssText = 'position:fixed;left:-9999px';
  document.body.appendChild(ta);
  ta.select();
  try { document.execCommand('copy'); showNotification(fcText('notif.wishlistCopiedShort', 'Wishlist copied!'), 'success'); } catch (_) { showNotification(fcText('notif.copyFailed', 'Copy failed'), 'error'); }
  document.body.removeChild(ta);
}

// Cardmarket Wants helper.
//
// Cardmarket's "Add Decklist to Wants" parser only matches by NAME +
// (for Pokémon) attack/ability text — it has no set-code disambiguation
// (verified live: "1x Drakloak" returns "no matches", whereas "1x Team
// Rocket's Petrel" works because there's only one such Trainer).
//
// We don't have attack text in the local DB. Instead we build TWO
// paths and let the user pick:
//
//   1) Paste-text:  "Nx <Card Name>"  — works for unique-name cards
//                   (most Trainers / Items / Energy)
//   2) Direct URLs: each card's print-specific Cardmarket page from
//                   `cardmarket_url` (already in cards_chunk_*.json)
//                   — reliable for every card including Pokémon, but
//                   one tab per card.
//
// Both are presented in a modal (#wishlistCardmarketModal) so the
// user can copy the text AND/OR open the direct links.
// One-time fetch of pokemon_card_text.json — built by
// backend/scrapers/pokemon_card_text_scraper.py. Maps "{set}|{number}"
// to the space-separated ability+attack names Cardmarket's Wants
// parser needs after the card name for Pokémon disambiguation.
// Trainer/Item/Energy entries are absent (or empty) — the parser
// matches them by name alone, no disambiguation needed.
let _pokemonCardTextPromise = null;
function _loadPokemonCardText() {
  if (_pokemonCardTextPromise) return _pokemonCardTextPromise;
  _pokemonCardTextPromise = fetch('data/pokemon_card_text.json', { cache: 'no-cache' })
    .then(r => r.ok ? r.json() : {})
    .catch(() => ({}));
  return _pokemonCardTextPromise;
}

async function copyWishlistForCardmarket() {
  if (!window.userWishlist || window.userWishlist.size === 0) {
    showNotification(fcText('notif.wishlistEmpty', 'Wishlist is empty'), 'info');
    return;
  }
  const eintraege = [];
  window.userWishlist.forEach(cardId => {
    eintraege.push({ cardId, count: window.userWishlistCounts ? (window.userWishlistCounts.get(cardId) || 1) : 1 });
  });
  return cardmarketWantsOeffnen(eintraege);
}

// FE-116 (18.12.2026): dasselbe Fenster fuer jede Liste [{cardId: "Name|SET|Nr", count}] —
// die Wunschliste und die fehlenden Karten der Archetyp-Boxen.
async function cardmarketWantsOeffnen(eintraege) {
  const allCards = window.allCardsDatabase || [];
  const cardText = await _loadPokemonCardText().catch(() => ({}));

  // Build per-(name+set+number) entries with the card's Cardmarket
  // URL when available. Strip the `?utm_*` referral query so links
  // stay clean when the user pastes them into Cardmarket.
  const items = [];
  (eintraege || []).forEach(({ cardId, count }) => {
    const [cardName, cardSet, cardNumber] = String(cardId || '').split('|');
    if (!cardName) return;
    // See the note on the wishlist copy export — index first so Prize Pack
    // prints resolve at all.
    const card = _lookupCardBySetNumber(cardSet, cardNumber)
      || allCards.find(c => c && c.name === cardName && c.set === cardSet && c.number === cardNumber);
    let url = '';
    if (card && card.cardmarket_url) url = String(card.cardmarket_url).split('?')[0];
    const disambiguation = (cardText && cardText[`${cardSet}|${cardNumber}`]) || '';
    items.push({ count, name: cardName, set: cardSet || '', number: cardNumber || '', url, disambiguation });
  });

  // Aggregate paste-text counts by (name + disambiguation). Reprints
  // of the same physical card share a disambiguation string, so
  // "1x Drakloak Recon Directive Dragon Headbutt" + the SVI-base
  // Drakloak with the same attacks collapse to one line. Different
  // Pokémon with the same name but different attacks (e.g. Mew EX
  // Restart Genome Hacking vs Mew EX Genesect Saga) stay separate
  // and Cardmarket treats them as two distinct wants-entries.
  const pasteKey = ({ name, disambiguation }) =>
    disambiguation ? `${name} ${disambiguation}` : name;
  const pasteCounts = new Map();
  items.forEach(it => {
    const key = pasteKey(it);
    pasteCounts.set(key, (pasteCounts.get(key) || 0) + it.count);
  });
  const pasteText = Array.from(pasteCounts, ([key, count]) => `${count}x ${key}`).join('\n');

  // Surface "no disambiguation data yet" Pokémon to the user — these
  // will fall back to bare name in the paste-text and may be rejected
  // by Cardmarket. Treat any wishlist entry where a card with the
  // same name has multiple printings as "potentially Pokémon needing
  // attacks" if no disambiguation is available.
  const missingDisambig = items.filter(it => {
    if (it.disambiguation) return false;
    // Heuristic: only flag cards where multiple printings of the same
    // name exist in the DB AND the type is Pokémon (Basic / Stage 1
    // / Stage 2 / V / VMAX / etc., not Trainer / Item / Energy).
    const card = _lookupCardBySetNumber(it.set, it.number)
      || allCards.find(c => c && c.name === it.name && c.set === it.set && c.number === it.number);
    const type = card ? (card.type || '') : '';
    const isPokemon = type && !/^(Supporter|Item|Tool|Stadium|Basic Energy|Special Energy|Energy)$/i.test(type);
    return isPokemon;
  });

  _populateCardmarketWishlistModal({ items, pasteText, totalCount: items.length, missingDisambig });
  const modal = document.getElementById('wishlistCardmarketModal');
  if (modal) modal.classList.add('show');
  if (window.HintergrundSperre) window.HintergrundSperre.sperren('wunschliste-cardmarket');
}

window.cardmarketWantsOeffnen = cardmarketWantsOeffnen;

function closeCardmarketWishlistModal() {
  const modal = document.getElementById('wishlistCardmarketModal');
  if (modal) modal.classList.remove('show');
  if (window.HintergrundSperre) window.HintergrundSperre.freigeben('wunschliste-cardmarket');
}

function _populateCardmarketWishlistModal({ items, pasteText, totalCount, missingDisambig }) {
  const textarea = document.getElementById('cardmarketPasteTextarea');
  if (textarea) textarea.value = pasteText;

  const hint = document.getElementById('cardmarketPasteHint');
  if (hint) {
    // Befund B (30.08.2026): das ganze Wants-Fenster stand auf Englisch,
    // auch dieser im Skript erzeugte Hinweis.
    if (totalCount === 0) {
      hint.textContent = fcText('cmw.hintEmpty', 'Wishlist is empty.');
    } else if (missingDisambig && missingDisambig.length) {
      const names = missingDisambig.map(c => c.name).slice(0, 4).join(', ');
      const more = missingDisambig.length > 4
        ? fcText('cmw.hintMore', ', +{n} more').replace('{n}', missingDisambig.length - 4)
        : '';
      hint.innerHTML = fcText('cmw.hintMissing', 'Pokémon attacks attached automatically. No attack data yet for: <strong>{names}</strong> — those will fall back to bare names (re-run <code>pokemon_card_text_scraper.py</code> to fill the gap).')
        .replace('{names}', names + more);
    } else {
      hint.innerHTML = fcText('cmw.hintOk', 'Pokémon attacks attached automatically so the parser disambiguates each card. Cardmarket adds them at "any version" — see Section 1 above for exact print.');
    }
  }

  // Direct-link list: one row per print-specific card. When we have
  // a precise Cardmarket product URL (most cards), the row links
  // straight to that product page. When we don't (e.g. brand-new sets
  // like POR before all_cards_scraper has caught up), fall back to
  // Cardmarket's product search keyed on "<name> <set> <number>" —
  // not a direct hit but lands the user on a results page where they
  // can pick the right print, instead of a dead disabled row.
  const list = document.getElementById('cardmarketLinkList');
  if (list) {
    if (items.length === 0) {
      list.innerHTML = `<div class="cm-link-empty">${fcText('cmw.listEmpty', 'Add cards to your wishlist first.')}</div>`;
    } else {
      list.innerHTML = items.map(({ count, name, set, number, url }) => {
        const setLabel = set ? `${set}${number ? ' ' + number : ''}` : '';
        const safeName = (name || '').replace(/[<>]/g, '');
        const isFallback = !url;
        const targetUrl = url || _buildCardmarketSearchUrl(name, set, number);
        const arrow = isFallback ? '🔍' : '↗';
        const tooltip = isFallback
          ? fcText('cmw.rowFallbackTitle', 'No direct product URL stored — opens Cardmarket search for this card. Run all_cards_scraper to get a direct link.')
          : fcText('cmw.rowTitle', 'Open the exact-print product page on Cardmarket');
        return `<a class="cm-link-row${isFallback ? ' cm-link-row-fallback' : ''}" href="${targetUrl}" target="_blank" rel="noopener noreferrer" title="${tooltip}">
          <span class="cm-link-count">${count}x</span>
          <span class="cm-link-name">${safeName}</span>
          <span class="cm-link-set">${setLabel}</span>
          <span class="cm-link-arrow" aria-hidden="true">${arrow}</span>
        </a>`;
      }).join('');
    }
  }
}

function _buildCardmarketSearchUrl(name, set, number) {
  const q = [name, set, number].filter(Boolean).join(' ');
  return `https://www.cardmarket.com/en/Pokemon/Products/Search?searchString=${encodeURIComponent(q)}`;
}

// Copy the paste-text out of the modal's textarea.
function copyCardmarketPasteText() {
  const ta = document.getElementById('cardmarketPasteTextarea');
  if (!ta || !ta.value) {
    showNotification(fcText('notif.nothingToCopy', 'Nothing to copy'), 'info');
    return;
  }
  const text = ta.value;
  const onOk = () => showNotification(fcText('notif.pasteTextCopied', 'Paste-text copied — paste into Cardmarket Wants list'), 'success');
  if (navigator.clipboard && typeof navigator.clipboard.writeText === 'function') {
    navigator.clipboard.writeText(text).then(onOk).catch(() => _fallbackCopyWishlist(text));
  } else {
    _fallbackCopyWishlist(text);
  }
}


// Update profile UI
function updateProfileUI(profile) {
  // Update profile name
  const nameEl = document.getElementById('profile-user-name');
  if (nameEl) {
    nameEl.textContent = profile.displayName || 'Anonymous';
  }
  
  // Update settings input
  const nameInput = document.getElementById('settings-display-name');
  if (nameInput) {
    nameInput.value = profile.displayName || '';
  }

  // Hydrate the price-alert section with the user's saved telegram
  // prefs so toggling the Account → Settings tab shows the current
  // state instead of empty defaults. Safe to call when the inputs
  // aren't in the DOM yet (the function null-checks each one).
  if (typeof loadPriceAlertsIntoSettings === 'function') {
    loadPriceAlertsIntoSettings();
  }

  // Calculate collection stats
  const stats = getCollectionStats();
  
  // Update collection stats
  const cardsCount = document.getElementById('profile-cards-count');
  if (cardsCount) {
    cardsCount.textContent = stats.cardCount;
  }
  
  const collectionValue = document.getElementById('profile-collection-value');
  if (collectionValue) {
    collectionValue.textContent = `${zahlLokal(stats.totalValue, 2)} €`;
    setzeSammlungsNotiz(collectionValueNote(stats));
  }
  
  const decksCount = document.getElementById('profile-decks-count');
  if (decksCount) {
    decksCount.textContent = window.userDecks?.length || 0;
  }
}

// Update decks UI
/* Ein Deck nach dem Neuzeichnen wieder aufklappen.
 *
 * BEFUND (Betreiber, 25.09.2026): „wenn ich in my decks eine Karte den
 * Rarity Switcher nutze, klappt sich das Deck wieder ein … ich will,
 * dass ich mein Deck bearbeiten kann und es aufgeklappt bleibt."
 *
 * Plus und Minus machen das laengst (zwei Stellen weiter unten); der
 * Druckwechsel rief updateDecksUI() ohne diesen Schritt. Damit ist es
 * EINE Sache statt dreier Abschriften. */
function deckAufklappen(deckId) {
  const inhalt = document.getElementById(deckId);
  if (!inhalt) return false;
  inhalt.style.display = 'block';
  const pfeil = document.getElementById(`${deckId}-arrow`);
  if (pfeil) pfeil.style.transform = 'rotate(180deg)';
  return true;
}
window.deckAufklappen = deckAufklappen;

/* Das bearbeitete Deck bleibt offen — und nur dieses.
 *
 * Die Regel von 2026-05-05 („jedes Neuzeichnen beginnt zugeklappt")
 * bleibt: sie verhindert, dass die Liste ueber die Sitzung hinweg
 * aufgeht. Wer aber gerade IN einem Deck arbeitet, hat es nicht
 * zugeklappt haben wollen. Deshalb bekommt updateDecksUI die Kennung
 * des Decks, dessen Bearbeitung das Neuzeichnen ausgeloest hat — alles
 * andere bleibt zu. */
/* FE-47 (Hausi 06.10.2026): „Was rotiert aus meinem Deck?“ — Regulation Mark H
   rotiert im April (I, J bleiben). Je Deck die Karten mit Marke H zaehlen,
   Join nur ueber (Set, Nummer) aus dem Deck-Schluessel „Name (SET NUM)“, nie
   ueber den Namen. Quelle data/regulation_marks.json (DA-28). */
const DS_ROTIERT_MARKE = 'H';
let _dsMarkenIndex;   // undefined: nicht geholt, null: nicht ladbar
function dsMarkenIndexBauen(daten) {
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
/* DA-41 (07.10.2026): eine Karte mit Marke H rotiert NICHT, wenn es einen Nachdruck
   mit spaeterer Marke (I, J, …) gibt — dann bleibt sie mit jedem Druck legal (Beispiel:
   Ultra Ball, Nachdruck MEG 131 und 30C 128). Die Nachdrucke kommen aus
   `international_prints` der Kartendatenbank (Limitless, je Set-Nummer), nie ueber den
   Namen. `drucke(set, nr)` liefert sie als ['SET-NR', …]; ohne Angabe zaehlt nur der Druck. */
function dsMarkeVon(index, set, nr) {
  const s = index[String(set).toUpperCase()];
  if (!s) return '';
  return s[nr] || s[String(nr).replace(/^0+/, '')] || '';
}
function dsRotiertZaehlen(cards, index, drucke) {
  return dsRotierteKarten(cards, index, drucke).reduce(function (n, k) { return n + k.anzahl; }, 0);
}
function dsRotierteKarten(cards, index, drucke) {
  const raus = [];
  if (!index || !cards) return raus;
  Object.keys(cards).forEach(function (key) {
    const anz = cards[key] || 0;
    if (anz <= 0) return;
    const m = /\(([A-Z0-9-]+)\s+([A-Za-z0-9-]+)\)\s*$/.exec(String(key));
    if (!m) return;
    const set = m[1].toUpperCase();
    const nr = m[2];
    if (dsMarkeVon(index, set, nr) !== DS_ROTIERT_MARKE) return;
    const andere = (typeof drucke === 'function' ? drucke(set, nr) : null) || [];
    const bleibt = andere.some(function (p) {
      const i = String(p).lastIndexOf('-');
      if (i <= 0) return false;
      const mk = dsMarkeVon(index, String(p).slice(0, i), String(p).slice(i + 1));
      return !!mk && mk > DS_ROTIERT_MARKE;
    });
    if (!bleibt) raus.push({ name: String(key).slice(0, m.index).trim(), set: set, nr: nr, anzahl: anz });
  });
  return raus;
}
/* FE-140 (Hausi 23.12.2026: „das wichtigste, der Main Attacker und Namensgeber des Decks,
   fliegt mit Rotation raus. Das muss deutlicher hervorgehen“): die Pokémon, nach denen das
   Deck heisst, in der Reihenfolge des Namens. Verglichen werden Woerter („Ogerpon“ meint
   Teal Mask Ogerpon ex), erst im Archetyp, dann im Decknamen. Mega Kangaskhan zaehlt nur,
   wenn sonst keins genannt ist: es steht als Helfer in vielen Decks (Kangaskhan Slowking).
   Kein Treffer (Basic Box, Festival Lead) = leere Liste, geraten wird nicht. */
function dsNamensgeber(deck, pokemon) {
  const woerter = function (s) {
    return String(s || '').toLowerCase().replace(/[\u2018\u2019]/g, "'").replace(/\b[a-z\u00e0-\u00ff]+'s\b/g, ' ')
      .split(/[^a-z\u00e0-\u00ff]+/).filter(function (w) { return w.length > 2 && !/^(mega|mask|vmax|vstar|basic|box|deck|test)$/.test(w); });
  };
  const karten = (pokemon || []).map(function (k) { return { name: k.name, anzahl: k.anzahl, w: woerter(k.name) }; });
  for (const text of [deck && deck.archetype, deck && deck.name]) {
    const genannt = woerter(text), aus = [];
    genannt.forEach(function (wort) {
      const treffer = function (k) { return k.w.filter(function (w) { return genannt.includes(w); }).length; };
      const beste = karten.filter(function (k) { return k.w.includes(wort); }).sort(function (x, y) {
        return treffer(y) - treffer(x) || Number(/ ex$/.test(y.name)) - Number(/ ex$/.test(x.name)) || y.anzahl - x.anzahl;
      })[0];
      if (beste && !aus.includes(beste.name)) aus.push(beste.name);
    });
    const ohneHelfer = aus.filter(function (n) { return n !== 'Mega Kangaskhan ex'; });
    if (aus.length) return ohneHelfer.length ? ohneHelfer : aus;
  }
  return [];
}
function dsRotationsZeile(cards, deck) {
  if (_dsMarkenIndex === undefined) {
    _dsMarkenIndex = null;
    if (typeof fetch === 'function') {
      fetch('./data/regulation_marks.json').then(r => (r.ok ? r.json() : null)).then(d => {
        _dsMarkenIndex = dsMarkenIndexBauen(d);
        if (_dsMarkenIndex && typeof updateDecksUI === 'function') updateDecksUI(true);
      }).catch(() => { _dsMarkenIndex = null; });
    }
    return '';
  }
  // Ohne Kartendatenbank keine Nachdrucke — dann lieber noch nichts zeigen als zu viel.
  if (!(window.cardIndexBySetNumber instanceof Map) || window.cardIndexBySetNumber.size === 0) {
    if (!dsRotationsZeile._warte) {
      dsRotationsZeile._warte = setInterval(function () {
        if (window.cardIndexBySetNumber instanceof Map && window.cardIndexBySetNumber.size > 0) {
          clearInterval(dsRotationsZeile._warte);
          if (typeof updateDecksUI === 'function') updateDecksUI(true);
        }
      }, 1000);
    }
    return '';
  }
  const raus = dsRotierteKarten(cards, _dsMarkenIndex, function (set, nr) {
    const c = _lookupCardBySetNumber(set, nr);
    return (c && c.international_prints)
      ? String(c.international_prints).split(',').map(function (x) { return x.trim().toUpperCase(); }).filter(function (x) { return x.includes('-'); })
      : [];
  });
  if (!raus.length) return '';
  const n = raus.reduce(function (a, k) { return a + k.anzahl; }, 0);
  const de = (typeof getLang !== 'function') || getLang() === 'de';
  const istPokemon = function (set, nr) {
    const c = _lookupCardBySetNumber(set, nr);
    return !!c && !/supporter|item|tool|stadium|trainer|energy/i.test(String(c.type || c.supertype || ''));
  };
  const pokemon = [];
  Object.keys(cards).forEach(function (key) {
    const m = /^(.*?)\s*\(([A-Z0-9-]+)\s+([A-Za-z0-9-]+)\)\s*$/.exec(key);
    if (m && cards[key] > 0 && istPokemon(m[2], m[3])) pokemon.push({ name: m[1], anzahl: cards[key] });
  });
  const geber = dsNamensgeber(deck, pokemon);
  const weg = geber.filter(function (g) { return raus.some(function (k) { return k.name === g; }); });
  const hauptGeht = geber.length > 0 && weg[0] === geber[0];
  if (hauptGeht || n >= DS_KAUM_SPIELBAR) return dsRotationsWarnung(raus, n, hauptGeht ? weg : [], istPokemon, de);
  const haupt = geber[0] || '';
  const txt = de ? `rotiert im April: ${n} ${n === 1 ? 'Karte' : 'Karten'} (Marke ${DS_ROTIERT_MARKE})`
                 : `rotates in April: ${n} ${n === 1 ? 'card' : 'cards'} (mark ${DS_ROTIERT_MARKE})`;
  const bleibt = haupt ? `<div class="deck-rotation-text">${escapeHtml(de ? haupt + ' bleibt im Format.' : haupt + ' stays in the format.')}</div>` : '';
  return `<div class="deck-rotation">${txt}</div>${bleibt}`;
}
/* Ab so vielen gehenden Karten ist ein Deck kaum noch dasselbe, auch wenn sein Name bleibt
   (Hausi 23.12. zu Basic Box, Day 2 im Schnitt 24,1 von 60). */
const DS_KAUM_SPIELBAR = 20;
function dsRotationsWarnung(raus, n, namen, istPokemon, de) {
  const sortiert = raus.slice().sort(function (a, b) {
    return (Number(namen.includes(b.name)) - Number(namen.includes(a.name)))
      || (Number(istPokemon(b.set, b.nr)) - Number(istPokemon(a.set, a.nr))) || (b.anzahl - a.anzahl);
  });
  const bild = function (k) {
    const c = _lookupCardBySetNumber(k.set, k.nr) || {};
    const titel = escapeHtml(k.anzahl + '\u00d7 ' + k.name + ' (' + k.set + ' ' + k.nr + ')');
    return `<span class="deck-raus-karte" title="${titel}"><img src="${escapeHtml(c.image_url || '')}" alt="${titel}" loading="lazy"><b>${k.anzahl}</b></span>`;
  };
  const wer = namen.length > 1 ? namen.slice(0, 2).join(de ? ' und ' : ' and ') : namen[0];
  const kopf = wer ? (de ? `${wer} ${namen.length > 1 ? 'gehen' : 'geht'} im April \u00b7 ${n} Karten` : `${wer} ${namen.length > 1 ? 'rotate' : 'rotates'} in April \u00b7 ${n} cards`)
                     : (de ? `${n} Karten gehen im April` : `${n} cards rotate in April`);
  const satz = wer ? (de ? 'Die Hauptkarte fehlt danach, das Deck ist so nicht mehr spielbar.' : 'Its main card is gone after that, the deck no longer works like this.')
                     : (de ? 'So viele Karten fehlen danach, dass das Deck so kaum noch spielbar ist.' : 'With that many cards gone the deck barely works like this.');
  const rest = sortiert.slice(4);
  return `<div class="deck-rotation deck-rotation--weg">${escapeHtml(kopf)}</div>
    <div class="deck-rotation-text">${escapeHtml(satz)}</div>
    <div class="deck-raus">${sortiert.slice(0, 4).map(bild).join('')}<span class="deck-raus-rest" hidden>${rest.map(bild).join('')}</span></div>`
    + (rest.length ? `<button type="button" class="deck-raus-alle" onclick="event.stopPropagation(); this.previousElementSibling.querySelector('.deck-raus-rest').hidden = false; this.remove();">${de ? `alle ${n} Karten zeigen` : `show all ${n} cards`}</button>` : '');
}
window.dsRotiertZaehlen = dsRotiertZaehlen;
window.dsNamensgeber = dsNamensgeber;
window.dsMarkenIndexBauen = dsMarkenIndexBauen;

function updateDecksUI(offenHalten) {
  const decksGrid = document.getElementById('decks-grid');
  if (!decksGrid) return;

  // Update deck count
  const decksCount = document.getElementById('profile-decks-count');
  if (decksCount) {
    decksCount.textContent = window.userDecks?.length || 0;
  }
  
  // Update tab counter
  const tabCountDecks = document.getElementById('tab-count-decks');
  if (tabCountDecks) {
    const n = window.userDecks ? window.userDecks.length : 0;
    tabCountDecks.textContent = n > 0 ? `(${n})` : '';
  }

  if (!window.userDecks || window.userDecks.length === 0) {
    decksGrid.innerHTML = getEmptyStateBoxHtml({ title: t('leer.decksTitle'), description: t('leer.decksDesc'), icon: 'pokeball', buttonText: t('leer.decksCta'), buttonOnclick: "switchTab('cityLeague')" });
    return;
  }
  
  // Check if card database is loaded
  if (!window.allCardsDatabase || window.allCardsDatabase.length === 0) {
    console.warn('[updateDecksUI] Card database not loaded yet. Showing decks without card images.');
    decksGrid.innerHTML = `
      <div style="background: #fff8dc; border: 2px solid #ffc107; border-radius: 8px; padding: 15px; margin-bottom: 15px;">
        <p style="margin: 0; color: #856404;">Loading card database... Deck cards will appear once loaded.</p>
      </div>
      ${window.userDecks.map(deck => {
        const totalCards = deck.totalCards || Object.values(deck.cards || {}).reduce((sum, count) => sum + count, 0);
        const uniqueCards = Object.keys(deck.cards || {}).length;
        const safeDeckNameHtml = escapeHtml(deck.name || '');
        const safeArchetypeHtml = escapeHtml(deck.archetype || 'Custom');
        const safeDeckIdJs = escapeJsSingleQuoted(deck.id || '');
        return `
          <div style="background: var(--surface-1); padding: 20px; border-radius: 10px; box-shadow: 0 2px 8px rgba(0,0,0,0.1); margin-bottom: 10px;">
            <h3 style="margin: 0 0 10px 0; color: var(--ink); font-size: 1.2em;">${safeDeckNameHtml}</h3>
            <p style="color: #7f8c8d; margin: 5px 0; font-size: max(11px, 0.9em);">
              <strong>Archetype:</strong> ${safeArchetypeHtml}
            </p>
            <p style="color: #34495e; margin: 10px 0; font-weight: 600;">
              ${totalCards} ${getLang()==='de' ? 'Karten' : 'Cards'} (${uniqueCards} ${getLang()==='de' ? 'verschiedene' : 'unique'})
            </p>
            <button onclick="deleteDeck('${safeDeckIdJs}')" style="padding: 10px 20px; background: var(--solid-bad); color: white; border: none; border-radius: 6px; cursor: pointer; font-weight: 600;">
              Delete
            </button>
          </div>
        `;
      }).join('')}
    `;
    return;
  }

  function normalizeMyDeckSetCode(value) {
    return String(value || '')
      .trim()
      .toUpperCase()
      .replace(/[?#].*$/, '')
      .replace(/[^A-Z0-9]/g, '');
  }

  function normalizeMyDeckCardNumber(value) {
    return String(value || '')
      .trim()
      .toUpperCase()
      .replace(/[?#].*$/, '')
      .replace(/[^A-Z0-9]/g, '');
  }

  function normalizeMyDeckCardName(value) {
    return String(value || '')
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, ' ')
      .trim();
  }

  function parseMyDeckCardKey(rawKey) {
    const deckKey = String(rawKey || '').trim();
    const exact = deckKey.match(/^(.+?)\s+\(([^\s()]+)\s+([^)]+)\)$/i);
    if (exact) {
      return {
        name: String(exact[1] || '').trim(),
        setCode: normalizeMyDeckSetCode(exact[2]),
        setNumber: normalizeMyDeckCardNumber(exact[3]),
        hasPrint: true
      };
    }

    // Tolerate malformed keys where URL params leaked into the key.
    const loose = deckKey.match(/^(.+?)\s+\(([^)]*)\)$/i);
    if (loose) {
      const inside = String(loose[2] || '').trim();
      const parts = inside.split(/\s+/).filter(Boolean);
      const setGuess = parts.length > 0 ? parts[0] : '';
      const numberGuess = parts.length > 1 ? parts.slice(1).join(' ') : '';
      return {
        name: String(loose[1] || '').trim(),
        setCode: normalizeMyDeckSetCode(setGuess),
        setNumber: normalizeMyDeckCardNumber(numberGuess),
        hasPrint: true
      };
    }

    return {
      name: deckKey,
      setCode: '',
      setNumber: '',
      hasPrint: false
    };
  }

  function findFallbackDeckCardByName(rawName) {
    if (!window.allCardsDatabase || window.allCardsDatabase.length === 0) return null;

    const cardName = String(rawName || '').trim();
    if (!cardName) return null;

    // 1) Exact match first
    let found = window.allCardsDatabase.find(c => c.name === cardName);
    if (found) return found;

    // 2) Normalized exact match (handles punctuation/case differences)
    const normalizedTarget = normalizeMyDeckCardName(cardName);
    found = window.allCardsDatabase.find(c => normalizeMyDeckCardName(c.name) === normalizedTarget);
    if (found) return found;

    // 3) Legacy aliases for renamed cards
    const legacyNameAliases = {
      'rock fighting energy': 'Rocky Fighting Energy'
    };
    const alias = legacyNameAliases[normalizedTarget];
    if (alias) {
      found = window.allCardsDatabase.find(c => c.name === alias);
      if (found) return found;
    }

    // 4) Soft fallback: all significant target words must appear in candidate name
    const wantedTokens = normalizedTarget.split(' ').filter(token => token.length >= 3);
    if (wantedTokens.length > 0) {
      found = window.allCardsDatabase.find(c => {
        const candidate = normalizeMyDeckCardName(c.name);
        return wantedTokens.every(token => candidate.includes(token));
      });
      if (found) return found;
    }

    return null;
  }
  
  // Per-deck tech-options helpers — share the lookup chain above so we
  // don't duplicate the find-card-by-deckKey logic. Tech-option entries
  // are stored under deck.techOptions = { deckKey: { count, replaces, note } }
  // and DO NOT count toward the 60-card total — they are alternatives the
  // user is considering.
  function _lookupCardForDeckKey(deckKey) {
    const parsed = parseMyDeckCardKey(deckKey);
    let cardData = null;
    if (parsed.hasPrint) {
      cardData = _lookupCardBySetNumber(parsed.setCode, parsed.setNumber);
      if (!cardData && window.cardsBySetNumberMap) {
        cardData = window.cardsBySetNumberMap[`${parsed.setCode}-${parsed.setNumber}`];
      }
      if (!cardData && window.allCardsDatabase) {
        cardData = window.allCardsDatabase.find(c => c.set === parsed.setCode && c.number === parsed.setNumber);
      }
      if (!cardData) cardData = findFallbackDeckCardByName(parsed.name);
    } else {
      cardData = findFallbackDeckCardByName(parsed.name || deckKey);
    }
    return { cardData, parsed };
  }

  function _renderTechOptionsSection(deck, deckIndex, deckId) {
    const tech = deck.techOptions || {};
    const techKeys = Object.keys(tech).filter(k => (tech[k] && tech[k].count > 0));
    const isDE = getLang() === 'de';
    const headerLabel = isDE ? 'Tech-Optionen' : 'Tech Options';
    const addPlaceholder = isDE ? 'Karte zum Überlegen suchen…' : 'Search a card to consider…';
    const emptyHint = isDE
      ? 'Karten die du für dieses Deck noch in Erwägung ziehst — zählen NICHT zu den 60.'
      : "Cards you're still considering for this deck — they don't count toward the 60.";
    const totalConsidering = techKeys.reduce((s, k) => s + (tech[k].count || 0), 0);

    // Replaces-dropdown options come from the main deck. We display the
    // bare card name (without the "(SET 123)" tail) so the dropdown stays
    // readable, but keep the deckKey as the option value.
    const mainDeckOptions = Object.keys(deck.cards || {})
      .filter(k => (deck.cards[k] || 0) > 0)
      .map(k => {
        const parsed = parseMyDeckCardKey(k);
        const display = (parsed && parsed.name) ? parsed.name : k;
        return `<option value="${escapeHtml(k)}">${escapeHtml(display)}</option>`;
      })
      .join('');

    // Build the considering-card grid
    let cardsHtml = '';
    techKeys.forEach(deckKey => {
      const entry = tech[deckKey] || {};
      const count = entry.count || 1;
      const note  = entry.note || '';
      const replaces = entry.replaces || '';
      const { cardData } = _lookupCardForDeckKey(deckKey);
      const cardName = (cardData && cardData.name) || parseMyDeckCardKey(deckKey).name || deckKey;
      let imageUrl = (cardData && cardData.image_url) || '';
      if (!imageUrl && cardData && typeof buildCardImageUrl === 'function') {
        imageUrl = buildCardImageUrl(cardData.set, cardData.number, cardData.rarity || 'C');
      }
      if (!imageUrl) {
        imageUrl = `https://via.placeholder.com/245x342/667eea/ffffff?text=${encodeURIComponent(cardName)}`;
      }
      const safeImage = escapeHtml(imageUrl);
      const safeImageJs = escapeJsSingleQuoted(imageUrl);
      const safeNameHtml = escapeHtml(cardName);
      const safeNameJs = escapeJsSingleQuoted(cardName);
      const safeKeyJs = escapeJsSingleQuoted(deckKey);
      const safeReplacesAttr = escapeHtml(replaces);
      const safeNoteHtml = escapeHtml(note);
      const optionsWithSelection = mainDeckOptions
        .replace(`value="${safeReplacesAttr}"`, `value="${safeReplacesAttr}" selected`);

      cardsHtml += `
        <div class="tech-option-card">
          <img src="${safeImage}" alt="${safeNameHtml}" class="tech-option-img"
               loading="lazy" onclick="showSingleCard('${safeImageJs}', '${safeNameJs}')"
               onerror="if(!this.dataset.r){this.dataset.r='1';var s=this.src;this.src='';setTimeout(()=>this.src=s,2000);}">
          <div class="tech-option-count-badge">${count}×</div>
          <div class="tech-option-controls">
            <button onclick="myDeckTechChangeCount(${deckIndex}, '${safeKeyJs}', -1)" class="tech-btn tech-btn-minus" title="${isDE ? 'Weniger' : 'Less'}">−</button>
            <button onclick="myDeckTechChangeCount(${deckIndex}, '${safeKeyJs}', 1)" class="tech-btn tech-btn-plus" title="${isDE ? 'Mehr' : 'More'}">+</button>
            <button onclick="myDeckTechRemove(${deckIndex}, '${safeKeyJs}')" class="tech-btn tech-btn-del" title="${isDE ? 'Entfernen' : 'Remove'}">✕</button>
          </div>
          <div class="tech-option-meta">
            <label class="tech-option-label">${isDE ? 'Ersetzt' : 'Replaces'}
              <select onchange="myDeckTechSetReplaces(${deckIndex}, '${safeKeyJs}', this.value)" class="tech-option-select">
                <option value="">—</option>
                ${optionsWithSelection}
              </select>
            </label>
            <input type="text" maxlength="100" value="${safeNoteHtml}"
                   placeholder="${isDE ? 'Warum? (optional)' : 'Why? (optional)'}"
                   oninput="myDeckTechSetNote(${deckIndex}, '${safeKeyJs}', this.value)"
                   class="tech-option-note">
          </div>
        </div>`;
    });

    return `
      <div class="tech-options-section" id="${deckId}-tech">
        <div class="tech-options-header" onclick="toggleTechOptions('${deckId}')">
          <span class="tech-options-title">
            <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" style="vertical-align:-3px;margin-right:6px;">
              <path d="M12 2v4M12 18v4M4.93 4.93l2.83 2.83M16.24 16.24l2.83 2.83M2 12h4M18 12h4M4.93 19.07l2.83-2.83M16.24 7.76l2.83-2.83"/>
            </svg>
            ${headerLabel} <span class="tech-options-count">${techKeys.length} ${isDE ? '(' + totalConsidering + ' Kopien)' : '(' + totalConsidering + ' copies)'}</span>
          </span>
          <span class="tech-options-arrow" id="${deckId}-tech-arrow">▼</span>
        </div>
        <div class="tech-options-body" id="${deckId}-tech-body" style="display:none;">
          <div class="tech-options-hint">${emptyHint}</div>
          <div class="tech-options-add-row">
            <input type="text" id="${deckId}-tech-search"
                   class="tech-options-add-input"
                   placeholder="${addPlaceholder}"
                   oninput="myDeckTechShowAutocomplete(this, ${deckIndex})"
                   onfocus="this.style.borderColor='#7c4dff'"
                   onblur="setTimeout(() => { this.style.borderColor='var(--line)'; myDeckTechHideAutocomplete('${deckId}'); }, 200)"
                   autocomplete="off">
            <div id="${deckId}-tech-autocomplete" class="tech-options-autocomplete d-none"></div>
          </div>
          <div class="tech-options-grid">
            ${cardsHtml || `<p class="tech-options-empty">${isDE ? 'Noch keine Tech-Optionen — über das Suchfeld hinzufügen.' : 'No tech options yet — add via the search field above.'}</p>`}
          </div>
        </div>
      </div>`;
  }

  decksGrid.innerHTML = window.userDecks.map((deck, deckIndex) => {
    const totalCards = deck.totalCards || Object.values(deck.cards || {}).reduce((sum, count) => sum + count, 0);
    const uniqueCards = Object.keys(deck.cards || {}).length;
    const deckId = `saved-deck-${deckIndex}`;
    const safeDeckNameHtml = escapeHtml(deck.name || '');
    const safeDeckArchetypeHtml = escapeHtml(deck.archetype || 'Custom');
    const safeDeckDeleteIdJs = escapeJsSingleQuoted(deck.id || '');
    
    // Build card grid HTML - same logic as renderMyDeckGrid
    let cardsHtml = '';
    if (deck.cards && Object.keys(deck.cards).length > 0) {
      const deckCards = [];
      
      // Process each card in the deck
      for (const [deckKey, count] of Object.entries(deck.cards)) {
        if (count <= 0) continue;
        
        let cardData = null;
        let setCode = '';
        let setNumber = '';
        let cardName = deckKey;
        
        // Parse "CardName (SET NUMBER)" format - EXACT print saved in deck
        const parsedKey = parseMyDeckCardKey(deckKey);
        if (parsedKey.hasPrint) {
          cardName = parsedKey.name;
          setCode = parsedKey.setCode;
          setNumber = parsedKey.setNumber;
          
          // METHOD 1: Fast lookup using set+number index (preferred)
          if (!cardData) {
            cardData = _lookupCardBySetNumber(setCode, setNumber);
          }

          if (!cardData && window.cardsBySetNumberMap && setCode && setNumber) {
            const key = `${setCode}-${setNumber}`;
            cardData = window.cardsBySetNumberMap[key];
          }
          
          // METHOD 2: Fallback - search allCardsDatabase by set+number (still exact print!)
          if (!cardData && window.allCardsDatabase && setCode && setNumber) {
            cardData = window.allCardsDatabase.find(c => 
              c.set === setCode && c.number === setNumber
            );
          }
          
          // METHOD 3: Last resort - search by name only (loses exact print info).
          // The console warning was spamming on every render because the
          // standard-chunk-only initial load triggers updateDecksUI before
          // the extended/legacy chunks have arrived in the background. Cards
          // from older sets (SVE/SVI/PAF/RCL/...) inevitably miss the
          // set+number index until those chunks finish, so the warning was
          // a false positive that fixed itself on the next re-render.
          // Suppress it during the partial-load window — only warn after
          // _notifyCardDBReady has fired with the full chunk count.
          if (!cardData && window.allCardsDatabase) {
            if (window.cardDBFullyLoaded === true) {
              console.warn(`[My Decks] Could not find exact print ${deckKey}, using any print of ${cardName}`);
            }
            cardData = findFallbackDeckCardByName(cardName);
          }
        } else {
          // Legacy format without set info - try name lookup
          if (window.cardDBFullyLoaded === true) {
            console.warn(`[My Decks] Old deck format detected: ${deckKey}`);
          }
          if (window.allCardsDatabase) {
            cardData = findFallbackDeckCardByName(cardName);
            if (cardData) {
              setCode = cardData.set;
              setNumber = cardData.number;
            }
          }
        }

        if (cardData) {
          deckCards.push({
            ...cardData,
            deck_count: count,
            deck_key: deckKey,
            card_name: cardData.name,
            // IMPORTANT: Use set/number from deck_key (exact print saved), not from cardData fallback
            set_code: setCode || cardData.set,
            set_number: setNumber || cardData.number,
            set: setCode || cardData.set,
            number: setNumber || cardData.number
          });
        } else if (window.cardDBFullyLoaded === true) {
          // Same suppression — only flag genuinely-unfindable cards
          // after the full DB has finished loading.
          console.error(`[My Decks] Failed to load card: ${deckKey} - not found in database`);
        }
      }
      
      // Sort cards by type (same as Deck Builder)
      const sortedCards = sortCardsByTypeSimple(deckCards);
      
      // Build HTML for each card
      sortedCards.forEach(card => {
        const setCode = card.set_code || card.set;
        const setNumber = card.set_number || card.number;
        const count = card.deck_count || 1;
        const cardName = card.card_name || card.name;
        const safeCardNameHtml = escapeHtml(cardName);
        const safeCardNameJs = escapeJsSingleQuoted(cardName);
        
        // Get image URL
        let imageUrl = card.image_url || '';
        if (!imageUrl && setCode && setNumber && typeof buildCardImageUrl === 'function') {
          imageUrl = buildCardImageUrl(setCode, setNumber, card.rarity || 'C');
        }
        if (!imageUrl) {
          imageUrl = `https://via.placeholder.com/245x342/667eea/ffffff?text=${encodeURIComponent(cardName)}`;
        }
        const safeImageAttr = escapeHtml(imageUrl);
        const safeImageJs = escapeJsSingleQuoted(imageUrl);
        const fallbackImageUrl = `https://via.placeholder.com/245x342/667eea/ffffff?text=${encodeURIComponent(cardName)}`;
        const safeFallbackImageAttr = escapeHtml(fallbackImageUrl);
        
        // Check if owned — with count + color badge
        const cardId = `${cardName}|${setCode}|${setNumber}`;
        const ownedCount = window.userCollectionCounts ? (window.userCollectionCounts.get(cardId) || 0) : 0;
        const isOwned = ownedCount > 0;
        const isWishlisted = window.userWishlist && window.userWishlist.has(cardId);
        
        // Owned count badge — exact print only (1:1 match: name|set|number)
        // Green: have enough for deck; Orange: have some but fewer than needed; no badge: 0 owned
        let badgeBg = '';
        let badgeText = '';
        let badgeTitle = '';
        if (ownedCount >= count) {
          badgeBg = '#4CAF50'; // green — enough
          badgeText = `${ownedCount}`;
          badgeTitle = `Im Besitz: ${ownedCount}x (brauchst ${count}x — ausreichend!)`;
        } else if (ownedCount > 0) {
          badgeBg = '#FF9800'; // orange — some but not enough
          badgeText = `${ownedCount}`;
          badgeTitle = `Im Besitz: ${ownedCount}x (brauchst ${count}x — noch ${count - ownedCount} fehlend)`;
        }
        const ownedBadge = badgeBg ?
          `<div style="position: absolute; top: 5px; left: 5px; background: ${badgeBg}; color: white; min-width: 25px; height: 25px; border-radius: 50%; display: flex; align-items: center; justify-content: center; font-size: 13px; font-weight: bold; box-shadow: 0 2px 8px rgba(0,0,0,0.5); z-index: 4; padding: 0 4px;" title="${badgeTitle}">${badgeText}</div>` : '';
        
        // Get price
        const eurPrice = card.eur_price || '';
        const priceDisplay = eurPrice || '0,00 €';
        const safePriceDisplayHtml = escapeHtml(priceDisplay);
        const priceBackground = eurPrice ? 'linear-gradient(135deg, #ff6b35 0%, #ff8c42 100%)' : 'linear-gradient(135deg, #777 0%, #999 100%)';
        const cardmarketUrl = card.cardmarket_url || '';
        const safeCardmarketUrlJs = escapeJsSingleQuoted(cardmarketUrl);
        const safeCardIdJs = escapeJsSingleQuoted(cardId);
        const safeDeckKeyJs = escapeJsSingleQuoted(card.deck_key || `${cardName} (${setCode} ${setNumber})`);
        const safeProfileHintJs = escapeJsSingleQuoted(`profile|${deck.id || ''}`);
        const safeCardmarketTitleHtml = escapeHtml(eurPrice ? t('cl.buyCardmarket') + ' ' + eurPrice : t('cl.priceNA'));
        const otherPrintOwnedCount = getOtherInternationalPrintOwnedCount(setCode, setNumber, window.userCollectionCounts);
        const otherPrintSparkle = otherPrintOwnedCount > 0
          ? `<div style="position:absolute;top:${badgeBg ? '34px' : '8px'};left:7px;display:inline-flex;align-items:center;gap:5px;line-height:1;z-index:6;cursor:help;background:linear-gradient(135deg,#ffeb3b 0%,#ffd54f 100%);border:2px solid #ff9800;border-radius:14px;padding:2px 6px;box-shadow:0 3px 10px rgba(0,0,0,0.45),0 0 8px rgba(255,193,7,0.9);" title="Owned other INT prints: ${otherPrintOwnedCount}x"><span style="font-size:16px;font-weight:900;filter:drop-shadow(0 0 3px rgba(255,87,34,0.9));"></span><span style="display:inline-flex;align-items:center;justify-content:center;min-width:17px;height:17px;padding:0 4px;border-radius:10px;background:#4a148c;color:var(--ink);font-size:11px;font-weight:800;box-shadow:inset 0 0 0 1px rgba(255,255,255,0.3);">${otherPrintOwnedCount}</span></div>`
          : '';
        
        // FE-48 (03.10.2026, Tiefenanalyse F-16): zwei gleich aussehende „+"
        // nebeneinander (Deck-Anzahl und Sammlung). Der Sammlungsknopf traegt
        // jetzt das Kistensymbol, auch solange noch keine Kopie da ist.
        const collLabel       = ownedCount > 0 ? `\u{1F4E6} ${ownedCount}×` : '\u{1F4E6}+';
        const collOwnedClass  = isOwned ? ' my-deck-card-btn--coll-owned' : '';
        const collTinyClass   = ownedCount > 0 ? ' my-deck-card-btn--coll-tiny' : '';
        const wishOnClass     = isWishlisted ? ' my-deck-card-btn--wish-on' : '';
        const marketDisabled  = eurPrice ? '' : ' my-deck-card-btn--market-na';
        cardsHtml += `
          <div class="my-deck-card-tile">
            <img src="${safeImageAttr}" alt="${safeCardNameHtml}" class="my-deck-card-img" loading="lazy"
                 onerror="if(!this.dataset.retried){this.dataset.retried='1';var s=this.src;this.src='';setTimeout(()=>{this.src=s;},3000);}else{this.src='${safeFallbackImageAttr}'}"
                 onclick="showSingleCard('${safeImageJs}', '${safeCardNameJs}')">
            ${ownedBadge}
            ${otherPrintSparkle}
            <div class="my-deck-card-count">${count}</div>
            <div class="my-deck-card-actions">
              <div class="my-deck-card-row">
                <button onclick="event.stopPropagation(); myDeckChangeCardCount(${deckIndex}, '${safeDeckKeyJs}', -1)"
                    class="my-deck-card-btn my-deck-card-btn--remove"
                    title="${getLang()==='de' ? 'Anzahl verringern' : 'Decrease count'}">\u2212</button>
                <button onclick="event.stopPropagation(); openRaritySwitcher('${safeCardNameJs}', '${safeDeckKeyJs}', '${safeProfileHintJs}')"
                    class="my-deck-card-btn my-deck-card-btn--rarity"
                    title="${escapeHtml(t('cl.switchPrint'))}">\u2605</button>
                <button onclick="event.stopPropagation(); myDeckChangeCardCount(${deckIndex}, '${safeDeckKeyJs}', 1)"
                    class="my-deck-card-btn my-deck-card-btn--add"
                    title="${getLang()==='de' ? 'Anzahl erh\u00f6hen' : 'Increase count'}">+</button>
              </div>
              <div class="my-deck-card-row my-deck-card-row--four">
                <button onclick="event.stopPropagation(); openCardmarket('${safeCardmarketUrlJs}', '${safeCardNameJs}')"
                    class="my-deck-card-btn my-deck-card-btn--market${marketDisabled}"
                    style="background:${priceBackground};"
                    title="${safeCardmarketTitleHtml}">${safePriceDisplayHtml}</button>
                <button onclick="event.stopPropagation(); toggleCollection('${safeCardIdJs}')"
                    class="my-deck-card-btn my-deck-card-btn--coll${collOwnedClass}${collTinyClass}"
                    title="${escapeHtml(t('akt.addCollection').replace('{n}', ownedCount))}">${collLabel}</button>
                <button onclick="event.stopPropagation(); toggleWishlist('${safeCardIdJs}')"
                    class="my-deck-card-btn my-deck-card-btn--wish${wishOnClass}"
                    title="${escapeHtml(t(isWishlisted ? 'akt.removeWishlist' : 'akt.addWishlist'))}">\u2764</button>
                <button onclick="event.stopPropagation(); myDeckRemoveCard(${deckIndex}, '${safeDeckKeyJs}')"
                    class="my-deck-card-btn my-deck-card-btn--delete"
                    title="${getLang()==='de' ? 'Karte komplett entfernen' : 'Remove card from deck'}">\u2715</button>
              </div>
            </div>
          </div>
        `;
      });
    }
    const safeFolderHtml = escapeHtml(deck.folder || '');
    const createdStr = formatProfileDate(deck.createdAt || deck.createdAtMs);
    const safeCreatedHtml = escapeHtml(createdStr);
    const isActive = !!deck.active;
    const activeGradient = isActive
      ? 'linear-gradient(135deg, #1B5E20 0%, #388E3C 50%, #43A047 100%)'
      : 'linear-gradient(135deg, #667eea 0%, #764ba2 100%)';
    const activeBorder = isActive ? 'border: 2px solid #66BB6A;' : '';
    const activeLabel = isActive ? `<span style="display:inline-block;background:#377e39;color:white;font-size: max(11px, 0.7em);padding:1px 8px;border-radius:10px;margin-left:8px;vertical-align:middle;font-weight:700;">${getLang()==='de' ? 'IRL GEBAUT' : 'IRL BUILT'}</span>` : '';
    
    return `
      <div class="saved-deck-item" data-deck-name="${safeDeckNameHtml}" data-deck-archetype="${safeDeckArchetypeHtml}" data-deck-folder="${safeFolderHtml}" data-deck-active="${isActive}" style="background: var(--surface-1); border-radius: 10px; box-shadow: ${isActive ? '0 0 12px rgba(76,175,80,0.5), 0 2px 8px rgba(0,0,0,0.1)' : '0 2px 8px rgba(0,0,0,0.1)'}; overflow: hidden; margin-bottom: 10px; ${activeBorder}">
        <div class="deck-header-row" onclick="toggleDeckCollapse('${deckId}')" style="padding: clamp(8px, 2vw, 15px) clamp(10px, 3vw, 20px); cursor: pointer; display: flex; align-items: center; justify-content: space-between; background: ${activeGradient}; color: white; transition: opacity 0.2s;" onmouseover="this.style.opacity='0.9'" onmouseout="this.style.opacity='1'">
          <div class="deck-name-col" style="flex: 1; min-width: 0;">
            <h3 style="margin: 0 0 3px 0; font-size: 1.1em; font-weight: 600;">${safeDeckNameHtml}${activeLabel}</h3>
            <div style="font-size: max(11px, 0.85em); opacity: 0.9;">
              ${safeDeckArchetypeHtml} • ${totalCards} ${getLang()==='de' ? 'Karten' : 'Cards'} (${uniqueCards} ${getLang()==='de' ? 'verschiedene' : 'unique'})
            </div>
            ${dsRotationsZeile(deck.cards, deck)}
            <div style="font-size: max(11px, 0.75em); opacity: 0.7; margin-top: 2px;">
              ${deck.folder ? safeFolderHtml + ' • ' : ''}${safeCreatedHtml}
            </div>
          </div>
          <div class="deck-action-buttons" style="display: flex; align-items: center; gap: 6px; flex-wrap: wrap;">
            <!-- UI-152 (Hausi, 24.10.2026): alle Aktionen direkt sichtbar, kein "⋯ Mehr"-Menue mehr
                 (das Menue verschwand am Handy hinter Zeilen und der Tableiste). Post/Post-Seite
                 nur fuer das Betreiber-Konto (dsIstBetreiber). -->
            <button onclick="event.stopPropagation(); copyDeckAndOpenLimitless(${deckIndex})" class="deck-action-btn deck-btn-print" title="${getLang()==='de' ? 'Kopieren und Limitless-Deckbuilder öffnen' : 'Copy &amp; open Limitless Builder'}">
              ${getLang()==='de' ? 'Deckliste' : 'Print Decklist'}
            </button>
            <button onclick="event.stopPropagation(); exportSavedDeckAsImage(${deckIndex})" class="deck-action-btn deck-btn-export" title="${getLang()==='de' ? 'Als Bild speichern' : 'Save as image'}">
              ${getLang()==='de' ? 'Bild' : 'Image'}
            </button>
            <button onclick="event.stopPropagation(); printSavedDeckProxies(${deckIndex})" class="deck-action-btn deck-btn-proxy-all" title="${getLang()==='de' ? 'Alle Karten in den Proxy Printer' : 'Send full deck to Proxy Printer'}">
              ${getLang()==='de' ? 'Proxy' : 'Print Proxy'}
            </button>
            <div class="deck-aktionen-rest" onclick="event.stopPropagation()">
                <button onclick="event.stopPropagation(); toggleDeckActive('${safeDeckDeleteIdJs}')" class="deck-action-btn deck-btn-irl${isActive ? ' deck-btn-irl--active' : ''}" title="${isActive ? (getLang()==='de' ? 'Als nicht gebaut markieren' : 'Mark as not built') : (getLang()==='de' ? 'Als IRL gebaut markieren' : 'Mark as IRL built')}">
              IRL ${isActive ? '✓' : ''}
                </button>
                <button onclick="event.stopPropagation(); copyMyDeck(${deckIndex})" class="deck-action-btn deck-btn-copy" title="${getLang()==='de' ? 'Für Pokémon TCG Live (PTCGL) kopieren' : 'Copy in PTCGL format (Pokémon TCG Live)'}">
              PTCGL
                </button>
                <button onclick="event.stopPropagation(); copyDeckAndOpenShowdown(${deckIndex})" class="deck-action-btn deck-btn-showdown" data-i18n-title="showdown.buttonTitle" title="${t('showdown.buttonTitle')}">
              <span data-i18n="showdown.buttonLabel">🎮 TCG Showdown</span>
                </button>
                <button onclick="event.stopPropagation(); printSavedDeckMissingProxies(${deckIndex})" class="deck-action-btn deck-btn-proxy-missing" title="${getLang()==='de' ? 'Nur fehlende Karten in den Proxy Printer' : 'Send only missing cards to Proxy Printer'}">
              ${getLang()==='de' ? 'Fehlende Proxy' : 'Print Missing'}
                </button>
                <button onclick="event.stopPropagation(); openCompareSavedDeck(${deckIndex})" class="deck-action-btn deck-btn-compare" title="${getLang()==='de' ? 'Vergleichen' : 'Compare'}">
              ${getLang()==='de' ? 'Vergleichen' : 'Compare'}
                </button>
                <button onclick="event.stopPropagation(); moveDeckToFolder(${deckIndex})" class="deck-action-btn deck-btn-folder" title="${getLang()==='de' ? 'In Ordner verschieben' : 'Move to folder'}">
              ${getLang()==='de' ? 'Ordner' : 'Folder'}
                </button>
                ${dsIstBetreiber() ? `
                <button onclick="event.stopPropagation(); postSavedDeck(${deckIndex})" class="deck-action-btn deck-btn-post" title="${getLang()==='de' ? 'Post im Instagram-Format (1080\u00d71350) erzeugen und teilen' : 'Create the Instagram post (1080\u00d71350) and share it'}">
              ${getLang()==='de' ? 'Post' : 'Post'}
                </button>
                <button onclick="event.stopPropagation(); postSavedDeckAufPostSeite(${deckIndex})" class="deck-action-btn deck-btn-postseite" title="${getLang()==='de' ? 'Dieses Deck auf der Post-Seite \u00f6ffnen (\u00dcberschrift, Text und Hashtags dort)' : 'Open this deck on the posts page (headline, caption and hashtags there)'}">
              ${getLang()==='de' ? 'Post-Seite' : 'Posts page'}
                </button>
                ` : ''}
                <button onclick="event.stopPropagation(); renameDeck(${deckIndex})" class="deck-action-btn deck-btn-rename" title="${getLang()==='de' ? 'Umbenennen' : 'Rename'}">
              ${getLang()==='de' ? 'Umbenennen' : 'Rename'}
                </button>
                <button onclick="event.stopPropagation(); duplicateDeck(${deckIndex})" class="deck-action-btn deck-btn-duplicate" title="${getLang()==='de' ? 'Duplizieren' : 'Duplicate'}">
              ${getLang()==='de' ? 'Duplizieren' : 'Duplicate'}
                </button>
                <button onclick="event.stopPropagation(); deleteDeck('${safeDeckDeleteIdJs}')" class="deck-action-btn deck-btn-delete" title="${getLang()==='de' ? 'Löschen' : 'Delete'}">
              ${getLang()==='de' ? 'Löschen' : 'Delete'}
                </button>
              </div>
            <div id="${deckId}-arrow" style="font-size: 1.5em; transition: transform 0.3s; transform: rotate(0deg); margin-left: auto;">▼</div>
          </div>
        </div>
        <div id="${deckId}" style="display: none; padding: clamp(4px, 1.5vw, 15px); background: var(--surface-2);">
          <div style="display: flex; justify-content: space-between; align-items: center; margin-bottom: 10px; gap: 8px; flex-wrap: wrap;">
            <div style="position: relative; flex: 1; min-width: 200px;">
              <input type="text" id="${deckId}-card-search" placeholder="${getLang()==='de' ? 'Karte suchen & hinzufügen...' : 'Search & add card...'}" 
                     oninput="myDeckShowAutocomplete(this, ${deckIndex})" 
                     style="width: 100%; padding: 8px 12px; border: 2px solid var(--line); border-radius: 6px; font-size: max(11px, 0.9em); box-sizing: border-box; outline: none; transition: border-color 0.2s;"
                     onfocus="this.style.borderColor='#667eea'" onblur="setTimeout(()=>{this.style.borderColor='var(--line)'; myDeckHideAutocomplete('${deckId}')}, 200)"
                     autocomplete="off">
              <div id="${deckId}-autocomplete" class="d-none" style="position: absolute; top: 100%; left: 0; right: 0; background: var(--surface-1); border: 1px solid var(--line); border-radius: 0 0 8px 8px; box-shadow: 0 4px 12px rgba(0,0,0,0.15); max-height: 300px; overflow-y: auto; z-index: 100;"></div>
            </div>
            <div style="display: flex; gap: 6px; align-items: center;">
              <span style="font-size: max(11px, 0.85em); color: var(--ink-2); font-weight: 600;">${totalCards}/60</span>
              <button onclick="openCompareSavedDeck(${deckIndex})" class="deck-action-btn deck-btn-compare" title="${getLang()==='de' ? 'Dieses Deck vergleichen' : 'Compare this deck'}">Compare</button>
            </div>
          </div>
          <div class="my-deck-cards-grid">
            ${cardsHtml || `<p style="color: var(--ink-3); padding: 20px; text-align: center;">${getLang() === 'de' ? 'Keine Karten gefunden' : 'No cards found'}</p>`}
          </div>
          ${_renderTechOptionsSection(deck, deckIndex, deckId)}
        </div>
      </div>
    `;
  }).join('');
  
  /* Kein Wiederherstellen aller vorher offenen Decks — nur das eine,
   * das gerade bearbeitet wurde (siehe den Absatz ueber der Funktion).
   * `offenHalten` ist die Deck-Kennung aus dem Konto, nicht die
   * laufende Nummer: die Reihenfolge der Liste kann sich beim
   * Neuzeichnen aendern. */
  if (offenHalten) {
    const i = (window.userDecks || []).findIndex(
      d => d && String(d.id) === String(offenHalten));
    if (i >= 0) deckAufklappen(`saved-deck-${i}`);
  }

  // Render folder navigation if any folders exist
  renderFolderNav();
}

// ============================================================
// My Decks: Active/Built Toggle
// ============================================================
function toggleDeckActive(deckId) {
  const user = auth.currentUser;
  if (!user) return;
  const deck = (window.userDecks || []).find(d => d.id === deckId);
  if (!deck) return;
  const newActive = !deck.active;
  deck.active = newActive;
  _persistDeckMutation(user, deck, {
    active: newActive,
    updatedAt: firebase.firestore.FieldValue.serverTimestamp()
  });
  showNotification(newActive
    ? (getLang()==='de' ? 'Deck als IRL gebaut markiert' : 'Deck marked as IRL built')
    : (getLang()==='de' ? 'Deck-Markierung entfernt' : 'Deck mark removed'), 'success');
  updateDecksUI();
}

// Optimistic deck-mutation helper. The previous pattern was:
//   await db.collection(...).doc(deckId).update(payload)
//   // then update in-memory + UI
// which hangs forever when the user is offline + Firestore IndexedDB
// persistence is broken (no write queue surfaces, the SDK never
// resolves the Promise). The new pattern flips the order:
//   1. Mutate window.userDecks in memory.
//   2. Write the localStorage mirror so the change survives reload.
//   3. Re-render the UI immediately.
//   4. Fire the Firestore write WITHOUT awaiting — the SDK queues it
//      and ships it when network returns; we don't care for UX.
function _persistDeckMutation(user, deck, firestorePayload) {
  if (typeof _writeDeckBackup === 'function') {
    _writeDeckBackup(user.uid, window.userDecks || []);
  }
  db.collection('users').doc(user.uid)
    .collection('decks').doc(deck.id)
    .update(firestorePayload)
    .catch(function (err) {
      console.warn('[deck mutation] Firestore write deferred / failed:', err && err.message);
    });
}

// ============================================================
// My Decks: Change Card Count (+/-)
// ============================================================
/** F2-10: kurze Meldung mit „Rückgängig“ (6 s). Eine zur Zeit. */
function deckRueckgaengigAnbieten(text, rueckgaengig) {
  const alt = document.getElementById('deckRueckgaengig');
  if (alt) alt.remove();
  const el = document.createElement('div');
  el.id = 'deckRueckgaengig';
  el.className = 'deck-rueckgaengig';
  el.setAttribute('role', 'status');
  const span = document.createElement('span');
  span.textContent = text;
  const knopf = document.createElement('button');
  knopf.type = 'button';
  knopf.textContent = getLang() === 'de' ? 'Rückgängig' : 'Undo';
  knopf.onclick = function () { el.remove(); rueckgaengig(); };
  el.appendChild(span);
  el.appendChild(knopf);
  document.body.appendChild(el);
  setTimeout(function () { if (el.isConnected) el.remove(); }, 6000);
}
window.deckRueckgaengigAnbieten = deckRueckgaengigAnbieten;

async function myDeckChangeCardCount(deckIndex, deckKey, delta) {
  const user = auth.currentUser;
  if (!user) return;
  const deck = (window.userDecks || [])[deckIndex];
  if (!deck || !deck.cards) return;

  const currentCount = deck.cards[deckKey] || 0;
  const newCount = currentCount + delta;

  if (newCount <= 0) {
    // Remove card entirely — F2-10 (07.10.2026): mit Rueckgaengig, denn „−“
    // bei einer Kopie loeschte ohne Rueckfrage, und die Zeile sprang weg.
    delete deck.cards[deckKey];
    deckRueckgaengigAnbieten(
      (getLang() === 'de' ? '„{k}“ aus dem Deck entfernt' : '"{k}" removed from the deck').replace('{k}', String(deckKey).split(' (')[0]),
      function () { myDeckChangeCardCount(deckIndex, deckKey, currentCount); });
  } else if (newCount > 4 && !deckKey.toLowerCase().includes('energy')) {
    showNotification(getLang() === 'de' ? 'Maximal 4 Kopien erlaubt' : 'Max 4 copies allowed', 'warning');
    return;
  } else {
    deck.cards[deckKey] = newCount;
  }

  deck.totalCards = Object.values(deck.cards).reduce((sum, c) => sum + c, 0);

  _persistDeckMutation(user, deck, {
    cards: deck.cards,
    totalCards: deck.totalCards,
    updatedAt: firebase.firestore.FieldValue.serverTimestamp()
  });
  updateDecksUI();
  // Re-open the deck after UI rebuild
  setTimeout(() => deckAufklappen(`saved-deck-${deckIndex}`), 50);
}

// ============================================================
// My Decks: Remove Card Entirely
// ============================================================
async function myDeckRemoveCard(deckIndex, deckKey) {
  const user = auth.currentUser;
  if (!user) return;
  const deck = (window.userDecks || [])[deckIndex];
  if (!deck || !deck.cards) return;

  delete deck.cards[deckKey];
  deck.totalCards = Object.values(deck.cards).reduce((sum, c) => sum + c, 0);

  _persistDeckMutation(user, deck, {
    cards: deck.cards,
    totalCards: deck.totalCards,
    updatedAt: firebase.firestore.FieldValue.serverTimestamp()
  });
  showNotification(getLang() === 'de' ? 'Karte entfernt' : 'Card removed', 'success');
  updateDecksUI();
  setTimeout(() => deckAufklappen(`saved-deck-${deckIndex}`), 50);
}

// ============================================================
// My Decks: Add Card via Search
// ============================================================
async function myDeckAddCard(deckIndex, cardName, setCode, setNumber) {
  const user = auth.currentUser;
  if (!user) return;
  const deck = (window.userDecks || [])[deckIndex];
  if (!deck) return;
  if (!deck.cards) deck.cards = {};

  const deckKey = `${cardName} (${setCode} ${setNumber})`;
  const currentCount = deck.cards[deckKey] || 0;

  if (currentCount >= 4 && !cardName.toLowerCase().includes('energy')) {
    showNotification(getLang() === 'de' ? 'Bereits 4 Kopien im Deck' : 'Already 4 copies in deck', 'warning');
    return;
  }

  deck.cards[deckKey] = currentCount + 1;
  deck.totalCards = Object.values(deck.cards).reduce((sum, c) => sum + c, 0);

  try {
    await db.collection('users').doc(user.uid)
      .collection('decks').doc(deck.id)
      .update({
        cards: deck.cards,
        totalCards: deck.totalCards,
        updatedAt: firebase.firestore.FieldValue.serverTimestamp()
      });
    showNotification(`${cardName} ${getLang() === 'de' ? 'hinzugefügt' : 'added'}`, 'success');
    updateDecksUI();
    // Re-open the deck after UI rebuild
    setTimeout(() => deckAufklappen(`saved-deck-${deckIndex}`), 100);
  } catch (error) {
    console.error('Error adding card:', error);
    showNotification(fcText('notif.deckError', 'Error updating deck'), 'error');
  }
}

// ============================================================
// My Decks: Autocomplete for Card Search
// ============================================================
// Strip everything but letters/digits and lowercase, so "Mauzi ex"
// matches "Mauzi-ex" / "Mauzi-EX" / "Mauziex" / etc. Used by both
// autocomplete dropdowns (main deck + tech options).
function _normCardSearch(s) {
  return String(s || '').toLowerCase().replace(/[^a-z0-9]/gi, '');
}

function myDeckShowAutocomplete(inputEl, deckIndex) {
  const deckId = `saved-deck-${deckIndex}`;
  const dropdown = document.getElementById(`${deckId}-autocomplete`);
  if (!dropdown) return;

  const rawTerm = (inputEl.value || '').trim();
  if (rawTerm.length < 2) {
    dropdown.classList.add('d-none');
    return;
  }
  const normTerm = _normCardSearch(rawTerm);
  if (!normTerm) {
    dropdown.classList.add('d-none');
    return;
  }

  const cardsDb = window.allCardsDatabase || window.allCardsData || [];
  if (cardsDb.length === 0) {
    dropdown.classList.add('d-none');
    return;
  }

  // Find matching cards — unique by name, max 12. Search is hyphen +
  // punctuation tolerant: "Mauzi ex" matches "Mauzi-ex".
  const matches = [];
  const seen = new Set();
  for (const card of cardsDb) {
    if (!card.name || seen.has(card.name)) continue;
    const haystack = _normCardSearch(card.name + ' ' + (card.name_de || card.german_name || ''));
    if (haystack.includes(normTerm)) {
      matches.push(card);
      seen.add(card.name);
      if (matches.length >= 12) break;
    }
  }

  if (matches.length === 0) {
    dropdown.classList.add('d-none');
    return;
  }

  dropdown.innerHTML = matches.map(card => {
    const safeNameJs = escapeJsSingleQuoted(card.name);
    const safeSet = escapeJsSingleQuoted(card.set || '');
    const safeNum = escapeJsSingleQuoted(card.number || '');
    const safeNameHtml = escapeHtml(card.name);
    const imgUrl = card.image_url || '';
    return `
      <div onclick="myDeckAddCard(${deckIndex}, '${safeNameJs}', '${safeSet}', '${safeNum}'); myDeckHideAutocomplete('${deckId}'); document.getElementById('${deckId}-card-search').value='';" 
           style="display: flex; align-items: center; gap: 8px; padding: 6px 10px; cursor: pointer; border-bottom: 1px solid #f0f0f0; transition: background 0.15s;"
           onmouseover="this.style.background='var(--surface-2)'" onmouseout="this.style.background='var(--surface-1)'">
        ${imgUrl ? `<img src="${escapeHtml(imgUrl)}" style="width: 32px !important; height: 45px !important; min-width: 32px; object-fit: cover; border-radius: 3px; flex: 0 0 auto;" loading="lazy" onerror="this.style.display='none'">` : ''}
        <div style="flex: 1; min-width: 0;">
          <div style="font-size: max(11px, 0.85em); font-weight: 600; color: var(--ink); white-space: nowrap; overflow: hidden; text-overflow: ellipsis;">${safeNameHtml}</div>
          <div style="font-size: max(11px, 0.7em); color: var(--ink-3);">${escapeHtml(card.set || '')} ${escapeHtml(card.number || '')} · ${escapeHtml(card.type || '')}</div>
        </div>
      </div>
    `;
  }).join('');
  dropdown.classList.remove('d-none');
}

function myDeckHideAutocomplete(deckId) {
  const dropdown = document.getElementById(`${deckId}-autocomplete`);
  if (dropdown) dropdown.classList.add('d-none');
}

// ============================================================
// My Decks: Tech Options panel (alternative cards under consideration)
// ------------------------------------------------------------
// Stored in Firestore as deck.techOptions = { deckKey: { count, replaces, note } }.
// Tech options DO NOT add to deck.totalCards — they're a side-pile of
// candidates the user is still thinking about. The "replaces" field
// holds the deckKey of a main-deck card the alt would swap into; "note"
// is free-text up to 100 chars.
// ============================================================
function toggleTechOptions(deckId) {
  const body = document.getElementById(`${deckId}-tech-body`);
  const arrow = document.getElementById(`${deckId}-tech-arrow`);
  if (!body) return;
  const open = body.style.display !== 'none';
  body.style.display = open ? 'none' : 'block';
  if (arrow) arrow.style.transform = open ? 'rotate(0deg)' : 'rotate(180deg)';
}

function _persistTechOptions(deck) {
  const user = auth.currentUser;
  if (!user || !deck || !deck.id) return;
  _persistDeckMutation(user, deck, {
    techOptions: deck.techOptions || {},
    updatedAt: firebase.firestore.FieldValue.serverTimestamp()
  });
}

function _refreshDeckUiKeepOpen(deckIndex, keepTechOpen) {
  updateDecksUI();
  setTimeout(() => {
    deckAufklappen(`saved-deck-${deckIndex}`);
    if (keepTechOpen) toggleTechOptions(`saved-deck-${deckIndex}`);
  }, 60);
}

async function myDeckTechAdd(deckIndex, cardName, setCode, setNumber) {
  const deck = (window.userDecks || [])[deckIndex];
  if (!deck) return;
  if (!deck.techOptions) deck.techOptions = {};
  const deckKey = `${cardName} (${setCode} ${setNumber})`;
  const cur = deck.techOptions[deckKey];
  if (cur && cur.count >= 4 && !cardName.toLowerCase().includes('energy')) {
    showNotification(getLang() === 'de' ? 'Bereits 4 in den Tech-Optionen' : 'Already 4 in tech options', 'warning');
    return;
  }
  deck.techOptions[deckKey] = {
    count: (cur && cur.count ? cur.count : 0) + 1,
    replaces: (cur && cur.replaces) || '',
    note: (cur && cur.note) || ''
  };
  try {
    await _persistTechOptions(deck);
    showNotification(`${cardName} ${getLang() === 'de' ? 'als Tech-Option hinzugefügt' : 'added as tech option'}`, 'success');
    _refreshDeckUiKeepOpen(deckIndex, true);
  } catch (e) {
    console.error('myDeckTechAdd', e);
    showNotification(fcText('notif.deckError', 'Error updating deck'), 'error');
  }
}

async function myDeckTechChangeCount(deckIndex, deckKey, delta) {
  const deck = (window.userDecks || [])[deckIndex];
  if (!deck || !deck.techOptions || !deck.techOptions[deckKey]) return;
  const cur = deck.techOptions[deckKey];
  const next = (cur.count || 0) + delta;
  if (next <= 0) {
    delete deck.techOptions[deckKey];
  } else if (next > 4 && !deckKey.toLowerCase().includes('energy')) {
    showNotification(getLang() === 'de' ? 'Maximal 4 Kopien' : 'Max 4 copies', 'warning');
    return;
  } else {
    cur.count = next;
  }
  try {
    await _persistTechOptions(deck);
    _refreshDeckUiKeepOpen(deckIndex, true);
  } catch (e) {
    console.error('myDeckTechChangeCount', e);
  }
}

async function myDeckTechRemove(deckIndex, deckKey) {
  const deck = (window.userDecks || [])[deckIndex];
  if (!deck || !deck.techOptions) return;
  delete deck.techOptions[deckKey];
  try {
    await _persistTechOptions(deck);
    _refreshDeckUiKeepOpen(deckIndex, true);
  } catch (e) {
    console.error('myDeckTechRemove', e);
  }
}

async function myDeckTechSetReplaces(deckIndex, deckKey, replacesKey) {
  const deck = (window.userDecks || [])[deckIndex];
  if (!deck || !deck.techOptions || !deck.techOptions[deckKey]) return;
  deck.techOptions[deckKey].replaces = replacesKey || '';
  try { await _persistTechOptions(deck); } catch (e) { console.error('myDeckTechSetReplaces', e); }
}

// Debounced note save so every keystroke doesn't fire a Firestore write.
const _techNoteTimers = {};
function myDeckTechSetNote(deckIndex, deckKey, note) {
  const deck = (window.userDecks || [])[deckIndex];
  if (!deck || !deck.techOptions || !deck.techOptions[deckKey]) return;
  deck.techOptions[deckKey].note = String(note || '').slice(0, 100);
  const k = `${deckIndex}|${deckKey}`;
  clearTimeout(_techNoteTimers[k]);
  _techNoteTimers[k] = setTimeout(async () => {
    try { await _persistTechOptions(deck); }
    catch (e) { console.error('myDeckTechSetNote', e); }
  }, 600);
}

function myDeckTechShowAutocomplete(inputEl, deckIndex) {
  const deckId = `saved-deck-${deckIndex}`;
  const dropdown = document.getElementById(`${deckId}-tech-autocomplete`);
  if (!dropdown) return;
  const rawTerm = (inputEl.value || '').trim();
  if (rawTerm.length < 2) { dropdown.classList.add('d-none'); return; }
  const normTerm = _normCardSearch(rawTerm);
  if (!normTerm) { dropdown.classList.add('d-none'); return; }
  const cardsDb = window.allCardsDatabase || window.allCardsData || [];
  if (cardsDb.length === 0) { dropdown.classList.add('d-none'); return; }
  const matches = [];
  const seen = new Set();
  for (const card of cardsDb) {
    if (!card.name || seen.has(card.name)) continue;
    const haystack = _normCardSearch(card.name + ' ' + (card.name_de || card.german_name || ''));
    if (haystack.includes(normTerm)) {
      matches.push(card); seen.add(card.name);
      if (matches.length >= 12) break;
    }
  }
  if (!matches.length) { dropdown.classList.add('d-none'); return; }
  dropdown.innerHTML = matches.map(card => {
    const safeNameJs = escapeJsSingleQuoted(card.name);
    const safeSet = escapeJsSingleQuoted(card.set || '');
    const safeNum = escapeJsSingleQuoted(card.number || '');
    const safeNameHtml = escapeHtml(card.name);
    const imgUrl = card.image_url || '';
    return `
      <div onclick="myDeckTechAdd(${deckIndex}, '${safeNameJs}', '${safeSet}', '${safeNum}'); myDeckTechHideAutocomplete('${deckId}'); document.getElementById('${deckId}-tech-search').value='';"
           class="tech-options-autocomplete-row">
        ${imgUrl ? `<img src="${escapeHtml(imgUrl)}" loading="lazy" onerror="this.style.display='none'">` : ''}
        <div>
          <div class="row-name">${safeNameHtml}</div>
          <div class="row-meta">${escapeHtml(card.set || '')} ${escapeHtml(card.number || '')} · ${escapeHtml(card.type || '')}</div>
        </div>
      </div>`;
  }).join('');
  dropdown.classList.remove('d-none');
}

function myDeckTechHideAutocomplete(deckId) {
  const dd = document.getElementById(`${deckId}-tech-autocomplete`);
  if (dd) dd.classList.add('d-none');
}

// ============================================================
// My Decks: Rename Deck
// ============================================================
async function renameDeck(deckIndex) {
  const deck = window.userDecks[deckIndex];
  if (!deck) return;
  const _titel = getLang() === 'de' ? 'Deck umbenennen:' : 'Rename deck:';
  const newName = (typeof showInputModal === 'function' ? await showInputModal({ title: _titel, defaultValue: deck.name }) : prompt(_titel, deck.name));
  if (!newName || newName.trim() === '' || newName.trim() === deck.name) return;
  const trimmed = newName.trim();
  const user = auth.currentUser;
  if (!user) return;
  window.userDecks[deckIndex].name = trimmed;
  _persistDeckMutation(user, deck, {
    name: trimmed,
    updatedAt: firebase.firestore.FieldValue.serverTimestamp()
  });
  showNotification(getLang() === 'de' ? 'Deck umbenannt!' : 'Deck renamed!', 'success');
  updateDecksUI();
}

// Compare all active (IRL built) decks
function compareActiveDecks() {
  const activeDecks = (window.userDecks || []).filter(d => d.active);
  if (activeDecks.length < 2) {
    showNotification(getLang()==='de'
      ? 'Markiere mindestens 2 Decks als IRL gebaut um sie zu vergleichen.'
      : 'Mark at least 2 decks as IRL built to compare them.', 'warning');
    return;
  }

  let existingModal = document.getElementById('compare-active-modal');
  if (existingModal) existingModal.remove();

  const modal = document.createElement('div');
  modal.id = 'compare-active-modal';
  modal.style.cssText = 'position:fixed;top:0;left:0;right:0;bottom:0;background:rgba(0,0,0,0.7);z-index:10001;display:flex;align-items:center;justify-content:center;padding:20px;';
  modal.onclick = (e) => { if (e.target === modal) modal.remove(); };

  const isDE = getLang() === 'de';
  const options = activeDecks.map((d, i) => {
    const realIdx = (window.userDecks || []).indexOf(d);
    return `<option value="${realIdx}">${escapeHtml(d.name || 'Deck ' + (i + 1))}</option>`;
  }).join('');

  modal.innerHTML = `
    <div style="background:var(--surface-1);border-radius:14px;max-width:500px;width:100%;padding:24px;box-shadow:0 12px 40px rgba(0,0,0,0.35);color:var(--ink);">
      <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:14px;">
        <h2 style="margin:0;font-size:1.2em;color:var(--ink);">${isDE ? 'Gebaute Decks vergleichen' : 'Compare Built Decks'}</h2>
        <button onclick="this.closest('#compare-active-modal').remove()" style="background:none;border:none;color: var(--ink-3);font-size:24px;cursor:pointer;">✕</button>
      </div>
      <p style="color: var(--ink-3);font-size: max(11px, 0.9em);margin:0 0 16px;">${isDE ? 'Wähle 2 deiner gebauten Decks zum Vergleichen:' : 'Choose 2 of your built decks to compare:'}</p>
      <div style="display:grid;grid-template-columns:1fr 1fr;gap:12px;margin-bottom:16px;">
        <div>
          <label style="display:block;font-size: max(11px, 0.85em);color: var(--ink-3);margin-bottom:4px;">Deck A</label>
          <select id="compare-active-a" style="width:100%;padding:10px;border-radius:8px;border:1px solid var(--line);background:var(--surface-2);color:var(--ink);font-size: max(11px, 0.95em);">
            ${options}
          </select>
        </div>
        <div>
          <label style="display:block;font-size: max(11px, 0.85em);color: var(--ink-3);margin-bottom:4px;">Deck B</label>
          <select id="compare-active-b" style="width:100%;padding:10px;border-radius:8px;border:1px solid var(--line);background:var(--surface-2);color:var(--ink);font-size: max(11px, 0.95em);">
            ${options}
          </select>
        </div>
      </div>
      <div style="display:flex;justify-content:flex-end;gap:8px;">
        <button onclick="this.closest('#compare-active-modal').remove()" style="padding:10px 20px;border:1px solid #555;border-radius:8px;background:transparent;color: var(--ink-3);cursor:pointer;font-weight:600;">${isDE ? 'Abbrechen' : 'Cancel'}</button>
        <button id="compare-active-run" style="padding:10px 20px;border:none;border-radius:8px;background:#377e39;color:white;cursor:pointer;font-weight:700;">${isDE ? 'Vergleichen' : 'Compare'}</button>
      </div>
    </div>
  `;

  document.body.appendChild(modal);

  // Default deck B to second option
  const selB = modal.querySelector('#compare-active-b');
  if (selB && selB.options.length > 1) selB.selectedIndex = 1;

  modal.querySelector('#compare-active-run').onclick = () => {
    const idxA = parseInt(modal.querySelector('#compare-active-a').value);
    const idxB = parseInt(modal.querySelector('#compare-active-b').value);
    if (idxA === idxB) {
      showNotification(isDE ? 'Wähle zwei verschiedene Decks.' : 'Choose two different decks.', 'warning');
      return;
    }
    const deckA = window.userDecks[idxA];
    const deckB = window.userDecks[idxB];
    modal.remove();
    showDeckComparison(deckA, deckB);
  };
}

// Open modal to pick 2 decks for playtest
// openMyDecksPlaytest / closeMyDecksPlaytest / startMyDecksPlaytest
// were the My-Decks → in-app Playtester handoff. The in-app sandbox
// itself was retired (see js/app-core.js + index.html — replaced by
// tcg-showdown-link.js external Playtester). The three handlers stayed
// behind as dead code: every "Start Playtest" click resolved through
// the deferred-script loader to four js/*.js files that no longer exist
// and a `standaloneDecks` global that no module defines anymore.
// Removed 2026-06-12 per AUDIT_GITHUB.md F-01.

// Copy a saved deck to clipboard in Pokémon TCG Live format
/* FE-42 (03.10.2026, Tiefenanalyse F-05/F-06): Der PTCGL-Export aus
 * „Meine Decks" schrieb die Zahl der ZEILEN statt der Karten
 * („Pokémon: 9" bei 19 Karten), ordnete Basis-Energien unter Trainer ein
 * (Kartensuche ueber den Namen schlug fehl) und hatte kein „Total Cards".
 * Eine Funktion fuer beide Knoepfe; die Kartenart kommt NUR ueber
 * (Set, Nummer) — nie ueber den Namen (Hausregel 5). Ohne Set/Nummer bleibt
 * die Zeile, wie sie ist, und zaehlt nach der Namensendung „Energy" als
 * Energie, sonst als Trainer. */
function meinDeckAlsPtcgl(deck, db) {
  const gruppen = { pokemon: [], trainer: [], energy: [] };
  const summe = { pokemon: 0, trainer: 0, energy: 0 };
  const karten = Array.isArray(db) ? db : [];
  for (const [deckKey, roh] of Object.entries((deck && deck.cards) || {})) {
    const count = Number(roh) || 0;
    if (count <= 0) continue;
    const m = String(deckKey).match(/^(.+?)\s+\(([A-Za-z0-9-]+)\s+([A-Za-z0-9-]+)\)$/);
    const cardName = m ? m[1] : String(deckKey);
    const setCode = m ? m[2].toUpperCase() : '';
    const setNumber = m ? m[3] : '';
    let gruppe = /energy$/i.test(cardName) ? 'energy' : 'trainer';
    if (setCode && setNumber) {
      const nr = String(setNumber).replace(/^0+(?=\d)/, '');
      const c = karten.find(k => String(k.set || '').toUpperCase() === setCode
        && String(k.number || '').replace(/^0+(?=\d)/, '') === nr);
      if (c) {
        const kat = getCardTypeCategory(c.type || '');
        gruppe = kat === 'Pokemon' ? 'pokemon' : /energy/i.test(kat) ? 'energy' : 'trainer';
      }
    }
    gruppen[gruppe].push(setCode && setNumber ? `${count} ${cardName} ${setCode} ${setNumber}` : `${count} ${cardName}`);
    summe[gruppe] += count;
  }
  const teile = [];
  if (gruppen.pokemon.length) teile.push(`Pok\u00e9mon: ${summe.pokemon}\n${gruppen.pokemon.join('\n')}`);
  if (gruppen.trainer.length) teile.push(`Trainer: ${summe.trainer}\n${gruppen.trainer.join('\n')}`);
  if (gruppen.energy.length) teile.push(`Energy: ${summe.energy}\n${gruppen.energy.join('\n')}`);
  teile.push(`Total Cards: ${summe.pokemon + summe.trainer + summe.energy}`);
  return teile.join('\n\n');
}
if (typeof window !== 'undefined') window.meinDeckAlsPtcgl = meinDeckAlsPtcgl;

function copyMyDeck(deckIndex) {
  const deck = window.userDecks && window.userDecks[deckIndex];
  if (!deck || !deck.cards) {
    showToast(t('toast.deckMissing'), 'error');
    return;
  }

  const output = meinDeckAlsPtcgl(deck, window.allCardsDatabase);

  navigator.clipboard.writeText(output).then(() => {
    showToast(t('toast.deckCopied'), 'success');
  }).catch(() => {
    showToast(t('toast.copyFailed'), 'error');
  });
}

function copyDeckAndOpenLimitless(deckIndex) {
  const deck = window.userDecks && window.userDecks[deckIndex];
  if (!deck || !deck.cards) {
    showToast(t('toast.deckMissing'), 'error');
    return;
  }

  const output = meinDeckAlsPtcgl(deck, window.allCardsDatabase);

  navigator.clipboard.writeText(output).then(() => {
    const de = getLang() === 'de';
    showToast(de ? 'Deck kopiert! Limitless Builder \u00f6ffnet sich...' : 'Deck copied! Opening Limitless Builder...', 'success');
    window.open('https://my.limitlesstcg.com/builder', '_blank', 'noopener');
  }).catch(() => {
    showToast(t('toast.copyFailed'), 'error');
  });
}

// Helper: Card type sorting (same as Deck Builder)
/* getCardTypeCategory stand hier ein zweites Mal (FE-42, 03.10.2026
 * entfernt). Zur Laufzeit gewann immer die Fassung aus
 * js/app-deck-builder.js (spaeter geladen; live gemessen:
 * getCardTypeCategory('Basic Energy') === 'Basic Energy') — diese hier war
 * toter Code mit anderem Ergebnis ('Energy'), und genau dieser Unterschied
 * schob Basis-Energien im Export unter „Trainer". */

function sortCardsByTypeSimple(cards) {
  const elementOrder = {
    'G': 1, 'R': 2, 'W': 3, 'L': 4, 'P': 5, 'F': 6, 'D': 7, 'M': 8, 'N': 9, 'C': 10
  };
  
  const evolutionOrder = {
    'Basic': 1, 'Stage1': 2, 'Stage2': 3
  };
  
  const typeOrder = {
    'Pokemon': 1,
    'Supporter': 2,
    'Item': 3,
    'Tool': 4,
    'Stadium': 5,
    'Special Energy': 6,
    'Energy': 7
  };

  // Resolve Pokedex number from card data or global map. Strips
  // trainer-possessive + form prefix + TCG suffix in that order — see
  // POKEMON_FORM_PREFIX_RE for the prefix list.
  function _getDexNum(card) {
    const direct = parseInt(card.pokedex_number || card.pokedex || card.dex_number, 10);
    if (!isNaN(direct) && direct > 0) return direct;
    const dexMap = window.pokedexNumbers || {};
    const rawName = String(card.card_name || card.name || '').trim().toLowerCase();
    const directMap = parseInt(dexMap[rawName], 10);
    if (!isNaN(directMap) && directMap > 0) return directMap;
    const baseName = rawName
      .replace(/^[a-zäöüß]+'s\s+/, '')
      .replace(POKEMON_FORM_PREFIX_RE, '')
      .replace(/\b(ex|vmax|vstar|v-union|v|gx|radiant|mega)\b/g, '')
      .replace(/[^a-z0-9\s-]/g, ' ').replace(/\s+/g, ' ').trim();
    const baseMap = parseInt(dexMap[baseName], 10);
    if (!isNaN(baseMap) && baseMap > 0) return baseMap;
    return 99999;
  }
  
  const sorted = cards.sort((a, b) => {
    const cardTypeA = a.type || a.card_type || '';
    const cardTypeB = b.type || b.card_type || '';

    const categoryA = getCardTypeCategory(cardTypeA);
    const categoryB = getCardTypeCategory(cardTypeB);

    const orderA = typeOrder[categoryA] || 99;
    const orderB = typeOrder[categoryB] || 99;

    // FIRST: Sort by main category (Pokemon, Supporter, etc.)
    if (orderA !== orderB) {
      return orderA - orderB;
    }

    // For Pokemon: sort by element type, then Pokedex number
    if (categoryA === 'Pokemon' && categoryB === 'Pokemon') {
      const elementA = cardTypeA.charAt(0);
      const elementB = cardTypeB.charAt(0);

      const elemOrderA = elementOrder[elementA] || 99;
      const elemOrderB = elementOrder[elementB] || 99;

      // Different element: sort by element order
      if (elemOrderA !== elemOrderB) {
        return elemOrderA - elemOrderB;
      }

      // Same element: sort by Pokedex number
      const dexA = _getDexNum(a);
      const dexB = _getDexNum(b);
      if (dexA !== dexB) {
        return dexA - dexB;
      }

      // Same Pokedex: sort by evolution stage
      const evolutionA = cardTypeA.substring(1).replace(/\s+/g, '');
      const evolutionB = cardTypeB.substring(1).replace(/\s+/g, '');
      const evolOrderA = evolutionOrder[evolutionA] || 99;
      const evolOrderB = evolutionOrder[evolutionB] || 99;
      if (evolOrderA !== evolOrderB) {
        return evolOrderA - evolOrderB;
      }

      const nameA = a.card_name || a.name || '';
      const nameB = b.card_name || b.name || '';
      return nameA.localeCompare(nameB);
    }

    // For non-Pokemon cards: sort by count/quantity (highest first)
    const countA = a.deck_count_in_selected || a.deck_count || a.count || 0;
    const countB = b.deck_count_in_selected || b.deck_count || b.count || 0;
    if (countA !== countB) {
      return countB - countA;
    }

    // Same count: by name
    const nameA = a.card_name || a.name || '';
    const nameB = b.card_name || b.name || '';
    return nameA.localeCompare(nameB);
  });

  // ── Post-pass: group different prints of the same card together ──
  // The main sort ranks by category/count/dex/etc. Different prints of
  // the same card (e.g. 3 prints of Lillie's Determination) can end up
  // scattered because each print may have its own count and set number.
  // This pass collects cards by normalized name and drops each group at
  // the position of its first-occurring print — preserving the overall
  // category/percentage hierarchy while keeping all prints adjacent.
  // Within each group, prints are sub-sorted by set code → set number.
  const firstIdx = new Map();
  const groups   = new Map();
  sorted.forEach((card, idx) => {
    const rawName = card.card_name || card.name || card.name_en || '';
    const key = String(rawName).trim().toLowerCase();
    if (!groups.has(key)) {
      groups.set(key, []);
      firstIdx.set(key, idx);
    }
    groups.get(key).push(card);
  });
  const orderedKeys = Array.from(firstIdx.entries())
    .sort((a, b) => a[1] - b[1])
    .map(([k]) => k);
  const grouped = [];
  orderedKeys.forEach(key => {
    const list = groups.get(key);
    if (list.length > 1) {
      list.sort((a, b) => {
        const sa = String(a.set_code || a.set || '').toUpperCase();
        const sb = String(b.set_code || b.set || '').toUpperCase();
        if (sa !== sb) return sa.localeCompare(sb);
        const na = parseInt(a.set_number || a.number, 10) || 0;
        const nb = parseInt(b.set_number || b.number, 10) || 0;
        return na - nb;
      });
    }
    grouped.push(...list);
  });
  return grouped;
}

// Toggle deck collapse
function toggleDeckCollapse(deckId) {
  const deckContent = document.getElementById(deckId);
  const arrow = document.getElementById(`${deckId}-arrow`);
  
  if (deckContent && arrow) {
    if (deckContent.style.display === 'none') {
      deckContent.style.display = 'block';
      arrow.style.transform = 'rotate(180deg)';
    } else {
      deckContent.style.display = 'none';
      arrow.style.transform = 'rotate(0deg)';
    }
  }
}

// Format date helper
function formatProfileDate(timestamp) {
  if (!timestamp) return '—';
  const date = timestamp.toDate ? timestamp.toDate() : new Date(timestamp);
  if (isNaN(date.getTime())) return '—';
  const locale = (typeof getLang === 'function' && getLang() === 'de') ? 'de-DE' : 'en-US';
  return date.toLocaleDateString(locale, {
    year: 'numeric',
    month: 'short',
    day: 'numeric'
  });
}

// Switch profile tabs
function switchProfileTab(tabName) {
  if (tabName === 'decks' && typeof window.geteilteLinksZeigen === 'function') window.geteilteLinksZeigen();   // VP-37
  // Hide all tabs
  document.querySelectorAll('.profile-tab-content').forEach(tab => {
    tab.classList.add('d-none');
    tab.classList.remove('active');
    tab.style.display = '';
  });
  
  // Remove active class from all buttons
  document.querySelectorAll('.profile-tab-btn').forEach(btn => {
    btn.classList.remove('active');
  });
  
  // Show selected tab
  const selectedTab = document.getElementById('profile-' + tabName);
  if (selectedTab) {
    selectedTab.classList.remove('d-none');
    selectedTab.classList.add('active');
    selectedTab.style.display = '';
  }
  
  // Add active class to selected button
  const activeBtn = document.querySelector(`.profile-tab-btn[onclick*="${tabName}"]`);
  if (activeBtn) {
    activeBtn.classList.add('active');
  }

  // Keep the main menu honest. Deck Builder has its own top-level entry, so
  // it owns the highlight and the header badge while it is open; every other
  // profile sub-tab hands both back to "My Profile". Without this the badge
  // stayed on "Deck Builder" while the user browsed their Wunschliste, and
  // the header shortcuts (My Decks / Wishlist) showed "My Profile" instead of
  // the section they actually opened.
  if (typeof window.setMenuHighlight === 'function') {
    window.setMenuHighlight(tabName === 'deckbuilder' ? 'menu-btn-deckbuilder' : 'menu-btn-profile');
  }

  /* UI-110 (IA Etappe 1, 05.10.2026): ein Klick auf einen Profil-Untertab
     liess die Adresse bei „#profile" stehen — Neuladen, Teilen und Zurueck
     landeten in der Sammlung. Jetzt schreibt der Untertab seine eigene
     Adresse (#decks, #archetypbox …); die Schreibfunktion kennt die
     Tieflink-Tabelle, schreibt nichts waehrend applyHash routet und nichts,
     wenn die Adresse schon stimmt. */
  if (typeof window.__dsSchreibeProfilHash === 'function') {
    try { window.__dsSchreibeProfilHash(tabName); } catch (_e) { /* Adresse ist Komfort */ }
  }
  /* UI-110: auf schmalen Schirmen ist die Untertab-Leiste eine Zeile zum
     Wischen — der gewaehlte Knopf rueckt in Sicht. */
  if (activeBtn && typeof activeBtn.scrollIntoView === 'function'
      && window.matchMedia && window.matchMedia('(max-width: 700px)').matches) {
    try { activeBtn.scrollIntoView({ block: 'nearest', inline: 'center' }); } catch (_e) { /* egal */ }
  }

  // Auto-load journal history when switching to journal tab
  if (tabName === 'journal' && typeof openJournalHistoryTab === 'function') {
    openJournalHistoryTab();
  }

  // Meta Call hat keinen Profil-Untertab mehr — es ist ein eigener Tab
  // (#meta-call) und initialisiert sich in switchTab(). Der Knopf in der
  // Profil-Leiste ruft jetzt switchTabAndUpdateMenu('meta-call').

  // Auto-init Testing Groups
  if (tabName === 'testinggroups' && typeof TestingGroups !== 'undefined') {
    TestingGroups.init();
  }

  // Masterclasses: das Regal zeichnen. Der Inhalt einer Masterclass wird
  // erst geholt, wenn jemand sie oeffnet — siehe js/ds-masterclass.js.
  if (tabName === 'masterclass' && window.DsMasterclass) {
    window.DsMasterclass.oeffnen();
  }

  // UI-87 (03.10.2026): gibt es einen gespeicherten Meta-Binder, sagt der
  // Leerzustand das und bietet ihn zuerst an.
  if (tabName === 'metabinder' && typeof window.metaBinderLeerzustand === 'function') {
    window.metaBinderLeerzustand();
  }

  // Archetyp-Boxen (FE-13): Liste aus dem Konto holen und zeichnen.
  if (tabName === 'binder' && window.Binder) window.Binder.profilOeffnen();   // FE-158
  if (tabName === 'archetypbox' && window.ArchetypBox) {
    window.ArchetypBox.profilOeffnen();
  }

  // Scroll the tab nav into view so the user sees both the activated
  // pill and the new content immediately. Without this, clicking a
  // sub-tab while scrolled past the nav looks like nothing happened.
  // Skip if the nav is already in the visible upper portion of the
  // viewport — avoids jarring re-scrolls on already-aligned clicks.
  try {
    const nav = document.getElementById('profile-tab-nav');
    if (nav && nav.getBoundingClientRect) {
      const rect = nav.getBoundingClientRect();
      const alreadyVisible = rect.top >= 0 && rect.top < (window.innerHeight * 0.4);
      if (!alreadyVisible) {
        nav.scrollIntoView({ behavior: (window.scrollVerhalten ? window.scrollVerhalten() : 'smooth'), block: 'start' });
      }
    }
  } catch (_e) { /* non-fatal — scroll is a nice-to-have */ }
}
// Filter collection by search term
function filterCollection() {
  const searchInput = document.getElementById('collection-search');
  if (!searchInput) return;
  const filterInput = document.getElementById('collection-filter');
  
  const searchTerm = searchInput.value.trim();
  const filterMode = filterInput ? filterInput.value : getCollectionFilterMode();
  updateCollectionUI(searchTerm, filterMode);
  updateCollectionTypeLoadingIndicator();
}

// Filter wishlist by search term and/or set
function filterWishlist() {
  const searchInput = document.getElementById('wishlist-search');
  const setInput = document.getElementById('wishlist-set-filter');
  const searchTerm = searchInput ? searchInput.value.trim() : '';
  const setTerm = setInput ? setInput.value : '';
  updateWishlistUI(searchTerm, setTerm);
}

// ============================================================
// My Decks: Search / Filter
// ============================================================
window._filterBuiltOnly = false;

function toggleBuiltFilter() {
  window._filterBuiltOnly = !window._filterBuiltOnly;
  const btn = document.getElementById('decks-filter-built');
  if (btn) {
    if (window._filterBuiltOnly) {
      btn.style.background = '#4CAF50';
      btn.style.color = 'white';
      btn.style.borderColor = '#4CAF50';
    } else {
      btn.style.background = 'var(--surface-1)';
      btn.style.color = '#4CAF50';
      btn.style.borderColor = '#4CAF50';
    }
  }
  filterMyDecks();
}

function filterMyDecks() {
  const searchInput = document.getElementById('decks-search');
  if (!searchInput) return;
  const query = searchInput.value.trim().toLowerCase();
  const builtOnly = window._filterBuiltOnly;
  
  document.querySelectorAll('.saved-deck-item').forEach(item => {
    const name = (item.dataset.deckName || '').toLowerCase();
    const archetype = (item.dataset.deckArchetype || '').toLowerCase();
    const folder = (item.dataset.deckFolder || '').toLowerCase();
    const isActive = item.dataset.deckActive === 'true';
    const matchesSearch = !query || name.includes(query) || archetype.includes(query) || folder.includes(query);
    const matchesBuilt = !builtOnly || isActive;
    item.style.display = (matchesSearch && matchesBuilt) ? '' : 'none';
  });
  meineDeckSucheLeerHinweis(searchInput, query, builtOnly);
}

/* VP-27 (05.11.2026): fand die Suche in Meine Decks nichts, verschwand
   die Liste ohne ein Wort. Jetzt steht unter dem Suchfeld, dass und
   warum nichts da ist. */
function meineDeckSucheLeerHinweis(searchInput, query, builtOnly) {
  const alle = document.querySelectorAll('.saved-deck-item');
  const sichtbar = Array.prototype.filter.call(alle, el => el.style.display !== 'none').length;
  let hinweis = document.getElementById('decks-search-leer');
  const zeigen = alle.length > 0 && sichtbar === 0 && (query || builtOnly);
  if (!zeigen) { if (hinweis) hinweis.hidden = true; return; }
  if (!hinweis) {
    hinweis = document.createElement('p');
    hinweis.id = 'decks-search-leer';
    hinweis.className = 'decks-search-leer';
    hinweis.setAttribute('role', 'status');
    searchInput.insertAdjacentElement('afterend', hinweis);
  }
  const de = (typeof getLang !== 'function') || getLang() === 'de';
  hinweis.textContent = query
    ? (de ? `Kein Deck passt zu „${searchInput.value.trim()}“.` : `No deck matches “${searchInput.value.trim()}”.`)
    : (de ? 'Kein gebautes Deck in dieser Ansicht.' : 'No built deck in this view.');
  hinweis.hidden = false;
}
window.meineDeckSucheLeerHinweis = meineDeckSucheLeerHinweis;

// ============================================================
// My Decks: Folders
// ============================================================
// Folder data stored as a field on each deck doc in Firestore
window.deckFolders = window.deckFolders || []; // derived from userDecks

async function showDeckFolderSelectModal(options = {}) {
  const {
    title = 'Choose Folder',
    folders = [],
    currentFolder = '',
    includeNoFolder = true,
    includeCreateNew = true
  } = options;

  return new Promise(resolve => {
    const overlay = document.createElement('div');
    overlay.style.cssText = 'position:fixed;top:0;left:0;right:0;bottom:0;z-index:999999;background:rgba(0,0,0,0.6);display:flex;align-items:center;justify-content:center;backdrop-filter:blur(3px);';

    const modal = document.createElement('div');
    modal.style.cssText = 'background:#1a1a2e;border-radius:14px;max-width:460px;width:92%;padding:24px;box-shadow:0 16px 48px rgba(0,0,0,0.5);color:#eee;font-family:inherit';

    const titleEl = document.createElement('h3');
    titleEl.style.cssText = 'margin:0 0 12px;font-size:1.1em;color:#fff';
    titleEl.textContent = title;
    modal.appendChild(titleEl);

    const msg = document.createElement('p');
    msg.style.cssText = 'margin:0 0 14px;font-size: max(11px, 0.9em);color:#bbb;line-height:1.5';
    // Befund C (30.08.2026): der Ordner-Dialog sprach an vier Stellen
    // fest englisch, waehrend der Rest der Seite deutsch war.
    msg.textContent = t('folder.selectPrompt');
    modal.appendChild(msg);

    const select = document.createElement('select');
    select.style.cssText = 'width:100%;padding:10px;border:1px solid #444;border-radius:8px;background:#16213e;color:#fff;font-size: max(11px, 0.95em);box-sizing:border-box';

    if (includeNoFolder) {
      const noFolderOption = document.createElement('option');
      noFolderOption.value = '__NO_FOLDER__';
      noFolderOption.textContent = t('folder.none');
      select.appendChild(noFolderOption);
    }

    folders.forEach(folder => {
      const option = document.createElement('option');
      option.value = folder;
      option.textContent = folder;
      select.appendChild(option);
    });

    if (includeCreateNew) {
      const createOption = document.createElement('option');
      createOption.value = '__NEW_FOLDER__';
      createOption.textContent = t('folder.createNew');
      select.appendChild(createOption);
    }

    if (currentFolder && folders.includes(currentFolder)) {
      select.value = currentFolder;
    } else if (includeNoFolder) {
      select.value = '__NO_FOLDER__';
    }

    modal.appendChild(select);

    const btnRow = document.createElement('div');
    btnRow.style.cssText = 'display:flex;gap:10px;justify-content:flex-end;margin-top:16px';

    const cancelBtn = document.createElement('button');
    cancelBtn.textContent = t('folder.cancel');
    cancelBtn.style.cssText = 'padding:8px 20px;border:1px solid #555;border-radius:8px;background:transparent;color:#aaa;cursor:pointer;font-size: max(11px, 0.9em)';

    const okBtn = document.createElement('button');
    okBtn.textContent = 'OK';
    okBtn.style.cssText = 'padding:8px 20px;border:none;border-radius:8px;background:var(--solid-info);color:#fff;cursor:pointer;font-size: max(11px, 0.9em);font-weight:600';

    function close(value) {
      overlay.remove();
      resolve(value);
    }

    cancelBtn.onclick = () => close(null);
    okBtn.onclick = () => close(select.value);
    overlay.onclick = e => { if (e.target === overlay) close(null); };
    select.addEventListener('keydown', e => {
      if (e.key === 'Enter') {
        e.preventDefault();
        close(select.value);
      }
      if (e.key === 'Escape') {
        close(null);
      }
    });

    btnRow.appendChild(cancelBtn);
    btnRow.appendChild(okBtn);
    modal.appendChild(btnRow);
    overlay.appendChild(modal);
    document.body.appendChild(overlay);
    setTimeout(() => select.focus({ preventScroll: true }), 50);
  });
}

async function chooseDeckFolderWithCreate(options = {}) {
  const folders = getDeckFolders();
  const selected = await showDeckFolderSelectModal({
    title: options.title || 'Choose Folder',
    folders,
    currentFolder: options.currentFolder || '',
    includeNoFolder: options.includeNoFolder !== false,
    includeCreateNew: true
  });

  if (selected === null) {
    return null;
  }

  if (selected === '__NO_FOLDER__') {
    return '';
  }

  if (selected === '__NEW_FOLDER__') {
    const newFolderName = await showInputModal({ title: getLang()==='de' ? 'Neuer Ordner' : 'New Folder', message: getLang()==='de' ? 'Name des Ordners:' : 'Enter folder name:', placeholder: getLang()==='de' ? 'Ordnername' : 'Folder name' });
    if (!newFolderName || !newFolderName.trim()) {
      return null;
    }
    const trimmed = newFolderName.trim();
    await persistDeckFolderName(trimmed);
    return trimmed;
  }

  return selected;
}

async function persistDeckFolderName(folderName) {
  const user = auth.currentUser;
  if (!user || !folderName) return;

  const trimmed = String(folderName).trim();
  if (!trimmed) return;

  try {
    await db.collection('users').doc(user.uid).set({
      deckFolders: firebase.firestore.FieldValue.arrayUnion(trimmed),
      updatedAt: firebase.firestore.FieldValue.serverTimestamp()
    }, { merge: true });

    if (!window.deckFolders) window.deckFolders = [];
    if (!window.deckFolders.includes(trimmed)) {
      window.deckFolders.push(trimmed);
    }
  } catch (error) {
    console.error('Error persisting deck folder:', error);
  }
}

async function deleteDeckFolder(folderName) {
  if (!folderName) return;
  const decksInFolder = (window.userDecks || []).filter(d => d.folder === folderName);
  const msg = decksInFolder.length > 0
    ? `Ordner "${folderName}" löschen?\n${decksInFolder.length} Deck(s) werden aus dem Ordner entfernt (nicht gelöscht).`
    : `Ordner "${folderName}" löschen?`;
  if (!(await (window.zeigeBestaetigung ? window.zeigeBestaetigung({ text: msg, gefaehrlich: true }) : confirm(msg)))) return;

  const user = auth.currentUser;
  if (!user) return;

  try {
    // Remove folder from Firestore user doc
    await db.collection('users').doc(user.uid).set({
      deckFolders: firebase.firestore.FieldValue.arrayRemove(folderName),
      updatedAt: firebase.firestore.FieldValue.serverTimestamp()
    }, { merge: true });

    // Clear folder from all decks that had it
    const batch = db.batch();
    for (const deck of decksInFolder) {
      if (deck.id) {
        batch.update(
          db.collection('users').doc(user.uid).collection('decks').doc(deck.id),
          { folder: '', updatedAt: firebase.firestore.FieldValue.serverTimestamp() }
        );
        deck.folder = '';
      }
    }
    if (decksInFolder.length > 0) await batch.commit();

    // Update local state
    if (window.deckFolders) {
      window.deckFolders = window.deckFolders.filter(f => f !== folderName);
    }

    showNotification(fcText('notif.folderDeleted', 'Folder "{name}" deleted').replace('{name}', folderName), 'success');
    filterDecksByFolder('');
    renderFolderNav();
    updateDecksUI();
  } catch (error) {
    console.error('Error deleting deck folder:', error);
    showNotification(fcText('notif.folderDeleteError', 'Error deleting the folder'), 'error');
  }
}

async function persistDeckFolderOrder(orderedFolders) {
  const user = auth.currentUser;
  if (!user || !Array.isArray(orderedFolders)) return;
  try {
    await db.collection('users').doc(user.uid).set({
      deckFolders: orderedFolders,
      updatedAt: firebase.firestore.FieldValue.serverTimestamp()
    }, { merge: true });
  } catch (error) {
    console.error('Error persisting folder order:', error);
  }
}

function getDeckFolders() {
  if (!window.userDecks && !window.deckFolders) return [];
  // Preserve user-defined order from deckFolders array
  const ordered = (window.deckFolders || []).filter(Boolean);
  // Add any folders used by decks but not yet in the ordered list
  const known = new Set(ordered);
  (window.userDecks || []).forEach(d => {
    if (d.folder && !known.has(d.folder)) {
      ordered.push(d.folder);
      known.add(d.folder);
    }
  });
  return ordered;
}

async function createDeckFolder() {
  const name = await showInputModal(getLang() === 'de'
    ? { title: 'Neuer Ordner', message: 'Name des Ordners:', placeholder: 'Ordnername' }
    : { title: 'Create Folder', message: 'Enter folder name:', placeholder: 'Folder name' });
  if (!name || !name.trim()) return;
  const trimmed = name.trim();
  const existing = getDeckFolders();
  if (existing.includes(trimmed)) {
    showNotification(fcText('notif.folderExists', 'Folder already exists'), 'error');
    return;
  }
  await persistDeckFolderName(trimmed);
  showNotification(fcText('notif.folderCreated', 'Folder "{name}" created. Use the Folder button on a deck to move it.').replace('{name}', trimmed), 'success');
  renderFolderNav();
}

async function moveDeckToFolder(deckIndex) {
  const deck = window.userDecks && window.userDecks[deckIndex];
  if (!deck) return;
  const user = auth.currentUser;
  if (!user) return;
  
  const folder = await chooseDeckFolderWithCreate({
    title: getLang() === 'de' ? 'In Ordner verschieben' : 'Move to Folder',
    currentFolder: deck.folder || '',
    includeNoFolder: true
  });

  if (folder === null) return;
  
  try {
    await db.collection('users').doc(user.uid)
      .collection('decks').doc(deck.id)
      .update({ folder: folder, updatedAt: firebase.firestore.FieldValue.serverTimestamp() });
    
    deck.folder = folder;
    showNotification(folder
      ? fcText('notif.deckMoved', 'Moved to "{name}"').replace('{name}', folder)
      : fcText('notif.deckUnfiled', 'Removed from folder'), 'success');
    updateDecksUI();
    renderFolderNav();
  } catch (error) {
    console.error('Error moving deck to folder:', error);
    showNotification(fcText('notif.deckMoveError', 'Error moving deck'), 'error');
  }
}

function renderFolderNav() {
  const nav = document.getElementById('decks-folder-nav');
  if (!nav) return;
  const folders = getDeckFolders();
  if (folders.length === 0) {
    nav.classList.add('d-none');
    return;
  }
  nav.classList.remove('d-none');
  nav.style.display = 'flex';
  nav.style.flexWrap = 'wrap';
  nav.style.gap = '6px';
  nav.style.alignItems = 'center';

  nav.innerHTML = `<button onclick="filterDecksByFolder('')" style="padding: 6px 14px; background: var(--solid-info); color: white; border: none; border-radius: 20px; cursor: pointer; font-weight: 600; font-size: max(11px, 0.85em);">All</button>` +
    folders.map(f => {
      const safe = escapeHtml(f);
      const safeJs = escapeJsSingleQuoted(f);
      return `<span draggable="true" data-folder="${safe}" style="display:inline-flex;align-items:center;gap:0;background: var(--surface-2);border:1px solid var(--line);border-radius:20px;overflow:hidden;cursor:grab;transition:transform 0.15s,opacity 0.15s;">` +
        `<button onclick="filterDecksByFolder('${safeJs}')" style="padding:6px 10px 6px 14px;background:transparent;color: var(--ink);border:none;cursor:pointer;font-weight:600;font-size: max(11px, 0.85em);">${safe}</button>` +
        `<button onclick="event.stopPropagation();deleteDeckFolder('${safeJs}')" title="${getLang()==='de' ? 'Ordner löschen' : 'Delete folder'}" style="padding:4px 10px 4px 4px;background:transparent;color: var(--ink-3);border:none;cursor:pointer;font-size: max(11px, 0.9em);line-height:1;">&times;</button>` +
        `</span>`;
    }).join('');

  // Drag & Drop reordering
  let draggedEl = null;
  nav.querySelectorAll('span[draggable]').forEach(span => {
    span.addEventListener('dragstart', e => {
      draggedEl = span;
      span.style.opacity = '0.4';
      e.dataTransfer.effectAllowed = 'move';
    });
    span.addEventListener('dragend', () => {
      span.style.opacity = '1';
      nav.querySelectorAll('span[draggable]').forEach(s => {
        s.style.borderLeft = '';
        s.style.borderRight = '';
      });
      draggedEl = null;
    });
    span.addEventListener('dragover', e => {
      e.preventDefault();
      e.dataTransfer.dropEffect = 'move';
      if (!draggedEl || draggedEl === span) return;
      const rect = span.getBoundingClientRect();
      const midX = rect.left + rect.width / 2;
      nav.querySelectorAll('span[draggable]').forEach(s => {
        s.style.borderLeft = '';
        s.style.borderRight = '';
      });
      if (e.clientX < midX) {
        span.style.borderLeft = '3px solid #667eea';
      } else {
        span.style.borderRight = '3px solid #667eea';
      }
    });
    span.addEventListener('dragleave', () => {
      span.style.borderLeft = '';
      span.style.borderRight = '';
    });
    span.addEventListener('drop', e => {
      e.preventDefault();
      span.style.borderLeft = '';
      span.style.borderRight = '';
      if (!draggedEl || draggedEl === span) return;
      const rect = span.getBoundingClientRect();
      const midX = rect.left + rect.width / 2;
      if (e.clientX < midX) {
        nav.insertBefore(draggedEl, span);
      } else {
        nav.insertBefore(draggedEl, span.nextSibling);
      }
      // Read new order from DOM and persist
      const newOrder = [];
      nav.querySelectorAll('span[data-folder]').forEach(s => {
        newOrder.push(s.dataset.folder);
      });
      window.deckFolders = newOrder;
      persistDeckFolderOrder(newOrder);
    });
  });
}

function filterDecksByFolder(folder) {
  // Highlight active folder button
  const nav = document.getElementById('decks-folder-nav');
  if (nav) {
    // First direct button = "All"
    const allBtn = nav.querySelector(':scope > button');
    if (allBtn) {
      if (!folder) {
        allBtn.style.background = '#667eea'; allBtn.style.color = 'white'; allBtn.style.border = 'none';
      } else {
        allBtn.style.background = 'var(--surface-2)'; allBtn.style.color = 'var(--ink)'; allBtn.style.border = '1px solid var(--line)';
      }
    }
    // Folder spans
    nav.querySelectorAll(':scope > span').forEach(span => {
      const nameBtn = span.querySelector('button');
      const folderName = nameBtn ? nameBtn.textContent.trim() : '';
      if (folder && folderName === folder) {
        span.style.background = '#667eea';
        span.style.borderColor = '#667eea';
        if (nameBtn) { nameBtn.style.color = 'white'; }
        const delBtn = span.querySelectorAll('button')[1];
        if (delBtn) delBtn.style.color = 'rgba(255,255,255,0.7)';
      } else {
        span.style.background = 'var(--surface-2)';
        span.style.borderColor = 'var(--line)';
        if (nameBtn) { nameBtn.style.color = 'var(--ink)'; }
        const delBtn = span.querySelectorAll('button')[1];
        if (delBtn) delBtn.style.color = 'var(--ink-3)';
      }
    });
  }
  
  document.querySelectorAll('.saved-deck-item').forEach(item => {
    if (!folder) {
      item.style.display = '';
    } else {
      item.style.display = (item.dataset.deckFolder === folder) ? '' : 'none';
    }
  });

  // Show/hide folder summary
  renderFolderSummary(folder);
}

// ============================================================
// Folder Summary: Core vs Tech/Flex Card Analysis
// ============================================================

function renderFolderSummary(folder) {
  const container = document.getElementById('decks-folder-summary');
  if (!container) return;

  // Hide summary when "All" is selected or no folder
  if (!folder) {
    container.classList.add('d-none');
    container.innerHTML = '';
    return;
  }

  // Get decks in this folder
  const folderDecks = (window.userDecks || []).filter(d => d.folder === folder);
  if (folderDecks.length < 2) {
    container.classList.add('d-none');
    container.innerHTML = '';
    return;
  }

  const totalDecks = folderDecks.length;

  // Analyze all cards across all decks in the folder
  // cardKey → { counts: [count_in_deck1, count_in_deck2, ...], name, setCode, setNumber }
  const cardAnalysis = new Map();

  folderDecks.forEach((deck, deckIdx) => {
    if (!deck.cards) return;
    for (const [rawKey, count] of Object.entries(deck.cards)) {
      if (count <= 0) continue;
      // Parse "CardName (SET NUMBER)" format
      const keyStr = String(rawKey || '').trim();
      let cardName = keyStr, setCode = '', setNumber = '';
      const m = keyStr.match(/^(.+?)\s+\(([^\s()]+)\s+([^)]+)\)$/i);
      if (m) { cardName = m[1].trim(); setCode = m[2].toUpperCase(); setNumber = m[3].toUpperCase(); }
      // Normalize: use card name only so different prints of same card merge
      const normName = cardName.toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();

      if (!cardAnalysis.has(normName)) {
        cardAnalysis.set(normName, {
          name: cardName,
          setCode: setCode,
          setNumber: setNumber,
          rawKey: rawKey,
          counts: new Array(totalDecks).fill(0)
        });
      }
      const entry = cardAnalysis.get(normName);
      entry.counts[deckIdx] += count; // accumulate different prints of the same card
    }
  });

  // Classify cards
  const coreCards = []; // in ALL decks with exact same count
  const flexCards = []; // in ALL decks but different counts
  const techCards = []; // in SOME decks but not all

  for (const [normName, data] of cardAnalysis) {
    const inAllDecks = data.counts.every(c => c > 0);
    const minCount = Math.min(...data.counts);
    const maxCount = Math.max(...data.counts);

    if (inAllDecks && minCount === maxCount) {
      coreCards.push({ ...data, count: minCount, category: 'core' });
    } else if (inAllDecks && minCount !== maxCount) {
      // Core portion = minCount, flex portion = variable part
      if (minCount > 0) {
        coreCards.push({ ...data, count: minCount, category: 'core' });
      }
      flexCards.push({ ...data, minCount, maxCount, deckCount: totalDecks, category: 'flex' });
    } else {
      const decksWithCard = data.counts.filter(c => c > 0).length;
      techCards.push({ ...data, minCount: Math.min(...data.counts.filter(c => c > 0)), maxCount, deckCount: decksWithCard, category: 'tech' });
    }
  }

  // Sort each group by card type (Pokemon → Trainer → Energy), then by count descending
  const sortByTypeAndCount = (a, b) => {
    const typeOrder = { 'Pokemon': 0, 'Supporter': 1, 'Item': 2, 'Tool': 3, 'Stadium': 4, 'Special Energy': 5, 'Energy': 6 };
    const aCard = lookupCardData(a);
    const bCard = lookupCardData(b);
    const aType = aCard ? getCardTypeCategory(aCard.type || '') : 'Pokemon';
    const bType = bCard ? getCardTypeCategory(bCard.type || '') : 'Pokemon';
    const aOrder = typeOrder[aType] ?? 0;
    const bOrder = typeOrder[bType] ?? 0;
    if (aOrder !== bOrder) return aOrder - bOrder;
    return (b.maxCount || b.count || 0) - (a.maxCount || a.count || 0);
  };

  coreCards.sort(sortByTypeAndCount);
  flexCards.sort(sortByTypeAndCount);
  techCards.sort(sortByTypeAndCount);

  const coreTotal = coreCards.reduce((sum, c) => sum + c.count, 0);
  const flexSlots = flexCards.reduce((sum, c) => sum + (c.maxCount - (c.minCount || 0)), 0);
  const isDE = typeof getLang === 'function' && getLang() === 'de';

  // Build HTML
  let html = `
    <div style="background: linear-gradient(135deg, #1a1a2e 0%, #16213e 100%); border-radius: 12px; padding: 20px; color: white; box-shadow: 0 4px 15px rgba(0,0,0,0.3);">
      <div style="display: flex; align-items: center; justify-content: space-between; margin-bottom: 15px; flex-wrap: wrap; gap: 10px;">
        <h3 style="margin: 0; font-size: 1.2em;">${isDE ? 'Ordner-Analyse' : 'Folder Analysis'}: ${escapeHtml(folder)}</h3>
        <div style="display: flex; align-items: center; gap: 12px; flex-wrap: wrap;">
          <div style="font-size: max(11px, 0.85em); opacity: 0.8;">
            ${totalDecks} ${isDE ? 'Deck-Versionen' : 'Deck Versions'} • ${coreTotal} ${isDE ? 'Core-Karten' : 'Core Cards'} • ${flexCards.length + techCards.length} ${isDE ? 'variable Slots' : 'Flex Slots'}
          </div>
          <button type="button" class="deck-action-btn deck-btn-proxy-all ordner-proxy-btn" data-ordner="${escapeHtmlAttr(folder)}" onclick="printFolderProxies(this.dataset.ordner)" title="${isDE ? 'Alle Karten des Ordners in den Proxy-Drucker, je Karte die höchste Anzahl einer Deck-Version' : 'All cards of this folder to the Proxy Printer, highest count of any one version per card'}">${isDE ? 'Proxy (max. je Karte)' : 'Proxy (max per card)'}</button>
        </div>
      </div>
  `;

  // Core Section
  if (coreCards.length > 0) {
    html += buildSummarySection(
      isDE ? 'Core (100% identisch)' : 'Core (100% identical)',
      `${coreCards.length} ${isDE ? 'Karten' : 'cards'}, ${coreTotal} ${isDE ? 'Kopien' : 'copies'}`,
      coreCards,
      '#4CAF50',
      'core'
    );
  }

  // Flex Section (in all decks, varying count)
  if (flexCards.length > 0) {
    html += buildSummarySection(
      isDE ? 'Flex (in allen Decks, variabler Count)' : 'Flex (in all decks, varying count)',
      `${flexCards.length} ${isDE ? 'Karten' : 'cards'}`,
      flexCards,
      '#FF9800',
      'flex'
    );
  }

  // Tech Section (not in all decks)
  if (techCards.length > 0) {
    html += buildSummarySection(
      isDE ? 'Tech (nicht in allen Versionen)' : 'Tech (not in all versions)',
      `${techCards.length} ${isDE ? 'Karten' : 'cards'}`,
      techCards,
      '#E91E63',
      'tech'
    );
  }

  html += `</div>`;
  container.innerHTML = html;
  container.classList.remove('d-none');
}

function lookupCardData(entry) {
  if (!window.allCardsDatabase || !entry) return null;
  if (entry.setCode && entry.setNumber) {
    const found0 = _lookupCardBySetNumber(entry.setCode, entry.setNumber);
    if (found0) return found0;
    if (window.cardsBySetNumberMap) {
      const found = window.cardsBySetNumberMap[`${entry.setCode}-${entry.setNumber}`];
      if (found) return found;
    }
    const found = window.allCardsDatabase.find(c => c.set === entry.setCode && c.number === entry.setNumber);
    if (found) return found;
  }
  return window.allCardsDatabase.find(c => c.name === entry.name) || null;
}

function buildSummarySection(title, subtitle, cards, accentColor, category) {
  const cardItems = cards.map(card => {
    const cardData = lookupCardData(card);
    let imageUrl = '';
    if (cardData) {
      imageUrl = cardData.image_url || '';
      if (!imageUrl && typeof buildCardImageUrl === 'function') {
        imageUrl = buildCardImageUrl(cardData.set || card.setCode, cardData.number || card.setNumber, cardData.rarity || 'C');
      }
    }
    if (!imageUrl) {
      imageUrl = `https://via.placeholder.com/245x342/667eea/ffffff?text=${encodeURIComponent(card.name)}`;
    }
    const safeImage = escapeHtml(imageUrl);
    const safeName = escapeHtml(card.name);

    // Badge text
    let badgeText = '';
    if (category === 'core') {
      badgeText = `${card.count}x`;
    } else if (category === 'flex') {
      badgeText = `${card.minCount}–${card.maxCount}x`;
    } else {
      badgeText = `${card.minCount || 1}–${card.maxCount}x`;
    }

    // Deck presence for tech cards
    let presenceBadge = '';
    if (category === 'tech' && card.counts) {
      presenceBadge = `<div style="position:absolute;bottom:4px;left:4px;background:rgba(0,0,0,0.75);color:#fff;font-size:10px;padding:1px 6px;border-radius:8px;">${card.deckCount}/${card.counts.length}</div>`;
    }

    return `
      <div style="position:relative;border-radius:8px;overflow:hidden;box-shadow:0 2px 8px rgba(0,0,0,0.2);width:90px;flex-shrink:0;">
        <img src="${safeImage}" alt="${safeName}" style="width:100%;display:block;" loading="lazy" 
             onerror="this.src='https://via.placeholder.com/245x342/667eea/ffffff?text=${encodeURIComponent(card.name)}'"
             onclick="if(typeof showSingleCard==='function')showSingleCard('${escapeJsSingleQuoted(imageUrl)}','${escapeJsSingleQuoted(card.name)}')">
        <div style="position:absolute;top:3px;right:3px;background:${accentColor};color:white;padding:1px 6px;border-radius:10px;font-size:11px;font-weight:bold;box-shadow:0 1px 4px rgba(0,0,0,0.4);">${badgeText}</div>
        ${presenceBadge}
      </div>
    `;
  }).join('');

  return `
    <div style="margin-bottom: 15px;">
      <div style="display:flex;align-items:center;gap:10px;margin-bottom:8px;">
        <span style="font-size:1em;font-weight:700;">${title}</span>
        <span style="font-size: max(11px, 0.8em);opacity:0.7;">${subtitle}</span>
      </div>
      <div style="display:flex;gap:8px;flex-wrap:wrap;">
        ${cardItems}
      </div>
    </div>
  `;
}

// ============================================================
// My Decks: Compare
// ============================================================
function parseExternalDeckListToMap(rawText) {
  const lines = String(rawText || '').split(/\r?\n/).map(l => l.trim()).filter(Boolean);
  const cards = {};

  lines.forEach(line => {
    // Skip headers/metadata in common PTCGL/Limitless exports.
    if (/^(pok[ée]mon|trainer|energy|total cards|deck list|format)\b/i.test(line)) return;

    // Format: "4 Charizard ex MEW 006" / "1 Boss's Orders PAL 172"
    let m = line.match(/^(\d+)\s+(.+?)\s+([A-Z0-9-]{2,})\s+([A-Z0-9-]+)$/i);
    if (m) {
      const count = parseInt(m[1], 10) || 0;
      const cardName = String(m[2] || '').trim();
      const setCode = String(m[3] || '').toUpperCase().trim();
      const cardNum = String(m[4] || '').toUpperCase().trim();
      if (count > 0 && cardName && setCode && cardNum) {
        const key = `${cardName} (${setCode} ${cardNum})`;
        cards[key] = (cards[key] || 0) + count;
      }
      return;
    }

    // Format fallback: "Card Name (SET NUM) x4"
    m = line.match(/^(.+?)\s*\(([A-Z0-9-]{2,})\s+([A-Z0-9-]+)\)\s*x?(\d+)$/i);
    if (m) {
      const cardName = String(m[1] || '').trim();
      const setCode = String(m[2] || '').toUpperCase().trim();
      const cardNum = String(m[3] || '').toUpperCase().trim();
      const count = parseInt(m[4], 10) || 0;
      if (count > 0 && cardName && setCode && cardNum) {
        const key = `${cardName} (${setCode} ${cardNum})`;
        cards[key] = (cards[key] || 0) + count;
      }
    }
  });

  return cards;
}

function parseExternalDeckListStats(rawText) {
  const lines = String(rawText || '').split(/\r?\n/);
  let nonEmptyLines = 0;
  let recognizedLines = 0;
  let ignoredHeaderLines = 0;

  lines.forEach(rawLine => {
    const line = String(rawLine || '').trim();
    if (!line) return;
    nonEmptyLines += 1;

    if (/^(pok[ée]mon|trainer|energy|total cards|deck list|format)\b/i.test(line)) {
      ignoredHeaderLines += 1;
      return;
    }

    const formatA = /^(\d+)\s+(.+?)\s+([A-Z0-9-]{2,})\s+([A-Z0-9-]+)$/i.test(line);
    const formatB = /^(.+?)\s*\(([A-Z0-9-]{2,})\s+([A-Z0-9-]+)\)\s*x?(\d+)$/i.test(line);
    if (formatA || formatB) recognizedLines += 1;
  });

  const cards = parseExternalDeckListToMap(rawText);
  const totalCards = Object.values(cards).reduce((s, n) => s + (parseInt(n, 10) || 0), 0);
  const uniqueCards = Object.keys(cards).length;

  return {
    cards,
    nonEmptyLines,
    recognizedLines,
    ignoredHeaderLines,
    totalCards,
    uniqueCards,
    unrecognizedLines: Math.max(0, nonEmptyLines - recognizedLines - ignoredHeaderLines)
  };
}

async function openCompareSavedDeck(deckIndex) {
  const baseDeck = window.userDecks && window.userDecks[deckIndex];
  if (!baseDeck) return;

  const decks = window.userDecks || [];
  const compareCandidates = decks.filter((_, i) => i !== deckIndex);

  let existingModal = document.getElementById('deck-compare-source-modal');
  if (existingModal) existingModal.remove();

  const modal = document.createElement('div');
  modal.id = 'deck-compare-source-modal';
  modal.style.cssText = 'position:fixed;top:0;left:0;right:0;bottom:0;background:rgba(0,0,0,0.7);z-index:10001;display:flex;align-items:center;justify-content:center;padding:20px;';
  modal.onclick = (e) => { if (e.target === modal) modal.remove(); };

  const safeBaseDeckName = escapeHtml(baseDeck.name || 'Base Deck');
  modal.innerHTML = `
    <div style="background: var(--surface-1);border-radius:12px;max-width:760px;width:100%;max-height:85vh;overflow:auto;padding:22px;box-shadow:0 12px 40px rgba(0,0,0,0.35);">
      <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:10px;">
        <h2 style="margin:0;font-size:1.25em;">${getLang()==='de' ? 'Deck vergleichen' : 'Compare deck'}: ${safeBaseDeckName}</h2>
        <button id="deck-compare-source-close" style="background:none;border:none;font-size:24px;cursor:pointer;line-height:1;">✕</button>
      </div>
      <p style="margin:0 0 14px 0;color: var(--ink-2);">${getLang()==='de' ? 'Wähle, womit du vergleichen möchtest:' : 'Choose what to compare with:'}</p>

      <div style="display:grid;grid-template-columns:1fr 1fr;gap:10px;margin-bottom:14px;">
        <button id="compare-source-paste" style="padding:10px 12px;border:1px solid var(--line);border-radius:8px;background: var(--surface-2);cursor:pointer;font-weight:700;">${getLang()==='de' ? 'Limitless / PTCGL Liste einfügen' : 'Paste Limitless / PTCGL list'}</button>
        <button id="compare-source-saved" style="padding:10px 12px;border:1px solid var(--line);border-radius:8px;background: var(--surface-2);cursor:pointer;font-weight:700;">${getLang()==='de' ? 'Gespeichertes Deck ausw\u00e4hlen' : 'Choose saved deck'}</button>
      </div>

      <div id="compare-source-pane"></div>
    </div>
  `;

  document.body.appendChild(modal);

  const closeBtn = modal.querySelector('#deck-compare-source-close');
  if (closeBtn) closeBtn.onclick = () => modal.remove();

  const pane = modal.querySelector('#compare-source-pane');
  const btnPaste = modal.querySelector('#compare-source-paste');
  const btnSaved = modal.querySelector('#compare-source-saved');

  function setMode(mode) {
    if (!pane) return;
    if (btnPaste && btnSaved) {
      btnPaste.style.background = mode === 'paste' ? '#667eea' : 'var(--surface-2)';
      btnPaste.style.color = mode === 'paste' ? 'white' : 'var(--ink)';
      btnSaved.style.background = mode === 'saved' ? '#667eea' : 'var(--surface-2)';
      btnSaved.style.color = mode === 'saved' ? 'white' : 'var(--ink)';
    }

    if (mode === 'paste') {
      pane.innerHTML = `
        <label style="display:block;font-weight:600;margin:6px 0;">${getLang()==='de' ? 'Deckliste einfügen (Limitless/PTCGL)' : 'Paste deck list (Limitless/PTCGL)'}</label>
        <textarea id="compare-paste-text" style="width:100%;min-height:180px;padding:10px;border:1px solid #ccc;border-radius:8px;resize:vertical;font-family:Consolas,monospace;font-size:12px;" placeholder="${getLang()==='de' ? 'Beispiel:' : 'Example:'}\n4 Charizard ex MEW 006\n3 Pidgeot ex OBF 164\n..."></textarea>
        <div id="compare-paste-preview" style="margin-top:10px;padding:10px;border-radius:8px;background:#fff7e6;border:1px solid #ffe0a6;color:#7a5a00;font-size:12px;">${getLang()==='de' ? 'Noch keine Liste erkannt. Füge eine Deckliste ein.' : 'No list detected yet. Paste a deck list.'}</div>
        <div style="display:flex;justify-content:flex-end;gap:8px;margin-top:10px;">
          <button id="compare-paste-run" style="padding:8px 12px;border:none;border-radius:8px;background:var(--solid-ok);color:white;cursor:pointer;font-weight:700;">${getLang()==='de' ? 'Vergleichen' : 'Compare'}</button>
        </div>
      `;

      const runBtn = pane.querySelector('#compare-paste-run');
      const txt = pane.querySelector('#compare-paste-text');
      const preview = pane.querySelector('#compare-paste-preview');

      function renderPastePreview() {
        if (!preview) return;
        const raw = txt ? txt.value : '';
        const stats = parseExternalDeckListStats(raw);

        if (!stats.nonEmptyLines) {
          preview.style.background = '#fff7e6';
          preview.style.border = '1px solid #ffe0a6';
          preview.style.color = '#7a5a00';
          preview.innerHTML = (getLang()==='de' ? 'Noch keine Liste erkannt. Füge eine Deckliste ein.' : 'No list detected yet. Paste a deck list.');
          return;
        }

        const ok = stats.totalCards > 0;
        preview.style.background = ok ? '#eaf8ea' : '#fff1f1';
        preview.style.border = ok ? '1px solid #b9e6bd' : '1px solid #f0b9b9';
        preview.style.color = ok ? '#1f6b2a' : '#8a1f1f';
        preview.innerHTML = `
          <strong>${ok ? (getLang()==='de' ? 'Parser erkannt' : 'Parser recognized') : (getLang()==='de' ? 'Keine gültigen Karten erkannt' : 'No valid cards recognized')}</strong><br>
          ${getLang()==='de' ? `Zeilen: ${stats.nonEmptyLines} • Erkannt: ${stats.recognizedLines} • Ignoriert (Header): ${stats.ignoredHeaderLines} • Nicht erkannt: ${stats.unrecognizedLines}` : `Lines: ${stats.nonEmptyLines} • Recognized: ${stats.recognizedLines} • Ignored (Header): ${stats.ignoredHeaderLines} • Unrecognized: ${stats.unrecognizedLines}`}<br>
          ${getLang()==='de' ? 'Karten gesamt' : 'Total cards'}: <strong>${stats.totalCards}</strong> • Unique: <strong>${stats.uniqueCards}</strong>
        `;
      }

      if (txt) {
        txt.addEventListener('input', renderPastePreview);
        renderPastePreview();
      }

      if (runBtn) {
        runBtn.onclick = () => {
          const raw = txt ? txt.value : '';
          const stats = parseExternalDeckListStats(raw);
          const parsedCards = stats.cards;
          const totalCards = stats.totalCards;
          if (!totalCards) {
            showNotification(getLang()==='de' ? 'Keine gültigen Karten in der eingefügten Liste gefunden.' : 'No valid cards found in the pasted list.', 'error');
            return;
          }
          const externalDeck = {
            name: 'Pasted Deck (Limitless/PTCGL)',
            cards: parsedCards,
            totalCards
          };
          modal.remove();
          showDeckComparison(baseDeck, externalDeck);
        };
      }
      return;
    }

    // mode === 'saved'
    if (compareCandidates.length === 0) {
      pane.innerHTML = '<p style="color:#b94a48;background:#fbeaea;border:1px solid #f1c0c0;padding:10px;border-radius:8px;">' + (getLang()==='de' ? 'Es gibt kein weiteres gespeichertes Deck zum Vergleichen.' : 'No other saved deck available for comparison.') + '</p>';
      return;
    }

    pane.innerHTML = `
      <label style="display:block;font-weight:600;margin:6px 0;">${getLang()==='de' ? 'Gespeichertes Deck suchen' : 'Search saved deck'}</label>
      <input id="compare-saved-search" type="text" style="width:100%;padding:10px;border:1px solid #ccc;border-radius:8px;" placeholder="${getLang()==='de'? 'Deckname oder Archetype suchen...' : 'Search deck name or archetype...'}" />
      <div id="compare-saved-list" style="margin-top:10px;max-height:260px;overflow:auto;border:1px solid var(--line);border-radius:8px;"></div>
    `;

    const searchInput = pane.querySelector('#compare-saved-search');
    const list = pane.querySelector('#compare-saved-list');

    function renderSavedList(term) {
      if (!list) return;
      const q = String(term || '').trim().toLowerCase();
      const filtered = compareCandidates.filter(d => {
        const name = String(d.name || '').toLowerCase();
        const arche = String(d.archetype || '').toLowerCase();
        return !q || name.includes(q) || arche.includes(q);
      });

      if (filtered.length === 0) {
        list.innerHTML = '<div style="padding:10px;color: var(--ink-3);">' + (getLang()==='de' ? 'Keine passenden Decks gefunden.' : 'No matching decks found.') + '</div>';
        return;
      }

      list.innerHTML = filtered.map(d => {
        const safeName = escapeHtml(d.name || 'Unnamed Deck');
        const safeArche = escapeHtml(d.archetype || 'Custom');
        const cards = d.totalCards || Object.values(d.cards || {}).reduce((s, n) => s + (parseInt(n, 10) || 0), 0);
        const uid = escapeJsSingleQuoted(String(d.id || ''));
        return `
          <button data-deck-id="${uid}" style="width:100%;text-align:left;padding:10px 12px;border:none;border-bottom:1px solid #f0f0f0;background: var(--surface-1);cursor:pointer;">
            <div style="font-weight:700;color: var(--ink);">${safeName}</div>
            <div style="font-size:12px;color: var(--ink-2);">${safeArche} • ${cards} ${getLang()==='de' ? 'Karten' : 'Cards'}</div>
          </button>
        `;
      }).join('');

      list.querySelectorAll('button[data-deck-id]').forEach(btn => {
        btn.onclick = () => {
          const id = btn.getAttribute('data-deck-id') || '';
          const picked = compareCandidates.find(d => String(d.id || '') === id);
          if (!picked) return;
          modal.remove();
          showDeckComparison(baseDeck, picked);
        };
      });
    }

    renderSavedList('');
    if (searchInput) {
      searchInput.addEventListener('input', () => renderSavedList(searchInput.value));
      setTimeout(() => searchInput.focus({ preventScroll: true }), 0);
    }
  }

  if (btnPaste) btnPaste.onclick = () => setMode('paste');
  if (btnSaved) btnSaved.onclick = () => setMode('saved');
  setMode('saved');
}

function showDeckComparison(deckA, deckB, compareMode = 'functional', viewMode) {
  window._deckCompareA = deckA;
  window._deckCompareB = deckB;
  const mode = compareMode === 'exact' ? 'exact' : 'functional';
  // 'list'    — the full text breakdown (unchanged)
  // 'changes' — only what has to come out of deck A and go in, with card
  //             images. The question this answers is "what do I physically
  //             pull out of the built deck and what do I put in", so counts
  //             are shown as DELTAS (3 -> 1 becomes "-2"), not as before/after
  //             pairs the user has to subtract in their head.
  const view = viewMode || window._deckCompareView || 'list';
  window._deckCompareView = view;

  const cardsA = deckA.cards || {};
  const cardsB = deckB.cards || {};

  function parseDeckCardKey(rawKey) {
    const key = String(rawKey || '').trim();
    const m = key.match(/^(.+?)\s*\(([A-Z0-9-]+)\s+([A-Z0-9-]+)\)$/i);
    if (!m) {
      return { rawKey: key, name: key, set: '', number: '' };
    }
    return {
      rawKey: key,
      name: String(m[1] || '').trim(),
      set: String(m[2] || '').toUpperCase().trim(),
      number: String(m[3] || '').toUpperCase().trim()
    };
  }

  function normalizeCompareName(name) {
    if (typeof normalizeCardName === 'function') return normalizeCardName(name);
    return String(name || '').toLowerCase().trim();
  }

  function getCardRecordBySetNumber(setCode, setNumber) {
    if (!setCode || !setNumber) return null;
    const c0 = _lookupCardBySetNumber(setCode, setNumber);
    if (c0) return c0;
    if (window.cardsBySetNumberMap) {
      const key = `${setCode}-${setNumber}`;
      if (window.cardsBySetNumberMap[key]) return window.cardsBySetNumberMap[key];
    }
    if (Array.isArray(window.allCardsDatabase)) {
      const c = window.allCardsDatabase.find(x => String(x.set || '').toUpperCase() === setCode && String(x.number || '').toUpperCase() === setNumber);
      if (c) return c;
    }
    return null;
  }

  function getCanonicalComparisonInfo(rawKey) {
    const parsed = parseDeckCardKey(rawKey);
    const normalizedName = normalizeCompareName(parsed.name || parsed.rawKey);
    const cardRecord = getCardRecordBySetNumber(parsed.set, parsed.number);

    // Best-case: use Limitless international_prints table as canonical identity.
    if (cardRecord && cardRecord.international_prints) {
      const refs = String(cardRecord.international_prints)
        .split(',')
        .map(s => String(s || '').trim().toUpperCase())
        .filter(Boolean)
        .filter(s => s.includes('-'));
      if (refs.length > 0) {
        refs.sort();
        return {
          canonical: `intl:${refs.join('|')}`,
          label: parsed.name || parsed.rawKey,
          collapsedPrints: true
        };
      }
    }

    // Fallback: collapse by normalized name.
    //
    // This is a NAME JOIN, which this project forbids for card data — names
    // are not unique within a set (PBL ships four products called "Mega
    // Darkrai ex" at 1,03 / 9,69 / 184,03 / 331,99 EUR). It only fires when
    // the print is missing from all_cards_database, i.e. brand-new sets and
    // JP-only promos: exactly the cards someone is most likely to be diffing.
    // Changing the join here would alter comparison behaviour across the
    // board, so instead the result is MARKED and the UI says so — report,
    // don't silently repair.
    return {
      canonical: `name:${normalizedName}`,
      label: parsed.name || parsed.rawKey,
      collapsedPrints: Boolean(parsed.set && parsed.number),
      byName: true
    };
  }

  function aggregateDeckForComparison(cardsMap) {
    const aggregated = new Map();
    Object.entries(cardsMap || {}).forEach(([rawKey, rawCount]) => {
      const count = parseInt(rawCount, 10) || 0;
      if (count <= 0) return;
      const info = mode === 'exact'
        ? { canonical: `raw:${rawKey}`, label: rawKey, collapsedPrints: false }
        : getCanonicalComparisonInfo(rawKey);
      const existing = aggregated.get(info.canonical);
      if (!existing) {
        aggregated.set(info.canonical, {
          count,
          label: info.label,
          collapsedPrints: info.collapsedPrints,
          byName: info.byName
        });
      } else {
        existing.count += count;
        if (info.collapsedPrints) existing.collapsedPrints = true;
        if (info.byName) existing.byName = true;
      }
    });
    return aggregated;
  }

  const aggA = aggregateDeckForComparison(cardsA);
  const aggB = aggregateDeckForComparison(cardsB);
  const allCanonicalKeys = new Set([...aggA.keys(), ...aggB.keys()]);

  let onlyA = [], onlyB = [], different = [], same = [];

  allCanonicalKeys.forEach(key => {
    const a = aggA.get(key) || { count: 0, label: '' };
    const b = aggB.get(key) || { count: 0, label: '' };
    const labelBase = a.label || b.label || key;
    const label = `${escapeHtml(labelBase)}${(mode === 'functional' && (a.collapsedPrints || b.collapsedPrints)) ? ' <span title="Int-Prints zusammengefasst" style="color:var(--vorbehalt);" aria-hidden="true">*</span>' : ''}`;  // UI-117: kurze Marke statt "(prints merged)" je Karte

    if (a.count > 0 && b.count === 0) {
      onlyA.push(`${label} x${a.count}`);
    } else if (b.count > 0 && a.count === 0) {
      onlyB.push(`${label} x${b.count}`);
    } else if (a.count !== b.count) {
      different.push(`${label}: ${a.count} → ${b.count}`);
    } else {
      same.push(`${label} x${a.count}`);
    }
  });

  // Collect cards the user needs to add (only in B + increased counts in B)
  const proxyCards = [];
  allCanonicalKeys.forEach(key => {
    const a = aggA.get(key) || { count: 0 };
    const b = aggB.get(key) || { count: 0 };
    let needed = 0;
    if (a.count === 0 && b.count > 0) {
      needed = b.count;
    } else if (b.count > a.count) {
      needed = b.count - a.count;
    }
    if (needed > 0) {
      const rawCardsForKey = [];
      Object.entries(cardsB).forEach(([rawKey, rawCount]) => {
        const info = mode === 'exact'
          ? { canonical: `raw:${rawKey}` }
          : getCanonicalComparisonInfo(rawKey);
        if (info.canonical === key) {
          const parsed = parseDeckCardKey(rawKey);
          rawCardsForKey.push({ name: parsed.name || parsed.rawKey, set: parsed.set, number: parsed.number, count: parseInt(rawCount, 10) || 0 });
        }
      });
      let remaining = needed;
      rawCardsForKey.forEach(rc => {
        if (remaining <= 0) return;
        const toAdd = Math.min(remaining, rc.count);
        proxyCards.push({ name: rc.name, set: rc.set, number: rc.number, count: toAdd });
        remaining -= toAdd;
      });
    }
  });
  window._deckCompareProxyCards = proxyCards;
  const totalProxyCopies = proxyCards.reduce((s, c) => s + c.count, 0);

  const safeNameA = escapeHtml(deckA.name);
  const safeNameB = escapeHtml(deckB.name);
  // A pasted list with a typo lands here at 59 or 61 cards. Better to see that
  // before pulling cards out of a sleeve than after.
  const deckSize = obj => Object.values(obj || {}).reduce((n, v) => n + (parseInt(v, 10) || 0), 0);
  const sizeA = deckSize(cardsA), sizeB = deckSize(cardsB);

  // ── Swap list: what to physically take OUT of deck A and put IN ────────
  // Deck A is the built deck, so A is the baseline and the deltas are the
  // actions. A card that merely changes print is NOT a swap in functional
  // mode — it is the same card — which is why this reads off the aggregated
  // counts rather than the raw print keys.
  function representativePrint(cardsObj, canonicalKey) {
    let hit = null;
    Object.keys(cardsObj || {}).some(rawKey => {
      const info = mode === 'exact'
        ? { canonical: `raw:${rawKey}` }
        : getCanonicalComparisonInfo(rawKey);
      if (info.canonical !== canonicalKey) return false;
      hit = parseDeckCardKey(rawKey);
      return true;
    });
    return hit;
  }

  const swapOut = [], swapIn = [];
  allCanonicalKeys.forEach(key => {
    const a = aggA.get(key) || { count: 0, label: '' };
    const b = aggB.get(key) || { count: 0, label: '' };
    if (a.count === b.count) return;                 // nothing to do
    const delta = b.count - a.count;
    const from = delta < 0 ? cardsA : cardsB;
    const print = representativePrint(from, key) || representativePrint(cardsA, key)
                  || representativePrint(cardsB, key);
    const entry = {
      name: (a.label || b.label || key),
      set: print ? print.set : '',
      number: print ? print.number : '',
      qty: Math.abs(delta),
      from: a.count,
      to: b.count,
      // Identity came from a name join, not a verified print — see
      // getCanonicalComparisonInfo. Shown on the tile so the user knows which
      // rows are a guess.
      byName: Boolean(a.byName || b.byName),
      // Basic energy is fungible and usually already in the bulk box; it
      // should not compete for attention with a tech swap you have to source.
      //
      // Name alone is not enough: decks store the user's own screenshot case
      // as "Metal Energy", without the word Basic. So fall back to the rule —
      // a deck may hold at most 4 of any card EXCEPT basic energy, so more
      // than 4 copies of something called "… Energy" is basic energy by
      // definition, whatever the label says.
      isBasicEnergy: (/energy/i.test(String(a.label || b.label || key)) &&
                      (/^basic\s/i.test(String(a.label || b.label || key)) ||
                       Math.max(a.count, b.count) > 4))
    };
    (delta < 0 ? swapOut : swapIn).push(entry);
  });

  // A card that appears on BOTH sides in exact-print mode is the same card in
  // a different printing — legal-identical, nothing to source. Saying that on
  // the tile stops "Judge out / Judge in" reading as real work.
  if (mode === 'exact') {
    const norm = n => normalizeCompareName(String(n || ''));
    const inNames = new Set(swapIn.map(c => norm(c.name)));
    const outNames = new Set(swapOut.map(c => norm(c.name)));
    swapOut.forEach(c => { if (inNames.has(norm(c.name))) c.reprintOnly = true; });
    swapIn.forEach(c => { if (outNames.has(norm(c.name))) c.reprintOnly = true; });
  }
  // Biggest change first — that is the one worth seeing at a glance.
  swapOut.sort((x, y) => y.qty - x.qty);
  swapIn.sort((x, y) => y.qty - x.qty);

  const de = getLang() === 'de';
  function swapTile(c, colour) {
    const card = (typeof _lookupCardBySetNumber === 'function')
      ? _lookupCardBySetNumber(c.set, c.number) : null;
    const img = card && card.image_url ? card.image_url : '';
    const nm = escapeHtml(c.name);
    const detail = (c.from > 0 && c.to > 0)
      ? `${c.from} → ${c.to}` : '';
    return `
      <div style="border:2px solid ${colour};border-radius:8px;padding:5px;text-align:center;background: var(--surface-1);position:relative;">
        ${img
          ? `<img src="${escapeHtmlAttr(img)}" alt="${nm}" loading="lazy" decoding="async" style="width:100%;aspect-ratio:2.5/3.5;object-fit:cover;border-radius:5px;">`
          : `<div style="width:100%;aspect-ratio:2.5/3.5;background:var(--line);border-radius:5px;display:flex;align-items:center;justify-content:center;font-size: max(11px, 0.66em);color: var(--ink-3);padding:4px;text-align:center;line-height:1.15;">${(c.set || c.number) ? `${escapeHtml(c.set || '')} ${escapeHtml(c.number || '')}` : nm}</div>`}
        <div style="position:absolute;top:2px;right:2px;background:${colour};color:#fff;border-radius:999px;min-width:26px;padding:2px 7px;font-weight:800;font-size: max(11px, 0.95em);box-shadow:0 1px 3px rgba(0,0,0,.3);">${c.qty}</div>
        ${c.byName ? `<div style="position:absolute;top:2px;left:2px;background:#fcf8e3;color:#8a6d3b;border-radius:4px;padding:0 4px;font-size: max(11px, 0.7em);font-weight:800;" title="${de ? 'Nur über den Namen zugeordnet — dieser Print fehlt in der Kartendatenbank, die Zuordnung ist nicht geprüft.' : 'Matched by name only — this print is missing from the card database, so the match is unverified.'}">⚠</div>` : ''}
        <div style="font-weight:600;font-size: max(11px, 0.72em);margin-top:3px;line-height:1.2;" title="${nm}">${nm}</div>
        ${c.reprintOnly ? `<div style="font-size: max(11px, 0.63em);color:#8a6d3b;">${de ? 'nur anderer Print' : 'same card, other print'}</div>` : ''}
        ${detail ? `<div style="font-size: max(11px, 0.66em);color: var(--ink-3);">${detail}</div>` : ''}
      </div>`;
  }

  const gridStyle = 'display:grid;grid-template-columns:repeat(auto-fill,minmax(96px,1fr));gap:8px;';

  // Basic energy out of the artwork grid and into one compact line. It is
  // fungible, it is already in the bulk box, and at full tile size it competes
  // with the tech swap you actually have to go and find.
  const outCards = swapOut.filter(c => !c.isBasicEnergy);
  const inCards  = swapIn.filter(c => !c.isBasicEnergy);
  const energyBits = []
    .concat(swapOut.filter(c => c.isBasicEnergy).map(c => `−${c.qty} ${escapeHtml(c.name)}`))
    .concat(swapIn.filter(c => c.isBasicEnergy).map(c => `+${c.qty} ${escapeHtml(c.name)}`));

  const totalOut = swapOut.reduce((s2, c) => s2 + c.qty, 0);
  const totalIn = swapIn.reduce((s2, c) => s2 + c.qty, 0);
  const anyByName = [...swapOut, ...swapIn].some(c => c.byName);

  const section = (title, colour, cards) => cards.length ? `
      <div style="margin-bottom:16px;">
        <h4 style="color:${colour};margin:0 0 8px 0;">${title} (${cards.reduce((s2, c) => s2 + c.qty, 0)})</h4>
        <div style="${gridStyle}">${cards.map(c => swapTile(c, colour)).join('')}</div>
      </div>` : '';

  const changesHtml = `
    <div style="text-align:center;font-size:13px;font-weight:800;color: var(--ink);margin-bottom:12px;">
      ${de ? `${totalOut} raus · ${totalIn} rein` : `${totalOut} out · ${totalIn} in`}
    </div>
    ${section(de ? `➖ Raus aus ${safeNameA}` : `➖ Out of ${safeNameA}`, '#c0392b', outCards)}
    ${section(de ? `➕ Rein (aus ${safeNameB})` : `➕ In (from ${safeNameB})`, '#1e8449', inCards)}
    ${energyBits.length ? `<div style="margin-bottom:14px;font-size:12px;color: var(--ink-2);background:var(--surface-2);border-radius:6px;padding:8px 10px;">
        <b>${de ? 'Basis-Energie' : 'Basic energy'}:</b> ${energyBits.join(' · ')}
      </div>` : ''}
    ${anyByName ? `<div style="margin-bottom:12px;font-size:11px;color:#8a6d3b;background:#fcf8e3;border-radius:6px;padding:6px 8px;">
        ⚠ ${de
          ? 'Karten mit diesem Zeichen wurden nur über den Namen zugeordnet — der Print fehlt in der Kartendatenbank. Vor dem Umbau kurz selbst prüfen.'
          : 'Cards marked this way were matched by name only — the print is missing from the card database. Worth checking before you rebuild.'}
      </div>` : ''}
    ${(!swapOut.length && !swapIn.length) ? `<div style="text-align:center;color:var(--tint-ok-ink);font-weight:700;padding:24px 0;">${de ? 'Keine Unterschiede — die Decks sind identisch.' : 'No differences — the decks are identical.'}</div>` : ''}
  `;

  // ── Ansicht "Nebeneinander" ───────────────────────────────────────────
  //
  // Die dritte Ansicht: beide Listen als LISTEN, Seite an Seite. Die
  // beiden anderen beantworten "was baue ich um" (changes) und "was
  // faellt in welche Schublade" (list); diese beantwortet "was steht
  // bei mir an dieser Stelle, was beim anderen".
  //
  // Sie hoert bewusst NICHT auf `mode`. Der funktionale Modus fasst
  // ueber `international_prints` zusammen und faellt notfalls auf einen
  // Namensvergleich zurueck (siehe getCanonicalComparisonInfo). Fuer
  // eine Ansicht, die Druck neben Druck stellt, waere das falsch:
  // js/deck-vergleich-nebeneinander.js ordnet ausschliesslich ueber
  // (set, nummer) zu und sagt das in der Kopfzeile auch.
  let sideHtml = '';
  if (view === 'side') {
    const modul = window.DeckVergleichNebeneinander;
    sideHtml = modul
      ? modul.rendere(modul.vergleiche(deckA, deckB), {
          nameA: deckA.name,
          nameB: deckB.name,
          sprache: de ? 'de' : 'en'
        })
      : `<p style="color: var(--ink-2);">${de
          ? 'Der Vergleichsbaustein konnte nicht geladen werden.'
          : 'The comparison module could not be loaded.'}</p>`;
  }

  // Create comparison modal
  let existingModal = document.getElementById('deck-compare-modal');
  if (existingModal) existingModal.remove();
  
  const modal = document.createElement('div');
  modal.id = 'deck-compare-modal';
  modal.style.cssText = 'position:fixed;top:0;left:0;right:0;bottom:0;background:rgba(0,0,0,0.7);z-index:10000;display:flex;align-items:center;justify-content:center;padding:20px;';
  modal.onclick = (e) => { if (e.target === modal) modal.remove(); };
  
  modal.innerHTML = `
    <div style="background: var(--surface-1);border-radius:12px;max-width:${view === 'side' ? '960px' : '700px'};width:100%;max-height:80vh;overflow-y:auto;padding:25px;">
      <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:15px;">
        <h2 style="margin:0;font-size:1.3em;">${de ? 'Deckvergleich' : 'Deck Comparison'}</h2>
        <button onclick="this.closest('#deck-compare-modal').remove()" style="background:none;border:none;font-size:24px;cursor:pointer;">✕</button>
      </div>
      <div style="display:flex;flex-wrap:wrap;gap:8px;margin-bottom:12px;">
        <button onclick="showDeckComparison(window._deckCompareA, window._deckCompareB, '${mode}', 'changes')" style="flex:1;min-height:44px;padding:8px 10px;border-radius:8px;border:${view === 'changes' ? 'none' : '1px solid #ccc'};background:${view === 'changes' ? '#c0392b' : '#f5f5f5'};color:${view === 'changes' ? 'white' : '#333'};font-size:13px;font-weight:800;cursor:pointer;">${de ? '🔄 Nur Änderungen' : '🔄 Changes only'}</button>
        <button onclick="showDeckComparison(window._deckCompareA, window._deckCompareB, '${mode}', 'list')" style="flex:1;min-height:44px;padding:8px 10px;border-radius:8px;border:${view === 'list' ? 'none' : '1px solid #ccc'};background:${view === 'list' ? '#34495e' : '#f5f5f5'};color:${view === 'list' ? 'white' : '#333'};font-size:13px;font-weight:800;cursor:pointer;">${de ? '📋 Volle Liste' : '📋 Full list'}</button>
        <button onclick="showDeckComparison(window._deckCompareA, window._deckCompareB, '${mode}', 'side')" style="flex:1;min-height:44px;padding:8px 10px;border-radius:8px;border:${view === 'side' ? 'none' : '1px solid #ccc'};background:${view === 'side' ? '#1565c0' : '#f5f5f5'};color:${view === 'side' ? 'white' : '#333'};font-size:13px;font-weight:800;cursor:pointer;">${de ? '↔ Nebeneinander' : '↔ Side by side'}</button>
      </div>
      <div style="display:${view === 'side' ? 'none' : 'flex'};gap:8px;align-items:center;justify-content:flex-end;margin-bottom:12px;">
        <span style="font-size:12px;color: var(--ink-2);font-weight:700;margin-right:4px;">${de ? 'Vergleichsart:' : 'Compare mode:'}</span>
        <button onclick="showDeckComparison(window._deckCompareA, window._deckCompareB, 'functional')" style="padding:6px 10px;border-radius:999px;border:${mode === 'functional' ? 'none' : '1px solid #ccc'};background:${mode === 'functional' ? '#2e7d32' : '#f5f5f5'};color:${mode === 'functional' ? 'white' : '#333'};font-size:12px;font-weight:700;cursor:pointer;">${getLang()==='de' ? 'Prints zusammengefasst (*)' : 'Prints merged (*)'}</button>
        <button onclick="showDeckComparison(window._deckCompareA, window._deckCompareB, 'exact')" style="padding:6px 10px;border-radius:999px;border:${mode === 'exact' ? 'none' : '1px solid #ccc'};background:${mode === 'exact' ? '#1565c0' : '#f5f5f5'};color:${mode === 'exact' ? 'white' : '#333'};font-size:12px;font-weight:700;cursor:pointer;">${getLang()==='de' ? 'Genauer Print' : 'Exact print'}</button>
      </div>
      <div style="margin:-4px 0 12px 0;font-size:12px;color: var(--ink-2);">${view === 'side'
        ? (de ? 'Jeder Print (Set + Nummer) steht als eigene Zeile — die Vergleichsart gilt hier nicht.' : 'Every print (set + number) is its own row — the compare mode does not apply here.')
        : (mode === 'functional' ? (de ? 'Artwork- und Set-Varianten derselben Karte werden zusammengefasst.' : 'Artwork and set variants of the same card are merged.') : (de ? 'Jeder Print (Set + Nummer) wird einzeln verglichen.' : 'Each print (set + number) is compared individually.'))}</div>
      <div style="display:grid;grid-template-columns:1fr 1fr;gap:15px;margin-bottom:${view === 'changes' ? '6px' : '15px'};">
        <div style="background:var(--solid-info);color:white;padding:10px;border-radius:8px;text-align:center;font-weight:700;">${safeNameA}<div style="font-size: max(11px, 0.72em);font-weight:600;opacity:.95;">${sizeA === 60 ? '60/60' : `⚠ ${sizeA}/60`}</div></div>
        <div style="background:#764ba2;color:white;padding:10px;border-radius:8px;text-align:center;font-weight:700;">${safeNameB}<div style="font-size: max(11px, 0.72em);font-weight:600;opacity:.95;">${sizeB === 60 ? '60/60' : `⚠ ${sizeB}/60`}</div></div>
      </div>
      ${view === 'changes' ? `<div style="font-size:12px;color: var(--ink-2);margin-bottom:12px;text-align:center;">${de ? `So baust du <b>${safeNameA}</b> in <b>${safeNameB}</b> um:` : `How to turn <b>${safeNameA}</b> into <b>${safeNameB}</b>:`}</div>` : ''}
      ${view === 'side' ? sideHtml : view === 'changes' ? changesHtml : `
      ${onlyA.length ? `<div style="margin-bottom:12px;"><h4 style="color:#667eea;margin:0 0 5px 0;">${de ? 'Nur in' : 'Only in'} ${safeNameA} (${onlyA.length})</h4><div style="font-size: max(11px, 0.9em);color: var(--ink-2);">${onlyA.join('<br>')}</div></div>` : ''}
      ${onlyB.length ? `<div style="margin-bottom:12px;"><h4 style="color:#764ba2;margin:0 0 5px 0;">${de ? 'Nur in' : 'Only in'} ${safeNameB} (${onlyB.length})</h4><div style="font-size: max(11px, 0.9em);color: var(--ink-2);">${onlyB.join('<br>')}</div></div>` : ''}
      ${different.length ? `<div style="margin-bottom:12px;"><h4 style="color:#e67e22;margin:0 0 5px 0;">${de ? 'Abweichende Anzahl' : 'Different counts'} (${different.length})</h4><div style="font-size: max(11px, 0.9em);color: var(--ink-2);">${different.join('<br>')}</div></div>` : ''}
      <div style="margin-bottom:12px;"><h4 style="color:var(--tint-ok-ink);margin:0 0 5px 0;">${de ? 'Gleiche Karten' : 'Same cards'} (${same.length})</h4><div style="font-size: max(11px, 0.9em);color: var(--ink-2);">${same.length > 0 ? same.join('<br>') : (de ? 'Keine gemeinsamen Karten' : 'No cards in common')}</div></div>`}
      ${totalProxyCopies > 0 ? `<div style="margin-top:16px;padding-top:14px;border-top:1px solid var(--line);text-align:center;"><button onclick="addCompareNewCardsToProxy()" style="padding:10px 20px;border:none;border-radius:8px;background:#1e8449;color:white;font-size:13px;font-weight:700;cursor:pointer;transition:all 0.2s;" onmouseover="this.style.background='#166b3a';this.style.transform='translateY(-1px)';this.style.boxShadow='0 4px 12px rgba(231,76,60,0.35)'" onmouseout="this.style.background='#1e8449';this.style.transform='';this.style.boxShadow=''">${getLang()==='de' ? '➕ Alle neuen Karten zum Proxy Printer' : 'Add all new cards to Proxy Printer'} (${totalProxyCopies})</button></div>` : ''}
    </div>
  `;
  
  document.body.appendChild(modal);
}

function addCompareNewCardsToProxy() {
  const cards = window._deckCompareProxyCards;
  if (!Array.isArray(cards) || cards.length === 0) return;
  let total = 0;
  cards.forEach(c => {
    addCardToProxy(c.name, c.set, c.number, c.count, true);
    total += c.count;
  });
  if (typeof showToast === 'function') {
    showToast(getLang()==='de' ? `${total} Karte(n) zum Proxy Printer hinzugefügt` : `${total} card(s) added to Proxy Printer`, 'success');
  }
  if (typeof switchTabAndUpdateMenu === 'function') {
    switchTabAndUpdateMenu('proxy');
  } else if (typeof switchTab === 'function') {
    switchTab('proxy');
  }
  const modal = document.getElementById('deck-compare-modal');
  if (modal) modal.remove();
}

// Duplicate a saved deck into the same folder with an incremented name
async function duplicateDeck(deckIndex) {
  const user = auth.currentUser;
  if (!user) return;
  const decks = window.userDecks || [];
  if (deckIndex < 0 || deckIndex >= decks.length) return;
  const deck = decks[deckIndex];
  const baseName = (deck.name || deck.archetype || 'Deck').replace(/\s*\(\d+\)$/, '');

  // Find next available number
  const existing = decks.map(d => d.name || d.archetype || '');
  let num = 2;
  while (existing.includes(`${baseName} (${num})`)) num++;

  const newDeck = {
    name: `${baseName} (${num})`,
    archetype: deck.archetype || '',
    cards: Object.assign({}, deck.cards || {}),
    // VP-54: ohne die Zahl zeigte das Duplikat in Listen „0 Karten“
    totalCards: deck.totalCards || Object.values(deck.cards || {}).reduce((n, x) => n + (Number(x) || 0), 0),
    source: deck.source || '',
    folder: deck.folder || '',
    createdAt: firebase.firestore.FieldValue.serverTimestamp(),
    updatedAt: firebase.firestore.FieldValue.serverTimestamp()
  };
  try {
    await db.collection('users').doc(user.uid).collection('decks').add(newDeck);
    showToast(getLang() === 'de' ? `Deck dupliziert als "${newDeck.name}"` : `Deck duplicated as "${newDeck.name}"`, 'success');
    await loadUserDecks(user.uid);
  } catch (err) {
    console.error('Error duplicating deck:', err);
    showToast(getLang() === 'de' ? 'Fehler beim Duplizieren' : 'Error duplicating deck', 'error');
  }
}

// Ensure inline onclick handlers can resolve functions consistently
window.toggleDeckCollapse = toggleDeckCollapse;
window.createDeckFolder = createDeckFolder;
window.deleteDeckFolder = deleteDeckFolder;
window.moveDeckToFolder = moveDeckToFolder;
window.renderFolderNav = renderFolderNav;
window.filterDecksByFolder = filterDecksByFolder;
window.renderFolderSummary = renderFolderSummary;
window.duplicateDeck = duplicateDeck;
window.openCompareSavedDeck = openCompareSavedDeck;
window.showDeckComparison = showDeckComparison;
window.addCompareNewCardsToProxy = addCompareNewCardsToProxy;
window.filterMyDecks = filterMyDecks;
window.saveCurrentDeckToProfile = saveCurrentDeckToProfile;

// ============================================================
// Saved-deck → Proxy Printer (full deck OR missing-only)
// ============================================================
//
// Two flows from the My Decks action row:
//   printSavedDeckProxies(idx)        — every card in the deck, full count
//   printSavedDeckMissingProxies(idx) — only the (deck count - owned count)
//                                       delta per print, so the user prints
//                                       exactly the cards they still need.
//
// Both share the same plumbing: walk deck.cards, parse the
// "CardName (SET NUMBER)" deckKey, push into window.proxyQueue via
// addCardToProxyInternal (so we can suppress the per-card toast and
// only render once at the end), then jump to the Proxy Printer tab.
//
// "Missing" math uses the user's collection counts keyed by
// "name|set|number" — exact print, same convention as the Wishlist /
// Collection toggles. If the user owns more copies of any OTHER print
// of the card, those don't count here — printing for that specific
// printed slot.
function _gatherDeckCardsForProxy(deck, missingOnly) {
    if (!deck || !deck.cards) return [];
    const counts = (window.userCollectionCounts instanceof Map)
        ? window.userCollectionCounts
        : new Map();
    const items = [];
    for (const [deckKey, deckCount] of Object.entries(deck.cards)) {
        const need = parseInt(deckCount || 0, 10);
        if (need <= 0) continue;
        // Parse "Card Name (SET NUMBER)" — same format used by every
        // other deck consumer. Falls back to bare-name when the deck
        // was saved before exact-print tracking landed.
        const m = deckKey.match(/^(.+?)\s+\(([A-Z0-9-]+)\s+([A-Z0-9-]+)\)$/i);
        let name = deckKey, setCode = '', number = '';
        if (m) { name = m[1]; setCode = m[2]; number = m[3]; }

        let copies = need;
        if (missingOnly) {
            const owned = counts.get(`${name}|${setCode}|${number}`) || 0;
            copies = Math.max(0, need - owned);
        }
        if (copies > 0) items.push({ name, setCode, number, copies });
    }
    return items;
}

function printSavedDeckProxies(deckIndex) {
    const deck = (window.userDecks || [])[deckIndex];
    if (!deck) return;
    _printSavedDeckHelper(deck, /*missingOnly*/ false);
}

function printSavedDeckMissingProxies(deckIndex) {
    const deck = (window.userDecks || [])[deckIndex];
    if (!deck) return;
    _printSavedDeckHelper(deck, /*missingOnly*/ true);
}

function _printSavedDeckHelper(deck, missingOnly) {
    const items = _gatherDeckCardsForProxy(deck, missingOnly);
    const totalCopies = items.reduce((s, it) => s + it.copies, 0);

    // Empty-state messages — distinguish "deck is empty" from
    // "deck is fully owned, nothing missing to print".
    if (totalCopies <= 0) {
        if (typeof showToast === 'function') {
            const isDe = (typeof getLang === 'function' && getLang() === 'de');
            const msg = missingOnly
                ? (isDe ? 'Du besitzt bereits alle Karten dieses Decks 🎉' : 'You already own every card in this deck 🎉')
                : (isDe ? 'Dieses Deck enthält keine Karten zum Drucken.' : 'This deck has no cards to print.');
            showToast(msg, missingOnly ? 'success' : 'warning');
        }
        return;
    }

    // Push everything in one batch — suppressRender / suppressToast
    // on each call means we render exactly once at the end.
    if (typeof addCardToProxyInternal !== 'function') {
        console.error('[My Decks] Proxy queue helper not loaded yet');
        return;
    }
    items.forEach(it => {
        addCardToProxyInternal(it.name, it.setCode, it.number, it.copies, {
            suppressToast: true, suppressRender: true
        });
    });
    if (typeof renderProxyQueue === 'function') renderProxyQueue();

    if (typeof showToast === 'function') {
        const isDe = (typeof getLang === 'function' && getLang() === 'de');
        const cardWord = isDe ? 'Karten' : 'cards';
        const prefix = missingOnly
            ? (isDe ? 'Fehlende' : 'Missing')
            : (isDe ? 'Alle' : 'All');
        showToast(`${prefix} ${totalCopies} ${cardWord} → Proxy Printer`, 'success');
    }

    // Jump to the Proxy Printer tab so the user sees the queue.
    if (typeof switchTabAndUpdateMenu === 'function') {
        switchTabAndUpdateMenu('proxy');
    } else if (typeof switchTab === 'function') {
        switchTab('proxy');
    }
}

/* FE-82 (Hausi 08.12.2026): „aus der Ordner-Zusammenfassung alle Karten
   in Proxy schieben … je Karte die maximal genutzte Menge, nicht 8 Teal
   Ogerpon, sondern nur 4". Je Karte (Spielidentitaet = Name, wie die
   Ordner-Analyse zaehlt) die hoechste Anzahl in EINER Deck-Version. Der Druck
   kommt aus der Version mit dieser Anzahl (dort der haeufigste Druck);
   Basis-Energie immer SVE 17–24 (Festlegung, FE-81). */
const _ORDNER_SVE_BASIS = { grass: '17', fire: '18', water: '19', lightning: '20', psychic: '21', fighting: '22', darkness: '23', metal: '24' };
function _gatherFolderCardsForProxy(folderDecks) {
    const jeKarte = new Map();  // normName -> { max, name, setCode, number }
    (folderDecks || []).forEach(deck => {
        if (!deck || !deck.cards) return;
        const imDeck = new Map();  // normName -> { summe, drucke: Map(key -> {name,setCode,number,n}) }
        for (const [deckKey, deckCount] of Object.entries(deck.cards)) {
            const n = parseInt(deckCount || 0, 10);
            if (!(n > 0)) continue;
            const m = String(deckKey).trim().match(/^(.+?)\s+\(([^\s()]+)\s+([^)]+)\)$/i);
            let name = String(deckKey).trim(), setCode = '', number = '';
            if (m) { name = m[1].trim(); setCode = m[2].toUpperCase(); number = m[3].toUpperCase(); }
            const norm = name.toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
            if (!imDeck.has(norm)) imDeck.set(norm, { summe: 0, drucke: new Map() });
            const e = imDeck.get(norm);
            e.summe += n;
            const dk = setCode + ' ' + number;
            const d = e.drucke.get(dk) || { name, setCode, number, n: 0 };
            d.n += n;
            e.drucke.set(dk, d);
        }
        imDeck.forEach((e, norm) => {
            const bisher = jeKarte.get(norm);
            if (bisher && bisher.max >= e.summe) return;
            const druck = Array.from(e.drucke.values()).sort((a, b) => b.n - a.n)[0];
            jeKarte.set(norm, { max: e.summe, name: druck.name, setCode: druck.setCode, number: druck.number });
        });
    });
    const items = [];
    jeKarte.forEach(k => {
        let { name, setCode, number } = k;
        const be = String(name).match(/^(?:basic\s+)?(grass|fire|water|lightning|psychic|fighting|darkness|metal)\s+energy$/i);
        if (be) {
            const typ = be[1].toLowerCase();
            name = typ.charAt(0).toUpperCase() + typ.slice(1) + ' Energy';
            setCode = 'SVE'; number = _ORDNER_SVE_BASIS[typ];
        }
        items.push({ name, setCode, number, copies: k.max });
    });
    return items;
}

function printFolderProxies(folder) {
    const folderDecks = (window.userDecks || []).filter(d => d.folder === folder);
    const items = _gatherFolderCardsForProxy(folderDecks);
    const cards = {};
    items.forEach(it => {
        const key = (it.setCode && it.number) ? `${it.name} (${it.setCode} ${it.number})` : it.name;
        cards[key] = (cards[key] || 0) + it.copies;
    });
    _printSavedDeckHelper({ cards }, /*missingOnly*/ false);
}
window.printFolderProxies = printFolderProxies;

window.printSavedDeckProxies = printSavedDeckProxies;
window.printSavedDeckMissingProxies = printSavedDeckMissingProxies;

// ============================================================
// DEX TCG CSV COLLECTION IMPORT
// ============================================================

function dexImportOpenFilePicker() {
    const user = typeof auth !== 'undefined' ? auth.currentUser : null;
    if (!user) { showNotification(getLang()==='de' ? 'Bitte zuerst einloggen' : 'Please log in first', 'error'); return; }
    document.getElementById('dexImportFileInput').click();
}

function dexImportHandleFile(input) {
    const file = input.files[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = e => dexImportParseCSV(e.target.result);
    reader.readAsText(file, 'UTF-8');
    input.value = ''; // reset so same file can be re-selected
}

function dexImportParseCSV(csvText) {
    let rows;
    // Remove UTF-8 BOM if present
    if (csvText.charCodeAt(0) === 0xFEFF) csvText = csvText.slice(1);

    if (window.Papa) {
        // transformHeader normalizes all header names to lowercase+trimmed
        // so we can reliably detect columns regardless of Dex's casing
        const result = Papa.parse(csvText, {
            header: true,
            skipEmptyLines: true,
        delimitersToGuess: [',', ';', '\t', '|'],
            transformHeader: h => h.toLowerCase().trim()
        });
        rows = result.data;
    } else {
        const lines = csvText.split(/\r?\n/).filter(l => l.trim());
        if (lines.length < 2) { showNotification(getLang()==='de' ? 'CSV ist leer oder ungültig' : 'CSV is empty or invalid', 'error'); return; }
        const delimiter = (lines[0].split(';').length > lines[0].split(',').length) ? ';' : ',';
        function splitCSVLine(line) {
            const result = [];
            let field = '', inQuote = false;
            for (let i = 0; i < line.length; i++) {
                const ch = line[i];
                if (ch === '"') { inQuote = !inQuote; }
            else if (ch === delimiter && !inQuote) { result.push(field.trim()); field = ''; }
                else { field += ch; }
            }
            result.push(field.trim());
            return result;
        }
        // headers already lowercase via this path
        const headers = splitCSVLine(lines[0]).map(h => h.toLowerCase().trim());
        rows = lines.slice(1).map(line => {
            const cells = splitCSVLine(line);
            const obj = {};
            headers.forEach((h, i) => obj[h] = (cells[i] || '').trim());
            return obj;
        });
    }

    if (!rows || rows.length === 0) { showNotification(getLang()==='de' ? 'CSV enthält keine Daten' : 'CSV contains no data', 'error'); return; }

    // At this point all row keys are lowercase (PapaParse: transformHeader; manual: map toLowerCase)
    const sampleRow = rows[0];
    const keys = Object.keys(sampleRow); // already lowercase

    const dbMap = window.cardsBySetNumberMap || {};
    const dbIndex = window.cardIndexBySetNumber instanceof Map ? window.cardIndexBySetNumber : null;
    const hasDbIndex = (dbIndex && dbIndex.size > 0) || Object.keys(dbMap).length > 0;
    if (!hasDbIndex && (!Array.isArray(window.allCardsDatabase) || window.allCardsDatabase.length === 0)) {
      showNotification(getLang()==='de' ? 'Kartendatenbank lädt noch. Bitte kurz warten und den Dex-Import erneut öffnen.' : 'Card database is still loading. Please wait and reopen the Dex import.', 'warning');
      return;
    }

    // Auto-detect relevant column names — covers Dex TCG and other common export formats
    const nameKey = keys.find(k => k === 'name' || k === 'card name' || k === 'card_name' || k === 'cardname') || 'name';
    const setKey  = keys.find(k => k === 'set code' || k === 'set_code' || k === 'setcode' || k === 'set' || k === 'expansion') || 'set';
    const numKey  = keys.find(k => k === 'number' || k === 'card number' || k === 'card_number' || k === 'collector_number' || k === 'collector number' || k === '#') || 'number';
    const qtyKey  = keys.find(k =>
      k === 'qty' || k === 'quantity' || k === 'count' || k === 'owned' ||
      k === 'anzahl' || k === 'menge' || k === 'stueck' || k === 'stück' ||
      k.includes('owned')
    ) || 'qty';
    // Dex TCG CSV has an 'id' column like "sv3-27" that encodes set+number
    const idKey = keys.find(k => k === 'id' || k === 'card id' || k === 'card_id' || k === 'cardid') || null;

    // ── Dex set-name → internal (Limitless) set code ──────────────────────────
    // Full set names from Cardmarket/Dex CSV mapped to the codes used in the DB.
    // Source: data/pokemon_sets_mapping.csv.
    function normDexSetName(s) {
      return String(s || '').toLowerCase()
        .replace(/[éèê]/g, 'e').replace(/[^a-z0-9]/g, '');
    }
    const DEX_SET_NAME_MAP = {
      // Scarlet & Violet era
      'scarletviolet': 'SVI', 'scarletvioletenergy': 'SVE', 'scarletvioletpromos': 'SVP',
      'obsidianflames': 'OBF',
      'paldeaevolved': 'PAL', 'palaeevolved': 'PAL', 'paldaevolved': 'PAL', // all spelling variants
      'pokemon151': 'MEW', '151': 'MEW',
      'paradoxrift': 'PAR', 'paldeanfates': 'PAF',
      'temporalforces': 'TEF', 'twilightmasquerade': 'TWM', 'shroudedfable': 'SFA',
      'stellarcrown': 'SCR', 'surgingsparks': 'SSP', 'prismaticevolutions': 'PRE',
      'crownzenith': 'CRZ', 'crownzenithgalariangallery': 'CRZ',
      'journeytogether': 'JTG', 'destinedrivals': 'DRI',
      'blackbolt': 'BLK', 'whiteflare': 'WHT',
      'ascendedheroes': 'ASC',
      // Mega Evolution sets
      'phantasmalflames': 'PFL', 'megaevolution': 'MEG',
      'megaevolutionenergy': 'MEE', 'megapromos': 'MEP',
      // Sword & Shield era
      'swordshield': 'SSH', 'swordshieldpromos': 'SP',
      'brilliantstars': 'BRS',
      'astralradiance': 'ASR', 'astralradiancetrainergallery': 'ASR',
      'pokemongo': 'PGO',
      'lostorigin': 'LOR', 'lostorigintrainergallery': 'LOR',
      'silvertempest': 'SIR', 'silvertempesttrainergallery': 'SIR',
      'celebrations': 'CEL', 'celebrationsclassiccollection': 'CEL',
      'fusionstrike': 'FST', 'celebrations': 'CEL',
      'evolvingskies': 'EVS', 'chillingreign': 'CRE',
      'battlestyles': 'BST', 'shiningfates': 'SHF',
      'vividvoltage': 'VIV', 'championspath': 'CPA',
      'darknessablaze': 'DAA', 'rebelclash': 'RCL',
      'cosmiceclipse': 'CEC', 'hiddenfates': 'HIF',
      'unifiedminds': 'UNM', 'unbrokenbonds': 'UNB',
      'detectivepikachu': 'DET', 'teamup': 'TEU',
      'lostthunder': 'LOT', 'dragonmajesty': 'DRM',
      // Sun & Moon era
      'sunmoon': 'SUM', 'sunmoonpromos': 'SMP',
      'celestialstorm': 'CES', 'forbiddenlight': 'FLI',
      'ultraprism': 'UPR', 'crimsoninvasion': 'CIN',
      'shininglegends': 'SLG', 'burningshadows': 'BUS',
      'guardiansrising': 'GRI',
      // XY era
      'evolutions': 'EVO', 'steamsiege': 'STS', 'fatescollide': 'FCO',
      'generations': 'GEN', 'breakpoint': 'BKP', 'breakthrough': 'BKT',
      'ancientorigins': 'AOR', 'roaringskies': 'ROS', 'doublecrisis': 'DCR',
      'primalclash': 'PRC', 'phantomforces': 'PHF', 'furiousfists': 'FFI',
      'flashfire': 'FLF', 'xy': 'XY', 'kalosstarterset': 'KSS',
      'xypromos': 'XYP', 'legendarytreasures': 'LTR',
      // BW era
      'plasmablast': 'PLB', 'plasmafreeze': 'PLF', 'plasmastorm': 'PLS',
      'boundariescrossed': 'BCR', 'dragonvault': 'DRV', 'dragonsexalted': 'DRX',
      'darkexplorers': 'DEX', 'nextdestinies': 'NXD', 'noblevictories': 'NVI',
      'emergingpowers': 'EPO', 'blackwhite': 'BLW', 'blackwhitepromos': 'BWP',
      // HGSS era
      'calloflegends': 'CL', 'undaunted': 'UD', 'unleashed': 'UL',
      'heartgoldsoulsilver': 'HS', 'heartgoldsoulsilverpromospromos': 'HSP',
      'heartgoldsoulsilverpromos': 'HSP',
      // Platinum era
      'pokemonrumble': 'RM', 'arceus': 'AR', 'supremevictors': 'SV',
      'risingrivals': 'RR', 'popseries9': 'P9', 'platinum': 'PL',
    };

    function parseSetNumberToken(value) {
      const raw = String(value || '').trim();
      if (!raw) return null;
      const cleaned = raw.split('?')[0].split('#')[0].trim();
      const match = cleaned.match(/(?:^|[^A-Z0-9])([a-z0-9]{2,})\s*[-_/ ]\s*([a-z0-9]+)(?:$|[^A-Z0-9])/i);
      if (!match) return null;
      return { set: normalizeSetCode(match[1]), number: normalizeCardNumber(match[2]) };
    }

    function parseQtyValue(value) {
      const s = String(value || '').trim();
      const m = s.match(/\d+/);
      if (!m) return 0;
      const n = parseInt(m[0], 10);
      return isNaN(n) ? 0 : Math.max(0, n);
    }

    function normalizeSetCode(v) {
      return String(v || '').trim().toUpperCase().replace(/[^A-Z0-9]/g, '');
    }

    function normalizeCardNumber(v) {
      const raw = String(v || '').trim();
      if (!raw) return '';
      const noFragment = raw.split('?')[0].split('#')[0].trim();
      if (!noFragment) return '';
      const cleaned = noFragment.replace(/[^0-9A-Za-z\-\/]/g, '');
      if (!cleaned) return '';
      if (/^\d+$/.test(cleaned)) {
        return cleaned.replace(/^0+/, '') || '0';
      }
      return cleaned.toUpperCase();
    }

    const matched = [], unmatched = [];

    function matchCardBySetNumber(rawSet, rawNum) {
      const setCode = normalizeSetCode(rawSet);
      const cardNumber = normalizeCardNumber(rawNum);
      if (!setCode || !cardNumber) return null;

      if (dbIndex && dbIndex.size > 0) {
        const exact = dbIndex.get(`${setCode}-${cardNumber}`);
        if (exact) return exact;

        const normalizedNumber = /^\d+$/.test(cardNumber) ? (cardNumber.replace(/^0+/, '') || '0') : cardNumber;
        const normalized = dbIndex.get(`${setCode}-${normalizedNumber}`);
        if (normalized) return normalized;

        const padded = dbIndex.get(`${setCode}-${normalizedNumber.padStart(3, '0')}`);
        if (padded) return padded;
      }

      return dbMap[`${setCode}-${cardNumber}`]
        || dbMap[`${setCode}-${String(cardNumber).padStart(3, '0')}`]
        || dbMap[`${setCode}-${String(parseInt(cardNumber, 10) || cardNumber)}`]
        || null;
    }

    function findRowCardMatch(row, rawSet, rawNum) {
      const candidates = [];
      const seen = new Set();

      function addCandidate(setCode, cardNumber) {
        const normalizedSet = normalizeSetCode(setCode);
        const normalizedNumber = normalizeCardNumber(cardNumber);
        if (!normalizedSet || !normalizedNumber) return;
        const key = `${normalizedSet}-${normalizedNumber}`;
        if (seen.has(key)) return;
        seen.add(key);
        candidates.push({ set: normalizedSet, number: normalizedNumber });
      }

      addCandidate(rawSet, rawNum);

      Object.values(row || {}).forEach(value => {
        const parsed = parseSetNumberToken(value);
        if (parsed) addCandidate(parsed.set, parsed.number);
      });

      for (const candidate of candidates) {
        const card = matchCardBySetNumber(candidate.set, candidate.number);
        if (card) return { card, set: candidate.set, number: candidate.number };
      }

      return {
        card: null,
        set: normalizeSetCode(rawSet),
        number: normalizeCardNumber(rawNum)
      };
    }

    rows.forEach(row => {
        const rawName = (row[nameKey] || '').trim();
        let rawSet  = normalizeSetCode(row[setKey]);
        let rawNum  = normalizeCardNumber(row[numKey]);
        const qty   = parseQtyValue(row[qtyKey]);

        // Skip cards the user owns 0 of (Dex exports all variants, owned or not)
        if (qty === 0) return;

        // ── Dex TCG format: 'set' = full name (e.g. "Obsidian Flames"), 'id' = "sv3-27" ──
        // Resolve the full set name to the internal set code, and pull the card
        // number from the 'id' field, so "Obsidian Flames" + "sv3-27" → OBF-27.
        const rawIdCell = idKey ? (row[idKey] || '').trim() : '';
        const dexSetKey = normDexSetName(row[setKey] || '');
        const resolvedCode = dexSetKey ? (DEX_SET_NAME_MAP[dexSetKey] || null) : null;
        if (resolvedCode) {
            // Extract trailing number/alphanumeric from id field: "sv3-27" → "27"
            const idNumMatch = rawIdCell.match(/-([A-Za-z0-9]+)$/);
            const numberFromId = idNumMatch ? normalizeCardNumber(idNumMatch[1]) : rawNum;
            if (numberFromId) {
                rawSet = resolvedCode;
                rawNum = numberFromId;
            }
        }

        const rowMatch = findRowCardMatch(row, rawSet, rawNum);
        rawSet = rowMatch.set;
        rawNum = rowMatch.number;
        let card = rowMatch.card;

        // Fallback by name ONLY when we have NO set AND NO number info at all.
        // Never fall back to name-only if we have any identifying set/number info
        // (even if it didn't resolve), to prevent wrong cards from accumulating qty.
        if (!card && !rawSet && !rawNum && rawName) {
            if (window.cardIndexMap) {
                card = window.cardIndexMap.get(rawName) || window.cardIndexMap.get(rawName.toLowerCase());
            }
            if (!card && window.allCardsDatabase) {
                const lower = rawName.toLowerCase();
                card = window.allCardsDatabase.find(c => c.name && c.name.toLowerCase() === lower);
            }
        }

        if (card) {
            const cardId = `${card.name}|${card.set}|${card.number}`;
            matched.push({ cardId, qty, card, rawName, rawSet, rawNum });
        } else {
            unmatched.push({ rawName, rawSet, rawNum, qty });
        }
    });

      // Fallback for Dex exports that come without stable headers:
      // parse as plain rows and extract set-number token + integer quantity directly.
      if (matched.length === 0) {
        let plainRows = [];
        if (window.Papa) {
          const plainResult = Papa.parse(csvText, {
            header: false,
            skipEmptyLines: true,
            delimitersToGuess: [',', ';', '\t', '|']
          });
          plainRows = plainResult.data || [];
        } else {
          const lines = csvText.split(/\r?\n/).filter(l => l.trim());
          const delimiter = (lines[0] && lines[0].split(';').length > (lines[0].split(',').length)) ? ';' : ',';
          plainRows = lines.map(line => {
            const cells = [];
            let field = '', inQuote = false;
            for (let i = 0; i < line.length; i++) {
              const ch = line[i];
              if (ch === '"') inQuote = !inQuote;
              else if (ch === delimiter && !inQuote) { cells.push(field.trim()); field = ''; }
              else field += ch;
            }
            cells.push(field.trim());
            return cells;
          });
        }

        plainRows.forEach(rowArr => {
          if (!Array.isArray(rowArr) || rowArr.length === 0) return;
          const cells = rowArr.map(v => String(v || '').trim());

          let rawSet = '';
          let rawNum = '';
          let tokenIndex = -1;
          for (let i = 0; i < cells.length; i++) {
            const parsed = parseSetNumberToken(cells[i]);
            if (parsed) {
              rawSet = parsed.set;
              rawNum = parsed.number;
              tokenIndex = i;
              break;
            }
          }
          if (!rawSet || !rawNum) return;

          // Quantity: prefer pure integer cell close to the right side.
          let qty = 1;
          for (let i = cells.length - 1; i >= 0; i--) {
            if (/^\d+$/.test(cells[i])) {
              qty = Math.max(1, parseInt(cells[i], 10));
              break;
            }
          }

          const rawName = (tokenIndex >= 0 && cells[tokenIndex + 1]) ? cells[tokenIndex + 1] : '';
          const card = matchCardBySetNumber(rawSet, rawNum);

          if (card) {
            const cardId = `${card.name}|${card.set}|${card.number}`;
            matched.push({ cardId, qty, card, rawName, rawSet, rawNum });
          } else {
            unmatched.push({ rawName, rawSet, rawNum, qty });
          }
        });
      }

    const matchedMap = new Map();
    matched.forEach(entry => {
      const existing = matchedMap.get(entry.cardId);
      if (existing) {
        existing.qty += entry.qty;
      } else {
        matchedMap.set(entry.cardId, { ...entry });
      }
    });

    const unmatchedMap = new Map();
    unmatched.forEach(entry => {
      const key = `${entry.rawName || ''}|${entry.rawSet || ''}|${entry.rawNum || ''}`;
      const existing = unmatchedMap.get(key);
      if (existing) {
        existing.qty += entry.qty;
      } else {
        unmatchedMap.set(key, { ...entry });
      }
    });

    dexImportShowPreview([...matchedMap.values()], [...unmatchedMap.values()]);
}

function dexImportShowPreview(matched, unmatched) {
    const existing = document.getElementById('dexImportModal');
    if (existing) existing.remove();

    if (matched.length === 0 && unmatched.length === 0) {
        showNotification(getLang()==='de' ? 'CSV enthält keine lesbaren Einträge' : 'CSV contains no readable entries', 'error');
        return;
    }

    const modal = document.createElement('div');
    modal.id = 'dexImportModal';
    modal.style.cssText = 'position:fixed;inset:0;background:rgba(0,0,0,0.72);z-index:99999;display:flex;align-items:center;justify-content:center;padding:20px;';

    const totalQty = matched.reduce((s, m) => s + m.qty, 0);
    const unmatchedBlock = unmatched.length > 0 ? `
        <details style="margin-bottom:12px;">
            <summary style="cursor:pointer;color:#856404;font-weight:600;padding:4px 0;">${unmatched.length} ${getLang()==='de' ? 'nicht gefundene Karten (anzeigen)' : 'unmatched cards (show)'}</summary>
            <ul style="font-size:11px;color: var(--ink-2);max-height:130px;overflow-y:auto;margin-top:8px;padding-left:18px;">
                ${unmatched.map(u => `<li>${escapeHtml(u.rawName || '?')} (${escapeHtml(u.rawSet)} ${escapeHtml(u.rawNum)}) — ${u.qty}x</li>`).join('')}
            </ul>
        </details>` : '';

    const tableBlock = matched.length > 0 ? `
        <div style="max-height:220px;overflow-y:auto;border:1px solid var(--line);border-radius:8px;margin-bottom:14px;font-size:12px;">
            <table style="width:100%;border-collapse:collapse;">
                <thead><tr style="background:var(--solid-info);color:#fff;position:sticky;top:0;">
                    <th style="padding:7px 10px;text-align:left;">${getLang()==='de' ? 'Karte' : 'Card'}</th>
                    <th style="padding:7px 6px;text-align:center;">Set</th>
                    <th style="padding:7px 6px;text-align:center;">${getLang()==='de' ? 'Nr.' : 'No.'}</th>
                    <th style="padding:7px 6px;text-align:center;">${getLang()==='de' ? 'Anzahl' : 'Qty'}</th>
                </tr></thead>
                <tbody>
                    ${matched.map((m, i) => `<tr style="background:${i % 2 ? '#f7f7f7' : '#fff'};">
                        <td style="padding:5px 10px;">${escapeHtml(m.card.name)}</td>
                        <td style="padding:5px 6px;text-align:center;">${escapeHtml(m.card.set)}</td>
                        <td style="padding:5px 6px;text-align:center;">${escapeHtml(m.card.number)}</td>
                        <td style="padding:5px 6px;text-align:center;font-weight:700;color:var(--tint-ok-ink);">${m.qty}×</td>
                    </tr>`).join('')}
                </tbody>
            </table>
        </div>
        <div style="display:flex;gap:10px;margin-bottom:12px;flex-wrap:wrap;">
            <button onclick="dexImportExecute('merge')"
                    style="flex:1;min-width:160px;background:linear-gradient(135deg,var(--solid-ok),#1e8449);color:#fff;border:none;border-radius:8px;padding:12px 8px;font-size:13px;font-weight:700;cursor:pointer;line-height:1.4;">
              ${getLang()==='de' ? 'Abgleichen (Merge)' : 'Merge'}<br><small style="font-weight:400;opacity:.85;">${getLang()==='de' ? 'Importierte Mengen ersetzen, andere Karten bleiben' : 'Imported quantities replace existing, other cards remain'}</small>
            </button>
            <button onclick="dexImportExecute('replace')"
                    style="flex:1;min-width:160px;background:linear-gradient(135deg,var(--solid-bad),#c0392b);color:#fff;border:none;border-radius:8px;padding:12px 8px;font-size:13px;font-weight:700;cursor:pointer;line-height:1.4;">
                ${getLang()==='de' ? 'Ersetzen (Replace)' : 'Replace'}<br><small style="font-weight:400;opacity:.85;">${getLang()==='de' ? 'Kollektion komplett ersetzen' : 'Completely replace collection'}</small>
            </button>
        </div>` : `<p style="color: var(--ink-3);text-align:center;">${getLang()==='de' ? 'Keine Karten in der Datenbank gefunden.' : 'No cards found in the database.'}</p>`;

    modal.innerHTML = `
        <div style="background: var(--surface-1);border-radius:14px;max-width:660px;width:100%;max-height:90vh;overflow-y:auto;padding:28px;box-shadow:0 20px 60px rgba(0,0,0,0.4);">
            <h2 style="margin-top:0;color:#667eea;margin-bottom:18px;">${getLang()==='de' ? 'Dex Import Vorschau' : 'Dex Import Preview'}</h2>
            <div style="display:flex;gap:12px;margin-bottom:18px;flex-wrap:wrap;">
                <div style="background:#d4edda;border-radius:8px;padding:10px 16px;flex:1;text-align:center;min-width:100px;">
                    <div style="font-size:1.6em;font-weight:900;color:#155724;">${matched.length}</div>
                    <div style="font-size:12px;color:#155724;">${getLang()==='de' ? 'Karten erkannt' : 'Cards recognized'}</div>
                </div>
                <div style="background:#d4edda;border-radius:8px;padding:10px 16px;flex:1;text-align:center;min-width:100px;">
                    <div style="font-size:1.6em;font-weight:900;color:#155724;">${totalQty}</div>
                    <div style="font-size:12px;color:#155724;">${getLang()==='de' ? 'Exemplare gesamt' : 'Total copies'}</div>
                </div>
                ${unmatched.length > 0 ? `<div style="background:#fff3cd;border-radius:8px;padding:10px 16px;flex:1;text-align:center;min-width:100px;">
                    <div style="font-size:1.6em;font-weight:900;color:#856404;">${unmatched.length}</div>
                    <div style="font-size:12px;color:#856404;">${getLang()==='de' ? 'Nicht gefunden' : 'Not found'}</div>
                </div>` : ''}
            </div>
            ${tableBlock}
            ${unmatchedBlock}
            <button onclick="document.getElementById('dexImportModal').remove()"
                    style="width:100%;background: var(--surface-2);border:none;border-radius:8px;padding:10px;cursor:pointer;font-size:13px;color: var(--ink-2);margin-top:4px;">
                ${getLang()==='de' ? '✕ Abbrechen' : '✕ Cancel'}
            </button>
        </div>`;

    modal._matchedData = matched;
    document.body.appendChild(modal);
}

async function dexImportExecute(mode) {
    const modal = document.getElementById('dexImportModal');
    if (!modal || !modal._matchedData) return;
    const matched = modal._matchedData;
    const user = typeof auth !== 'undefined' ? auth.currentUser : null;
    if (!user) { showNotification(getLang()==='de' ? 'Bitte zuerst einloggen' : 'Please log in first', 'error'); return; }

    const de = getLang() === 'de';

    // Schreibt die VOLLE Sammlung (update(), kein merge). Solange die
    // Nutzerdaten noch nicht aus Firestore geladen sind, ist window.userCollection
    // leer — dann würde selbst "Abgleichen" die echte Sammlung serverseitig durch
    // die Importdatei ersetzen. Passiert bei langsamer Verbindung, nach einem
    // Ladefehler oder wenn direkt nach dem Öffnen importiert wird.
    // wishlist-bot-import.js:430 macht diese Prüfung bereits vor.
    if (window.userDataLoaded !== true) {
        showNotification(de
            ? 'Deine Sammlung wird noch geladen — bitte einen Moment warten und erneut importieren.'
            : 'Your collection is still loading — please wait a moment and import again.', 'error');
        return;
    }

    // "Ersetzen" löscht alles, was nicht in der Datei steht. clearCollection()
    // fragt für denselben Effekt nach; dieser Knopf tat es nicht, und beide
    // stehen im selben Dialog nebeneinander.
    if (mode === 'replace') {
        const vorher = (window.userCollection && window.userCollection.size) || 0;
        const nachher = matched.length;
        const frage = de
            ? `Sammlung komplett ersetzen?\n\n${vorher} Karten in deiner Sammlung werden gelöscht.\n${nachher} Karten kommen aus der Datei.\n\nDas lässt sich nicht rückgängig machen.`
            : `Replace the entire collection?\n\n${vorher} cards in your collection will be deleted.\n${nachher} cards come from the file.\n\nThis cannot be undone.`;
        if (!(await (window.zeigeBestaetigung ? window.zeigeBestaetigung({ text: frage, gefaehrlich: true }) : confirm(frage)))) return;
    }

    modal.remove();
    showNotification(de ? 'Importiere Kollektion…' : 'Importing collection…', 'info');

    try {
        // Build the new in-memory state
        const newCollection = mode === 'replace' ? new Set() : new Set(window.userCollection || []);
        const newCounts     = mode === 'replace' ? new Map() : new Map(window.userCollectionCounts || []);

        matched.forEach(({ cardId, qty }) => {
          newCollection.add(cardId);
          // Merge behaves as a sync for imported entries: keep other cards,
          // but set imported card quantities to the imported value.
          newCounts.set(cardId, qty);
        });

        // Persist the full collectionCounts map so reload keeps exact imported quantities.
        const countsObj = {};
        newCounts.forEach((value, key) => {
          if (Number.isFinite(value) && value > 0) countsObj[key] = value;
        });

        const updateData = {
          collection: [...newCollection],
          collectionCounts: countsObj
        };

        // update(), not set({merge:true}): countsObj is the FULL intended state.
        // A deep merge would keep every pre-existing count on the server, so an
        // import in "replace" mode left the old cards behind as phantom
        // ownership (inflating the binder's "you already own this").
        await updateUserDoc(updateData);

        window.userCollection      = newCollection;
        window.userCollectionCounts = newCounts;

        updateCollectionUI();
        const totalQty = matched.reduce((s, m) => s + m.qty, 0);
        showNotification(getLang()==='de' ? `${matched.length} Karten (${totalQty} Exemplare) importiert!` : `${matched.length} cards (${totalQty} copies) imported!`, 'success');
    } catch (err) {
        console.error('Dex import error:', err);
        showNotification((getLang()==='de' ? 'Fehler beim Import: ' : 'Import error: ') + err.message, 'error');
    }
}

window.dexImportOpenFilePicker = dexImportOpenFilePicker;
window.dexImportHandleFile     = dexImportHandleFile;
window.dexImportExecute        = dexImportExecute;
window.setCollectionSort       = setCollectionSort;
window.setCollectionFilter     = setCollectionFilter;
window.clearCollection         = clearCollection;
window.clearWishlist           = clearWishlist;

// ── Wishlist Heart Badge (universal) ─────────────────────
/**
 * Returns the HTML for a small wishlist heart badge.
 * Place inside a position:relative container.
 */
function getWishlistBadgeHtml(cardName, setCode, setNumber) {
    const cardId = `${cardName}|${setCode}|${setNumber}`;
    const isW = window.userWishlist && window.userWishlist.has(cardId);
    return `<button class="wishlist-heart-badge${isW ? ' wishlisted' : ''}" data-card-id="${cardId.replace(/"/g, '&quot;')}" onclick="event.stopPropagation(); toggleWishlistBadge(this)" title="${isW ? t('wishBadge.remove') : t('wishBadge.add')}">` +
        (isW ? '&#9829;' : '&#9825;') + '</button>';
}

function toggleWishlistBadge(btn) {
    const cardId = btn.getAttribute('data-card-id');
    if (!cardId) return;
    toggleWishlist(cardId).then(() => {
        // Update ALL badges for this cardId on the page
        document.querySelectorAll(`.wishlist-heart-badge[data-card-id="${CSS.escape(cardId)}"]`).forEach(b => {
            const isW = window.userWishlist && window.userWishlist.has(cardId);
            b.classList.toggle('wishlisted', isW);
            b.innerHTML = isW ? '&#9829;' : '&#9825;';
            b.title = isW ? t('wishBadge.remove') : t('wishBadge.add');
        });
    });
}

window.getWishlistBadgeHtml = getWishlistBadgeHtml;
window.toggleWishlistBadge  = toggleWishlistBadge;

// ══════════════════════════════════════════════════════════
// ██  TRADE LIST  ██  (1:1 clone of Wishlist)
// ══════════════════════════════════════════════════════════

// Add card to tradelist with a specific count
async function addToTradelistWithCount(cardId, count) {
  const user = auth.currentUser;
  if (!requireSignIn()) return;
  const qty = Math.max(1, Math.min(count, SAMMLUNG_MAX));
  try {
    // ONE call, not two. Split into two updates this was non-atomic: a
    // rejection on the second left the card in `tradelist` with no count,
    // and the loader backfills a missing count as 1 — the user's 3x
    // silently became 1x. update() takes the array field and the FieldPath
    // in the same varargs call, exactly as the collection path does.
    await db.collection('users').doc(user.uid).update(
      'tradelist', firebase.firestore.FieldValue.arrayUnion(cardId),
      countFieldRef('tradelistCounts', cardId), qty
    );
    if (!window.userTradelist) window.userTradelist = new Set();
    window.userTradelist.add(cardId);
    if (!window.userTradelistCounts) window.userTradelistCounts = new Map();
    window.userTradelistCounts.set(cardId, qty);
    showNotification(fcText('notif.tradelistAdded', 'Added to trade list ({n}x)').replace('{n}', qty), 'success');
    updateTradelistUI();
    if (typeof renderCardDatabase === 'function' && window.filteredCardsData)
      renderCardDatabase(window.filteredCardsData, { scrollToTop: false, tradelistUpdate: true });
  } catch (error) {
    console.error('Error adding to tradelist:', error);
    showNotification(fcText('notif.tradelistError', 'Error updating trade list'), 'error');
  }
}

// Add card to tradelist (or increment count)
async function addToTradelist(cardId) {
  const user = auth.currentUser;
  if (!requireSignIn()) return;
  const currentCount = window.userTradelistCounts ? (window.userTradelistCounts.get(cardId) || 0) : 0;
  // FE-142 (Hausi 28.12.2026, Wailord SIT 38: 6 im Besitz, nur 4 tauschbar): getauscht
  // wird, was man hat - die 4er-Grenze gilt fuers Deck, nicht fuer die Tauschliste.
  if (currentCount >= SAMMLUNG_MAX) return;
  const newCount = currentCount + 1;
  try {
    // Single atomic write — see addToTradelistWithCount.
    await db.collection('users').doc(user.uid).update(
      'tradelist', firebase.firestore.FieldValue.arrayUnion(cardId),
      countFieldRef('tradelistCounts', cardId), newCount
    );
    if (!window.userTradelist) window.userTradelist = new Set();
    window.userTradelist.add(cardId);
    if (!window.userTradelistCounts) window.userTradelistCounts = new Map();
    window.userTradelistCounts.set(cardId, newCount);
    showNotification(fcText('notif.tradelistAdded', 'Added to trade list ({n}x)').replace('{n}', newCount), 'success');
    updateTradelistUI();
    if (typeof renderCardDatabase === 'function' && window.filteredCardsData)
      renderCardDatabase(window.filteredCardsData, { scrollToTop: false, tradelistUpdate: true });
  } catch (error) {
    console.error('Error adding to tradelist:', error);
    showNotification(fcText('notif.tradelistError', 'Error updating trade list'), 'error');
  }
}

// Remove from tradelist (decrement count, remove if 0)
async function removeFromTradelist(cardId) {
  const user = auth.currentUser;
  if (!user) return;
  const currentCount = window.userTradelistCounts ? (window.userTradelistCounts.get(cardId) || 1) : 1;
  const newCount = currentCount - 1;
  try {
    if (newCount <= 0) {
      // Single atomic write: split, a rejection on the second call left an
      // orphaned tradelistCounts key behind for a card no longer on the list.
      await db.collection('users').doc(user.uid).update(
        'tradelist', firebase.firestore.FieldValue.arrayRemove(cardId),
        countFieldRef('tradelistCounts', cardId), firebase.firestore.FieldValue.delete()
      );
      window.userTradelist.delete(cardId);
      if (window.userTradelistCounts) window.userTradelistCounts.delete(cardId);
    } else {
      await db.collection('users').doc(user.uid).update(
        countFieldRef('tradelistCounts', cardId), newCount
      );
      if (window.userTradelistCounts) window.userTradelistCounts.set(cardId, newCount);
    }
    showNotification(newCount > 0
      ? fcText('notif.tradelistCount', 'Trade list: {n}x').replace('{n}', newCount)
      : fcText('notif.tradelistRemoved', 'Removed from trade list'), 'success');
    updateTradelistUI();
    if (typeof renderCardDatabase === 'function' && window.filteredCardsData)
      renderCardDatabase(window.filteredCardsData, { scrollToTop: false, tradelistUpdate: true });
  } catch (error) {
    console.error('Error removing from tradelist:', error);
  }
}

// FE-117 (Hausi 18.12.2026): Tauschliste auf eine Zahl setzen (0 = herausnehmen), ohne Meldung —
// die Archetyp-Box ruft das, wenn eine Karte eingepackt wurde und nicht mehr frei ist.
async function tauschlisteSetzen(cardId, n) {
  const user = auth.currentUser;
  if (!user || !cardId) return false;
  const ziel = Math.max(0, Math.floor(Number(n)) || 0);
  const ref = db.collection('users').doc(user.uid);
  if (ziel <= 0) {
    await ref.update('tradelist', firebase.firestore.FieldValue.arrayRemove(cardId),
      countFieldRef('tradelistCounts', cardId), firebase.firestore.FieldValue.delete());
    if (window.userTradelist) window.userTradelist.delete(cardId);
    if (window.userTradelistCounts) window.userTradelistCounts.delete(cardId);
  } else {
    await ref.update(countFieldRef('tradelistCounts', cardId), ziel);
    if (window.userTradelistCounts) window.userTradelistCounts.set(cardId, ziel);
  }
  return true;
}
window.tauschlisteSetzen = tauschlisteSetzen;

// Toggle tradelist
async function toggleTradelist(cardId) {
  if (!window.userTradelist) window.userTradelist = new Set();
  if (window.userTradelist.has(cardId)) {
    await removeFromTradelist(cardId);
  } else {
    await addToTradelist(cardId);
  }
}

// Clear entire tradelist
async function clearTradelist() {
  const user = auth.currentUser;
  if (!requireSignIn()) return;
  if (!window.userTradelist || window.userTradelist.size === 0) {
    showNotification(getLang()==='de' ? 'Die Tauschliste ist bereits leer' : 'Trade list is already empty', 'info');
    return;
  }
  const _frageTausch = getLang()==='de' ? 'Wirklich die gesamte Tauschliste leeren?' : 'Really clear the entire trade list?';
  const ok = await (window.zeigeBestaetigung ? window.zeigeBestaetigung({ text: _frageTausch, gefaehrlich: true }) : confirm(_frageTausch));
  if (!ok) return;
  try {
    // update(), not set({merge:true}) — see clearCollection.
    await updateUserDoc({
      tradelist: [],
      tradelistCounts: {},
      tradelistMinPrices: {}
    });
    window.userTradelist = new Set();
    window.userTradelistCounts = new Map();
    window.userTradelistMinPrices = new Map();
    updateTradelistUI();
    if (typeof renderCardDatabase === 'function' && window.filteredCardsData)
      renderCardDatabase(window.filteredCardsData, { scrollToTop: false, tradelistUpdate: true });
    showNotification(getLang()==='de' ? 'Tauschliste geleert' : 'Trade list cleared', 'success');
  } catch (error) {
    console.error('Error clearing tradelist:', error);
    showNotification(getLang()==='de' ? 'Fehler beim Leeren der Trade List' : 'Error clearing the trade list', 'error');
  }
}

// ── Update Trade List UI ─────────────────────────────────
/** Preis genau dieser Fassung, oder null (DA-113): eigener Preis, beim Reverse notfalls der Reverse-Preis der Karte. */
function _tauschVariantenPreis(card, set, number, variante) {
  const AB = window.ArchetypBox;
  const vp = (AB && typeof AB.variantenPreis === 'function') ? AB.variantenPreis(set, number, variante) : null;
  if (vp != null) return vp;
  return variante === 'reverse' && card && card.eur_price_reverse ? parseLocaleNumber(card.eur_price_reverse, 0) : null;
}

function updateTradelistUI(searchFilter = '', setFilter = '') {
  const tradelistGrid = document.getElementById('tradelist-grid');
  if (!tradelistGrid) return;

  const tabCount = document.getElementById('tab-count-tradelist');
  if (tabCount) {
    const n = window.userTradelist ? window.userTradelist.size : 0;
    tabCount.textContent = n > 0 ? `(${n})` : '';
  }

  if (!window.userTradelist || window.userTradelist.size === 0) {
    const t = (typeof window.t === 'function') ? window.t : (k) => k;
    const isDe = (typeof getLang === 'function') ? getLang() === 'de' : false;
    tradelistGrid.innerHTML = window.getEmptyStateHtml({
      icon:  'deck',
      title: t('emptyState.tradeList') || (isDe ? 'Deine Tauschliste ist leer' : 'Your trade list is empty'),
      body:  isDe
        ? 'Füge Karten zur Tauschliste hinzu, indem du sie in deiner Sammlung markierst.'
        : 'Mark cards in your collection to add them to the trade list.',
      cta:   { label: isDe ? 'Sammlung öffnen' : 'Open Collection', onclick: "switchTabAndUpdateMenu('profile')" },
    });
    const searchResults = document.getElementById('tradelist-search-results');
    if (searchResults) searchResults.textContent = '';
    if (window.Tausch) window.Tausch.leiste('raus');
    return;
  }

  const allCards = window.allCardsDatabase || [];

  // Populate set dropdown
  const setDropdown = document.getElementById('tradelist-set-filter');
  if (setDropdown) {
    const setsInTradelist = new Set();
    window.userTradelist.forEach(cardId => {
      const [, cardSet] = cardId.split('|');
      if (cardSet) setsInTradelist.add(cardSet);
    });
    const currentVal = setDropdown.value;
    // Was hardcoded English, so a German user saw "All Sets" on a German page.
    const allSetsLabel = (typeof window.t === 'function' && window.t('profile.allSets'))
      || ((typeof getLang === 'function' && getLang() === 'de') ? 'Alle Sets' : 'All Sets');
    setDropdown.innerHTML = '<option value="">' + escapeHtml(allSetsLabel) + '</option>';
    [...setsInTradelist].sort().forEach(s => {
      const opt = document.createElement('option');
      opt.value = s;
      opt.textContent = s;
      if (s === currentVal) opt.selected = true;
      setDropdown.appendChild(opt);
    });
  }

  const tradelistHtml = [];
  let totalCards = 0;
  let matchingCards = 0;
  let totalValue = 0;
  let totalMinValue = 0;

  window.userTradelist.forEach(cardId => {
    const [cardName, cardSet, cardNumber] = cardId.split('|');
    // FE-103: ein vierter Teil ist die Variante (reverse, reverse-masterball, …).
    const variante = cardId.split('|')[3] || '';
    const basisId = variante ? cardId.split('|').slice(0, 3).join('|') : cardId;
    // Index lookup, not a linear scan: Prize Pack prints live in
    // cardIndexBySetNumber only, so allCards.find() never saw them and every
    // stamped card exported without a price. Also O(1) instead of O(20k) per row.
    const card = _lookupCardBySetNumber(cardSet, cardNumber)
      || allCards.find(c => c.name === cardName && c.set === cardSet && c.number === cardNumber);
    if (card && card.image_url) {
      totalCards++;
      const tradeCount = window.userTradelistCounts ? (window.userTradelistCounts.get(cardId) || 1) : 1;

      // Always count min price for total (before filter)
      const minPriceRaw = window.userTradelistMinPrices ? (window.userTradelistMinPrices.get(cardId) || '') : '';
      if (minPriceRaw) totalMinValue += parseFloat(minPriceRaw) * tradeCount;

      if (setFilter && cardSet !== setFilter) return;
      if (searchFilter) {
        const searchLower = searchFilter.toLowerCase();
        if (!card.name.toLowerCase().includes(searchLower) &&
            !cardSet.toLowerCase().includes(searchLower) &&
            !cardNumber.toLowerCase().includes(searchLower)) return;
      }
      matchingCards++;

      const safeNameHtml = escapeHtml(card.name);
      const safeSetHtml = escapeHtml(cardSet);
      const safeNumberHtml = escapeHtml(cardNumber);
      // UI-184: die gestempelte Fassung mit ihrem eigenen Bild
      const KS = window.KartenStempel, ks = KS && KS.teile(cardId);
      const ksFassung = KS ? KS.fassung(ks.set, ks.number, ks.variante, card.image_url, card, getLang()) : { bild: card.image_url };
      const safeImageAttr = escapeHtml(ksFassung.bild);
      const safeImageJs = escapeJsSingleQuoted(card.image_url);
      const safeNameJs = escapeJsSingleQuoted(card.name);
      const safeCardIdJs = escapeJsSingleQuoted(cardId);

      let price = card.eur_price ? parseLocaleNumber(card.eur_price, 0) : 0;
      let varianteText = '';
      if (variante) {
        const AB = window.ArchetypBox;
        varianteText = (AB && typeof AB.variantenName === 'function') ? AB.variantenName(variante, getLang() === 'de') : variante;
        const vp = _tauschVariantenPreis(card, cardSet, cardNumber, variante);
        price = vp == null ? 0 : vp;
      } else if (KS && !/^PPS\d/.test(cardSet)) {
        // Preis und Link der Grundfassung aus demselben Produkt
        const vp = _tauschVariantenPreis(card, cardSet, cardNumber, 'n');
        if (vp != null) price = vp;
      }
      const priceDisplay = (!isNaN(price) && price > 0) ? `${price.toFixed(2).replace('.', ',')} \u20ac` : 'N/A';
      if (!isNaN(price) && price > 0) totalValue += price * tradeCount;

      // DA-113: der Preis gehört zu einem Produkt, der Link öffnet genau dieses
      const cm = (KS && window.ArchetypBox && typeof window.ArchetypBox.variantenProdukt === 'function' && !/^PPS\d/.test(cardSet))
        ? window.ArchetypBox.variantenProdukt(cardSet, cardNumber, variante) : null;
      const rawCmUrl = card.cardmarket_url || '';
      const cmUrl = cm ? KS.produktLink(cm, getLang(), variante === 'reverse') + '&sellerCountry=7'
        : (rawCmUrl && !variante ? rawCmUrl.split('?')[0] + '?sellerCountry=7&language=1,3' : '');
      const safeCmUrl = escapeHtml(cmUrl);

      let ownedCount = window.userCollectionCounts ? (window.userCollectionCounts.get(cardId) || 0) : 0;
      if (variante === 'reverse') ownedCount = window.userCollectionReverseCounts ? (window.userCollectionReverseCounts.get(basisId) || 0) : 0;
      else if (variante) ownedCount = ((window.userCollectionVariantCounts && window.userCollectionVariantCounts.get(basisId)) || {})[variante] || 0;
      const maxCopies = (typeof getLegalMaxCopies === 'function') ? getLegalMaxCopies(card) : 4;
      const maxLabel = maxCopies >= 59 ? '\u221e' : maxCopies;

      const minPrice = minPriceRaw;
      const minPriceVal = minPrice ? parseFloat(minPrice).toFixed(2).replace('.', ',') : '';

      tradelistHtml.push(`
        <div style="position: relative; border-radius: 8px; overflow: hidden; box-shadow: 0 2px 8px rgba(0,0,0,0.1); transition: transform 0.2s;" onmouseover="this.style.transform='translateY(-4px)'" onmouseout="this.style.transform=''">
          <span class="ks-karte"><img src="${safeImageAttr}" alt="${safeNameHtml}" style="width: 100%; display: block; cursor: pointer;" loading="lazy" decoding="async" onerror="if(!this.dataset.retried){this.dataset.retried='1';var s=this.src;this.src='';setTimeout(()=>{this.src=s;},3000);}" onclick="showImageView('${safeImageJs}', '${safeNameJs}', '${escapeJsSingleQuoted(card.cardmarket_url || '')}', '${escapeJsSingleQuoted(cardSet || '')}', '${escapeJsSingleQuoted(cardNumber || '')}')">${KS ? KS.stempelHtml(ksFassung) : ''}</span>
          <div style="position: absolute; top: 5px; left: 5px; background: #117d68; color: white; min-width: 25px; height: 25px; border-radius: 50%; display: flex; align-items: center; justify-content: center; font-size: 13px; font-weight: bold; box-shadow: 0 2px 8px rgba(0,0,0,0.3); padding: 0 4px;" title="${tradeCount}x for trade">${tradeCount}x</div>
          <div style="position: absolute; top: 5px; right: 5px; display: flex; gap: 4px;">
            <button onclick="addToTradelist('${safeCardIdJs}')" style="background: #117d68; color: white; border: none; width: 26px; height: 26px; border-radius: 50%; cursor: pointer; font-size: 16px; font-weight: bold; box-shadow: 0 2px 8px rgba(0,0,0,0.3); display: flex; align-items: center; justify-content: center;" title="Add copy (${tradeCount}/4)">+</button>
            <button onclick="removeFromTradelist('${safeCardIdJs}')" style="background: var(--solid-bad); color: white; border: none; width: 26px; height: 26px; border-radius: 50%; cursor: pointer; font-size: 16px; font-weight: bold; box-shadow: 0 2px 8px rgba(0,0,0,0.3); display: flex; align-items: center; justify-content: center;" title="${getLang()==='de' ? 'Eine Kopie entfernen' : 'Remove copy'}">\u2212</button>
          </div>
          <div style="padding: 8px; background: var(--surface-1);">
            <div style="font-size: max(11px, 0.85em); font-weight: 600; margin-bottom: 4px;">${safeNameHtml}</div>
            <div style="font-size: max(11px, 0.75em); color: var(--ink-2);">${safeSetHtml} ${safeNumberHtml}${varianteText ? ' · <b class="tausch-variante">' + escapeHtml(varianteText) + '</b>' : ''}</div>
            <div style="display: flex; align-items: center; gap: 4px; margin-top: 4px;">
              <span style="font-size: max(11px, 0.75em); color: ${ownedCount > 0 ? '#4CAF50' : '#999'}; font-weight: 600;">\u2713 ${ownedCount}/${maxLabel}</span>
            </div>
            ${cmUrl
              ? `<a href="${safeCmUrl}" target="_blank" rel="noopener noreferrer" style="display: inline-block; margin-top: 4px; padding: 3px 8px; background: linear-gradient(135deg, var(--solid-ok), #1b8044); color: white; border-radius: 6px; font-size: max(11px, 0.78em); font-weight: 600; text-decoration: none; box-shadow: 0 1px 4px rgba(0,0,0,0.15);" title="${getLang() === 'de' ? 'Auf Cardmarket ansehen' : 'View on Cardmarket'}">${priceDisplay}</a>`
              : `<div style="font-size: max(11px, 0.8em); color: var(--ink-3); margin-top: 4px;">${priceDisplay}</div>`}
            <div style="display: flex; align-items: center; gap: 4px; margin-top: 4px;">
              <span style="font-size: max(11px, 0.72em); color: var(--tint-ok-ink); font-weight: 600;">ca</span>
              <input type="text" inputmode="decimal" value="${minPriceVal}" placeholder="\u2014"
                aria-label="${(typeof getLang === 'function' && getLang() === 'en') ? `Minimum price for ${safeNameHtml}` : `Mindestpreis für ${safeNameHtml}`}"
                style="width: 80px; min-width: 60px; padding: 4px 6px; border: 1.5px solid var(--line); border-radius: 5px; font-size: max(11px, 0.85em); font-weight: 600; color: var(--tint-ok-ink); text-align: right; outline: none; box-sizing: border-box;"
                onfocus="this.style.borderColor='#16a085'; selectPriceInput(this)" onblur="this.style.borderColor='var(--line)'; saveTradelistMinPrice('${safeCardIdJs}', this.value)"
                onkeydown="if(event.key==='Enter'){this.blur();}">
              <span style="font-size: max(11px, 0.72em); color: var(--tint-ok-ink); font-weight: 600;">\u20ac</span>
            </div>
            ${buildTradelistUnderpricedPill(price || card.eur_price, minPriceRaw)}
            ${window.Tausch ? window.Tausch.knopf('raus', cardId, price, card.name) : ''}
          </div>
        </div>
      `);
    }
  });

  const searchResults = document.getElementById('tradelist-search-results');
  if (searchResults) {
    const isFiltered = searchFilter || setFilter;
    const de = getLang() === 'de';
    const minValStr = totalMinValue > 0 ? ` \u00b7 ${de ? 'Tauschwert' : 'Trade value'}: ca ${totalMinValue.toFixed(2).replace('.', ',')} \u20ac` : '';
    searchResults.textContent = isFiltered
      ? (de ? `${matchingCards} von ${totalCards} Karten${minValStr}` : `Showing ${matchingCards} of ${totalCards} cards${minValStr}`)
      : (totalCards > 0 ? `${totalCards} ${de ? (totalCards === 1 ? 'Karte' : 'Karten') : (totalCards === 1 ? 'card' : 'cards')}${minValStr}` : '');
  }

  if (tradelistHtml.length > 0) {
    tradelistGrid.innerHTML = tradelistHtml.join('');
  } else if (searchFilter || setFilter) {
    tradelistGrid.innerHTML = getEmptyStateBoxHtml({ title: getLang() === 'de' ? 'Keine Karten gefunden' : 'No cards found', description: getLang() === 'de' ? 'Zu diesen Filtern passt keine Karte.' : 'No cards match your current filters.', icon: 'cards' });
  } else {
    tradelistGrid.innerHTML = getEmptyStateBoxHtml({ title: t('leer.tradelistTitle'), description: t('leer.tradelistDesc'), icon: 'pokeball' });
  }
  if (window.Tausch) window.Tausch.leiste('raus');
  // Preise und Links je Fassung liegen in je einer Datei je Set: holen, dann einmal neu zeichnen
  const AB = window.ArchetypBox;
  if (AB && typeof AB.variantenLaden === 'function') {
    AB.variantenLaden([...window.userTradelist].map(id => (window.KartenStempel ? window.KartenStempel.teile(id).set : id.split('|')[1] || '').toUpperCase()))
      .then(neu => { if (neu) filterTradelist(); }).catch(e => console.warn('[Tauschliste] Fassungen', e && e.message));
  }
}

// Grid modal for tradelist
function openTradelistGridModal() {
  if (!window.userTradelist || window.userTradelist.size === 0) {
    showNotification(fcText('notif.tradelistEmpty', 'Trade list is empty'), 'info');
    return;
  }
  const modal = document.getElementById('tradelistGridModal');
  const grid = document.getElementById('tradelistCompactGrid');
  if (!modal || !grid) return;
  const allCards = window.allCardsDatabase || [];
  let html = '';
  window.userTradelist.forEach(cardId => {
    const [cardName, cardSet, cardNumber] = cardId.split('|');
    // Index lookup, not a linear scan: Prize Pack prints live in
    // cardIndexBySetNumber only, so allCards.find() never saw them and every
    // stamped card exported without a price. Also O(1) instead of O(20k) per row.
    const card = _lookupCardBySetNumber(cardSet, cardNumber)
      || allCards.find(c => c.name === cardName && c.set === cardSet && c.number === cardNumber);
    if (!card || !card.image_url) return;
    const tradeCount = window.userTradelistCounts ? (window.userTradelistCounts.get(cardId) || 1) : 1;
    const minPrice = window.userTradelistMinPrices ? (window.userTradelistMinPrices.get(cardId) || 0) : 0;
    const KS = window.KartenStempel, ks = KS && KS.teile(cardId);
    const ksFassung = KS ? KS.fassung(ks.set, ks.number, ks.variante, card.image_url, card, getLang()) : { bild: card.image_url };
    const safeImage = escapeHtml(ksFassung.bild);
    const safeName = escapeHtml(card.name);
    const minPriceStrip = minPrice > 0
      ? `<div style="position:absolute;bottom:0;left:0;right:0;background:rgba(22,160,133,0.85);color:#fff;text-align:center;font-size:8px;font-weight:700;padding:2px 0;border-radius:0 0 5px 5px;white-space:nowrap;overflow:hidden;">ca ${minPrice.toFixed(2).replace('.',',')} \u20ac</div>`
      : '';
    html += `<div class="compact-card" data-export-card${minPrice > 0 ? ` data-min-price="${minPrice.toFixed(2)}"` : ''}>
      <span class="ks-karte"><img src="${safeImage}" alt="${safeName}" style="width:100%;display:block;border-radius:5px;" loading="lazy" decoding="async" onerror="if(!this.dataset.retried){this.dataset.retried='1';var s=this.src;this.src='';setTimeout(()=>{this.src=s;},3000);}">${KS ? KS.stempelHtml(ksFassung) : ''}</span>
      ${tradeCount > 1 ? `<span class="compact-badge" style="position:absolute;top:2px;right:2px;background:#117d68;color:#fff;border-radius:50%;min-width:20px;height:20px;display:flex;align-items:center;justify-content:center;font-size:11px;font-weight:bold;box-shadow:0 1px 4px rgba(0,0,0,.4);padding:0 3px;">${tradeCount}x</span>` : ''}
      ${minPriceStrip}
    </div>`;
  });
  grid.innerHTML = html || `<p style="color: var(--ink-3);">${t('ui.noCardsShow')}</p>`;
  modal.classList.add('show');
  if (window.HintergrundSperre) window.HintergrundSperre.sperren('tauschliste-bilder');
}

function closeTradelistGridModal() {
  const modal = document.getElementById('tradelistGridModal');
  if (modal) modal.classList.remove('show');
  if (window.HintergrundSperre) window.HintergrundSperre.freigeben('tauschliste-bilder');
}

function exportTradelistAsImage() {
  const grid = document.getElementById('tradelistCompactGrid');
  if (!grid) return;
  if (typeof exportDeckAsImage === 'function') {
    exportDeckAsImage(grid, 'Trade List');
  } else {
    showNotification(fcText('notif.imageExportUnavailable', 'Image export not available'), 'error');
  }
}

// Save min price for tradelist card. Also clears the per-card
// Telegram snooze marker so the next daily run re-evaluates the
// card without the 48 h cool-down — same rationale as
// saveWishlistMaxPrice above.
async function saveTradelistMinPrice(cardId, rawValue) {
  const user = auth.currentUser;
  if (!user) return;
  const cleaned = rawValue.replace(',', '.').trim();
  const val = parseFloat(cleaned);
  try {
    // Varargs + FieldPath: a cardId containing '[' or ']' would otherwise be
    // parsed as a field path and rejected (see countFieldRef).
    const alertPath = countFieldRef('priceAlerts', 'telegram', 'lastNotified', cardId);
    const pricePath = countFieldRef('tradelistMinPrices', cardId);
    if (!cleaned || isNaN(val) || val <= 0) {
      await db.collection('users').doc(user.uid).update(
        alertPath, firebase.firestore.FieldValue.delete(),
        pricePath, firebase.firestore.FieldValue.delete());
      if (window.userTradelistMinPrices) window.userTradelistMinPrices.delete(cardId);
    } else {
      const rounded = Math.round(val * 100) / 100;
      await db.collection('users').doc(user.uid).update(
        alertPath, firebase.firestore.FieldValue.delete(),
        pricePath, rounded);
      if (!window.userTradelistMinPrices) window.userTradelistMinPrices = new Map();
      window.userTradelistMinPrices.set(cardId, rounded);
    }
  } catch (error) {
    console.error('Error saving tradelist min price:', error);
  }
}

// Copy tradelist to clipboard
function copyTradelistToClipboard() {
  if (!window.userTradelist || window.userTradelist.size === 0) {
    showNotification(fcText('notif.tradelistEmpty', 'Trade list is empty'), 'info');
    return;
  }
  const allCards = window.allCardsDatabase || [];
  const lines = [];
  let totalVal = 0;
  window.userTradelist.forEach(cardId => {
    const [cardName, cardSet, cardNumber] = cardId.split('|');
    // Index lookup, not a linear scan: Prize Pack prints live in
    // cardIndexBySetNumber only, so allCards.find() never saw them and every
    // stamped card exported without a price. Also O(1) instead of O(20k) per row.
    const card = _lookupCardBySetNumber(cardSet, cardNumber)
      || allCards.find(c => c.name === cardName && c.set === cardSet && c.number === cardNumber);
    const count = window.userTradelistCounts ? (window.userTradelistCounts.get(cardId) || 1) : 1;
    const variante = cardId.split('|')[3] || '', AB = window.ArchetypBox;
    // DA-113: die Fassung mit ihrem Namen und ihrem Preis, nie mit dem der Normalkarte
    const price = variante ? _tauschVariantenPreis(card, cardSet, cardNumber, variante) || 0
      : (!/^PPS\d/.test(cardSet) && _tauschVariantenPreis(card, cardSet, cardNumber, 'n')) || (card && card.eur_price ? parseLocaleNumber(card.eur_price, 0) : 0);
    const variantenText = variante ? ', ' + (AB && typeof AB.variantenName === 'function' ? AB.variantenName(variante, getLang() === 'de') : variante) : '';
    const priceStr = (!isNaN(price) && price > 0) ? `${price.toFixed(2).replace('.', ',')} \u20ac` : '';
    const minP = window.userTradelistMinPrices ? (window.userTradelistMinPrices.get(cardId) || 0) : 0;
    const minPStr = minP > 0 ? ` (ca ${minP.toFixed(2).replace('.', ',')} \u20ac)` : '';
    if (!isNaN(price) && price > 0) totalVal += price * count;
    lines.push(`${count}x ${cardName} (${cardSet} ${cardNumber}${variantenText})${priceStr ? ' - ' + priceStr : ''}${minPStr}`);
  });
  const totalStr = totalVal > 0 ? `\n\nTotal: ~${totalVal.toFixed(2).replace('.', ',')} \u20ac` : '';
  const text = `Trade List (${window.userTradelist.size} cards):\n${lines.join('\n')}${totalStr}`;
  if (navigator.clipboard && typeof navigator.clipboard.writeText === 'function') {
    navigator.clipboard.writeText(text).then(() => {
      showNotification(fcText('notif.tradelistCopied', 'Trade list copied to clipboard!'), 'success');
    }).catch(() => _fallbackCopyTradelist(text));
  } else {
    _fallbackCopyTradelist(text);
  }
}

function _fallbackCopyTradelist(text) {
  const ta = document.createElement('textarea');
  ta.value = text;
  ta.style.cssText = 'position:fixed;left:-9999px';
  document.body.appendChild(ta);
  ta.select();
  try { document.execCommand('copy'); showNotification(fcText('notif.tradelistCopiedShort', 'Trade list copied!'), 'success'); } catch (_) { showNotification(fcText('notif.copyFailed', 'Copy failed'), 'error'); }
  document.body.removeChild(ta);
}

// Filter tradelist
function filterTradelist() {
  const searchInput = document.getElementById('tradelist-search');
  const setInput = document.getElementById('tradelist-set-filter');
  const searchTerm = searchInput ? searchInput.value.trim() : '';
  const setTerm = setInput ? setInput.value : '';
  updateTradelistUI(searchTerm, setTerm);
}

// Toggle tradelist from card database button
function toggleTradelistFromCardDbButton(buttonEl) {
  const cardId = buttonEl?.getAttribute('data-card-id') || '';
  if (!cardId) return;
  toggleTradelist(cardId);
}

window.clearTradelist                = clearTradelist;
window.addToTradelist                = addToTradelist;
window.addToTradelistWithCount       = addToTradelistWithCount;
window.removeFromTradelist           = removeFromTradelist;
window.toggleTradelist               = toggleTradelist;
window.updateTradelistUI             = updateTradelistUI;
window.filterTradelist               = filterTradelist;
window.openTradelistGridModal        = openTradelistGridModal;
window.closeTradelistGridModal       = closeTradelistGridModal;
window.exportTradelistAsImage        = exportTradelistAsImage;
window.saveTradelistMinPrice         = saveTradelistMinPrice;
window.copyTradelistToClipboard      = copyTradelistToClipboard;
window.toggleTradelistFromCardDbButton = toggleTradelistFromCardDbButton;

// ── i18n: re-render profile surfaces on language toggle ─────────────
// The saved-decks grid and the profile-info block bake the active
// language into their HTML at render time (getLang() ternaries for the
// action-button labels, formatProfileDate() for dates). Without this
// listener the rendered output froze on whichever language was active
// when the data loaded — the 2026-06-11 Chrome-plugin verification
// caught "May 29, 2026" persisting in DE mode after a toggle.
//
// 29.08.2026 — dieselbe Luecke, zwei Flaechen weiter. Der Kommentar
// oben beschreibt den Fehler genau ("froze on whichever language was
// active when the data loaded"), der Zuhoerer deckte aber nur Decks
// und Profil ab. Im angemeldeten Konto des Betreibers gemessen: nach
// einem Sprachwechsel standen in der Wunschliste weiter 24 deutsche
// Pillen, obwohl t() bereits Englisch lieferte und eine frisch
// erzeugte Pille englisch war. Erst ein erzwungenes Neuzeichnen
// machte alle 24 englisch. Wunschliste und Trade List gehoeren also
// in denselben Zuhoerer.
document.addEventListener('languageChanged', () => {
  try {
    if (typeof updateDecksUI === 'function') updateDecksUI();
    if (window.userProfile && typeof updateProfileUI === 'function') {
      updateProfileUI(window.userProfile);
    }
    // Die Preis-Pillen und Vertrauens-Abzeichen backen die Sprache beim
    // Zeichnen ein — ohne Neuzeichnen bleibt der alte Stand stehen.
    //
    // ueber filterWishlist/filterTradelist statt direkt: die beiden
    // Zeichner nehmen (searchFilter, setFilter) und bekommen sie sonst
    // leer. Ein Sprachwechsel haette damit einen aktiven Filter
    // weggeworfen, waehrend das Suchfeld ihn weiter anzeigt — die
    // Liste haette nicht mehr zur Eingabe gepasst.
    if (typeof filterWishlist === 'function') filterWishlist();
    else if (typeof updateWishlistUI === 'function') updateWishlistUI();
    if (typeof filterTradelist === 'function') filterTradelist();
    else if (typeof updateTradelistUI === 'function') updateTradelistUI();
  } catch (err) {
    console.warn('[i18n] profile re-render on languageChanged failed:', err);
  }
});
