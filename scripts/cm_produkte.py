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
import json
import re
import unicodedata
from pathlib import Path

WURZEL = Path(__file__).resolve().parent.parent
DATEN = WURZEL / "data"
ENERGIE = {"g": "grass", "r": "fire", "w": "water", "l": "lightning", "p": "psychic", "f": "fighting",
           "d": "darkness", "m": "metal", "c": "colorless", "y": "fairy", "n": "dragon"}


def glatt(s: str) -> str:
    s = unicodedata.normalize("NFKD", str(s or "")).encode("ascii", "ignore").decode().lower()
    return re.sub(r"[^a-z0-9]+", "", s)


def namensform(name: str) -> str:
    """Schreibweisen von Cardmarket und unserer Datenbank auf einen Nenner bringen."""
    s = str(name or "").replace("♂", " M").replace("♀", " F")
    s = re.sub(r"\s*δ.*$", "", s)                                  # „Taillow δ Delta Species“
    s = re.sub(r"\s+Lv\.\s*\w+\s*$", "", s)                        # „Kakuna Lv.8“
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
    return {namensform(m.group(1)), namensform(name)}, {glatt(x) for x in m.group(2).split("|") if glatt(x) and not glatt(x).isdigit()}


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


class Produkte:
    def __init__(self, produkte: list[dict], karten: dict[str, dict], belegt: dict[str, int] | None = None,
                 erweiterung: dict[str, int] | None = None):
        """karten: „SET-NR“ -> {name, text}; belegt: „SET-NR“ -> Produkt aus unserer Zuordnung."""
        self.nach_id = {p["idProduct"]: p for p in produkte if p.get("idProduct")}
        self.karten = karten
        self.belegt = belegt or {}
        self.teile = {i: produkt_teile(p.get("name")) for i, p in self.nach_id.items()}
        self.att = {k: attacken(v.get("text")) for k, v in karten.items()}
        self.name = {k: namensform(v.get("name")) for k, v in karten.items()}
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
        return None if not a or not b else bool(a & b)

    def kandidaten(self, kid: str) -> list[int]:
        """Produkte des Sets mit diesem Namen; nennt eins davon unsere Attacke, zaehlen nur die mit den meisten Treffern."""
        alle = self.je_name.get((self.erweiterung.get(kid.rsplit("-", 1)[0]), self.name.get(kid)), [])
        unsere = self.att.get(kid, set())
        # erst gemeinsame Attacken zaehlen, dann fremde: „Gnaw“ vor „Gnaw | Thunder Jolt“
        treffer = {i: (len(self.teile[i][1] & unsere), -len(self.teile[i][1] - unsere) if self.teile[i][1] & unsere else 0) for i in alle}
        bestes = max(treffer.values(), default=(0, 0))
        return sorted(i for i in alle if treffer[i] == bestes)

    def gehoert(self, pid, kid: str) -> bool:
        if pid not in self.nach_id or not self.name_passt(pid, kid):
            return False
        if self.attacke_passt(pid, kid) is not False:
            return True
        # Anderer Wortlaut derselben Attacke (Vorab-Uebersetzungen) kommt nur im eigenen Set vor
        # und nur, solange kein Produkt mit unserer Attacke danebensteht.
        return pid in self.kandidaten(kid)

    def grundprodukt(self, kid: str, genannt=None) -> tuple[int | None, str | None]:
        """(Produkt, Grund, falls keins) der Grundfassung."""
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
    for datei, feld in (("cardmarket_id_mapping.csv", "cardmarket_product_id"), ("cardmarket_mapping_verified.csv", "verified_product_id"),
                        ("cardmarket_mapping_manual.csv", "cardmarket_product_id")):
        if not (DATEN / datei).exists():
            continue
        with (DATEN / datei).open(encoding="utf-8-sig") as f:
            for r in csv.DictReader(f):
                if str(r.get(feld) or "").isdigit():
                    belegt[f"{r['set'].upper()}-{nummer(r['number'])}"] = int(r[feld])
    return Produkte(roh.get("products", roh) if isinstance(roh, dict) else roh, karten, belegt)
