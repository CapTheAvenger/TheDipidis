"""Welches Cardmarket-Produkt gehoert zu einer Karte? (DA-112, DA-113, 02.01.2027)

Anlass: Pikachu 30C 24 stand mit 22,90 EUR da. TCGdex nannte als Produkt 907944, das ist
Shining Celebi. 30 Karten der 30th Celebration, die Sets MA und TR und einzelne andere
zeigten so auf eine fremde Karte; 560 Drucke aus SVI hatten gar kein Produkt.

Ein Produkt gehoert nur dann zu einer Karte, wenn sein NAME passt und, wo beide Seiten sie
nennen, mindestens eine Attacke oder Faehigkeit. Beides steht im oeffentlichen Produktkatalog
(data/products_singles_6.json: „Pikachu [Fighting Lightning]“) und in unserem Kartentext.
Was sich so nicht eindeutig belegen laesst, bekommt kein Produkt und damit keinen Preis.
"""
from __future__ import annotations

import collections
import csv
import difflib
import json
import re
import unicodedata
from pathlib import Path

WURZEL = Path(__file__).resolve().parent.parent
DATEN = WURZEL / "data"
ENERGIE = {"g": "grass", "r": "fire", "w": "water", "l": "lightning", "p": "psychic", "f": "fighting",
           "d": "darkness", "m": "metal", "c": "colorless", "y": "fairy", "n": "dragon"}


# Legendary-Karten bestehen aus zwei Karten; Cardmarket haengt die Haelfte an den Namen: „Ho-Oh LEGEND [Top]“
HAELFTE = {"top", "bottom", "left", "right"}


def glatt(s: str) -> str:
    s = unicodedata.normalize("NFKD", str(s or "")).encode("ascii", "ignore").decode().lower()
    return re.sub(r"[^a-z0-9]+", "", s)


def namensform(name: str) -> str:
    """Schreibweisen von Cardmarket und unserer Datenbank auf einen Nenner bringen."""
    s = str(name or "").replace("♂", " M").replace("♀", " F")
    s = re.sub(r"^Blend Energy GRPD$", "Blend Energy GFPD", s)
    s = re.sub(r"^Rainbow Energy Delta$", "Rainbow Energy", s)
    s = re.sub(r"^δ\s+", "", s)                                    # „δ Rainbow Energy“
    s = re.sub(r"\s*δ.*$", "", s)                                  # „Taillow δ Delta Species“
    s = re.sub(r"\bGold Star\b", "Star", s)                          # „Charizard Gold Star“
    s = re.sub(r"\s*\[4\]", " E4", s)                               # „Alakazam [4] Lv.X“
    s = re.sub(r"\s+Lv\.\s*(?![Xx]\b)\w+\s*$", "", s)                        # „Kakuna Lv.8“
    s = re.sub(r"^(Boss's Orders|Professor's Research)\b.*$", r"\1", s.replace("’", "'"))
    s = re.sub(r"^Prof\. ", "Professor ", s)
    s = re.sub(r"^Basic (?=\w+ Energy$)", "", s)
    s = re.sub(r"\[([A-Z])\](?= Energy)", lambda m: ENERGIE.get(m.group(1).lower(), m.group(1)), s)
    return glatt(s)


def produkt_teile(name: str) -> tuple[set[str], set[str]]:
    """„Pikachu [Gnaw | Thunder Jolt]“ -> ({moegliche Namen}, {Attacken}).

    Die letzte Klammer ist meist die Attackenliste, bei „Ancient Technical Machine [Ice]“
    aber ein Teil des Namens: beide Lesarten gelten."""
    name = str(name or "").strip()
    m = re.match(r"(.*?)\s*\[([^\[\]]*)\]$", name)
    if not m:
        return {namensform(name)}, set()
    return {namensform(m.group(1)), namensform(name)}, {
        glatt(x) for x in m.group(2).split("|") if glatt(x) and not glatt(x).isdigit() and glatt(x) not in HAELFTE}


def attacken(kartentext: str) -> set[str]:
    """Attacken und Faehigkeiten aus unserem Kartentext (Abschnitte mit „||“ getrennt)."""
    aus = set()
    for t in str(kartentext or "").split("||"):
        t = t.strip()
        m = re.match(r"\[[^\]]{3,20}\]\s*(.+)$", t)
        if m and len(t) < 70:
            aus.add(glatt(m.group(1)))
            continue
        m = re.match(r"[WRGLPFDMCYN0+]{1,6}\s+([^a-z].*?)(?:\s+\d+\s*[+×x-]?|\s+×)?$", t)
        if m and len(t) < 70:
            aus.add(glatt(m.group(1)))
    return {a for a in aus if a}


