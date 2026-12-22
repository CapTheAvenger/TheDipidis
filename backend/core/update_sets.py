#!/usr/bin/env python3
"""
Update Sets - Scrape Set Release Order from Limitless TCG
==========================================================
Fetches all English sets from Limitless TCG, assigns release-order numbers
(newest = highest), captures release dates, and derives the current
format-window for the Predictor.

Outputs (in data/):
  sets.json            — {set_code: order_number}             (back-compat)
  sets_metadata.json   — {set_code: {order, release_date}}    (NEW)
  format_window.json   — {current_set, set_release_date,      (NEW)
                          in_person_legal_date}

Run this once initially, then whenever new sets are released. The
predictor reads format_window.json to filter labs/major data to the
current format only and to recency-weight late-format tournaments.
"""

import csv
import datetime
import json
import os
import re
import sys
import time
from typing import List

try:
    from bs4 import BeautifulSoup
except ImportError:
    print("FEHLER: Bitte installiere: pip install beautifulsoup4")
    sys.exit(1)

try:
    from card_scraper_shared import get_data_dir, setup_console_encoding, safe_fetch_html
    setup_console_encoding()
    data_dir = get_data_dir()
except ImportError:
    data_dir = os.path.join(os.path.dirname(os.path.abspath(__file__)), 'data')
    def safe_fetch_html(url, timeout=15, **kwargs):
        import requests
        r = requests.get(url, timeout=timeout)
        r.raise_for_status()
        return r.text

# Project root for cross-module path resolution (config/ + data/).
_THIS_DIR = os.path.dirname(os.path.abspath(__file__))
_PROJECT_ROOT = os.path.normpath(os.path.join(_THIS_DIR, '..', '..'))
_CONFIG_DIR = os.path.join(_PROJECT_ROOT, 'config')

# Wann ein neues Set auf Praesenzturnieren legal wird: der ZWEITE
# Freitag nach dem Erscheinen. Die Regel steht in
# backend/core/turnier_legalitaet.py, samt Beleg, warum hier bis zum
# 11.09.2026 eine feste Frist von vierzehn Tagen stand und warum die
# bei einem Mittwochs-Release falsch rechnet.
#
# Online ist ein Set sofort mit Erscheinen legal — das aendert sich
# nicht, betroffen ist nur die Praesenzgrenze.
#
# Zwei Wege hinein, weil diese Datei auf zwei Arten geladen wird: als
# Skript (`python core/update_sets.py` im Wochenlauf, dann liegt der
# eigene Ordner auf sys.path) und als Modul (`import
# backend.core.update_sets` in tests/python/test_formatanker.py, dann
# nicht).
try:
    from .turnier_legalitaet import zweiter_freitag_nach, abstand_in_tagen
except ImportError:
    _TL_DIR = os.path.dirname(os.path.abspath(__file__))
    if _TL_DIR not in sys.path:
        sys.path.insert(0, _TL_DIR)
    from turnier_legalitaet import zweiter_freitag_nach, abstand_in_tagen

# Rueckfall, falls ein Datum nicht lesbar ist. NICHT die Regel.
IN_PERSON_LEGAL_LAG_DAYS = 14

# Hardcoded fallback release dates for recent JP sets (Limitless
# /cards/jp listing). Same role as FALLBACK_RELEASE_DATES but for the
# Japanese rotation — independent from the EN cycle.
#
# Why we track these separately: JP and EN run on independent cycles
# with DIFFERENT set names. The international set "POR" (Perfect
# Order, EN release 2026-03-27) is the EN counterpart of M3 (Nihil
# Zero, JP) — by the time POR shipped to EN, JP was already on M4
# (Ninja Spinner, JP release 2026-03-13). The "JP leads by N days"
# heuristic we tried earlier is wrong: there's no fixed offset
# because the sets aren't the same physical product. City League JP
# data tracks the JP rotation; the EN scrapers track the EN rotation.
FALLBACK_JP_RELEASE_DATES = {
    'M6A': '2026-09-16',  # aktueller JP-Anker (Stand 20.09.2026)
    'M6':  '2026-07-31',  # Mega Brave/Symphonia-Nachfolger
    'M5':  '2026-05-22',  # Mega Symphonia
    'M4':  '2026-03-13',  # Ninja Spinner
    'M3':  '2025-12-26',  # Nihil Zero (POR-EN counterpart)
}

# Hardcoded fallback release dates for the current rotation. The live
# scraper attempts to parse these from limitlesstcg.com; when the site
# layout changes or the date isn't visible on the cards page, we fall
# back to this dict. Keep the most recent ~6 sets here so a fresh
# install still has a working format_window.json.
FALLBACK_RELEASE_DATES = {
    # ROTATION 16.09.2026: Set 30C ist erschienen. Datum und Kuerzel
    # stehen in data/format_window.json (`current_set`,
    # `set_release_date`), das der Wochenlauf aus limitlesstcg.com
    # ableitet — nicht von Hand gesetzt, nur hier nachgezogen, damit der
    # Rueckfall nicht auf dem alten Format steht, wenn das Scrapen
    # ausfaellt.
    '30C': '2026-09-16',  # aktueller EN-Anker (20.09.2026)
    'PBL': '2026-07-17',  # Phantasmal Blaze
    'CRI': '2026-05-22',  # Chaos Rising
    'POR': '2026-03-27',  # Perfect Order
    'BLK': '2026-01-17',
    'WHT': '2026-01-17',
    'DRI': '2025-11-21',
    'JTG': '2025-09-26',
    'PRE': '2025-08-01',
}

# Sets that are deliberately absent from sets.json, so the release-date
# backfill below neither adds them nor reports them as a gap.
# Mirrors SUPERSEDED_SETS in backend/core/prepare_card_data.py — M3 is a
# preview set fully superseded by POR (115 of 116 cards duplicated) and is
# dropped from the card database on purpose. Kept as a literal rather than
# an import: prepare_card_data pulls in the whole scraper-shared stack, and
# update_sets runs first in the weekly chain.
INTENTIONALLY_UNORDERED_SETS = {'M3'}

# Hardcoded fallback — used if live scraping fails. KEEP IN SYNC with
# data/sets.json: any new release that lands here also needs an entry
# below, or update_sets.py on a CI runner that fails to scrape (Cloudflare,
# DNS hiccup, table re-skinned) silently writes a sets.json missing the
# newest sets → prepare_card_data.py's chunker reads order 0 for those
# sets → cards land in legacy chunk → Deck Builder can't find them.
# That's how POR/M4 cards disappeared from the standard chunk on the
# 2026-05-03 auto-runs. Bump these whenever a new English-set rotation
# happens.
FALLBACK_SET_ORDER = {
    # Mega (2026)
    # 30C: Ordnungszahl aus data/sets.json uebernommen (158), nicht
    # geschaetzt — die Datei ist die Quelle, mit der dieser Rueckfall
    # laut Kommentar oben synchron bleiben soll.
    '30C': 158,
    # DA-4 (26.09.2026): M6A (30th Celebration) und MF (Premium Deck Set
    # Espeon & Umbreon) — JP-Sets, beide 16.09.2026 laut
    # limitlesstcg.com/cards/jp (gemessen 26.09.2026). Sie hatten ein
    # Datum, aber keine Ordnungszahl: backfill_order_from_release_dates()
    # stapelt nur, was NEUER als das neueste bekannte Set ist, und 30C
    # erschien am selben Tag — also blieben beide liegen und wurden jede
    # Woche gemeldet. Die Zahlen sind die, die derselbe Nachtrag vergeben
    # haette (Reihenfolge Datum, dann Kuerzel, oben aufgesetzt).
    'M6A': 159, 'MF': 160,
    'MEZ': 158, 'MEM': 157, 'M6': 156, 'PBL': 155,
    'CRI': 154, 'M5': 153,
    'M4': 152, 'POR': 151, 'ASC': 150, 'PFL': 149, 'MEG': 148, 'MEE': 147, 'MEP': 146,
    # Scarlet & Violet (2023-2025)
    'BLK': 145, 'WHT': 144, 'DRI': 143, 'JTG': 142, 'PRE': 141,
    'SSP': 140, 'SCR': 139, 'SFA': 138, 'TWM': 137, 'TEF': 136,
    'PAF': 135, 'PAR': 134, 'MEW': 133, 'OBF': 132, 'PAL': 131,
    'SVI': 130, 'SVE': 129, 'SVP': 128,
    # Sword & Shield (2020-2023)
    'CRZ': 127, 'SIT': 126, 'LOR': 125, 'PGO': 124, 'ASR': 123,
    'BRS': 122, 'FST': 121, 'CEL': 120, 'EVS': 119, 'CRE': 118,
    'BST': 117, 'SHF': 116, 'VIV': 115, 'CPA': 114, 'DAA': 113,
    'RCL': 112, 'SSH': 111, 'SWSH': 111, 'SP': 110, 'SWSHP': 110,
    'PR-SW': 110,
    # Sun & Moon (2017-2019)
    'CEC': 109, 'HIF': 108, 'UNM': 107, 'UNB': 106, 'DET': 105,
    'TEU': 104, 'LOT': 103, 'DRM': 102, 'CES': 101, 'FLI': 100,
    'UPR': 99, 'CIN': 98, 'SLG': 97, 'BUS': 96, 'GRI': 95,
    'SUM': 94, 'SMP': 93, 'PR-SM': 93,
    # XY (2014-2016)
    'EVO': 92, 'STS': 91, 'FCO': 90, 'GEN': 89, 'BKP': 88,
    'BKT': 87, 'AOR': 86, 'ROS': 85, 'DCR': 84, 'PRC': 83,
    'PHF': 82, 'FFI': 81, 'FLF': 80, 'XY': 79, 'KSS': 78,
    'XYP': 77, 'PR-XY': 77,
    # Black & White (2011-2013)
    'LTR': 76, 'PLB': 75, 'PLF': 74, 'PLS': 73, 'BCR': 72,
    'DRV': 71, 'DRX': 70, 'DEX': 69, 'NXD': 68, 'NVI': 67,
    'EPO': 66, 'BLW': 65, 'BWP': 64, 'PR-BLW': 64,
    # HeartGold & SoulSilver (2010-2011)
    'CL': 63, 'TM': 62, 'UD': 61, 'UL': 60, 'HS': 59, 'HSP': 58,
    'PR-HS': 58,
    # Diamond & Pearl / Platinum (2007-2010)
    'RM': 57, 'AR': 56, 'SV': 55, 'RR': 54, 'P9': 53, 'PL': 52,
    'SF': 51, 'P8': 50, 'LA': 49, 'MD': 48, 'P7': 47, 'GE': 46,
    'SW': 45, 'P6': 44, 'MT': 43, 'DP': 42, 'DPP': 41, 'PR-DP': 41,
    # EX (2003-2007)
    'P5': 40, 'PK': 39, 'DF': 38, 'CG': 37, 'P4': 36, 'HP': 35,
    'P3': 34, 'LM': 33, 'DS': 32, 'UF': 31, 'P2': 30, 'EM': 29,
    'DX': 28, 'TRR': 27, 'P1': 26, 'RG': 25, 'HL': 24, 'MA': 23,
    'DR': 22, 'SS': 21, 'RS': 20, 'NP': 19,
    # e-Card & WotC (1999-2003)
    'E3': 18, 'E2': 17, 'BG': 16, 'E1': 15, 'LC': 14, 'N4': 13,
    'N3': 12, 'SI': 11, 'N2': 10, 'N1': 9, 'G2': 8, 'G1': 7,
    'TR': 6, 'BS2': 5, 'FO': 4, 'JU': 3, 'BS': 2, 'WP': 1,
}



# ── DER RUECKFALL LERNT AUS DEM GESPEICHERTEN STAND (29.09.2026, SC-7) ──
#
# Die drei Tabellen darueber sind von Hand gepflegt. Beim Wechsel auf 30C
# (16.09.2026) verlangte test_formatfenster_riegel.py, dass sie den neuen
# Anker kennen — die Deploy-Kette stand vom 17. bis 20.09., bis Commit
# 6ffcd00 "Formatwechsel 30C: Rueckfalltabellen ..." sie von Hand
# nachzog. Beim naechsten Set waere es wieder so gewesen (gemessen mit
# scripts/simuliere_setwechsel.py). Hausi, 29.09.2026: "auf Dauer nichts
# mehr manuell".
#
# Wozu der Rueckfall da ist: faellt die Live-Erkennung aus, darf das
# Formatfenster nicht HINTER den Stand fallen, den es schon hat. Dieser
# Stand steht aber bereits in data/format_window.json — geschrieben vom
# letzten Lauf, der die Quelle erreicht hat, und durch Monotonie- und
# Ankerriegel geschuetzt. Der Rueckfall nimmt ihn deshalb dazu, statt zu
# warten, bis jemand ihn abschreibt. Die Tabellen bleiben als Grundstock
# fuer eine frische Installation ohne data/.
def _gespeicherte_anker(verzeichnis: str = None) -> tuple:
    """({EN-Set: Datum}, {JP-Set: Datum}) aus data/format_window.json.

    Leer, wenn die Datei fehlt oder unlesbar ist — dann gilt der
    Grundstock allein, der Stand von vorher."""
    pfad = os.path.join(verzeichnis or data_dir, 'format_window.json')
    try:
        with open(pfad, encoding='utf-8') as f:
            fw = json.load(f)
    except (OSError, ValueError):
        return {}, {}
    if not isinstance(fw, dict):
        return {}, {}
    en, jp = {}, {}
    for code_feld, datum_feld, ziel in (
            ('current_set', 'set_release_date', en),
            ('neuestes_set', 'neuestes_set_release_date', en),
            ('current_set_jp', 'jp_release_date', jp)):
        code = str(fw.get(code_feld) or '').strip().upper()
        datum = str(fw.get(datum_feld) or '').strip()
        if code and len(datum) == 10:
            ziel[code] = datum
    return en, jp


