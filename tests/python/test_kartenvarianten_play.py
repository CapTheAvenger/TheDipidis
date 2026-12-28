"""FE-98 (16.12.2026): der Play!-Stempel zaehlt, wenn es den Druck belegt
GIBT (bildgeprueft ODER Cardmarket-Produkt mit passendem Namen) — nicht erst,
wenn unser Stempelbild nachgemessen ist."""
import importlib.util
import json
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


# FE-107 (17.12.2026): alle Play!-Fassungen bleiben; unsere Serien-Zeile ersetzt nur die passende
def _pp(tmp_path, monkeypatch, eintrag, folie=None):
    import json as _json
    datei = tmp_path / "pp.json"
    datei.write_text(_json.dumps(eintrag), encoding="utf-8")
    monkeypatch.setattr(B, "PRIZEPACK", datei)
    f = tmp_path / "folie.json"
    f.write_text(_json.dumps(folie or {}), encoding="utf-8")
    monkeypatch.setattr(B, "PRIZEPACK_FOLIE", f)


def _tef24():
    return {"TEF": {"24": [["normal", 0.06], ["reverse", 0.12],
                           ["holo-cosmos-stempel-player-rewards-program", None],
                           ["normal-stempel-player-rewards-program", None],
                           ["holo-stempel-1st-place-player-rewards-program", None]]}}


def test_serie_mit_folie_ersetzt_genau_die_passende_fassung(tmp_path, monkeypatch):
    _pp(tmp_path, monkeypatch, {"TEF-24": {"geprueft": True, "idProduct": "842684", "name_en": "Rabsca", "series": "7"}},
        {"7": {"TEF-24": "foil"}})
    je_set = _tef24()
    B.prizepack_dazu(je_set, {"TEF-24": "Uncommon"}, {842684: {"trend": 0.04}})
    assert je_set["TEF"]["24"][2] == ["stempel-play-pokemon", 0.04, {"serie": "7", "folie": "holo-cosmos"}]
    assert [z[0] for z in je_set["TEF"]["24"]][3:] == ["normal-stempel-player-rewards-program", "holo-stempel-1st-place-player-rewards-program"]


def test_unklare_folie_laesst_alle_fassungen_und_haengt_die_serie_an(tmp_path, monkeypatch):
    _pp(tmp_path, monkeypatch, {"TEF-24": {"geprueft": True, "idProduct": "842684", "name_en": "Rabsca", "series": "7"}},
        {"7": {"TEF-24": "beide"}})
    je_set = _tef24()
    B.prizepack_dazu(je_set, {"TEF-24": "Uncommon"}, {842684: {"trend": 0.04}})
    keys = [z[0] for z in je_set["TEF"]["24"]]
    assert "holo-cosmos-stempel-player-rewards-program" in keys and "normal-stempel-player-rewards-program" in keys
    assert je_set["TEF"]["24"][-1] == ["stempel-play-pokemon", 0.04, {"serie": "7"}]


def test_gleiches_cardmarket_produkt_entscheidet_vor_der_liste(tmp_path, monkeypatch):
    _pp(tmp_path, monkeypatch, {"ASC-39": {"geprueft": True, "idProduct": "111", "name_en": "Psyduck", "series": "9"}},
        {"9": {"ASC-39": "beide"}})
    je_set = {"ASC": {"39": [["normal", 0.08], ["normal-stempel-player-rewards-program", 0.47],
                             ["holo-cosmos-stempel-player-rewards-program", 2.28]]}}
    B.prizepack_dazu(je_set, {"ASC-39": "Common"}, {111: {"trend": 0.47}},
                     {"ASC-39": {"normal-stempel-player-rewards-program": 111, "holo-cosmos-stempel-player-rewards-program": 222}})
    assert je_set["ASC"]["39"][1] == ["stempel-play-pokemon", 0.47, {"serie": "9", "folie": "normal"}]
    assert je_set["ASC"]["39"][2][0] == "holo-cosmos-stempel-player-rewards-program"


