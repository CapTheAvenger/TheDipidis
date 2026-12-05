"""Das Luecken-Inventar und die belegten Mega-Faehigkeiten.

WAS HIER SCHIEFGEHEN KANN

Zwei Fehler, die niemand sieht, weil beide gruen aussehen:

1. `data/datenluecken.json` treibt vom Erzeuger weg. Jemand aendert die
   Daten, laesst scripts/datenluecken.py nicht laufen, und der
   Admin-Bereich zeigt eine Luecke, die es nicht mehr gibt — oder
   verschweigt eine neue. Eine Liste, die nicht stimmt, ist schlimmer
   als keine.

2. Die Einstufung "eindeutig" wird vergeben, obwohl sie nicht traegt.
   "eindeutig" heisst genau eines: der Wert steht NICHT in der
   Faehigkeitenliste der Grundform und kann deshalb kein Rueckfall auf
   sie sein. Wer das aufweicht, traegt am Ende geratene Werte ein — und
   die stehen dann als Tatsache in der Oberflaeche.

Beides wird hier gegen die Dateien selbst gerechnet, nicht behauptet.
"""
import json
import os
import re
import subprocess
import sys

import pytest

ROOT = os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
DATA = os.path.join(ROOT, "data")
SCRIPTS = os.path.join(ROOT, "scripts")


def _json(pfad):
    with open(pfad, encoding="utf-8") as f:
        return json.load(f)


@pytest.fixture(scope="module")
def inventar():
    return _json(os.path.join(DATA, "datenluecken.json"))


@pytest.fixture(scope="module")
def quellen():
    return _json(os.path.join(DATA, "champions_mega_faehigkeiten.json"))


@pytest.fixture(scope="module")
def pokedex():
    return _json(os.path.join(DATA, "champions_pokedex.json"))


@pytest.fixture(scope="module")
def usage():
    """Die Nutzungsdatei — sie sagt, welche Arten das Feld ueberhaupt
    kennt. Gebraucht von den Nutzungsdaten-Pruefungen weiter unten."""
    return _json(os.path.join(DATA, "champions_usage.json"))


# ── Das Inventar ───────────────────────────────────────────────────

def test_inventar_stimmt_mit_dem_erzeuger_ueberein(inventar):
    """Neu gerechnet muss dasselbe herauskommen — bis auf den Zeitstempel."""
    sys.path.insert(0, SCRIPTS)
    try:
        import datenluecken  # noqa: PLC0415
        frisch = datenluecken.baue()
    finally:
        sys.path.remove(SCRIPTS)
    assert frisch["luecken"] == inventar["luecken"], (
        "data/datenluecken.json ist veraltet — neu erzeugen mit "
        "'python3 scripts/datenluecken.py'"
    )
    assert frisch["_meta"]["jeKlasse"] == inventar["_meta"]["jeKlasse"]


def test_jede_kennung_kommt_genau_einmal_vor(inventar):
    ids = [l["id"] for l in inventar["luecken"]]
    doppelt = sorted({i for i in ids if ids.count(i) > 1})
    assert not doppelt, "doppelte Kennungen: " + ", ".join(doppelt)


def test_jede_luecke_traegt_die_pflichtfelder(inventar):
    for l in inventar["luecken"]:
        for feld in ("id", "klasse", "titel", "titelEn", "wo"):
            assert (l.get(feld) or "").strip(), f"{l.get('id')}: {feld} fehlt"
        assert l["klasse"] in inventar["_meta"]["klassen"], (
            f"{l['id']}: Klasse {l['klasse']} hat keine Beschriftung"
        )


def test_jede_klasse_hat_beide_sprachen(inventar):
    for name, texte in inventar["_meta"]["klassen"].items():
        assert (texte.get("de") or "").strip(), f"{name}: deutsch fehlt"
        assert (texte.get("en") or "").strip(), f"{name}: englisch fehlt"


def test_anzahl_und_zaehler_passen_zur_liste(inventar):
    assert inventar["_meta"]["anzahl"] == len(inventar["luecken"])
    gezaehlt = {}
    for l in inventar["luecken"]:
        gezaehlt[l["klasse"]] = gezaehlt.get(l["klasse"], 0) + 1
    assert gezaehlt == inventar["_meta"]["jeKlasse"]


# ── Die Einstufung ─────────────────────────────────────────────────

def test_eindeutig_heisst_wirklich_nicht_bei_der_grundform(quellen):
    """Die Regel, an der alles haengt — hier wird sie nachgerechnet."""
    for name, e in quellen["eintraege"].items():
        if e["einstufung"] != "eindeutig":
            continue
        basis = e.get("basisFaehigkeiten") or []
        assert basis, f"{name}: als eindeutig eingestuft, aber ohne Basisliste"
        assert e["wert"] not in basis, (
            f"{name}: '{e['wert']}' steht in der Faehigkeitenliste von "
            f"{e.get('grundform')} — das ist nicht eindeutig"
        )


