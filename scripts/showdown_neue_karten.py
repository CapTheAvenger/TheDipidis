#!/usr/bin/env python3
"""Neue internationale Karten fuer TCG Showdown — data/showdown_neue_karten.json

TS-01 (Hausi 22.12.2026: ja): ein neues Set oder eine neue Promo soll in Showdown
spielbar sein, ohne dass jemand den Simulator neu baut. Der Kartenstamm (rund
2,8 MB) steckt im Build (showdown/assets/en-*.json). Diese Datei ergaenzt ihn um
genau die Drucke, die er noch nicht kennt; Browser und Spielserver laden sie beim
Start dazu. Enthaelt ein neuer Build die Karten selbst, schrumpft die Datei von
allein auf den Rest.

WOHER
  * PokemonTCG/pokemon-tcg-data: Set-Liste (sets/en.json) und Karten (cards/en).
    Keine Handliste von Sets: was dort seit Scarlet & Violet steht, wird gelesen.
  * data/all_cards_database.csv: Bild, deutscher Name, Trainerart und die
    Druckgruppe (international_prints), aus der Promos (MEP) entstehen.

REGELN
  * Verbunden wird ueber (Set, Nummer) bzw. die Druckgruppe, nie ueber den Namen.
  * Ein Effekt laeuft automatisch, wenn der Stamm denselben Text unter demselben
    Namen automatisch ausfuehrt; sonst traegt er manual=true, und die Engine
    entscheidet ueber ihr Textregister. Nie laeuft Code einer anderen Karte.
  * Was fehlt, steht mit Grund in _meta.luecken. Einmal belegte Karten bleiben,
    auch wenn die Quelle sie voruebergehend nicht liefert.

Aufruf: python3 scripts/showdown_neue_karten.py [--quelle <ordner mit sets/ und cards/>]
"""
from __future__ import annotations

import csv
import json
import re
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
DATA = ROOT / "data"
ZIEL = DATA / "showdown_neue_karten.json"
QUELLE = "https://raw.githubusercontent.com/PokemonTCG/pokemon-tcg-data/master/"
AB = "2023/01/01"  # Beginn von Scarlet & Violet, aelteres kennt der Simulator nicht

ENERGIE = {"Grass": "grass", "Fire": "fire", "Water": "water", "Lightning": "lightning",
           "Psychic": "psychic", "Fighting": "fighting", "Darkness": "darkness",
           "Metal": "metal", "Dragon": "dragon", "Colorless": "colorless"}
BUCHSTABE = {"Grass": "G", "Fire": "R", "Water": "W", "Lightning": "L", "Psychic": "P",
             "Fighting": "F", "Darkness": "D", "Metal": "M", "Dragon": "N", "Colorless": "*"}
FLOSKELN = (
    "You may play only 1 Supporter card during your turn",
    "You may play any number of Item cards during your turn",
    "You may play as many Item cards as you like during your turn",
    "This card stays in play when you play it",
    "You may play only 1 Stadium card during your turn",
    "Attach a Pokémon Tool to 1 of your Pokémon that doesn't already have a Pokémon Tool attached",
    "You may attach any number of Pokémon Tools to your Pokémon during your turn",
    "You can't have more than 1 ACE SPEC card in your deck",
    "Discard this card if another Stadium card comes into play",
)


def slug(name: str) -> str:
    s = name.lower().replace("é", "e").replace("’", "").replace("'", "")
    s = re.sub(r"[^a-z0-9]+", "-", s)
    return s.strip("-")


def zahl(s) -> int:
    m = re.match(r"\d+", str(s or ""))
    return int(m.group()) if m else 0


def kosten(liste) -> str:
    return "".join(BUCHSTABE.get(c, "*") for c in (liste or []))


def regeltext(rules) -> str:
    teile = []
    for r in rules or []:
        r = r.strip()
        if not r or r.startswith("Illustrated by"):
            continue
        if any(r.startswith(f) for f in FLOSKELN):
            continue
        if re.match(r"^(Pokémon ex rule|Mega Evolution ex Rule|Tera Pokémon ex rule|ACE SPEC Rule)", r, re.I):
            continue
        teile.append(r)
    return saeubern(" ".join(teile))