def test_ohne_prize_pack_bleiben_die_tcgdex_play_zeilen(tmp_path, monkeypatch):
    _pp(tmp_path, monkeypatch, {})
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


# FE-113 (Hausi 18.12.2026, Skarabaks TEF 24): jede Play!-Stempel-Fassung nennt
# ihre Serien aus data/prizepack_serien.json (Bulbapedia, Serie 1–9).
_PPS = {5849: 5, 6214: 7}
_PRODUKTE = [
    {"idProduct": 760654, "idMetacard": 430090, "idExpansion": 5589},
    {"idProduct": 782260, "idMetacard": 430090, "idExpansion": 5849},
    {"idProduct": 842684, "idMetacard": 430090, "idExpansion": 6214},
]


def _tef24_fe113():
    return {"TEF": {"24": [["normal", 0.06], ["reverse", 0.14],
                           ["stempel-play-pokemon", 0.04, {"serie": "7", "folie": "holo-cosmos"}],
                           ["normal-stempel-player-rewards-program", None]]}}


def test_serien_jede_fassung_bekommt_ihre_serie_und_preis():
    je_set = _tef24_fe113()
    B.serien_dazu(je_set, {782260: {"trend": 0.02}}, {"TEF-24": {"normal": 760654}},
                  serien={"TEF-24": {"5": ["normal"], "7": ["foil"]}}, produkte=_PRODUKTE, pps=_PPS)
    z = {r[0]: r for r in je_set["TEF"]["24"]}
    assert z["stempel-play-pokemon"][2]["serie"] == "7"
    assert z["normal-stempel-player-rewards-program"][2]["serie"] == "5"
    assert z["normal-stempel-player-rewards-program"][1] == 0.02
    assert [r[0] for r in je_set["TEF"]["24"]] == ["normal", "reverse", "stempel-play-pokemon",
                                                     "normal-stempel-player-rewards-program"]


def test_serien_mehrere_serien_derselben_art_werden_zusammen_genannt():
    je_set = _tef24_fe113()
    B.serien_dazu(je_set, {}, {}, serien={"TEF-24": {"5": ["normal"], "7": ["foil"], "9": ["foil", "normal"]}},
                  produkte=[], pps=_PPS)
    z = {r[0]: r for r in je_set["TEF"]["24"]}
    assert z["stempel-play-pokemon"][2]["serie"] == "7, 9"
    assert z["normal-stempel-player-rewards-program"][2]["serie"] == "5, 9"


def test_serien_fehlende_fassung_wird_als_eigene_zeile_ergaenzt():
    je_set = {"ASR": {"108": [["normal", 0.12], ["reverse", 0.17]]}}
    B.serien_dazu(je_set, {}, {}, serien={"ASR-108": {"3": ["normal"], "4": ["foil"]}}, produkte=[], pps={})
    z = {r[0]: r for r in je_set["ASR"]["108"]}
    assert z["normal-stempel-player-rewards-program"][2]["serie"] == "3"
    # FE-115: nicht-holo Grunddruck -> die Prize-Pack-Folie ist Cosmos-Holo
    assert z["holo-cosmos-stempel-player-rewards-program"][2]["serie"] == "4"
    assert "holo-stempel-player-rewards-program" not in z


def test_serien_zwei_produkte_einer_serie_geben_keinen_preis():
    je_set = _tef24_fe113()
    produkte = _PRODUKTE + [{"idProduct": 999, "idMetacard": 430090, "idExpansion": 5849}]
    B.serien_dazu(je_set, {782260: {"trend": 0.02}, 999: {"trend": 5.0}}, {"TEF-24": {"normal": 760654}},
                  serien={"TEF-24": {"5": ["normal"]}}, produkte=produkte, pps=_PPS)
    z = {r[0]: r for r in je_set["TEF"]["24"]}
    assert z["normal-stempel-player-rewards-program"][1] is None


