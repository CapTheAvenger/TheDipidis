#!/usr/bin/env python3
"""FE-94: Varianten je Print (Normal/Holo, Reverse, Reverse-Muster, Stempel).

Quelle: tcgdex/cards-database (GitHub, MIT). Jede Karte fuehrt dort eine
Liste ``variants`` mit Typ (normal, holo, reverse), Muster (``foil``:
energy, team-rocket, pokeball …), Stempel und der Cardmarket-Produktnummer.
Unsere Kartendatenbank kennt nur „Normal“ und „Reverse“.

Verbunden wird ueber (Set, Nummer): das Setkuerzel aus
``abbreviations.official`` der Setdatei gegen unser ``set``.

Der Preis je Variante kommt aus data/price_guide_6.json ueber die
Produktnummer: hat die Variante eine EIGENE Nummer, gilt ``trend``; teilt
ein Reverse die Nummer mit der Grundfassung, gilt ``trend-holo`` (so fuehrt
Cardmarket Reverse ohne eigenes Produkt).

Die Dateien von TCGdex sind TypeScript. Sie werden NICHT ausgefuehrt — die
zwei gebrauchten Bloecke (``abbreviations``, ``variants``) werden als Text
herausgeschnitten und in JSON umgeformt.

Ausgabe: data/kartenvarianten/<SET>.json  {"<NR>": [[schluessel, preis|null], ...]}
         data/kartenvarianten/_index.json  {"_meta": ..., "sets": {SET: anzahl}}

Aufruf: python3 scripts/build_kartenvarianten.py [--quelle <ordner mit data/>]
Ohne --quelle wird die Quelle flach geklont (git, nur data/).
Faellt die Quelle aus, bleibt der Bestand stehen (::warning::).
"""
from __future__ import annotations

import argparse
import csv
import datetime as _dt
import json
import re
import shutil
import subprocess
import sys
import tempfile
from pathlib import Path

WURZEL = Path(__file__).resolve().parent.parent
ZIEL = WURZEL / "data" / "kartenvarianten"
KARTEN = WURZEL / "data" / "all_cards_database.csv"
PREISE = WURZEL / "data" / "price_guide_6.json"
PRIZEPACK = WURZEL / "data" / "prizepack_official_images.json"
TRICK_OR_TRADE = WURZEL / "data" / "trick_or_trade.json"
PRIZEPACK_FOLIE = WURZEL / "data" / "prizepack_folie.json"
CM_EINZEL = WURZEL / "data" / "products_singles_6.json"
ZUSATZ = WURZEL / "data" / "kartenvarianten_zusatz.json"
PRIZEPACK_SERIEN = WURZEL / "data" / "prizepack_serien.json"
CM_ERWEITERUNGEN = WURZEL / "data" / "cm_expansions.csv"
REVERSE_SELTENHEIT = {"common", "uncommon", "rare", "rare holo"}
NAMEN: dict[str, str] = {}


def _name(n) -> str:
    return re.sub(r"[^a-z0-9]+", "", str(n or "").lower().replace("\u2019", "'"))


def prizepack_belegt(kid: str, e: dict) -> bool:
    """FE-98 (Hausi 16.12.: „ich kann die Prize Pack noch nicht anwählen“):
    dass es den gestempelten Druck GIBT, belegen offizielle Liste und
    Cardmarket-Produkt — nicht die Bildpruefung (die sagt nur, ob unser
    Stempelbild das richtige zeigt, und haengt an CloudFront).
    Gezaehlt wird also, was bildgeprueft ist ODER ein Cardmarket-Produkt
    hat und unter (Set, Nummer) genau den Namen der Liste traegt.
    Ein als FALSCH benannter Schluessel zaehlt nie."""
    if str(e.get("schluessel") or "").startswith("FALSCH"):
        return False
    if e.get("geprueft") is True:
        return True
    return bool(str(e.get("idProduct") or "").strip()) and _name(NAMEN.get(kid)) == _name(e.get("name_en")) != ""
REPO = "https://github.com/tcgdex/cards-database.git"


def block(text: str, schluessel: str, auf: str, zu: str):
    m = re.search(r"\b" + schluessel + r"\s*:\s*" + re.escape(auf), text)
    if not m:
        return None
    i = m.end() - 1
    tiefe = 0
    for j in range(i, len(text)):
        if text[j] == auf:
            tiefe += 1
        elif text[j] == zu:
            tiefe -= 1
            if tiefe == 0:
                return text[i:j + 1]
    return None


