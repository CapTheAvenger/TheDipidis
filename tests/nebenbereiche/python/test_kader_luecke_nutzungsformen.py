"""Wer gespielt wird, muss auch waehlbar sein.

ANLASS (Betreiber, 16.09.2026): „es sind nicht alle Rotoms waehlbar beim
Gegner gerade gesehen".

Gemessen an dem Tag: 27 Schluessel aus data/champions_usage.json hatten
keinen Eintrag in data/champions_pokedex.json — vier Rotom-Formen und 23
weitere Arten. Der Rechner baut seine Auswahlliste aus dem Pokedex
(buildRoster in js/app-side-quest-matchups.js); wer dort fehlt, ist in
der Oberflaeche nicht vorhanden.

WAS HIER GEPRUEFT WIRD — UND WAS AUSDRUECKLICH NICHT

Geprueft wird die REGEL in scripts/scrape_champions_roster.py, nicht der
Dateistand: die Daten entstehen in CI (pokebase.app ist aus dem
Bausandkasten nicht erreichbar), und eine Zusicherung, die auf den
naechsten Lauf wartet, bewacht nichts.

Die Regel lautet: jeder Nutzungsschluessel ohne Pokedex-Eintrag wird
entweder ERGAENZT (wenn Smogon Basiswerte fuehrt) oder NAMENTLICH
GEMELDET (wenn nicht). Ein stilles Loch darf es nicht geben — das war
genau der Zustand vor dem 16.09.2026.
"""
import importlib.util
import json
import os

import pytest

ROOT = os.path.dirname(os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__)))))
DATA = os.path.join(ROOT, "data")


def _json(name):
    with open(os.path.join(DATA, name), encoding="utf-8") as f:
        return json.load(f)


@pytest.fixture(scope="module")
def roster_modul():
    pfad = os.path.join(ROOT, "scripts", "scrape_champions_roster.py")
    spec = importlib.util.spec_from_file_location("scrape_champions_roster", pfad)
    modul = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(modul)
    return modul


@pytest.fixture(scope="module")
def daten():
    return {
        "smogon": _json("pokemon_battle_data.json"),
        "usage": _json("champions_usage.json"),
        "dex": _json("champions_pokedex.json"),
        "extra": _json("champions_roster_extra.json"),
    }


def test_kein_nutzungsschluessel_faellt_still_durch(roster_modul, daten):
    vorhanden = set(daten["extra"]["smogonKeys"])
    neu, ohne = roster_modul.nutzungsformen(
        vorhanden, daten["smogon"], daten["usage"], daten["dex"])
    bekannt = roster_modul.pokedex_schluessel(daten["dex"])
    unter_grundform = set(roster_modul.TEAM_UNTER_GRUNDFORM)

    still = []
    for schluessel in sorted((daten["usage"].get("pokemon") or {})):
        if schluessel in bekannt or schluessel in ohne:
            continue
        nm = roster_modul.slug_to_smogon(schluessel)
        if nm in vorhanden or nm in neu or nm in unter_grundform:
            continue
        still.append(schluessel)
    assert not still, (
        "Diese Formen werden gespielt, stehen nicht im Pokedex und werden weder "
        "ergaenzt noch gemeldet: " + ", ".join(still))


def test_ergaenzt_wird_nur_mit_basiswerten(roster_modul, daten):
    """Kein Eintrag ohne Zahlen — der Rechner koennte mit ihm nichts anfangen."""
    neu, _ohne = roster_modul.nutzungsformen(
        set(daten["extra"]["smogonKeys"]), daten["smogon"], daten["usage"], daten["dex"])
    ohne_werte = [n for n in neu
                  if n not in daten["smogon"] or "baseStats" not in daten["smogon"][n]]
    assert not ohne_werte, ("ergaenzt ohne Smogon-Basiswerte: " + ", ".join(ohne_werte))


def test_ergaenzt_wird_nur_mit_eigener_nutzungszeile(roster_modul, daten):
    """Die Gegenrichtung: nichts wird aus der Luft ergaenzt."""
    neu, _ohne = roster_modul.nutzungsformen(
        set(daten["extra"]["smogonKeys"]), daten["smogon"], daten["usage"], daten["dex"])
    zeilen = set(daten["usage"].get("pokemon") or {})
    ohne_beleg = [n for n in neu
                  if not any(roster_modul.slug_to_smogon(z) == n for z in zeilen)]
    assert not ohne_beleg, ("ergaenzt ohne eigene Nutzungszeile: " + ", ".join(ohne_beleg))


