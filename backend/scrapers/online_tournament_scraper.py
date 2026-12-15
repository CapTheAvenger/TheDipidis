#!/usr/bin/env python3
"""
Online Tournament Scraper (play.limitlesstcg.com)
=================================================
Pulls completed-tournament data for the configured format from
play.limitlesstcg.com so the Meta Call Predictor 2.0 has real-world
top-8 conversion signal alongside the ladder snapshot.

Per qualifying tournament (>= min_players):
  * total_players (= rows on /standings)
  * tournament date (data-time attribute, ms epoch)
  * per row: placement + Pokemon-slug list extracted from <img.pokemon>
  * each row's archetype canonicalised through archetype_matcher
    (so "raging-bolt + ogerpon" rolls up to the Limitless name
    "Raging Bolt Ogerpon" — same naming the rest of the site uses)

Aggregation across all tournaments:
  * brought_count   (= every player playing this archetype)
  * top8_count      (= subset with placement 1..8)
  * top16_count     (= subset with placement 1..16)
  * avg_winrate_in_top8 (mean of per-row winrate strings on standings)
  * tournaments_seen (= distinct tournaments containing this archetype)

Time-weighting:
  * Tournaments within `recent_days_high_weight` days of "now" get
    weight 1.0; older ones get `older_weight` (default 0.5). Both
    counts and "tournaments_seen" are weighted accordingly so the
    predictor reflects the most recent meta more strongly.

Output CSV: data/online_tournament_top8_decks.csv (semicolon-separated,
sorted by brought_share desc).

Usage:
    python online_tournament_scraper.py
    python online_tournament_scraper.py --format PFL --max-tournaments 80
    python online_tournament_scraper.py --days 7 --dry-run
"""

import argparse
import csv
import json
import os
import re
import sys
import time
import urllib.parse
from datetime import datetime, timezone, timedelta
from typing import Dict, List, Optional, Tuple, Any

# Resolve repo root + add backend/core to sys.path so the shared helpers
# work regardless of where this script is launched from.
_THIS_DIR = os.path.dirname(os.path.abspath(__file__))
_PROJECT_ROOT = os.path.normpath(os.path.join(_THIS_DIR, "..", ".."))
_CORE_DIR = os.path.normpath(os.path.join(_THIS_DIR, "..", "core"))
if _CORE_DIR not in sys.path:
    sys.path.insert(0, _CORE_DIR)

from card_scraper_shared import (  # noqa: E402
    setup_console_encoding,
    setup_logging,
    fetch_page_bs4,
    load_settings,
    get_data_dir,
)

# Phase-3 archetype canonicalisation — graceful fallback if the icons
# JSON / matcher module isn't available yet (older repo, fresh clone).
try:
    from archetype_matcher import ArchetypeMatcher  # type: ignore
    _matcher: 'Optional[ArchetypeMatcher]' = ArchetypeMatcher().load()
except Exception as _matcher_err:  # noqa: BLE001
    _matcher = None

setup_console_encoding()
logger = setup_logging("online_tournament_scraper")


# ── Constants & defaults ────────────────────────────────────────────
BASE_URL = "https://play.limitlesstcg.com"
LISTING_PATH = "/tournaments/completed"
STANDINGS_PATH_TPL = "/tournament/{tid}/standings"

DEFAULT_SETTINGS: Dict[str, Any] = {
    "format_filter": "CRI",
    "min_players": 100,
    "max_tournaments": 200,
    "delay_between_requests": 1.5,
    "request_timeout": 20,
    "max_retries": 2,
    "recent_days_high_weight": 7,
    "recent_weight": 1.0,
    "older_weight": 0.5,
    "max_listing_pages": 30,
    "output_file": "online_tournament_top8_decks.csv",
}

# Limitless r2 CDN slug pattern — shared with archetype_icons_scraper.
ICON_URL_PATTERN = re.compile(
    r"r2\.limitlesstcg\.net/pokemon/gen9/([a-z0-9\-]+)\.png", re.IGNORECASE
)