def zu_json(literal: str):
    s = re.sub(r"//[^\n]*", "", literal)
    s = re.sub(r"'([^'\n]*)'", lambda m: json.dumps(m.group(1)), s)
    s = re.sub(r'([{,\[]\s*)([A-Za-z_][\w-]*)\s*:', r'\1"\2":', s)
    s = re.sub(r",(\s*[}\]])", r"\1", s)
    return json.loads(s)


def nummer(n: str) -> str:
    # „TG03“/„GG06“/„SV001“ (TCGdex) = „TG3“/„GG6“/„SV1“ (unsere Datenbank);
    # „SWSH250“ steht bei uns als SP 250.
    n = re.sub(r"^SWSH(?=\d)", "", str(n).strip().upper())
    n = re.sub(r"^([A-Z]*)0+(?=\w)", r"\1", n)
    return n or "0"


def variantenschluessel(v: dict) -> str | None:
    typ = str(v.get("type") or "").strip().lower()
    if typ not in ("normal", "holo", "reverse"):
        return None
    if str(v.get("size") or "standard") != "standard":
        return None
    teile = [typ]
    foil = str(v.get("foil") or "").strip().lower()
    if foil:
        teile.append(foil)
    stempel = v.get("stamp")
    if stempel:
        teile.append("stempel")
        if isinstance(stempel, str) and stempel.strip():
            teile.append(stempel.strip().lower())
        elif isinstance(stempel, list) and stempel:
            teile.append("-".join(str(x).strip().lower() for x in stempel))
    return "-".join(re.sub(r"[^a-z0-9]+", "-", t).strip("-") for t in teile if t)


# 28.12.2026 (Hausi: Reverse bei CRZ GG39, BRS TG3, CRZ GG6, „die es nicht gibt“):
# TCGdex fuehrt Trainer Gallery, Galarian Gallery, Shiny Vault und Classic Collection
# als eigene Sets mit dem Kuerzel „CRZ:GG“. Bei uns stehen sie im Hauptset (CRZ-GG39);
# mit dem Doppelpunkt fand keine Karte ihre Daten, und das Kartenfenster riet
# Normal + Reverse. Die SWSH-Promos haben gar kein Kuerzel.
SETNAME_CODE = {"SWSH Black Star Promos": "SP"}


def set_kuerzel(code, setname: str) -> str | None:
    if not code:
        return SETNAME_CODE.get(setname)
    return str(code).split(":")[0].upper()


def tcgdex_lesen(daten: Path) -> dict[str, list[dict]]:
    """(SET-NR) -> Variantenliste, nur Karten MIT Liste."""
    karten: dict[str, list[dict]] = {}
    for serie in sorted(p for p in daten.iterdir() if p.is_dir()):
        for setdatei in sorted(serie.glob("*.ts")):
            text = setdatei.read_text(encoding="utf-8")
            ab = block(text, "abbreviations", "{", "}")
            try:
                code = (zu_json(ab).get("official") if ab else None)
            except ValueError:
                code = None
            code = set_kuerzel(code, setdatei.stem)
            ordner = serie / setdatei.stem
            if not code or not ordner.is_dir():
                continue
            for kd in ordner.glob("*.ts"):
                kt = kd.read_text(encoding="utf-8")
                roh = block(kt, "variants", "[", "]")
                if not roh:
                    continue
                try:
                    liste = zu_json(roh)
                except ValueError:
                    continue
                if isinstance(liste, list) and liste:
                    karten[f"{str(code).upper()}-{nummer(kd.stem)}"] = liste
    return karten


def preisindex() -> dict[int, dict]:
    if not PREISE.exists():
        return {}
    g = json.loads(PREISE.read_text(encoding="utf-8"))
    return {p.get("idProduct"): p for p in (g.get("priceGuides") or []) if p.get("idProduct")}