def test_mehrdeutig_heisst_wirklich_auch_bei_der_grundform(quellen):
    for name, e in quellen["eintraege"].items():
        if e["einstufung"] != "mehrdeutig":
            continue
        basis = e.get("basisFaehigkeiten") or []
        assert e["wert"] in basis, (
            f"{name}: als mehrdeutig eingestuft, aber '{e['wert']}' steht "
            f"gar nicht bei {e.get('grundform')} — dann waere es eindeutig"
        )


def test_uebernommen_wird_nur_mit_beleg_oder_bestaetigung(quellen):
    """Die Regel, die am 31.08.2026 erweitert wurde — und ihre Grenze.

    Bis zur Bestaetigung galt: uebernommen wird nur, was EINZELN traegt
    (der Wert kommt bei der Grundform nicht vor). Seit der Betreiber die
    zwoelf mehrdeutigen Faelle bestaetigt hat, gilt: uebernommen wird,
    was eindeutig belegt ODER vom Betreiber bestaetigt ist.

    Die Einstufung "mehrdeutig" bleibt bei diesen zwoelf stehen. Sie
    beschreibt, was der Einzelbeleg hergibt, und daran hat die
    Bestaetigung nichts geaendert — sie hat eine zweite, unabhaengige
    Quelle danebengestellt. Wer die Einstufung nachtraeglich auf
    "eindeutig" umschreibt, loescht genau diese Unterscheidung.
    """
    for name, e in quellen["eintraege"].items():
        if not e.get("uebernommen"):
            continue
        if e["einstufung"] == "eindeutig":
            continue
        b = e.get("bestaetigt") or {}
        assert b.get("von") and b.get("am"), (
            f"{name}: uebernommen und {e['einstufung']}, aber ohne "
            f"Bestaetigung — dann fehlt der zweite Beleg"
        )


def test_eine_bestaetigung_ersetzt_keine_einstufung(quellen):
    """Gegenprobe: nichts wird als eindeutig ausgegeben, was es nicht ist."""
    for name, e in quellen["eintraege"].items():
        if not e.get("bestaetigt"):
            continue
        basis = e.get("basisFaehigkeiten") or []
        assert e["wert"] in basis, (
            f"{name}: traegt eine Bestaetigung, obwohl der Wert bei der "
            f"Grundform gar nicht vorkommt — dann waere er eindeutig und "
            f"braeuchte sie nicht"
        )


def test_jeder_eintrag_traegt_quelle_und_begruendung(quellen):
    for name, e in quellen["eintraege"].items():
        assert (e.get("wert") or "").strip(), f"{name}: kein Wert"
        assert (e.get("slug") or "").strip(), f"{name}: kein Quellen-Slug"
        assert (e.get("begruendung") or "").strip(), f"{name}: keine Begruendung"
        assert e["einstufung"] in ("eindeutig", "mehrdeutig"), (
            f"{name}: unbekannte Einstufung {e['einstufung']!r}"
        )
    assert (quellen["_meta"].get("gelesen_am") or "").strip()


# ── Der Durchgriff auf die Daten ───────────────────────────────────

def test_uebernommene_werte_stehen_im_pokedex(quellen, pokedex):
    nach_name = {e["en"]: e for e in pokedex["entries"]}
    for name, q in quellen["eintraege"].items():
        assert name in nach_name, f"{name} steht in keinem Pokedex-Eintrag"
        e = nach_name[name]
        if q.get("uebernommen"):
            assert e.get("megaAbility") == q["wert"], (
                f"{name}: Pokedex fuehrt {e.get('megaAbility')!r}, "
                f"Quelldatei {q['wert']!r}"
            )
            # Die Quelle steht in der Datei (quelle_kurz); ohne Angabe pokebase.
            assert e.get("megaAbilityQuelle") == (q.get("quelle_kurz") or "pokebase")
        else:
            assert not (e.get("megaAbility") or "").strip(), (
                f"{name}: nicht uebernommen, steht aber trotzdem im Pokedex"
            )


def _ohne_beleg(quellen):
    """Mega-Formen, die noch nie eine Faehigkeit hatten — benannt, mit Datum.

    NIE GEHABT IST NICHT VERLOREN (13.09.2026).

    Bis heute stand hier _neue_megas(): "neu" hiess, die Nutzungsdatei
    kenne die GRUNDFORM noch nicht. Das war am 12.09. richtig gedacht und
    am 13.09. abgelaufen — der naechtliche Lauf schrieb baxcalibur,
    golisopod und salamence in die Nutzungsdaten, die drei Mega-Formen
    galten damit nicht mehr als neu, und diese Datei meldete
    "Faehigkeit verloren" fuer Werte, die es nie gegeben hat.

    Eine Zeitkruecke ist kein Beleg. Die Liste steht jetzt in
    data/champions_mega_faehigkeiten.json unter _meta.ohne_beleg, mit
    Datum und Begruendung je Form, und wird in BEIDE Richtungen
    geprueft — waechst sie, hat niemand nachgeschlagen; schrumpft sie,
    gehoert der Wert nach eintraege.
    """
    return dict(((quellen.get("_meta") or {}).get("ohne_beleg") or {}).get("formen") or {})