def test_nichts_wird_doppelt_angelegt(roster_modul, daten):
    vorhanden = set(daten["extra"]["smogonKeys"])
    neu, _ohne = roster_modul.nutzungsformen(
        vorhanden, daten["smogon"], daten["usage"], daten["dex"])
    assert len(neu) == len(set(neu)), "dieselbe Form steht mehrfach in der Ergaenzung"
    doppelt = sorted(set(neu) & vorhanden)
    assert not doppelt, ("schon im Kader und trotzdem ergaenzt: " + ", ".join(doppelt))


def test_die_sonderfaelle_sind_nachgeschlagen_und_nicht_geraten(roster_modul, daten):
    """Farfetch'd und Mr. Mime tragen Zeichen, die kein Schluessel hergibt.

    Der typografische Apostroph ist in diesem Projekt schon einmal teuer
    geworden ("Forest's Curse", 15.09.2026). Hier wird geprueft, dass
    jeder Sonderfall wirklich auf einen Smogon-Eintrag zeigt — eine
    Tabelle mit einem Tippfehler waere schlimmer als keine.
    """
    for schluessel, name in roster_modul.SLUG_SONDERFALL.items():
        assert name in daten["smogon"], (
            f"{schluessel} -> {name!r} steht nicht in pokemon_battle_data.json")
        assert roster_modul.slug_to_smogon(schluessel) == name


def test_formen_unter_der_grundform_werden_nicht_ergaenzt(roster_modul, daten):
    neu, _ohne = roster_modul.nutzungsformen(
        set(daten["extra"]["smogonKeys"]), daten["smogon"], daten["usage"], daten["dex"])
    drin = sorted(set(neu) & set(roster_modul.TEAM_UNTER_GRUNDFORM))
    assert not drin, ("als eigene Form angelegt, obwohl der Pokedex sie unter der "
                      "Grundform fuehrt: " + ", ".join(drin))


def test_was_der_pokedex_schon_fuehrt_wird_nicht_erneut_angelegt(roster_modul, daten):
    """Ohne diese Zusicherung bliebe der Abgleich gegen den Pokedex blind.

    Verfaelschungsprobe am 16.09.2026: faellt die Zeile
    `if schluessel in da: continue` weg, schlaegt die Regel 200 Arten
    vor, die laengst im Pokedex stehen — und KEINE der uebrigen
    Zusicherungen wurde rot, weil sie alle nur gegen die
    Ergaenzungsliste (`vorhanden`) pruefen, nicht gegen den Pokedex.
    """
    neu, _ohne = roster_modul.nutzungsformen(
        set(daten["extra"]["smogonKeys"]), daten["smogon"], daten["usage"], daten["dex"])
    bekannt = roster_modul.pokedex_schluessel(daten["dex"])
    doppelt = sorted(n for n in neu
                     if n.lower().replace(" ", "-").replace(".", "") in bekannt
                     or n.lower() in bekannt)
    assert not doppelt, ("schon im Pokedex und trotzdem vorgeschlagen: "
                         + ", ".join(doppelt[:20]))
    # Gegenprobe zur Probe selbst: die Menge darf nicht leer sein, sonst
    # vergliche die Zeile darueber gegen nichts.
    assert len(bekannt) > 200, "die Pokedex-Menge ist verdaechtig klein"