def preis_fuer(v: dict, grund_cm, idx: dict):
    cm = (v.get("thirdParty") or {}).get("cardmarket")
    p = idx.get(cm)
    if not p:
        return None
    feld = "trend-holo" if (v.get("type") == "reverse" and cm == grund_cm) else "trend"
    w = p.get(feld)
    # FE-102: ein Reverse mit EIGENEM Produkt (z. B. PRE 9 Meisterball,
    # 806423) fuehrt Cardmarket teils nur in den Holo-Feldern: trend 0,
    # trend-holo 2,62 - genau der „Preistrend“ der Produktseite (16.12.2026).
    if not (isinstance(w, (int, float)) and w > 0) and v.get("type") == "reverse":
        w = p.get("trend-holo")
    return round(float(w), 2) if isinstance(w, (int, float)) and w > 0 else None


def bauen(karten: dict[str, list[dict]]) -> dict[str, dict[str, list]]:
    unsere: dict[str, str] = {}
    with KARTEN.open(encoding="utf-8") as f:
        for r in csv.DictReader(f):
            unsere[f"{r['set'].upper()}-{nummer(r['number'])}"] = str(r.get("rarity") or "")
            NAMEN[f"{r['set'].upper()}-{nummer(r['number'])}"] = str(r.get("name_en") or r.get("name") or "")
    idx = preisindex()
    je_set: dict[str, dict[str, list]] = {}
    cm_je_zeile: dict[str, dict[str, int]] = {}
    for kid, liste in karten.items():
        if kid not in unsere:
            continue
        grund = next((v for v in liste if v.get("type") in ("normal", "holo")), None)
        grund_cm = ((grund or {}).get("thirdParty") or {}).get("cardmarket")
        zeilen, gesehen = [], set()
        for v in liste:
            s = variantenschluessel(v)
            if not s or s in gesehen:
                continue
            # Unterserien (TG, GG, SV, CC) gibt es nur als Folie. TCGdex nennt bei
            # BRS TG24 und TG26 trotzdem einen Reverse, ohne Preis (28.12.2026).
            if s == "reverse" and re.search(r"-(TG|GG|SV|CC)\d+$", kid):
                continue
            gesehen.add(s)
            zeilen.append([s, preis_fuer(v, grund_cm, idx)])
            cm = (v.get("thirdParty") or {}).get("cardmarket")
            if cm:
                cm_je_zeile.setdefault(kid, {})[s] = int(cm)
        if zeilen:
            setcode, nr = kid.rsplit("-", 1)
            je_set.setdefault(setcode, {})[nr] = zeilen
    prizepack_dazu(je_set, unsere, idx, cm_je_zeile)
    serien_dazu(je_set, idx, cm_je_zeile, unsere=unsere)
    halloween_dazu(je_set, unsere, idx)
    herkunft_dazu(je_set)
    zusatz_dazu(je_set, unsere, idx, cm_je_zeile)
    nur_folie_dazu(je_set, unsere)
    return je_set


# DA-107: Unterserien, die es nur als Folie gibt und die TCGdex ohne Varianten fuehrt.
# Shiny Vault (HIF): „All have a special embossed Holofoil treatment“, Radiant Collection:
# „have a special coating and foil patterns“ (Bulbapedia, gelesen 28.12.2026). Ohne Zeile
# riet das Kartenfenster „Normal“, bei GEN RC (Common/Uncommon) dazu eine Reverse.
NUR_FOLIE = re.compile(r"-(SV|RC)\d+$")


def nur_folie_dazu(je_set, unsere: dict[str, str]) -> int:
    """Genau eine Grundfassung (Holo), keine Reverse (Festlegung 28.12.2026).

    LTR RC fuehrt TCGdex als „normal“ plus eine Reverse mit DEMSELBEN Cardmarket-
    Produkt; das ist kein zweiter Druck. Stempel und andere Zeilen bleiben."""
    n = 0
    for kid in unsere:
        if not NUR_FOLIE.search(kid):
            continue
        setcode, nr = kid.rsplit("-", 1)
        alt = je_set.get(setcode, {}).get(nr) or []
        grund = next((z for z in alt if z[0] == "holo"), None) or next((z for z in alt if z[0] == "normal"), None)
        neu = [["holo", *(grund[1:] if grund else [None])]]
        neu += [z for z in alt if z is not grund and z[0] not in ("normal", "reverse")]
        if neu != alt:
            je_set.setdefault(setcode, {})[nr] = neu
            n += 1
    return n