def test_die_liste_ohne_beleg_ist_gepflegt(quellen, pokedex):
    """Eine Ausnahmeliste ohne Pflege ist eine stille Genehmigung."""
    formen = _ohne_beleg(quellen)
    gemessen = sorted(pokedex["_meta"]["megaAbilityMissing"])
    assert sorted(formen) == gemessen, (
        "die benannte Liste _meta.ohne_beleg und der gemessene Stand gehen "
        f"auseinander.\n  benannt:   {sorted(formen)}\n  gemessen:  {gemessen}\n"
        "Dazugekommen: nachschlagen und MIT Datum eintragen. Weggefallen: "
        "Wert nach eintraege, Zeile hier loeschen."
    )
    for name, e in formen.items():
        assert (e.get("seit") or "").strip(), f"{name}: kein Datum"
        assert len(e.get("grund") or "") > 60, (
            f"{name}: Begruendung zu duenn — sie muss sagen, WO nachgesehen wurde"
        )
        # PRAEZISIERT 13.09.2026: ein VORSCHLAG neben der Nennung ist kein
        # Widerspruch, sondern der Normalfall — genau dafuer gibt es den
        # Admin-Bereich. Der Widerspruch ist "uebernommen UND offen".
        q = quellen["eintraege"].get(name) or {}
        assert not q.get("uebernommen"), (
            f"{name} ist uebernommen und steht trotzdem in _meta.ohne_beleg — "
            "entweder belegt oder offen, nicht beides"
        )


def test_alle_sechzehn_megas_sind_belegt(quellen, pokedex):
    """Der Stand, den der 31.08.2026 hergestellt hat.

    Waechst die Zahl der offenen wieder, ist eine Uebernahme
    zurueckgenommen worden. Das soll auffallen. Eine Form, die noch nie
    einen Wert hatte, ist etwas anderes — siehe _ohne_beleg().
    """
    # RICHTUNG, NICHT PUNKT (12.09.2026).
    # Hier stand `== 16`. Der naechtliche Lauf hat heute frueh fuenf
    # Arten ergaenzt — und diese Zeile hat den Deploy von main ab
    # 05:12 UTC angehalten, obwohl NICHTS kaputt war. Ein Beleg, der
    # dazukommt, ist kein Fehler; einer, der verschwindet, schon.
    assert len(quellen["eintraege"]) >= 16, (
        f'nur noch {len(quellen["eintraege"])} Belege statt mindestens 16 — '
        'ein Beleg ist verschwunden, das ist der Fehlerfall')
    # NACHGEZOGEN 13.09.2026. Hier stand `offen == []` — richtig, solange
    # jeder Eintrag auch uebernommen war. Seit Mega Baxcalibur einen
    # VORSCHLAG traegt, der bewusst nicht uebernommen ist, ist die leere
    # Menge die falsche Erwartung. Die Zusicherung prueft jetzt das, was
    # sie immer schon meinte: kein Eintrag verliert seine Uebernahme,
    # ohne dass die Form zugleich in _meta.ohne_beleg benannt ist.
    benannt_roh = set(_ohne_beleg(quellen))
    offen = [n for n, e in quellen["eintraege"].items()
             if not e.get("uebernommen") and n not in benannt_roh]
    assert offen == [], (
        "wieder ohne Beleg, ohne in _meta.ohne_beleg benannt zu sein: "
        + ", ".join(offen)
    )
    benannt = set(_ohne_beleg(quellen))
    fehlt = [n for n in pokedex["_meta"]["megaAbilityMissing"] if n not in benannt]
    assert fehlt == [], (
        "diese Mega-Formen haben ihre Faehigkeit verloren: " + ", ".join(fehlt)
        + " — sie stehen nicht in _meta.ohne_beleg von "
        "data/champions_mega_faehigkeiten.json, hatten also schon einen Wert"
    )
    # Dieselbe Richtungsregel wie oben.
    assert len(pokedex["_meta"]["megaAbilityBelegt"]) >= 16, (
        f'nur noch {len(pokedex["_meta"]["megaAbilityBelegt"])} belegte '
        'Mega-Faehigkeiten statt mindestens 16 — eine ist verschwunden')
    assert len(benannt) <= 5, (
        f"{len(benannt)} Mega-Formen ohne Beleg ({', '.join(sorted(benannt))}) "
        "— das sind zu viele fuer eine Ausnahme"
    )