def test_beide_zweige_an_einem_gebauten_fall(roster_modul, daten):
    """Die Regel in BEIDE Richtungen — an einem gebauten Fall.

    Hier stand zuerst eine Probe, die sich auf die echte Luecke stuetzte
    ("nimm den ersten Vorschlag"). Sie war grün, solange die 27 Arten im
    Pokedex fehlten — und fiel in dem Moment um, in dem die Regel ihre
    Arbeit getan hatte und nichts mehr vorzuschlagen war. Eine
    Zusicherung, die nur vor ihrer eigenen Behebung haelt, bewacht
    nichts.

    Der Fall wird deshalb GEBAUT: eine Art, die der Pokedex fuehrt, wird
    aus einer Kopie entfernt. Danach muss die Regel sie
      * ERGAENZEN, solange Smogon Werte fuehrt, und
      * MELDEN, sobald die Werte fehlen.
    Beides unabhaengig davon, wie vollstaendig der echte Bestand gerade
    ist.
    """
    # SC-36 (17.10.2026): hier stand "eine Art, die NICHT im Kader steht".
    # Seit pokebase.app am 15.10. seinen ganzen Champions-Dex listet (98 ->
    # 328 Grundformen), steht fast jede Art im Kader; die Suche landete bei
    # floette-eternal — einer Form, die die Regel ABSICHTLICH unter der
    # Grundform fuehrt (TEAM_UNTER_GRUNDFORM) —, und der gebaute Fall war
    # keiner mehr. Fuenf Champions-Laeufe rollten deshalb ihre Daten zurueck,
    # Replica #161 wurde rot. Der Fall wird jetzt VOLLSTAENDIG gebaut: die
    # Art faellt aus der Kopie des Pokedex UND aus der Kopie des Kaders.
    # Wie vollstaendig die Quelle gerade ist, spielt damit keine Rolle mehr.
    unter_grundform = set(roster_modul.TEAM_UNTER_GRUNDFORM)
    unter_grundform |= set(roster_modul.TEAM_UNTER_GRUNDFORM.values())
    # Eine Art suchen, die der Pokedex fuehrt UND die eine Nutzungszeile hat.
    zeilen = sorted((daten["usage"].get("pokemon") or {}))
    bekannt = roster_modul.pokedex_schluessel(daten["dex"])
    opfer_slug = None
    for schluessel in zeilen:
        nm = roster_modul.slug_to_smogon(schluessel)
        if nm in daten["smogon"] and "baseStats" in daten["smogon"][nm] \
                and nm not in unter_grundform \
                and schluessel in bekannt:
            opfer_slug, opfer_name = schluessel, nm
            break
    assert opfer_slug, "keine passende Art fuer den gebauten Fall gefunden"
    vorhanden = set(daten["extra"]["smogonKeys"]) - {opfer_name}

    ohne_eintrag = {"entries": [e for e in daten["dex"]["entries"]
                                if (e.get("meta") or {}).get("slug") != opfer_slug
                                and _norm_en(e.get("en")) != opfer_slug]}

    neu, ohne = roster_modul.nutzungsformen(
        vorhanden, daten["smogon"], daten["usage"], ohne_eintrag)
    assert opfer_name in neu, (
        f"{opfer_name} fehlt im Pokedex, hat Nutzungszeile und Werte — "
        "und wird trotzdem nicht ergaenzt")
    assert opfer_slug not in ohne, f"{opfer_name} wird zugleich gemeldet und ergaenzt"

    schmal = {k: v for k, v in daten["smogon"].items() if k != opfer_name}
    neu2, ohne2 = roster_modul.nutzungsformen(
        vorhanden, schmal, daten["usage"], ohne_eintrag)
    assert opfer_name not in neu2, f"{opfer_name} wird ohne Basiswerte trotzdem ergaenzt"
    assert opfer_slug in ohne2, (
        f"{opfer_name} verschwindet still, statt gemeldet zu werden — genau der "
        "Zustand, der den Rotom-Fall verursacht hat")


def _norm_en(en):
    import re
    return re.sub(r"[^a-z0-9]+", "-", str(en or "").lower()).strip("-")


# ── SC-1: das Pendel ──────────────────────────────────────────────────
#
# Gemessen 26.09.2026 ueber zehn Commits: champions-replica-scrape (04:00
# UTC) schrieb 142 Kaderschluessel und 319 Pokedex-Eintraege,
# champions-usage-refresh (05:00 UTC) 166 und 343. Ursache war die Regel
# selbst: sie verglich gegen den zuletzt gebauten Pokedex, der ihre eigene
# Ergaenzung vom letzten Lauf schon enthielt — und liess sie deshalb weg.
# Jeder Lauf kippte das Ergebnis des vorigen.


def _vor_der_ergaenzung(daten):
    eigene = list((daten["extra"].get("_meta") or {}).get("aus_nutzung") or [])
    vorhanden = set(daten["extra"]["smogonKeys"]) - set(eigene)
    return vorhanden, eigene