def zusatz_dazu(je_set, unsere: dict[str, str], idx: dict, cm_je_zeile: dict, zusatz=None, produkte=None) -> int:
    """Belegte Fassungen, die TCGdex nicht fuehrt (data/kartenvarianten_zusatz.json).

    Anlass 28.12.2026: PAL 60 gibt es auch ohne Folie (Build & Battle Box), BRS 41
    dreimal mit Play!-Stempel. Fuehrt TCGdex die Fassung inzwischen selbst,
    passiert nichts. Preis der Nicht-Holo-Fassung nur, wenn Cardmarket im selben Set
    GENAU EIN weiteres, keiner Fassung zugeordnetes Produkt derselben Karte hat.
    """
    if zusatz is None:
        zusatz = json.loads(ZUSATZ.read_text(encoding="utf-8")).get("karten", {}) if ZUSATZ.exists() else {}
    if produkte is None:
        roh = json.loads(CM_EINZEL.read_text(encoding="utf-8")) if CM_EINZEL.exists() else []
        produkte = roh.get("products", roh) if isinstance(roh, dict) else roh
    nach_id = {p.get("idProduct"): p for p in produkte}
    je_karte: dict[tuple, list] = {}
    for p in produkte:
        je_karte.setdefault((p.get("idExpansion"), p.get("idMetacard")), []).append(p.get("idProduct"))
    vergeben = {cm for z in cm_je_zeile.values() for cm in z.values()}
    n = 0
    for kid, dazu in zusatz.items():
        setcode, nr = kid.rsplit("-", 1)
        zeilen = je_set.get(setcode, {}).get(nr)
        if kid not in unsere or not zeilen:
            continue
        for eintrag in dazu:
            schluessel, meta = eintrag[0], eintrag[1]
            if any(z[0] == schluessel for z in zeilen):
                continue
            preis = None
            grund = nach_id.get(cm_je_zeile.get(kid, {}).get("holo"))
            if schluessel == "normal" and grund and grund.get("idMetacard"):
                frei = [x for x in je_karte[(grund["idExpansion"], grund["idMetacard"])] if x not in vergeben]
                w = (idx.get(frei[0]) or {}).get("trend") if len(frei) == 1 else None
                preis = round(float(w), 2) if isinstance(w, (int, float)) and w > 0 else None
            zeilen.append([schluessel, preis, meta] if meta else [schluessel, preis])
            n += 1
    return n