def test_offene_megas_stehen_im_inventar_die_belegten_nicht(inventar, quellen):
    im_inventar = {
        l["id"].split("/", 1)[1]
        for l in inventar["luecken"] if l["klasse"] == "mega-faehigkeit"
    }
    for name, q in quellen["eintraege"].items():
        kennung = name.lower().replace(" ", "-")
        if q.get("uebernommen"):
            assert kennung not in im_inventar, (
                f"{name} ist belegt, steht aber noch als Luecke im Inventar"
            )
        else:
            assert kennung in im_inventar, (
                f"{name} ist offen, fehlt aber im Inventar"
            )


def test_namenskonflikte_nennen_beide_werte(inventar):
    """Die Klasse, die am 31.08.2026 dazukam.

    Hier ist ausdruecklich KEINE Seite im Recht: bei Sitrus Berry hat
    die Referenzdatei zwei Beeren vertauscht, bei Throat Chop steht in
    der Namenstabelle ein englischer Name im deutschen Feld. Eine
    Luecke, die nur einen der beiden Werte nennt, waere deshalb ein
    Urteil, das wir nicht faellen koennen — sie muss beide zeigen.
    """
    # KEINE Mindestzahl: am 31.08.2026 sind alle 63 aufgeloest worden,
    # und ein Test, der offene Konflikte braucht, geht ausgerechnet dann
    # kaputt, wenn die Arbeit getan ist. Geprueft wird die FORM — wenn
    # wieder einer auftaucht, muss er beide Werte nennen.
    konflikte = [l for l in inventar["luecken"] if l["klasse"] == "namenskonflikt"]
    for l in konflikte:
        v = l["vorschlag"]
        assert (v.get("wert") or "").strip(), l["id"]
        b = v.get("begruendung") or ""
        assert "Referenzdatei" in b and "Namenstabelle" in b, (
            f"{l['id']}: die Begruendung nennt nicht beide Seiten"
        )
        # Beide Werte muessen wirklich dastehen, nicht nur die Rollen.
        assert b.count("\u201e") == 2, (
            f"{l['id']}: es steht nicht genau ein Wert je Seite in der Begruendung"
        )
        assert v["quelle"].startswith("https://pokewiki.de/"), l["id"]
        assert " vs.  " in l["wo"], (
            f"{l['id']}: 'wo' muss beide Dateien nennen"
        )


def test_jede_offene_mega_luecke_traegt_ihren_vorschlag(inventar, quellen):
    neu = {n.lower().replace(" ", "-") for n in _ohne_beleg(quellen)}
    for l in inventar["luecken"]:
        if l["klasse"] != "mega-faehigkeit":
            continue
        if l["id"].split("/", 1)[1] in neu:
            # KORRIGIERT 13.09.2026: hier stand, eine benannte Form duerfe
            # KEINEN Vorschlag tragen. Das war am 12.09. wahr (fuer die drei
            # gab es keinen) und als Regel falsch — ein Vorschlag neben der
            # Nennung ist genau der Zustand, fuer den der Admin-Bereich
            # gebaut ist: der Wert liegt vor, der Einzelbeleg traegt ihn
            # nicht, ein Mensch entscheidet.
            #
            # Was hier wirklich zaehlt: traegt sie einen Vorschlag, muss der
            # vollstaendig sein — und er darf nicht "eindeutig" heissen,
            # denn eindeutig UND nicht uebernommen waere ein Widerspruch.
            v = l.get("vorschlag")
            if v:
                for feld in ("wert", "quelle", "einstufung"):
                    assert (str(v.get(feld) or "")).strip(), (
                        f"{l['id']}: Vorschlag ohne {feld}"
                    )
                assert v["einstufung"] != "eindeutig", (
                    f"{l['id']}: eindeutiger Vorschlag, aber nicht uebernommen "
                    "— dann fehlt der Grund, warum nicht"
                )
            continue
        v = l.get("vorschlag")
        assert v, f"{l['id']}: kein Vorschlag — dann fehlt der Admin-Bereich der Sinn"
        assert v["quelle"].startswith("https://pokebase.app/"), l["id"]
        assert not v["quelle"].endswith("/"), (
            f"{l['id']}: Quellen-Slug fehlt, die Adresse endet auf /"
        )
        assert v["einstufung"] in ("eindeutig", "mehrdeutig"), l["id"]


def test_pokedex_meta_nennt_dieselbe_luecke_wie_das_inventar(pokedex, inventar):
    aus_meta = set(pokedex["_meta"]["megaAbilityMissing"])
    aus_inventar = {
        l["titel"].split(" — ")[0] for l in inventar["luecken"]
        if l["klasse"] == "mega-faehigkeit"
    }
    # _meta fuehrt englische Namen, das Inventar deutsche — verglichen
    # wird deshalb die Anzahl und die Herkunft, nicht der Wortlaut.
    assert len(aus_meta) == len(aus_inventar), (
        f"_meta.megaAbilityMissing: {len(aus_meta)}, Inventar: {len(aus_inventar)}"
    )
    assert set(pokedex["_meta"]["megaAbilityBelegt"]).isdisjoint(aus_meta)


