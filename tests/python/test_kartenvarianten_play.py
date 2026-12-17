"""FE-98 (16.12.2026): der Play!-Stempel zaehlt, wenn es den Druck belegt
GIBT (bildgeprueft ODER Cardmarket-Produkt mit passendem Namen) — nicht erst,
wenn unser Stempelbild nachgemessen ist."""
import importlib.util
from pathlib import Path

WURZEL = Path(__file__).resolve().parents[2]
spec = importlib.util.spec_from_file_location("bkv", WURZEL / "scripts" / "build_kartenvarianten.py")
B = importlib.util.module_from_spec(spec)
spec.loader.exec_module(B)


def _setup():
    B.NAMEN.clear()
    B.NAMEN.update({"SFA-2": "Galvantula", "PLF-5": "Rusted Shield"})


def test_ohne_bildpruefung_aber_mit_produkt_und_passendem_namen_zaehlt():
    _setup()
    assert B.prizepack_belegt("SFA-2", {"idProduct": "842654", "name_en": "Galvantula"})


def test_falscher_name_zaehlt_nicht():
    _setup()
    assert not B.prizepack_belegt("PLF-5", {"idProduct": "1", "name_en": "Night Stretcher"})


def test_ohne_produkt_zaehlt_nur_mit_bildpruefung():
    _setup()
    assert not B.prizepack_belegt("SFA-2", {"name_en": "Galvantula"})
    assert B.prizepack_belegt("SFA-2", {"name_en": "Galvantula", "geprueft": True})


def test_benannter_falscher_schluessel_zaehlt_nie():
    _setup()
    assert not B.prizepack_belegt("SFA-2", {"idProduct": "1", "name_en": "Galvantula", "geprueft": True,
                                            "schluessel": "FALSCH: zeigt auf andere Karte"})


# FE-102 (16.12.2026): Reverse mit eigenem Produkt, Cardmarket fuehrt den Preis nur im Holo-Feld
_IDX = {
    805398: {"trend": 0.06, "trend-holo": 0.08},
    806422: {"trend": 0.58, "trend-holo": 0.4},
    806423: {"trend": 0, "trend-holo": 2.62},
}


def test_eigenes_reverse_produkt_ohne_trend_nimmt_trend_holo():
    v = {"type": "reverse", "foil": "masterball", "thirdParty": {"cardmarket": 806423}}
    assert B.preis_fuer(v, 805398, _IDX) == 2.62


def test_eigenes_reverse_produkt_mit_trend_bleibt_bei_trend():
    v = {"type": "reverse", "foil": "pokeball", "thirdParty": {"cardmarket": 806422}}
    assert B.preis_fuer(v, 805398, _IDX) == 0.58


def test_normal_ohne_trend_bleibt_ohne_preis():
    v = {"type": "normal", "thirdParty": {"cardmarket": 806423}}
    assert B.preis_fuer(v, 806423, _IDX) is None


# FE-105 (17.12.2026): TCGdex-„player-rewards-program“ ist derselbe Play!-Stempel
def test_prize_pack_ersetzt_die_tcgdex_play_zeilen(tmp_path, monkeypatch):
    import json as _json
    datei = tmp_path / "pp.json"
    datei.write_text(_json.dumps({"TEF-24": {"geprueft": True, "idProduct": "842684", "name_en": "Rabsca"}}), encoding="utf-8")
    monkeypatch.setattr(B, "PRIZEPACK", datei)
    je_set = {"TEF": {"24": [["normal", 0.06], ["reverse", 0.12],
                             ["holo-cosmos-stempel-player-rewards-program", None],
                             ["normal-stempel-player-rewards-program", None],
                             ["holo-stempel-1st-place-player-rewards-program", None]]}}
    n = B.prizepack_dazu(je_set, {"TEF-24": "Uncommon"}, {842684: {"trend": 0.04}})
    assert n == 1
    assert [z[0] for z in je_set["TEF"]["24"]] == ["normal", "reverse", "holo-stempel-1st-place-player-rewards-program", "stempel-play-pokemon"]
    assert je_set["TEF"]["24"][-1][1] == 0.04


