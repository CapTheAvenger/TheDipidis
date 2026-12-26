#!/usr/bin/env python3
"""Player-Continuity Scraper.

For every tournament_id in labs_tournaments.json, fetch the full
labs.limitlesstcg.com/<tid>/standings table and extract
(player_name, deck_slug, place) for every entry — not just top-8.

Output: data/player_continuity.csv
Schema: tournament_id, tournament_date, meta, place, player_name,
        country, deck_slug, deck_archetype, wins, losses, ties

Why this signal matters for Meta Call:
  - Player retention vs switching: "did the player who won the last
    regional bring the same deck this time?" is a stronger forward
    indicator than aggregate brought-share.
  - Pro-player concentration: when a recognised name brings a fringe
    deck, that's a hype seed — top-of-game pilots see what others
    don't.
  - Geographic continuity: EU pilots' deck choices at EU regionals
    are more predictive of the next EU regional than NA aggregates.

The scraper deliberately consumes only the standings page (one fetch
per tournament). No decklist parsing — that lives in the labs deck
scraper. We pair on deck_slug → archetype using the labs_tournament_
decks.csv lookup that the existing labs scraper already produces.

Usage:
  python backend/scrapers/player_continuity_scraper.py
  python backend/scrapers/player_continuity_scraper.py --tournament-id 0068
  python backend/scrapers/player_continuity_scraper.py --from-date 2026-04-01
  python backend/scrapers/player_continuity_scraper.py --resume   # only fetch missing tids
"""

import argparse
import csv
import datetime as _dt
import json
import logging
import os
import re
import sys
import time
from typing import Dict, List, Optional

_SCRIPT_DIR = os.path.dirname(os.path.abspath(__file__))
_PROJECT_ROOT = os.path.normpath(os.path.join(_SCRIPT_DIR, '..', '..'))
_CORE_DIR = os.path.join(_SCRIPT_DIR, '..', 'core')
if _CORE_DIR not in sys.path:
    sys.path.insert(0, _CORE_DIR)

from card_scraper_shared import (
    setup_console_encoding,
    fetch_page_bs4,
    setup_logging,
    get_data_dir,
    fix_mojibake,
)

setup_console_encoding()
logger = setup_logging("player_continuity_scraper")

BASE_URL = "https://labs.limitlesstcg.com"
DEFAULT_DELAY = 1.5  # seconds between requests
OUTPUT_FILE = "player_continuity.csv"


def load_tournaments_index(data_dir: str) -> List[Dict]:
    """labs_tournaments.json is the tid index the labs deck scraper writes."""
    path = os.path.join(data_dir, "labs_tournaments.json")
    if not os.path.exists(path):
        logger.error("labs_tournaments.json not found at %s. Run the labs "
                     "deck scraper first to seed the tid index.", path)
        return []
    with open(path, encoding='utf-8') as f:
        return json.load(f)


def load_deck_archetype_map(data_dir: str) -> Dict[str, str]:
    """Map deck_slug → deck_name from labs_tournament_decks.csv so the
    output of this scraper carries the same canonical archetype labels
    as the existing predictor consumes.

    DA-95 (26.12.2026): labs benennt Decks um. `festival-lead` hiess bis
    05/2025 "Dipplin", seitdem "Festival Lead"; die Karte nahm den ERSTEN
    Namen und schrieb 1.407 Zeilen unter dem alten. Es gilt der Name des
    juengsten Turniers."""
    path = os.path.join(data_dir, "labs_tournament_decks.csv")
    out: Dict[str, str] = {}
    stand: Dict[str, str] = {}
    if not os.path.exists(path):
        return out
    with open(path, encoding='utf-8-sig') as f:
        for r in csv.DictReader(f):
            slug = (r.get('deck_slug') or '').strip()
            name = (r.get('deck_name') or '').strip()
            datum = (r.get('tournament_date') or '').strip()
            if slug and name and (slug not in out or datum > stand[slug]):
                out[slug] = name
                stand[slug] = datum
    return out


def namen_angleichen(rows: List[Dict], archetype_map: Dict[str, str]) -> int:
    """Bestandszeilen auf den heutigen Namen ihres Slugs bringen (DA-95).

    Fertige Turniere werden nie neu geholt; ohne diesen Schritt behielten
    sie den Namen, der am Tag des Abrufs galt. Gibt die Zahl der
    umbenannten Zeilen zurueck."""
    n = 0
    for r in rows:
        ziel = archetype_map.get((r.get('deck_slug') or '').strip())
        if ziel and r.get('deck_archetype') != ziel:
            r['deck_archetype'] = ziel
            n += 1
    return n