def test_kein_ascii_ersatz_in_den_deutschen_texten(inventar):
    """ae/oe/ue statt Umlaut ist hier schon zweimal live gegangen.

    Der Quelltext dieses Projekts schreibt in Kommentaren bewusst ASCII.
    Was der Nutzer LIEST, darf das nicht — "Mega-Faehigkeit ohne Beleg"
    stand am 31.08.2026 in der gemessenen Oberflaeche, weil die
    Klassenbeschriftung aus einem solchen Kommentarumfeld stammte.
    """
    verdaechtig = ("Faehigkeit", "Uebersicht", "Zustaende", "fuehrt",
                   "uebernommen", "waehlen", "koennen", "muessen",
                   "Luecke", "Luecken", "naechst", "Groesse")
    treffer = []

    def pruefe(wo, text):
        for w in verdaechtig:
            if w in (text or ""):
                treffer.append(f"{wo}: {w!r} in {text[:70]!r}")

    for name, texte in inventar["_meta"]["klassen"].items():
        pruefe("klassen." + name, texte.get("de"))
    for l in inventar["luecken"]:
        pruefe(l["id"] + ".titel", l.get("titel"))
        pruefe(l["id"] + ".notiz", l.get("notiz"))
        v = l.get("vorschlag") or {}
        pruefe(l["id"] + ".begruendung", v.get("begruendung"))
    assert not treffer, "ASCII-Ersatz in sichtbarem Text:\n  " + "\n  ".join(treffer)


# ── Die entschiedenen Namen ────────────────────────────────────────

@pytest.fixture(scope="module")
def entschieden():
    return _json(os.path.join(DATA, "champions_namen_entschieden.json"))


def test_jeder_entschiedene_name_traegt_seine_quelle(entschieden):
    """Jeder Fall einzeln nachgeschlagen.

    Drei Agentenlaeufe hatten vier davon falsch gemeldet — Chilan Berry,
    Triple Axel, Weather Ball und Snow Warning. Deshalb steht hier je
    Name die Adresse, unter der er nachzulesen ist, und nicht bloss das
    Ergebnis.

    Die Gesamtzahl stand hier bis zum 03.09.2026 als 63 im Test. Das war
    die erste Runde (die 63 Widersprueche vom 31.08.); die zweite Runde
    hat alle 204 de_name-Werte geprueft und 20 weitere korrigiert. Eine
    fest eingetragene Zahl haette jede weitere Runde rot gemacht, ohne
    dass etwas kaputt ist — deshalb wird jetzt gegen die Bilanz in
    _meta gerechnet. Eine dritte Runde kam am selben Tag noch dazu: die
    vierte Namensquelle (champions_resources.json), acht weitere Namen. Damit muss auch weiterhin jemand aufraeumen: wer
    Namen ergaenzt, ohne die Bilanz nachzuziehen, faellt hier um.
    """
    gesamt = 0
    for topf, eintraege in entschieden["namen"].items():
        assert topf in ("moves", "items", "abilities"), topf
        for en, rec in eintraege.items():
            gesamt += 1
            assert (rec.get("de") or "").strip(), f"{topf}/{en}: kein deutscher Name"
            assert rec["quelle"] == "https://pokewiki.de/" + en.replace(" ", "_"), (
                f"{topf}/{en}: die Quelle zeigt nicht auf den englischen Namen"
            )
    erste  = entschieden["_meta"]["ergebnis"]["gesamt"]
    zweite = entschieden["_meta"]["zweite_runde_2026_09_03"]["ergebnis"]["falsch"]
    dritte = entschieden["_meta"]["dritte_runde_2026_09_03"]["ergebnis"]["neu_eingetragen"]
    vierte = entschieden["_meta"]["vierte_runde_2026_09_03"]["ergebnis"]["ergaenzt"]
    # Runde 5 (15.09.2026) hat 21 Namen ergaenzt, davon aber nur die zwei
    # Attacken HIER; die 19 Faehigkeiten liegen in
    # data/champions_ability_overrides.json. Gezaehlt wird deshalb
    # "hier_eingetragen" und nicht "ergaenzt".
    fuenfte = entschieden["_meta"]["fuenfte_runde_2026_09_15"]["ergebnis"]["hier_eingetragen"]
    # Runde 6 (06.11.2026, VP-01): Poison Powder und Frenzy Plant — die
    # einzigen zwei der 513 Attacken aus champions_move_flags.json ohne
    # deutschen Namen; Lauf #146 fiel an der ersten rot.
    sechste = entschieden["_meta"]["sechste_runde_2026_11_06"]["ergebnis"]["ergaenzt"]
    assert erste == 63, f"erste Runde soll 63 Faelle nennen, nennt {erste}"
    soll = erste + zweite + dritte + vierte + fuenfte + sechste
    assert gesamt == soll, (
        f"{gesamt} entschiedene Namen, aber die Bilanz in _meta sagt "
        f"{erste} + {zweite} + {dritte} + {vierte} + {fuenfte} + {sechste} = {soll}")


