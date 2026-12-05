"""Paldea-Tauros: drei Varianten, drei Eintraege, drei Ladder-Datensaetze.

BEFUND (31.08.2026, letzter offener Punkt der Lueckeninventur):
`data/champions_usage.json` fuehrt drei Ladder-Datensaetze
(`paldean-tauros-combat-breed`, `-blaze-breed`, `-aqua-breed`), der
Roster von otterlyclueless dagegen nur einen Eintrag "Paldean Tauros" —
reiner Kampf-Typ, 75/110/105/30/70/100. Das IST die Gefechtvariante; sie
trug aber den Namen aller drei, und die beiden anderen fehlten ganz.
Ergebnis im Admin-Bereich: "Tauros (Paldea) — kein Nutzungsdatensatz",
weil kein Ladder-Slug auf den Sammelnamen passt.

Zwei unabhaengige Quellen, beide am 31.08.2026 geprueft:
  * pokebase.app Champions-Dex listet alle drei Formen mit den Typen
    Kampf / Kampf-Feuer / Kampf-Wasser und identischen Basiswerten.
  * data/pokemon_battle_data.json (Smogon) fuehrt Tauros-Paldea-Combat,
    -Blaze und -Aqua mit denselben Typen und denselben Basiswerten.
Deutsche Formnamen von pokewiki.de/Tauros: Gefechtvariante,
Flammenvariante, Flutenvariante.

Der englische Name traegt hier zugleich die Verknuepfung: normalisiert
ist "Paldean Tauros (Combat Breed)" genau "paldean-tauros-combat-breed".
Wer den Namen wieder zusammenfasst, reisst die Verknuepfung mit ab —
genau das haelt diese Datei fest.
"""
import json
import os
import re

import pytest

ROOT = os.path.dirname(os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__)))))
DATA = os.path.join(ROOT, "data")


def _lies(name):
    with open(os.path.join(DATA, name), encoding="utf-8") as f:
        return json.load(f)


@pytest.fixture(scope="module")
def dex():
    return _lies("champions_pokedex.json")


@pytest.fixture(scope="module")
def usage():
    return _lies("champions_usage.json")


def _norm(s):
    return re.sub(r"[^a-z0-9]", "", str(s).lower())


# DIE QUELLE HAT DIE SCHREIBWEISE GEDREHT (23.09.2026).
#
# Bis dahin stand hier je Variante der Ladder-Slug ausgeschrieben:
# "paldean-tauros-combat-breed". Am 23.09.2026 um 05:10 UTC hat
# championsbattledata alle sechzehn Regionalform-Schluessel umbenannt —
# aus "paldean-tauros-aqua-breed" wurde "tauros-paldea-aqua". Damit stand
# keiner der drei Slugs mehr in der Datei, und diese Pruefung hielt den
# Deploy an, obwohl nichts kaputt war.
#
# Kaputt war etwas anderes, und DAS hat sie mitgefunden: der Index in
# scripts/build_champions_pokedex.py nahm nur zweiteilige Slugs mit
# (Regionswort hinten). Bei "tauros-paldea-aqua" steht es in der Mitte —
# die drei Varianten kamen ohne Nutzungsdaten in den Kader.
#
# JETZT STEHT KEIN SLUG MEHR IM TESTCODE. Die VARIANTE bleibt (sie ist
# unsere Entscheidung, nicht die der Quelle), der Slug wird gegen die
# Datei gesucht — in beiden Schreibweisen.
VARIANTEN = {
    "Paldean Tauros (Combat Breed)": ("Tauros (Paldea, Gefechtvariante)",
                                      "Fighting", "", "combat"),
    "Paldean Tauros (Blaze Breed)": ("Tauros (Paldea, Flammenvariante)",
                                     "Fighting", "Fire", "blaze"),
    "Paldean Tauros (Aqua Breed)": ("Tauros (Paldea, Flutenvariante)",
                                    "Fighting", "Water", "aqua"),
}