def prizepack_dazu(je_set, unsere: dict[str, str], idx: dict, cm_je_zeile: dict | None = None) -> int:
    """Play! Pokémon Stempel (Prize Packs) aus unserer geprueften Liste.

    TCGdex fuehrt sie als „player-rewards-program“ (normal/Cosmos-Holo, ohne
    Cardmarket-Produkt); unsere Zeile ersetzt die passende Fassung (FE-107). data/prizepack_official_images.json
    nennt je (Set, Nummer) das Cardmarket-Produkt des gestempelten Drucks
    (siehe prizepack_belegt). Fehlt die Karte bei TCGdex, steht davor die
    Grundfassung und — wenn die Seltenheit einen kennt — der Reverse.
    """
    if not PRIZEPACK.exists():
        return 0
    daten = json.loads(PRIZEPACK.read_text(encoding="utf-8"))
    folie = json.loads(PRIZEPACK_FOLIE.read_text(encoding="utf-8")) if PRIZEPACK_FOLIE.exists() else {}
    n = 0
    for kid, e in daten.items():
        if not isinstance(e, dict):
            continue
        setcode, _, nr = str(kid).rpartition("-")
        kid = f"{setcode.upper()}-{nummer(nr)}"
        if kid not in unsere or not prizepack_belegt(kid, e):
            continue
        p = idx.get(int(e["idProduct"])) if str(e.get("idProduct") or "").isdigit() else None
        preis = p.get("trend") if p else e.get("price")
        preis = round(float(preis), 2) if isinstance(preis, (int, float)) and preis > 0 else None
        setcode, nr = kid.rsplit("-", 1)
        zeilen = je_set.setdefault(setcode, {}).get(nr)
        if zeilen is None:
            zeilen = [["normal", None]]
            if unsere[kid].strip().lower() in REVERSE_SELTENHEIT:
                zeilen.append(["reverse", None])
            je_set[setcode][nr] = zeilen
        # FE-107 (Hausi 17.12.2026): TCGdex fuehrt den Play!-Pokémon-Stempel der Prize
        # Packs als „player-rewards-program“, teils in zwei Fassungen (normal und
        # Cosmos-Holo). Alle Fassungen bleiben sichtbar. Unsere Zeile (Cardmarket-
        # Produkt einer Serie, Sammlungsschluessel PPS) ersetzt GENAU die Fassung, die
        # zu ihrer Serie gehoert — eindeutig, wenn TCGdex nur eine Fassung kennt, sonst
        # laut data/prizepack_folie.json (Bulbapedia). Unklar: eigene Zeile mit Serie.
        serie = str(e.get("series") or "").strip() or None
        meta = {"serie": serie} if serie else {}
        prp = [z for z in zeilen if str(z[0]).endswith("stempel-player-rewards-program") and "place" not in str(z[0])]
        if any(z[0] == "stempel-play-pokemon" for z in zeilen):
            continue
        ziel = None
        pid = int(e["idProduct"]) if str(e.get("idProduct") or "").isdigit() else None
        cms = (cm_je_zeile or {}).get(kid, {})
        gleich = [z for z in prp if pid is not None and cms.get(z[0]) == pid]
        if len(gleich) == 1:
            ziel = gleich[0]          # dasselbe Cardmarket-Produkt: sicher dieselbe Fassung
        elif len(prp) == 1:
            ziel = prp[0]
        elif len(prp) > 1:
            art = folie.get(serie or "", {}).get(kid)
            if art == "foil":
                k = [z for z in prp if not str(z[0]).startswith("normal-")]
            elif art == "normal":
                k = [z for z in prp if str(z[0]).startswith("normal-")]
            else:
                k = []
            ziel = k[0] if len(k) == 1 else None
        if ziel is not None:
            meta["folie"] = str(ziel[0]).split("-stempel")[0]
            i = zeilen.index(ziel)
            zeilen[i] = ["stempel-play-pokemon", preis if preis is not None else ziel[1], meta]
        else:
            zeilen.append(["stempel-play-pokemon", preis, meta] if meta else ["stempel-play-pokemon", preis])
        n += 1
    return n


def _pps_erweiterungen() -> dict[int, int]:
    """idExpansion -> Serie der Prize Packs (PPS1, PPS2, …) aus data/cm_expansions.csv."""
    aus: dict[int, int] = {}
    if not CM_ERWEITERUNGEN.exists():
        return aus
    with CM_ERWEITERUNGEN.open(encoding="utf-8-sig") as f:
        for r in csv.DictReader(f):
            m = re.fullmatch(r"PPS(\d+)", str(r.get("expansion_code") or "").strip())
            if m and str(r.get("id_expansion") or "").isdigit():
                aus[int(r["id_expansion"])] = int(m.group(1))
    return aus


UNKLAR: list[str] = []


