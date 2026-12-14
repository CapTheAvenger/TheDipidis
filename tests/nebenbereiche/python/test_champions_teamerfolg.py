"""FE-87 (Hausi 14.12.2026): Champions-Teams nach Erfolg aus Pikalytics.

Geprüft wird gegen einen ECHTEN Ausschnitt der Quelle
(fixtures/pikalytics_team_usage_ausschnitt.json, gelesen 14.12.2026).
"""
import json
import os
import subprocess
import sys

import pytest

ROOT = os.path.dirname(os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__)))))
sys.path.insert(0, os.path.join(ROOT, "scripts"))
import scrape_champions_teamerfolg as te  # noqa: E402

FIXTURE = os.path.join(os.path.dirname(__file__), "fixtures", "pikalytics_team_usage_ausschnitt.json")


def _quelle():
    with open(FIXTURE, encoding="utf-8") as f:
        return json.load(f)


def _pokedex():
    with open(os.path.join(ROOT, "data", "champions_pokedex.json"), encoding="utf-8") as f:
        return json.load(f)


def _code(code, namen, steine=()):
    return {"code": code, "schluessel": te.team_schluessel(namen, steine),
            "arten": sorted(te.art_schluessel(n) for n in namen), "quelle": "Test", "name": "", "paste": ""}


CHARIZARD = ["Regidrago", "Whimsicott", "Gholdengo", "Rillaboom", "Sneasler", "Charizard"]


def test_art_schluessel_ohne_mega_mit_formen():
    assert te.art_schluessel("Charizard-Mega-Y") == "charizard"
    assert te.art_schluessel("Mega Froslass") == "froslass"
    assert te.art_schluessel("Floette-Eternal") == "floetteeternal"
    assert te.art_schluessel("Indeedee-F") == "indeedeef"
    assert te.art_schluessel("Indeedee-F") != te.art_schluessel("Indeedee")


def test_wilson_bestraft_kleine_stichproben():
    # 84 % aus wenigen Spielen (Video, 10:35) liegt UNTER 66 % aus vielen
    assert te.wilson_unten(5, 6) < te.wilson_unten(82, 124)
    assert te.wilson_unten(0, 0) == 0.0
    assert te.wilson_unten(465, 969) == pytest.approx(44.86, abs=0.01)


def test_auswertung_echter_ausschnitt():
    aus = te.auswerten(_quelle(), [_code("2RDN9HPJVG", CHARIZARD, ["Charizardite Y"])], _pokedex(), [], "2026-12-14")
    z = {x["schluessel"]: x for x in aus["zusammenstellungen"]}
    char = z[te.team_schluessel(CHARIZARD, ["Charizardite Y"])]
    assert char["einsaetze"] == 193 and char["siege"] == 465 and char["niederlagen"] == 504
    assert char["siegquote"] == 47.99
    # Spielstil: Tailwind über die Attacke, Sonne über Glurakit Y → Mega-Fähigkeit Dürre
    assert char["spielstil"] == ["tailwind", "sonne"]
    assert char["beste_platzierung"]["spieler"] == "ZerkomVGC" and char["beste_platzierung"]["platz"] == 1
    assert [c["code"] for c in char["codes"]] == ["2RDN9HPJVG"]
    regirock = [x for x in aus["zusammenstellungen"] if "regirock" in x["schluessel"]][0]
    assert regirock["spielstil"] == []
    assert regirock["codes"] == []
    assert aus["_meta"]["mit_code"] == 1


def test_sonne_nur_ueber_den_mega_stein():
    q = _quelle()
    char = q["groups"][0]
    char["pokemon"][5]["item"] = "Charizardite X"
    aus = te.auswerten(q, [], _pokedex(), [], "2026-12-14")
    assert "sonne" not in aus["zusammenstellungen"][0]["spielstil"]


def test_vierer_kerne_und_codes_im_kern():
    code = _code("XYZ", ["Basculegion", "Floette-Eternal", "Incineroar", "Raichu", "Garchomp", "Kingambit"])
    aus = te.auswerten(_quelle(), [code], _pokedex(), [], "2026-12-14")
    kern = [k for k in aus["kerne4"] if k["arten"] == ["basculegion", "floetteeternal", "incineroar", "raichu"]][0]
    assert kern["einsaetze"] == 32 and kern["siege"] == 100
    assert [c["code"] for c in kern["codes"]] == ["XYZ"]
    # kein Kern unter der Mindestzahl
    assert all(k["einsaetze"] >= te.MIN_EINSAETZE_RANG for k in aus["kerne4"])


def test_verlauf_rollt_und_ersetzt_den_tag():
    alt = [{"datum": f"2026-11-{d:02d}", "anteil": {"charizard": 1.0}} for d in range(1, 30)]
    alt.append({"datum": "2026-12-14", "anteil": {"charizard": 0.0}})
    aus = te.auswerten(_quelle(), [], _pokedex(), alt, "2026-12-14")
    v = aus["verlauf"]
    assert len(v) == te.VERLAUF_TAGE
    assert v[-1]["datum"] == "2026-12-14" and v[-1]["anteil"]["charizard"] > 0
    assert sum(1 for x in v if x["datum"] == "2026-12-14") == 1