def rueckfall_release_dates(verzeichnis: str = None) -> dict:
    """FALLBACK_RELEASE_DATES plus die gespeicherten EN-Anker."""
    en, _ = _gespeicherte_anker(verzeichnis)
    return dict(FALLBACK_RELEASE_DATES, **en)


def rueckfall_jp_release_dates(verzeichnis: str = None) -> dict:
    """FALLBACK_JP_RELEASE_DATES plus der gespeicherte JP-Anker."""
    _, jp = _gespeicherte_anker(verzeichnis)
    return dict(FALLBACK_JP_RELEASE_DATES, **jp)


def rueckfall_set_order(verzeichnis: str = None) -> dict:
    """FALLBACK_SET_ORDER plus data/sets.json (die Datei gewinnt).

    sets.json schreibt main() in jedem Lauf; ein neues Set bekommt dort
    seine Ordnungszahl ueber backfill_order_from_release_dates()."""
    heraus = dict(FALLBACK_SET_ORDER)
    try:
        with open(os.path.join(verzeichnis or data_dir, 'sets.json'), encoding='utf-8') as f:
            gespeichert = json.load(f)
        if isinstance(gespeichert, dict):
            heraus.update({k: v for k, v in gespeichert.items() if isinstance(v, int)})
    except (OSError, ValueError):
        pass
    return heraus


def scrape_live_sets() -> dict:
    """
    Try to scrape sets from the Limitless TCG sets list page.
    Returns a dict {set_code: order_number} with newest sets = highest number,
    or empty dict if scraping fails.
    """
    # Only use the advanced search page – /sets returns 404
    urls_to_try = [
        "https://limitlesstcg.com/cards",               # main cards page (set list by era)
        "https://limitlesstcg.com/cards/advanced",      # has set dropdown with all codes
        "https://limitlesstcg.com/cards?display=list",
    ]

    set_codes_ordered = []  # ordered list, newest first (as shown on site)

    for url in urls_to_try:
        try:
            print(f"[Update Sets] Fetching: {url}")
            html = safe_fetch_html(url, timeout=15)
            if not html:
                print(f"[Update Sets]   No response from {url}")
                continue
            soup = BeautifulSoup(html, 'lxml')

            # Strategie 0: <span class="code"> — so zeichnet die Seite ihre
            # Set-Codes aus, und zwar in Erscheinungsreihenfolge, neuestes
            # zuerst:
            #     <a href="/cards/PBL"> … <span class="code annotation">PBL</span></a>
            #
            # Gemessen am 22.08.2026 an der echten Seite: 153 Codes von PBL
            # bis hinunter zu BS/JU/FO. Die beiden Strategien darunter
            # fanden davon NICHTS — die <select> auf der Seite sind
            # Sprach- und Bereichswahl (EN_US, JP_JP, CARDS, DECKS), und
            # eine Tabelle gibt es dort gar nicht mehr. Ergebnis im
            # Wochenlauf: "order scrape returned <10 sets", sets.json haengt
            # seither ganz an FALLBACK_SET_ORDER, und ein neues Set bekommt
            # seine Ordnungszahl nur noch ueber den Datums-Nachtrag.
            #
            # Derselbe Marker, den quick_check_latest_sets() im japanischen
            # Scraper seit jeher benutzt (span.code). Der EN-Zweig hat ihn
            # nie bekommen.
            found = []
            for span in soup.select('span.code'):
                val = span.get_text(strip=True).upper()
                if 2 <= len(val) <= 6 and val.replace('-', '').replace('_', '').isalnum():
                    if val not in found:
                        found.append(val)
            if len(found) >= 10:
                set_codes_ordered = found
                print(f"[Update Sets]   Found {len(found)} sets via span.code")
                break

            # Strategy 1: Look for <select> or <option> elements with set codes
            for select in soup.find_all('select'):
                opts = select.find_all('option')
                found = []
                for opt in opts:
                    val = (opt.get('value') or opt.get_text(strip=True) or '').strip().upper()
                    # Set codes: 2-6 chars, uppercase letters/digits, may contain hyphen
                    if 2 <= len(val) <= 6 and val.replace('-', '').replace('_', '').isalnum():
                        found.append(val)
                if len(found) >= 10:  # looks like a set dropdown
                    set_codes_ordered = found
                    print(f"[Update Sets]   Found {len(found)} sets in <select> dropdown")
                    break

            if set_codes_ordered:
                break

            # Strategy 2: Look for table rows with set code column
            rows = [tr for tr in soup.select("table tr") if tr.find("td")]
            found = []
            for row in rows:
                cells = row.find_all('td')
                if cells:
                    for cell in cells[:3]:
                        text = cell.get_text(strip=True).upper()
                        if 2 <= len(text) <= 6 and text.replace('-', '').isalnum():
                            found.append(text)
                            break
            if len(found) >= 10:
                set_codes_ordered = found
                print(f"[Update Sets]   Found {len(found)} sets in table rows")
                break

            # Strategy 3: Links to set detail pages  (/cards?set=XXX or /sets/XXX)
            found = []
            seen = set()
            for a in soup.find_all('a', href=True):
                href = a['href']
                for pattern in ['/sets/', '?set=', '&set=']:
                    if pattern in href:
                        part = href.split(pattern)[-1].split('&')[0].split('/')[0].strip().upper()
                        if 2 <= len(part) <= 6 and part.replace('-', '').isalnum() and part not in seen:
                            seen.add(part)
                            found.append(part)
                        break
            if len(found) >= 10:
                set_codes_ordered = found
                print(f"[Update Sets]   Found {len(found)} sets from links")
                break

        except Exception as e:
            print(f"[Update Sets]   Error with {url}: {e}")
            time.sleep(2)
            continue

    if not set_codes_ordered:
        return {}

    # Filter out obvious non-set-codes (ALL, EN, DE, etc.)
    # Also filter era-header codes that Limitless uses in dropdowns but which
    # COLLIDE with actual old EN set codes (e.g. SV = Supreme Victors 2009,
    # BW = conflates with BLW, SM = conflates with SUM, SS = Skyridge, etc.)
    ERA_HEADERS = {'SV', 'SM', 'XY', 'BW', 'SS', 'SWSH', 'HS', 'DP', 'PL', 'EX'}
    skip = {'ALL', 'EN', 'DE', 'FR', 'ES', 'IT', 'PT', 'JA', 'KO', 'JP', ''} | ERA_HEADERS
    # Also skip pure year labels like 2024, 2025
    set_codes_ordered = [s for s in set_codes_ordered if s not in skip and not (len(s) == 4 and s.isdigit())]

    # Deduplicate while preserving order
    seen = set()
    unique = []
    for s in set_codes_ordered:
        if s not in seen:
            seen.add(s)
            unique.append(s)

    # Assign order numbers: site shows newest first → first in list = highest number
    result = {}
    for i, code in enumerate(reversed(unique)):  # reversed → oldest=1, newest=len(unique)
        result[code] = i + 1

    return result


def scrape_release_dates() -> dict:
    """
    Try to parse {set_code: release_date_iso} from limitlesstcg.com/cards.

    The cards index renders one row per set with a release date column;
    we sniff for "set_code … YYYY-MM-DD" or "set_code … Month DD, YYYY"
    patterns near each detected set link. Best-effort — returns the
    subset that parsed cleanly. Missing dates fall back to
    FALLBACK_RELEASE_DATES.
    """
    out = {}
    try:
        html = safe_fetch_html("https://limitlesstcg.com/cards", timeout=15)
        if not html:
            return out
        soup = BeautifulSoup(html, 'lxml')
        _parse_release_table(soup, out)
    except Exception as e:
        print(f"[Update Sets] Release-date scrape failed: {e}")
    return out


# Pre-compiled — used by both EN and JP scrapers.
# /cards/jp/M4 must capture "M4", not the literal "jp" segment, so the
# alternation matches `/cards/` with an optional `jp/` (or any other
# region segment) before the actual code. Same trick for /sets/jp/...
# in case Limitless ever moves to that prefix.
_CODE_LINK_RE = re.compile(
    r'(?:/cards/(?:jp/|en/)?|/sets/(?:jp/|en/)?|[?&]set=)([A-Z0-9-]{2,6})(?:[/?#]|$)',
    re.IGNORECASE,
)


def _parse_release_table(soup, out: dict) -> None:
    """Shared parser for both /cards (EN) and /cards/jp (JP).

    Limitless's current layout (verified live 2026-05-05) renders one
    <tr> per set with five cells:
      cell[0]  Set name + code, e.g. "Perfect Order POR" with an
               anchor pointing at /cards/POR
      cell[1]  Release date in compact "DD MMM YY" form, e.g. "27 Mar 26"
      cell[2]  Card-count + completion percentage
      cell[3]  USD price, anchor → tcgplayer
      cell[4]  EUR price, anchor → cardmarket

    Older layouts (and /cards/jp at one point) put both name and code
    in a single token-sized cell; we keep a fallback path that scans
    cell text for a 2-6-character all-caps token. Anchor-href is
    preferred because cell[0] currently combines a multi-word name
    with the code and a length check on the whole text would skip it.
    """
    # Pass 1 — table rows with the code-from-anchor + date-from-cell[1] pattern.
    for row in soup.select('tr'):
        cells = row.find_all('td')
        if len(cells) < 2:
            continue
        code = ''
        # Try anchor-href first (works for any code length, even when
        # the cell text combines name + code).
        for a in cells[0].find_all('a', href=True):
            m = _CODE_LINK_RE.search(a['href'])
            if m:
                code = m.group(1).upper()
                break
        # Fallback: trailing token of cell[0] text — Limitless renders
        # the code as the last whitespace-separated token of the name
        # cell (e.g. "Perfect Order POR" → "POR").
        if not code:
            tokens = cells[0].get_text(' ', strip=True).split()
            for tok in reversed(tokens):
                t = tok.strip().upper()
                if 2 <= len(t) <= 6 and t.replace('-', '').isalnum() and not t.isdigit():
                    code = t
                    break
        if not code:
            continue
        # Date from cell[1] preferentially, fall back to whole-row text
        # so layouts that put the date in a different column still work.
        iso = _extract_iso_date(cells[1].get_text(' ', strip=True))
        if not iso:
            iso = _extract_iso_date(row.get_text(' ', strip=True))
        if iso:
            out.setdefault(code, iso)

    # Pass 2 — anchor sweep. Catches future Limitless layouts that ditch
    # the <table> wrapper.
    for a in soup.find_all('a', href=True):
        m = _CODE_LINK_RE.search(a['href'])
        if not m:
            continue
        code = m.group(1).upper()
        if code in out:
            continue
        container = a.find_parent(['li', 'div', 'tr']) or a.parent
        if not container:
            continue
        iso = _extract_iso_date(container.get_text(' ', strip=True))
        if iso:
            out[code] = iso


def scrape_jp_release_dates() -> dict:
    """JP twin of scrape_release_dates — same parser, different URL.
    Returns {code: iso_date} from limitlesstcg.com/cards/jp."""
    out = {}
    try:
        html = safe_fetch_html("https://limitlesstcg.com/cards/jp", timeout=15)
        if not html:
            return out
        soup = BeautifulSoup(html, 'lxml')
        _parse_release_table(soup, out)
    except Exception as e:
        print(f"[Update Sets] JP release-date scrape failed: {e}")
    return out