def serien_dazu(je_set, idx: dict, cm_je_zeile: dict | None = None, serien=None, produkte=None, pps=None,
                unsere: dict[str, str] | None = None) -> int:
    """FE-113 (Hausi 18.12.2026, Skarabaks TEF 24: „bei jeder Serie dran stehen“).

    data/prizepack_serien.json (Bulbapedia, ab Serie 1) nennt je (Set, Nummer), in
    welchen Serien der Druck als Folie oder normal im Prize Pack lag. Jede
    Play!-Stempel-Zeile bekommt die Serien ihrer Art: „…-stempel-player-rewards-
    program“ nach dem Schluessel (normal-… = normal, sonst Folie), unsere Zeile
    „stempel-play-pokemon“ nach ihrer Folie. Schluessel bleiben unveraendert
    (Sammlung und Boxen haengen daran). Ohne Preis bekommt die Zeile den Trend des
    Cardmarket-Produkts der neuesten ihrer Serien — gefunden ueber idMetacard des
    Grunddrucks in der Erweiterung PPS<n>, nur wenn es dort GENAU eines gibt.
    """
    if serien is None:
        serien = json.loads(PRIZEPACK_SERIEN.read_text(encoding="utf-8")) if PRIZEPACK_SERIEN.exists() else {}
    if produkte is None:
        produkte = []
        if CM_EINZEL.exists():
            roh = json.loads(CM_EINZEL.read_text(encoding="utf-8"))
            produkte = roh.get("products", roh) if isinstance(roh, dict) else roh
    if pps is None:
        pps = _pps_erweiterungen()
    # DA-107: Serie 10 kam am 21.12.2026 zu Cardmarket, die Liste blieb bei 9 stehen.
    gelistet = {str(x) for k, v in serien.items() if not k.startswith("_") and isinstance(v, dict) for x in v}
    for neu in sorted(set(pps.values())):
        if gelistet and str(neu) not in gelistet:
            print(f"::warning::Prize Pack Serie {neu} steht bei Cardmarket, aber nicht in "
                  f"data/prizepack_serien.json (Bulbapedia-Liste nachtragen)", file=sys.stderr)
    meta_von = {p.get("idProduct"): p.get("idMetacard") for p in produkte if isinstance(p, dict)}
    je_meta_serie: dict[tuple, list] = {}
    for p in produkte:
        if isinstance(p, dict) and p.get("idExpansion") in pps:
            je_meta_serie.setdefault((p.get("idMetacard"), pps[p["idExpansion"]]), []).append(p.get("idProduct"))
    n = 0
    for kid, je_serie in serien.items():
        if kid.startswith("_") or not isinstance(je_serie, dict):
            continue
        setcode, _, nr = kid.rpartition("-")
        zeilen = je_set.get(setcode, {}).get(nr)
        if not zeilen and unsere and kid in unsere:
            # FE-115: TCGdex fuehrt fuer die Karte keine Varianten (aeltere Sets wie
            # SSH, CPA, SWSH-Promos) — Grundfassung aus der Seltenheit, dann die Stempel
            selten = str(unsere[kid] or "").strip().lower()
            zeilen = [["normal" if selten in ("common", "uncommon", "rare") else "holo", None]]
            if selten in REVERSE_SELTENHEIT or selten == "holo rare":
                zeilen.append(["reverse", None])
            je_set.setdefault(setcode, {})[nr] = zeilen
        if not zeilen:
            continue
        grund = next((v for k, v in (cm_je_zeile or {}).get(kid, {}).items()
                      if "stempel" not in k and "place" not in k), None)
        metakarte = meta_von.get(grund) if grund else None
        je_art = {a: {int(s) for s, arten in je_serie.items() if str(s).isdigit() and a in (arten or [])}
                  for a in ("normal", "foil")}
        je_art = {a: v for a, v in je_art.items() if v}
        if not je_art:
            continue
        # FE-115 (Hausi 18.12.2026, Knospi PRE 4 in der Hand): die Folie der Prize
        # Packs ist bei einem nicht-holo Grunddruck Cosmos-Holo, bei einem Holo-
        # Grunddruck das Holo des Sets.
        grund_holo = any(str(z[0]) == "holo" for z in zeilen) and not any(str(z[0]) == "normal" for z in zeilen)
        folie_von = {"normal": "normal", "foil": "holo" if grund_holo else "holo-cosmos"}
        neuer_schluessel = {"normal": "normal-stempel-player-rewards-program",
                            "foil": folie_von["foil"] + "-stempel-player-rewards-program"}
        getypt, offen = {}, None
        for i, z in enumerate(zeilen):
            sch = str(z[0])
            meta = z[2] if len(z) > 2 and isinstance(z[2], dict) else {}
            if sch == "stempel-play-pokemon":
                f = str(meta.get("folie") or "")
                if f:
                    getypt.setdefault("normal" if f == "normal" else "foil", []).append(i)
                else:
                    offen = i
            elif sch.endswith("stempel-player-rewards-program") and "place" not in sch:
                getypt.setdefault("normal" if sch.startswith("normal-") else "foil", []).append(i)
        ziel: dict[int, set] = {}
        rest = [a for a in je_art if a not in getypt]
        for a, idxe in getypt.items():
            for i in idxe:
                ziel.setdefault(i, set()).update(je_art.get(a, set()))
        if offen is not None:
            # unsere Zeile ohne bekannte Folie: sie gehoert zur Art, in der ihre
            # offizielle Serie liegt; ist das nicht eindeutig, traegt sie alle offenen.
            m = zeilen[offen][2] if len(zeilen[offen]) > 2 and isinstance(zeilen[offen][2], dict) else {}
            o = int(m["serie"]) if str(m.get("serie") or "").isdigit() else None
            arten_o = [a for a in rest if o is not None and o in je_art[a]]
            if len(arten_o) == 1:
                # FE-115: die Art ist eindeutig — dann traegt die Zeile auch die Folie im Namen
                a = arten_o[0]
                ziel.setdefault(offen, set()).update(je_art[a])
                m = dict(m)
                m["folie"] = folie_von[a]
                zeilen[offen] = [zeilen[offen][0], zeilen[offen][1], m]
                rest = [x for x in rest if x != a]
            else:
                # unklar, ob das Cardmarket-Produkt die Folie oder die normale Fassung ist:
                # die Zeile behaelt nur ihre offizielle Serie, jede Art bekommt ihre Zeile
                ziel.setdefault(offen, set())
                m = dict(m)
                m["unklar"] = True
                zeilen[offen] = [zeilen[offen][0], zeilen[offen][1], m]
                UNKLAR.append(kid)
        for a in rest:
            zeilen.append([neuer_schluessel[a], None, {}])
            ziel[len(zeilen) - 1] = set(je_art[a])
        for i, liste in ziel.items():
            z = zeilen[i]
            sch = str(z[0])
            meta = dict(z[2]) if len(z) > 2 and isinstance(z[2], dict) else {}
            if sch == "stempel-play-pokemon" and str(meta.get("serie") or "").isdigit():
                liste = set(liste) | {int(meta["serie"])}
            if not liste:
                continue
            meta["serie"] = ", ".join(str(x) for x in sorted(liste))
            preis = z[1]
            if preis is None and metakarte is not None:
                ids = je_meta_serie.get((metakarte, max(liste)), [])
                p = idx.get(ids[0]) if len(ids) == 1 else None
                w = p.get("trend") if p else None
                preis = round(float(w), 2) if isinstance(w, (int, float)) and w > 0 else None
            zeilen[i] = [sch, preis, meta]
            n += 1
    return n