def test_die_entschiedenen_namen_stehen_auch_in_den_daten(entschieden):
    """Sonst waere die Entscheidung eine Notiz und keine Aenderung."""
    tabelle = _json(os.path.join(DATA, "champions_names_de.json"))
    dateien = {
        "moves": ("champions_moves_reference.json", "moves"),
        "items": ("champions_items_reference.json", "items"),
        "abilities": ("champions_abilities_reference.json", "abilities"),
    }
    abweichungen = []
    for topf, eintraege in entschieden["namen"].items():
        datei, schluessel = dateien[topf]
        block = _json(os.path.join(DATA, datei)).get(schluessel, {})
        for en, rec in eintraege.items():
            if tabelle.get(topf, {}).get(en) != rec["de"]:
                abweichungen.append(
                    f"Namenstabelle {topf}/{en}: "
                    f"{tabelle.get(topf, {}).get(en)!r} statt {rec['de']!r}")
            v = block.get(en)
            if isinstance(v, dict) and v.get("de_name") != rec["de"]:
                abweichungen.append(
                    f"{datei} {en}: {v.get('de_name')!r} statt {rec['de']!r}")
    assert not abweichungen, "\n  ".join([""] + abweichungen)


def test_die_vier_falsch_gemeldeten_namen_stehen_richtig(entschieden):
    """Namentlich festgehalten, weil sie durch eine Pruefung gerutscht sind."""
    n = entschieden["namen"]
    assert n["items"]["Chilan Berry"]["de"] == "Latchibeere"
    assert n["moves"]["Triple Axel"]["de"] == "Dreifach-Axel"
    assert n["moves"]["Weather Ball"]["de"] == "Meteorologe"
    assert n["abilities"]["Snow Warning"]["de"] == "Schneeschauer"
    # Und die zwei, bei denen die alte Referenz recht behielt bzw.
    # beide Seiten danebenlagen.
    assert n["items"]["Sharp Beak"]["de"] == "Spitzer Schnabel"
    assert n["moves"]["Throat Chop"]["de"] == "Neck Strike"


def test_kein_deutscher_name_ist_der_englische(entschieden):
    """Gegenprobe gegen die Luecke, die den Fund ausgeloest hat.

    In der Namenstabelle stand bei Throat Chop ein englisch klingender
    Wert — der war ausnahmsweise richtig. Bei allen anderen waere er ein
    Zeichen fuer eine nicht uebersetzte Zeile.
    """
    erlaubt = {"Poltergeist", "Neck Strike", "Triple Axel", "Lux Calamitatis"}
    verdaechtig = []
    for topf, eintraege in entschieden["namen"].items():
        for en, rec in eintraege.items():
            if rec["de"] == en and rec["de"] not in erlaubt:
                verdaechtig.append(f"{topf}/{en}")
    assert not verdaechtig, "deutscher Name gleich englischem: " + ", ".join(verdaechtig)


# ── Das Build-Skript ───────────────────────────────────────────────

def test_build_skript_liest_die_quelldatei_und_nur_das_uebernommene():
    pfad = os.path.join(SCRIPTS, "build_champions_pokedex.py")
    with open(pfad, encoding="utf-8") as f:
        src = f.read()
    assert "MEGA_ABILITY_PATH" in src
    assert "champions_mega_faehigkeiten.json" in src
    assert 'q.get("uebernommen")' in src, (
        "Das Build-Skript muss die Freigabe pruefen — sonst wandern auch "
        "unbestaetigte Vorschlaege in die Daten."
    )
    assert "keine oeffentliche Quelle" not in src, (
        "Der Satz war der Befund vom 30.08. und ist seit dem 31.08. "
        "widerlegt; er darf nicht zurueckkommen."
    )


def test_inventar_skript_laeuft_durch():
    # Das Skript schreibt data/datenluecken.json. Der Stand wird vorher
    # gesichert und hinterher zurueckgelegt — sonst repariert dieser Test
    # still die Drift, die der erste Test in dieser Datei aufdecken soll,
    # und die Reihenfolge der Tests entschiede ueber das Ergebnis.
    pfad = os.path.join(DATA, "datenluecken.json")
    with open(pfad, encoding="utf-8") as f:
        vorher = f.read()
    try:
        r = subprocess.run(
            [sys.executable, os.path.join(SCRIPTS, "datenluecken.py")],
            capture_output=True, text=True, cwd=ROOT,
        )
        assert r.returncode == 0, r.stderr
        assert "Datenluecken:" in r.stdout
    finally:
        with open(pfad, "w", encoding="utf-8") as f:
            f.write(vorher)