def test_die_ergaenzung_pendelt_nicht(roster_modul, daten):
    """Zwei Laeufe hintereinander muessen dasselbe ergaenzen.

    Lauf 1 sieht einen Pokedex MIT seiner letzten Ergaenzung, Lauf 2 einen
    OHNE sie (so wie nach einem Lauf, der sie weggelassen hat). Beide
    muessen dieselbe Menge liefern — sonst ist die Antwort ein Echo des
    vorigen Laufs und nicht der Quellen.
    """
    vorhanden, eigene = _vor_der_ergaenzung(daten)
    assert eigene, ("_meta.aus_nutzung ist leer — ohne eigene Ergaenzung laesst "
                    "sich das Pendel nicht nachstellen")

    neu_voll, _ = roster_modul.nutzungsformen(
        vorhanden, daten["smogon"], daten["usage"], daten["dex"], eigene=eigene)
    assert neu_voll, ("mit vollem Pokedex wird nichts ergaenzt — die eigene "
                      "Ergaenzung vom letzten Lauf zaehlt als 'schon da'")

    weg = {_norm_en(n) for n in neu_voll}
    schmal = {"entries": [e for e in daten["dex"]["entries"]
                          if str((e.get("meta") or {}).get("slug") or "").lower() not in weg
                          and _norm_en(e.get("en")) not in weg]}
    assert len(schmal["entries"]) < len(daten["dex"]["entries"])

    neu_schmal, _ = roster_modul.nutzungsformen(
        vorhanden, daten["smogon"], daten["usage"], schmal, eigene=[])
    neu_wieder, _ = roster_modul.nutzungsformen(
        vorhanden, daten["smogon"], daten["usage"], daten["dex"], eigene=neu_schmal)

    assert sorted(neu_voll) == sorted(neu_schmal) == sorted(neu_wieder), (
        "die Ergaenzung haengt am vorigen Pokedex: voll=%d, schmal=%d, wieder=%d"
        % (len(neu_voll), len(neu_schmal), len(neu_wieder)))


def test_eigene_nimmt_nur_aus_dem_abgleich_und_haelt_nichts_fest(roster_modul, daten):
    """Die Gegenrichtung: faellt eine Nutzungszeile weg, faellt die Form raus.

    `eigene` darf keine Liste werden, die Formen festhaelt, die niemand
    mehr spielt — sonst waere aus dem Pendel ein Friedhof geworden.
    """
    vorhanden, eigene = _vor_der_ergaenzung(daten)
    opfer = eigene[0]
    zeile = _norm_en(opfer)
    usage = {"pokemon": {k: v for k, v in (daten["usage"].get("pokemon") or {}).items()
                         if k != zeile}}
    assert len(usage["pokemon"]) < len(daten["usage"]["pokemon"]), (
        f"{opfer} hat keine Nutzungszeile {zeile!r} — der Fall ist nicht gebaut")
    neu, _ = roster_modul.nutzungsformen(
        vorhanden, daten["smogon"], usage, daten["dex"], eigene=eigene)
    assert opfer not in neu, f"{opfer} bleibt ergaenzt, obwohl die Nutzungszeile fehlt"


def test_der_lauf_reicht_seine_letzte_ergaenzung_weiter(roster_modul):
    """main() muss `eigene` aus der zuletzt geschriebenen Datei fuellen.

    Textpruefung, weil main() pokebase.app abruft und hier nicht laufen
    kann. Kommentare werden vorher herausgeschnitten, sonst macht die
    Erklaerung darueber die Probe blind.
    """
    import inspect
    import re
    quelle = inspect.getsource(roster_modul.main)
    ohne = re.sub(r"#[^\n]*", "", quelle)
    assert len(ohne) > len(quelle) * 0.3, "das Ausschneiden hat zu viel entfernt"
    assert re.search(r"frueher_ergaenzt\(_lade\(OUT\)\)", ohne), (
        "main() liest die letzte Ergaenzung nicht aus der eigenen Ausgabedatei")
    assert re.search(r"nutzungsformen\((?:[^()]|\([^()]*\))*eigene=frueher", ohne), (
        "main() reicht `eigene` nicht an nutzungsformen weiter — das Pendel ist zurueck")


# ── SC-14: dasselbe Pendel ueber aus_teams (01.10.2026) ────────────────