def _ladder_slug(usage, variante):
    """Der Slug dieser Variante, wie die Datei ihn HEUTE schreibt.

    Beide bekannten Stile werden akzeptiert: Adjektiv vorn
    ("paldean-tauros-aqua-breed", bis 22.09.2026) und Form hinten
    ("tauros-paldea-aqua", seit 23.09.2026). Gefunden wird genau EINER —
    treffen mehrere, ist die Datei uneindeutig und das gehoert gemeldet.
    """
    treffer = sorted(
        s for s in (usage.get("pokemon") or {})
        if "tauros" in s and "paldea" in s and variante in s
    )
    assert len(treffer) == 1, (
        f"champions_usage.json fuehrt fuer die {variante}-Variante "
        f"{len(treffer)} Schluessel statt einen: {treffer}"
    )
    return treffer[0]


def test_alle_drei_varianten_stehen_im_pokedex(dex):
    da = {e["en"] for e in dex["entries"]}
    fehlen = sorted(set(VARIANTEN) - da)
    assert fehlen == [], f"Varianten fehlen im Pokedex: {fehlen}"


def test_der_sammelname_ist_verschwunden(dex):
    """"Paldean Tauros" ohne Variante meint drei verschiedene Pokemon."""
    da = {e["en"] for e in dex["entries"]}
    assert "Paldean Tauros" not in da, (
        "der Sammelname ist zurueck — er passt auf keinen Ladder-Slug "
        "und beschriftet drei Formen als eine")


@pytest.mark.parametrize("en", sorted(VARIANTEN))
def test_deutscher_name_und_typen(dex, en):
    de, t1, t2, _variante = VARIANTEN[en]
    e = next(x for x in dex["entries"] if x["en"] == en)
    assert e["de"] == de
    assert e["t1"] == t1
    assert e["t2"] == t2, f"{en}: Zweittyp {e['t2']!r} statt {t2!r}"
    assert e["form"] == "Regional"


@pytest.mark.parametrize("en", sorted(VARIANTEN))
def test_jede_variante_haengt_an_ihrem_eigenen_ladder_satz(dex, usage, en):
    _de, _t1, _t2, variante = VARIANTEN[en]
    slug = _ladder_slug(usage, variante)
    e = next(x for x in dex["entries"] if x["en"] == en)
    meta = e.get("meta") or {}
    assert meta, f"{en} hat keinen Nutzungsdatensatz — genau die Luecke von damals"
    assert meta.get("slug") == slug, (
        f"{en} zeigt {meta.get('slug')!r} statt {slug!r} — eine Variante "
        "traegt die Werte einer anderen")


@pytest.mark.parametrize("en", sorted(VARIANTEN))
def test_jede_variante_findet_ihren_eigenen_slug(usage, en):
    """DIE VERKNUEPFUNG HAENGT NICHT MEHR AM NAMEN (23.09.2026).

    Bis dahin stand hier `_norm(en) == _norm(slug)`: normalisiert war
    "Paldean Tauros (Combat Breed)" genau "paldean-tauros-combat-breed".
    Diese Gleichheit war die Verknuepfung — und sie ist mit der
    Umbenennung der Quelle weggefallen ("taurospaldeacombat").

    Geprueft wird deshalb, was jetzt wirklich traegt: jede der drei
    Varianten findet EINEN eigenen Schluessel in der Datei, und die drei
    sind verschieden. Faellt das, traegt eine Variante die Werte einer
    anderen — genau der Fehler vom 31.08.2026.
    """
    _de, _t1, _t2, variante = VARIANTEN[en]
    slug = _ladder_slug(usage, variante)
    andere = {
        v: _ladder_slug(usage, v)
        for _en, (_d, _a, _b, v) in VARIANTEN.items() if v != variante
    }
    assert slug not in andere.values(), (
        f"{en} und {[k for k, v in andere.items() if v == slug]} zeigen auf "
        f"denselben Schluessel {slug!r}")