def test_fail_soft_bestand_bleibt(tmp_path):
    aus = tmp_path / "te.json"
    aus.write_text('{"_meta": {"bestand": true}}', encoding="utf-8")
    kaputt = tmp_path / "kaputt.json"
    kaputt.write_text('{"nichts": 1}', encoding="utf-8")
    r = subprocess.run([sys.executable, os.path.join(ROOT, "scripts", "scrape_champions_teamerfolg.py"),
                        "--eingabe", str(kaputt), "--aus", str(aus)], capture_output=True, text=True)
    assert r.returncode == 3, "Fail-soft muss sich in der Bilanz als FAIL zeigen"
    assert "::warning::" in r.stdout
    assert json.loads(aus.read_text(encoding="utf-8")) == {"_meta": {"bestand": True}}


def test_lauf_schreibt_aus_der_eingabe(tmp_path):
    aus = tmp_path / "te.json"
    r = subprocess.run([sys.executable, os.path.join(ROOT, "scripts", "scrape_champions_teamerfolg.py"),
                        "--eingabe", FIXTURE, "--aus", str(aus), "--heute", "2026-12-14"],
                       capture_output=True, text=True)
    assert r.returncode == 0, r.stderr
    d = json.loads(aus.read_text(encoding="utf-8"))
    assert d["_meta"]["teams_gesamt"] == 5654
    assert d["_meta"]["min_einsaetze_rang"] == 10
    assert len(d["zusammenstellungen"]) == 2


def test_main_liest_codes_mit_mega_steinen(tmp_path, monkeypatch):
    """main() muss die Steine an codes_lesen geben — sonst hängt kein Code
    an einer Mega-Zusammenstellung (gefunden 14.12.2026: 0 statt 1)."""
    replika = tmp_path / "replika.json"
    replika.write_text(json.dumps({"teams": [{"replica_code": "TESTCODE", "pokemon": [
        {"name": n, "item": ("Charizardite Y" if n == "Charizard" else "Leftovers")} for n in CHARIZARD]}]}),
        encoding="utf-8")
    monkeypatch.setattr(te, "REPLIKA_DATEIEN", [("Test", str(replika))])
    aus = tmp_path / "te.json"
    assert te.main(["--eingabe", FIXTURE, "--aus", str(aus), "--heute", "2026-12-14"]) == 0
    d = json.loads(aus.read_text(encoding="utf-8"))
    char = [z for z in d["zusammenstellungen"] if "charizard" in z["schluessel"]][0]
    assert [c["code"] for c in char["codes"]] == ["TESTCODE"]


def test_kleine_zusammenstellung_bildet_keinen_kern():
    import copy
    q = _quelle()
    klein = copy.deepcopy(q["groups"][1])
    klein["uses"], klein["wins"], klein["losses"] = 3, 9, 1
    for p, neu in zip(klein["pokemon"], ["Gengar", "Politoed", "Swampert", "Scrafty", "Vivillon", "Rillaboom"]):
        p["name"] = p["display_name"] = neu
    q["groups"].append(klein)
    aus = te.auswerten(q, [], _pokedex(), [], "2026-12-14")
    assert not [k for k in aus["kerne4"] if "gengar" in k["arten"]]
    # gespeichert wird sie trotzdem (ab 3 Einsätzen, für „Beliebtheit“)
    assert [z for z in aus["zusammenstellungen"] if "gengar" in z["schluessel"]]


def test_mega_x_und_y_bleiben_getrennt_und_der_code_haengt_nur_am_richtigen():
    import copy
    q = _quelle()
    x = copy.deepcopy(q["groups"][0])
    x["key"] = "charizardmegax|gholdengo|regidrago|rillaboom|sneasler|whimsicott"
    x["pokemon"][5].update(name="Charizard-Mega-X", display_name="Charizard-Mega-X", item="Charizardite X")
    x["uses"], x["wins"], x["losses"] = 12, 30, 20
    q["groups"].append(x)
    aus = te.auswerten(q, [_code("NURY", CHARIZARD, ["Charizardite Y"])], _pokedex(), [], "2026-12-14")
    chars = [z for z in aus["zusammenstellungen"] if "charizard" in z["schluessel"]]
    assert len(chars) == 2
    mit = {z["schluessel"]: [c["code"] for c in z["codes"]] for z in chars}
    assert mit[te.team_schluessel(CHARIZARD, ["Charizardite Y"])] == ["NURY"]
    assert mit[te.team_schluessel(CHARIZARD, ["Charizardite X"])] == []
    assert aus["_meta"]["mit_code"] == 1


def test_gleicher_schluessel_wird_zusammengezaehlt():
    import copy
    q = _quelle()
    doppelt = copy.deepcopy(q["groups"][1])
    doppelt["key"] = "anders-geschrieben"
    doppelt["uses"], doppelt["wins"], doppelt["losses"] = 4, 10, 2
    q["groups"].append(doppelt)
    aus = te.auswerten(q, [], _pokedex(), [], "2026-12-14")
    rr = [z for z in aus["zusammenstellungen"] if "regirock" in z["schluessel"]]
    assert len(rr) == 1
    assert rr[0]["einsaetze"] == 36 and rr[0]["siege"] == 110 and rr[0]["niederlagen"] == 66


def test_labmaus_messung_bricht_nie_ab(capsys):
    # unerreichbare Adresse: die Messung meldet, wirft aber nicht
    assert te.labmaus_messen("http://127.0.0.1:9/nichts") is False
    assert "LabMaus nicht erreichbar" in capsys.readouterr().out


def test_mit_eingabe_wird_labmaus_nicht_gemessen(tmp_path, monkeypatch):
    aufrufe = []
    monkeypatch.setattr(te, "labmaus_messen", lambda *a, **k: aufrufe.append(1))
    te.main(["--eingabe", FIXTURE, "--aus", str(tmp_path / "te.json"), "--heute", "2026-12-14"])
    assert aufrufe == []