def test_frueher_ergaenzt_nimmt_alle_eigenen_quellen(roster_modul):
    letzte = {"_meta": {"aus_nutzung": ["Persian"], "aus_teams": ["Cinderace", "Rotom-Mow"],
                         "aus_mega": ["Scrafty"], "geschlechtsformen": ["Meowstic-F"]}}
    assert roster_modul.frueher_ergaenzt(letzte) == ["Cinderace", "Persian", "Rotom-Mow", "Scrafty"]
    assert roster_modul.frueher_ergaenzt(None) == []
    assert roster_modul.frueher_ergaenzt({}) == []


def test_ein_team_eintrag_pendelt_nicht(roster_modul):
    """Cinderace kam gestern nur ueber die Teams in den Pokedex. Heute ist es
    aus den Teams raus, hat aber eine eigene Nutzungszeile und Smogon-Werte:
    es muss ueber die Nutzung ergaenzt werden, nicht als "schon da" gelten."""
    smogon = {"Cinderace": {"baseStats": {"hp": 80}}}
    usage = {"pokemon": {"cinderace": {}}}
    dex = {"entries": [{"en": "Cinderace", "meta": {"slug": "cinderace"}}]}
    # Vorher (nur aus_nutzung bekannt): bleibt draussen -> das Pendel
    neu_alt, _ = roster_modul.nutzungsformen(set(), smogon, usage, dex, eigene=[])
    assert "Cinderace" not in neu_alt
    # Jetzt: die frueheren Team-Ergaenzungen zaehlen nicht mit
    eigene = roster_modul.frueher_ergaenzt({"_meta": {"aus_teams": ["Cinderace"]}})
    neu, _ = roster_modul.nutzungsformen(set(), smogon, usage, dex, eigene=eigene)
    assert neu == ["Cinderace"]
    # Und wer heute noch in den Teams steht (vorhanden), wird nicht doppelt angelegt
    neu2, _ = roster_modul.nutzungsformen({"Cinderace"}, smogon, usage, dex, eigene=eigene)
    assert neu2 == []


# ── WZ-55: dasselbe Pendel ueber die pokebase-Liste (04.12.2026) ──────

def test_ein_pokebase_eintrag_pendelt_nicht(roster_modul):
    """Vileplume stand gestern nur ueber pokebase im Kader (smogonKeys, in
    keiner aus_*-Liste). Heute fuehrt pokebase es nicht mehr, es hat aber
    eine eigene Nutzungszeile: es muss ueber die Nutzung zurueckkommen."""
    smogon = {"Vileplume": {"baseStats": {"hp": 75}}}
    usage = {"pokemon": {"vileplume": {}}}
    dex = {"entries": [{"en": "Vileplume", "meta": {"slug": "vileplume"}}]}
    letzte = {"_meta": {"aus_nutzung": []}, "smogonKeys": ["Vileplume"]}
    eigene = roster_modul.frueher_ergaenzt(letzte)
    assert "Vileplume" in eigene
    neu, _ = roster_modul.nutzungsformen(set(), smogon, usage, dex, eigene=eigene)
    assert neu == ["Vileplume"]


# ── WZ-55: Mega-Formen ueber den getragenen Stein (04.12.2026) ─────────

def _stein_usage(**traeger):
    return {"pokemon": {k: {"doubles": {"held_item": [{"name": n, "pct": p}]}}
                        for k, (n, p) in traeger.items()}}


def test_der_getragene_stein_bringt_die_mega_form(roster_modul):
    smogon = {k: {"baseStats": {"hp": 1}} for k in
              ("Baxcalibur-Mega", "Absol-Mega-Z", "Absol-Mega", "Meowstic-F-Mega")}
    usage = _stein_usage(baxcalibur=("Baxcalibrite", 43.6),
                         absol=("Absolite Z", 99.5))
    neu = roster_modul.megas_aus_steinen(set(), smogon, usage, {"entries": []})
    assert neu == ["Absol-Mega-Z", "Baxcalibur-Mega"], neu


def test_ohne_traeger_kein_eintrag(roster_modul):
    smogon = {"Baxcalibur-Mega": {"baseStats": {"hp": 1}}}
    usage = _stein_usage(baxcalibur=("Baxcalibrite", 0))
    assert roster_modul.megas_aus_steinen(set(), smogon, usage, {"entries": []}) == []
    # Ein fremder Stein (Glurak traegt Absolnit) ist kein Beleg fuer Mega-Glurak
    smogon = {"Charizard-Mega": {"baseStats": {"hp": 1}}}
    usage = _stein_usage(charizard=("Absolite", 5))
    assert roster_modul.megas_aus_steinen(set(), smogon, usage, {"entries": []}) == []