def load_meta_map(data_dir: str) -> Dict[str, str]:
    """Map tournament_id -> meta from labs_tournament_decks.csv.

    Warum nicht aus labs_tournaments.json: dieser Index fuehrt die
    Spalte `meta` ueberhaupt nicht (Schluessel: tournament_id,
    tournament_name, tournament_date, tournament_type, country,
    total_players). `t.get('meta')` war deshalb immer None, und die
    Spalte stand in ALLEN 5619 Zeilen der Ausgabe leer — gemessen am
    29.08.2026.

    Das ist keine Kosmetik: der Prognosemotor filtert die Klebrigkeit
    ueber genau diese Spalte (`js/app-meta-call.js`: if (prev && meta
    && meta !== prev) return;). Ohne sie greift der Filter nie und das
    Fenster mischt drei Formate.

    labs_tournament_decks.csv fuehrt `meta` je Turnier eindeutig und
    ist dieselbe Quelle, aus der schon die Archetyp-Karte kommt."""
    path = os.path.join(data_dir, "labs_tournament_decks.csv")
    out: Dict[str, str] = {}
    if not os.path.exists(path):
        logger.warning("labs_tournament_decks.csv fehlt — meta bleibt leer.")
        return out
    widersprueche: Dict[str, set] = {}
    with open(path, encoding='utf-8-sig') as f:
        for r in csv.DictReader(f):
            tid = (r.get('tournament_id') or '').strip()
            meta = (r.get('meta') or '').strip()
            if not tid or not meta:
                continue
            widersprueche.setdefault(tid, set()).add(meta)
            out.setdefault(tid, meta)
    # Melden, nicht stillschweigend das erste nehmen.
    for tid, werte in widersprueche.items():
        if len(werte) > 1:
            logger.warning("tid=%s traegt mehrere metas %s — nehme %s",
                           tid, sorted(werte), out[tid])
    return out


def meta_fuer_turnier(t: Dict, tid: str, datum: str,
                      meta_map: Dict[str, str]) -> str:
    """Das Format EINES Turniers, aus drei Quellen in dieser Reihenfolge.

    Eine eigene Funktion, weil die Reihenfolge der Kern der Reparatur vom
    26.09.2026 ist und in der Schleife darueber nicht pruefbar waere: die
    Schleife holt Seiten. `tests/python/test_klebrigkeit_formatfilter.py`
    fuehrt diese Funktion aus, statt den Quelltext nach einem Aufruf zu
    durchsuchen — eine Textzusicherung haette nicht bemerkt, dass die
    dritte Quelle gar nicht aufgerufen wird (beim Verfaelschen gemessen).

      1. der Index selbst — falls er die Spalte je bekommt,
      2. die Karte aus labs_tournament_decks.csv,
      3. das DATUM (siehe meta_aus_datum).
    """
    aus_index = (t.get('meta') or '').strip() if t else ''
    aus_karte = (meta_map or {}).get(tid, '')
    meta = aus_index or aus_karte or meta_aus_datum(datum)
    if not meta:
        logger.warning("    tid=%s ohne meta — die Klebrigkeit kann "
                       "dieses Turnier nicht nach Format filtern.", tid)
    elif not aus_index and not aus_karte:
        logger.info("    tid=%s steht noch nicht in der Deck-Uebersicht "
                    "— Format aus dem Datum %s abgeleitet: %s",
                    tid, datum, meta)
    return meta


def meta_aus_datum(datum: str) -> str:
    """Das Format eines Turniers aus SEINEM DATUM — dieselbe Regel wie im
    Labs-Scraper, nicht eine zweite.

    BEFUND (Wochenlauf #161, 26.09.2026, 05:03 UTC). Das Tor vor dem Push
    schlug zu:

        817 von 25238 Zeilen ohne meta
        tournament_id 0073, tournament_date 2026-09-26, meta ''

    Kein Defekt im Parser, sondern eine LUECKE IN DER REIHENFOLGE: ein
    Turnier steht in der Standings-Liste (und damit in dieser Datei),
    bevor es in der Deck-Uebersicht steht. `load_meta_map` liest aber
    genau die Deck-Uebersicht — fuer ein Turnier vom Vortag hat sie
    schlicht noch keinen Eintrag. Das Datum ist da, das Format waere
    daraus ableitbar, und trotzdem blieb die Spalte leer.

    Teuer war das, weil die Zusicherung richtig ist: ohne diese Spalte
    mischt das Klebrigkeits-Fenster mehrere Formate und daempft Decks
    fuer eine Rotation statt fuer fehlende Spielertreue (Befund
    29.08.2026). Sie darf also NICHT gelockert werden — die Luecke
    gehoert geschlossen.

    WARUM GELIEHEN UND NICHT NACHGEBAUT: die Regel ist nicht
    "Datum -> Format", sondern "Datum -> Format, ausser im
    In-Person-Lag-Fenster, dann das Vorformat". Genau daran ist am
    23.05.2026 schon einmal ein Turnier falsch einsortiert worden
    (Melbourne unter TEF-CRI, obwohl CRI erst am 05.06. legal war). Eine
    zweite Abschrift dieser Regel waere die Stelle, an der die beiden
    Dateien auseinanderlaufen.

    Findet auch der Labs-Scraper nichts, bleibt es leer — und dann ist es
    ein Befund und kein Anlass zum Raten.
    """
    datum = (datum or '').strip()
    if not datum:
        return ''
    # EIN UNLESBARES DATUM IST KEIN NEUES TURNIER.
    # Ohne diese Pruefung faellt jeder Unsinn in der Spalte durch bis zum
    # Zweig „brandneu, also laufendes Format" — und bekaeme ein Format
    # zugesprochen, fuer das es keinen Beleg gibt. Beim Schreiben der
    # Zusicherung gemessen: meta_aus_datum('kein datum') gab 'TEF-30C'.
    try:
        _dt.datetime.strptime(datum, '%Y-%m-%d')
    except ValueError:
        logger.warning("Datum %r ist kein ISO-Datum — kein Format abgeleitet.",
                       datum)
        return ''
    try:
        from scrapers import labs_tournament_scraper as _labs
    except ImportError:
        try:
            import labs_tournament_scraper as _labs       # Direktaufruf im Ordner
        except ImportError:
            logger.warning("labs_tournament_scraper nicht importierbar — "
                           "meta kann nicht aus dem Datum abgeleitet werden.")
            return ''
    try:
        # 1. Ein Chunk, dessen Datumsfenster das Turnier enthaelt.
        m = _labs._derive_meta_from_date(datum)
        if m:
            return m
        # 2. Brandneu: noch kein Chunk. Dann das laufende Format — ausser
        #    das Turnier liegt VOR dem Tag, an dem das neue Set in Person
        #    legal wird; dann spielt es noch das Vorformat.
        laufend = _labs._current_meta_key()
        if not laufend:
            return ''
        legal = _labs._load_in_person_legal_date()
        if legal and datum < legal:
            return _labs._previous_meta_for_date(datum) or ''
        return laufend
    except Exception as e:                                   # noqa: BLE001
        logger.warning("meta aus dem Datum %s nicht ableitbar: %s: %s",
                       datum, type(e).__name__, e)
        return 