# DATEIEN, DIE EINE ROTATION AUF DIE KOPFZEILE LEERT (WZ-51, 20.11.2026).
# Auf Modulebene, damit der Schrumpf-Waechter (scripts/schrumpf_waechter.py)
# dieselbe Liste liest, statt eine Abschrift zu fuehren: er laesst genau
# diese Dateien schrumpfen, wenn im selben Lauf die Rotation stattfand.
CITY_LEAGUE_ROTATION_DATEIEN = (
    'city_league_analysis.csv',
    'city_league_archetypes.csv',
    'city_league_archetypes_comparison.csv',
    'city_league_archetypes_deck_stats.csv',
    'city_league_analysis_past.csv',
    'city_league_archetypes_past.csv',
    'city_league_archetypes_past_comparison.csv',
    'city_league_archetypes_past_deck_stats.csv',
)
# SC-68 (22.12.2026): die Rotation setzt auch die Merkliste des
# Vergangenheits-Scrapers zurueck. Sie wird nicht auf eine Kopfzeile
# gekuerzt, sondern auf eine leere Liste geschrieben — deshalb eine eigene
# Liste. Der Schrumpf-Waechter liest sie ebenfalls: hielt er die alte
# Merkliste fest, uebersprang der naechste Lauf jedes Turnier als „schon
# geholt" und city_league_analysis_past.csv blieb leer.
CITY_LEAGUE_ROTATION_MERKLISTEN = (
    'city_league_analysis_past_scraped.json',
)
CURRENT_META_ROTATION_DATEIEN = (
    'current_meta_card_data.csv',
    'online_tournament_dated_cards.csv',
    # labs_tournament_decks.csv = live Major Day-2 data feeding
    # app-meta-call.js. Holds the 4-or-so most recent regionals
    # (currently Prague/LA/Utrecht/Campinas, all POR-format).
    # Once a new English set rotates in, those regionals are
    # still legal in person (until in_person_legal_date) but
    # they're playing the PREVIOUS format's cards. Clearing this
    # file means the live Major view shows "no current data"
    # until new-format regionals happen — preferable to silently
    # mixing previous-format Major lists into the deck-builder's
    # current-format suggestions. Per-meta historical archives
    # (tournament_cards_data_cards_*.csv chunks) are NOT touched
    # here — those are the Past Meta browser's permanent record.
    'labs_tournament_decks.csv',
)

# DAS JAPANISCHE FORMAT DREHT NUR EINE ERWEITERUNG (WZ-51, 20.11.2026).
#
# Am 13.11.2026 erschien bei Limitless "Special Deck Set MEGA" (Code MG,
# 38 Karten). _pick_current_set() nimmt einfach das juengste Datum — MG
# wurde current_set_jp, der Wochenlauf vom 20.11. rotierte die City League
# (Daten ab 16.09. ins Archiv, "aktuell" nur noch 7 Tage) und das Tor brach
# an drei Pruefungen ab, die "M<n>" erwarten (tests/python/test_proxy_praefixe.py).
# Fuer EN verhindert der Ankerriegel (anker_belegt) dasselbe; fuer JP gab es
# nichts. Die JP-Erweiterungen heissen M<n> mit optionalem Buchstaben (M1L,
# M1S, M2a, M6, M6a); Decksets, Starter und Sammelpakete nicht (MC, MP1,
# MEE, MEM, MEZ, MF, MG — gelesen von limitlesstcg.com/cards/jp am 20.11.).
JP_ERWEITERUNG = re.compile(r"M\d{1,2}[A-Za-z]?")


def _pick_current_jp_set(release_dates: dict) -> str:
    """Wie _pick_current_set, aber nur unter den JP-Erweiterungen.

    Steht keine einzige Erweiterung im Verzeichnis (Rueckfalltabelle ohne
    M-Sets), bleibt es beim alten Verhalten — lieber ein Format als keins."""
    nur = {c: d for c, d in (release_dates or {}).items()
           if JP_ERWEITERUNG.fullmatch(str(c or ''))}
    gewaehlt = _pick_current_set(nur) or _pick_current_set(release_dates)
    _warne_fremdes_jp_set(release_dates, gewaehlt)
    return gewaehlt


# SC-62 (20.11.2026): Bringt Japan eine neue Serie mit anderem Kuerzel
# (z. B. "N1"), bliebe current_set_jp STILL auf dem letzten M-Set stehen.
# Die bekannten Nicht-Erweiterungen (Decksets, Starter, Sammelpakete) sind
# benannt; jedes andere juengere Kuerzel wird laut gemeldet.
JP_KEINE_ERWEITERUNG = re.compile(r"(MC|MP\d*|MEE|MEM|MEZ|MF|MG)")


def _warne_fremdes_jp_set(release_dates: dict, gewaehlt: str) -> list:
    today = datetime.date.today().isoformat()
    stand = (release_dates or {}).get(gewaehlt) or ""
    fremd = sorted(c for c, d in (release_dates or {}).items()
                   if d and stand and stand < d <= today
                   and not JP_ERWEITERUNG.fullmatch(str(c or ''))
                   and not JP_KEINE_ERWEITERUNG.fullmatch(str(c or '')))
    for c in fremd:
        print(f"::warning::update_sets: JP-Set {c} ({release_dates[c]}) ist juenger als "
              f"{gewaehlt}, passt aber nicht zum Muster M<n>[Buchstabe] — neue Serie? "
              f"Dann JP_ERWEITERUNG in backend/core/update_sets.py erweitern (SC-62).",
              flush=True)
    return fremd


def _pick_current_set(release_dates: dict) -> str:
    """Return the set code with the latest release_date that's <= today.
    Empty string when no qualifying entry exists.

    Used to auto-detect the active rotation anchor without touching
    scraper_settings.json — a fully unattended weekly run can refresh
    `current_set` and `current_set_jp` purely from the live or fallback
    release-date dict."""
    today = datetime.date.today().isoformat()
    candidates = [(code, iso) for code, iso in release_dates.items() if iso and iso <= today]
    if not candidates:
        return ''
    candidates.sort(key=lambda x: x[1], reverse=True)
    return candidates[0][0]


def neuestes_set_felder(release_dates: dict) -> dict:
    """Die zwei Felder, die sagen, was zuletzt ERSCHIENEN ist.

    Nicht zu verwechseln mit `current_set`. Der Unterschied ist der
    Ankerriegel (`anker_belegt`): `current_set` wechselt erst, wenn
    echte Turnierlisten das neue Set belegen — ein Sammelset wie 30C
    dreht es womoeglich nie. Das ist fuer das FORMAT genau richtig und
    fuer die Frage "was ist neu im Laden" genau falsch.

    Die Oberflaeche braucht beides: der Filter „Neues Set" in den
    meistgespielten Karten (js/app-tier-meta.js) zeigt das zuletzt
    erschienene Set, jede formatabhaengige Ansicht das laufende.

    `neues_set_filter_ab` ist das Erscheinungsdatum plus EIN Tag —
    Anweisung des Betreibers vom 16.09.2026: am Erscheinungstag selbst
    steht noch das vorherige Set da. Das Feld wird hier ABGELEITET
    statt in der Oberflaeche gerechnet, damit die Karenz an einer
    Stelle steht und nachgeprueft werden kann.

    Leeres dict, wenn sich nichts aufloesen laesst — der Aufrufer
    schreibt dann nichts, statt eine Luecke zu behaupten.
    """
    code = _pick_current_set(release_dates or {})
    if not code:
        return {}
    datum = (release_dates or {}).get(code, '')
    if not datum:
        return {}
    return {
        'neuestes_set':              code,
        'neuestes_set_release_date': datum,
        'neues_set_filter_ab':       _add_days(datum, 1),
    }


def aktualisiere_neuestes_set(format_window_path: str,
                              release_dates: dict = None) -> bool:
    """Die drei Felder aus `neuestes_set_felder()` nachtragen — AUCH
    wenn `write_format_window()` abgebrochen hat.

    WARUM EIGENS: write_format_window() schreibt bei einem nicht
    belegten Formatwechsel GAR NICHTS und gibt '' zurueck. Das ist
    richtig fuer das Formatfenster — und genau der Fall, in dem das
    neu erschienene Set bekannt werden muss: ein Sammelset kommt durch
    den Ankerriegel nicht durch, steht aber trotzdem im Laden. Ohne
    diesen Nachtrag bliebe `neuestes_set` bei jedem geblockten Wechsel
    auf dem alten Stand stehen.

    Schreibt NUR diese drei Felder und laesst alles andere in Ruhe.
    Ein Ruecksprung auf ein aelteres Erscheinungsdatum wird abgelehnt
    (derselbe Monotonieriegel wie beim Formatfenster).
    """
    # Der Rueckfall aus DEMSELBEN Ordner wie die Datei, die hier
    # fortgeschrieben wird — nicht aus dem Modul-Datenordner. Gemessen
    # mit scripts/simuliere_setwechsel.py: sonst zog ein Aufruf auf einer
    # fremden Datei (Tests, tmp) das neueste Set des echten data/ herein.
    felder = neuestes_set_felder(dict(
        rueckfall_release_dates(os.path.dirname(os.path.abspath(format_window_path))),
        **(release_dates or {})))
    if not felder:
        print("[Update Sets] ! neuestes Set nicht aufloesbar — Felder bleiben, wie sie sind")
        return False
    try:
        with open(format_window_path, encoding='utf-8') as f:
            vorhanden = json.load(f)
    except (OSError, ValueError) as e:
        print(f"[Update Sets] ! {format_window_path} nicht lesbar ({e}) — "
              f"neuestes_set nicht nachgetragen")
        return False
    alt = str(vorhanden.get('neuestes_set_release_date') or '')
    neu = str(felder.get('neuestes_set_release_date') or '')
    if alt and neu < alt:
        print(f"::error::update_sets: neuestes_set wuerde von "
              f"{vorhanden.get('neuestes_set')} ({alt}) auf "
              f"{felder.get('neuestes_set')} ({neu}) zurueckfallen — nicht geschrieben.")
        return False
    if all(str(vorhanden.get(k) or '') == str(v) for k, v in felder.items()):
        return False
    vorhanden.update(felder)
    try:
        with open(format_window_path, 'w', encoding='utf-8') as f:
            json.dump(vorhanden, f, indent=2, ensure_ascii=False)
            f.write('\n')
    except OSError as e:
        print(f"[Update Sets] ! {format_window_path} nicht schreibbar ({e})")
        return False
    print(f"[Update Sets] neuestes_set -> {felder['neuestes_set']} "
          f"({felder['neuestes_set_release_date']}, Filter ab "
          f"{felder['neues_set_filter_ab']})")
    return True


# Wie viele VERSCHIEDENE Karten eines Sets im echten Standardfeld
# gespielt werden muessen, damit es als Rotationsanker durchgeht.
#
# GEMESSEN am 08.09.2026 an data/online_api_cards_TEF-PBL.csv
# (257.116 Zeilen aus 186 Turnieren):
#
#   PBL, ein echtes Hauptset, am TAG NACH dem Erscheinen:  40 Karten
#   die kleinsten vertretenen Sets im ganzen Bestand:
#     SVI 2 · MEP 3 · SVP 4 · MEE 8    (Promos und Mini-Sets)
#     SFA 27 · PRE 31 · BLK 34         (echte Erweiterungen)
#
# Zwischen 8 und 27 liegt der Graben. 25 sitzt darin, mit Abstand nach
# beiden Seiten, und ist keine geratene Zahl.
ANKER_MIN_KARTEN = 25


# Wie viele VERSCHIEDENE Turniere den Formatschluessel tragen muessen,
# damit er als Rotationsanker durchgeht — das zweite Tor neben
# ANKER_MIN_KARTEN.
#
# Zwei, nicht eins: ein einzelnes falsch beschriftetes Turnier darf das
# Format des ganzen Bestandes nicht umlegen. Zwei unabhaengige sind
# keine Panne mehr, sondern eine Entscheidung von Limitless.
#
# Erreichbar ist die Zahl schnell: online ist ein Set mit dem
# Erscheinen legal, und data/online_api_cards_TEF-PBL.csv fuehrt heute
# 198 Turniere. Ein echtes Hauptset sammelt zwei binnen eines Tages.
ANKER_MIN_TURNIERE = 2


def _turniere_je_format(data_dir: str) -> dict:
    """{Formatschluessel: Zahl verschiedener Turniere, die ihn tragen}.

    Quelle ist die Spalte `meta` der Turnierzeilen. Die kommt von
    Limitless selbst (tournament_scraper_JH.py:602 — `api_format or
    "Past Meta"`), NICHT aus data/format_window.json. Genau darum
    taugt sie als Tor: sie sagt uns, wie das Feld das Format nennt,
    unabhaengig davon, was wir gerade glauben.

    Gelesen werden beide Bestaende, die eine solche Spalte fuehren:
      data/tournament_cards_data_cards_<FORMAT>.csv   (Praesenz)
      data/online_api_cards_<FORMAT>.csv              (online)

    Leeres dict heisst "keine Auskunft", nicht "kein Turnier".
    """
    heraus: dict = {}
    try:
        namen = [n for n in os.listdir(data_dir)
                 if (n.startswith('tournament_cards_data_cards_')
                     or n.startswith('online_api_cards_')) and n.endswith('.csv')]
    except OSError:
        return {}
    for name in namen:
        try:
            with open(os.path.join(data_dir, name), encoding='utf-8-sig', newline='') as f:
                for zeile in csv.DictReader(f, delimiter=';'):
                    schluessel = (zeile.get('meta') or '').strip().upper()
                    tid = (zeile.get('tournament_id') or '').strip()
                    if schluessel and tid:
                        heraus.setdefault(schluessel, set()).add(tid)
        except (OSError, csv.Error):
            continue
    return {k: len(v) for k, v in heraus.items()}