def test_serienliste_deckt_die_offizielle_liste_und_tef24_fe113():
    import json
    s = json.loads((WURZEL / "data" / "prizepack_serien.json").read_text(encoding="utf-8"))
    o = json.loads((WURZEL / "data" / "prizepack_official_images.json").read_text(encoding="utf-8"))
    assert len([k for k in s if not k.startswith("_")]) >= 600
    assert s["TEF-24"] == {"5": ["normal"], "7": ["foil"]}
    # offizielle Liste (Serie 7–9) ohne Basis-Energien muss in der Serienliste stehen
    fehlt = [k for k, v in o.items() if isinstance(v, dict) and v.get("series")
             and not k.upper().startswith(("SVE-", "MEE-")) and v["series"] not in s.get(k.upper(), {})]
    assert len(fehlt) <= 5, fehlt


# FE-115 (Hausi 18.12.2026, Knospi PRE 4 in der Hand: Prize Pack ist Cosmos-Holo)
def test_unsere_zeile_bekommt_die_folie_wenn_die_art_eindeutig_ist():
    je_set = {"PRE": {"4": [["normal", 0.08], ["reverse", 0.17], ["stempel-play-pokemon", 0.28, {"serie": "8"}]]}}
    B.serien_dazu(je_set, {}, {}, serien={"PRE-4": {"7": ["foil", "normal"], "8": ["foil"]}}, produkte=[], pps={})
    z = {r[0]: r for r in je_set["PRE"]["4"]}
    assert z["stempel-play-pokemon"][2] == {"serie": "7, 8", "folie": "holo-cosmos"}
    assert z["normal-stempel-player-rewards-program"][2]["serie"] == "7"
    assert len(je_set["PRE"]["4"]) == 4


def test_holo_grunddruck_bekommt_holo_nicht_cosmos():
    je_set = {"SSH": {"25": [["holo", None]]}}
    B.serien_dazu(je_set, {}, {}, serien={"SSH-25": {"1": ["foil"]}}, produkte=[], pps={})
    assert [r[0] for r in je_set["SSH"]["25"]] == ["holo", "holo-stempel-player-rewards-program"]


def test_unklare_art_markiert_unsere_zeile_und_legt_beide_arten_an():
    je_set = {"DRI": {"34": [["holo", 0.1], ["stempel-play-pokemon", 0.09, {"serie": "9"}]]}}
    B.serien_dazu(je_set, {}, {}, serien={"DRI-34": {"9": ["normal", "foil"]}}, produkte=[], pps={})
    z = {r[0]: r for r in je_set["DRI"]["34"]}
    assert z["stempel-play-pokemon"][2].get("unklar") is True
    assert "folie" not in z["stempel-play-pokemon"][2]
    assert z["normal-stempel-player-rewards-program"][2]["serie"] == "9"
    assert z["holo-stempel-player-rewards-program"][2]["serie"] == "9"


def test_karte_ohne_tcgdex_varianten_bekommt_grundfassung_und_stempel():
    je_set = {}
    B.serien_dazu(je_set, {}, {}, serien={"SSH-14": {"1": ["normal"]}}, produkte=[], pps={},
                  unsere={"SSH-14": "Holo Rare"})
    assert [r[0] for r in je_set["SSH"]["14"]] == ["holo", "reverse", "normal-stempel-player-rewards-program"]


def test_jede_prize_pack_fassung_hat_genau_eine_zeile_der_richtigen_art():
    import importlib.util as _u
    sp = _u.spec_from_file_location("pruefe_pp", WURZEL / "scripts" / "pruefe_prizepack_fassungen.py")
    m = _u.module_from_spec(sp)
    sp.loader.exec_module(m)
    n, b = m.pruefen()
    assert n >= 600
    for k in ("ohne_zeile", "doppelt", "serie_fehlt", "ohne_art", "karte_fehlt"):
        assert not b[k], (k, b[k][:10])


