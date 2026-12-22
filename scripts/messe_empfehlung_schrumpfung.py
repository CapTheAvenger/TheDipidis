#!/usr/bin/env python3
"""Rueckblick: wie gut treffen die Top 10 der Deckempfehlung bei anderer
Schrumpfung (K) und anderer Mindestgrundlage? (MC-01, 22.12.2026)

Fuer jedes Major nur Anker VOR dem Turnier, gleiche Auswahl wie
build_deckempfehlung.py. Kennzahl: Day-2-Quote der empfohlenen Decks, nach
Spielern gewichtet, minus Day-2-Quote des ganzen Turniers (Lift in pp).

    python3 scripts/messe_empfehlung_schrumpfung.py [--ab 2026-09-20] [--je-turnier]
"""
import argparse
import os
import statistics
import sys

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import build_deckempfehlung as b  # noqa: E402


def lift(anker, ziel, k, mindest, laenge=10):
    score, detail, _ = b.bewerte(anker, k)
    rang = [d for d, _ in sorted(score.items(), key=lambda x: (-x[1], x[0])) if detail["d1"][d] >= mindest]
    d1, d2, _ = b.anker_werte([ziel])
    wahl = [d for d in rang[:laenge] if d1.get(d)]
    n = sum(d1[d] for d in wahl)
    if not n:
        return None
    feld = sum(d2.values()) / sum(d1.values())
    fehler = statistics.mean(abs(score[d] - 100 * d2[d] / d1[d]) for d in wahl if d1[d] >= b.MIN_ZIELSPIELER)
    return 100 * (sum(d2[d] for d in wahl) / n - feld), fehler


def main():
    p = argparse.ArgumentParser(description=__doc__)
    p.add_argument("--daten", default=os.path.join(os.path.dirname(__file__), "..", "data"))
    p.add_argument("--ab", default="")
    p.add_argument("--je-turnier", action="store_true")
    a = p.parse_args()
    alle = sorted(b.lies_turniere(a.daten).values(), key=lambda t: (t["datum"], t["id"]))
    faelle = []
    for ziel in alle:
        eigene = [t for t in alle if t["meta"] == ziel["meta"] and t["datum"] < ziel["datum"]]
        if eigene and ziel["datum"] >= a.ab:
            faelle.append((eigene[-b.ANKERTIEFE:], ziel))
    print(f"{len(faelle)} Turniere mit Anker im eigenen Format")
    for mindest in (30, 50, 64, 100):
        for k in (30, 60, 100, 200):
            w = [x for x in (lift(an, z, k, mindest) for an, z in faelle) if x]
            print(f"min {mindest:3}  K {k:3}  Lift {statistics.mean(x[0] for x in w):+5.2f} pp  "
                  f"Fehler {statistics.mean(x[1] for x in w):4.2f} pp  positiv {sum(x[0] > 0 for x in w)}/{len(w)}")
    if a.je_turnier:
        for an, z in faelle:
            print(z["datum"], z["name"][:40], [f"{lift(an, z, k, m)[0]:+.1f}" for k, m in ((30, 30), (100, 30), (30, 64), (100, 64)) if lift(an, z, k, m)])


if __name__ == "__main__":
    main()