# Der Nutzlast-Block, den die Seite selbst schon mitliefert.
# labs ist eine SvelteKit-Anwendung: sie bettet die Antwort ihrer
# eigenen Datenschnittstelle als <script data-sveltekit-fetched> in das
# HTML ein, DAMIT der Browser sie nicht ein zweites Mal holen muss.
PAYLOAD_MARKE = "/labs/data/tcg/standings"


def _ganz(wert, ersatz=0):
    """int() ohne Ausnahme — None und Unsinn werden zu `ersatz`."""
    try:
        return int(wert)
    except (TypeError, ValueError):
        return ersatz


def _leerzeile():
    """Die Felder, die NUR die Nutzlast kennt, als Leerwerte.

    Der HTML-Rueckfallweg muss sie mitfuehren, sonst faellt der
    DictWriter beim ersten Turnier ohne Nutzlast auf die Nase."""
    return {
        'player_id': '', 'points': '', 'day2': '', 'topcut': '',
        'dropped': '', 'drop_round': '', 'dqed': '', 'deck_name_roh': '',
    }


def _zeile_aus_eintrag(e: Dict) -> Dict:
    platz = e.get('placement')
    return {
        'place': _ganz(platz, '') if platz is not None else '',
        'player_name': fix_mojibake(str(e.get('name') or '').strip()),
        'country': str(e.get('country') or '').strip(),
        'deck_slug': str(e.get('deck_id') or '').strip(),
        'wins': _ganz(e.get('wins')),
        'losses': _ganz(e.get('losses')),
        'ties': _ganz(e.get('ties')),
        'player_id': str(e.get('player_id') or '').strip(),
        'points': _ganz(e.get('points'), ''),
        'day2': _ganz(e.get('day2')),
        # Der Schnitt. Damit laesst sich top8_conv_rate spaeter aus DIESER
        # Datei rechnen statt aus einem weiteren Abruf —
        # backend/scrapers/labs_tournament_scraper.py:1224 haelt seit
        # laengerem fest, dass die Spalte 0 bleibt, "until/unless we add a
        # standings-page scraper that counts each deck's Top-8 placements
        # explicitly". Genau die Zaehlung steht hier jetzt zeilenweise da.
        'topcut': _ganz(e.get('topcut')),
        'dropped': _ganz(e.get('dropped')),
        'drop_round': '' if e.get('drop_round') is None else _ganz(e.get('drop_round'), ''),
        'dqed': _ganz(e.get('dqed')),
        'deck_name_roh': str(e.get('deck_name') or '').strip(),
    }


