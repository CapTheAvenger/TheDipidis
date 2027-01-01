"""FE-147 (Hausi 28.12.2026): japanische Decknamen -> Name bei uns, ueber den Inhalt der Listen."""
import json
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
sys.path.insert(0, str(ROOT / "scripts"))
import build_jp_vorbereitung as b  # noqa: E402


def z(deck, listen, karten, turnier="1"):
    return [{"tournament_id": turnier, "archetype": deck, "total_decks_in_archetype": str(listen), "card_name": k,
             "set_code": s, "set_number": k, "type": "Item" if k in ("Ball", "Rest") else "Basic", "deck_inclusion_count": str(n)} for k, s, n in karten]


INTL = (z("Kiste", 100, [("Kang", "A", 100), ("Oger", "A", 90), ("Ball", "A", 100)])
        + z("Zwilling", 50, [("Kang", "A", 50), ("Oger", "A", 45), ("Ball", "A", 50), ("Dudu", "A", 20)])
        + z("Fremd", 60, [("Rest", "A", 60), ("Ball", "A", 60)]))


def test_gleicher_inhalt_anderer_name_wird_umbenannt():
    jp = z("Kang Oger", 20, [("Kang", "A", 20), ("Oger", "A", 18), ("Ball", "A", 20)])
    e = b.decknamen(jp, INTL, "MX")
    assert e["Kang Oger"]["name"] == "Kiste" and e["Kang Oger"]["aehnlich"] >= b.NAMEN_SCHWELLE


def test_ohne_deckung_und_bei_wenigen_listen_bleibt_der_japanische_name():
    neu = z("Neues Deck", 40, [("Ganz neu", "A", 40), ("Ball", "A", 40)])
    duenn = z("Kang Oger", b.NAMEN_MIN_JP - 1, [("Kang", "A", b.NAMEN_MIN_JP - 1), ("Oger", "A", b.NAMEN_MIN_JP - 1), ("Ball", "A", b.NAMEN_MIN_JP - 1)])
    assert b.decknamen(neu + duenn, INTL, "MX") == {}


def test_heisst_das_deck_bei_uns_genauso_bleibt_es_dabei():
    # Inhalt liegt naeher an „Kiste“, der Name ist aber auch bei uns vergeben
    jp = z("Zwilling", 20, [("Kang", "A", 20), ("Oger", "A", 18), ("Ball", "A", 20)])
    assert "Zwilling" not in b.decknamen(jp, INTL, "MX")


def test_das_neue_japan_set_zaehlt_nicht_gegen_die_aehnlichkeit():
    karten = [("Kang", "A", 20), ("Oger", "A", 18), ("Ball", "A", 20)] + [(f"Neu {i}", "MX", 20) for i in range(3)]
    karten = [(k, s, 9 if s == "MX" else n) for k, s, n in karten]  # unter der Haelfte, also kein Deck vom neuen Set
    jp = z("Kang Oger", 20, karten)
    assert b.decknamen(jp, INTL, "MX")["Kang Oger"]["name"] == "Kiste"
    viele = z("Kang Oger", 20, karten + [(f"Rand {i}", "MX", 9) for i in range(4)])
    assert b.decknamen(viele, INTL, "MX")["Kang Oger"]["aehnlich"] > 0.99
    assert b.decknamen(viele, INTL, "anderes Set") == {}, "Gegenprobe: mitgezaehlt reicht es nicht"


def test_ein_deck_vom_neuen_set_behaelt_seinen_namen():
    jp = z("Kang Neu", 20, [("Kang", "A", 20), ("Oger", "A", 18), ("Ball", "A", 20), ("Neu", "MX", 15)])
    assert b.decknamen(jp, INTL, "MX") == {}


def test_ist_das_set_bei_uns_erschienen_zaehlt_es_mit():
    karten = [("Neu ex", "MX", 20), ("Kang", "A", 20), ("Ball", "A", 20)]
    jp = z("Neu Kang", 20, karten + [("Alt ex", "MX", 5), ("Drei ex", "MX", 5)])
    unser = lambda *ex: INTL + z("Neubau", 40, [("Neu ex", "B", 40), ("Kang", "A", 40), ("Ball", "A", 40)] + [(e, "B", 5) for e in ex])  # noqa: E731
    assert b.decknamen(jp, unser("Alt ex"), "MX")["Neu Kang"]["name"] == "Neubau"
    assert b.decknamen(jp, unser(), "MX") == {}, "ein einzelner Name belegt das Erscheinen nicht"