def saeubern(t: str) -> str:
    """Rauschen der Quelle entfernen (gemessen 01.11.2026): 'Pokémon V_atk',
    angehängte ACE-SPEC-Regel."""
    t = re.sub(r"_atk\b", "", t or "")
    t = re.sub(r"\s*ACE SPEC:\s*You can't have more than 1 ACE SPEC card in your deck\.?", "", t)
    return t.strip()


def bild_url(code: str, nummer: str) -> str:
    n = str(nummer)
    n3 = n.zfill(3) if n.isdigit() else n
    return f"https://limitlesstcg.nyc3.cdn.digitaloceanspaces.com/tpci/{code}/{code}_{n3}_R_EN_LG.png"


def aus_ptcg(c: dict, code: str, db: dict) -> dict:
    nummer = str(c["number"])
    sub = c.get("subtypes") or []
    zeile = db.get((code, nummer))
    basis = {
        # Classic Collection (me55c) teilt Nummern mit 30C, ist aber ein eigener Druck
        # (Marke G, nicht Standard): eigenes Kürzel, sonst überschreibt sie 26 30C-Karten
        # (gemessen 01.11.2026, Abnahme: Yveltal 30C 100 -> Darkrai & Cresselia LEGEND).
        "id": f"{code.lower().replace('-', '')}-{slug(c['name'])}-{nummer.lower()}",
        "name": c["name"],
        "setCode": code,
        "number": nummer,
        "regulationMark": c.get("regulationMark", ""),
        "imageUrl": (zeile or {}).get("image_url") or (c.get("images", {}).get("large") if "-" in code else bild_url(code, nummer)),
    }
    if zeile and zeile.get("name_de"):
        basis["nameDe"] = zeile["name_de"]
    if "ACE SPEC" in sub:
        basis["aceSpec"] = True
    for tag in ("Ancient", "Future"):
        if tag in sub:
            basis["tag"] = tag.lower()
    st = c["supertype"]
    if st == "Pokémon":
        typen = c.get("types") or ["Colorless"]
        d = dict(basis, cardType="pokemon", hp=zahl(c.get("hp")),
                 energyType=ENERGIE.get(typen[0], "colorless"),
                 stage=2 if "Stage 2" in sub else 1 if "Stage 1" in sub else 0,
                 retreatCost="*" * len(c.get("retreatCost") or []),
                 attacks=[])
        if len(typen) > 1:
            d["energyTypes"] = [ENERGIE.get(t, "colorless") for t in typen]
        if c.get("evolvesFrom"):
            d["evolvesFrom"] = c["evolvesFrom"]
        for a in c.get("attacks") or []:
            att = {"name": a["name"], "cost": kosten(a.get("cost")), "damage": zahl(a.get("damage"))}
            if a.get("damage") and not str(a["damage"]).isdigit():
                att["damageText"] = a["damage"]
            if a.get("text"):
                att["effect"] = saeubern(a["text"])
            d["attacks"].append(att)
        fae = [x for x in c.get("abilities") or [] if x.get("type", "Ability") == "Ability"]
        if fae:
            d["ability"] = {"name": fae[0]["name"], "effect": saeubern(fae[0]["text"])}
            if len(fae) > 1:
                d["moreAbilities"] = [{"name": x["name"], "effect": x["text"]} for x in fae[1:]]
        if c.get("weaknesses"):
            d["weakness"] = ENERGIE.get(c["weaknesses"][0]["type"])
        if c.get("resistances"):
            d["resistance"] = ENERGIE.get(c["resistances"][0]["type"])
            wert = c["resistances"][0].get("value", "-30")
            if wert not in ("-30",):
                d["resistanceValue"] = zahl(wert)
        if "ex" in sub:
            d["mechanic"] = "ex"
        if "MEGA" in sub:
            d["mega"] = True
        if "Tera" in sub:
            d["tera"] = True
        if "Radiant" in sub:
            d["mechanic"] = "radiant"
        regeln = regeltext(c.get("rules"))
        if regeln:
            d["rulesText"] = regeln
        return d
    if st == "Trainer":
        art = "supporter" if "Supporter" in sub else "stadium" if "Stadium" in sub else \
              "tool" if "Pokémon Tool" in sub else "item"
        # Attacken auf Trainern (Kappen, Technical Machine) stehen in der Quelle neben dem Regeltext. Ohne sie
        # fehlte die Attacke ganz (SC-80); ausgefuehrt wird sie von Hand, bis die Engine die Karte kennt.
        attacken = [f"[{''.join(BUCHSTABE.get(k, '*') for k in a.get('cost') or [])}] {a['name']}"
                    + (f" {a['damage']}" if a.get("damage") else "") + (f": {saeubern(a['text'])}" if a.get("text") else "")
                    for a in c.get("attacks") or []]
        regel = regeltext(c.get("rules"))
        return dict(basis, cardType="trainer", trainerType=art, effect=" ".join([regel] + [a for a in attacken if a.split("] ")[1].split(":")[0] not in regel]).strip())
    # Energie
    basic = "Basic" in sub
    name = c["name"].replace("Basic ", "")
    typ = next((ENERGIE[k] for k in ENERGIE if name.startswith(k + " Energy")), "colorless")
    d = dict(basis, name=name if basic else c["name"], cardType="energy", energyType=typ, isBasic=basic)
    if not basic:
        d["effect"] = regeltext(c.get("rules"))
        # Spezial-Energie mit genau einem Typ („… it provides Fighting Energy“):
        # Rocky Fighting, Nitro Fire, Bubbly Water … (Hausi 05.11.2026: Solrock
        # konnte mit Rocky Fighting Energy nicht angreifen — sie galt als farblos).
        m = re.search(r"provides (\w+) Energy", d["effect"] or "")
        if m and m.group(1) in ENERGIE:
            d["energyType"] = ENERGIE[m.group(1)]
    return d


