#!/usr/bin/env python3
"""Kommende Majors — data/major_termine.json (TS-53, Widget der Apps).

Quelle: limitlesstcg.com/tournaments/upcoming, Zeilen <tr data-date data-country data-name data-format>. Laeuft im
Wochenlauf ueber build_jp_vorbereitung.py. Antwortet die Seite nicht oder liefert sie keine Zeile, bleibt der Bestand
stehen (Warnung); vergangene Termine blendet das Widget selbst aus. Champions League (Japan, eigenes Format) ist nicht dabei.
"""
from __future__ import annotations

import datetime
import html
import json
import re
import sys
import urllib.request
from pathlib import Path

ZIEL = Path(__file__).resolve().parent.parent / "data" / "major_termine.json"
URL = "https://limitlesstcg.com/tournaments/upcoming"
ARTEN = (("Regional ", "Regional"), ("Special Event ", "Special Event"))


def lies(seite: str) -> list[dict]:
    aus = []
    for zeile in re.findall(r"<tr\b[^>]*\bdata-date=[^>]*>", seite):
        a = {k: html.unescape(v).strip() for k, v in re.findall(r'data-(\w+)="([^"]*)"', zeile)}
        if a.get("format") != "standard" or not re.fullmatch(r"\d{4}-\d\d-\d\d", a.get("date", "")) or not a.get("name"):
            continue
        art, ort = next(((art, a["name"][len(vor):]) for vor, art in ARTEN if a["name"].startswith(vor)), ("", a["name"]))
        ic = re.fullmatch(r"([A-Z]{3,5}) \d{4}, (.+)", a["name"])  # „EUIC 2027, London“
        if ic:
            art, ort = ic.groups()
        aus.append({"datum": a["date"], "ort": re.sub(r", [A-Z]{2}$", "", ort), "art": art or "Major", "land": a.get("country", ""), "name": a["name"]})
    return sorted(aus, key=lambda x: (x["datum"], x["ort"]))


def main() -> int:
    try:
        anfrage = urllib.request.Request(URL, headers={"User-Agent": "Mozilla/5.0 (TheDipidis)"})
        with urllib.request.urlopen(anfrage, timeout=30) as r:
            termine = lies(r.read().decode("utf-8", "replace"))
    except (OSError, ValueError) as e:
        print(f"::warning::Major-Termine nicht geholt ({type(e).__name__}: {e}), es bleibt der Bestand")
        return 0
    if not termine:
        print("::warning::Major-Termine: keine Zeile gefunden (Seite umgebaut?), es bleibt der Bestand")
        return 0
    schreibe(termine)
    print(f"{len(termine)} Major-Termine")
    return 0


def schreibe(termine: list[dict]) -> None:
    ZIEL.write_text(json.dumps({"_meta": {"beschreibung": "Kommende Majors im Standard-Format fuer das Widget der Apps (scripts/major_termine.py).", "quelle": URL,
                                          "stand": datetime.date.today().isoformat()}, "termine": termine}, ensure_ascii=False, indent=1) + "\n", encoding="utf-8")


if __name__ == "__main__":
    sys.exit(main())