def standings_aus_nutzlast(soup, tournament_id: str) -> Optional[List[Dict]]:
    """Die eingebettete JSON-Nutzlast lesen statt der HTML-Tabelle.

    WARUM DAS DER RICHTIGE WEG IST (06.09.2026 gemessen an tid=0070,
    International Championship New Orleans):

      HTML-Tabelle:  512 Zeilen  — die Seite schaltet oben einen
                     Filter "top 512" EIN und blendet den Rest aus;
                     ein Knopf "Show all players" baut die restlichen
                     Zeilen erst im Browser nach. Ein Parser ohne
                     JavaScript sieht diesen Knopf, aber nie die Daten.
      Nutzlast:      3752 Zeilen — alle Teilnehmer des Turniers.

    Gemessen wurde nicht nur die Zeilenzahl:

      * 0 von 3752 Zeilen ohne Bilanz (die HTML-Tabelle laesst die
        Record-Spalte fuer viele Zeilen leer, was der alte Parser als
        0-0-0 in die Datei schrieb — 71,4 % der Zeilen im Bestand);
      * 0 von 3752 ohne Land (die Flaggenspalte im HTML traegt eine
        leere Kopfzeile und musste ueber ein <img alt>-Muster geraten
        werden);
      * 3752 verschiedene `player_id` — ein STABILER Schluessel.
        CLAUDE.md, "Data rules": *Never join card data by name.*
        Dieselbe Falle steht bei Spielern: Namen sind weder eindeutig
        noch schreibstabil. Die Kontinuitaet ueber Turniere hinweg ist
        genau die Auswertung, die einen echten Schluessel braucht.

    Es ist ausserdem KEIN zusaetzlicher Abruf: die Nutzlast steckt in
    demselben HTML, das der Scraper ohnehin schon geholt hat. Die
    Drosselungsregeln aus CLAUDE.md bleiben unberuehrt.

    Gibt None zurueck, wenn die Seite keine brauchbare Nutzlast fuehrt
    — dann greift der HTML-Rueckfallweg."""
    # Defensiv: ein Objekt ohne find_all darf den ganzen Lauf nicht
    # kosten. Der Rueckfallweg auf die Tabelle steht direkt dahinter,
    # und ein Turnier zu verlieren waere teurer als 512 Zeilen davon.
    finde_alle = getattr(soup, 'find_all', None)
    if not callable(finde_alle):
        return None
    for skript in finde_alle('script', attrs={'data-sveltekit-fetched': True}):
        url = skript.get('data-url') or ''
        if PAYLOAD_MARKE not in url:
            continue
        roh = skript.get_text() or ''
        try:
            huelle = json.loads(roh)
        except ValueError:
            logger.warning("    tid=%s: Nutzlast ist kein JSON", tournament_id)
            continue
        if _ganz(huelle.get('status')) != 200:
            continue
        koerper = huelle.get('body')
        if isinstance(koerper, str):
            try:
                koerper = json.loads(koerper)
            except ValueError:
                continue
        if not isinstance(koerper, dict) or not koerper.get('ok'):
            continue
        eintraege = koerper.get('message')
        if not isinstance(eintraege, list) or not eintraege:
            continue
        zeilen = [_zeile_aus_eintrag(e) for e in eintraege if isinstance(e, dict)]
        logger.info("    Nutzlast gelesen: %d Zeilen", len(zeilen))
        return zeilen
    return None


def scrape_standings_full(tournament_id: str) -> Optional[List[Dict]]:
    """Fetch /<tid>/standings and return every row as
    { place, player_name, country, deck_slug, wins, losses, ties }.

    Returns None when the page could NOT BE READ — a 403, a timeout, a
    hung connection. Returns [] only when the page loaded and genuinely
    carries no standings table.

    THAT DISTINCTION IS THE WHOLE POINT (02.09.2026).
    Until now both cases returned []. The caller drops the existing rows
    for every tournament it is about to re-scrape, so an empty result
    meant: the rows are gone. Reproduced with fetch_page_bs4 forced to
    None — 4 rows in, 1 row out, and main() returned 0, i.e. success.

    Limitless throttles bulk scraping from datacenter IPs with 403s
    (CLAUDE.md, "External sources & rate limits"). Drosselung ist kein
    Urteil ueber die Daten: the same principle is already spelled out in
    tests/python/test_price_mapping_verification.py — "403 row untouched
    — throttled is not a verdict". This scraper did not follow it.

    Defensive parser: header columns are discovered by text rather
    than hardcoded indices so a labs layout shuffle doesn't silently
    mis-attribute fields."""
    url = f"{BASE_URL}/{tournament_id}/standings"
    logger.info("  Fetching %s", url)
    soup = fetch_page_bs4(url)
    if not soup:
        logger.error("    Standings NICHT LESBAR fuer %s — Bestand bleibt "
                     "unangetastet", tournament_id)
        return None

    # Zuerst die eingebettete Nutzlast — sie fuehrt ALLE Teilnehmer.
    # Die HTML-Tabelle darunter ist nur die im Browser gefilterte
    # Ansicht (top 512) und bleibt als Rueckfallweg stehen.
    aus_nutzlast = standings_aus_nutzlast(soup, tournament_id)
    if aus_nutzlast:
        return aus_nutzlast

    table = soup.find('table', attrs={'class': re.compile(r'data-table')})
    if not table:
        logger.warning("    No standings data-table for %s", tournament_id)
        return []
    logger.warning("    tid=%s: keine Nutzlast gefunden — lese die HTML-"
                   "Tabelle. Sie zeigt hoechstens die besten 512 Spieler.",
                   tournament_id)

    headers_raw = [th.get_text(strip=True).lower() for th in table.select('thead th')]
    # Discover column indices defensively. Labs has used various headers
    # over time — search for the first match in a list of synonyms.
    def find_col(synonyms):
        for syn in synonyms:
            for i, h in enumerate(headers_raw):
                hh = h.strip(' #')
                if hh == syn or h == '#' and syn == 'place':
                    return i
        return None

    col_place   = find_col(['place', 'rank', 'pos', 'position']) or 0
    col_player  = find_col(['player', 'name'])
    col_country = find_col(['country', 'cc', 'flag'])
    if col_country is None:
        # Die Flaggenspalte auf labs traegt eine LEERE Kopfzeile. Der
        # Textabgleich oben konnte sie deshalb nie finden — country
        # stand in allen 5619 Zeilen leer. Also nach dem Inhalt suchen:
        # die erste Zelle, die eine Flagge mit zweibuchstabigem alt
        # traegt (<img alt="US">) oder einen Landeslink (?c=US).
        for zeile in table.select('tbody tr')[:8]:
            zellen = zeile.find_all('td')
            for i, z in enumerate(zellen):
                img = z.find('img')
                if img and re.fullmatch(r'[A-Za-z]{2}', (img.get('alt') or '').strip()):
                    col_country = i
                    break
                a = z.find('a', href=re.compile(r'[?&]c=[A-Za-z]{2}\b'))
                if a:
                    col_country = i
                    break
            if col_country is not None:
                break
        if col_country is None:
            logger.warning("    Keine Laenderspalte gefunden fuer %s", tournament_id)
    col_record  = find_col(['record', 'w-l-t', 'record (w-l-t)'])

    out: List[Dict] = []
    for row in table.select('tbody tr'):
        cells = row.find_all('td')
        if len(cells) <= col_place:
            continue
        place_text = cells[col_place].get_text(strip=True)
        place_match = re.match(r'\d+', place_text)
        if not place_match:
            continue
        place = int(place_match.group())

        player_name = ''
        if col_player is not None and col_player < len(cells):
            player_name = fix_mojibake(cells[col_player].get_text(strip=True))

        country = ''
        if col_country is not None and col_country < len(cells):
            country_cell = cells[col_country]
            # Country sometimes encoded as <img alt="DE"> flag
            img = country_cell.find('img')
            if img and img.get('alt'):
                country = img.get('alt')
            else:
                country = country_cell.get_text(strip=True)

        # Deck slug from /<tid>/decks/<slug> link in any cell
        slug = ''
        for c in cells:
            a = c.find('a', href=re.compile(r'/decks?/'))
            if a:
                href = a.get('href', '')
                candidate = href.rsplit('/', 1)[-1]
                if candidate and candidate not in ('decks', 'standings'):
                    slug = candidate
                    break

        wins = losses = ties = 0
        if col_record is not None and col_record < len(cells):
            record_text = cells[col_record].get_text(strip=True)
            m = re.match(r'(\d+)\s*-\s*(\d+)(?:\s*-\s*(\d+))?', record_text)
            if m:
                wins = int(m.group(1))
                losses = int(m.group(2))
                ties = int(m.group(3) or 0)

        zeile = {
            'place': place,
            'player_name': player_name,
            'country': country,
            'deck_slug': slug,
            'wins': wins,
            'losses': losses,
            'ties': ties,
        }
        zeile.update(_leerzeile())
        out.append(zeile)

    logger.info("    → %d standings rows captured", len(out))
    return out


