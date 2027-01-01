"""DA-112/DA-113: Preis und Cardmarket-Link gehoeren zu genau der Karte und der Fassung.

Anlass 01.01.2027: Pikachu 30C 24 stand mit 22,90 EUR da, TCGdex nannte Shining Celebi.
Die Regeln laufen auf gesetzten Daten; der Bestand wird auf die Regel geprueft, nie auf Preise."""
import copy
import importlib.util
import json
import sys
from pathlib import Path

WURZEL = Path(__file__).resolve().parents[2]
sys.path.insert(0, str(WURZEL / "scripts"))
sys.path.insert(0, str(WURZEL / "backend" / "scrapers"))
sys.path.insert(0, str(WURZEL / "backend" / "core"))
import cm_produkte as C  # noqa: E402

spec = importlib.util.spec_from_file_location("bkv_cm", WURZEL / "scripts" / "build_kartenvarianten.py")
B = importlib.util.module_from_spec(spec)
spec.loader.exec_module(B)


def _prod(i, name, exp=1):
    return {"idProduct": i, "name": name, "idExpansion": exp, "idMetacard": i}


def _p():
    produkte = [_prod(1, "Pikachu [Gnaw | Thunder Jolt]"), _prod(2, "Pikachu [Gnaw]"), _prod(3, "Shining Celebi [Miracle Leaf]"),
                _prod(4, "Mew [Psyshot]"), _prod(5, "Mew [Psyshot]"), _prod(6, "Pikachu [Gnaw]", 2)]
    karten = {"AAA-1": {"name": "Pikachu", "text": "C Gnaw 10"}, "AAA-2": {"name": "Pikachu", "text": "C Gnaw 10 || L Thunder Jolt 30"},
              "AAA-3": {"name": "Shining Celebi", "text": "G Miracle Leaf 20"}, "AAA-4": {"name": "Mew", "text": "P Psyshot 20"}}
    return C.Produkte(produkte, karten, {"AAA-3": 3}, {"AAA": 1})


def test_ein_fremdes_produkt_gehoert_nicht_zur_karte():
    p = _p()
    assert p.gehoert(3, "AAA-3")
    assert not p.gehoert(3, "AAA-1")
    assert not p.gehoert(99, "AAA-1")


def test_die_attacken_entscheiden_unter_gleichen_namen():
    p = _p()
    assert p.grundprodukt("AAA-1") == (2, None)
    assert p.grundprodukt("AAA-2") == (1, None)
    assert p.grundprodukt("AAA-2", 2)[0] == 1     # genanntes Produkt mit weniger Treffern gilt nicht


def test_zwei_gleiche_produkte_geben_keins_und_einen_grund():
    pid, warum = _p().grundprodukt("AAA-4")
    assert pid is None and "mehrere" in warum


def test_bereinigen_wirft_fremde_nummern_und_ergaenzt():
    karten = {"AAA-1": [{"type": "normal", "thirdParty": {"cardmarket": 3}}, {"type": "reverse"},
                        {"type": "holo", "stamp": ["staff"]}]}
    stand = B.bereinigen(karten, _p())
    assert stand == {"falsch": 1, "ergaenzt": 2}
    assert [(v.get("thirdParty") or {}).get("cardmarket") for v in karten["AAA-1"]] == [2, 2, None]


def test_paar_kleinere_nummer_ist_normal():
    assert B.paar_nach_art([9, 4]) == {"normal": 4, "foil": 9}
    assert B.paar_nach_art([4]) == {} and B.paar_nach_art([4, 5, 6]) == {}


def test_reverse_nimmt_den_reverse_preis_des_geteilten_produkts():
    idx = {7: {"trend": 1.0, "trend-holo": 3.0}, 8: {"trend": 5.0}}
    rev = {"type": "reverse", "thirdParty": {"cardmarket": 7}}
    assert B.preis_fuer(rev, {8, 7}, idx) == 3.0      # geteilt mit der zweiten Fassung
    assert B.preis_fuer(rev, {8}, idx) == 1.0         # eigenes Produkt


def test_jede_fassung_nennt_ihr_produkt():
    je = {"AAA": {"1": [["normal", 1.0], ["reverse", 2.0, {"x": 1}], ["holo", None]]}}
    B.produkte_anhaengen(je, {"AAA-1": {"normal": 2, "reverse": 2}})
    assert je["AAA"]["1"] == [["normal", 1.0, {"cm": 2}], ["reverse", 2.0, {"x": 1, "cm": 2}], ["holo", None]]