# Format filter flows through to the URL ?format= query parameter.
# Limitless treats the value case-insensitively but lowercase is what
# the live site shows in its querystrings.
def _normalize_format(value: str) -> str:
    return (value or "").strip().lower()


# Read format_window.current_set as a runtime fallback for the
# format_filter default. Hardcoded set codes (PFL, POR, ...) rot
# every rotation; this reads the same source of truth the predictor
# uses so the scraper stays current without per-rotation edits.
def _current_set_code(fallback: str = '') -> str:
    """Das laufende Set aus data/format_window.json.

    Der Rueckfallwert war bis zum 21.08.2026 die Zeichenkette 'CRI' — das
    Set, das beim Schreiben dieser Zeile gerade lief. Ein einziger nicht
    lesbarer Zugriff auf format_window.json (OSError, kaputtes JSON) liess
    den Scraper deshalb still ins VORLETZTE Format zurueckfallen, und die
    Selbstheilung darunter ueberschrieb damit sogar ein korrekt
    eingestelltes format_filter. Ein hart geschriebenes Set-Kuerzel altert
    bei jeder Rotation; ein leerer Rueckfall nicht: er laesst die
    ausdrueckliche Einstellung gewinnen, statt sie zu verdraengen.
    """
    candidates = [
        os.path.join(_PROJECT_ROOT, 'data', 'format_window.json'),
    ]
    try:
        from card_scraper_shared import get_data_dir as _gdd
        candidates.insert(0, os.path.join(_gdd(), 'format_window.json'))
    except Exception:
        pass
    for p in candidates:
        if os.path.isfile(p):
            try:
                with open(p, 'r', encoding='utf-8') as f:
                    fw = json.load(f)
                v = str(fw.get('current_set') or '').strip().upper()
                if v:
                    return v
            except (OSError, json.JSONDecodeError):
                pass
    return fallback


def _repo_data_dir() -> str:
    """Repo /data dir — what the FRONTEND reads. Don't use the
    backend/core/data fallback that other scrapers default to."""
    try:
        gd = get_data_dir()
        # get_data_dir() returns backend/core/data; we want repo root /data
        # (consistent with archetype_icons_scraper).
        if "core" in gd.replace("\\", "/").split("/"):
            return os.path.join(_PROJECT_ROOT, "data")
        return gd
    except Exception:  # noqa: BLE001
        return os.path.join(_PROJECT_ROOT, "data")


# ── Tournament listing ──────────────────────────────────────────────
# SPIELFORMAT DER TURNIERLISTE (FE-88-Nebenbefund, gemessen 15.12.2026).
#
# Der Parameter `format` der Liste /tournaments/completed nimmt das
# SPIELFORMAT (STANDARD, EXPANDED, SS, SM, ... — so steht es im Auswahlfeld
# der Seite), kein Set-Kuerzel. Bis heute ging hier das Set-Kuerzel hinein
# ("dlr"); Limitless kennt das nicht und liefert dann ALLE Formate. Dass
# trotzdem nur Standard ankam, war Zufall: grosse Online-Turniere sind fast
# immer Standard. Am 13.12.2026 kam "The Seville Series - SVI-ASC" (Format
# RMGP, 383 Spieler) durch und schrieb 17 Altformat-Decks (Gardevoir,
# Gholdengo, Roaring Moon, Future Hands ...) als DLR in die Top-8-Datei.
# Gegenprobe in Chrome: ?format=dlr zeigt Seville, ?format=STANDARD nicht.
# Das Set-Kuerzel bleibt das ETIKETT der Zeilen (source_format).
LISTING_SPIELFORMAT = "STANDARD"


def _listing_params(page: int, spielformat: str = LISTING_SPIELFORMAT) -> Dict[str, str]:
    params = {"game": "PTCG", "format": (spielformat or LISTING_SPIELFORMAT).strip().upper()}
    if page > 1:
        params["page"] = str(page)
    return params


