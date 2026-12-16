#!/usr/bin/env python3
"""FE-93: Vorstufen je Kartenname fuer die Suche „+ Entwicklungsreihe“.

Quelle: PokemonTCG/pokemon-tcg-data (GitHub), Feld ``evolvesFrom`` jeder
englischen Karte. Unsere Kartendatenbank fuehrt die Vorstufe nicht.

Die Entwicklung ist eine SPIELREGEL ueber den Namen („entwickelt sich aus
Arboretoss“) — deshalb ist der Schluessel hier der Kartenname. Kartendaten
(Preise, Bilder, Sammlung) werden weiter ueber (Set, Nummer) verbunden.

Ausgabe: data/pokemon_vorstufen.json
    {"_meta": {...}, "vorstufen": {"Dartrix": ["Rowlet"], ...}}

Ein neues Set braucht keinen Handgriff: die Setliste kommt aus der Quelle.
Faellt die Quelle aus, bleibt der Bestand stehen (Report, don't repair).
"""
from __future__ import annotations

import datetime as _dt
import json
import re
import sys
import time
import urllib.request
from pathlib import Path

WURZEL = Path(__file__).resolve().parent.parent
ZIEL = WURZEL / "data" / "pokemon_vorstufen.json"
FOSSIL = re.compile(r"fossil|amber", re.I)
BASIS = "https://raw.githubusercontent.com/PokemonTCG/pokemon-tcg-data/master"


def holen(url: str, versuche: int = 3):
    letzter = None
    for i in range(versuche):
        try:
            with urllib.request.urlopen(url, timeout=60) as r:
                return json.loads(r.read().decode("utf-8"))
        except Exception as e:  # noqa: BLE001 — Netz: erneut versuchen
            letzter = e
            time.sleep(2 * (i + 1))
    raise RuntimeError(f"{url}: {letzter}")


def vorstufen_aus(karten_je_set: dict[str, list]) -> dict[str, list[str]]:
    """Name -> sortierte Liste der Vorstufen (meist genau eine)."""
    m: dict[str, set[str]] = {}
    for karten in karten_je_set.values():
        for k in karten or []:
            name = str(k.get("name") or "").strip()
            von = str(k.get("evolvesFrom") or "").strip()
            # Fossilien (Trainer-Items) sind keine Vorstufe einer Art — sonst
            # haengen alle Fossil-Pokemon ueber „Unidentified Fossil“ zusammen.
            if name and von and name != von and not FOSSIL.search(von):
                m.setdefault(name, set()).add(von)
    return {n: sorted(v) for n, v in sorted(m.items())}


def main() -> int:
    try:
        sets = holen(f"{BASIS}/sets/en.json")
        karten = {}
        for s in sets:
            sid = s.get("id")
            if not sid:
                continue
            try:
                karten[sid] = holen(f"{BASIS}/cards/en/{sid}.json")
            except RuntimeError as e:
                print(f"::warning::Vorstufen: {e}", file=sys.stderr)
        vor = vorstufen_aus(karten)
    except RuntimeError as e:
        if ZIEL.exists():
            print(f"::warning::Vorstufen: Quelle nicht erreichbar, Bestand bleibt ({e})", file=sys.stderr)
            return 0
        raise
    if len(vor) < 500:
        print(f"::error::Vorstufen: nur {len(vor)} Namen — Quelle umgebaut?", file=sys.stderr)
        return 1
    daten = {
        "_meta": {
            "quelle": "PokemonTCG/pokemon-tcg-data (cards/en, Feld evolvesFrom)",
            "erzeugt_am": _dt.date.today().isoformat(),
            "sets": len(karten),
            "namen": len(vor),
            "schluessel": "englischer Kartenname (Spielregel 'entwickelt sich aus' geht ueber den Namen)",
        },
        "vorstufen": vor,
    }
    ZIEL.write_text(json.dumps(daten, ensure_ascii=False, separators=(",", ":")) + "\n", encoding="utf-8")
    print(f"Vorstufen: {len(vor)} Namen aus {len(karten)} Sets")
    return 0


if __name__ == "__main__":
    sys.exit(main())
