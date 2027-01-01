"""28.12.2026: Unterserien (TG, GG, SV, CC), Promos und belegte Zusatz-Fassungen."""
import csv
import importlib.util
import json
import re
from pathlib import Path

WURZEL = Path(__file__).resolve().parents[2]
spec = importlib.util.spec_from_file_location("bkv_zusatz", WURZEL / "scripts" / "build_kartenvarianten.py")
B = importlib.util.module_from_spec(spec)
spec.loader.exec_module(B)
ORDNER = WURZEL / "data" / "kartenvarianten"
ZUSATZ = json.loads((WURZEL / "data" / "kartenvarianten_zusatz.json").read_text(encoding="utf-8"))["karten"]


def _zeilen(kid):
    s, n = kid.rsplit("-", 1)
    return json.loads((ORDNER / f"{s}.json").read_text(encoding="utf-8")).get(n)


def test_kuerzel_und_nummer_der_unterserien():
    assert B.set_kuerzel("CRZ:GG", "Crown Zenith Galarian Gallery") == "CRZ"
    assert B.set_kuerzel("PAL", "Paldea Evolved") == "PAL"
    assert B.set_kuerzel(None, "SWSH Black Star Promos") == "SP"
    assert B.set_kuerzel(None, "Irgendwas") is None
    assert [B.nummer(x) for x in ("TG03", "GG39", "SV001", "SWSH250", "060", "18a", "0")] == ["TG3", "GG39", "SV1", "250", "60", "18A", "0"]


def test_unterserien_haben_daten_und_nie_einen_reverse():
    with (WURZEL / "data" / "all_cards_database.csv").open(encoding="utf-8-sig") as f:
        karten = [(r["set"], r["number"]) for r in csv.DictReader(f)
                  if r["set"] in ("CRZ", "BRS", "ASR", "LOR", "SIT", "SHF") and re.match(r"(TG|GG|SV)\d", r["number"])]
    assert len(karten) >= 300
    ohne = [k for k in karten if not _zeilen("-".join(k))]
    assert not ohne, ohne[:10]
    mit = [k for k in karten if any(z[0] == "reverse" for z in _zeilen("-".join(k)))]
    assert not mit, mit[:10]


def test_jede_zusatzfassung_steht_in_den_daten_und_hat_einen_beleg():
    for kid, dazu in ZUSATZ.items():
        for schluessel, _meta, belege in dazu:
            assert belege, kid
            assert any(z[0] == schluessel for z in _zeilen(kid)), (kid, schluessel)


def test_zusatz_kommt_nicht_doppelt_und_preis_nur_bei_einem_freien_produkt():
    je = {"PAL": {"60": [["holo", 0.1]], "21": [["holo", 0.1], ["normal", 9.0]]}}
    unsere = {"PAL-60": "Rare", "PAL-21": "Rare"}
    produkte = [{"idProduct": i, "idExpansion": 1, "idMetacard": 7} for i in (1, 2)]
    zusatz = {k: [["normal", {"herkunft": "Build & Battle Box"}, ["x"]]] for k in ("PAL-60", "PAL-21")}
    cm = {"PAL-60": {"holo": 1}}
    assert B.zusatz_dazu(je, unsere, {2: {"trend": 0.15}}, cm, zusatz, produkte) == 1
    assert je["PAL"]["60"][1] == ["normal", 0.15, {"herkunft": "Build & Battle Box"}]
    assert len(je["PAL"]["21"]) == 2
    je = {"PAL": {"60": [["holo", 0.1]]}}
    B.zusatz_dazu(je, unsere, {2: {"trend": 0.15}, 3: {"trend": 5}}, {"PAL-60": {"holo": 1}}, zusatz, produkte + [{"idProduct": 3, "idExpansion": 1, "idMetacard": 7}])
    assert je["PAL"]["60"][1][1] is None