def _fetch_listing_page(format_filter: str, page: int) -> List[Dict[str, Any]]:
    """Pull one page of completed STANDARD tournaments. Each entry:
       { 'id': '69e..', 'date': datetime|None, 'players': int }
    format_filter ist nur noch das Etikett (Set-Kuerzel); gefiltert wird
    nach dem Spielformat, siehe LISTING_SPIELFORMAT."""
    params = _listing_params(page)
    url = f"{BASE_URL}{LISTING_PATH}?{urllib.parse.urlencode(params)}"
    logger.debug("Listing fetch: %s", url)
    soup = fetch_page_bs4(url)
    if not soup:
        return []

    table = soup.find("table")
    if not table:
        return []

    out: List[Dict[str, Any]] = []
    for row in table.find_all("tr"):
        if row.find("th"):
            continue
        cells = row.find_all("td")
        if len(cells) < 6:
            continue
        # Date cell holds the link to the tournament + data-time epoch.
        link = cells[1].find("a", class_="date") if len(cells) > 1 else None
        if not link:
            link = row.find("a", href=re.compile(r"/tournament/[^/]+/(standings|details)"))
        if not link:
            continue
        href = link.get("href", "")
        m = re.search(r"/tournament/([^/]+)/", href)
        if not m:
            continue
        tid = m.group(1)
        # Date from data-time (ms epoch). Falls back to None if missing.
        date_attr = link.get("data-time") if link else None
        try:
            date = (
                datetime.fromtimestamp(int(date_attr) / 1000, tz=timezone.utc)
                if date_attr else None
            )
        except (TypeError, ValueError):
            date = None
        # Player-count cell (index 5 in current layout).
        players = 0
        for cell in cells:
            txt = cell.get_text(strip=True)
            if txt.isdigit() and 1 < int(txt) < 9999:
                players = int(txt)
                break
        if players <= 0:
            continue
        out.append({"id": tid, "date": date, "players": players})
    return out


def _enumerate_tournaments(settings: Dict[str, Any]) -> List[Dict[str, Any]]:
    """Walk listing pages until we hit the max-tournaments cap, the
    max-pages cap, or run out of qualifying entries."""
    fmt = settings.get("format_filter") or _current_set_code()
    if not fmt:
        # Ohne Set-Kuerzel wuerde die Turnierliste OHNE Formatfilter
        # abgefragt — das Ergebnis waere ein Querschnitt durch alle
        # Formate, der wie ein Meta-Snapshot aussieht. Lieber nichts
        # holen und es sagen (CLAUDE.md: melden, nicht still reparieren).
        logger.error(
            "Kein Formatfilter: weder settings.format_filter noch "
            "data/format_window.json liefern ein Set-Kuerzel. Abbruch."
        )
        print("::error::online_tournament_scraper: kein Formatfilter bestimmbar "
              "(settings + format_window.json leer) — keine Turniere geholt.")
        return []
    min_players = int(settings.get("min_players", 100))
    max_tournaments = int(settings.get("max_tournaments", 200))
    max_pages = int(settings.get("max_listing_pages", 30))
    delay = float(settings.get("delay_between_requests", 1.5))

    qualifying: List[Dict[str, Any]] = []
    seen_ids = set()
    for page in range(1, max_pages + 1):
        page_rows = _fetch_listing_page(fmt, page)
        if not page_rows:
            logger.info("No more tournaments at page %d — stopping listing walk.", page)
            break
        added_this_page = 0
        for row in page_rows:
            if row["id"] in seen_ids:
                continue
            seen_ids.add(row["id"])
            if row["players"] < min_players:
                continue
            qualifying.append(row)
            added_this_page += 1
            if len(qualifying) >= max_tournaments:
                break
        logger.info(
            "Page %d: scanned %d tournaments, kept %d (>= %d players). Total so far: %d",
            page, len(page_rows), added_this_page, min_players, len(qualifying),
        )
        if len(qualifying) >= max_tournaments:
            break
        time.sleep(delay)
    return qualifying