TRAINERART = {"Item": "item", "Supporter": "supporter", "Stadium": "stadium", "Tool": "tool"}


def sets_aus_quelle(alle: list[dict]) -> list[tuple[str, str]]:
    """(Kennung der Quelle, Setkuerzel) seit Scarlet & Violet, aeltestes zuerst."""
    aus, kuerzel = [], set()
    for s in sorted((s for s in alle if s["releaseDate"] >= AB and not s["id"].startswith("swsh")),
                    key=lambda s: (s["releaseDate"], len(s["id"]), s["id"])):
        code = s.get("ptcgoCode")
        if not code:
            continue
        promo = re.fullmatch(r"PR-(\w+)", code)  # PR-SV -> SVP
        code = f"{promo.group(1)}P" if promo else code
        if code in kuerzel:  # Classic Collection teilt das Kuerzel mit dem Hauptset
            code += "-CC"
        kuerzel.add(code)
        aus.append((s["id"], code))
    return aus


def stamm_laden(ordner: Path) -> dict[tuple[str, str], dict]:
    dateien = sorted(ordner.glob("en-*.json"), key=lambda p: p.stat().st_size)
    if not dateien:
        raise SystemExit(f"Kein Kartenstamm in {ordner}")
    return {(k["setCode"], str(k["number"])): k for k in json.loads(dateien[-1].read_text(encoding="utf-8"))["karten"]}


def _norm(t):
    return re.sub(r"[^a-z0-9]", "", (t or "").lower())


def _texte(k: dict):
    """Alle Stellen einer Karte mit Text: (Art, Name, Text, Traeger der Marke manual)."""
    if k["cardType"] == "pokemon":
        for a in k.get("attacks") or []:
            if a.get("effect"):
                yield "a", a["name"], a["effect"], a
        if k.get("ability"):
            yield "f", k["ability"]["name"], k["ability"]["effect"], k["ability"]
    elif k.get("effect"):
        yield "t", k["name"], k["effect"], k


def automatisch_im_stamm(stamm) -> set:
    return {(art, name, _norm(text)) for k in stamm.values() for art, name, text, traeger in _texte(k) if not traeger.get("manual")}