def test_was_der_pokedex_schon_fuehrt_kommt_nicht_doppelt(roster_modul):
    smogon = {"Absol-Mega": {"baseStats": {"hp": 1}},
              "Meowstic-F-Mega": {"baseStats": {"hp": 1}}}
    usage = _stein_usage(absol=("Absolite", 40), **{"meowstic-f": ("Meowsticite", 80)})
    dex = {"entries": [{"en": "Mega Absol", "meta": {"slug": "absol"}},
                       {"en": "Mega Meowstic", "meta": {"slug": "meowstic"}}]}
    assert roster_modul.megas_aus_steinen(set(), smogon, usage, dex) == []
    # ... ausser die Eintraege stammen aus dem eigenen letzten Lauf (Pendel)
    assert roster_modul.megas_aus_steinen(
        set(), smogon, _stein_usage(absol=("Absolite", 40)), dex,
        eigene=["Absol-Mega"]) == ["Absol-Mega"]


# ── WZ-57: Pendel einer Mega-Form, die nur ueber pokebase kam (12.12.2026) ──

def test_eine_pokebase_mega_mit_stein_pendelt_nicht(roster_modul):
    """Mega-Tatsugiri (Droopy) stand am 11.12. nur ueber pokebase im Kader
    (smogonKeys). Am 12.12. fuehrte pokebase sie nicht mehr, der Stein wird
    weiter getragen: sie muss ueber den Stein im Kader bleiben, statt fuer
    eine Stunde aus dem Pokedex zu fallen (Champions Replica Scrape
    #48928359561, Tor-Befund test_uebernommene_werte_stehen_im_pokedex)."""
    smogon = {"Tatsugiri-Droopy-Mega": {"baseStats": {"hp": 1}}}
    usage = _stein_usage(**{"tatsugiri-droopy": ("Tatsugirinite", 72.8)})
    dex = {"entries": [{"en": "Tatsugiri (Droopy)", "meta": {"slug": "tatsugiri-droopy"}},
                       {"en": "Mega Tatsugiri (Droopy)", "meta": {"slug": "tatsugiri"}}]}
    letzte = {"_meta": {"aus_stein": []},
              "smogonKeys": ["Tatsugiri", "Tatsugiri-Droopy", "Tatsugiri-Droopy-Mega"]}
    echo = roster_modul.stein_echo(letzte)
    assert echo == ["Tatsugiri-Droopy-Mega"], echo
    neu = roster_modul.megas_aus_steinen(set(), smogon, usage, dex, eigene=echo)
    assert neu == ["Tatsugiri-Droopy-Mega"], neu


def test_das_stein_echo_nimmt_keine_grundform_und_keine_fremde_mega(roster_modul):
    """Gegenrichtung: eine Mega, die der Pokedex aus einer ANDEREN Quelle
    fuehrt (nicht in smogonKeys), kommt nicht doppelt; und eine Grundform
    in smogonKeys darf die Mega-Eintraege nicht aus dem Abgleich nehmen."""
    smogon = {"Absol-Mega": {"baseStats": {"hp": 1}}}
    usage = _stein_usage(absol=("Absolite", 40))
    dex = {"entries": [{"en": "Mega Absol", "meta": {"slug": "absol"}}]}
    letzte = {"_meta": {"aus_stein": ["Lucario-Mega-Z"]},
              "smogonKeys": ["Absol", "Lucario", "Lucario-Mega-Z"]}
    echo = roster_modul.stein_echo(letzte)
    assert echo == ["Lucario-Mega-Z"], echo
    assert roster_modul.megas_aus_steinen(set(), smogon, usage, dex, eigene=echo) == []


def test_main_reicht_das_stein_echo_weiter(roster_modul):
    """main() muss stein_echo benutzen, nicht nur aus_stein (Verhalten oben,
    hier nur die Verdrahtung)."""
    import inspect
    import re as _re
    quelle = inspect.getsource(roster_modul.main)
    ohne = "\n".join(_re.sub(r"#.*", "", z) for z in quelle.splitlines())
    assert len(ohne) > len(quelle) * 0.3
    assert "eigene=stein_echo(" in ohne