# ── Standings parsing ───────────────────────────────────────────────
def _parse_winrate(text: str) -> Optional[float]:
    """Pull a "65.45%" style number out of a standings cell. Returns
    None for blank / "-" cells."""
    if not text:
        return None
    m = re.search(r"(-?\d+(?:\.\d+)?)\s*%?", text.replace(",", "."))
    if not m:
        return None
    try:
        return float(m.group(1))
    except ValueError:
        return None


def _slugs_from_row(row) -> List[str]:
    """Same logic as archetype_icons_scraper: read the r2 image URLs
    and return up to 2 slugs in document order."""
    slugs: List[str] = []
    seen = set()
    for img in row.find_all("img"):
        src = img.get("src") or ""
        m = ICON_URL_PATTERN.search(src)
        if m:
            slug = m.group(1).lower()
        else:
            alt = (img.get("alt") or "").strip().lower().replace(" ", "-")
            classes = img.get("class") or []
            if not (classes and "pokemon" in classes and alt):
                continue
            slug = alt
        if slug and slug not in seen:
            seen.add(slug)
            slugs.append(slug)
    return slugs[:2]


def _archetype_for_slugs(slugs: List[str]) -> str:
    """Canonicalise via Phase-3 matcher; fall back to a Title-Case join
    so the name still renders something readable when the matcher
    isn't available or the signature is unknown."""
    if not slugs:
        return ""
    if _matcher is not None:
        canonical = _matcher.canonicalize_by_slugs(slugs)
        if canonical:
            return canonical
    parts = [s.replace("-", " ").title() for s in slugs]
    return " ".join(parts)


def _archetype_from_row(row) -> str:
    """Den Decknamen nehmen, den die Seite selbst vergibt.

    SC-3, gemessen 26.09.2026: jede Standings-Zeile traegt den Link
    `/tournament/<id>/metagame/<deck-id>` mit `data-tooltip="<Deckname>"`
    — dieselben Namen wie die Ladder ("Basic Box", "Dhelmise",
    "Ogerpon Meganium Hydrapple"). Frueher wurde der Name aus den zwei
    Sprites zurueckgerechnet. Mehrere Decks teilen sich aber dasselbe
    Sprite-Paar (ogerpon+clefairy: "Clefairy Ogerpon" UND "Basic Box";
    ogerpon+hydrapple: "Hydrapple Ogerpon", "Ogerpon Hydrapple",
    "Ogerpon Meganium Hydrapple"), und der Abgleich ueber das Paar nahm
    irgendeinen davon. Folge: Basic Box (4,84 % der Ladder) fehlte in
    online_tournament_top8_decks.csv ganz, seine 554 Antritte standen
    unter "Clefairy Ogerpon" (33 Ladder-Listen).

    Leerer Rueckgabewert = die Zeile traegt keinen Decknamen; dann
    rechnet der Aufrufer wie bisher aus den Sprites.
    """
    for a in row.find_all("a", href=True):
        if "/metagame/" not in a["href"]:
            continue
        spitze = a.find(attrs={"data-tooltip": True})
        name = (spitze.get("data-tooltip") if spitze else "") or ""
        name = name.strip()
        if name:
            return name
    return ""


def _fetch_standings(tid: str) -> List[Dict[str, Any]]:
    """Return one row per player: { placement, archetype, winrate }."""
    url = f"{BASE_URL}{STANDINGS_PATH_TPL.format(tid=tid)}"
    soup = fetch_page_bs4(url)
    if not soup:
        return []
    table = soup.find("table")
    if not table:
        return []
    out: List[Dict[str, Any]] = []
    for row in table.find_all("tr"):
        if row.find("th"):
            continue
        cells = row.find_all("td")
        if len(cells) < 4:
            continue
        place_text = cells[0].get_text(strip=True)
        try:
            placement = int(place_text)
        except ValueError:
            continue
        slugs = _slugs_from_row(row)
        if not slugs:
            continue
        archetype = _archetype_from_row(row) or _archetype_for_slugs(slugs)
        # Standings rows show two percentages: the player's actual
        # win-rate first, then resistance / opponent-win-rate. Take the
        # FIRST percent-shaped cell so we capture the player's WR, not
        # the OMW which is typically higher and meaningless to us here.
        winrate = None
        for cell in cells[2:]:
            wr = _parse_winrate(cell.get_text(strip=True))
            if wr is not None and 0 <= wr <= 100:
                winrate = wr
                break
        out.append({
            "placement": placement,
            "archetype": archetype,
            "winrate": winrate,
        })
    return out


