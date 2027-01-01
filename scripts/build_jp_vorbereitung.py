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

Dazu data/jp_decknamen.json (FE-147, Hausi 28.12.2026: „mit dem internationalen
Namen abgleichen … den internationalen Namen zeigen“): Limitless benennt dasselbe
Deck in Japan anders als bei uns. Verglichen wird der INHALT, nie der Name: welche
Karten stehen in wie viel Prozent der Listen (Kosinus der Anteile, ohne das neue
Set, das es bei uns nicht gibt). Seit 01.01.2027 (DA-109) zaehlt die Seite Decks
mit demselben internationalen Namen zusammen; „gleichnamig“ nennt die japanischen
Decks, die schon so heissen und deshalb mitzaehlen. Lebt ein Deck vom neuen Set, zaehlt
es nirgends mit: das gibt es bei uns noch nicht (Hausi 01.01.2027, Fassung A).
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
ZIEL_NAMEN = DATA / "jp_decknamen.json"
NAMEN_SCHWELLE = 0.9      # darunter bleibt der japanische Name
NAMEN_MIN_JP = 5          # Listen, ab denen ein Kartenbild etwas aussagt
NAMEN_MIN_INTL = 5
NEUES_SET_ANTEIL = 0.5    # so viele Listen mit einem Pokemon des neuen Sets machen daraus ein Deck vom neuen Set
NAMEN_MIN_FORMAT = 200    # so viele Listen braucht das Format, sonst zaehlt das vorige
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


def kartenbilder(zeilen, ohne_set=""):
    """Je Archetyp: Listen und der Anteil der Listen mit jeder Karte (nach Kartenname)."""
    gruppen, karten = {}, defaultdict(Counter)
    for r in zeilen:
        d = r["archetype"]
        gruppen[(r["tournament_id"] or r.get("period", ""), d)] = zahl(r["total_decks_in_archetype"])
        if r["set_code"] != ohne_set:
            karten[d][r["card_name"]] += zahl(r["deck_inclusion_count"])
    listen = Counter()
    for (_, d), n in gruppen.items():
        listen[d] += n
    return {d: {k: v / n for k, v in karten[d].items()} for d, n in listen.items() if n}, listen


def aehnlich(x, y) -> float:
    laenge = lambda v: sum(a * a for a in v.values()) ** 0.5  # noqa: E731
    beide = laenge(x) * laenge(y)
    return sum(a * y.get(k, 0) for k, a in x.items()) / beide if beide else 0.0


def decks_vom_neuen_set(zeilen, set_jp, listen):
    zaehler = Counter()
    for r in zeilen:
        if r["set_code"] == set_jp and ist_pokemon(r):
            zaehler[(r["archetype"], r["set_number"])] += zahl(r["deck_inclusion_count"])
    return {d for (d, _), n in zaehler.items() if n >= NEUES_SET_ANTEIL * listen[d]}


def nur_in_japan(zeilen_jp, zeilen_intl, set_jp):
    """Das Set-Kuerzel, solange das Set bei uns noch nicht erschienen ist, sonst None."""
    # Ist das Set auch bei uns erschienen, zaehlen seine Karten ganz normal mit. Beleg sind seine
    # Pokemon-ex in unseren Listen, die meisten davon: ein einzelner Name kann ein Nachdruck sein.
    bei_uns = {r["card_name"] for r in zeilen_intl}
    neue_ex = {r["card_name"] for r in zeilen_jp if r["set_code"] == set_jp and r["card_name"].endswith(" ex")}
    return None if neue_ex and 2 * len(neue_ex & bei_uns) > len(neue_ex) else set_jp


def decknamen(zeilen_jp, zeilen_intl, set_jp, seitenname=None):
    set_jp = nur_in_japan(zeilen_jp, zeilen_intl, set_jp)
    jp, n_jp = kartenbilder(zeilen_jp, set_jp)
    intl, n_intl = kartenbilder(zeilen_intl)
    kandidaten = [d for d, n in n_intl.most_common(25) if n >= NAMEN_MIN_INTL]
    # Lebt ein Deck vom neuen Set, gibt es bei uns noch kein Gegenstueck.
    neu = decks_vom_neuen_set(zeilen_jp, set_jp, n_jp)

    aus = {}
    for d in sorted(jp):
        # Heisst es bei uns genauso, bleibt der Name — auch wenn ein Schwesterdeck knapp aehnlicher waere.
        if n_jp[d] < NAMEN_MIN_JP or d in kandidaten or d in neu:
            continue
        # Der ganze Inhalt entscheidet, nicht das namensgebende Pokemon (Hausi 29.12.2026: die Solrock-Fassung
        # ist die Hariyama-Fassung, auch wenn Hariyama nur in 46 % der Listen steht). So zaehlt auch der Post.
        wert, name = max(((aehnlich(jp[d], intl[k]), k) for k in kandidaten), default=(0, ""))
        name = (seitenname or {}).get(name, name)
        if wert >= NAMEN_SCHWELLE and name != d:
            aus[d] = {"name": name, "aehnlich": round(wert, 3)}
    return aus


