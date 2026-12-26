#!/usr/bin/env python3
"""Welche Fassung einer Karte spielen die Listen? (FE-141, 26.12.2026)

Zwei Pokemon gleichen Namens sind zwei verschiedene Karten (Riolu MEG 76 und PRE 50: andere Attacken).
Die Kartenuebersicht fasst je Name zusammen und nannte nur die haeufigere: Mega Lucario „Riolu PRE 50
92,9 %“, MEG 76 fehlte ganz. Hier steht je Archetyp und Name der Anteil JEDER Fassung.

Gezaehlt wird je (Set, Nummer); Drucke DERSELBEN Karte fallen ueber `international_prints` zusammen, nie
ueber den Namen. Eine Liste kann beide Fassungen spielen — die Anteile addieren sich nicht zu 100.

Quellen: data/online_api_cards_<FORMAT>.csv und data/tournament_cards_data_cards_<FORMAT>.csv.
Ausgabe: data/karten_fassungen.json
"""
import csv
import json
import re
import sys
from collections import defaultdict
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
DATA = ROOT / "data"
ZIEL = DATA / "karten_fassungen.json"
MINDESTANTEIL = 5.0   # Prozent der Listen, die den Namen ueberhaupt spielen koennen (alle Listen des Archetyps)
MINDEST_LISTEN = 3
MINDESTBASIS = 20     # darunter keine Prozente (Hausregel DA-50)


def schluessel(archetyp: str) -> str:
    """Dieselbe Regel wie `kartenFassungenSchluessel` in js/karten-fassungen.js."""
    return re.sub(r"[^a-z0-9]+", " ", re.sub(r"['’‘]", "", (archetyp or "").lower())).strip()


def lies(pfad: Path, trenner=";"):
    if not pfad.exists():
        return []
    with open(pfad, encoding="utf-8-sig", newline="") as f:
        return list(csv.DictReader(f, delimiter=trenner))


def zaehle(online, major, namen, karten, city=()):
    """`namen`: archetype_id → Anzeigename; `karten`: (Set, Nummer) → (ist Pokemon, Gruppe)."""
    listen = defaultdict(dict)                               # Archetyp → {Turnier: Listen}
    drin = defaultdict(lambda: defaultdict(int))             # (Archetyp, Name) → {(Turnier, Set, Nummer): Listen}

    def rein(arch, turnier, name, satz, nummer, mit, gesamt):
        listen[arch][turnier] = max(listen[arch].get(turnier, 0), gesamt)
        if karten.get((satz, nummer), (False, None))[0]:
            drin[(arch, name)][(turnier, satz, nummer)] += mit

    for r in online:
        name = namen.get(r["archetype_id"])
        if name:
            rein(schluessel(name), "o" + r["tournament_id"] + r["archetype_id"], r["card"], r["set"], r["number"], int(r["lists_with_card"]), int(r["lists_total"]))
    for r in major:
        rein(schluessel(r["archetype"]), "m" + r["tournament_id"] + r["archetype"], r["card_name"], r["set_code"], r["set_number"],
             int(r["deck_inclusion_count"] or 0), int(r["total_decks_in_archetype"] or 0))

    for r in city:                                       # erst Zeilen ab 26.12.2026 fuehren die Spalte
        for druck in filter(None, (r.get("drucke") or "").split("|")):
            ort, _, n = druck.rpartition(":")
            satz, _, nummer = ort.partition(" ")
            rein(schluessel(r["archetype"]), "c" + r["tournament_id"] + r["archetype"], r["card_name"], satz, nummer, int(n), int(r["total_decks_in_archetype"] or 0))

    aus = {}
    for (arch, name), drucke in drin.items():
        gesamt = sum(listen[arch].values())
        if gesamt < MINDESTBASIS:
            continue
        je, haeufig = defaultdict(int), defaultdict(lambda: defaultdict(int))
        for (turnier, satz, nummer), n in drucke.items():
            gruppe = karten[(satz, nummer)][1]
            je[(gruppe, turnier)] += n
            haeufig[gruppe][(satz, nummer)] += n
        summe = defaultdict(int)
        for (gruppe, turnier), n in je.items():      # zwei Drucke derselben Karte in EINER Liste zaehlen einmal
            summe[gruppe] += min(n, listen[arch][turnier])
        zeilen = []
        for gruppe, n in summe.items():
            anteil = 100 * n / gesamt
            if n >= MINDEST_LISTEN and anteil >= MINDESTANTEIL:
                satz, nummer = max(haeufig[gruppe], key=lambda k: (haeufig[gruppe][k], k))
                zeilen.append([satz, nummer, round(anteil, 1)])
        if len(zeilen) > 1:
            aus.setdefault(arch, {})[name] = sorted(zeilen, key=lambda z: (-z[2], z[0], z[1]))
    return {a: dict(sorted(k.items())) for a, k in sorted(aus.items())}


def main() -> int:
    fenster = json.loads((DATA / "format_window.json").read_text(encoding="utf-8"))
    fmt = f"{fenster['oldest_legal_set']}-{fenster['current_set']}"
    karten = {}
    for r in lies(DATA / "all_cards_database.csv", ","):
        pokemon = bool(re.search(r"\b(Basic|Stage [12])\b", r["type"] or "")) and "Energy" not in (r["type"] or "")
        karten[(r["set"], r["number"])] = (pokemon, r["international_prints"] or f"{r['set']}-{r['number']}")
    for r in lies(DATA / "japanese_cards_database.csv", ","):
        karten.setdefault((r["set"], r["number"]), (bool(re.search(r"\b(Basic|Stage [12])\b", r["type"] or "")) and "Energy" not in (r["type"] or ""), f"{r['set']}-{r['number']}"))
    namen = {r["archetype_id"]: r["archetype_name"] for r in lies(DATA / "online_api_archetypes.csv")}
    aus = zaehle(lies(DATA / f"online_api_cards_{fmt}.csv"), lies(DATA / f"tournament_cards_data_cards_{fmt}.csv"), namen, karten)
    city = zaehle([], [], {}, karten, lies(DATA / "city_league_analysis.csv"))
    if not aus and ZIEL.exists() and json.loads(ZIEL.read_text(encoding="utf-8"))["_meta"]["format"] == fmt:
        print("::warning::Karten-Fassungen: keine einzige gefunden — Bestand bleibt stehen.")
        return 0
    ZIEL.write_text(json.dumps({"_meta": {
        "beschreibung": "Je Archetyp und Pokemon-Name die gespielten Fassungen: [Set, Nummer, Prozent der Listen]. Nur Namen mit mindestens zwei Fassungen.",
        "format": fmt, "quelle": "online_api_cards und tournament_cards_data_cards dieses Formats",
        "mindestanteil": MINDESTANTEIL}, "archetypen": aus, "city_league": city}, ensure_ascii=False, indent=0) + "\n", encoding="utf-8")
    print(f"Karten-Fassungen {fmt}: {len(aus)} Archetypen, {sum(map(len, aus.values()))} Namen mit mehreren Fassungen")
    return 0


if __name__ == "__main__":
    sys.exit(main())