def test_der_ganze_inhalt_entscheidet_nicht_das_namensgebende_pokemon():
    # DA-109, Hausi 29.12.2026: Mega Lucario Solrock ist bei uns Lucario Hariyama, obwohl Hariyama dort nur in 46 % steht
    intl = (z("Lucario Hariyama", 100, [("Mega Lucario ex", "A", 100), ("Hariyama", "A", 60), ("Ball", "A", 100), ("Rest", "A", 100)])
            + z("Mega Lucario", 50, [("Mega Lucario ex", "A", 50), ("Ball", "A", 50), ("Rest", "A", 20)]))
    solrock = z("Lucario Solrock", 20, [("Mega Lucario ex", "A", 20), ("Hariyama", "A", 9), ("Ball", "A", 20), ("Rest", "A", 20)])
    dudu = z("Lucario Dudu", 20, [("Mega Lucario ex", "A", 20), ("Ball", "A", 20), ("Rest", "A", 9)])
    e = b.decknamen(solrock + dudu, intl, "MX")
    assert e["Lucario Solrock"]["name"] == "Lucario Hariyama" and e["Lucario Dudu"]["name"] == "Mega Lucario"


def test_fuenf_listen_reichen():
    # Meowth Ogerpon hatte am 30.12.2026 fuenf Listen und zaehlt im Post zu Basic Box
    jp = z("Kang Oger", 5, [("Kang", "A", 5), ("Oger", "A", 4), ("Ball", "A", 5)])
    assert b.decknamen(jp, INTL, "MX")["Kang Oger"]["name"] == "Kiste"


def test_seitenname_ersetzt_den_kuerzeren_listennamen():
    jp = z("Kang Oger", 20, [("Kang", "A", 20), ("Oger", "A", 18), ("Ball", "A", 20)])
    assert b.decknamen(jp, INTL, "MX", {"Kiste": "Grosse Kiste"})["Kang Oger"]["name"] == "Grosse Kiste"
    assert b.decknamen(jp, [], "MX") == {}


def test_ausgelieferte_datei_haelt_die_schwelle_und_nennt_nur_bekannte_decks():
    d = json.loads((ROOT / "data" / "jp_decknamen.json").read_text(encoding="utf-8"))
    for jp, e in d["namen"].items():
        assert e["aehnlich"] >= d["_meta"]["schwelle"], jp
        assert e["name"] and e["name"] != jp


def test_gleichnamige_decks_zaehlen_mit_ausser_sie_leben_vom_neuen_set():
    # DA-109: „Lucario Hariyama“ heisst in der Kartendatei „Mega Lucario Hariyama“; „Kiste“ lebt hier vom neuen Set
    namen = {"Kang Oger": {"name": "Kiste"}, "Solrock Lucario": {"name": "Lucario Hariyama"}}
    jp = z("Mega Lucario Hariyama", 10, [("Mega Lucario ex", "A", 10)]) + z("Kiste", 10, [("Neu", "MX", 9)]) + z("Kang Oger", 9, [("Kang", "A", 9)])
    alle = {"Lucario Hariyama", "Kiste", "Kang Oger", "Fremd"}
    assert b.gleichnamige(alle, jp, [], "MX", namen) == ["Lucario Hariyama"]
    assert b.gleichnamige(alle, jp, [], "anderes Set", namen) == ["Kiste", "Lucario Hariyama"], "Gegenprobe: ohne neues Set zaehlt es mit"


def test_gleichnamige_nach_erscheinen_des_sets_bei_uns():
    # Abnahme 01.01.2027: sonst bliebe ein Deck vom neuen Set auch nach dessen Erscheinen allein stehen
    namen = {"Kang Oger": {"name": "Kiste"}}
    jp = z("Kiste", 10, [("Neu ex", "MX", 9)]) + z("Kang Oger", 9, [("Kang", "A", 9)])
    alle = {"Kiste", "Kang Oger"}
    assert b.gleichnamige(alle, jp, z("X", 9, [("Alt ex", "A", 9)]), "MX", namen) == []
    assert b.gleichnamige(alle, jp, z("X", 9, [("Neu ex", "MI", 9)]), "MX", namen) == ["Kiste"]


def test_ausgelieferte_gleichnamige_sind_nicht_zugleich_umbenannt():
    d = json.loads((ROOT / "data" / "jp_decknamen.json").read_text(encoding="utf-8"))
    assert not set(d["gleichnamig"]) & set(d["namen"])