def _bauer():
    """Den Bauer als Modul laden. Beim Import laeuft nur Modulrumpf —
    kein Netz, kein Schreiben."""
    import importlib.util
    pfad = os.path.join(ROOT, "scripts", "build_champions_pokedex.py")
    spec = importlib.util.spec_from_file_location("bauer_unter_test", pfad)
    mod = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(mod)
    return mod


def test_der_bauer_setzt_die_entschiedenen_namen_selbst(tmp_path):
    """Eine Handkorrektur in einer erzeugten Datei ist keine Korrektur.

    BEFUND (31.08.2026): zwei der 63 Entscheidungen — Sharp Beak
    ("Spitzer Schnabel") und Snow Warning ("Schneeschauer") — standen
    nur noch als Handaenderung IN data/champions_names_de.json. Der
    naechste Lauf von build_champions_pokedex.py holte die Namen wieder
    aus PokeAPI ("Hackattack", "Hagelalarm"), und beide Konflikte waren
    zurueck. Aufgefallen ist es erst, weil ein Neubau noetig war.

    Geprueft wird hier nicht der Quelltext, sondern das Ergebnis: der
    Bauer schreibt in eine Wegwerfdatei, und darin muss der entschiedene
    Name stehen — auch dann, wenn eine fruehere Quelle etwas anderes
    sagt. Ein Test auf Zeichenketten im Quelltext bliebe gruen, wenn die
    Anwendung leer liefe.
    """
    mod = _bauer()
    ziel = tmp_path / "names_de.json"
    mod.NAMES_DE_OUT = str(ziel)
    mod.write_names_de({"Pikachu": "Pikachu"})
    geschrieben = json.loads(ziel.read_text(encoding="utf-8"))

    entschieden = _json(os.path.join(DATA, "champions_namen_entschieden.json"))["namen"]
    abweichungen = []
    for gruppe, eintraege in entschieden.items():
        for en, rec in eintraege.items():
            ist = geschrieben.get(gruppe, {}).get(en)
            if ist != rec["de"]:
                abweichungen.append(f"{gruppe}/{en}: {ist!r} statt {rec['de']!r}")
    assert not abweichungen, (
        "der Bauer schreibt andere Namen als entschieden:\n  "
        + "\n  ".join(abweichungen))
    # Die zwei, die der Neubau zuvor zurueckgedreht hat — namentlich.
    assert geschrieben["items"]["Sharp Beak"] == "Spitzer Schnabel"
    assert geschrieben["abilities"]["Snow Warning"] == "Schneeschauer"


def test_eine_neue_entscheidung_wirkt_ohne_dass_jemand_nachfasst(tmp_path):
    """Gegenprobe mit einer erfundenen Entscheidung.

    Ohne sie koennte der Bauer die Datei zwar lesen, aber nur zufaellig
    dieselben Werte schreiben, die ohnehin herauskaemen.
    """
    mod = _bauer()
    quelle = tmp_path / "entschieden.json"
    quelle.write_text(json.dumps({"namen": {
        "abilities": {"Intimidate": {"de": "PRUEFWERT-A"}},
        "moves": {"Protect": {"de": "PRUEFWERT-B"}},
        "items": {"Leftovers": {"de": "PRUEFWERT-C"}},
    }}, ensure_ascii=False), encoding="utf-8")
    ziel = tmp_path / "names_de.json"
    mod.NAMEN_ENTSCHIEDEN_PATH = str(quelle)
    mod.NAMES_DE_OUT = str(ziel)
    mod.write_names_de({})
    g = json.loads(ziel.read_text(encoding="utf-8"))
    assert g["abilities"]["Intimidate"] == "PRUEFWERT-A"
    assert g["moves"]["Protect"] == "PRUEFWERT-B"
    assert g["items"]["Leftovers"] == "PRUEFWERT-C"


def test_die_entscheidung_kommt_nach_allen_anderen_quellen():
    """Reihenfolge im Quelltext — als Ergaenzung, nicht als Ersatz.

    Das Verhalten oben faellt auch dann auf, wenn die Anwendung zu frueh
    steht und danach ueberschrieben wird. Diese Zusicherung sagt
    zusaetzlich, WO der Fehler dann liegt.
    """
    with open(os.path.join(ROOT, "scripts", "build_champions_pokedex.py"),
              encoding="utf-8") as f:
        quelle = f.read()
    assert quelle.index("open(NAMEN_ENTSCHIEDEN_PATH") > quelle.index(
        "ABILITY_OVERRIDES_PATH, encoding"), (
        "die Entscheidungen werden vor den anderen Quellen gesetzt und "
        "danach ueberschrieben")
    assert quelle.index("open(NAMEN_ENTSCHIEDEN_PATH") < quelle.index(
        "with open(NAMES_DE_OUT"), "die Entscheidungen kommen zu spaet zum Schreiben"


