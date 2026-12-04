#!/usr/bin/env python3
"""Scrape the list of items actually available in Pokémon Champions from
Serebii's Champions items page and write data/champions_available_items.json.

Why: the otterlyclueless dataset (used for the Look-up / Nachschlagen tab)
carries the full held-item list (~583), but Champions only makes a subset
of those usable. Serebii's Champions items page is the reliable, current
list of what's actually in the game; we intersect against it so the web
"Champions only" filter can hide items that aren't available yet.

Network: Serebii blocks generic bots locally; this runs in CI (open
egress) with a browser User-Agent. Fail-soft — on any error the caller
keeps the committed JSON.

Output: { "_meta": {...}, "items": ["Big Root", "Choice Scarf", ...] }
(English item names exactly as Serebii lists them, minus the "ItemDex"
nav link). Item-name matching in the build is normalisation-tolerant.
"""

import json
import os
import re
import sys
import urllib.request

URL = "https://www.serebii.net/pokemonchampions/items.shtml"
UA = {"User-Agent": "Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 "
                    "(KHTML, like Gecko) Chrome/124 Safari/537.36"}

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.dirname(HERE)
OUT = os.path.join(ROOT, "data", "champions_available_items.json")
NAMEN_DE = os.path.join(ROOT, "data", "champions_names_de.json")

# ── ZWEITE QUELLE: op.gg (WZ-55, 04.12.2026) ─────────────────────────
#
# BEFUND: Mega-Heatran, -Latias, -Latios und -Tatsugiri kamen ins Spiel,
# ihre Steine wurden in den Nutzungsdaten getragen — Serebiis Liste
# fuehrte sie nicht. Im Browser gemessen: op.gg fuehrt 213 Items, darunter
# die vier Steine (markiert "Neu"); Serebii 209.
#
# op.gg darf NUR ergaenzen, nie ersetzen, und nur mit einem zweiten
# Beleg fuer die Schreibweise: der englische Name muss in der deutschen
# Namensliste (pokemonexperte.de, data/champions_names_de.json) stehen.
# Gemessen: ohne diese Bedingung kaemen vier Steine in einer ZWEITEN
# Schreibweise dazu (op.gg "scolipedite", Serebii und die Nutzungsdaten
# "Scolipite") — derselbe Gegenstand zweimal.
OPGG_URL = "https://op.gg/de/pokemon-champions/items"
# Gemessen 04.12.2026: 213 Items. Darunter gilt die Seite als nicht gelesen.
OPGG_MINDEST = 150


def fetch(url):
    req = urllib.request.Request(url, headers=UA)
    with urllib.request.urlopen(req, timeout=40) as r:
        if r.status != 200:
            raise RuntimeError(f"HTTP {r.status}")
        return r.read().decode("utf-8", "replace")


def parse_items(html):
    # Serebii links each item to /itemdex/<name>.shtml — the anchor text is
    # the display name. The first such link is the "ItemDex" breadcrumb.
    rx = re.compile(r'href="/itemdex/[^"]*"[^>]*>([^<]+)</a>', re.I)
    out, seen = [], set()
    for m in rx.findall(html):
        name = re.sub(r"\s+", " ", m).strip()
        if not name or name.lower() == "itemdex":
            continue
        key = name.lower()
        if key in seen:
            continue
        seen.add(key)
        out.append(name)
    return out


def parse_opgg(html):
    """{slug: deutscher Name} aus der op.gg-Itemtabelle. Jede Zeile hat zwei
    Links auf dieselbe Strecke: das Bild (Name im alt-Text) und den Namen
    als Linktext."""
    rx = re.compile(
        r'href="[^"]*/pokemon-champions/items/([a-z0-9-]+)[^"]*"[^>]*>(.*?)</a>',
        re.I | re.S)
    out = {}
    for slug, inhalt in rx.findall(html):
        text = re.sub(r"<[^>]+>", "", inhalt).strip()
        if not text:
            m = re.search(r'alt="([^"]+)"', inhalt)
            text = m.group(1).strip() if m else ""
        if text or slug not in out:
            out[slug] = text
    return out


def _norm(s):
    return re.sub(r"[^a-z0-9]", "", str(s).lower())


def ergaenze_aus_opgg(items, opgg, namen_de):
    """Items, die op.gg fuehrt und Serebii nicht — nur mit belegter
    englischer Schreibweise (Schluessel der deutschen Namensliste)."""
    vorhanden = {_norm(x) for x in items}
    belegt = {_norm(en): en for en in (namen_de or {})}
    neu = []
    for slug, de in sorted(opgg.items()):
        k = _norm(slug)
        if k in vorhanden or k not in belegt:
            continue
        vorhanden.add(k)
        neu.append({"en": belegt[k], "de": de, "slug": slug})
    return neu


def main():
    try:
        html = fetch(URL)
        items = parse_items(html)
    except Exception as e:  # noqa: BLE001 — fail-soft for CI
        print(f"ERROR scraping Champions items: {e}", file=sys.stderr)
        return 1
    if len(items) < 50:
        print(f"ERROR: only {len(items)} items parsed — refusing to overwrite",
              file=sys.stderr)
        return 1
    zweit = []
    try:
        namen_de = json.load(open(NAMEN_DE, encoding="utf-8")).get("items") or {}
        opgg = parse_opgg(fetch(OPGG_URL))
        if len(opgg) < OPGG_MINDEST:
            # Umgebaute oder halb geladene Seite (Cloudflare, Layout):
            # wie ein Netzfehler behandeln, sonst fallen getragene Steine
            # still aus der Liste.
            raise RuntimeError(f"nur {len(opgg)} Items gelesen (< {OPGG_MINDEST})")
        zweit = ergaenze_aus_opgg(items, opgg, namen_de)
        print(f"op.gg: {len(opgg)} Items, {len(zweit)} ergaenzt: "
              + ", ".join(z["en"] for z in zweit))
    except Exception as e:  # noqa: BLE001 — Zweitquelle ist fail-soft
        print(f"::warning::op.gg-Items nicht gelesen ({e}) — nur Serebii",
              file=sys.stderr)
        # Was ein frueherer Lauf von op.gg belegt hat, bleibt stehen, bis
        # Serebii es selbst fuehrt — sonst faellt ein getragener Stein
        # wegen eines einzigen Netzfehlers wieder aus der Liste.
        try:
            alt = json.load(open(OUT, encoding="utf-8"))
            vorhanden = {_norm(x) for x in items}
            zweit = [z for z in (alt.get("_meta") or {}).get("aus_zweitquelle") or []
                     if _norm(z.get("en")) not in vorhanden]
        except Exception:  # noqa: BLE001
            zweit = []
    items = items + [z["en"] for z in zweit]
    out = {
        "_meta": {
            "source": URL,
            "description": "Items available in Pokémon Champions (English names, "
                           "as listed by Serebii's Champions items page; "
                           "aus_zweitquelle: added from op.gg, spelling "
                           "confirmed by pokemonexperte.de).",
            "count": len(items),
            "zweitquelle": OPGG_URL,
            "aus_zweitquelle": zweit,
        },
        "items": items,
    }
    with open(OUT, "w", encoding="utf-8") as f:
        json.dump(out, f, ensure_ascii=False, indent=1)
    print(f"Wrote {OUT} — {len(items)} Champions items")
    return 0


if __name__ == "__main__":
    sys.exit(main())
