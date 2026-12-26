"""FE-139 (Hausi 23.12.2026): scripts/build_jp_vorbereitung.py — berechne() an gestellten Listen."""
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
sys.path.insert(0, str(ROOT / "scripts"))
import build_jp_vorbereitung as b  # noqa: E402


def z(turnier, deck, gesamt, name, set_, nr, typ, n, kopien=1):
    return {"tournament_id": turnier, "period": "", "archetype": deck, "total_decks_in_archetype": str(gesamt),
            "card_name": name, "set_code": set_, "set_number": nr, "type": typ, "deck_inclusion_count": str(n),
            "total_count": str(n * kopien), "image_url": "scan"}


JETZT = [
    z("1", "Neu", 100, "Neuling ex", "MX", "1", "Basic", 90, 3), z("1", "Neu", 100, "Partner", "AAA", "5", "Basic", 80),
    z("1", "Neu", 100, "Helfer", "BBB", "7", "Supporter", 50),
    z("1", "Alt", 200, "Turm", "CCC", "9", "Stadium", 30), z("1", "Alt", 200, "Helfer", "ZZZ", "1", "Supporter", 50),
    z("1", "Alt", 200, "Partner", "DDD", "6", "Basic", 150),
]
VORHER = [
    z("0", "Alt", 400, "Turm", "CCC", "9", "Stadium", 200), z("0", "Alt", 400, "Helfer", "BBB", "7", "Supporter", 40),
    z("0", "Alt", 400, "Partner", "AAA", "5", "Basic", 4), z("0", "Alt", 400, "Partner", "DDD", "6", "Basic", 390),
]
MARKEN = {("AAA", "5"): "H", ("CCC", "9"): "H", ("CCC", "90"): "J"}
DRUCKE = {("CCC", "9"): [("CCC", "9"), ("CCC", "90")]}


def lauf(jetzt=JETZT, vorher=VORHER):
    return b.berechne(jetzt, vorher, "MX", MARKEN, DRUCKE, {("MX", "1"): "englisch"})


def test_neue_karten_mit_anteil_an_allen_listen_kopien_und_englischem_bild():
    e = lauf()
    assert e["listen"] == 300 and e["listen_vorher"] == 400
    assert e["neu"] == [{"name": "Neuling ex", "set": "MX", "nummer": "1", "bild": "englisch", "anteil": 30.0, "kopien": 3.0, "deck": "Neu"}]


def test_passend_nur_was_in_den_neuen_decks_steckt_pokemon_nie_ueber_den_namen():
    e = lauf()
    assert ("Partner", "AAA", "5") in [(k["name"], k["set"], k["nummer"]) for k in e["passend"]]
    assert "DDD" not in [k["set"] for k in e["passend"]], "gleicher Name, andere Karte"


def test_geht_im_april_nur_ohne_spaeteren_nachdruck():
    e = lauf()
    assert next(k for k in e["passend"] if k["set"] == "AAA").get("geht") is True
    turm = next(k for k in e["bewegt"] if k["name"] == "Turm")
    assert "geht" not in turm and turm["anteil"] == 10.0 and turm["vorher"] == 50.0


def test_trainer_zaehlen_ueber_alle_drucke_und_duenne_listen_sagen_nichts():
    e = lauf()
    helfer = next(k for k in e["passend"] + e["bewegt"] if k["name"] == "Helfer")
    assert helfer["anteil"] == round(100 * 100 / 300, 1) and helfer["vorher"] == 10.0
    assert lauf([z("1", "Neu", 50, "Neuling ex", "MX", "1", "Basic", 40)]) is None


def test_schwellen_kaum_gestiegen_ist_nicht_passend_und_ein_randfall_macht_kein_neues_deck():
    # Partner steht vorher schon in 60 % der Listen: 60 -> 61 ist kein Grund, ihn zu empfehlen
    vorher = VORHER + [z("0", "Alt", 400, "Dauer", "EEE", "1", "Item", 240)]
    jetzt = JETZT + [z("1", "Neu", 100, "Dauer", "EEE", "1", "Item", 95), z("1", "Alt", 200, "Dauer", "EEE", "1", "Item", 88)]
    assert "Dauer" not in [k["name"] for k in lauf(jetzt, vorher)["passend"]]
    # „Alt“ spielt die neue Karte in 2 % der Listen: seine Karten gehoeren nicht zu den neuen Decks
    rand = JETZT + [z("1", "Alt", 200, "Neuling ex", "MX", "1", "Basic", 4), z("1", "Alt", 200, "Altling", "FFF", "2", "Basic", 190)]
    assert "Altling" not in [k["name"] for k in lauf(rand)["passend"]]