def gemeinsame(a: set[str], b: set[str]) -> set[str]:
    """Attacken aus a, die auch in b stehen. Kleine Abweichungen der Schreibweise zaehlen mit
    („Wild Lance“ / „Wild Lances“, „Wash the State Clean“ / „Wash the Slate Clean“)."""
    return {x for x in a if x in b or any(min(len(x), len(y)) > 6 and difflib.SequenceMatcher(None, x, y).ratio() > 0.8 for y in b)}


class Produkte:
    def __init__(self, produkte: list[dict], karten: dict[str, dict], belegt: dict[str, int] | None = None,
                 erweiterung: dict[str, int] | None = None, sicher: set[str] | None = None, pins: set[str] | None = None):
        """karten: „SET-NR“ -> {name, text}; belegt: „SET-NR“ -> Produkt aus unserer Zuordnung;
        sicher: davon geprueft (nicht nach Reihenfolge geraten); pins: von Hand gesetzt, gelten immer."""
        self.nach_id = {p["idProduct"]: p for p in produkte if p.get("idProduct")}
        self.karten = karten
        self.belegt = belegt or {}
        self.pins = pins or set()
        self.sicher = (sicher or set()) | self.pins
        self.teile = {i: produkt_teile(p.get("name")) for i, p in self.nach_id.items()}
        self.att = {k: attacken(v.get("text")) for k, v in karten.items()}
        self.name = {k: namensform(v.get("name")) for k, v in karten.items()}
        self.inhaber: dict[int, set[str]] = collections.defaultdict(set)
        for kid in self.sicher:
            if kid in self.belegt and (kid in self.pins or self._passt(self.belegt[kid], kid)):
                self.inhaber[self.belegt[kid]].add(kid)
        if erweiterung is None:
            zaehler: dict[str, collections.Counter] = collections.defaultdict(collections.Counter)
            for kid, pid in self.belegt.items():
                if pid in self.nach_id and self.name_passt(pid, kid):
                    zaehler[kid.rsplit("-", 1)[0]][self.nach_id[pid]["idExpansion"]] += 1
            erweiterung = {s: c.most_common(1)[0][0] for s, c in zaehler.items()}
        self.erweiterung = erweiterung
        self.je_name: dict[tuple, list[int]] = collections.defaultdict(list)
        for i, p in self.nach_id.items():
            for n in self.teile[i][0]:
                self.je_name[p.get("idExpansion"), n].append(i)

    def name_passt(self, pid: int, kid: str) -> bool:
        return bool(self.name.get(kid)) and self.name[kid] in self.teile.get(pid, (set(), set()))[0]

    def attacke_passt(self, pid: int, kid: str) -> bool | None:
        a, b = self.teile[pid][1], self.att.get(kid, set())
        voll = namensform(self.nach_id[pid].get("name"))
        if a and voll == self.name.get(kid) and voll != namensform(str(self.nach_id[pid]["name"]).rsplit("[", 1)[0]):
            return None               # die Klammer gehoert zum Namen: „Ancient Technical Machine [Rock]“
        return None if not a or not b else bool(gemeinsame(a, b))

    def kandidaten(self, kid: str) -> list[int]:
        """Produkte des Sets mit diesem Namen; nennt eins davon unsere Attacke, zaehlen nur die mit den meisten Treffern."""
        alle = self.je_name.get((self.erweiterung.get(kid.rsplit("-", 1)[0]), self.name.get(kid)), [])
        unsere = self.att.get(kid, set())
        # Zwei Haelften einer Legendary-Karte: der Text steht nur bei einer, er entscheidet hier nichts
        if any(re.search(r"(?i)[\[|]\s*(top|bottom|left|right)\]$", self.nach_id[i].get("name") or "") for i in alle):
            return sorted(alle)
        # erst gemeinsame Attacken zaehlen, dann fremde: „Gnaw“ vor „Gnaw | Thunder Jolt“
        treffer = {}
        for i in alle:
            g = gemeinsame(self.teile[i][1], unsere)
            treffer[i] = (len(g), -len(self.teile[i][1] - g) if g else 0)
        bestes = max(treffer.values(), default=(0, 0))
        return sorted(i for i in alle if treffer[i] == bestes)

    def _passt(self, pid: int, kid: str) -> bool:
        return pid in self.nach_id and self.name_passt(pid, kid) and self.attacke_passt(pid, kid) is not False

    def gehoert(self, pid, kid: str) -> bool:
        if pid not in self.nach_id:
            return False
        # Zwilling mit gleichem Namen: das Produkt einer anderen Nummer bleibt bei ihr (JU 24 Pidgeot trug das von JU 8)
        if self.inhaber.get(pid) and kid not in self.inhaber[pid]:
            return False
        # Dieselbe Karte im selben Set wie unser geprueftes Produkt (idMetacard): auch wenn Cardmarket sie anders schreibt
        fest = self.nach_id.get(self.belegt.get(kid)) if kid in self.sicher else None
        if fest and (kid in self.pins or self._passt(fest["idProduct"], kid)) and (fest["idProduct"] == pid or (
                fest.get("idMetacard") and (fest["idMetacard"], fest["idExpansion"]) == (self.nach_id[pid].get("idMetacard"), self.nach_id[pid].get("idExpansion")))):
            return True
        if not self.name_passt(pid, kid):
            return False
        if self.attacke_passt(pid, kid) is not False:
            return True
        # Anderer Wortlaut derselben Attacke (Vorab-Uebersetzungen) kommt nur im eigenen Set vor
        # und nur, solange kein Produkt mit unserer Attacke danebensteht.
        return pid in self.kandidaten(kid)

    def grundprodukt(self, kid: str, genannt=None) -> tuple[int | None, str | None]:
        """(Produkt, Grund, falls keins) der Grundfassung."""
        # Unser geprueftes Produkt vor dem von TCGdex: JU 24 Pidgeot stand dort auf dem Holo-Druck (JU 8)
        fest = self.belegt.get(kid)
        if fest in self.nach_id and kid in self.pins:
            return fest, None
        # Nennt TCGdex ein passendes Produkt aus einer ANDEREN Erweiterung, gilt dieses: bei Basis-Energien und Southern
        # Islands zeigte unsere Zuordnung auf Sammel-Erweiterungen (SI 9 auf „Tropical Island Jungle Set“).
        fremd = bool(genannt and fest in self.nach_id and genannt in self.nach_id
                     and self.nach_id[genannt]["idExpansion"] != self.nach_id[fest]["idExpansion"] and self.gehoert(genannt, kid))
        if fremd:
            return genannt, None
        if kid in self.sicher and fest in self.nach_id and self._passt(fest, kid) and fest in (self.kandidaten(kid) or [fest]):
            return fest, None
        for pid in (genannt, self.belegt.get(kid)):
            if pid and self.gehoert(pid, kid) and pid in (self.kandidaten(kid) or [pid]):
                return pid, None
        k = self.kandidaten(kid)
        if len(k) == 1:
            return k[0], None
        if genannt and self.gehoert(genannt, kid):
            return genannt, None
        return None, ("mehrere Cardmarket-Produkte mit diesem Namen im Set" if k else "kein Cardmarket-Produkt dieses Namens im Set")