def _gespielte_karten_je_set(data_dir: str) -> dict:
    """{Set-Code: Zahl verschiedener im Feld gespielter Karten}.

    Quelle sind die Kartenzeilen des Limitless-API-Laufs
    (data/online_api_cards_*.csv). Fehlen sie, kommt ein leeres dict
    zurueck — der Aufrufer behandelt das als "keine Auskunft", nicht
    als "kein Set gespielt".
    """
    heraus: dict = {}
    try:
        namen = [n for n in os.listdir(data_dir)
                 if n.startswith('online_api_cards_') and n.endswith('.csv')]
    except OSError:
        return {}
    for name in namen:
        try:
            with open(os.path.join(data_dir, name), encoding='utf-8', newline='') as f:
                for zeile in csv.DictReader(f, delimiter=';'):
                    code = (zeile.get('set') or '').strip().upper()
                    nummer = (zeile.get('number') or '').strip()
                    if code and nummer:
                        heraus.setdefault(code, set()).add(nummer)
        except (OSError, csv.Error):
            continue
    return {k: len(v) for k, v in heraus.items()}


def anker_belegt(data_dir: str, set_code: str, oldest_legal: str = '') -> tuple:
    """Ist `set_code` durch echte Turnierdaten als Rotationsanker belegt?

    Gibt (belegt, zahl, grund) zurueck.

    ZWEI TORE, ODER-VERKNUEPFT
    --------------------------
    1. KARTEN — werden >= ANKER_MIN_KARTEN verschiedene Karten des Sets
       im Feld gespielt? (seit 08.09.2026)
    2. TURNIERE — tragen >= ANKER_MIN_TURNIERE Turniere den fertigen
       Formatschluessel <oldest_legal>-<set_code> in ihrer Spalte
       `meta`? (seit 11.09.2026)

    Warum das zweite Tor dazukam: Tor 1 fragt, ob das Feld die KARTEN
    spielt. Das ist ein guter Stellvertreter, aber es ist nicht die
    Frage. Die Frage ist, ob das Feld unter diesem FORMAT spielt — und
    darauf gibt es eine direkte Antwort, weil Limitless jedes Turnier
    selbst mit seinem Format beschriftet.

    Der Unterschied ist nicht theoretisch. Faellt Tor 1 aus (ein Set,
    dessen Karten sich langsam durchsetzen), schrieben die Scraper
    trotzdem schon Dateien unter dem neuen Schluessel — sie benennen
    nach `meta`, nicht nach format_window.json. Die Seite haette dann
    weiter das alte Format gelesen, waehrend die frischen Daten unter
    dem neuen landen: zwei Bestaende, und der angezeigte friert ein.
    Tor 2 schliesst genau diese Luecke.

    Umgekehrt bleibt der Schutz stehen, um den es urspruenglich ging:
    ein Sammlerset, das den legalen Kartenpool nicht veraendert,
    bekommt von Limitless gar keinen eigenen Formatschluessel — es
    kommt also durch KEINES der beiden Tore.

    WARUM ES DIESEN RIEGEL GIBT
    ---------------------------
    `_pick_current_set()` nimmt schlicht das Set mit dem juengsten
    Erscheinungsdatum. Es unterscheidet ein Hauptset nicht von einem
    Sammler- oder Promoset — und am 16.09.2026 erscheint "30th
    Celebration", ein Sonderset. Ohne diesen Riegel waere daraus am
    naechsten Wochenlauf (Fr, 18.09.) ein Formatschluessel `TEF-30C`
    geworden, den keine einzige Chunkdatei traegt: jede
    formatabhaengige Ansicht haette ins Leere gegriffen — acht Tage
    vor dem Turnier in Frankfurt am 26.09.

    Der Riegel ist bewusst KEINE gepflegte Ausnahmeliste. Er fragt die
    Wirklichkeit: spielt das Feld dieses Set? Ein echtes Hauptset
    beantwortet das binnen eines Tages selbst (PBL: 40 Karten am
    18.07., einen Tag nach Erscheinen). Ein Sammlerset, das das Format
    nicht bewegt, beantwortet es nie — und wenn doch, dann ist der
    Formatwechsel richtig.
    """
    code = (set_code or '').strip().upper()
    if not code:
        return (False, 0, 'kein Set-Code')

    # Tor 2 zuerst: die direkte Antwort schlaegt den Stellvertreter.
    aeltestes = (oldest_legal or '').strip().upper()
    turniere = 0
    if aeltestes:
        schluessel = f'{aeltestes}-{code}'
        turniere = _turniere_je_format(data_dir).get(schluessel, 0)
        if turniere >= ANKER_MIN_TURNIERE:
            return (True, turniere,
                    f'{turniere} Turniere tragen bereits das Format {schluessel}')

    gezaehlt = _gespielte_karten_je_set(data_dir)
    if not gezaehlt:
        # Keine Auskunft ist keine Ablehnung: laeuft das Projekt ohne
        # die API-Kartendateien, bleibt es beim alten Verhalten.
        return (True, -1, 'keine Kartendaten vorhanden — Riegel ausgesetzt')
    n = gezaehlt.get(code, 0)
    if n >= ANKER_MIN_KARTEN:
        return (True, n, f'{n} verschiedene Karten im Feld')

    nachsatz = ''
    if aeltestes:
        nachsatz = (f'; {turniere} Turniere unter {aeltestes}-{code} '
                    f'(noetig: {ANKER_MIN_TURNIERE})')
    return (False, n, f'nur {n} verschiedene Karten im Feld '
                      f'(noetig: {ANKER_MIN_KARTEN}){nachsatz}')


def _extract_iso_date(text: str) -> str:
    """Pull a YYYY-MM-DD date out of free text. Accepts ISO and a few
    common English/German formats. Returns '' on no match.

    Limitless's /cards listing emits dates in compact "DD MMM YY"
    form (e.g. "27 Mar 26") with neither commas nor 4-digit years —
    that format MUST stay first in the regex chain because the older
    "Mar 27, 2026" matcher would mis-parse "27 Mar 26" as "Mar 26"
    (= empty day) when run first.
    """
    if not text:
        return ''
    months = {
        'jan': '01', 'feb': '02', 'mar': '03', 'apr': '04', 'may': '05', 'jun': '06',
        'jul': '07', 'aug': '08', 'sep': '09', 'oct': '10', 'nov': '11', 'dec': '12',
    }

    # Limitless /cards table format: "27 Mar 26" or "27 Mar 2026"
    # (day first, short month name, 2- or 4-digit year, no commas).
    m = re.search(
        r'\b(\d{1,2})\s+(jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)[a-z]*\s+(\d{2,4})\b',
        text, re.IGNORECASE
    )
    if m:
        day = int(m.group(1))
        mon = months[m.group(2).lower()[:3]]
        year = m.group(3)
        if len(year) == 2:
            # "20" + yy is wrong for the WotC era: Limitless lists Base Set
            # as "9 Jan 99", which became 2099-01-09 in sets_metadata.json
            # (same for Jungle and Fossil). Pivot one year past today so
            # every plausible future release still reads as 20YY.
            pivot = (datetime.date.today().year % 100) + 1
            century = '20' if int(year) <= pivot else '19'
            year = century + year
        return f"{year}-{mon}-{day:02d}"

    # ISO: 2026-03-27
    m = re.search(r'\b(20\d{2})-(\d{2})-(\d{2})\b', text)
    if m:
        return f"{m.group(1)}-{m.group(2)}-{m.group(3)}"

    # English month-first: March 27, 2026 / Mar 27 2026
    m = re.search(
        r'\b(jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)[a-z]*\s+(\d{1,2}),?\s+(20\d{2})',
        text, re.IGNORECASE
    )
    if m:
        return f"{m.group(3)}-{months[m.group(1).lower()[:3]]}-{int(m.group(2)):02d}"
    return ''


def _read_current_set_from_settings() -> str:
    """Pick the live set code from config/scraper_settings.json. Returns
    '' on any error so callers can fall back gracefully.

    Walks the known paths in priority order so legacy schemas keep
    working: the unified config currently stores the set under
    limitless_online.set and (redundantly) under
    current_meta_analysis.sources.limitless_online.format_filter."""
    path = os.path.join(_CONFIG_DIR, 'scraper_settings.json')
    try:
        with open(path, 'r', encoding='utf-8') as f:
            cfg = json.load(f)
    except Exception as e:
        print(f"[Update Sets] Could not read scraper_settings.json: {e}")
        return ''

    # Try canonical paths in order
    candidates = [
        cfg.get('limitless_online', {}).get('set'),
        cfg.get('current_meta_analysis', {})
            .get('sources', {})
            .get('limitless_online', {})
            .get('format_filter'),
        cfg.get('current_meta_analysis', {}).get('set'),  # legacy
    ]
    for c in candidates:
        if c:
            return str(c).strip()
    return ''


def _add_days(iso_date: str, days: int) -> str:
    """Add `days` calendar days to a YYYY-MM-DD string. Returns '' on
    parse error so the caller can decide to skip the dependent field."""
    try:
        dt = datetime.date.fromisoformat(iso_date)
        return (dt + datetime.timedelta(days=days)).isoformat()
    except Exception:
        return ''


def backfill_order_from_release_dates(sets_order: dict, release_dates: dict,
                                      jp_release_dates: dict = None) -> list:
    """Give brand-new sets an order number from their release date.

    Why this exists: the two scrapes on limitlesstcg.com fail
    independently, and in practice only the ORDER one fails. The
    2026-07-25 weekly run logged

        [Update Sets]   Found 28 sets in <select> dropdown
        [Update Sets] Live scraping returned insufficient data.
        [Update Sets] Using hardcoded fallback SET_ORDER.
        [Update Sets] Scraped 143 EN release dates from live site.

    so sets.json was written straight from FALLBACK_SET_ORDER — 162
    entries, byte-identical to the dict in this file — while
    format_window.json correctly picked up PBL from the release-date
    scrape. PBL therefore had no order, which means: prepare_card_data's
    chunker reads order 0 and bins every PBL card into the legacy chunk,
    the Deck Builder can't find them, and the frontend's setOrderMap
    sorts them last. That is the "new set is not picked up
    automatically" symptom — the fallback is silent, so nothing ever
    reported it.

    The release-date scrape is the reliable one, so we use it: any set
    that has a release date but no order and is NEWER than every dated
    set we already know gets stacked on top in date order.

    Deliberately conservative — a set with a date OLDER than the newest
    known set is NOT inserted. Guessing a position inside the existing
    order would silently re-bin cards between the standard and legacy
    chunks. Those are returned to the caller so they get reported
    instead of repaired (see data/_consumers.md).

    Returns the list of codes that were skipped for that reason.
    """
    jp_release_dates = jp_release_dates or {}
    dates = {}
    dates.update(rueckfall_release_dates())
    dates.update(rueckfall_jp_release_dates())
    dates.update(jp_release_dates)
    dates.update(release_dates or {})   # live EN wins

    # An announced-but-unreleased set must not take the top order slot:
    # the chunker would treat it as the newest standard-legal set.
    today = datetime.date.today().isoformat()

    # Newest release date among the sets that already have an order.
    # Future dates are excluded on purpose — a single bad date would
    # otherwise raise the bar above every real release and block the
    # whole backfill. That is not hypothetical: BS / JU / FO carried
    # 2099 dates from the two-digit-year bug fixed in _extract_iso_date.
    known_newest = max((d for d in (dates.get(c, '') for c in sets_order)
                        if d and d <= today), default='')
    if not known_newest:
        return []
    missing = [(dates[c], c) for c in dates
               if c and c not in sets_order and dates.get(c) and dates[c] <= today
               and c.upper() not in INTENTIONALLY_UNORDERED_SETS]
    skipped_older = [c for d, c in sorted(missing) if d <= known_newest]
    to_add = sorted((d, c) for d, c in missing if d > known_newest)

    next_order = max(sets_order.values(), default=0)
    for rel, code in to_add:
        next_order += 1
        sets_order[code] = next_order
        print(f"[Update Sets] + New set {code} ({rel}) → order {next_order} "
              f"(derived from release date, order scrape had no entry)")
    if skipped_older:
        print(f"[Update Sets] ! {len(skipped_older)} dated set(s) have no order and are "
              f"older than {known_newest}; NOT inserted: {', '.join(sorted(skipped_older)[:12])}")
    return skipped_older