def test_mapper_ebene_berichtigt_nur_mit_attacke(tmp_path):
    import cardmarket_id_mapper as M
    singles = [_prod(1, "Pikachu [Volt Tackle]"), _prod(2, "Pikachu [Fighting Lightning]"), _prod(3, "Eevee [Bite]")]
    # die Erweiterung ergibt sich aus der Zuordnung selbst
    cards = [{"set": "AAA", "number": "1", "name_en": "Pikachu", "card_text": "L Volt Tackle 90"},
             {"set": "AAA", "number": "3", "name_en": "Eevee", "card_text": "C Something Else 10"}]
    zeilen = [{"set": "AAA", "number": "1", "cardmarket_product_id": 2, "match_method": "unique", "base_name": "Pikachu"},
              {"set": "AAA", "number": "3", "cardmarket_product_id": 3, "match_method": "unique", "base_name": "Eevee"}]
    neu = copy.deepcopy(zeilen)
    assert M.apply_card_text(neu, singles, cards, str(tmp_path)) == (1, 0)
    assert (neu[0]["cardmarket_product_id"], neu[0]["match_method"]) == (1, "card-text")
    assert neu[1] == zeilen[1]                     # kein besseres Produkt: bleibt
    (tmp_path / "cardmarket_mapping_manual.csv").write_text("set,number,cardmarket_product_id\nBBB,9,1\n", encoding="utf-8")
    neu = copy.deepcopy(zeilen)
    assert M.apply_card_text(neu, singles, cards, str(tmp_path)) == (0, 0)   # Produkt ist woanders gepinnt


def test_bestand_zeigt_nicht_auf_fremde_karten():
    """Regel: das Produkt jeder Fassung traegt den Namen der Karte und, wo beide Seiten
    Attacken nennen, mindestens eine gemeinsame. Ein Rest mit anderem Wortlaut ist erlaubt."""
    p = C.laden(B.nummer)
    alle = falsch = 0
    beispiele = []
    for f in sorted((WURZEL / "data" / "kartenvarianten").glob("*.json")):
        if f.name.startswith("_"):
            continue
        for nr, zeilen in json.loads(f.read_text(encoding="utf-8")).items():
            kid = f"{f.stem}-{nr}"
            for z in zeilen:
                cm = z[2].get("cm") if len(z) > 2 and isinstance(z[2], dict) else None
                if not cm or cm not in p.nach_id or kid not in p.karten:
                    continue
                alle += 1
                if not p.name_passt(cm, kid) or p.attacke_passt(cm, kid) is False:
                    falsch += 1
                    beispiele.append((kid, z[0], cm, p.nach_id[cm]["name"]))
    assert alle > 10000, alle
    assert falsch / alle < 0.004, (falsch, alle, beispiele[:10])


def test_ein_produkt_steht_hoechstens_bei_wenigen_zwillingen_an_zwei_nummern():
    """Unabhaengig vom Erzeuger gezaehlt: JU 24 trug das Produkt von JU 8, beide Haelften einer Legendary dasselbe."""
    je = {}
    for f in (WURZEL / "data" / "kartenvarianten").glob("[!_]*.json"):
        for nr, zeilen in json.loads(f.read_text(encoding="utf-8")).items():
            for z in zeilen:
                if len(z) > 2 and z[2].get("cm"):
                    je.setdefault(z[2]["cm"], set()).add(f"{f.stem}-{nr}")
    mehrfach = {k: sorted(v) for k, v in je.items() if len(v) > 1}
    assert len(je) > 10000
    assert len(mehrfach) / len(je) < 0.004, (len(mehrfach), list(mehrfach.items())[:10])


def test_haelften_einer_legendary_bekommen_nicht_dasselbe_produkt():
    produkte = [_prod(1, "Ho-Oh LEGEND [Top]"), _prod(2, "Ho-Oh LEGEND [Sacred Rainbow | Bright Wing | Bottom]")]
    karten = {f"HS-{n}": {"name": "Ho-Oh LEGEND", "text": "[Ability] Sacred Rainbow"} for n in (111, 112)}
    p = C.Produkte(produkte, karten, {"HS-111": 1, "HS-112": 2}, {"HS": 1}, sicher={"HS-111", "HS-112"})
    assert [p.grundprodukt(k, 1)[0] for k in karten] == [1, 2]


