#!/usr/bin/env python3
"""Kommende Majors — data/major_termine.json (TS-53, Widget der Apps).

Quelle: limitlesstcg.com/tournaments/upcoming, Zeilen <tr data-date data-country data-name data-format>. Laeuft im
Wochenlauf ueber build_jp_vorbereitung.py. Antwortet die Seite nicht oder liefert sie keine Zeile, bleibt der Bestand
stehen (Warnung); schrumpft die Liste auf weniger als die Haelfte, ebenso; vergangene Termine blendet das Widget selbst aus. Champions League (Japan, eigenes Format) ist nicht dabei.
"""
from __future__ import annotations

import datetime
import html
import http.client
import json
import re
import sys
import urllib.request
from pathlib import Path

ZIEL = Path(__file__).resolve().parent.parent / "data" / "major_termine.json"
URL = "https://limitlesstcg.com/tournaments/upcoming"
ARTEN = (("Regional ", "Regional"), ("Special Event ", "Special Event"))


def sonntag(datum: str) -> str:
    """Majors enden am Sonntag: Regionals beginnen samstags, EUIC und NAIC freitags. Die Quelle nennt nur den Beginn."""
    d = datetime.date.fromisoformat(datum)
    return (d + datetime.timedelta(days=6 - d.weekday())).isoformat()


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
        aus.append({"datum": a["date"], "bis": sonntag(a["date"]), "ort": re.sub(r", [A-Z]{2}$", "", ort), "art": art or "Major", "land": a.get("country", ""), "name": a["name"]})
    return sorted(aus, key=lambda x: (x["datum"], x["ort"]))


def main() -> int:
    try:
        anfrage = urllib.request.Request(URL, headers={"User-Agent": "Mozilla/5.0 (TheDipidis)"})
        with urllib.request.urlopen(anfrage, timeout=30) as r:
            termine = lies(r.read().decode("utf-8", "replace"))
    except (OSError, ValueError, http.client.HTTPException) as e:
        print(f"::warning::Major-Termine nicht geholt ({type(e).__name__}: {e}), es bleibt der Bestand")
        return 0
    if not termine:
        print("::warning::Major-Termine: keine Zeile gefunden (Seite umgebaut?), es bleibt der Bestand")
        return 0
    heute = datetime.date.today().isoformat()
    try:
        alt = json.loads(ZIEL.read_text(encoding="utf-8"))["termine"]
    except (OSError, ValueError, KeyError, TypeError):
        alt = []
    kuenftig = [t for t in alt if t.get("datum", "") > heute]
    if len(termine) < len(kuenftig) / 2:
        print(f"::warning::Major-Termine: nur noch {len(termine)} statt {len(kuenftig)} (Seite umgebaut?), es bleibt der Bestand")
        return 0
    # Ein laufendes Major steht vielleicht nicht mehr unter „upcoming“, gilt aber bis zum Sonntag
    da = {(t["datum"], t["name"]) for t in termine}
    termine = [t for t in alt if t.get("datum", "9") <= heute <= t.get("bis", "") and (t["datum"], t["name"]) not in da] + termine
    schreibe(termine)
    print(f"{len(termine)} Major-Termine")
    return 0


def schreibe(termine: list[dict]) -> None:
    ZIEL.write_text(json.dumps({"_meta": {"beschreibung": "Kommende Majors im Standard-Format fuer das Widget der Apps (scripts/major_termine.py).", "quelle": URL,
                                          "stand": datetime.date.today().isoformat()}, "termine": termine}, ensure_ascii=False, indent=1) + "\n", encoding="utf-8")


if __name__ == "__main__":
    sys.exit(main())