# ── Aggregation ─────────────────────────────────────────────────────
def _tournament_weight(date: Optional[datetime], settings: Dict[str, Any]) -> float:
    """Recent tournaments get full weight, older get the discount.
    Tournaments without a date get the discount weight too — better to
    under-count than to falsely promote stale data to recent."""
    if not date:
        return float(settings.get("older_weight", 0.5))
    days = (datetime.now(tz=timezone.utc) - date).total_seconds() / 86400.0
    if days <= float(settings.get("recent_days_high_weight", 7)):
        return float(settings.get("recent_weight", 1.0))
    return float(settings.get("older_weight", 0.5))


def aggregate(tournaments: List[Dict[str, Any]],
              settings: Dict[str, Any]
              ) -> Tuple[List[Dict[str, Any]], List[Dict[str, Any]]]:
    """Walk the tournament rows, return (per-archetype aggregate stats,
    per-tournament winners). The winners list feeds Predictor 4.7 in
    Meta Call (Online-Tournament-Win Signal): a fresh place-1 finish
    in a ≥150-player online tournament is a leading indicator of
    share growth for that archetype at the next in-person event.
    Indianapolis post-mortem cited this exact signal for Ogerpon
    Meganium Hydrapple ("1st of 341 at Championships of Doom VIII").
    """
    delay = float(settings.get("delay_between_requests", 1.5))
    fmt_label = (settings.get("format_filter") or "").upper().strip()
    stats: Dict[str, Dict[str, Any]] = {}
    winners: List[Dict[str, Any]] = []

    for i, t in enumerate(tournaments, 1):
        weight = _tournament_weight(t.get("date"), settings)
        date_iso = t["date"].isoformat() if t.get("date") else ""
        logger.info(
            "[%d/%d] standings %s (%d players, weight %.2f, %s)",
            i, len(tournaments), t["id"], t["players"], weight, date_iso[:10],
        )
        rows = _fetch_standings(t["id"])
        if not rows:
            logger.warning("  empty standings — skipping")
            time.sleep(delay)
            continue
        for r in rows:
            arch = r["archetype"]
            if not arch:
                continue
            entry = stats.setdefault(arch, {
                "tournaments_seen": set(),
                "total_brought_weighted": 0.0,
                "top8_count_weighted": 0.0,
                "top16_count_weighted": 0.0,
                # Plain head counts alongside the weighted ones. The
                # weighting exists so the RATE follows recency; it has no
                # business in a number the UI labels "entries". Shipped
                # 02.09.2026 after the operator: "wie kann es hier ,5
                # Antritte geben? entweder man hat teilgenommen oder nicht
                # aber halb teilnehmen geht nicht" — and he is right, a
                # count that reads 532.5 is not a count.
                "total_brought": 0,
                "top8_count": 0,
                "top16_count": 0,
                "winrate_sum_top8": 0.0,
                "winrate_n_top8": 0,
                "last_seen_date": None,
            })
            entry["tournaments_seen"].add(t["id"])
            entry["total_brought_weighted"] += weight
            entry["total_brought"] += 1
            place = r["placement"]
            if place <= 8:
                entry["top8_count_weighted"] += weight
                entry["top8_count"] += 1
                wr = r.get("winrate")
                if isinstance(wr, (int, float)):
                    entry["winrate_sum_top8"] += wr
                    entry["winrate_n_top8"] += 1
            if place <= 16:
                entry["top16_count_weighted"] += weight
                entry["top16_count"] += 1
            tdate = t.get("date")
            if tdate is not None:
                cur = entry["last_seen_date"]
                if cur is None or tdate > cur:
                    entry["last_seen_date"] = tdate
            # Predictor 4.7 capture — per-tournament winner row.
            # One row per (tournament, place=1) — multi-pilot ties at
            # place 1 (rare but possible) yield multiple rows; the
            # frontend de-dupes by (date, deck) when reading.
            if place == 1:
                winners.append({
                    "tournament_id":    t["id"],
                    "tournament_date":  date_iso[:10] if date_iso else "",
                    "format":           fmt_label,
                    "player_count":     t.get("players", 0),
                    "winner_archetype": arch,
                    "winner_winrate":   r.get("winrate") if isinstance(r.get("winrate"), (int, float)) else "",
                })
        time.sleep(delay)

    # Finalise into list with conv-rates + last-seen string.
    out: List[Dict[str, Any]] = []
    for arch, e in stats.items():
        brought = e["total_brought_weighted"]
        top8_rate = (e["top8_count_weighted"] / brought) if brought > 0 else 0.0
        top16_rate = (e["top16_count_weighted"] / brought) if brought > 0 else 0.0
        avg_wr_top8 = (
            e["winrate_sum_top8"] / e["winrate_n_top8"]
            if e["winrate_n_top8"] > 0 else 0.0
        )
        last_seen = (
            e["last_seen_date"].strftime("%Y-%m-%d")
            if e["last_seen_date"] else ""
        )
        out.append({
            "deck_name": arch,
            "tournaments_seen": len(e["tournaments_seen"]),
            "total_brought_weighted": round(brought, 3),
            "top8_count_weighted": round(e["top8_count_weighted"], 3),
            "top16_count_weighted": round(e["top16_count_weighted"], 3),
            "total_brought": e["total_brought"],
            "top8_count": e["top8_count"],
            "top16_count": e["top16_count"],
            "top8_conv_rate": round(top8_rate, 4),
            "top16_conv_rate": round(top16_rate, 4),
            "avg_winrate_in_top8": round(avg_wr_top8, 2),
            "last_seen_date": last_seen,
            "source_format": (settings.get("format_filter") or _current_set_code()).upper(),
        })
    out.sort(key=lambda r: r["total_brought_weighted"], reverse=True)
    # Sort winners chronologically descending so the engine consumer can
    # short-circuit on the freshness cap (last 21 days) without scanning
    # the full backlog.
    winners.sort(key=lambda w: (w.get("tournament_date") or ""), reverse=True)
    return out, winners