def gleichnamige(alle, zeilen_jp, zeilen_intl, set_jp, namen) -> list:
    """Japanische Decks, die selbst heissen wie ein Ziel in namen — ohne die Decks vom neuen Set.

    alle: die Namen aus city_league_archetypes.csv. Die laesst „Mega“ manchmal weg („Lucario Hariyama“), die
    Kartendatei schreibt es („Mega Lucario Hariyama“); ob das Deck vom neuen Set lebt, steht nur in der zweiten.
    """
    wort = lambda d: " ".join(sorted(d.lower().split()))  # noqa: E731  (wie archetypSchreibwegSchluessel)
    ohne_mega = lambda d: wort(re.sub(r"^mega ", "", d.lower()))  # noqa: E731  (wie _normalizeArchetypeNoMega)
    ziele = {wort(e["name"]) for e in namen.values()}
    karten = {r["archetype"] for r in zeilen_jp}
    neu = decks_vom_neuen_set(zeilen_jp, nur_in_japan(zeilen_jp, zeilen_intl, set_jp), kartenbilder(zeilen_jp)[1])
    aus = set()
    for d in (set(alle) | karten) - set(namen):
        if wort(d) in ziele:
            gleich = {k for k in karten if wort(k) == wort(d)} or {k for k in karten if ohne_mega(k) == ohne_mega(d)}
            if not gleich & neu:
                aus.add(d)
    return sorted(aus)


def lies(datei):
    with open(DATA / datei, encoding="utf-8-sig") as f:
        return list(csv.DictReader(f, delimiter=";"))


def schreibe_namen(set_jp) -> int:
    fenster = json.loads((DATA / "format_window.json").read_text(encoding="utf-8"))
    intl, format_ = [], ""
    for format_ in (f"{fenster['oldest_legal_set']}-{fenster['current_set']}", fenster.get("previous_format_key")):
        if format_ and (DATA / f"tournament_cards_data_cards_{format_}.csv").exists():
            intl = lies(f"tournament_cards_data_cards_{format_}.csv")
            if sum(kartenbilder(intl)[1].values()) >= NAMEN_MIN_FORMAT:
                break
    # Decklisten und labs/Online nennen einzelne Decks verschieden (FE-79). Die Bruecke gilt nur, wo labs
    # im selben Format den Decklisten-Namen nicht selbst fuehrt.
    labs = DATA / f"labs_tournament_decks_{format_}.csv"
    fuehrt = set()
    if labs.exists():
        with open(labs, encoding="utf-8-sig") as f:
            fuehrt = {r["deck_name"] for r in csv.DictReader(f)}
    bruecke = json.loads((DATA / "archetype_aliases.json").read_text(encoding="utf-8")).get("decklisten_zu_labs", {})
    seitenname = {k: v["labs"] for k, v in bruecke.items() if not k.startswith("_") and k not in fuehrt and v.get("labs") in fuehrt}
    jp = lies("city_league_analysis.csv")
    namen = decknamen(jp, intl, set_jp, seitenname)
    ZIEL_NAMEN.write_text(json.dumps(
        {"_meta": {"beschreibung": "Japanischer Deckname -> Name bei uns (FE-147), ueber den Inhalt der Listen. Decks mit demselben Namen zaehlt die Seite zusammen, samt den gleichnamigen (DA-109). Erzeugt von scripts/build_jp_vorbereitung.py.",
                   "quelle": f"data/city_league_analysis.csv, data/tournament_cards_data_cards_{format_}.csv", "schwelle": NAMEN_SCHWELLE},
         "gleichnamig": gleichnamige({r["archetype"] for r in lies("city_league_archetypes.csv")}, jp, intl, set_jp, namen), "namen": namen}, ensure_ascii=False, indent=1) + "\n", encoding="utf-8")
    return len(namen)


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
    # Die Namen haengen an weiteren Dateien; fehlt eine, bleibt nur jp_decknamen.json auf dem letzten Stand.
    try:
        print(f"{schreibe_namen(set_jp)} Decknamen zugeordnet")
    except (OSError, KeyError, ValueError) as e:
        print(f"::warning::jp_decknamen.json nicht erneuert ({type(e).__name__}: {e})")
    # Kommende Majors fuer das Widget der Apps (TS-53); meldet sich selbst, haelt den Lauf nie an.
    import major_termine
    major_termine.main()
    return 0


if __name__ == "__main__":
    sys.exit(main())