SETS_OHNE_ORDNUNG_GRUNDSTAND = os.path.join(
    os.path.dirname(os.path.abspath(__file__)), '..', '..',
    'data', '_sets_ohne_ordnung.json')


def melde_sets_ohne_ordnung(skipped_older):
    """Nur NEUE Sets ohne Ordnungszahl melden, nicht den Altbestand.

    WARUM
    -----
    Der Lauf meldete bei jedem Durchgang dieselben 239 Sets: alte
    japanische Serien (BKB, BKC, BKR, BKV, BKW, BKZ ...) und Promos aus
    der Zeit vor der Ordnungstabelle. Die Zahl aendert sich nicht, die
    Warnung kam trotzdem jedes Mal — und genau daran gewoehnt man sich.
    Die Regel des Projekts dazu steht in CLAUDE.md:

        "Absolute quality thresholds produce noise here. Detect *change*
         against a baseline instead."

    Gemessen am 10.09.2026: 239 Sets, alle aelter als 2026-07-31, seit
    Wochen unveraendert. Ein neues Set in dieser Liste waere dagegen ein
    echter Befund — dann fehlt einer aktuellen Serie die Ordnungszahl,
    und ihre Karten landen im Legacy-Block, wo der Deckbauer sie nicht
    findet. Genau das soll die Warnung fangen.

    Der Grundstand legt sich beim ersten Lauf selbst an. Danach meldet
    diese Funktion ausschliesslich, was seither dazugekommen ist.

    Rueckgabe: die Codes, die NEU sind (leer, wenn nichts dazukam).
    """
    aktuell = sorted({str(c).upper() for c in (skipped_older or [])})
    pfad = os.path.abspath(SETS_OHNE_ORDNUNG_GRUNDSTAND)
    try:
        with open(pfad, encoding='utf-8') as fh:
            grundstand = json.load(fh) or {}
    except (OSError, ValueError):
        grundstand = None

    if grundstand is None:
        # Erster Lauf: anlegen, nichts melden. Ein Grundstand, der sich
        # selbst als Befund meldet, waere beim ersten Mal 239 Warnungen.
        os.makedirs(os.path.dirname(pfad), exist_ok=True)
        with open(pfad, 'w', encoding='utf-8') as fh:
            json.dump({
                "_hinweis": ("Sets mit Erscheinungsdatum, aber ohne Ordnungszahl. "
                             "Altbestand — wird NICHT gemeldet. Nur was hier fehlt, "
                             "loest eine Warnung aus. Siehe melde_sets_ohne_ordnung() "
                             "in backend/core/update_sets.py."),
                "angelegt_am": datetime.date.today().isoformat(),
                "codes": aktuell,
            }, fh, indent=2, ensure_ascii=False, sort_keys=False)
        print(f"[Update Sets] Grundstand angelegt: {len(aktuell)} Sets ohne "
              f"Ordnungszahl in {pfad}")
        return []

    bekannt = {str(c).upper() for c in (grundstand.get('codes') or [])}
    neu = [c for c in aktuell if c not in bekannt]
    weg = sorted(bekannt - set(aktuell))
    print(f"[Update Sets] Sets ohne Ordnungszahl: {len(aktuell)} "
          f"({len(bekannt)} im Grundstand, {len(neu)} neu, {len(weg)} nicht mehr dabei)")
    if weg:
        # Kein Fehler: ein Set aus dem Altbestand hat eine Ordnungszahl
        # bekommen. Nur damit es jemand sieht.
        print(f"[Update Sets] + Nicht mehr ohne Ordnung: {', '.join(weg[:12])}")
    return neu


def write_sets_metadata(sets_order: dict, release_dates: dict,
                        jp_release_dates: dict = None) -> str:
    """Combine order + release date into sets_metadata.json. Returns
    the output path for downstream logging.

    Both EN and JP release dates merge into the same code → date map
    because EN and JP set codes never collide (POR vs M3 vs M4 etc.),
    so the lookup chain is: EN-live → JP-live → EN-fallback →
    JP-fallback. Without JP merged in, JP-only codes (M3 / M4 / MC /
    MP1) would stay with empty release_date and the chunker downstream
    would treat them as order=0 and bin them into legacy."""
    jp_release_dates = jp_release_dates or {}
    rueckfall_en = rueckfall_release_dates()
    rueckfall_jp = rueckfall_jp_release_dates()
    metadata = {}
    for code, order in sets_order.items():
        rel = (
            release_dates.get(code)
            or jp_release_dates.get(code)
            or rueckfall_en.get(code)
            or rueckfall_jp.get(code)
            or ''
        )
        metadata[code] = {'order': order, 'release_date': rel}
    out_path = os.path.join(data_dir, 'sets_metadata.json')
    with open(out_path, 'w', encoding='utf-8') as f:
        json.dump(metadata, f, indent=2, sort_keys=True, ensure_ascii=False)
    return out_path


def _derive_oldest_legal_set(data_dir: str, current_set: str) -> str:
    """OLDEST half of the most-recently-closed rotation key.

    Walks tournament_cards_manifest.json's chunk_dates, drops the
    rotation whose NEWEST half is the current_set (= the just-rotated-
    in window), picks the rotation with the freshest max_date among
    the rest, and returns its OLDEST half. Returns '' when the
    manifest can't help — caller logs and proceeds with an empty
    field rather than guessing a rotation.

    Example: chunk_dates contains 'TEF-POR' and 'TEF-CRI'. current_set
    is 'CRI'. TEF-CRI gets skipped (newest half matches current), we
    pick TEF-POR, and return 'TEF'.
    """
    manifest_path = os.path.join(data_dir, 'tournament_cards_manifest.json')
    if not os.path.isfile(manifest_path):
        return ''
    try:
        with open(manifest_path, 'r', encoding='utf-8') as f:
            manifest = json.load(f)
    except (OSError, json.JSONDecodeError):
        return ''
    cur = (current_set or '').strip().upper()
    candidates = []
    for chunk_name, dates in (manifest.get('chunk_dates') or {}).items():
        meta = chunk_name.replace('tournament_cards_data_cards_', '').replace('.csv', '')
        if '-' not in meta:
            continue
        oldest_half, newest_half = meta.split('-', 1)
        if cur and newest_half.upper() == cur:
            continue
        candidates.append((dates.get('max_date') or '', oldest_half.upper()))
    if not candidates:
        return ''
    candidates.sort(reverse=True)  # newest max_date first
    return candidates[0][1]


