"""SC-73 (26.12.2026): die Pokemon-GO-Liste aus drei Quellen.

Keine Quelle allein ist aktuell (04.12.2026: PokeWiki 903, pogoapi 937,
LeekDuck 906, vereint 948). Gehalten wird: jede darf fuer sich ausfallen,
Angekuendigtes zaehlt nicht, und was einmal belegt war, geht nie verloren.
"""
import importlib.util
import json
import os

import pytest

W = os.path.join(os.path.dirname(__file__), "..", "..", "..")
_s = importlib.util.spec_from_file_location("go_liste", os.path.join(W, "scripts", "scrape_pokemon_go_liste.py"))
go = importlib.util.module_from_spec(_s)
_s.loader.exec_module(go)

HEUTE = "2026-12-26"


def _holen(pogo=range(1, 901), leek=range(1, 851), wiki=True):
    def holen(url):
        if url == go.URL:
            if not wiki:
                raise OSError("403")
            return "wiki"
        if url == go.POGOAPI_URL:
            return json.dumps({str(n): {"id": n, "name": "x"} for n in pogo})
        return json.dumps([{"dex": n, "released_date": "2024/01/01", "aa_fn": ""} for n in leek]
                          + [{"dex": 990, "released_date": "2027/02/13", "aa_fn": ""},
                             {"dex": 26, "released_date": "2020/01/01", "aa_fn": "pm26.fALOLA"}])
    return holen


@pytest.fixture(autouse=True)
def wiki(monkeypatch):
    monkeypatch.setattr(go, "zerlege", lambda html: (set(range(1, 821)) | {1001}, {"galar": {77}}, ""))


def test_vereinigt_und_laesst_angekuendigtes_weg():
    d = go.baue(_holen(), HEUTE)
    assert d["basis"] == list(range(1, 901)) + [1001]
    assert 990 not in d["basis"], "ein Shiny-Termin in der Zukunft belegt nichts"
    assert d["regional"] == {"alola": [26], "galar": [77]}
    assert d["_meta"]["ausgefallen"] == {} and d["_meta"]["grundformen"] == 901


def test_eine_quelle_darf_ausfallen_und_wird_genannt():
    d = go.baue(_holen(wiki=False), HEUTE)
    assert len(d["basis"]) == 900 and "403" in d["_meta"]["ausgefallen"]["pokewiki"]


def test_was_belegt_war_bleibt():
    d = go.baue(_holen(wiki=False), HEUTE, {"basis": [1001, 5], "regional": {"hisui": [58]}})
    assert 1001 in d["basis"] and d["regional"]["hisui"] == [58]


def test_eine_quelle_mit_unmoeglich_vielen_neuen_arten_zaehlt_nicht():
    alt = {"basis": list(range(1, 821)), "regional": {}}
    d = go.baue(_holen(pogo=range(1, 3001)), HEUTE, alt)
    assert max(d["basis"]) <= 1001 and "nicht glaubhaft" in d["_meta"]["ausgefallen"]["pogoapi"]
    assert "pogoapi" not in go.baue(_holen(pogo=range(1, 900)), HEUTE, alt)["_meta"]["ausgefallen"]


def test_ohne_jede_quelle_bleibt_die_datei_stehen(monkeypatch, tmp_path):
    aus = tmp_path / "go.json"
    aus.write_text('{"basis": [1]}')
    monkeypatch.setattr(go, "AUS", str(aus))
    monkeypatch.setattr(go, "_hole", lambda url: (_ for _ in ()).throw(OSError("weg")))
    monkeypatch.setattr(go.baue, "__defaults__", (go._hole, None, None))
    assert go.main() == 1
    assert aus.read_text() == '{"basis": [1]}'


def test_der_lauf_gibt_den_bestand_mit(monkeypatch, tmp_path):
    aus = tmp_path / "go.json"
    aus.write_text(json.dumps({"basis": [1010], "regional": {}}))
    monkeypatch.setattr(go, "AUS", str(aus))
    monkeypatch.setattr(go.baue, "__defaults__", (_holen(), HEUTE, None))
    assert go.main() == 0
    assert 1010 in json.loads(aus.read_text())["basis"]