def neue_karten(alle_sets, karten_von, db, stamm, legal=()):
    """(Liste der Drucke, die der Stamm nicht kennt, Luecken). `legal`: Setkuerzel, die vollstaendig sein muessen."""
    neu, luecken = {}, []
    for pid, code in sets_aus_quelle(alle_sets):
        try:
            roh = karten_von(pid)
        except Exception as e:  # noqa: BLE001 — jede Ursache wird benannt
            luecken.append(f"{code}: Kartendatei {pid} nicht gelesen ({str(e)[:120]})")
            continue
        for c in roh:
            if (code, str(c["number"])) in stamm:
                continue
            d = aus_ptcg(c, code, db)
            zeile = db.get((code, d["number"])) or {}
            if d["cardType"] == "trainer" and zeile.get("type") in TRAINERART:
                d["trainerType"] = TRAINERART[zeile["type"]]
            neu[(code, d["number"])] = d
    # Promos: aus einem Druck derselben Druckgruppe
    for (code, nr), r in db.items():
        if code != "MEP" or (code, nr) in stamm or (code, nr) in neu:
            continue
        gruppe = [tuple(p.strip().rsplit("-", 1)) for p in (r.get("international_prints") or "").split(",") if "-" in p]
        quelle = next((stamm.get(p) or neu.get(p) for p in gruppe if p[0] != "MEP" and (p in stamm or p in neu)), None)
        if quelle is None:
            luecken.append(f"MEP {nr} {r['name_en']}: kein Druck derselben Gruppe im Bestand")
            continue
        d = json.loads(json.dumps(quelle))
        d.pop("hand", None)
        d.update(id=f"mep-{slug(r['name_en'])}-{nr}", setCode="MEP", number=nr, imageUrl=r["image_url"] or bild_url("MEP", nr), reprintOf=quelle["id"])
        if r.get("name_de"):
            d["nameDe"] = r["name_de"]
        neu[("MEP", nr)] = d
    # Gegen die Kartendatenbank: ein legales Set, das die Quelle (noch) nicht fuehrt, wird genannt.
    fehlt = {}
    for code, nr in db:
        if code in legal and code != "MEP" and (code, nr) not in stamm and (code, nr) not in neu:
            fehlt.setdefault(code, []).append(nr)
    luecken += [f"{code}: {len(n)} Drucke der Kartendatenbank ohne Kartendaten in der Quelle (Nr. {', '.join(n[:5])}{' …' if len(n) > 5 else ''})"
                for code, n in sorted(fehlt.items())]
    auto = automatisch_im_stamm(stamm)
    for d in neu.values():
        for art, name, text, traeger in _texte(d):
            if d["cardType"] == "energy" and d.get("isBasic"):
                continue
            if (art, name, _norm(text)) in auto:
                traeger.pop("manual", None)
            else:
                traeger["manual"] = True
    return neu, luecken


def main(argv: list[str]) -> int:
    if "--quelle" in argv:
        ordner = Path(argv[argv.index("--quelle") + 1])
        lesen = lambda pfad: json.loads((ordner / pfad).read_text(encoding="utf-8"))  # noqa: E731
    else:
        import requests

        def lesen(pfad):
            r = requests.get(QUELLE + pfad, timeout=60)
            r.raise_for_status()
            return r.json()
    stamm = stamm_laden(ROOT / "showdown" / "assets")
    with open(DATA / "all_cards_database.csv", encoding="utf-8-sig") as f:
        db = {(r["set"], r["number"]): r for r in csv.DictReader(f)}
    rang = json.loads((DATA / "sets.json").read_text(encoding="utf-8"))
    ab = rang[json.loads((DATA / "format_window.json").read_text(encoding="utf-8"))["oldest_legal_set"]]
    neu, luecken = neue_karten(lesen("sets/en.json"), lambda pid: lesen(f"cards/en/{pid}.json"), db, stamm,
                               legal={c for c, _ in db if rang.get(c, -1) >= ab})
    alt = json.loads(ZIEL.read_text(encoding="utf-8"))["karten"] if ZIEL.exists() else []
    behalten = 0
    for k in alt:
        key = (k["setCode"], str(k["number"]))
        if key not in stamm and key not in neu:
            neu[key] = k
            behalten += 1
    liste = sorted(neu.values(), key=lambda d: (d["setCode"], zahl(d["number"]), d["number"]))
    ZIEL.write_text(json.dumps({
        "_meta": {
            "beschreibung": "Internationale Drucke, die der Kartenstamm im Showdown-Build noch nicht kennt. Erzeugt von scripts/showdown_neue_karten.py.",
            "quelle": "PokemonTCG/pokemon-tcg-data (sets/en.json, cards/en) + data/all_cards_database.csv",
            "anzahl": len(liste),
            "luecken": luecken,
        },
        "karten": liste,
    }, ensure_ascii=False, indent=1) + "\n", encoding="utf-8")
    print(f"Showdown: {len(liste)} neue Drucke ({behalten} aus dem Bestand behalten), {len(luecken)} Luecken")
    return 0


if __name__ == "__main__":
    sys.exit(main(sys.argv[1:]))
