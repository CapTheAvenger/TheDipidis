#!/usr/bin/env python3
"""FE-115: prueft, dass jede Prize-Pack-Fassung aus data/prizepack_serien.json
im Sammlungsfenster genau eine Zeile der richtigen Art (Folie/normal) mit
ihren Serien hat. Gibt Zahlen und Beispiele aus; Rueckgabe 1 bei Fehlern."""
import json
import sys
from pathlib import Path

WURZEL = Path(__file__).resolve().parent.parent


def art_der_zeile(z):
    sch = str(z[0])
    meta = z[2] if len(z) > 2 and isinstance(z[2], dict) else {}
    if meta.get("unklar"):
        return "-"
    if sch == "stempel-play-pokemon":
        f = str(meta.get("folie") or "")
        return None if not f else ("normal" if f == "normal" else "foil")
    if sch.endswith("stempel-player-rewards-program") and "place" not in sch:
        return "normal" if sch.startswith("normal-") else "foil"
    return "-"


def pruefen():
    serien = json.loads((WURZEL / "data" / "prizepack_serien.json").read_text(encoding="utf-8"))
    # Von Hand belegte dritte Fassungen (BRS 41 Holo neben Holo Cosmos, 28.12.2026)
    # stehen in kartenvarianten_zusatz.json und zaehlen hier nicht als Doppelung.
    zusatz = json.loads((WURZEL / "data" / "kartenvarianten_zusatz.json").read_text(encoding="utf-8"))["karten"]
    befunde = {"ohne_zeile": [], "doppelt": [], "serie_fehlt": [], "ohne_art": [], "karte_fehlt": []}
    cache = {}
    n = 0
    for kid, je in serien.items():
        if kid.startswith("_"):
            continue
        st, _, nr = kid.rpartition("-")
        if st not in cache:
            f = WURZEL / "data" / "kartenvarianten" / f"{st}.json"
            cache[st] = json.loads(f.read_text(encoding="utf-8")) if f.exists() else None
        zeilen = (cache[st] or {}).get(nr)
        if not zeilen:
            befunde["karte_fehlt"].append(kid)
            continue
        n += 1
        eigene = {e[0] for e in zusatz.get(kid, [])}
        zeilen = [z for z in zeilen if z[0] not in eigene]
        for z in zeilen:
            if art_der_zeile(z) is None:
                befunde["ohne_art"].append(kid)
        for a in ("normal", "foil"):
            soll = {s for s, arten in je.items() if a in (arten or [])}
            if not soll:
                continue
            passend = [z for z in zeilen if art_der_zeile(z) == a]
            if not passend:
                befunde["ohne_zeile"].append(f"{kid} {a}")
            elif len(passend) > 1:
                befunde["doppelt"].append(f"{kid} {a}")
            else:
                ist = set(str((passend[0][2] if len(passend[0]) > 2 else {}).get("serie") or "").replace(" ", "").split(","))
                if not soll <= ist:
                    befunde["serie_fehlt"].append(f"{kid} {a} soll {sorted(soll)} ist {sorted(ist)}")
    return n, befunde


if __name__ == "__main__":
    n, b = pruefen()
    print(f"Karten geprueft: {n}")
    for k, v in b.items():
        print(f"{k}: {len(v)} {v[:8]}")
    sys.exit(1 if any(b[k] for k in ("ohne_zeile", "doppelt", "serie_fehlt", "ohne_art")) else 0)