def test_ohne_prize_pack_bleiben_die_tcgdex_play_zeilen(tmp_path, monkeypatch):
    import json as _json
    datei = tmp_path / "pp.json"
    datei.write_text(_json.dumps({}), encoding="utf-8")
    monkeypatch.setattr(B, "PRIZEPACK", datei)
    je_set = {"TEF": {"24": [["normal", 0.06], ["normal-stempel-player-rewards-program", None]]}}
    B.prizepack_dazu(je_set, {"TEF-24": "Uncommon"}, {})
    assert [z[0] for z in je_set["TEF"]["24"]] == ["normal", "normal-stempel-player-rewards-program"]


# FE-106 (17.12.2026): Halloween-Stempel (Trick or Trade)
def _tot(tmp_path, monkeypatch, karten):
    import json as _json
    datei = tmp_path / "tot.json"
    datei.write_text(_json.dumps({"jahre": {"2024": {"cardmarket_expansion": 5796, "karten": karten}}}), encoding="utf-8")
    monkeypatch.setattr(B, "TRICK_OR_TRADE", datei)


def test_halloween_zeile_mit_preis_bei_eindeutigem_produkt(tmp_path, monkeypatch):
    _tot(tmp_path, monkeypatch, [["PAF", "18", "Pikachu"]])
    je_set = {"PAF": {"18": [["normal", 0.1]]}}
    produkte = [{"idProduct": 1, "name": "Pikachu [Thunder Jolt]", "idExpansion": 5796},
                {"idProduct": 2, "name": "Pikachu [Other]", "idExpansion": 5405}]
    n = B.halloween_dazu(je_set, {"PAF-18": "Common"}, {1: {"trend": 0.5}, 2: {"trend": 9.0}}, produkte)
    assert n == 1
    assert je_set["PAF"]["18"][-1] == ["stempel-trick-or-trade-2024", 0.5]


def test_halloween_zwei_produkte_gleichen_namens_kein_preis(tmp_path, monkeypatch):
    _tot(tmp_path, monkeypatch, [["TWM", "24", "Teal Mask Ogerpon"]])
    je_set = {"TWM": {"24": [["holo", 0.11]]}}
    produkte = [{"idProduct": 785645, "name": "Teal Mask Ogerpon [Mountain Stroll | Ogre Comeback]", "idExpansion": 5796},
                {"idProduct": 785647, "name": "Teal Mask Ogerpon [Mountain Stroll | Ogre Comeback]", "idExpansion": 5796}]
    B.halloween_dazu(je_set, {"TWM-24": "Rare"}, {785645: {"trend": 1.5}, 785647: {"trend": 0.07}}, produkte)
    assert je_set["TWM"]["24"][-1] == ["stempel-trick-or-trade-2024", None]


def test_halloween_nur_fuer_karten_unserer_datenbank(tmp_path, monkeypatch):
    _tot(tmp_path, monkeypatch, [["XXX", "1", "Gibtsnicht"]])
    je_set = {}
    assert B.halloween_dazu(je_set, {}, {}, []) == 0
    assert je_set == {}


def test_die_liste_steht_vollstaendig_in_unserer_datenbank():
    import json as _json
    daten = _json.loads(B.TRICK_OR_TRADE.read_text(encoding="utf-8"))
    db = _json.loads((B.WURZEL / "data" / "all_cards_database.json").read_text(encoding="utf-8"))["cards"]
    paare = {(c["set"], str(c["number"]).lstrip("0") or "0"): c.get("name_en") for c in db}
    alle = [k for j in daten["jahre"].values() for k in j["karten"]]
    assert len(alle) >= 90
    for s, nr, name in alle:
        assert paare.get((s, nr)) == name, (s, nr, name)
