#!/usr/bin/env python3
"""Rueckblick der Meta-Prognose mit Nachbarwerten (MC-03, 22.12.2026).

Fuer jedes Major (ohne Worlds) dieselbe Rechnung wie build_meta_prognose.py,
nur mit anderer Potenz / Mischung / Erfolgsgewichtung. Kennzahlen: MAE der 25
groessten Decks und der mittlere Fehler des groessten Decks (mit Vorzeichen).

    python3 scripts/messe_prognose_parameter.py [--ab 2026-10-09] [--detail]
"""
import argparse
import itertools
import os
import statistics as st
import sys

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import build_meta_prognose as m  # noqa: E402


def faelle(daten, ab):
    arch = m._lies(os.path.join(daten, "online_api_archetypes.csv"))
    anker = m.praesenz_anker(daten)
    for a in anker:
        if "World" in a.get("name", "") or a["datum"] < ab:
            continue
        vor, listen, _ = m.online_anteile(arch, a["meta"], m._minus_tage(a["datum"], m.VORLAUF_TAGE), m._minus_tage(a["datum"], 1))
        if listen < m.MIN_VORLAUF_LISTEN:
            continue
        yield a, vor, m.letztes_major([x for x in anker if x["datum"] < a["datum"]], a["meta"], m._minus_tage(a["datum"], 1))


def fehler(p, a):
    oben = sorted(p.items(), key=lambda x: -x[1])[:25]
    return st.mean(abs(v - a["anteile"].get(k, 0)) for k, v in oben), oben[0][1] - a["anteile"].get(oben[0][0], 0), oben


def falsch(p, a):
    s = sum(p.values()) or 1
    alle = set(p) | set(a["anteile"])
    return sum(abs(100 * p.get(k, 0) / s - 100 * a["anteile"].get(k, 0) / sum(a["anteile"].values())) for k in alle) / 2


def main():
    q = argparse.ArgumentParser(description=__doc__)
    q.add_argument("--daten", default=os.path.join(os.path.dirname(__file__), "..", "data"))
    q.add_argument("--ab", default="")
    q.add_argument("--detail", action="store_true")
    o = q.parse_args()
    alle = list(faelle(o.daten, o.ab))
    zeilen = []
    for pot, mi, ex in itertools.product((1.0, 1.1, 1.15, 1.2), (0.2, 0.35, 0.5), (0.0, 0.5, 1.0)):
        w = [fehler(m.rechne(v, l, potenz=pot, mischung=mi, exponent=ex), a) for a, v, l in alle]
        zeilen.append((st.mean(x[0] for x in w), st.mean(x[1] for x in w), pot, mi, ex))
    print(f"{len(alle)} Turniere; heute Potenz {m.POTENZ}, Mischung {m.MISCHUNG}, Exponent {m.ERFOLG_EXPONENT}")
    for z in sorted(zeilen)[:8] + [z for z in zeilen if z[2:] == (m.POTENZ, m.MISCHUNG, m.ERFOLG_EXPONENT)]:
        print(f"MAE {z[0]:.3f}  groesstes Deck {z[1]:+.2f}  Potenz {z[2]} Mischung {z[3]} Exponent {z[4]}")
    if o.detail:
        for a, v, l in alle:
            p = m.rechne(v, l)
            f = fehler(p, a)
            g3 = fehler(v, a)[0]
            g4 = fehler(l["anteile"], a)[0] if l else None
            print(f"\n{a['datum']} {a['name']} ({a.get('spieler')} Sp.)  Modell {f[0]:.2f} pp / {falsch(p, a):.1f} % falsch"
                  f"  Online {g3:.2f} / {falsch(v, a):.1f}  letztes Major {('%.2f / %.1f' % (g4, falsch(l['anteile'], a))) if l else '-'}")
            for k, x in sorted(f[2], key=lambda t: -abs(t[1] - a["anteile"].get(t[0], 0)))[:6]:
                print(f"   {m.NAMEN.get(k) or m.MAJOR_NAMEN.get(k) or k}: Prognose {x:.1f}, real {a['anteile'].get(k, 0):.1f}")


if __name__ == "__main__":
    main()