def test_handpin_gilt_immer_auch_bei_anderem_namen():
    p = C.Produkte([_prod(1, "Legendary Lava Tube [Left]"), _prod(2, "Legendary Pyroduct")], {"DLR-94": {"name": "Legendary Pyroduct", "text": ""}},
                   {"DLR-94": 1}, {"DLR": 1}, pins={"DLR-94"})
    assert p.gehoert(1, "DLR-94") and p.grundprodukt("DLR-94", 2) == (1, None)
    import csv
    bestand = C.laden(B.nummer)
    with (WURZEL / "data" / "cardmarket_mapping_manual.csv").open(encoding="utf-8-sig") as f:
        pins = [(f"{r['set'].upper()}-{B.nummer(r['number'])}", int(r["cardmarket_product_id"])) for r in csv.DictReader(f) if r["cardmarket_product_id"].isdigit()]
    weg = [k for k, pid in pins if pid in bestand.nach_id and not bestand.gehoert(pid, k)]
    assert pins and not weg, weg


def test_schreibweisen_von_cardmarket():
    for a, b in (("Charizard Gold Star δ Delta Species", "Charizard Star"), ("Alakazam [4] Lv.X", "Alakazam E4 LV.X"), ("Blend Energy GFPD", "Blend Energy GRPD")):
        assert C.namensform(a) == C.namensform(b), (a, b)
    assert C.gemeinsame({"wildlance"}, {"wildlances"}) and not C.gemeinsame({"gnaw"}, {"thunderjolt"})


def test_nachdruck_bekommt_nicht_die_grundkarte():
    """SSP 50: TCGdex hatte Grundkarte und Horizons-Stempel vertauscht (14,34 statt 0,03)."""
    p = C.Produkte([_prod(1, "Quaxly [Pound]"), _prod(9, "Quaxly [Pound]")], {"SSP-50": {"name": "Quaxly", "text": "C Pound 10"}}, {"SSP-50": 1}, {"SSP": 1}, sicher={"SSP-50"})
    karten = {"SSP-50": [{"type": "normal", "thirdParty": {"cardmarket": 9}}, {"type": "reverse", "thirdParty": {"cardmarket": 9}},
                         {"type": "normal", "stamp": ["horizons"], "thirdParty": {"cardmarket": 1}}]}
    B.bereinigen(karten, p, {1: {"trend-holo": 0.06}, 9: {"trend-holo": 0}})
    assert [v["thirdParty"]["cardmarket"] for v in karten["SSP-50"]] == [1, 1, 9]


def test_jedes_set_kommt_aus_seiner_erweiterung():
    """Southern Islands stand auf „Tropical Island Jungle Set“, die Basis-Energien auf einer Sammel-Erweiterung:
    Name und Attacke passten, das Set nicht. Darum: fast alle Grundfassungen eines Sets aus EINER Erweiterung, und
    diese Erweiterung gehoert keinem anderen Set."""
    import collections
    p = C.laden(B.nummer)
    haupt, schlecht = {}, []
    for f in (WURZEL / "data" / "kartenvarianten").glob("[!_]*.json"):
        c = collections.Counter()
        for zeilen in json.loads(f.read_text(encoding="utf-8")).values():
            z = zeilen[0]
            cm = z[2].get("cm") if len(z) > 2 else None
            if cm in p.nach_id:
                c[p.nach_id[cm]["idExpansion"]] += 1
        if sum(c.values()) < 10:
            continue
        exp, n = c.most_common(1)[0]
        haupt[f.stem] = exp
        if n / sum(c.values()) < 0.9:
            schlecht.append((f.stem, c.most_common(3)))
    assert len(haupt) > 80
    assert not schlecht, schlecht
    doppelt = [(s, e) for s, e in haupt.items() if list(haupt.values()).count(e) > 1]
    assert not doppelt, doppelt


def test_mapper_folgt_der_geprueften_grundfassung(tmp_path):
    import cardmarket_id_mapper as M
    (tmp_path / "kartenvarianten").mkdir()
    (tmp_path / "kartenvarianten" / "AAA.json").write_text(json.dumps({"1": [["reverse", 1, {"cm": 9}], ["normal", 1, {"cm": 7}]], "2": [["normal", 1]]}), encoding="utf-8")
    zeilen = [{"set": "AAA", "number": n, "cardmarket_product_id": 5, "match_method": "unique", "base_name": "x"} for n in ("001", "2")]
    zeilen.append({**zeilen[0], "set": "BBB"})
    assert M.apply_fassungen(zeilen, str(tmp_path)) == 1
    assert [(z["cardmarket_product_id"], z["match_method"]) for z in zeilen] == [(7, "fassung"), (5, "unique"), (5, "unique")]
