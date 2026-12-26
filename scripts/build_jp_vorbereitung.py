#!/usr/bin/env python3
"""Vorbereitung auf das naechste Set — data/jp_vorbereitung.json (FE-139)

Hausi 23.12.2026: „was man alles braucht, um perfekt vorbereitet zu sein“. Japan
spielt das naechste Set Wochen frueher. Aus den City-League-Listen:

  neu        Karten, die es nur als Druck des laufenden Japan-Sets gibt
  passend    schon erhaeltliche Karten, die in den Decks mit neuen Karten stehen
             und durch das Set haeufiger gespielt werden
  bewegt     Trainer, die ueber alle Decks am staerksten steigen oder fallen

Warum ein Erzeuger und nicht der Browser: der Vergleich braucht die Listen VOR
dem Set (city_league_analysis_past.csv, 37 MB).

Gezaehlt werden Listen: je (Turnier, Archetyp) einmal total_decks_in_archetype,
je Karte die Summe von deck_inclusion_count. Pokemon werden ueber (Set, Nummer)
verbunden; Trainer und Energie ueber den Namen, weil alle Drucke dieselbe Karte
sind (Festlegung 18.12.2026). „geht im April“ = Marke H ohne spaeteren Nachdruck
(data/regulation_marks.json + international_prints).
"""
from __future__ import annotations

import csv
import json
import re
import sys
from collections import Counter, defaultdict
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
DATA = ROOT / "data"
ZIEL = DATA / "jp_vorbereitung.json"
MARKE_GEHT = "H"
# Englischer Erscheinungstag, soweit angekuendigt. Fehlt ein Set, steht einfach kein Datum da.
ENGLISCH_AB = {"M7": "2027-02-06"}
MIN_LISTEN = 200          # darunter ist ein Vorher/Nachher keine Aussage


def zahl(x) -> float:
    try:
        return float(str(x or 0).replace(",", "."))
    except ValueError:
        return 0.0


def ist_energie(r) -> bool:
    return "energy" in (r["type"] or "").lower()


def ist_pokemon(r) -> bool:
    return not re.search(r"supporter|item|tool|stadium|trainer|energy", (r["type"] or "").lower())


def schluessel(r):
    return (r["set_code"], r["set_number"]) if ist_pokemon(r) else r["card_name"]


def zaehle(zeilen, set_jp):
    """Listen gesamt, je Karte und je Archetyp."""
    gruppen, karten, je_deck, muster = {}, Counter(), defaultdict(Counter), {}
    kopien, max_neu = Counter(), defaultdict(Counter)
    decks = Counter()
    for r in zeilen:
        g = (r["tournament_id"] or r["period"], r["archetype"])
        if g not in gruppen:
            gruppen[g] = zahl(r["total_decks_in_archetype"])
            decks[r["archetype"]] += gruppen[g]
        k = schluessel(r)
        n = zahl(r["deck_inclusion_count"])
        karten[k] += n
        kopien[k] += zahl(r["total_count"])
        je_deck[r["archetype"]][k] += n
        muster.setdefault(k, r)
        if r["set_code"] == set_jp:
            max_neu[k][r["archetype"]] += n
    return {"listen": sum(gruppen.values()), "karten": karten, "kopien": kopien, "je_deck": je_deck,
            "decks": decks, "muster": muster, "neu_decks": max_neu}


def marken_index(d):
    aus = {}
    for marke, sets in d["marks"].items():
        for s, nrn in sets.items():
            for teil in str(nrn).split(","):
                m = re.fullmatch(r"(\d+)-(\d+)", teil)
                for n in (map(str, range(int(m[1]), int(m[2]) + 1)) if m else [teil]):
                    aus[(s, n)] = marke
    return aus