def write_format_window(sets_metadata_path: str,
                        en_release_dates: dict = None,
                        jp_release_dates: dict = None) -> str:
    """Derive data/format_window.json from independently auto-detected
    EN and JP rotation anchors.

    EN and JP run on disjoint cycles with different set codes — POR
    (EN) and M3 (JP) are equivalent products but ship months apart;
    M4 (JP, Ninja Spinner) released 2026-03-13 has no EN counterpart
    yet. So we pick each side's "current set" independently as the
    most recent set whose release_date is <= today.

    en_release_dates / jp_release_dates: optional pre-fetched dicts
    (callers in main() pass the live-scrape results); the function
    falls back to FALLBACK_RELEASE_DATES / FALLBACK_JP_RELEASE_DATES
    when the dicts are empty / missing entries.

    Skipped (with a warning) only when both sides fail to resolve —
    the predictor / scrapers fall back to "no filter" in that case."""

    # --- EN side ---
    en_dates = rueckfall_release_dates()
    if en_release_dates:
        en_dates.update(en_release_dates)
    en_current = _pick_current_set(en_dates)
    en_release = en_dates.get(en_current, '') if en_current else ''

    # --- JP side ---
    jp_dates = rueckfall_jp_release_dates()
    if jp_release_dates:
        jp_dates.update(jp_release_dates)
    jp_current = _pick_current_jp_set(jp_dates)
    jp_release = jp_dates.get(jp_current, '') if jp_current else ''

    if not (en_current and en_release):
        print("[Update Sets] ! Could not resolve EN current set — skipping format_window.json")
        return ''

    # Der zweite Freitag nach dem Erscheinen (turnier_legalitaet.py).
    # `lag_days` wird daraus ABGELEITET statt vorgegeben: die Zahl
    # bleibt fuer ihre Verbraucher erhalten (js/app-meta-call.js
    # rechnet die Altersgrenze des Lag-Fensters daraus,
    # tests/python/test_data_integrity.py prueft den Zusammenhang),
    # ist aber jetzt das Ergebnis der Regel und nicht ihr Eingang.
    in_person_legal = zweiter_freitag_nach(en_release)
    lag_days = abstand_in_tagen(en_release, in_person_legal)
    if not in_person_legal or lag_days is None:
        # Unlesbares Datum: lieber die alte feste Frist als gar nichts.
        # Gemeldet wird es trotzdem, sonst rutscht es durch.
        print(f"[Update Sets] ! Erscheinungsdatum {en_release!r} nicht lesbar — "
              f"Praesenzgrenze faellt auf {IN_PERSON_LEGAL_LAG_DAYS} Tage zurueck")
        in_person_legal = _add_days(en_release, IN_PERSON_LEGAL_LAG_DAYS)
        lag_days = IN_PERSON_LEGAL_LAG_DAYS

    # oldest_legal_set: the OLDEST half of the current rotation key,
    # e.g. 'TEF' out of 'TEF-CRI'. Downstream readers (the bot index
    # generator and the labs scraper) build OLDEST-NEWEST chunk
    # filenames from this — without it they have to guess, and the
    # guess used to be a hardcoded 'TEF' that would silently rot.
    # Derived from tournament_cards_manifest.json's chunk_dates: take
    # the newest rotation key whose NEWEST half differs from en_current.
    oldest_legal = _derive_oldest_legal_set(data_dir, en_current)

    out = {
        'current_set':          en_current,
        'oldest_legal_set':     oldest_legal,
        'set_release_date':     en_release,
        'in_person_legal_date': in_person_legal,
        'lag_days':             lag_days,
        'current_set_jp':       jp_current,
        'jp_release_date':      jp_release,
        # Was zuletzt ERSCHIENEN ist — ohne Ankerriegel, siehe
        # neuestes_set_felder(). Getrennt von current_set, weil die
        # Oberflaeche beide Fragen stellt.
        **neuestes_set_felder(en_dates),
        '_note': (
            'Auto-derived twice per weekly run from limitlesstcg.com/cards '
            '(EN) and /cards/jp (JP). EN and JP run on independent rotation '
            'cycles with different set codes — POR (Perfect Order, EN) is '
            'the international counterpart of M3 (Nihil Zero, JP); by the '
            'time POR shipped to EN on 2026-03-27, JP was already on M4 '
            '(Ninja Spinner, 2026-03-13). City League scrapers track '
            'jp_release_date; the EN-side scrapers track set_release_date '
            'and (for in-person majors) in_person_legal_date = the SECOND '
            'FRIDAY after the release (backend/core/turnier_legalitaet.py); '
            'lag_days is the resulting distance in days, derived, not an '
            'input. _pick_current_set() keeps these in sync without a '
            'human edit when the next set drops.'
        ),
    }

    # Preserve manual fields the maintainer added (2026-06-09).
    # Before this guard, weekly runs would wipe these on every cycle —
    # the predictor's last-meta floor + decline-damper + stickiness +
    # format-migration boost (5.5 / 5.6 / 5.8 / 5.9) all silently
    # no-op'd in the Sat-night abgleich, which inflated Mega Greninja
    # 3.10 → 9.8 and Slowking 4.04 → 9.5.
    #
    # Manual fields preserved:
    #   previous_format_key — e.g. "TEF-POR", what set rotation was
    #     IMMEDIATELY before the current one. Predictor uses this to
    #     pull the right archetype shares for the last-meta floor.
    #   set_addition_only — bool. true means the rotation ADDED cards
    #     (TEF-POR → TEF-CRI is set-addition because TEF stays legal).
    #     false means a true rotation that drops the oldest set —
    #     gates the floor/damper off entirely because last-meta shares
    #     are misleading when key cards rotated out.
    #   Any other underscore-prefixed _note_* field — operator
    #     documentation we keep around.
    out_path = os.path.join(data_dir, 'format_window.json')
    if os.path.exists(out_path):
        try:
            with open(out_path, encoding='utf-8') as f:
                existing = json.load(f)
        except Exception as fehler:
            # Bis 21.08.2026 wurde hier `existing = {}` gesetzt und
            # anschliessend geschrieben. Eine einzige unlesbare Datei
            # (halber Schreibvorgang, kaputte Kodierung) hat damit
            # previous_format_key und set_addition_only still geloescht —
            # und genau diese beiden Felder schalten die Predictor-Stufen
            # 5.5/5.6/5.8/5.9. Lieber nichts schreiben und laut sein.
            print(f"[Update Sets] ! format_window.json ist nicht lesbar "
                  f"({fehler}) — es wird NICHTS geschrieben, damit die "
                  f"manuellen Felder nicht verloren gehen.")
            print("::error::update_sets: format_window.json unlesbar — "
                  "Schreibvorgang abgebrochen, Datei bitte von Hand pruefen.")
            return ''

        # Monotonie-Riegel: ein Formatfenster laeuft vorwaerts. Ein
        # aelteres set_release_date als das gespeicherte bedeutet, dass
        # die Erkennung zurueckgefallen ist (Quelle geblockt, Fallback
        # gezogen) — nicht, dass ein Set zurueckgenommen wurde. Ein
        # solcher Ruecksprung hat im August 2026 CRI/M5 wieder aktuell
        # gemacht, obwohl PBL/M6 laengst standen.
        alt_datum = str(existing.get('set_release_date') or '')
        neu_datum = str(out.get('set_release_date') or '')
        if alt_datum and neu_datum and neu_datum < alt_datum:
            print(f"[Update Sets] ! Ruecksprung erkannt: gespeichert "
                  f"{existing.get('current_set')} {alt_datum}, errechnet "
                  f"{out.get('current_set')} {neu_datum}. Es wird NICHTS "
                  f"geschrieben.")
            print(f"::error::update_sets: Formatfenster wuerde von "
                  f"{existing.get('current_set')} ({alt_datum}) auf "
                  f"{out.get('current_set')} ({neu_datum}) zurueckfallen — "
                  f"abgebrochen. Meist heisst das, dass die Quelle nicht "
                  f"erreichbar war und der Fallback gegriffen hat.")
            return ''

        # Ankerriegel: ein Formatwechsel nach VORNE muss durch echte
        # Turnierlisten belegt sein. Der Monotonie-Riegel darueber faengt
        # nur Ruecksprunge; ein Sonderset erscheint aber NEUER als das
        # laufende Hauptset und kaeme durch.
        alt_set = str(existing.get('current_set') or '').strip().upper()
        neu_set = str(out.get('current_set') or '').strip().upper()
        if alt_set and neu_set and neu_set != alt_set:
            # oldest_legal_set mitgeben: erst daraus entsteht der
            # fertige Formatschluessel, nach dem Tor 2 in den
            # Turnierdaten sucht.
            belegt, zahl, grund = anker_belegt(
                data_dir, neu_set, str(out.get('oldest_legal_set') or ''))
            if not belegt:
                print(f"[Update Sets] ! Formatwechsel {alt_set} -> {neu_set} "
                      f"nicht belegt: {grund}. Es wird NICHTS geschrieben.")
                print(f"::error::update_sets: {neu_set} erschien zwar zuletzt, "
                      f"wird aber im Standardfeld kaum gespielt ({grund}) — "
                      f"das ist das Muster eines Sammler- oder Promosets, "
                      f"nicht eines Rotationsankers. Das Formatfenster bleibt "
                      f"auf {alt_set}. Ist der Wechsel richtig, current_set in "
                      f"data/format_window.json von Hand setzen.")
                return ''
            print(f"[Update Sets] Formatwechsel {alt_set} -> {neu_set} belegt: "
                  f"{grund}.")

        alt_jp = str(existing.get('jp_release_date') or '')
        neu_jp = str(out.get('jp_release_date') or '')
        if alt_jp and neu_jp and neu_jp < alt_jp:
            print(f"::error::update_sets: japanisches Fenster wuerde von "
                  f"{existing.get('current_set_jp')} ({alt_jp}) auf "
                  f"{out.get('current_set_jp')} ({neu_jp}) zurueckfallen — "
                  f"abgebrochen.")
            return ''

        # ── DIE BEIDEN HANDFELDER BEI EINER ROTATION ABLEITEN ──────
        #
        # Bis 12.09.2026 wurden sie nur BEWAHRT. Das ist richtig, solange
        # sich nichts dreht — und falsch in genau dem Moment, auf den es
        # ankommt. Beim Wechsel PBL -> 30C am 25.09.2026 bliebe
        # previous_format_key auf "TEF-CRI" stehen: ZWEI Formate zurueck
        # statt eins. Die Predictor-Stufen 5.5/5.6/5.8/5.9 zoegen dann
        # die Archetypanteile eines Formats, das laengst vorbei ist —
        # und zwar in der Woche vor Frankfurt (26.09.2026).
        #
        # Beide Werte sind ABLEITBAR, nicht zu raten:
        #   previous_format_key = <altes oldest_legal>-<altes current>
        #     Genau der Schluessel, unter dem die Dateien des gerade
        #     abgeloesten Formats im Repo liegen.
        #   set_addition_only  = blieb das aelteste legale Set gleich?
        #     Bleibt TEF unten stehen, wurde nur ergaenzt (true). Rutscht
        #     es hoch, ist ein Set herausrotiert (false) — dann taugen
        #     die Anteile des Vorformats nichts, und die Stufen gehoeren
        #     aus.
        alt_aeltest = str(existing.get('oldest_legal_set') or '').strip().upper()
        neu_aeltest = str(out.get('oldest_legal_set') or '').strip().upper()
        rotiert = bool(alt_set and neu_set and neu_set != alt_set)

        if rotiert and alt_aeltest and alt_set:
            abgeleitet = f'{alt_aeltest}-{alt_set}'
            nur_ergaenzt = bool(neu_aeltest) and (alt_aeltest == neu_aeltest)
            vorher = str(existing.get('previous_format_key') or '')
            out['previous_format_key'] = abgeleitet
            out['set_addition_only'] = nur_ergaenzt
            print(f"[Update Sets] Rotation {alt_set} -> {neu_set}: "
                  f"previous_format_key {vorher or '(leer)'} -> {abgeleitet}, "
                  f"set_addition_only -> {str(nur_ergaenzt).lower()} "
                  f"(aeltestes Set {alt_aeltest} -> {neu_aeltest or '?'}).")
        else:
            for k in ('previous_format_key', 'set_addition_only'):
                if k in existing and k not in out:
                    out[k] = existing[k]

        # RIEGEL: das Vorformat darf nie das laufende sein.
        #
        # Passiert, wenn jemand von Hand nachzieht und dabei den neuen
        # statt den alten Schluessel eintraegt. Der Fehler ist still —
        # die Stufen rechnen dann das laufende Format gegen sich selbst
        # und melden gar keine Veraenderung.
        laufend = (f'{neu_aeltest}-{neu_set}'
                   if neu_aeltest and neu_set else '')
        if laufend and str(out.get('previous_format_key') or '') == laufend:
            print(f"::error::update_sets: previous_format_key ist "
                  f"{laufend} — das ist das LAUFENDE Format, nicht das "
                  f"vorherige. Die Predictor-Stufen 5.5/5.6/5.8/5.9 "
                  f"rechnen damit das Format gegen sich selbst. Es wird "
                  f"NICHTS geschrieben.")
            return ''
        # Preserve _note_* operator documentation
        for k, v in existing.items():
            if k.startswith('_note_') and k not in out:
                out[k] = v

    with open(out_path, 'w', encoding='utf-8') as f:
        json.dump(out, f, indent=2, ensure_ascii=False)

    jp_summary = f"{jp_current} {jp_release}" if jp_current else "(no JP anchor resolved)"
    print(
        f"[Update Sets] ✓ format_window.json: EN {en_current} {en_release} "
        f"→ in-person {in_person_legal}  ·  JP {jp_summary}"
    )
    return out_path


def _format_de_date(iso: str) -> str:
    """ISO YYYY-MM-DD → DD.MM.YYYY (the format scraper_settings.json uses)."""
    if not iso:
        return ''
    try:
        d = datetime.date.fromisoformat(iso)
        return d.strftime('%d.%m.%Y')
    except (ValueError, TypeError):
        return ''


# Main-listing filter for Japan-Standard events (the "JS" icon on
# limitlesstcg.com = data-tooltip "Standard (JP)", format=standard-jp).
_JS_LISTING_URL = "https://limitlesstcg.com/tournaments?format=standard-jp&show=100&page={page}"
_JS_MAX_PAGES = 10  # 10 * 100 = 1000 JS events — far beyond any real window.


def _parse_listing_date(text: str):
    """Limitless listing date cell, e.g. '06 Jun 26' → datetime.date (or None)."""
    text = (text or '').strip()
    for fmt in ("%d %b %y", "%d %b %Y"):
        try:
            return datetime.datetime.strptime(text, fmt).date()
        except ValueError:
            continue
    return None


def discover_js_tournament_ids(start_iso: str, end_iso: str,
                               countries=('JP',)) -> list:
    """Return the integer IDs of Japan-region Japan-Standard ('standard-jp')
    tournaments on limitlesstcg.com whose date is in [start_iso, end_iso].

    These are the JP majors — Japan Championships and the like — that carry
    the JS format icon on the MAIN completed listing but never appear on the
    /tournaments/jp City-League region listing the scraper walks. Without an
    explicit ID they'd be missed, so the settings-sync merges them into
    additional_tournament_ids for the matching legality window.

    countries restricts by the tournament's COUNTRY flag (default JP only).
    Standard (JP) format is also used by Korea etc., but legality there
    follows the local Play! rules / region, which go live later than Japan —
    so a Korean 'standard-jp' event is NOT automatically legal in the JP
    window and must be excluded. The country flag (<img class="flag" alt="JP">
    before the tournament link) is the reliable discriminator; the trailing
    winner-nationality flag is deliberately ignored.

    Fail-soft: any network/parse problem returns []; the caller then
    leaves the committed IDs untouched.
    """
    try:
        start = datetime.date.fromisoformat(start_iso)
        end = datetime.date.fromisoformat(end_iso)
    except (TypeError, ValueError):
        return []
    if start > end:
        return []
    allowed = {str(c).upper() for c in (countries or ())}

    ids = set()
    for page in range(1, _JS_MAX_PAGES + 1):
        url = _JS_LISTING_URL.format(page=page)
        try:
            html = safe_fetch_html(url, timeout=20)
        except Exception as e:  # noqa: BLE001 — fail-soft on any fetch error
            print(f"[Update Sets] ! JS listing fetch failed (page {page}): {e}")
            break
        if not html:
            break

        page_hits = 0
        page_rows = 0
        page_oldest = None
        for row in re.split(r'(?i)<tr\b', html):
            if '/tournaments/' not in row:
                continue
            dm = re.search(r'<td[^>]*>\s*(\d{1,2}\s+[A-Za-z]{3,9}\s+\d{2,4})\s*</td>', row)
            im = re.search(r'/tournaments/(\d+)"', row)
            if not dm or not im:
                continue
            d = _parse_listing_date(dm.group(1))
            if not d:
                continue
            page_rows += 1
            if page_oldest is None or d < page_oldest:
                page_oldest = d
            if not (start <= d <= end):
                continue
            # Country flag = the flag <img> that precedes the tournament link
            # (the trailing one is the winner's nationality — ignore it).
            pre = row[:im.start()]
            cm = re.search(r'class="flag"[^>]*\balt="([A-Za-z]{2})"', pre)
            country = cm.group(1).upper() if cm else ''
            if allowed and country not in allowed:
                continue
            ids.add(int(im.group(1)))
            page_hits += 1

        # Listing is newest-first: stop once a page's oldest row predates
        # the window, or once a page yields no tournament rows at all.
        if page_rows == 0:
            break
        if page_oldest is not None and page_oldest < start:
            break

    return sorted(ids)