def test_basiswerte_stimmen_mit_smogon_ueberein(dex):
    """Alle drei teilen sich die Basiswerte — abweichende Werte waeren ein
    stiller Datenfehler, den im Pokedex niemand sieht."""
    smogon = _lies("pokemon_battle_data.json")
    paare = [("Paldean Tauros (Combat Breed)", "Tauros-Paldea-Combat"),
             ("Paldean Tauros (Blaze Breed)", "Tauros-Paldea-Blaze"),
             ("Paldean Tauros (Aqua Breed)", "Tauros-Paldea-Aqua")]
    for en, key in paare:
        e = next(x for x in dex["entries"] if x["en"] == en)
        st = smogon[key]["baseStats"]
        for k in ("hp", "atk", "def", "spa", "spd", "spe"):
            assert e[k]["base"] == st[k], f"{en}.{k}: {e[k]['base']} statt {st[k]}"
        assert smogon[key]["types"][0] == e["t1"]
        assert (smogon[key]["types"][1] if len(smogon[key]["types"]) > 1 else "") == e["t2"]


def test_kein_pokedex_eintrag_ohne_nutzungsdatensatz(dex):
    """Der Grund, warum es diese Datei gibt: die Inventur stand auf 1.

    BENANNT STATT NULL (13.09.2026). Hier stand `ohne == []`. Am
    13.09.2026 hat der Replica-Lauf Vivillon aus den VGCPastes-Teams
    verloren — sein Nutzungsdatensatz kam von dort (meta.source =
    vgcpastes, n = 2), nicht von championsbattledata. Damit stand ein
    Eintrag ohne Datensatz da, und der Deploy der ganzen Seite hing an
    einer Luecke, die wir nicht schliessen koennen, ohne Werte zu
    erfinden.

    Null ist trotzdem das Ziel. Die Zusicherung verlangt deshalb nicht
    mehr "keine Luecke", sondern "keine UNBENANNTE Luecke": jeder
    Eintrag ohne Datensatz muss in data/datenluecken.json stehen und
    damit im Admin-Bereich sichtbar sein. Verschwindet er dort, faellt
    der Test wie bisher.
    """
    ohne = sorted(e["en"] for e in dex["entries"] if not e.get("meta"))
    inventar = _lies("datenluecken.json")
    benannt = sorted(
        l["id"].split("/", 1)[1]
        for l in inventar["luecken"] if l["klasse"] == "nutzungsdaten"
    )
    assert [n.lower().replace(" ", "-") for n in ohne] == benannt, (
        f"{len(ohne)} Eintraege ohne Nutzungsdatensatz: {ohne[:5]} — im "
        f"Inventar stehen {benannt[:5]}. Neu erzeugen mit "
        "'python3 scripts/datenluecken.py'."
    )
    # Und eine Obergrenze, damit die Liste nicht still wachsen kann.
    assert len(ohne) <= 3, (
        f"{len(ohne)} Eintraege ohne Nutzungsdatensatz ({ohne}) — das ist "
        "keine Einzelluecke mehr, sondern ein Ausfall der Nutzungsquelle"
    )


# ── Der Bauer selbst, nicht nur sein Ergebnis ──────────────────────
#
# Die Zusicherungen oben lesen die committete JSON. Sie bleiben gruen,
# wenn jemand die Logik im Bauer zurueckbaut — bis der naechste CI-Lauf
# die Datei neu erzeugt und der Deploy steht. Darum hier zusaetzlich die
# beiden Funktionen direkt.

def _bauer():
    import importlib.util
    pfad = os.path.join(ROOT, "scripts", "build_champions_pokedex.py")
    spec = importlib.util.spec_from_file_location("bauer_tauros", pfad)
    mod = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(mod)
    return mod


@pytest.mark.parametrize("key,en,de_label", [
    ("Tauros-Paldea-Blaze", "Paldean Tauros (Blaze Breed)", "Paldea, Flammenvariante"),
    ("Tauros-Paldea-Aqua", "Paldean Tauros (Aqua Breed)", "Paldea, Flutenvariante"),
])
def test_parse_smogon_kennt_region_plus_variante(key, en, de_label):
    mod = _bauer()
    en_ist, basis, label, art = mod.parse_smogon(key)
    assert en_ist == en
    assert basis == "Tauros"
    assert label == de_label
    assert art == "Regional", "eine Regionalform darf nicht als Grundform gelten"