def bestand_je_turnier(out_path: str) -> Dict[str, List[Dict]]:
    """tid -> die vorhandenen Zeilen. Grundlage fuer --resume."""
    raus: Dict[str, List[Dict]] = {}
    if not os.path.exists(out_path):
        return raus
    with open(out_path, encoding='utf-8-sig') as f:
        for r in csv.DictReader(f):
            tid = (r.get('tournament_id') or '').strip()
            if tid:
                raus.setdefault(tid, []).append(r)
    return raus


# Wie nah am gemeldeten Teilnehmerfeld ein Bestand liegen muss, um als
# fertig zu gelten. Nicht 1,0: labs zaehlt im Kopf der Turnierseite
# gelegentlich ein, zwei Spieler mehr als in den Standings stehen.
VOLLSTAENDIG_AB = 0.95

# Wie viele Zeilen eines Bestands ein Deck tragen muessen. labs schreibt die
# Standings VOR der Deckzuordnung: am 27.10.2026 06:47 UTC hatte Puebla
# (0078) 2.234 Zeilen mit player_id und Top-Cut, aber 0 mit deck_slug —
# `--resume` hielt das fuer fertig und holte es nie wieder (SC-43).
# Heute tragen 2.222 von 2.234 Zeilen ein Deck; die 18 anderen Turniere
# der Datei liegen alle ueber 99 %.
DECKS_AB = 0.95


def bestand_ist_fertig(zeilen: List[Dict], teilnehmer: int) -> tuple:
    """Darf --resume dieses Turnier ueberspringen?

    WARUM DAS NICHT "ist schon da" HEISSEN DARF (06.09.2026):
    --resume hat bisher jede tid uebersprungen, die IRGENDEINE Zeile
    hatte. Elf der zwoelf Turniere standen mit exakt 512 Zeilen in der
    Datei — der Deckelung der HTML-Ansicht. Der Wochenlauf fuhr
    `--resume`, sprang also jedes Mal ueber genau die Turniere hinweg,
    deren Daten unvollstaendig waren. Ein Fehler, der sich selbst
    konserviert: je oefter der Lauf gruen durchlief, desto sicherer
    blieb der Rumpf stehen.

    Dasselbe gilt fuer einen Schemawechsel. Zeilen ohne `player_id`
    stammen aus dem HTML-Rueckfallweg und sind fachlich aermer, auch
    wenn ihre Anzahl stimmt.

    Gibt (fertig, grund) zurueck — der Grund wird protokolliert, damit
    nachvollziehbar bleibt, warum ein Turnier neu geholt wird."""
    if not zeilen:
        return False, 'keine Zeilen'
    ohne_id = sum(1 for r in zeilen if not (r.get('player_id') or '').strip())
    if ohne_id:
        return False, ('%d von %d Zeilen ohne player_id — alter Aufbau'
                       % (ohne_id, len(zeilen)))
    if teilnehmer > 0 and len(zeilen) < teilnehmer * VOLLSTAENDIG_AB:
        return False, ('%d Zeilen bei %d gemeldeten Teilnehmern'
                       % (len(zeilen), teilnehmer))
    if not ist_abgeschlossen(zeilen):
        return False, ('kein Top-Cut im Bestand — Momentaufnahme eines '
                       'laufenden Turniers')
    mit_deck = sum(1 for r in zeilen if (r.get('deck_slug') or '').strip())
    if mit_deck < len(zeilen) * DECKS_AB:
        return False, ('%d von %d Zeilen ohne Deck — Standings vor der '
                       'Deckzuordnung (SC-43)' % (len(zeilen) - mit_deck, len(zeilen)))
    return True, ''