def apply_format_window_to_scraper_settings(format_window_path: str,
                                            settings_path: str) -> bool:
    """Sync the rotation-driven settings in config/scraper_settings.json from
    format_window.json so a CI run can refresh dates + set codes without
    a human edit. Touches:

      - city_league_analysis.sources.city_league.start_date  ← jp_release_date
      - city_league_archetype.start_date                     ← jp_release_date
      - limitless_online.set                                 ← current_set (EN)
      - current_meta_analysis.sources.limitless_online.format_filter  ← current_set
      - current_meta_analysis.sources.tournaments.start_date ← in_person_legal_date

    Idempotent — only writes if anything changed. Returns True if the
    file was modified.

    The unified config used to drift from the per-scraper DEFAULT_SETTINGS
    (last seen on 2026-05-05: city_league_analysis had start_date=24.01.2026
    while the user's intent was 13.03.2026 = JP set release). That mismatch
    pulled 200+ February JP tournaments into the Current view alongside
    M3-era data, producing the 300-tournament overlap with the M3 archive
    snapshot. Auto-syncing these fields here removes the failure mode."""
    if not os.path.isfile(format_window_path):
        print(f"[Update Sets] ! {format_window_path} missing — skipping settings sync")
        return False
    if not os.path.isfile(settings_path):
        print(f"[Update Sets] ! {settings_path} missing — skipping settings sync")
        return False

    with open(format_window_path, 'r', encoding='utf-8') as f:
        fw = json.load(f)

    current_set = fw.get('current_set') or ''
    en_release = fw.get('set_release_date') or ''
    jp_release = fw.get('jp_release_date') or ''
    in_person = fw.get('in_person_legal_date') or ''

    if not (current_set and en_release and jp_release and in_person):
        print(
            f"[Update Sets] ! format_window.json missing fields "
            f"(set={current_set!r}, en={en_release!r}, jp={jp_release!r}, ip={in_person!r}) "
            f"— skipping settings sync"
        )
        return False

    jp_de = _format_de_date(jp_release)
    in_person_de = _format_de_date(in_person)

    with open(settings_path, 'r', encoding='utf-8') as f:
        settings = json.load(f)

    # Walk the known paths and patch — guard each with .setdefault so a
    # truncated config file doesn't crash the run.
    changes: List[str] = []

    cla = settings.setdefault('city_league_analysis', {}).setdefault('sources', {}).setdefault('city_league', {})
    cla_arch = settings.setdefault('city_league_archetype', {})

    # ── Rotation snapshot ───────────────────────────────────────────
    # If the existing start_date differs from the new jp_de, the JP
    # set just rotated. Before we overwrite the start_date below,
    # snapshot the now-old meta window into
    #   city_league_analysis_past  +  city_league_archetype_past
    # so the past-scrapers pick up that window and the user no longer
    # has to copy the file to *_M3.csv by hand. Additional tournament
    # IDs (Champions-League / special-event entries that won't show
    # up on the next meta's listing) move from current to past in the
    # same step. Idempotent — same-day re-runs find start_dates
    # already in sync and skip the snapshot block entirely.
    old_cla_start = cla.get('start_date')
    old_arch_start = cla_arch.get('start_date')
    rotation_detected = (
        bool(old_cla_start) and old_cla_start != jp_de
    ) or (
        bool(old_arch_start) and old_arch_start != jp_de
    )
    past_end_de = _format_de_date(_add_days(jp_release, -1))

    if rotation_detected and past_end_de:
        # analysis-past snapshot
        cla_past = settings.setdefault('city_league_analysis_past', {}).setdefault('sources', {}).setdefault('city_league', {})
        cla_past['enabled'] = True
        cla_past['start_date'] = old_cla_start or old_arch_start or ''
        cla_past['end_date'] = past_end_de
        cla_past['max_decklists_per_league'] = cla.get('max_decklists_per_league', 50)
        cla_past['additional_tournament_ids'] = list(cla.get('additional_tournament_ids') or [])
        cla_past_root = settings['city_league_analysis_past']
        cla_past_root.setdefault('output_file', 'city_league_analysis_past.csv')
        cla_past_root.setdefault('delay_between_requests', 1.5)
        # Past meta uses append_mode=true so a mid-rotation re-run (e.g.
        # to top up tournaments that ?show= missed on the first pass)
        # adds to the existing past.csv instead of overwriting it.
        # The "clean slate per rotation" guarantee comes from the
        # explicit truncate of past.csv + reset of scraped.json a few
        # lines below — not from append_mode=false.
        cla_past_root['append_mode'] = True
        cla_past_root.setdefault('_comment', 'Auto-populated by update_sets.apply_format_window_to_scraper_settings on JP set rotation. append_mode=true so mid-window re-runs top up; rotation itself wipes past.csv + scraped.json for a clean snapshot.')
        changes.append(
            f"city_league_analysis_past: rotation snapshot start={cla_past['start_date']!r} "
            f"end={past_end_de!r} ids={cla_past['additional_tournament_ids']}"
        )

        # archetype-past snapshot
        arch_past = settings.setdefault('city_league_archetype_past', {})
        arch_past['start_date'] = old_arch_start or old_cla_start or ''
        arch_past['end_date'] = past_end_de
        arch_past['delay_between_requests'] = cla_arch.get('delay_between_requests', 1.5)
        arch_past.setdefault('output_file', 'city_league_archetypes_past.csv')
        arch_past.setdefault('region', 'jp')
        arch_past['min_tournament_size'] = cla_arch.get('min_tournament_size', 1)
        arch_past['additional_tournament_ids'] = list(cla_arch.get('additional_tournament_ids') or [])
        arch_past.setdefault('_comment', 'Auto-populated by update_sets.apply_format_window_to_scraper_settings on JP set rotation.')
        changes.append(
            f"city_league_archetype_past: rotation snapshot start={arch_past['start_date']!r} "
            f"end={past_end_de!r} ids={arch_past['additional_tournament_ids']}"
        )

        # Clear current's tournament-IDs — they belong to the just-
        # snapshotted rotated-out meta now.
        if cla.get('additional_tournament_ids'):
            changes.append(
                f"city_league_analysis.sources.city_league.additional_tournament_ids "
                f"{cla['additional_tournament_ids']} → [] (moved to past)"
            )
            cla['additional_tournament_ids'] = []
        if cla_arch.get('additional_tournament_ids'):
            changes.append(
                f"city_league_archetype.additional_tournament_ids "
                f"{cla_arch['additional_tournament_ids']} → [] (moved to past)"
            )
            cla_arch['additional_tournament_ids'] = []

        # Reset the current-meta city-league CSVs so the just-rotated-out
        # rows don't linger in the "Current Meta" view. Without this,
        # `city_league_analysis.append_mode=true` keeps the M4-era rows
        # in the file, and — until the new meta produces tournaments —
        # Current + Past display the same decks (seen 2026-05-23 right
        # after the JP M5 rotation: 501 tournaments / 7923 decks were
        # snapshotted to *_past.csv but the same rows were still being
        # served as "Current"). Header-only truncate (not delete) so the
        # frontend can still fetch the file and just show 0 decks while
        # the new window is still empty.
        #
        # Past-meta files are ALSO truncated here — paired with the
        # scraped.json reset below — so the new rotation starts the
        # past snapshot clean. (Without this, past.csv would still
        # contain the PREVIOUS rotation's past data when the new past-
        # scraper kicks in with append_mode=true.)
        truncated: List[str] = []
        for fname in CITY_LEAGUE_ROTATION_DATEIEN:
            fpath = os.path.join(data_dir, fname)
            if not os.path.isfile(fpath):
                continue
            try:
                with open(fpath, 'r', encoding='utf-8-sig', newline='') as f:
                    header = f.readline()
                if not header:
                    continue
                with open(fpath, 'w', encoding='utf-8-sig', newline='') as f:
                    f.write(header)
                truncated.append(fname)
            except OSError as e:
                print(f"[Update Sets] ! could not truncate {fname}: {e}")
        if truncated:
            changes.append(
                f"city-league CSVs truncated to header (rotated-out data "
                f"is now in past CSVs awaiting fresh scrape): {truncated}"
            )

        # Reset the past-analysis scraped.json so the next past scraper
        # run rebuilds the full window from scratch instead of skipping
        # everything as "already done". (Past-archetype scraper has no
        # such state file — it always processes all listing tournaments.)
        for merkliste in CITY_LEAGUE_ROTATION_MERKLISTEN:
            try:
                with open(os.path.join(data_dir, merkliste), 'w', encoding='utf-8') as f:
                    json.dump({'scraped_tournament_ids': []}, f, indent=2)
                    f.write('\n')
                changes.append(f"{merkliste} reset to empty")
            except OSError as e:
                print(f"[Update Sets] ! could not reset {merkliste}: {e}")

    # ── Current-meta start-date overwrite (existing behaviour) ───────
    if cla.get('start_date') != jp_de:
        changes.append(f"city_league_analysis.sources.city_league.start_date {cla.get('start_date')!r} → {jp_de!r}")
        cla['start_date'] = jp_de

    if cla_arch.get('start_date') != jp_de:
        changes.append(f"city_league_archetype.start_date {cla_arch.get('start_date')!r} → {jp_de!r}")
        cla_arch['start_date'] = jp_de

    # ── Auto-discover Japan-region Japan-Standard majors for the window ──
    # Japan majors (e.g. Japan Championships) carry the "Standard (JP)" format
    # on the MAIN listing but are absent from the /tournaments/jp City-League
    # region listing the scraper walks, so they must be pulled via
    # additional_tournament_ids. Discover every JP-COUNTRY standard-jp
    # tournament in [jp_release_date, today] and merge its ID into the current
    # analysis + archetype lists, preserving manually-added IDs. Korea / other
    # regions also use standard-jp but their legality follows the local Play!
    # rotation (which goes live later than Japan), so they are NOT auto-legal
    # in the JP window and discover_js_tournament_ids excludes them by country.
    # On the next JP rotation the snapshot block above moves these to the past
    # archive. Toggle off with city_league_analysis.auto_discover_js = false.
    # Fail-soft: a network error yields no IDs and leaves the lists untouched.
    if settings.get('city_league_analysis', {}).get('auto_discover_js', True):
        today_iso = datetime.date.today().isoformat()
        js_ids = discover_js_tournament_ids(jp_release, today_iso)
        if js_ids:
            for label, target in (
                ('city_league_analysis.sources.city_league', cla),
                ('city_league_archetype', cla_arch),
            ):
                existing = list(target.get('additional_tournament_ids') or [])
                try:
                    existing_norm = sorted({int(x) for x in existing})
                except (TypeError, ValueError):
                    existing_norm = []
                merged = sorted(set(existing_norm) | set(js_ids))
                if merged != existing_norm:
                    changes.append(
                        f"{label}.additional_tournament_ids {existing} → {merged} "
                        f"(JS auto-discover, window {jp_de}–today)"
                    )
                    target['additional_tournament_ids'] = merged

    lo = settings.setdefault('limitless_online', {})
    if lo.get('set') != current_set:
        changes.append(f"limitless_online.set {lo.get('set')!r} → {current_set!r}")
        lo['set'] = current_set

    # online_tournament_scraper was MISSING from this rotation, which is how
    # its format_filter sat at 'CRI' a week into the PBL window: the scraper
    # kept querying Limitless with ?format=cri and stamped 'CRI' into every
    # winners/top8 row — including tournaments played after the 2026-07-17
    # online rotation. The frontend then showed "Meta: TEF-CRI" over data
    # that was partly new-format. Every scraper key that encodes the rotation
    # must be listed here; there is no generic sweep.
    ots = settings.setdefault('online_tournament_scraper', {})
    if ots.get('format_filter') != current_set:
        changes.append(f"online_tournament_scraper.format_filter {ots.get('format_filter')!r} → {current_set!r}")
        ots['format_filter'] = current_set

    cma_lo = settings.setdefault('current_meta_analysis', {}).setdefault('sources', {}).setdefault('limitless_online', {})
    # Capture the previous format BEFORE writing the new one — needed to
    # decide whether this is a rotation (= old data must be wiped) or
    # the very first sync (= no rotation, no wipe).
    old_cma_format = cma_lo.get('format_filter') or ''
    cma_rotation_detected = bool(old_cma_format) and old_cma_format != current_set
    if cma_lo.get('format_filter') != current_set:
        changes.append(f"current_meta_analysis.sources.limitless_online.format_filter {cma_lo.get('format_filter')!r} → {current_set!r}")
        cma_lo['format_filter'] = current_set

    cma_t = settings.setdefault('current_meta_analysis', {}).setdefault('sources', {}).setdefault('tournaments', {})
    if cma_t.get('start_date') != in_person_de:
        changes.append(f"current_meta_analysis.sources.tournaments.start_date {cma_t.get('start_date')!r} → {in_person_de!r}")
        cma_t['start_date'] = in_person_de

    # ── Current-meta rotation reset ──────────────────────────────────
    # When format_filter just changed (e.g. PFL → CRI for the M5 ENG
    # release), the existing current-meta data files still hold the
    # rotated-out format's decks. Truncate them to header-only so the
    # next scraper run produces a clean new-format snapshot instead of
    # mixing CRI rows with PFL leftovers. No past-snapshot for current-
    # meta — the cycle is short and the aggregated CSV doesn't preserve
    # per-tournament history past the next scrape (unlike city-league,
    # which DOES snapshot past data because its window spans months).
    if cma_rotation_detected:
        truncated_cma: List[str] = []
        for fname in CURRENT_META_ROTATION_DATEIEN:
            fpath = os.path.join(data_dir, fname)
            if not os.path.isfile(fpath):
                continue
            try:
                with open(fpath, 'r', encoding='utf-8-sig', newline='') as f:
                    header = f.readline()
                if not header:
                    continue
                with open(fpath, 'w', encoding='utf-8-sig', newline='') as f:
                    f.write(header)
                truncated_cma.append(fname)
            except OSError as e:
                print(f"[Update Sets] ! could not truncate {fname}: {e}")
        if truncated_cma:
            changes.append(
                f"current-meta CSVs truncated to header (rotated-out "
                f"{old_cma_format!r} data cleared, fresh {current_set!r} "
                f"scrape to follow): {truncated_cma}"
            )

        # Reset the labs.limitlesstcg.com de-dup file so the new format's
        # tournaments get re-scraped from scratch. The labs path uses
        # this state file to skip tournaments it has already processed;
        # carrying old IDs over a rotation would leave the new format
        # silently un-scraped if any tournament IDs collided.
        cma_scraped_path = os.path.join(data_dir, 'current_meta_scraped_tournaments.json')
        try:
            with open(cma_scraped_path, 'w', encoding='utf-8') as f:
                json.dump({'scraped_tournament_ids': []}, f, indent=2)
                f.write('\n')
            changes.append("current_meta_scraped_tournaments.json reset to empty")
        except OSError as e:
            print(f"[Update Sets] ! could not reset current_meta_scraped_tournaments.json: {e}")

        # Reset the Meta Play! raw-deck cache in lockstep with the ledger above.
        # It accumulates the current format's majors so the cumulative Meta
        # Play! aggregate stays consistent; carrying old-format decks past a
        # rotation would inflate the new format with stale tournaments.
        cma_cache_path = os.path.join(data_dir, 'meta_play_decks_cache.json')
        try:
            with open(cma_cache_path, 'w', encoding='utf-8') as f:
                json.dump({}, f)
                f.write('\n')
            changes.append("meta_play_decks_cache.json reset to empty")
        except OSError as e:
            print(f"[Update Sets] ! could not reset meta_play_decks_cache.json: {e}")

    # ── Standalone per-scraper settings files ────────────────────────
    # The scrapers merge config/scraper_settings.json OVER these, so for
    # them the standalone files are only a fallback. But the FRONTEND
    # reads config/current_meta_analysis_settings.json directly for its
    # "Meta: <format>" label — and because nothing ever rotated these
    # files, that label showed TEF-CRI a week into the PBL window while
    # online_tournament_scraper_settings.json still said POR, two whole
    # rotations stale. Keep them in lockstep so no reader of either
    # layer can see a rotted format again.
    standalone_rotations = [
        ('current_meta_analysis_settings.json',
         ('sources', 'limitless_online', 'format_filter'), current_set),
        # Das Startdatum wurde hier NICHT mitgedreht. Gemessen 21.08.2026:
        # in dieser Datei stand "10.04.2026", in scraper_settings.json
        # laengst "31.07.2026" — 112 Tage und drei Formate auseinander.
        # Das Frontend liest die Standalone-Datei, also entschied die
        # veraltete Zahl, welche Turniere als "aktuelles Meta" gelten.
        ('current_meta_analysis_settings.json',
         ('sources', 'tournaments', 'start_date'), in_person_de),
        ('online_tournament_scraper_settings.json',
         ('format_filter',), current_set),
        ('limitless_online_settings.json',
         ('set',), current_set),
    ]
    for fname, keypath, value in standalone_rotations:
        fpath = os.path.join(_CONFIG_DIR, fname)
        if not os.path.isfile(fpath):
            continue
        try:
            # utf-8-sig: current_meta_analysis_settings.json ships a BOM.
            with open(fpath, 'r', encoding='utf-8-sig') as f:
                doc = json.load(f)
            node = doc
            for k in keypath[:-1]:
                node = node.setdefault(k, {})
            if node.get(keypath[-1]) != value:
                changes.append(f"{fname}:{'.'.join(keypath)} {node.get(keypath[-1])!r} → {value!r}")
                node[keypath[-1]] = value
                with open(fpath, 'w', encoding='utf-8') as f:
                    json.dump(doc, f, indent=4, ensure_ascii=False)
                    f.write('\n')
        except (OSError, json.JSONDecodeError) as e:
            print(f"[Update Sets] ! could not rotate {fname}: {e}")

    if not changes:
        print("[Update Sets] ✓ Scraper settings already in sync with format_window.json")
        return False

    with open(settings_path, 'w', encoding='utf-8') as f:
        json.dump(settings, f, indent=4, ensure_ascii=False)
        f.write('\n')

    print(f"[Update Sets] ✓ Patched {settings_path}:")
    for ch in changes:
        print(f"    - {ch}")
    return True


