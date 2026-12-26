"""TS-01: neue internationale Karten kommen ohne neuen Showdown-Build an (scripts/showdown_neue_karten.py)."""
import importlib.util
import json
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
spec = importlib.util.spec_from_file_location("showdown_neue_karten", ROOT / "scripts" / "showdown_neue_karten.py")
M = importlib.util.module_from_spec(spec)
spec.loader.exec_module(M)

SETS = [
    {"id": "swsh12pt5", "ptcgoCode": "CRZ", "releaseDate": "2023/01/20"},
    {"id": "svp", "ptcgoCode": "PR-SV", "releaseDate": "2023/01/01"},
    {"id": "zz9c", "ptcgoCode": "ZZ9", "releaseDate": "2027/02/06"},
    {"id": "zz9", "ptcgoCode": "ZZ9", "releaseDate": "2027/02/06"},
]
TEXT = "Draw 2 cards."


def roh(nr, name, attacke, text):
    return {"number": nr, "name": name, "supertype": "Pokémon", "subtypes": ["Basic"], "hp": "70", "types": ["Fire"],
            "attacks": [{"name": attacke, "cost": ["Fire"], "damage": "20", "text": text}],
            "weaknesses": [{"type": "Water", "value": "×2"}], "retreatCost": ["Colorless"]}


STAMM = {("AAA", "1"): {"id": "aaa-alt-1", "name": "Alt", "setCode": "AAA", "number": "1", "cardType": "pokemon", "hp": 70,
                         "energyType": "fire", "attacks": [{"name": "Zug", "cost": "R", "damage": 20, "effect": TEXT}]}}
KARTEN = {"svp": [], "zz9": [roh("1", "Neu", "Zug", TEXT), roh("2", "Neu", "Zug", "Discard a card.")], "zz9c": [roh("1", "Klassik", "Hieb", "")]}


def erzeuge(stamm=STAMM, db=None):
    return M.neue_karten(SETS, KARTEN.__getitem__, db or {}, stamm)


def test_ein_neues_set_kommt_ohne_handliste():
    neu, luecken = erzeuge()
    assert sorted(neu) == [("ZZ9", "1"), ("ZZ9", "2"), ("ZZ9-CC", "1")] and not luecken
    k = neu[("ZZ9", "1")]
    assert (k["hp"], k["energyType"], k["weakness"], k["retreatCost"]) == (70, "fire", "water", "*")


def test_automatisch_nur_bei_gleichem_text():
    neu, _ = erzeuge()
    assert "manual" not in neu[("ZZ9", "1")]["attacks"][0]
    assert neu[("ZZ9", "2")]["attacks"][0]["manual"] is True


def test_was_der_stamm_kennt_fehlt_hier():
    neu, _ = erzeuge({**STAMM, ("ZZ9", "1"): {**STAMM[("AAA", "1")], "setCode": "ZZ9"}})
    assert ("ZZ9", "1") not in neu and ("ZZ9", "2") in neu


def test_promo_nur_ueber_die_druckgruppe():
    db = {("MEP", "7"): {"name_en": "Alt", "name_de": "", "image_url": "b.png", "international_prints": "MEP-7,AAA-1"},
          ("MEP", "8"): {"name_en": "Alt", "name_de": "", "image_url": "b.png", "international_prints": "MEP-8"}}
    neu, luecken = erzeuge(db=db)
    assert neu[("MEP", "7")]["reprintOf"] == "aaa-alt-1" and ("MEP", "8") not in neu
    assert any(l.startswith("MEP 8 ") for l in luecken)


def test_eine_fehlende_kartendatei_wird_benannt():
    def karten(pid):
        if pid == "zz9":
            raise OSError("404")
        return KARTEN[pid]
    neu, luecken = M.neue_karten(SETS, karten, {}, STAMM)
    assert ("ZZ9", "1") not in neu and any("zz9 nicht gelesen" in l for l in luecken)


def test_ein_legales_set_ohne_kartendaten_wird_genannt():
    db = {("NEU", str(n)): {"name_en": "X"} for n in range(1, 9)}
    db[("ALT", "1")] = {"name_en": "Y"}
    _, luecken = M.neue_karten(SETS, KARTEN.__getitem__, db, STAMM, legal={"NEU"})
    assert [l for l in luecken if l.startswith("NEU: 8 Drucke")] and not [l for l in luecken if l.startswith("ALT")]


def test_die_datei_hat_jeden_druck_einmal():
    d = json.loads(M.ZIEL.read_text(encoding="utf-8"))
    ids = [k["id"] for k in d["karten"]]
    assert len(ids) == len(set(ids)) == d["_meta"]["anzahl"]


def test_der_wochenlauf_erzeugt_die_datei_ohne_zu_blockieren():
    t = (ROOT / ".github" / "workflows" / "weekly-full-update.yml").read_text(encoding="utf-8")
    t = "\n".join(z for z in t.split("\n") if not z.lstrip().startswith("#"))
    i = t.find("python3 scripts/showdown_neue_karten.py")
    assert i > 0
    schritt = t[t.rfind("- name:", 0, i):t.find("- name:", i)]
    assert "set +e" in schritt and schritt.rstrip().endswith("exit 0")
    assert "git checkout -- data/showdown_neue_karten.json" in schritt[schritt.find("showdown_neue_karten.py"):]


def test_die_attacke_einer_trainerkarte_geht_nicht_verloren():
    c = {"number": "9", "name": "Testkappe", "supertype": "Trainer", "subtypes": ["Pokémon Tool"], "rules": ["The Pokémon this card is attached to can use the attack on this card."],
         "attacks": [{"name": "Delta Gift", "cost": ["Colorless"], "damage": "30", "text": "Draw a card."}]}
    assert M.aus_ptcg(c, "ZZ9", {})["effect"].endswith("[*] Delta Gift 30: Draw a card.")
    c["rules"] = ["[*] Delta Gift 30: Draw a card."]
    assert M.aus_ptcg(c, "ZZ9", {})["effect"].count("Delta Gift") == 1
    assert M.aus_ptcg({**c, "attacks": [], "rules": ["Heal 30."]}, "ZZ9", {})["effect"] == "Heal 30."