def aktives_format() -> str:
    """Das Format, dessen Majors der Labs-Scraper jede Woche neu liest.

    Dieselbe Regel wie dort (`_active_in_person_meta_key`), nicht eine
    zweite. Leer, wenn der Labs-Scraper nicht importierbar ist — dann
    gilt nur `bestand_ist_fertig`."""
    try:
        from scrapers import labs_tournament_scraper as _labs
    except ImportError:
        try:
            import labs_tournament_scraper as _labs       # Direktaufruf im Ordner
        except ImportError:
            return ''
    try:
        return str(_labs._active_in_person_meta_key() or '')
    except Exception as e:                                   # noqa: BLE001
        logger.warning("aktives Format nicht bestimmbar: %s: %s", type(e).__name__, e)
        return ''


def zu_holen(target: List[Dict], vorhanden: Dict[str, List[Dict]],
             meta_map: Dict[str, str], aktiv: str) -> List[tuple]:
    """Welche Turniere `--resume` trotz Bestand neu holt, mit Grund.

    Zwei Gruende, beide SC-43 (03.11.2026):
      1. der Bestand ist nicht fertig (`bestand_ist_fertig`);
      2. das Turnier gehoert zum aktiven Format. labs ordnet Spieler
         nachtraeglich um (Nizza 0077, Platz 7: `other` ->
         `mega-absol-mega-audino`), und der Labs-Scraper liest diese
         Turniere jede Woche neu — eine Platzierungsdatei, die dabei
         stehen bleibt, widerspricht der Deckdatei, und der Schritt
         "Top-Cut-Quoten fuellen" faellt um.
    Gibt [(turnier, grund)] zurueck; grund '' = kein Bestand."""
    raus = []
    for t in target:
        tid_r = str(t.get('tournament_id'))
        bestand = vorhanden.get(tid_r, [])
        if not bestand:
            raus.append((t, ''))
            continue
        fertig, grund = bestand_ist_fertig(bestand, _ganz(t.get('total_players')))
        if not fertig:
            raus.append((t, grund))
            continue
        datum = (t.get('tournament_date') or '').strip()
        meta = meta_fuer_turnier(t, tid_r, datum, meta_map)
        if aktiv and meta == aktiv:
            raus.append((t, 'aktives Format %s — labs ordnet noch um' % aktiv))
    return raus


def ist_abgeschlossen(zeilen: List[Dict]) -> bool:
    """Traegt dieser Stand schon das ENDE des Turniers?

    BEFUND 29.09.2026 (Wochenlauf #168, Tor rot). Der Wochenlauf vom
    26.09.2026 lief um 09:05 UTC — waehrend die Regionals Brisbane (0073)
    und Frankfurt (0074) noch liefen. labs zeigt die Standings eines
    laufenden Turniers schon vollstaendig an, mit JEDEM Spieler: Frankfurt
    stand bei Runde 2 (Platz 1 mit 2-0-0), Brisbane bei Runde 8. Die
    Zeilenzahl passte zum gemeldeten Feld, `bestand_ist_fertig` hielt den
    Stand fuer fertig, und `--resume` hat ihn seitdem jede Woche
    uebersprungen. In den Daten: 817 und 2.793 Zeilen, day2 und topcut
    ueberall 0.

    Die Bedingung, die gemeint ist, laesst sich direkt hinschreiben: ein
    abgeschlossenes Major hat einen Top-Cut. Alle 72 Turniere davor tragen
    einen (gemessen 29.09.2026: 8 bis 17 Spieler mit topcut=1 je
    Turnier), keine Momentaufnahme traegt einen.
    """
    return any(str(r.get('topcut', '')).strip() == '1' for r in zeilen)