def write_csv(rows: List[Dict[str, Any]], path: str) -> None:
    fields = [
        "deck_name", "tournaments_seen", "total_brought_weighted",
        "top8_count_weighted", "top16_count_weighted",
        "top8_conv_rate", "top16_conv_rate",
        "avg_winrate_in_top8", "last_seen_date", "source_format",
        # Angehaengt, nicht eingeschoben: data/_consumers.md — eine Spalte
        # dazu ist sicher, eine umbenannte oder verschobene bricht andere
        # Projekte, die diese Datei aus main lesen.
        "total_brought", "top8_count", "top16_count",
    ]
    os.makedirs(os.path.dirname(path), exist_ok=True)
    with open(path, "w", newline="", encoding="utf-8-sig") as f:
        writer = csv.DictWriter(f, fieldnames=fields, delimiter=";")
        writer.writeheader()
        for r in rows:
            writer.writerow(r)
    logger.info("Wrote %d rows -> %s", len(rows), path)


# ── Entry point ─────────────────────────────────────────────────────
def main() -> int:
    parser = argparse.ArgumentParser(description="Scrape Limitless online-tournament top-8 data")
    parser.add_argument("--format", type=str, help="Override format_filter (e.g. PFL)")
    parser.add_argument("--days", type=int, help="Override recent_days_high_weight")
    parser.add_argument("--max-tournaments", type=int, help="Override max_tournaments")
    parser.add_argument("--min-players", type=int, help="Override min_players")
    parser.add_argument("--dry-run", action="store_true",
                        help="Walk listing + log counts but skip standings + CSV write")
    args = parser.parse_args()

    settings = load_settings("online_tournament_scraper_settings.json", DEFAULT_SETTINGS)
    if args.format:
        settings["format_filter"] = args.format
    if args.days is not None:
        settings["recent_days_high_weight"] = args.days
    if args.max_tournaments is not None:
        settings["max_tournaments"] = args.max_tournaments
    if args.min_players is not None:
        settings["min_players"] = args.min_players

    logger.info(
        "Settings: format=%s min_players=%d max_tournaments=%d recent_days=%d",
        settings.get("format_filter"), int(settings.get("min_players", 100)),
        int(settings.get("max_tournaments", 200)),
        int(settings.get("recent_days_high_weight", 7)),
    )
    if _matcher is None:
        logger.warning("ArchetypeMatcher unavailable — archetype names will be slug-joined")

    tournaments = _enumerate_tournaments(settings)
    if not tournaments:
        logger.error("No qualifying tournaments found.")
        return 1
    logger.info("Qualifying tournaments: %d", len(tournaments))

    if args.dry_run:
        logger.info("[DRY RUN] skipping standings fetch + CSV write")
        for t in tournaments[:10]:
            logger.info("  %s  %s  players=%d",
                        t["id"], t["date"].strftime("%Y-%m-%d") if t.get("date") else "????-??-??",
                        t["players"])
        return 0

    rows, winners = aggregate(tournaments, settings)
    out_path = os.path.join(_repo_data_dir(), settings.get("output_file", "online_tournament_top8_decks.csv"))
    write_csv(rows, out_path)

    # Predictor 4.7 — write per-tournament winners to a separate CSV
    # that Meta Call reads at boot. Always overwritten on each run so a
    # tournament whose result was corrected upstream propagates to the
    # engine on the next reload. Format-scoped: separate runs per
    # format produce separate files that the frontend merges.
    winners_path = os.path.join(
        _repo_data_dir(),
        settings.get("winners_output_file", "online_tournament_winners.csv"),
    )
    winners_header = [
        "tournament_id", "tournament_date", "format",
        "player_count", "winner_archetype", "winner_winrate",
    ]
    # Merge-write: keep entries from OTHER formats already on disk so a
    # single-format run doesn't wipe the multi-format history.
    existing_winners: List[Dict[str, Any]] = []
    fmt_label = (settings.get("format_filter") or "").upper().strip()
    # Every tournament re-scraped THIS run supersedes its old row, whatever
    # format that row was stamped with. The keep-other-formats rule alone
    # preserved rows forever, which froze a mislabeling bug in place: when
    # format_filter sat at 'CRI' past the 2026-07-17 rotation, tournaments
    # played under PBL were stamped 'CRI' — and once the filter was fixed,
    # "keep rows whose format differs" would have protected exactly those
    # wrong rows from ever being corrected.
    rescraped_ids = {str(w.get("tournament_id") or "").strip() for w in winners}
    if os.path.exists(winners_path):
        try:
            with open(winners_path, "r", newline="", encoding="utf-8") as f:
                for row in csv.DictReader(f):
                    if str(row.get("tournament_id") or "").strip() in rescraped_ids:
                        continue
                    if (row.get("format") or "").upper() != fmt_label:
                        existing_winners.append(row)
        except (OSError, csv.Error) as exc:
            logger.warning("Could not read existing winners CSV (%s) — overwriting", exc)
    merged = existing_winners + winners
    with open(winners_path, "w", newline="", encoding="utf-8") as f:
        w = csv.DictWriter(f, fieldnames=winners_header, extrasaction="ignore")
        w.writeheader()
        for row in merged:
            w.writerow(row)
    logger.info(
        "Wrote %d winner rows (this run: %d, other formats preserved: %d) → %s",
        len(merged), len(winners), len(existing_winners), winners_path,
    )

    print(json.dumps({
        "tournaments_scraped": len(tournaments),
        "archetypes_seen": len(rows),
        "winners_captured": len(winners),
        "top_3": [r["deck_name"] for r in rows[:3]],
        "output": out_path,
        "winners_output": winners_path,
    }, indent=2))
    return 0


if __name__ == "__main__":
    sys.exit(main())
