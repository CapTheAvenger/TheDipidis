"""op.gg als zweite Quelle fuer die Champions-Itemliste (WZ-55, 04.12.2026).

Serebii fuehrte die Steine von Mega-Heatran, -Latias, -Latios und
-Tatsugiri nicht, obwohl sie in den Nutzungsdaten getragen wurden. op.gg
fuehrt sie. Ergaenzt wird nur, was eine zweite Quelle fuer die englische
Schreibweise hat (pokemonexperte.de-Namensliste) — sonst kaemen
Schreibvarianten ("scolipedite" neben "Scolipite") als zweiter Gegenstand.
"""

import importlib.util
import json
import os

HIER = os.path.dirname(os.path.abspath(__file__))
WURZEL = os.path.normpath(os.path.join(HIER, "..", "..", ".."))
SKRIPT = os.path.join(WURZEL, "scripts", "scrape_champions_items.py")
FIXTURE = os.path.join(WURZEL, "tests", "python", "fixtures", "opgg_items_tabelle.html")


def _modul():
    spec = importlib.util.spec_from_file_location("items", SKRIPT)
    m = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(m)
    return m


def test_der_parser_liest_slug_und_deutschen_namen():
    m = _modul()
    aus = m.parse_opgg(open(FIXTURE, encoding="utf-8").read())
    assert aus == {
        "absolite": "Absolnit", "heatranite": "Heatranit",
        "scolipedite": "Cerapendranit",
        "great-ball-guaranteed-ticket": "Superball-Garantieticket",
    }, aus


def test_ergaenzt_wird_nur_mit_belegter_schreibweise():
    m = _modul()
    opgg = m.parse_opgg(open(FIXTURE, encoding="utf-8").read())
    serebii = ["Absolite", "Scolipite"]
    namen_de = {"Absolite": "Absolnit", "Heatranite": "Heatranit",
                "Scolipite": "Cerapendrit"}
    neu = m.ergaenze_aus_opgg(serebii, opgg, namen_de)
    assert neu == [{"en": "Heatranite", "de": "Heatranit", "slug": "heatranite"}], neu


def test_die_ausgelieferte_liste_nennt_ihre_ergaenzungen():
    d = json.load(open(os.path.join(WURZEL, "data", "champions_available_items.json"),
                       encoding="utf-8"))
    mt = d["_meta"]
    assert mt["count"] == len(d["items"])
    norm = lambda s: "".join(c for c in s.lower() if c.isalnum())
    namen = {norm(x) for x in d["items"]}
    for z in mt.get("aus_zweitquelle") or []:
        assert norm(z["en"]) in namen, z
        assert z.get("de") and z.get("slug"), z
    assert len(namen) == len(d["items"]), "ein Gegenstand steht doppelt in der Liste"