def halloween_dazu(je_set, unsere: dict[str, str], idx: dict, produkte=None) -> int:
    """FE-106 (Hausi 17.12.2026): Halloween-Stempel (Trick or Trade 2022-2024).

    TCGdex fuehrt diese Drucke nicht. data/trick_or_trade.json nennt je Jahr
    (Set, Nummer) aus Bulbapedia; die Karte muss in unserer Datenbank stehen.
    Preis nur, wenn die Cardmarket-Erweiterung des Jahres GENAU EIN Produkt mit
    dem englischen Namen fuehrt (geschlossene Liste von 30 Karten; zwei
    Produkte = mehrdeutig = kein Preis, nie geraten).
    """
    if not TRICK_OR_TRADE.exists():
        return 0
    daten = json.loads(TRICK_OR_TRADE.read_text(encoding="utf-8"))
    if produkte is None:
        produkte = []
        if CM_EINZEL.exists():
            roh = json.loads(CM_EINZEL.read_text(encoding="utf-8"))
            produkte = roh.get("products", roh) if isinstance(roh, dict) else roh
    je_exp: dict = {}
    for p in produkte:
        name = str(p.get("name", "")).split(" [")[0].strip()
        je_exp.setdefault(p.get("idExpansion"), {}).setdefault(name, []).append(p.get("idProduct"))
    n = 0
    for jahr, eintrag in sorted((daten.get("jahre") or {}).items()):
        namen = je_exp.get(eintrag.get("cardmarket_expansion"), {})
        for setcode, nr, name_en in eintrag.get("karten", []):
            kid = f"{setcode}-{nummer(nr)}"
            if kid not in unsere:
                continue
            ids = namen.get(name_en, [])
            preis = None
            if len(ids) == 1:
                p = idx.get(ids[0])
                w = p.get("trend") if p else None
                preis = round(float(w), 2) if isinstance(w, (int, float)) and w > 0 else None
            setcode, nr2 = kid.rsplit("-", 1)
            zeilen = je_set.setdefault(setcode, {}).get(nr2)
            if zeilen is None:
                zeilen = [["normal", None]]
                if unsere[kid].strip().lower() in REVERSE_SELTENHEIT:
                    zeilen.append(["reverse", None])
                je_set[setcode][nr2] = zeilen
            schluessel = f"stempel-trick-or-trade-{jahr}"
            if not any(z[0] == schluessel for z in zeilen):
                zeilen.append([schluessel, preis])
                n += 1
    return n