def write_output(rows: List[Dict], out_path: str):
    """Atomic write: temp file then rename. Avoids half-written CSV on
    interrupt."""
    # Nur ERGAENZT, nie umbenannt: data/_consumers.md haelt fest, dass
    # eine neue Spalte gefahrlos ist, eine umbenannte fremde Projekte
    # bricht. Die ersten elf Namen stehen deshalb unveraendert.
    fieldnames = ['tournament_id', 'tournament_date', 'meta', 'place',
                  'player_name', 'country', 'deck_slug', 'deck_archetype',
                  'wins', 'losses', 'ties',
                  'player_id', 'points', 'day2', 'topcut', 'dropped',
                  'drop_round', 'dqed']
    tmp_path = out_path + '.tmp'
    with open(tmp_path, 'w', encoding='utf-8', newline='') as f:
        w = csv.DictWriter(f, fieldnames=fieldnames, extrasaction='ignore')
        w.writeheader()
        for r in rows:
            w.writerow(r)
    os.replace(tmp_path, out_path)


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument('--tournament-id', default='', help='Scrape one tid only.')
    ap.add_argument('--from-date', default='', help='Only tids dated ≥ this ISO date.')
    ap.add_argument('--resume', action='store_true',
                    help='Skip tids already in player_continuity.csv.')
    ap.add_argument('--delay', type=float, default=DEFAULT_DELAY,
                    help='Seconds between fetches (default 1.5).')
    args = ap.parse_args()

    data_dir = get_data_dir()
    out_path = os.path.join(data_dir, OUTPUT_FILE)

    tournaments = load_tournaments_index(data_dir)
    if not tournaments:
        return 1

    archetype_map = load_deck_archetype_map(data_dir)
    logger.info("Loaded %d deck_slug → deck_name mappings", len(archetype_map))
    meta_map = load_meta_map(data_dir)
    logger.info("Loaded %d tournament_id → meta mappings", len(meta_map))

    # Filter tids per CLI
    target = []
    for t in tournaments:
        tid = str(t.get('tournament_id') or '').strip()
        if not tid:
            continue
        if args.tournament_id and tid != args.tournament_id:
            continue
        date = (t.get('tournament_date') or '').strip()
        if args.from_date and date and date < args.from_date:
            continue
        target.append(t)

    if args.resume:
        vorhanden = bestand_je_turnier(out_path)
        before = len(target)
        behalten = []
        for t, grund in zu_holen(target, vorhanden, meta_map, aktives_format()):
            if grund:
                logger.info("--resume: tid=%s wird trotz Bestand neu geholt "
                            "(%s)", t.get('tournament_id'), grund)
            behalten.append(t)
        target = behalten
        logger.info("--resume: %d / %d tids fertig, %d zu holen",
                    before - len(target), before, len(target))

    if not target:
        if os.path.exists(out_path):
            with open(out_path, encoding='utf-8-sig') as f:
                bestand = list(csv.DictReader(f))
            umbenannt = namen_angleichen(bestand, archetype_map)
            if umbenannt:
                write_output(bestand, out_path)
                logger.info("%d Bestandszeilen auf den heutigen Decknamen gebracht", umbenannt)
        logger.info("Nothing to do — exit clean.")
        return 0

    # Bestand einlesen und NACH TURNIER GRUPPIEREN.
    #
    # Vorher wurden die Zeilen der Turniere, die gleich neu geholt
    # werden, hier sofort verworfen. Kam der Abruf dann nicht durch,
    # waren sie weg — ohne dass irgendetwas es gemeldet haette. Jetzt
    # bleiben sie liegen, bis ein Abruf tatsaechlich etwas Besseres
    # liefert.
    ziel_tids = {str(t.get('tournament_id')) for t in target}
    fremde_zeilen: List[Dict] = []          # Turniere, die nicht dran sind
    bestand_je_tid: Dict[str, List[Dict]] = {}
    if os.path.exists(out_path):
        with open(out_path, encoding='utf-8-sig') as f:
            for r in csv.DictReader(f):
                tid_r = str(r.get('tournament_id') or '')
                if tid_r in ziel_tids:
                    bestand_je_tid.setdefault(tid_r, []).append(r)
                else:
                    fremde_zeilen.append(r)

    # Was am Ende in der Datei stehen soll — je Turnier entweder das
    # frisch Geholte oder der unveraenderte Bestand.
    ergebnis_je_tid: Dict[str, List[Dict]] = {}
    # Turniere, deren Standings nicht gelesen werden konnten.
    nicht_lesbar: List[str] = []

    def alle_zeilen() -> List[Dict]:
        """Fremde Zeilen + entschiedene Turniere + noch nicht bearbeitete.

        Der letzte Teil ist wichtig: bricht der Lauf in der Mitte ab,
        darf der Zwischenstand die noch nicht angefassten Turniere nicht
        verlieren."""
        raus = list(fremde_zeilen)
        for tid_k in ziel_tids:
            if tid_k in ergebnis_je_tid:
                raus.extend(ergebnis_je_tid[tid_k])
            else:
                raus.extend(bestand_je_tid.get(tid_k, []))
        return raus

    for i, t in enumerate(target, 1):
        tid = str(t.get('tournament_id')).strip()
        date = (t.get('tournament_date') or '').strip()
        # Index zuerst (falls er die Spalte je bekommt), sonst die
        # Karte aus labs_tournament_decks.csv.
        meta = meta_fuer_turnier(t, tid, date, meta_map)
        logger.info("[%d/%d] tid=%s  %s  %s",
                    i, len(target), tid, date, meta or '(no meta)')
        rows = scrape_standings_full(tid)
        if rows is None:
            # NICHT LESBAR — nicht "leer". Der Bestand bleibt stehen.
            behalten = bestand_je_tid.get(tid, [])
            ergebnis_je_tid[tid] = behalten
            nicht_lesbar.append(tid)
            logger.error("    tid=%s uebersprungen, %d vorhandene Zeilen "
                         "bleiben unangetastet", tid, len(behalten))
            if i < len(target):
                time.sleep(args.delay)
            continue

        neue = []
        aus_nutzlast_benannt = 0
        for r in rows:
            slug = r['deck_slug']
            archetype = archetype_map.get(slug, '')
            if not archetype and r.get('deck_name_roh'):
                # Kein Raten: das ist der Name, den labs selbst neben
                # denselben Slug schreibt. labs_tournament_decks.csv
                # fuehrt nur die Decks der vorderen Plaetze, deshalb
                # trifft die Karte bei einem Feld von 3752 Spielern
                # zwangslaeufig oft ins Leere.
                archetype = r['deck_name_roh']
                aus_nutzlast_benannt += 1
            neue.append({
                'tournament_id': tid,
                'tournament_date': date,
                'meta': meta,
                'place': r['place'],
                'player_name': r['player_name'],
                'country': r['country'],
                'deck_slug': slug,
                'deck_archetype': archetype,
                'wins': r['wins'],
                'losses': r['losses'],
                'ties': r['ties'],
                'player_id': r.get('player_id', ''),
                'points': r.get('points', ''),
                'day2': r.get('day2', ''),
                'topcut': r.get('topcut', ''),
                'dropped': r.get('dropped', ''),
                'drop_round': r.get('drop_round', ''),
                'dqed': r.get('dqed', ''),
            })
        if aus_nutzlast_benannt:
            logger.info("    %d Archetypnamen kamen aus der Nutzlast, nicht "
                        "aus labs_tournament_decks.csv", aus_nutzlast_benannt)

        # Die Seite war lesbar und traegt keine Standings — dann ist die
        # Null echt. Hatte das Turnier aber schon einmal Zeilen, ist das
        # ein Widerspruch, den niemand still aufloesen sollte: melden und
        # den Bestand behalten.
        alt_bestand = bestand_je_tid.get(tid, [])
        if neue and not ist_abgeschlossen(neue):
            # Das Turnier laeuft noch (oder labs hat den Cut noch nicht
            # eingetragen). Eine Momentaufnahme ist kein Ergebnis: sie
            # traegt Zwischenplaetze, die sich wie Endplaetze lesen.
            # Ein abgeschlossener Bestand bleibt stehen (das waere ein
            # Widerspruch); eine fruehere Momentaufnahme faellt weg — sie
            # ist genauso falsch wie die neue. Beim naechsten Lauf wird
            # das Turnier wieder geholt (bestand_ist_fertig).
            if alt_bestand and ist_abgeschlossen(alt_bestand):
                logger.error("    tid=%s hatte einen Top-Cut, der neue Stand "
                             "hat keinen — Widerspruch, Bestand bleibt.", tid)
                ergebnis_je_tid[tid] = alt_bestand
                nicht_lesbar.append(tid)
            else:
                print("::warning::player_continuity: Turnier %s (%s) hat noch "
                      "keinen Top-Cut — laeuft noch, wird nicht uebernommen "
                      "(%d Zeilen verworfen, %d alte Zeilen einer "
                      "Momentaufnahme entfernt)."
                      % (tid, date, len(neue), len(alt_bestand)), flush=True)
                ergebnis_je_tid[tid] = []
        elif not neue and alt_bestand:
            logger.error("    tid=%s liefert 0 Zeilen, hatte aber %d. Das "
                         "ist kein Ergebnis, das ist ein Widerspruch — "
                         "Bestand bleibt, Turnier gilt als nicht gelesen.",
                         tid, len(alt_bestand))
            ergebnis_je_tid[tid] = alt_bestand
            nicht_lesbar.append(tid)
        else:
            ergebnis_je_tid[tid] = neue

        # Zwischenstand nach jedem Turnier, damit ein Abbruch keine
        # Arbeit kostet.
        write_output(alle_zeilen(), out_path)
        if i < len(target):
            time.sleep(args.delay)

    endstand = alle_zeilen()
    umbenannt = namen_angleichen(endstand, archetype_map)
    if umbenannt:
        logger.info("%d Bestandszeilen auf den heutigen Decknamen gebracht", umbenannt)
    write_output(endstand, out_path)
    logger.info("Done — %d rows in %s across %d tournaments",
                len(endstand), out_path,
                len({r['tournament_id'] for r in endstand}))

    if nicht_lesbar:
        # Der Wochenlauf wertet den Rueckgabewert aus und schreibt ihn in
        # die Bilanz (.github/workflows/weekly-full-update.yml:426).
        # Ein stiller Erfolg waere hier das Schlimmste: die Datei saehe
        # gesund aus, waere aber nicht auf dem Stand, den sie vorgibt.
        logger.error("%d von %d Turnieren waren nicht lesbar (%s%s). Ihre "
                     "Zeilen stehen unveraendert in der Datei — der Lauf "
                     "ist NICHT vollstaendig.",
                     len(nicht_lesbar), len(target),
                     ', '.join(nicht_lesbar[:8]),
                     ' …' if len(nicht_lesbar) > 8 else '')
        return 1
    return 0


if __name__ == '__main__':
    sys.exit(main() or 0)
