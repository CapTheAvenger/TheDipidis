#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""Die Decklisten je Spieler liegen im Repo als Auszuege je Format und Monat.

WARUM (SC-45, 03./04.11.2026)
-----------------------------
`data/tournament_decklists_per_player.csv` war EINE Datei fuer alles: Majors
(limitlesstcg.com, `quelle=papier`) und Online-Listen (play.limitlesstcg.com,
`quelle=online`). Gemessen am 04.11.2026 auf main `33f3697`:

    470.777 Zeilen, 104.351.587 Byte (99,5 MiB)
    379.146 Zeilen online (80 %), 91.631 papier
    online: 2026-09 206.729 Zeilen, 2026-10 172.417 — rund 40 MB je Monat

Mit Puebla (0078) und Danzig (0079) wuchs sie auf 111.180.554 Byte = 106,51 MiB.
GitHubs pre-receive-Hook lehnt Dateien ueber 100 MiB ab; Wochenlauf #196
(41703978231) verwarf deshalb den ganzen Wochenstand, dreimal. Seit PR #1007
setzt `scripts/github_dateigrenze.py` so eine Datei vor dem Tor auf den Stand
von main zurueck — die Decklisten standen damit auf dem Stand bis Nizza.

Ein Auszug NUR je Format (wie `labs_tournament_decks_<META>.csv`) reicht nicht:
die Online-Listen eines viermonatigen Formats laegen allein ueber 100 MiB.
Deshalb der Schluessel **Format + Monat des Turnierdatums**:

    data/tournament_decklists_per_player_TEF-30C_2026-10.txt
    data/tournament_decklists_per_player_verzeichnis.json

Der Monat haelt jeden Auszug unter ~50 MB (der volle September 2026 inklusive
Majors: 206.729 Online-Zeilen + Papier). Zeilen ohne Format oder ohne lesbares
Datum landen in `_unsorted` bzw. `<META>_unbekannt` — benannt, nicht verloren.

WIE ES LAEUFT
-------------
Die Scraper (per_decklist_scraper.py, limitless_online_decklist_scraper.py)
kennen weiter nur den Monolithen `tournament_decklists_per_player.csv` in
ihrem Arbeitsordner (`backend/core/data/`, unverfolgt). Die Ablaeufe saeen die
Auszuege aus `data/` dorthin, rufen `zusammensetzen`, lassen die Scraper laufen,
rufen `aufteilen` und sichern nur die Auszuege plus Verzeichnis nach `data/`.
Dasselbe Muster wie `tournament_cards_data_cards_<META>.csv` (Prague-Fix).

Der Monolith liegt NICHT mehr in `data/` — er darf dort nie wieder liegen
(`tests/python/test_per_player_auszuege.py`), `github_dateigrenze.py` bleibt
als Waechter davor.

Leser rufen `pfade()` oder `zeilen()` und bekommen alle Auszuege in fester
Reihenfolge (Schluessel sortiert). Wer nur ein Format braucht, gibt `meta`
mit. Das Frontend liest das Verzeichnis (`js/deck-builder-consistency.js`).

DAS KOMPAKTE FORMAT (SC-78, 24.12.2026)
---------------------------------------
Als CSV stand je KARTE eine Zeile, und jede wiederholte Turnier, Spieler, Platz,
Archetyp und Bilanz: 21 Auszuege mit 284 MB, der Dezember 2026 allein 70 MB, und
die ausgelieferte Seite lag bei 916 MB von 1 GB. Seitdem heissen die Auszuege
`.txt` und fuehren jede Karte einmal je Datei und jedes Deck in einer Zeile
(Aufbau: js/decklisten-kompakt.js). Der Weg ist verlustfrei samt Reihenfolge;
`zusammensetzen` ergibt denselben Monolithen wie vorher.