def test_herkunft_haengt_nur_an_der_genannten_fassung():
    """DA-91: der Wochenlauf baut die Dateien neu und darf die Beschriftung nicht verlieren."""
    je_set = {"DRI": {"20": [["holo", 0.07], ["normal", 3.65]], "21": [["normal", 0.03]]}}
    assert B.herkunft_dazu(je_set) == 1
    assert je_set["DRI"]["20"] == [["holo", 0.07], ["normal", 3.65, {"herkunft": "League Battle Deck"}]]
    assert je_set["DRI"]["21"] == [["normal", 0.03]]
    assert B.herkunft_dazu({}) == 0
    quelle = (WURZEL / "scripts" / "build_kartenvarianten.py").read_text(encoding="utf-8")
    assert "herkunft_dazu(je_set)" in quelle.split("def bauen(")[1].split("\ndef ")[0]


# DA-107 (28.12.2026): Prize Pack Serie 10 und Unterserien nur als Folie
def test_jede_cardmarket_serie_steht_in_der_serienliste():
    """Kennt Cardmarket eine Prize-Pack-Serie, muss die Serienliste sie auch fuehren."""
    import json
    s = json.loads((WURZEL / "data" / "prizepack_serien.json").read_text(encoding="utf-8"))
    drin = {int(n) for k, v in s.items() if not k.startswith("_") for n in v}
    assert len(drin) >= 10
    fehlt = sorted(set(B._pps_erweiterungen().values()) - drin)
    assert len(fehlt) <= 1, f"Prize-Pack-Serien ohne Karten in prizepack_serien.json: {fehlt}"


def test_serienliste_nennt_nur_karten_unserer_datenbank():
    import csv, json
    with (WURZEL / "data" / "all_cards_database.csv").open(encoding="utf-8") as f:
        da = {f"{r['set'].upper()}-{B.nummer(r['number'])}" for r in csv.DictReader(f)}
    s = json.loads((WURZEL / "data" / "prizepack_serien.json").read_text(encoding="utf-8"))
    assert not [k for k in s if not k.startswith("_") and k not in da]


def test_nur_folie_eine_grundfassung_ohne_reverse():
    je_set = {"LTR": {"RC1": [["normal", 1.94], ["reverse", 3.43]], "1": [["normal", 0.1], ["reverse", 0.2]],
                      "RC9": [["normal", 1.0], ["holo-stempel-x", 5.0]]}}
    unsere = {"LTR-RC1": "Common", "LTR-1": "Common", "LTR-RC9": "", "HIF-SV1": "Double Rare", "HIF-1": "Common"}
    B.nur_folie_dazu(je_set, unsere)
    assert je_set["LTR"]["RC1"] == [["holo", 1.94]]
    assert je_set["LTR"]["RC9"] == [["holo", 1.0], ["holo-stempel-x", 5.0]]
    assert je_set["LTR"]["1"] == [["normal", 0.1], ["reverse", 0.2]], "das Hauptset bleibt"
    assert je_set["HIF"] == {"SV1": [["holo", None]]}


def test_ausgelieferte_folien_unterserien_haben_nur_holo():
    """Festlegung 28.12.2026: Shiny Vault und Radiant Collection gibt es nur als Holo — geprueft an den gebauten Dateien."""
    gesehen = 0
    for datei in (WURZEL / "data" / "kartenvarianten").glob("[A-Z0-9]*.json"):
        for nr, zeilen in json.loads(datei.read_text(encoding="utf-8")).items():
            if B.NUR_FOLIE.search(f"{datei.stem}-{nr}"):
                gesehen += 1
                arten = [z[0] for z in zeilen]
                assert "holo" in arten and not {"normal", "reverse"} & set(arten), (datei.stem, nr, arten)
    assert gesehen > 100, "keine SV-/RC-Karten gefunden — die Pruefung liefe leer"