def test_parse_smogon_laesst_andere_dreiteiler_in_ruhe():
    """Nur Region PLUS bekannte Variante darf in den neuen Zweig fallen.

    In data/pokemon_battle_data.json stehen weitere dreiteilige Namen
    (Totem- und Zen-Formen). Sie duerfen sich nicht veraendern.
    """
    mod = _bauer()
    for key in ("Raticate-Alola-Totem", "Marowak-Alola-Totem", "Darmanitan-Galar-Zen"):
        en, basis, label, art = mod.parse_smogon(key)
        rest = key.split("-", 1)[1]
        assert en == f"{key.split('-')[0]} ({rest})", f"{key} wurde umgedeutet: {en}"
        assert art == "Base"


def test_parse_smogon_bleibt_fuer_alle_smogon_schluessel_stabil():
    """Gegenprobe ueber den ganzen Schluesselraum: genau die drei
    Tauros-Schluessel duerfen sich gegenueber der alten Regel aendern."""
    mod = _bauer()
    smogon = _lies("pokemon_battle_data.json")

    def alt(nm):
        """Die Regel vor dem 31.08.2026 — ohne den Variantenzweig."""
        if nm.endswith("-Mega-X"):
            b = nm[:-7]; return (f"Mega {b} X", b, "Mega X", "Mega")
        if nm.endswith("-Mega-Y"):
            b = nm[:-7]; return (f"Mega {b} Y", b, "Mega Y", "Mega")
        if nm.endswith("-Mega"):
            b = nm[:-5]; return (f"Mega {b}", b, "Mega", "Mega")
        if "-" in nm and nm not in mod.HYPHEN_BASE:
            b, suf = nm.split("-", 1)
            if suf in mod.REGION_SUFFIX:
                pre, de, kind = mod.REGION_SUFFIX[suf]
                return (f"{pre} {b}", b, de, kind)
            return (f"{b} ({suf})", b, suf, "Base")
        return (nm, nm, "", "Base")

    anders = sorted(k for k in smogon if alt(k) != mod.parse_smogon(k))
    # Am 15.09.2026 sind die Geschlechtsformen dazugekommen. Bestellt:
    # "bei Salmagnis müssen wir einen unterschied zwischen männlich und
    # weiblich machen."
    #
    # Was sich fuer sie aendert, ist AUSDRUECKLICH NICHT der englische
    # Name: "Basculegion-F" heisst vorher wie nachher "Basculegion (F)",
    # und daran haengt die Verknuepfung zur Ranglistenzeile
    # ("basculegion-f"). Neu sind nur die deutsche Beschriftung
    # ("weiblich" statt "F") und die Formart ("Geschlecht" statt "Base").
    # Die Gegenprobe darunter haelt genau das fest.
    # DA-66 (05.12.2026): die drei Mega-Z-Schluessel aendern NUR die
    # Formart ("Mega" statt "Base") und die deutsche Beschriftung; der
    # englische Name "<Art> (Mega-Z)" bleibt — Gegenprobe unten.
    assert anders == ["Absol-Mega-Z", "Basculegion-F", "Garchomp-Mega-Z",
                      "Indeedee-F", "Lucario-Mega-Z", "Meowstic-F",
                      "Nidoran-F", "Nidoran-M", "Oinkologne-F",
                      "Tauros-Paldea-Aqua", "Tauros-Paldea-Blaze",
                      "Tauros-Paldea-Combat"], (
        f"unerwartete Aenderungen: {anders}")
    for k in ("Absol-Mega-Z", "Garchomp-Mega-Z", "Lucario-Mega-Z"):
        assert mod.parse_smogon(k)[0] == alt(k)[0], f"{k}: englischer Name geaendert"
        assert mod.parse_smogon(k)[3] == "Mega", f"{k}: Formart"