def laden(nummer) -> Produkte:
    roh = json.loads((DATEN / "products_singles_6.json").read_text(encoding="utf-8"))
    karten = {}
    with (DATEN / "all_cards_database.csv").open(encoding="utf-8-sig") as f:
        for r in csv.DictReader(f):
            karten[f"{r['set'].upper()}-{nummer(r['number'])}"] = {"name": r.get("name_en") or "", "text": r.get("card_text") or ""}
    belegt: dict[str, int] = {}
    sicher, pins = set(), set()
    for datei, feld in (("cardmarket_id_mapping.csv", "cardmarket_product_id"), ("cardmarket_mapping_verified.csv", "verified_product_id"),
                        ("cardmarket_mapping_manual.csv", "cardmarket_product_id")):
        if not (DATEN / datei).exists():
            continue
        with (DATEN / datei).open(encoding="utf-8-sig") as f:
            for r in csv.DictReader(f):
                if not str(r.get(feld) or "").isdigit():
                    continue
                kid = f"{r['set'].upper()}-{nummer(r['number'])}"
                if "verified" in datei and kid in belegt:
                    continue      # die Zuordnung hat die Pruefung schon verarbeitet, der Kartentext ging danach
                belegt[kid] = int(r[feld])
                if "manual" in datei:
                    pins.add(kid)
                elif "verified" in datei or not (r.get("match_method") or "").startswith(("priced-by", "fassung")):
                    sicher.add(kid)
    return Produkte(roh.get("products", roh) if isinstance(roh, dict) else roh, karten, belegt, sicher=sicher, pins=pins)