# ══════════════════════════════════════════════════════════════════════
# NICHT GEMESSEN IST NICHT DASSELBE WIE NICHTS GEFUNDEN (24.09.2026)
#
# Der Deploy 3041 fiel, und die Datei war NICHT veraltet. Die Pruefung
# drucke_ohne_kartentyp() braucht als einzige die Kartendatenbank aus
# backend/core/data. Der Wochenlauf saet diesen Ordner, der Deploy nicht.
# Dort fand sie also keine Karte, gab eine LEERE LISTE zurueck und
# behauptete damit "keine Luecke" — waehrend die Datei acht fuehrte, vom
# Wochenlauf geschrieben, der die Datenbank sehr wohl hatte.
#
# Aufgefallen ist es erst jetzt, weil die Klasse "kartentyp" am
# 23.09.2026 dazukam und der Wochenlauf 149 die ersten Eintraege schrieb.
# Vorher war die Liste beidseitig leer — der Fehler war die ganze Zeit da
# und unsichtbar.
# ══════════════════════════════════════════════════════════════════════

def _mit_ersatzpruefung(monkeypatch, rueckgabe):
    """Die Kartentyp-Pruefung durch eine ersetzen, die `rueckgabe` liefert.

    Ausgetauscht wird der Eintrag in PRUEFUNGEN, nicht das Modulattribut:
    die Liste haelt eine REFERENZ auf die Funktion, ein Patch am Modul
    ginge an ihr vorbei. Und der Ersatz braucht denselben __name__, weil
    baue() darueber die Klasse zuordnet — eine Lambda hiesse
    "<lambda>" und faende keine.
    """
    import datenluecken  # noqa: PLC0415

    def drucke_ohne_kartentyp():
        return rueckgabe

    monkeypatch.setattr(datenluecken, "PRUEFUNGEN",
                        [drucke_ohne_kartentyp if f.__name__ == "drucke_ohne_kartentyp"
                         else f
                         for f in datenluecken.PRUEFUNGEN])
    return datenluecken


def test_ohne_grundlage_wird_keine_luecke_fuer_verschwunden_erklaert(monkeypatch):
    """Kann eine Pruefung nicht messen, bleiben ihre Eintraege stehen.

    Ohne diese Regel loescht jeder Lauf ohne Kartendatenbank acht
    benannte Luecken aus dem Inventar — und der naechste Lauf MIT
    Datenbank schreibt sie wieder hinein. Das Inventar haette dann
    gewackelt, je nachdem wer es zuletzt angefasst hat.
    """
    sys.path.insert(0, SCRIPTS)
    try:
        dl = _mit_ersatzpruefung(monkeypatch, None)   # None = NICHT_MESSBAR
        vorher = {"luecken": [
            {"id": "kartentyp/mee-10", "klasse": "kartentyp", "titel": "A"},
            {"id": "mega-faehigkeit/x", "klasse": "mega-faehigkeit", "titel": "B"},
        ]}
        frisch = dl.baue(vorher=vorher)
    finally:
        sys.path.remove(SCRIPTS)

    kartentyp = [l for l in frisch["luecken"] if l["klasse"] == "kartentyp"]
    assert kartentyp, ("die nicht messbare Klasse ist aus dem Inventar "
                       "verschwunden, statt uebernommen zu werden")
    assert kartentyp[0]["id"] == "kartentyp/mee-10"


def test_eine_nicht_gemessene_klasse_steht_auch_so_da(monkeypatch):
    """Sie wird BENANNT, nicht verschwiegen.

    Der Admin-Bereich liest diese Datei. Ein uebernommener Stand, der
    aussieht wie ein frisch gemessener, waere genau die Sorte Zahl, die
    niemand mehr nachrechnet.
    """
    sys.path.insert(0, SCRIPTS)
    try:
        dl = _mit_ersatzpruefung(monkeypatch, None)
        frisch = dl.baue(vorher={"luecken": []})
    finally:
        sys.path.remove(SCRIPTS)
    assert frisch["_meta"]["nichtGemessen"] == ["kartentyp"]


def test_wo_gemessen_werden_kann_zaehlt_die_messung_und_nicht_der_altstand(monkeypatch):
    """Die Gegenprobe — sonst koennte die Uebernahme ALLES konservieren.

    Eine Klasse, die gemessen WIRD, muss ihren alten Stand ersetzen.
    Ohne diese Zusicherung waere ein Inventar denkbar, das nie wieder
    kleiner wird.
    """
    sys.path.insert(0, SCRIPTS)
    try:
        dl = _mit_ersatzpruefung(monkeypatch, [])     # [] = gemessen, nichts gefunden
        frisch = dl.baue(vorher={"luecken": [
            {"id": "kartentyp/alt", "klasse": "kartentyp", "titel": "veraltet"},
        ]})
    finally:
        sys.path.remove(SCRIPTS)
    assert not [l for l in frisch["luecken"] if l["klasse"] == "kartentyp"], (
        "eine gemessene Klasse hat ihren alten Stand behalten")
    assert frisch["_meta"]["nichtGemessen"] == []