def test_geschlechtsformen_behalten_ihren_englischen_namen():
    """Der englische Name traegt die Verknuepfung zur Ranglistenzeile.

    _norm("Basculegion (F)") ist genau _norm("basculegion-f"). Wer den
    Namen auf "Female Basculegion" oder "Basculegion-F" umstellt, kappt
    sie — und die Form stuende ohne Sets da, ohne dass irgendwo etwas
    rot wird. Dieselbe Falle wie bei den drei Paldea-Tauros oben.
    """
    mod = _bauer()
    for key, art_de in (("Basculegion-F", "weiblich"),
                        ("Indeedee-F", "weiblich"),
                        ("Meowstic-F", "weiblich"),
                        ("Nidoran-M", "männlich")):
        en, basis, label, art = mod.parse_smogon(key)
        vorne, endung = key.rsplit("-", 1)
        assert en == f"{vorne} ({endung})", f"{key} heisst englisch {en!r}"
        assert basis == vorne
        assert label == art_de
        assert art == "Geschlecht", f"{key} hat die Formart {art!r}"


def test_die_umbenennung_des_sammelnamens_steht_im_bauer():
    """Der Roster liefert weiter "Paldean Tauros"; ohne diese Tabelle
    kommt der Sammelname beim naechsten Bau zurueck."""
    mod = _bauer()
    assert "Paldean Tauros" in mod.ROSTER_UMBENENNUNG
    en, de = mod.ROSTER_UMBENENNUNG["Paldean Tauros"]
    assert en == "Paldean Tauros (Combat Breed)"
    assert de == "Tauros (Paldea, Gefechtvariante)"
    assert _norm(en) == _norm("paldean-tauros-combat-breed"), (
        "der neue Name muss auf den Ladder-Slug normalisieren, sonst "
        "bleibt die Luecke trotz Umbenennung offen")


def test_die_beiden_varianten_stehen_kuratiert_im_scraper():
    """WICHTIGSTE Zusicherung dieser Datei.

    data/champions_roster_extra.json wird von
    champions-replica-scrape.yml TAEGLICH neu geschrieben
    (scripts/scrape_champions_roster.py). Wer die zwei Smogon-Schluessel
    nur in die erzeugte Datei eintraegt, verliert sie beim naechsten
    Lauf: Blaze und Aqua fallen aus dem Pokedex, die Zusicherungen oben
    werden rot, und deploy-pages.yml haelt die ganze Auslieferung an.
    Genau derselbe Fehlermodus, den dieser Durchgang fuer die
    entschiedenen Namen beseitigt hat.
    """
    with open(os.path.join(ROOT, "scripts", "scrape_champions_roster.py"),
              encoding="utf-8") as f:
        quelle = f.read()
    assert "EXTRA_FORMEN" in quelle, "die kuratierte Liste fehlt"
    for key in ("Tauros-Paldea-Blaze", "Tauros-Paldea-Aqua"):
        assert key in quelle, f"{key} steht nicht in scrape_champions_roster.py"
    # Gelesen UND in die Ausgabe uebernommen.
    assert re.search(r"formen\s*=\s*\[f for f in EXTRA_FORMEN", quelle)
    # Seit dem 15.09.2026 haengt zwischen `base` und `megas` noch
    # `aus_mega` (Grundformen, die aus einer vorhandenen Mega-Form
    # abgeleitet wurden). Geprueft wird deshalb, dass `formen` am Ende der
    # Summe steht — das ist der Punkt dieser Zeile —, nicht die genaue
    # Zahl der Summanden.
    assert re.search(r"for k in base(\s*\+\s*\w+)*\s*\+\s*formen:", quelle), (
        "die kuratierten Formen landen nicht in der Schluesselliste")


def test_die_erzeugte_datei_passt_zur_kuratierten_liste():
    """Und die committete Datei enthaelt sie auch wirklich."""
    extra = _lies("champions_roster_extra.json")
    for key in ("Tauros-Paldea-Blaze", "Tauros-Paldea-Aqua"):
        assert key in extra["smogonKeys"]
    assert extra["_meta"].get("form_count") == 2