def ensure_set_in_pokemon_sets_mapping(format_window_path: str) -> bool:
    """Append the EN current set to data/pokemon_sets_mapping.csv if missing.

    That CSV is the card-database tab's set allowlist
    (js/app-cards-db.js englishCards filter) and was hand-maintained:
    when PBL released 2026-07-17 nobody added it, so all 120 PBL cards
    were invisible on the site for two weeks while every other data file
    was correct. This closes the propagation gap the same way
    apply_format_window_to_scraper_settings does for scraper configs.

    Strictly append-only (existing rows are never modified or removed —
    the file is an EN allowlist, JP codes stay out because format_window's
    current_set is always the EN set here). The set name comes from
    cm_expansions.csv when resolvable, else the code itself; the frontend
    only reads set_code, the name is informational.
    Returns True when a row was appended."""
    try:
        with open(format_window_path, encoding='utf-8') as f:
            code = (json.load(f).get('current_set') or '').strip().upper()
    except Exception as e:  # noqa: BLE001
        print(f"[Update Sets] ! could not read format_window for sets-mapping check: {e}")
        return False
    if not code:
        return False

    mapping_path = os.path.join(data_dir, 'pokemon_sets_mapping.csv')
    if not os.path.isfile(mapping_path):
        print("[Update Sets] ! pokemon_sets_mapping.csv missing — not creating it blind")
        return False
    with open(mapping_path, encoding='utf-8-sig', newline='') as f:
        rows = list(csv.DictReader(f))
    existing = {(r.get('set_code') or '').strip().upper() for r in rows}
    if code in existing:
        return False

    name = code
    exp_path = os.path.join(data_dir, 'cm_expansions.csv')
    if os.path.isfile(exp_path):
        try:
            with open(exp_path, encoding='utf-8-sig', newline='') as f:
                for r in csv.DictReader(f):
                    if (r.get('expansion_code') or '').strip().upper() == code:
                        name = (r.get('name') or code).strip() or code
                        break
        except Exception:  # noqa: BLE001
            pass

    with open(mapping_path, 'a', encoding='utf-8', newline='') as f:
        f.write(f"{code},{name}\n")
    print(f"[Update Sets] ✓ pokemon_sets_mapping.csv: appended {code},{name} "
          f"(card-database set allowlist)")
    return True


def main():
    print("=" * 60)
    print("UPDATE SETS - Fetching set release order from Limitless")
    print("=" * 60)

    sets_order = scrape_live_sets()

    used_fallback_order = len(sets_order) < 10
    if used_fallback_order:
        print("[Update Sets] Live scraping returned insufficient data.")
        print("[Update Sets] Using hardcoded fallback SET_ORDER.")
        # Loud, not silent: this path is how a new set goes missing. It is
        # not fatal (the release-date backfill below usually rescues it),
        # but it must show up in the run summary instead of scrolling past
        # in a 6000-line log.
        print("::warning title=Set order scrape failed::limitlesstcg.com order scrape "
              "returned <10 sets — sets.json falls back to the hardcoded FALLBACK_SET_ORDER. "
              "New sets then depend entirely on the release-date backfill.")
        sets_order = FALLBACK_SET_ORDER.copy()
    else:
        # Merge with fallback so old sets not on site are still covered
        merged = FALLBACK_SET_ORDER.copy()
        # Rescale live results on top of fallback (live data takes precedence)
        max_fallback = max(merged.values(), default=0)
        live_max = max(sets_order.values(), default=0)
        scale = max_fallback / live_max if live_max > 0 else 1
        for code, order in sets_order.items():
            live_scaled = int(order * scale)
            if code in merged:
                merged[code] = max(merged[code], live_scaled)
            else:
                merged[code] = live_scaled
        sets_order = merged
        print(f"[Update Sets] Merged live data with fallback ({len(sets_order)} sets total).")

    # Release dates — best-effort scrape, fall back to FALLBACK_RELEASE_DATES.
    release_dates = scrape_release_dates()
    if release_dates:
        print(f"[Update Sets] Scraped {len(release_dates)} EN release dates from live site.")
    else:
        print("[Update Sets] No EN release dates scraped — using fallback dict.")

    # JP release dates from /cards/jp — independent rotation, separate
    # fallback dict. JP and EN run on disjoint cycles so we resolve
    # them in two passes that share no data.
    jp_release_dates = scrape_jp_release_dates()
    if jp_release_dates:
        print(f"[Update Sets] Scraped {len(jp_release_dates)} JP release dates from live site.")
    else:
        print("[Update Sets] No JP release dates scraped — using fallback dict.")

    # A set that has a release date but no order number is invisible to
    # every downstream consumer (chunker, Deck Builder, frontend sort).
    # Stack genuinely-new releases on top so a rotation needs no code edit.
    skipped_older = backfill_order_from_release_dates(
        sets_order, release_dates, jp_release_dates)
    neue_ohne_ordnung = melde_sets_ohne_ordnung(skipped_older)
    if neue_ohne_ordnung:
        print("::warning title=Sets without order::"
              f"{len(neue_ohne_ordnung)} NEUE(S) Set(s) haben ein Erscheinungsdatum, aber "
              "keine Ordnungszahl: " + ', '.join(sorted(neue_ohne_ordnung)[:20]) +
              ". Gemeldet, nicht repariert — an der richtigen Stelle in "
              "FALLBACK_SET_ORDER eintragen.")

    os.makedirs(data_dir, exist_ok=True)

    # 1) sets.json (back-compat: flat {code: order})
    sets_path = os.path.join(data_dir, 'sets.json')
    with open(sets_path, 'w', encoding='utf-8') as f:
        json.dump(sets_order, f, indent=2, sort_keys=True)
    print(f"[Update Sets] ✓ Saved {len(sets_order)} sets to: {sets_path}")

    # 2) sets_metadata.json (NEW: code -> {order, release_date})
    metadata_path = write_sets_metadata(sets_order, release_dates, jp_release_dates)
    print(f"[Update Sets] ✓ Saved metadata to: {metadata_path}")

    # 3) format_window.json (auto-pick latest released set per region)
    fw_path = write_format_window(metadata_path,
                                  en_release_dates=release_dates,
                                  jp_release_dates=jp_release_dates)

    # 4) Sync rotation-driven settings in config/scraper_settings.json so
    #    the City League / Current Meta scrapers track the JP and EN
    #    release dates automatically — no more manual edits when a set
    #    rotates. Reads the format_window we just wrote and patches only
    #    the date / set fields, leaving everything else untouched.
    # 3b) Das zuletzt erschienene Set nachtragen — auch wenn 3) den
    #     Formatwechsel abgelehnt hat. Genau dann zaehlt es: ein
    #     Sammelset kommt durch den Ankerriegel nicht, erscheint aber.
    aktualisiere_neuestes_set(
        fw_path or os.path.join(data_dir, 'format_window.json'),
        release_dates)

    if fw_path:
        # project_root = update_sets.py is at backend/core/update_sets.py
        project_root = os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
        settings_path = os.path.join(project_root, 'config', 'scraper_settings.json')
        apply_format_window_to_scraper_settings(fw_path, settings_path)

    # 5) Die Set-Liste des Kartenreiters nachziehen.
    #
    #    js/app-cards-db.js filtert englische Karten durch
    #    data/pokemon_sets_mapping.csv. Fehlt dort ein Set, werden ALLE
    #    seine Karten verworfen, bevor irgendeine Suche laeuft — so sind
    #    am 17.07.2026 die 120 PBL-Karten zwei Wochen lang unsichtbar
    #    gewesen. Angehaengt wird nur, nie geaendert.
    #
    #    BEFUND 20.09.2026, DIESELBE LUECKE EIN SET SPAETER: Set 30C ist
    #    am 16.09. erschienen, hatte Karten in der Datenbank und keine
    #    Zeile in der Liste. Der Schritt stand bis hierher INNERHALB von
    #    `if fw_path:` — und `fw_path` ist leer, sobald
    #    write_format_window() nichts schreibt (unveraenderter Stand,
    #    abgelehnter Ruecksprung, unlesbare Datei). Verpasst ein Lauf das
    #    Nachtragen, hat es danach nie wieder eine Gelegenheit: der
    #    naechste Lauf schreibt das Fenster nicht mehr.
    #
    #    Die Bedingung, die wirklich gemeint ist, lautet „das laufende
    #    Set hat keine Zeile" — und die steht in der Funktion selbst.
    #    Also haengt der Aufruf nicht mehr am Schreibpfad, sondern nur
    #    noch an der Datei. Ein verpasster Lauf heilt sich damit beim
    #    naechsten. Denselben Rueckfall benutzt aktualisiere_neuestes_set()
    #    eine Zeile weiter oben, aus genau demselben Grund.
    ensure_set_in_pokemon_sets_mapping(
        fw_path or os.path.join(data_dir, 'format_window.json'))

    print("[Update Sets] Done!")


if __name__ == '__main__':
    main()
