"""Regelsatz-Korrekturen (M-D, Hausi 04.12.2026) — ausgefuehrt, nicht gelesen.

Die Grunddaten fuehren die Balance-Aenderungen vom 02.12.2026 noch nicht.
`regelsatz_anwenden` legt sie nach jedem Bau darueber; eine Korrektur, die
die Quelle inzwischen selbst traegt, wird gemeldet (nicht still stehen gelassen).
"""
import importlib.util
import os

ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), "..", "..", ".."))


def _bau():
    spec = importlib.util.spec_from_file_location(
        "bcr_md", os.path.join(ROOT, "scripts", "build_champions_resources.py"))
    m = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(m)
    return m


KORR = {
    "_meta": {"regelsatz": "M-D"},
    "attacken": {"Rock Slide": {"accuracy": 95, "de_effect": "20 %"}},
    "faehigkeiten": {
        "Commander": {"neu": True, "de_effect": "je 2 Stufen"},
        "Storm Drain": {"neu": True},
        "Nur Text": {"de_effect": "x"},
    },
}


def test_korrigiert_legt_an_und_meldet_erledigte():
    m = _bau()
    entries = [
        {"cat": "move", "en": "Rock Slide", "accuracy": 90, "de_effect": "30 %"},
    ]
    texte = {"Storm Drain": {"de": "Sturmsog", "de_effect": "zieht Wasser an", "en_effect": "draws water"}}
    geaendert, angelegt, schon = m.regelsatz_anwenden(entries, KORR, texte)
    nach = {(e["cat"], e["en"]): e for e in entries}
    assert nach[("move", "Rock Slide")]["accuracy"] == 95
    assert nach[("move", "Rock Slide")]["regelsatz_korrektur"] == "M-D"
    assert sorted(angelegt) == ["Commander", "Storm Drain"]
    assert nach[("ability", "Storm Drain")]["de"] == "Sturmsog"
    assert nach[("ability", "Commander")]["de_effect"] == "je 2 Stufen"   # Korrektur schlaegt Vorlage
    assert ("ability", "Nur Text") not in nach                            # ohne `neu` nichts erfinden
    assert schon == []
    # Zweiter Lauf auf dem korrigierten Stand: Quelle traegt es schon -> gemeldet.
    _, _, schon2 = m.regelsatz_anwenden(
        [{"cat": "move", "en": "Rock Slide", "accuracy": 95, "de_effect": "20 %"}], KORR, texte)
    assert schon2 == ["Rock Slide"]