Wer Zeilen will, ruft `zeilen()`, `zeilen_aus_datei()` oder `text()` — nie
`csv.DictReader(open(pfad))`. Ein Auszug, der noch als `.csv` daliegt, wird
weiter gelesen (Pruefungen, Arbeitsordner); geschrieben wird nur `.txt`.

    python3 scripts/per_player_auszuege.py entpacken data --ziel /tmp/csv --meta TEF-DLR
    python3 scripts/per_player_auszuege.py umstellen data

SCHRUMPF-WAECHTER
-----------------
`aufteilen` vergleicht die Zeilen des Monolithen mit der Summe der Auszuege,
die schon im Zielordner liegen. Unter 0,5 (Festlegung WZ-38: Stopp) wird
nichts geschrieben und rc 2 zurueckgegeben, unter 0,75 gewarnt — ein halb
gesaeter Arbeitsordner (Prague, 12.05.2026) darf die Historie nicht
ueberschreiben. `--schrumpfen-erlauben` hebt die Sperre auf.
"""
from __future__ import annotations

import argparse
import csv
import glob
import io
import itertools
import json
import os
import re
import sys
from datetime import datetime, timezone

WURZEL = os.path.normpath(os.path.join(os.path.dirname(os.path.abspath(__file__)), ".."))
DATA = os.path.join(WURZEL, "data")

PRAEFIX = "tournament_decklists_per_player"
MONOLITH = PRAEFIX + ".csv"
VERZEICHNIS = PRAEFIX + "_verzeichnis.json"
ENDUNG = ".txt"
ALTE_ENDUNG = ".csv"
UNSORTIERT = "_unsorted"
MONAT_UNBEKANNT = "unbekannt"

SCHRUMPF_WARNUNG = 0.75
SCHRUMPF_STOPP = 0.5

_MONAT_RE = re.compile(r"^(\d{4}-\d{2})")
_SCHLUESSEL_RE = re.compile(r"^(?P<meta>[^_]+(?:_[^_]+)*)_(?P<monat>\d{4}-\d{2}|" +
                            re.escape(MONAT_UNBEKANNT) + r")$")

HINWEIS = ("Welche Auszuege der Decklisten je Spieler es gibt: je Format und "
           "Monat des Turnierdatums (SC-45, GitHub-100-MiB-Grenze). Das Frontend "
           "fragt hier nach, statt Dateien zu raten; Python-Leser nehmen "
           "scripts/per_player_auszuege.py. Gebaut aus demselben Ordner, in dem "
           "die Auszuege liegen.")

csv.field_size_limit(min(sys.maxsize, 2 ** 31 - 1))


# ---------------------------------------------------------------------------
# Schluessel
# ---------------------------------------------------------------------------
def schluessel(zeile: dict) -> str:
    """Format + Monat einer Zeile. Ohne Format: `_unsorted` (ohne Monat, wie
    bei den Labs-Dateien). Ohne lesbares Datum: `<META>_unbekannt`."""
    meta = str(zeile.get("meta") or "").strip()
    if not meta:
        return UNSORTIERT
    m = _MONAT_RE.match(str(zeile.get("tournament_date") or "").strip())
    return f"{meta}_{m.group(1) if m else MONAT_UNBEKANNT}"


def meta_aus_schluessel(key: str) -> str:
    if key == UNSORTIERT:
        return ""
    m = _SCHLUESSEL_RE.match(key)
    return m.group("meta") if m else key


def monat_aus_schluessel(key: str) -> str:
    if key == UNSORTIERT:
        return ""
    m = _SCHLUESSEL_RE.match(key)
    return m.group("monat") if m else ""


def dateiname(key: str) -> str:
    return f"{PRAEFIX}_{key}{ENDUNG}"


def _ist_auszug(name: str) -> bool:
    return name.startswith(PRAEFIX + "_") and name.endswith((ENDUNG, ALTE_ENDUNG))


def schluessel_aus_dateiname(name: str) -> str:
    return os.path.splitext(name)[0][len(PRAEFIX) + 1:]


# ---------------------------------------------------------------------------
# Das kompakte Format (SC-78)
# ---------------------------------------------------------------------------
KENNUNG = "#decklisten-kompakt 1"
# Haengt an der Karte, nicht am Deck. Alles Uebrige (auch eine kuenftige Spalte)
# gilt als Deckspalte: dann entstehen mehr Deckzeilen, verloren geht nichts.
KARTEN_SPALTEN = ("card_name", "card_identifier", "set_code", "set_number",
                  "type", "is_ace_spec", "druck_quelle")
ANZAHL = "count"
_MASKE = {"\\": "\\\\", "\t": "\\t", "\n": "\\n", "\r": "\\r"}
_MASKE_RE = re.compile(r"[\\\t\n\r]")
_KLAR = {"t": "\t", "n": "\n", "r": "\r", "\\": "\\"}
_KLAR_RE = re.compile(r"\\([tnr\\])")


def _maskiert(wert) -> str:
    w = str(wert)
    return _MASKE_RE.sub(lambda m: _MASKE[m.group()], w) if _MASKE_RE.search(w) else w


def _klar(wert: str) -> str:
    return _KLAR_RE.sub(lambda m: _KLAR[m.group(1)], wert) if "\\" in wert else wert


def kompakt_schreiben(pfad: str, spalten: list[str], zeilen_) -> int:
    """Schreibt Kartenzeilen (Listen in der Reihenfolge von `spalten`) kompakt.
    Rueckgabe: Zahl der Zeilen. Aufeinanderfolgende Zeilen desselben Decks
    werden EINE Deckzeile; dadurch bleibt die Reihenfolge erhalten."""
    if ANZAHL not in spalten:
        raise ValueError(f"Spalte {ANZAHL} fehlt")
    breite = len(spalten)
    i_anzahl = spalten.index(ANZAHL)
    i_karte = [i for i, s in enumerate(spalten) if s in KARTEN_SPALTEN]
    i_deck = [i for i, s in enumerate(spalten) if s not in KARTEN_SPALTEN and s != ANZAHL]
    nummer: dict[tuple, int] = {}
    n = 0
    tmp = pfad + ".tmp"
    with open(tmp, "w", newline="", encoding="utf-8") as out:
        def raus(art, werte):
            out.write("\t".join([art, *map(_maskiert, werte)]) + "\n")

        out.write(KENNUNG + "\n")
        raus("S", spalten)
        raus("K", [spalten[i] for i in i_karte])
        raus("D", [spalten[i] for i in i_deck])
        deck, paare = None, []
        for z in zeilen_:
            z = list(z)
            if len(z) > breite:
                raise ValueError(f"Zeile mit {len(z)} statt {breite} Feldern: {z[:7]}")
            z += [""] * (breite - len(z))
            anzahl = z[i_anzahl]
            if re.search(r"\s", anzahl):
                raise ValueError(f"Anzahl {anzahl!r} ist keine Zahl")
            d = tuple(z[i] for i in i_deck)
            if d != deck:
                if deck is not None:
                    raus("d", [*deck, " ".join(paare)])
                deck, paare = d, []
            k = tuple(z[i] for i in i_karte)
            if k not in nummer:
                nummer[k] = len(nummer)
                raus("k", k)
            paare.append(f"{nummer[k]}:{anzahl}")
            n += 1
        if deck is not None:
            raus("d", [*deck, " ".join(paare)])
        raus("E", [n])
    os.replace(tmp, pfad)
    return n


def _kompakt_lesen(zeilen_, name: str = "Auszug"):
    """Erst die Spalten, dann je Kartenzeile eine Liste in deren Reihenfolge.
    `zeilen_` sind Textzeilen mit Zeilenende. Ein Auszug ohne Schlusszeile oder
    mit anderer Zeilenzahl ist abgeschnitten: Fehler, kein kuerzerer Bestand."""
    it = iter(zeilen_)
    if next(it, "").rstrip("\n") != KENNUNG:
        raise ValueError(f"{name}: kein kompakter Auszug")
    spalten: list[str] | None = None
    ziel_k: list[int] | None = None
    ziel_d: list[int] | None = None
    i_anzahl = -1
    n = 0
    soll = None
    karten: list[list[str]] = []
    for zeile in it:
        art, _, rest = zeile.rstrip("\n").partition("\t")
        felder = rest.split("\t")
        if soll is not None:
            raise ValueError(f"{name}: Zeilen hinter der Schlusszeile")
        if art == "d":
            if ziel_k is None or ziel_d is None:
                raise ValueError(f"{name}: Kopfzeilen fehlen")
            vorlage = [""] * len(spalten)
            for i, w in zip(ziel_d, felder):
                vorlage[i] = _klar(w)
            for paar in felder[-1].split(" "):
                nr, _, anzahl = paar.partition(":")
                z = vorlage.copy()
                for i, w in zip(ziel_k, karten[int(nr)]):
                    z[i] = w
                z[i_anzahl] = anzahl
                n += 1
                yield z
        elif art == "k":
            karten.append([_klar(w) for w in felder])
        elif art == "S":
            spalten = felder
            i_anzahl = spalten.index(ANZAHL)
            yield spalten
        elif art == "K":
            ziel_k = [spalten.index(x) for x in felder]
        elif art == "D":
            ziel_d = [spalten.index(x) for x in felder]
        elif art == "E":
            soll = int(rest)
        else:
            raise ValueError(f"{name}: unbekannte Zeilenart {art!r}")
    if soll != n:
        raise ValueError(f"{name}: abgeschnitten ({n} Zeilen gelesen, Schlusszeile sagt {soll})")


def _listen(pfad: str):
    """Kopfzeile, dann Zeilen als Listen — egal ob `.txt` oder `.csv`."""
    if pfad.endswith(ENDUNG):
        with open(pfad, newline="", encoding="utf-8") as f:
            yield from _kompakt_lesen(f, os.path.basename(pfad))
        return
    with open(pfad, newline="", encoding="utf-8-sig") as f:
        for z in csv.reader(f):
            if z:
                yield z


def spalten_von(pfad: str) -> list[str]:
    return list(next(iter(_listen(pfad)), []))


def zeilen_aus_datei(pfad: str):
    """Alle Kartenzeilen EINES Auszugs als dict."""
    it = _listen(pfad)
    kopf = next(it, None)
    if kopf is None:
        return
    for z in it:
        yield dict(zip(kopf, z))


def ist_kompakt(name: str) -> bool:
    name = os.path.basename(name)
    return _ist_auszug(name) and name.endswith(ENDUNG)


def deckwerte(pfad: str, spalte: str) -> set[str]:
    """Alle Werte EINER Deckspalte (etwa tournament_date), ohne Karten zu lesen."""
    werte: set[str] = set()
    i = -1
    with open(pfad, newline="", encoding="utf-8") as f:
        for zeile in f:
            felder = zeile.rstrip("\n").split("\t")
            if felder[0] == "D":
                if spalte not in felder:
                    return werte
                i = felder.index(spalte)
            elif felder[0] == "d":
                werte.add(_klar(felder[i]))
    return werte


def anzahl_in_text(inhalt: str) -> int:
    """Kartenzeilen in einem kompakten Auszug, ohne ihn zu zerlegen. Gezaehlt,
    nicht aus der Schlusszeile abgelesen; stimmen beide nicht: ValueError."""
    zeilen_ = inhalt.split("\n")
    if zeilen_[0] != KENNUNG:
        raise ValueError("kein kompakter Auszug")
    n = sum(z.count(" ", z.rfind("\t")) + 1 for z in zeilen_ if z.startswith("d\t"))
    if zeilen_[-2:] != [f"E\t{n}", ""]:
        raise ValueError(f"abgeschnitten: {n} Zeilen, Ende {zeilen_[-2:]!r:.60}")
    return n


def datei_schreiben(pfad: str, spalten: list[str], zeilen_) -> int:
    """Schreibt dicts in der Form, die die Endung verlangt."""
    listen = ([z.get(s) or "" for s in spalten] for z in zeilen_)
    if pfad.endswith(ENDUNG):
        return kompakt_schreiben(pfad, spalten, listen)
    return _csv_schreiben(pfad, spalten, listen)


def csv_aus_text(inhalt: str) -> str:
    """Kompakter Text -> CSV-Text, Byte fuer Byte wie die frueheren Auszuege."""
    out = io.StringIO()
    csv.writer(out).writerows(_kompakt_lesen(io.StringIO(inhalt, newline="\n")))
    return out.getvalue()


def csv_text(pfad: str) -> str:
    with open(pfad, newline="", encoding="utf-8") as f:
        return csv_aus_text(f.read())


def csv_text_schreiben(pfad: str, inhalt: str) -> int:
    """CSV-Text -> kompakter Auszug."""
    r = csv.reader(io.StringIO(inhalt, newline=""))
    return kompakt_schreiben(pfad, next(r), r)


def _csv_schreiben(pfad: str, spalten: list[str], listen) -> int:
    n = 0
    tmp = pfad + ".tmp"
    with open(tmp, "w", newline="", encoding="utf-8") as f:
        w = csv.writer(f)
        w.writerow(spalten)
        for z in listen:
            w.writerow(z)
            n += 1
    os.replace(tmp, pfad)
    return n


# ---------------------------------------------------------------------------
# Lesen
# ---------------------------------------------------------------------------
def verzeichnis_lesen(ordner: str = DATA) -> dict | None:
    pfad = os.path.join(ordner, VERZEICHNIS)
    if not os.path.exists(pfad):
        return None
    with open(pfad, encoding="utf-8") as f:
        return json.load(f)


def pfade(ordner: str = DATA, meta: str | None = None) -> list[str]:
    """Die Auszuege in fester Reihenfolge (Schluessel sortiert). Massgeblich
    ist das Verzeichnis; fehlt es, zaehlt, was im Ordner liegt."""
    vz = verzeichnis_lesen(ordner)
    if vz and isinstance(vz.get("auszuege"), list):
        keys = [a["schluessel"] for a in vz["auszuege"] if a.get("schluessel")]
    else:
        keys = [schluessel_aus_dateiname(os.path.basename(p))
                for p in glob.glob(os.path.join(ordner, PRAEFIX + "_*"))
                if _ist_auszug(os.path.basename(p))]
    keys = sorted(set(keys))
    if meta is not None:
        keys = [k for k in keys if meta_aus_schluessel(k) == meta]
    heraus = []
    for k in keys:
        for endung in (ENDUNG, ALTE_ENDUNG):
            p = os.path.join(ordner, f"{PRAEFIX}_{k}{endung}")
            if os.path.exists(p):
                heraus.append(p)
                break
    return heraus


def metas(ordner: str = DATA) -> list[str]:
    return sorted({meta_aus_schluessel(schluessel_aus_dateiname(os.path.basename(p)))
                   for p in pfade(ordner)} - {""})


def kopfzeile(ordner: str = DATA) -> list[str] | None:
    for p in pfade(ordner):
        kopf = spalten_von(p)
        if kopf:
            return kopf
    return None


def zeilen(ordner: str = DATA, meta: str | None = None):
    """Alle Zeilen aller Auszuege als dict, Auszug fuer Auszug."""
    for p in pfade(ordner, meta):
        yield from zeilen_aus_datei(p)


def quelle_vorhanden(pfad_oder_ordner: str = DATA) -> bool:
    """Fuer Leser, deren Quelle entweder ein Ordner mit Auszuegen (Repo) oder
    eine einzelne CSV ist (Tests, Arbeitsordner eines Scrapers)."""
    if os.path.isdir(pfad_oder_ordner):
        return bool(pfade(pfad_oder_ordner))
    return os.path.isfile(pfad_oder_ordner)


def quelle_zeilen(pfad_oder_ordner: str = DATA, meta: str | None = None):
    """Wie zeilen(), aber auch fuer eine einzelne CSV (siehe quelle_vorhanden)."""
    if os.path.isdir(pfad_oder_ordner):
        yield from zeilen(pfad_oder_ordner, meta)
        return
    with open(pfad_oder_ordner, newline="", encoding="utf-8-sig") as f:
        for zeile in csv.DictReader(f):
            if meta is None or (zeile.get("meta") or "").strip() == meta:
                yield zeile


def quelle_pfade(pfad_oder_ordner: str = DATA) -> list[str]:
    if os.path.isdir(pfad_oder_ordner):
        return pfade(pfad_oder_ordner)
    return [pfad_oder_ordner] if os.path.isfile(pfad_oder_ordner) else []


def text(ordner: str = DATA, meta: str | None = None) -> str:
    """Der Inhalt aller Auszuege als EIN CSV-Text (eine Kopfzeile). Fuer Leser,
    die den alten Monolithen als Text verarbeitet haben."""
    out = io.StringIO()
    w = csv.writer(out, lineterminator="\n")
    kopf = None
    for p in pfade(ordner, meta):
        it = _listen(p)
        k = next(it, None)
        if k is None:
            continue
        if kopf is None:
            kopf = k
            w.writerow(kopf)
        elif k != kopf:
            raise ValueError(f"Kopfzeile von {os.path.basename(p)} weicht ab")
        w.writerows(it)
    return out.getvalue()


def zeilen_in_datei(pfad: str) -> int:
    if pfad.endswith(ENDUNG):
        with open(pfad, encoding="utf-8", newline="") as f:
            return anzahl_in_text(f.read())
    with open(pfad, newline="", encoding="utf-8") as f:
        return max(0, sum(1 for _ in f) - 1)


def anzahl_zeilen(ordner: str = DATA, meta: str | None = None) -> int:
    return sum(zeilen_in_datei(p) for p in pfade(ordner, meta))


# ---------------------------------------------------------------------------
# Zusammensetzen (Auszuege -> Monolith im Arbeitsordner)
# ---------------------------------------------------------------------------
def zusammensetzen(ordner: str, ziel: str | None = None) -> int:
    """Schreibt aus den Auszuegen in `ordner` den Monolithen (Vorgabe:
    `<ordner>/tournament_decklists_per_player.csv`). Gibt die Zeilenzahl
    zurueck. Ohne Auszuege wird nichts geschrieben (0)."""
    ziel = ziel or os.path.join(ordner, MONOLITH)
    quellen = pfade(ordner)
    if not quellen:
        print(f"per_player_auszuege: keine Auszuege in {ordner} — nichts zusammengesetzt")
        return 0
    n = 0
    kopf = None
    tmp = ziel + ".tmp"
    with open(tmp, "w", newline="", encoding="utf-8") as out:
        w = csv.writer(out)
        for p in quellen:
            it = _listen(p)
            k = next(it, None)
            if k is None:
                continue
            if kopf is None:
                kopf = k
                w.writerow(kopf)
            elif k != kopf:
                raise SystemExit(f"per_player_auszuege: Kopfzeile von {os.path.basename(p)} "
                                 f"weicht ab — nicht zusammengesetzt")
            for zeile in it:
                w.writerow(zeile)
                n += 1
    os.replace(tmp, ziel)
    print(f"per_player_auszuege: {len(quellen)} Auszuege -> {os.path.basename(ziel)} ({n} Zeilen)")
    return n


# ---------------------------------------------------------------------------
# Aufteilen (Monolith -> Auszuege + Verzeichnis)
# ---------------------------------------------------------------------------
def _vorhandene_zeilen(ordner: str) -> int:
    return anzahl_zeilen(ordner)


def aufteilen(ordner: str, quelle: str | None = None, ziel: str | None = None,
              schrumpfen_erlauben: bool = False) -> int:
    """Teilt den Monolithen `quelle` (Vorgabe `<ordner>/MONOLITH`) in Auszuege
    unter `ziel` (Vorgabe `ordner`) und schreibt das Verzeichnis. Auszuege,
    deren Schluessel im Monolithen nicht mehr vorkommt, werden entfernt.
    Rueckgabe 0; 1 ohne Quelle; 2 wenn der Schrumpf-Waechter stoppt."""
    quelle = quelle or os.path.join(ordner, MONOLITH)
    ziel = ziel or ordner
    if not os.path.exists(quelle):
        print(f"::error::per_player_auszuege: {quelle} fehlt — nichts aufgeteilt")
        return 1
    os.makedirs(ziel, exist_ok=True)

    gruppen: dict[str, list[list[str]]] = {}
    with open(quelle, newline="", encoding="utf-8") as f:
        r = csv.reader(f)
        try:
            kopf = next(r)
        except StopIteration:
            print(f"::error::per_player_auszuege: {quelle} ist leer — nichts aufgeteilt")
            return 1
        idx = {name: i for i, name in enumerate(kopf)}
        i_meta = idx.get("meta")
        i_datum = idx.get("tournament_date")
        for zeile in r:
            if not zeile:
                continue
            key = schluessel({
                "meta": zeile[i_meta] if i_meta is not None and i_meta < len(zeile) else "",
                "tournament_date": zeile[i_datum] if i_datum is not None and i_datum < len(zeile) else "",
            })
            gruppen.setdefault(key, []).append(zeile)
    neu = sum(len(z) for z in gruppen.values())

    alt = _vorhandene_zeilen(ziel)
    if alt > 0:
        anteil = neu / alt
        if anteil < SCHRUMPF_STOPP and not schrumpfen_erlauben:
            print(f"::error::per_player_auszuege: Schrumpf-Waechter STOPP — Monolith "
                  f"{neu} Zeilen, Auszuege bisher {alt} ({anteil:.2f} < {SCHRUMPF_STOPP}); "
                  f"nichts geschrieben. Arbeitsordner halb gesaet? "
                  f"(--schrumpfen-erlauben hebt die Sperre auf)")
            return 2
        if anteil < SCHRUMPF_WARNUNG:
            print(f"::warning::per_player_auszuege: Monolith {neu} Zeilen, Auszuege bisher "
                  f"{alt} ({anteil:.2f} < {SCHRUMPF_WARNUNG}) — geschrieben")

    eintraege = []
    for key in sorted(gruppen):
        pfad = os.path.join(ziel, dateiname(key))
        kompakt_schreiben(pfad, kopf, gruppen[key])
        eintraege.append({
            "schluessel": key,
            "meta": meta_aus_schluessel(key),
            "monat": monat_aus_schluessel(key),
            "datei": dateiname(key),
            "zeilen": len(gruppen[key]),
            "bytes": os.path.getsize(pfad),
        })

    entfernt = []
    gueltig = {e["datei"] for e in eintraege}
    for p in glob.glob(os.path.join(ziel, PRAEFIX + "_*")):
        name = os.path.basename(p)
        if _ist_auszug(name) and name not in gueltig:   # auch der alte .csv-Auszug
            os.remove(p)
            entfernt.append(name)

    vz = {
        "quelle": PRAEFIX,
        "stand": datetime.now(timezone.utc).replace(microsecond=0).isoformat(),
        "schluessel": "<meta>_<jjjj-mm des tournament_date>; ohne Format: _unsorted",
        "meta_keys": sorted({e["meta"] for e in eintraege} - {""}),
        "zeilen": neu,
        "auszuege": eintraege,
        "_hinweis": HINWEIS,
    }
    with open(os.path.join(ziel, VERZEICHNIS), "w", encoding="utf-8") as f:
        json.dump(vz, f, ensure_ascii=False, indent=2)
        f.write("\n")

    groesste = max(eintraege, key=lambda e: e["bytes"]) if eintraege else None
    print(f"per_player_auszuege: {neu} Zeilen -> {len(eintraege)} Auszuege in {ziel}"
          + (f", groesster {groesste['datei']} {groesste['bytes'] / 2**20:.1f} MiB" if groesste else "")
          + (f", entfernt: {', '.join(entfernt)}" if entfernt else ""))
    return 0


def umstellen(ordner: str) -> int:
    """Einmalig: `.csv`-Auszuege werden kompakt, das Verzeichnis zieht nach.
    Jede Datei wird zurueckgelesen und Zeile fuer Zeile verglichen, bevor die
    alte verschwindet."""
    vz = verzeichnis_lesen(ordner) or {"auszuege": []}
    je = {a["schluessel"]: a for a in vz["auszuege"]}
    for p in pfade(ordner):
        if not p.endswith(ALTE_ENDUNG):
            continue
        key = schluessel_aus_dateiname(os.path.basename(p))
        neu = os.path.join(ordner, dateiname(key))
        it = _listen(p)
        n = kompakt_schreiben(neu, next(it), it)
        if any(a != b for a, b in itertools.zip_longest(_listen(p), _listen(neu))):
            os.remove(neu)
            raise SystemExit(f"::error::per_player_auszuege: {os.path.basename(p)} "
                             f"liest sich kompakt anders — nichts ersetzt")
        alt_mb, neu_mb = os.path.getsize(p) / 1e6, os.path.getsize(neu) / 1e6
        os.remove(p)
        if key in je:
            je[key].update(datei=os.path.basename(neu), zeilen=n, bytes=os.path.getsize(neu))
        print(f"{key}: {n} Zeilen, {alt_mb:.1f} -> {neu_mb:.2f} MB")
    with open(os.path.join(ordner, VERZEICHNIS), "w", encoding="utf-8") as f:
        json.dump(vz, f, ensure_ascii=False, indent=2)
        f.write("\n")
    return 0


def entpacken(ordner: str, ziel: str, meta: str | None = None) -> int:
    """Auszuege als CSV nach `ziel` — fuer Leser ausserhalb des Repos."""
    os.makedirs(ziel, exist_ok=True)
    for p in pfade(ordner, meta):
        name = os.path.splitext(os.path.basename(p))[0] + ALTE_ENDUNG
        it = _listen(p)
        n = _csv_schreiben(os.path.join(ziel, name), next(it), it)
        print(f"{name}: {n} Zeilen")
    return 0


# ---------------------------------------------------------------------------
# CLI
# ---------------------------------------------------------------------------
def main(argv=None) -> int:
    p = argparse.ArgumentParser(description=__doc__.split("\n\n")[0])
    sub = p.add_subparsers(dest="befehl", required=True)
    z = sub.add_parser("zusammensetzen", help="Auszuege -> Monolith")
    z.add_argument("ordner")
    z.add_argument("--ziel", default=None)
    a = sub.add_parser("aufteilen", help="Monolith -> Auszuege + Verzeichnis")
    a.add_argument("ordner")
    a.add_argument("--quelle", default=None)
    a.add_argument("--ziel", default=None)
    a.add_argument("--schrumpfen-erlauben", action="store_true", dest="schrumpfen_erlauben")
    u = sub.add_parser("umstellen", help="einmalig: .csv-Auszuege -> kompakt")
    u.add_argument("ordner")
    e = sub.add_parser("entpacken", help="Auszuege -> CSV in einen anderen Ordner")
    e.add_argument("ordner")
    e.add_argument("--ziel", required=True)
    e.add_argument("--meta", default=None)
    s = sub.add_parser("stand", help="Was liegt wo")
    s.add_argument("ordner", nargs="?", default=DATA)
    args = p.parse_args(argv)

    if args.befehl == "zusammensetzen":
        zusammensetzen(args.ordner, args.ziel)
        return 0
    if args.befehl == "aufteilen":
        return aufteilen(args.ordner, args.quelle, args.ziel, args.schrumpfen_erlauben)
    if args.befehl == "umstellen":
        return umstellen(args.ordner)
    if args.befehl == "entpacken":
        return entpacken(args.ordner, args.ziel, args.meta)
    for pf in pfade(args.ordner):
        print(f"{os.path.getsize(pf) / 2**20:8.1f} MiB  {os.path.basename(pf)}")
    print(f"{anzahl_zeilen(args.ordner)} Zeilen in {len(pfade(args.ordner))} Auszuegen")
    return 0


if __name__ == "__main__":
    sys.exit(main())