def berechne(jetzt, vorher, set_jp, marken, drucke, bilder):
    a, b = zaehle(jetzt, set_jp), zaehle(vorher, set_jp)
    if a["listen"] < MIN_LISTEN:
        return None
    quote = lambda z, k: 100 * z["karten"][k] / z["listen"] if z["listen"] else 0.0  # noqa: E731

    def geht(r):
        if marken.get((r["set_code"], r["set_number"])) != MARKE_GEHT:
            return False
        return not any(marken.get(p, "") > MARKE_GEHT for p in drucke.get((r["set_code"], r["set_number"]), []))

    def karte(k, r, **mehr):
        s, n = r["set_code"], r["set_number"]
        d = {"name": r["card_name"], "set": s, "nummer": n, "bild": bilder.get((s, n)) or r["image_url"],
             "anteil": round(quote(a, k), 1), **mehr}
        if geht(r):
            d["geht"] = True
        return d

    neu = []
    for k, je in a["neu_decks"].items():
        r = a["muster"][k]
        if r["set_code"] != set_jp:
            continue
        neu.append(karte(k, r, kopien=round(a["kopien"][k] / a["karten"][k], 1), deck=je.most_common(1)[0][0]))
    neu.sort(key=lambda d: (-d["anteil"], d["name"]))
    aus = {"neu": neu, "listen": int(a["listen"]), "listen_vorher": int(b["listen"]), "passend": [], "bewegt": []}
    if b["listen"] < MIN_LISTEN:
        return aus

    # Decks, die ohne das neue Set nicht existieren: eine neue Karte in mindestens der Haelfte der Listen
    neue_decks = [d for d, n in a["decks"].items() if n >= 20 and any(
        a["muster"][k]["set_code"] == set_jp and x >= n / 2 for k, x in a["je_deck"][d].items())]
    listen_neu = sum(a["decks"][d] for d in neue_decks)
    in_neuen = Counter()
    for d in neue_decks:
        in_neuen.update(a["je_deck"][d])
    benutzt = set()
    kand = []
    for k, n in in_neuen.items():
        r = a["muster"][k]
        if r["set_code"] == set_jp or ist_energie(r) or not listen_neu:
            continue
        vor, nach = quote(b, k), quote(a, k)
        if n / listen_neu >= 0.3 and nach >= 1.3 * vor and nach - vor >= 1:
            kand.append((nach - vor, k, r, vor))
    for _, k, r, vor in sorted(kand, key=lambda x: -x[0])[:6]:
        aus["passend"].append(karte(k, r, vorher=round(vor, 1)))
        benutzt.add(k)
    diff = []
    for k in set(a["karten"]) | set(b["karten"]):
        r = a["muster"].get(k) or b["muster"][k]
        if k in benutzt or r["set_code"] == set_jp or ist_pokemon(r) or ist_energie(r):
            continue
        vor, nach = quote(b, k), quote(a, k)
        if max(vor, nach) >= 5:
            diff.append((nach - vor, k, r, vor))
    diff.sort(key=lambda x: -x[0])
    for _, k, r, vor in [x for x in diff if x[0] >= 3][:4] + [x for x in diff if x[0] <= -3][-4:]:
        aus["bewegt"].append(karte(k, r, vorher=round(vor, 1)))
    return aus


def lies(datei):
    with open(DATA / datei, encoding="utf-8-sig") as f:
        return list(csv.DictReader(f, delimiter=";"))


def main() -> int:
    set_jp = json.loads((DATA / "format_window.json").read_text(encoding="utf-8"))["current_set_jp"]
    jp = json.loads((DATA / "showdown_jp_karten.json").read_text(encoding="utf-8"))["karten"]
    bilder = {(k["setCode"], str(k["number"])): k["imageUrl"] for k in jp}
    drucke = {}
    with open(DATA / "all_cards_database.csv", encoding="utf-8-sig") as f:
        for r in csv.DictReader(f):
            drucke[(r["set"], r["number"])] = [tuple(p.strip().rsplit("-", 1)) for p in (r["international_prints"] or "").split(",") if "-" in p]
    marken = marken_index(json.loads((DATA / "regulation_marks.json").read_text(encoding="utf-8")))
    erg = berechne(lies("city_league_analysis.csv"), lies("city_league_analysis_past.csv"), set_jp, marken, drucke, bilder)
    if not erg or not erg["neu"]:
        # Nach einem Setwechsel ist das neue Set erst duenn gespielt: leere Datei, der Block bleibt weg.
        erg = {"neu": [], "listen": erg["listen"] if erg else 0, "listen_vorher": 0, "passend": [], "bewegt": []}
    im_set = sum(1 for k in jp if k["setCode"] == set_jp)
    aus = {"_meta": {"beschreibung": "Vorbereitung auf das naechste Set aus den Japan-Listen (FE-139). Erzeugt von scripts/build_jp_vorbereitung.py.",
                     "quelle": "data/city_league_analysis.csv, data/city_league_analysis_past.csv"},
           "set": set_jp, "karten_im_set": im_set, "englisch_ab": ENGLISCH_AB.get(set_jp, ""), **erg}
    ZIEL.write_text(json.dumps(aus, ensure_ascii=False, indent=1) + "\n", encoding="utf-8")
    print(f"{set_jp}: {len(erg['neu'])} neue Karten in {erg['listen']} Listen, vorher {erg['listen_vorher']}; "
          f"{len(erg['passend'])} passend, {len(erg['bewegt'])} bewegt")
    return 0


if __name__ == "__main__":
    sys.exit(main())
