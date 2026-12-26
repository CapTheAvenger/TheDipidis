"""DA-95 (26.12.2026): ein Deck heisst ueberall wie heute bei labs.

`festival-lead` hiess bis 05/2025 „Dipplin". player_continuity.csv nahm den
ersten Namen je Slug, major_paarungen_*.csv uebernahm ihn — 1.407 bzw. 3.028
Zeilen unter einem Namen, den keine andere Datei des laufenden Formats fuehrt.
"""
import csv
import glob
import os
import sys

W = os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
sys.path.insert(0, os.path.join(W, "backend", "scrapers"))
sys.path.insert(0, os.path.join(W, "backend", "core"))
import labs_paarungen_scraper as paar  # noqa: E402
import player_continuity_scraper as kont  # noqa: E402


def _labs(tmp_path, zeilen):
    with open(tmp_path / "labs_tournament_decks.csv", "w", encoding="utf-8", newline="") as f:
        w = csv.DictWriter(f, ["deck_slug", "deck_name", "tournament_date"])
        w.writeheader()
        w.writerows(dict(zip(w.fieldnames, z)) for z in zeilen)


def test_der_juengste_name_gewinnt_egal_wie_die_datei_sortiert_ist(tmp_path):
    z = [("fl", "Alt", "2024-09-14"), ("fl", "Neu", "2026-12-03"), ("x", "X", "2026-01-01")]
    for reihe in (z, z[::-1]):
        _labs(tmp_path, reihe)
        assert kont.load_deck_archetype_map(str(tmp_path)) == {"fl": "Neu", "x": "X"}


def test_bestand_wird_mitgezogen():
    r = [{"deck_slug": "fl", "deck_archetype": "Alt"}, {"deck_slug": "unbekannt", "deck_archetype": "Bleibt"}]
    assert kont.namen_angleichen(r, {"fl": "Neu"}) == 1
    assert [x["deck_archetype"] for x in r] == ["Neu", "Bleibt"]
    p = [{"deck_slug": "fl", "deck_archetype": "Alt", "gegner_deck_slug": "fl", "gegner_deck_archetype": "Alt"}]
    assert paar.namen_angleichen(p, {"fl": "Neu"}) == 2
    assert p[0]["deck_archetype"] == p[0]["gegner_deck_archetype"] == "Neu"


def test_ausgeliefert_traegt_jeder_slug_den_namen_von_labs():
    data = os.path.join(W, "data")
    namen = kont.load_deck_archetype_map(data)
    assert namen
    dateien = [("player_continuity.csv", [("deck_slug", "deck_archetype")])]
    dateien += [(os.path.basename(p), [("deck_slug", "deck_archetype"), ("gegner_deck_slug", "gegner_deck_archetype")])
                for p in glob.glob(os.path.join(data, "major_paarungen_*.csv"))]
    falsch = {}
    for datei, paare in dateien:
        with open(os.path.join(data, datei), encoding="utf-8-sig") as f:
            for r in csv.DictReader(f):
                for slug, name in paare:
                    ziel = namen.get(r[slug])
                    if ziel and r[name] != ziel:
                        falsch[(datei, r[slug], r[name], ziel)] = falsch.get((datei, r[slug], r[name], ziel), 0) + 1
    assert not falsch, falsch


def test_der_paarungslauf_benennt_auch_alte_formate_um(tmp_path, monkeypatch):
    """Labs benennt einen Slug fuer alle Turniere um, nicht nur fuer das laufende Format."""
    for meta in ("TEF-ALT", "TEF-NEU"):
        z = {k: "" for k in paar.FELDER}
        z.update(tournament_id="1", deck_slug="fl", deck_archetype="Alt", gegner_deck_slug="fl", gegner_deck_archetype="Alt")
        paar.schreibe_datei(str(tmp_path / paar.dateiname(meta)), [z])
    monkeypatch.setattr(paar, "DATA", str(tmp_path))
    monkeypatch.setattr(paar, "lade_decknamen", lambda: {"fl": "Neu"})
    monkeypatch.setattr(paar, "lade_spielerzahl", dict)
    monkeypatch.setattr(paar, "turniere", lambda *a: [("1", "2026-12-04", "TEF-NEU")])
    monkeypatch.setattr(sys, "argv", ["labs_paarungen_scraper.py"])
    assert paar.main() == 0
    for meta in ("TEF-ALT", "TEF-NEU"):
        (z,) = paar.lade_datei(str(tmp_path / paar.dateiname(meta)))
        assert (z["deck_archetype"], z["gegner_deck_archetype"]) == ("Neu", "Neu"), meta


def test_der_kontinuitaetslauf_benennt_den_bestand_um_auch_ohne_neues_turnier():
    text = open(kont.__file__, encoding="utf-8").read()
    ohne = "\n".join(z for z in text.split("\n") if not z.lstrip().startswith("#"))
    fertig = ohne.index("Nothing to do")
    assert ohne.rfind("namen_angleichen(bestand, archetype_map)", 0, fertig) > ohne.rfind("if not target:", 0, fertig)
    ende = ohne.rindex("write_output(endstand, out_path)")
    assert "namen_angleichen(endstand, archetype_map)" in ohne[ohne.index("endstand = alle_zeilen()"):ende]