# DA-91: Fassungen aus einem Fertigdeck, die TCGdex nur „normal“ nennt. Schluessel
# ist (Set-Nummer, Variante); ohne passende Zeile passiert nichts. Beleg DRI 20:
# Bulbapedia fuehrt die Karte ohne Folie nur im League Battle Deck „Team Rocket's
# Mewtwo ex“; Cardmarket hat dafuer ein eigenes Produkt (871156), spaeter angelegt
# als die Set-Karten. Die Produktseite selbst ist nicht gelesen (22.12.2026).
HERKUNFT = {("DRI-20", "normal"): "League Battle Deck"}


def herkunft_dazu(je_set) -> int:
    n = 0
    for (kid, sch), text in HERKUNFT.items():
        setcode, nr = kid.rsplit("-", 1)
        for zeile in je_set.get(setcode, {}).get(nr, []):
            if zeile[0] == sch:
                zeile[2:] = [{**(zeile[2] if len(zeile) > 2 else {}), "herkunft": text}]
                n += 1
    return n


def schreiben(je_set: dict[str, dict[str, list]], quelle: str) -> None:
    if ZIEL.exists():
        for alt in ZIEL.glob("*.json"):
            alt.unlink()
    ZIEL.mkdir(parents=True, exist_ok=True)
    for setcode, inhalt in sorted(je_set.items()):
        (ZIEL / f"{setcode}.json").write_text(
            json.dumps(dict(sorted(inhalt.items(), key=lambda x: (len(x[0]), x[0]))), ensure_ascii=False, separators=(",", ":")) + "\n",
            encoding="utf-8")
    index = {
        "_meta": {
            "quelle": quelle,
            "erzeugt_am": _dt.date.today().isoformat(),
            "preise": "data/price_guide_6.json (trend; Reverse ohne eigenes Produkt oder ohne trend: trend-holo)",
            "drucke": sum(len(v) for v in je_set.values()),
            "schluessel": "typ[-muster][-stempel[-art]]; typ normal|holo|reverse; stempel-play-pokemon aus data/prizepack_official_images.json (Prize Packs: bildgeprueft oder Cardmarket-Produkt mit passendem Namen); ersetzt die passende TCGdex-Fassung *-stempel-player-rewards-program (Serie/Folie aus data/prizepack_folie.json), dritte Spalte {serie, folie, herkunft}",
        },
        "sets": {s: len(v) for s, v in sorted(je_set.items())},
    }
    (ZIEL / "_index.json").write_text(json.dumps(index, ensure_ascii=False, indent=1) + "\n", encoding="utf-8")


def main() -> int:
    ap = argparse.ArgumentParser()
    ap.add_argument("--quelle", help="Ordner, der data/ von tcgdex/cards-database enthaelt")
    args = ap.parse_args()
    tmp = None
    try:
        if args.quelle:
            daten = Path(args.quelle) / "data"
        else:
            tmp = Path(tempfile.mkdtemp())
            subprocess.run(["git", "clone", "-q", "--depth", "1", "--filter=blob:none", "--sparse", REPO, str(tmp / "q")],
                           check=True, timeout=900)
            subprocess.run(["git", "-C", str(tmp / "q"), "sparse-checkout", "set", "data"], check=True, timeout=900)
            daten = tmp / "q" / "data"
        karten = tcgdex_lesen(daten)
    except (subprocess.SubprocessError, OSError) as e:
        if (ZIEL / "_index.json").exists():
            print(f"::warning::Kartenvarianten: Quelle nicht erreichbar, Bestand bleibt ({e})", file=sys.stderr)
            return 0
        raise
    finally:
        if tmp:
            shutil.rmtree(tmp, ignore_errors=True)
    je_set = bauen(karten)
    n = sum(len(v) for v in je_set.values())
    if n < 1000:
        print(f"::error::Kartenvarianten: nur {n} Drucke — Quelle umgebaut?", file=sys.stderr)
        return 1
    schreiben(je_set, "tcgdex/cards-database (data/**, Feld variants) + data/prizepack_official_images.json (Play! Pokémon Stempel)")
    print(f"Kartenvarianten: {n} Drucke in {len(je_set)} Sets")
    return 0


if __name__ == "__main__":
    sys.exit(main())
