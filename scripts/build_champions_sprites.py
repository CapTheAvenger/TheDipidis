#!/usr/bin/env python3
"""Spiegelt die Pokémon-Champions-Icons von PokeWiki nach images/champions/.

WARUM ES DIESES SKRIPT GIBT

Bis zum 31.08.2026 kamen die Sprites der Champions-Ansichten von
r2.limitlesstcg.net. Zwei Probleme:

  1. Fuer NEUN Champions-eigene Mega-Formen liefert Limitless gar nichts
     (Glimmora, Scovillain, Raichu X, Raichu Y, Staraptor, Golurk,
     Crabominable, Meowstic, Chimecho). Sieben Schreibweisen und fuenf
     Verzeichnisse geprueft — die Bilder existieren dort nicht.
  2. Limitless liefert die Sprites der HAUPTREIHE in 35–41 px. Die Side
     Quest bildet aber Pokémon Champions nach, und PokeWiki fuehrt genau
     dafuer eigene Icons ("CMP") in 128 px.

PokeWiki hat alle 292. Der Betreiber hat entschieden, sie zu SPIEGELN
statt zu verlinken: das belastet kein ehrenamtliches Wiki mit jedem
Seitenaufruf, und eine Umbenennung dort kann uns die Bilder nicht mehr
still wegnehmen (der MediaWiki-Pfad haengt am Dateinamen, siehe unten).

RECHTLICHES, unverkuerzt: Die Icons stehen NICHT unter CC-BY-SA — das
gilt nur fuer den Wiki-Text. PokeWiki fuehrt sie als Bildzitat nach
§ 51 UrhG; Rechteinhaber ist The Pokémon Company / Nintendo / GAME FREAK.
PokeWiki kann daran nichts einraeumen, und dieses Skript behauptet das
auch nicht. Es haelt nur fest, woher jede Datei stammt, damit die
Herkunft nachvollziehbar bleibt.

WIE DIE ADRESSE ZUSTANDE KOMMT

MediaWiki legt Dateien unter /images/<h[0]>/<h[0:2]>/<Dateiname> ab,
wobei h der MD5 des Dateinamens ist. Der Pfad ist also BERECHENBAR —
keine Hash-Liste noetig, anders als bei pokebase, dessen Adressen
undurchsichtige Zufalls-IDs sind.

Der Dateiname folgt "Pokémon-Icon_<dex><form>_CMP.png". Das Formkuerzel
ist am 31.08.2026 fuer jeden einzelnen Eintrag im Browser geprueft
worden (Bild geladen = Datei existiert), nicht geraten:

  Grundform          ''      z. B. 887      (Dragapult)
  Mega               'm1'    z. B. 376m1    (Mega Metagross)
  Mega X / Mega Y    'm1'/'m2'   026m1/026m2
  eine Alternativform 'a'    z. B. 038a (Alola-Vulnona), 080a (Galar-Lahmus)

PokeWiki nummeriert Formen also DURCH und kodiert keine Region. Wo
mehrere Alternativformen existieren, entscheidet die Reihenfolge — und
die wird nicht geraten, sondern steht unten in FORM_UEBERSTEUERUNG, je
mit der Quelle, aus der sie belegt ist.

AUFRUF
  python3 scripts/build_champions_sprites.py            # nur Fehlendes
  python3 scripts/build_champions_sprites.py --force    # alles neu
  python3 scripts/build_champions_sprites.py --pruefen  # nichts laden,
                                                        # nur Bestand melden
"""

import argparse
import hashlib
import json
import os
import re
import sys
import time
import urllib.parse
import urllib.request

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.dirname(HERE)
DEX_PATH = os.path.join(ROOT, "data", "champions_pokedex.json")
BILD_DIR = os.path.join(ROOT, "images", "champions")
MANIFEST = os.path.join(ROOT, "data", "champions_sprites.json")

WIKI = "https://www.pokewiki.de"
DATEI_MUSTER = "Pokémon-Icon_{key}_CMP.png"
UA = ("TheDipidis-Sprite-Mirror/1.0 (+https://thedipidis.app; "
      "einmaliger Abgleich, kein Dauerabruf)")
PAUSE_S = 0.35          # freundlich zum Wiki: gut drei Abrufe je Sekunde
ERWARTETE_KANTE = 128   # alle CMP-Icons sind 128x128

# ── Formkuerzel, die sich nicht aus der Regel ergeben ──────────────
#
# Jede Zeile ist einzeln belegt. Ohne Beleg gehoert hier nichts hinein:
# ein falsches Kuerzel liefert ein Bild, das laedt und trotzdem das
# falsche Pokémon zeigt — der teuerste Fehler, den diese Datei machen
# kann.
# AUSGESCHIEDEN — Formen, die der Kader NICHT MEHR fuehrt
# ---------------------------------------------------------------------
# Ein Verlust ist ein Befund, kein Aufraeumen. Wer eine Zeile aus
# FORM_UEBERSTEUERUNG einfach loescht, weil sie ins Leere zeigt,
# vernichtet die nachgeschlagene Quelle — und beim naechsten Auftauchen
# der Form schlaegt sie jemand erneut nach.
#
# Deshalb wandert der Schluessel hierher, mit Datum und Beleg. Die
# Pruefung in tests/python/test_champions_sprites.py haelt das in BEIDE
# Richtungen: ein Name hier darf nicht im Pokedex stehen, und ein
# verwaister Name in FORM_UEBERSTEUERUNG muss hier stehen.
AUSGESCHIEDEN = {
    # 13.09.2026 stand hier Rotom (Heat): pokebase.app hatte die Form aus
    # dem Kader genommen. Am 17.09.2026 war sie zurueck.
    #
    # 25.09.2026, frueh: acht Alternativformen kamen hierher, weil der
    # Pokedex sie nicht mehr fuehrte (319 Eintraege, Deploy 3048).
    # 25.09.2026, spaeter am selben Tag: der naechtliche
    # `champions-usage refresh` um 05:14 UTC schrieb einen Pokedex mit
    # 343 Eintraegen — alle acht wieder da. Innerhalb von Stunden hin
    # und zurueck.
    #
    # DARAUS DIE LEHRE, DIE JETZT IM CODE STEHT (siehe den Block ueber
    # FORM_UEBERSTEUERUNG): ein nachgeschlagener Schluessel, auf den der
    # Kader gerade nicht zeigt, ist KEIN Fehler. Er wird nicht mehr
    # umgeraeumt. Diese Liste bleibt deshalb leer und existiert nur noch
    # fuer den Fall, dass eine Form aus einem ANDEREN Grund als dem
    # Kaderatmen verschwindet — dann gehoert sie mit Datum und Beleg
    # hierher.
}

# DER KADER ATMET — EINE UEBERSTEUERUNG, DIE INS LEERE ZEIGT, IST KEIN
# FEHLER (25.09.2026)
#
# data/champions_pokedex.json wird aus Nutzungsdaten neu gebaut. Am
# 25.09.2026 fuehrte er um 04:11 UTC 319 Eintraege und um 05:14 UTC 343 —
# dieselben acht Alternativformen waren erst weg und dann wieder da.
#
# Eine Tabelle, die jede Abweichung davon verbietet, faellt bei JEDEM
# dieser Atemzuege um: erst rot, weil ein Schluessel ins Leere zeigt
# (Deploy 3048), dann rot, weil er zurueck muss. Zweimal Stillstand,
# ohne dass irgendjemand etwas kaputtgemacht hat. Genau der Fall aus
# CLAUDE.md: „eine Regel gehoert an ihre Bedingung".
#
# Die Bedingung, die wir wirklich meinen, ist nicht „jeder Schluessel
# hat gerade einen Eintrag", sondern:
#
#   1. Jeder Eintrag im Pokedex bekommt EINEN Schluessel   -> harter Fehler
#   2. Keine zwei Eintraege teilen sich ein Bild            -> harter Fehler
#   3. Kein nachgeschlagener Schluessel geht verloren       -> harter Fehler
#   4. Ein Schluessel ohne aktuellen Eintrag                -> Nachschlagewerk
#
# Punkt 4 ist das, was diese Tabelle IST: ein Nachschlagewerk. Ein
# ungenutzter Eintrag darin richtet keinen Schaden an — er wartet. Wer
# ihn loeschte, muesste ihn beim naechsten Atemzug erneut nachschlagen.
FORM_UEBERSTEUERUNG = {
    # Kaderatmen 25.09.2026 (siehe oben): erst weg, Stunden spaeter
    # zurueck. Die Schluessel bleiben hier stehen, egal welchen Stand
    # der Pokedex gerade hat.
    "Gourgeist (Large)":     "711b",   # Riesen-Irrbis
    "Gourgeist (Small)":     "711a",   # Klein-Irrbis
    "Gourgeist (Super)":     "711c",   # Super-Irrbis
    "Lycanroc (Midnight)":   "745a",   # Wolwerock Nachtform
    "Rotom (Fan)":           "479d",   # Wirbel-Rotom
    "Rotom (Frost)":         "479c",   # Frost-Rotom
    "Squawkabilly (Yellow)": "931b",   # Krawalloro gelb
    "Toxtricity (Low-Key)":  "849a",   # Riffex Tiefton-Form
    # SC-36 (17.10.2026): kam am 15.10. aus pokebase.app in den Kader.
    # pokewiki.de/Durengard/Sprites_und_3D-Modelle, alt-Text der CMP-Icons:
    #   681 Durengard (Schildform)   681a Durengard (Klingenform)
    "Aegislash (Blade)":     "681a",   # Durengard Klingenform

    # pokewiki.de/Liste_der_Pokémon_in_Pokémon_Champions nennt die drei
    # Varianten namentlich; die Farben der Icons bestaetigen es
    # (a schlicht, b rote Hoerner, c blaue Hoerner).
    "Paldean Tauros (Combat Breed)": "128a",   # Gefechtvariante
    "Paldean Tauros (Blaze Breed)":  "128b",   # Flammenvariante
    "Paldean Tauros (Aqua Breed)":   "128c",   # Flutenvariante
    # ── ROTOM, alle fuenf Geraeteformen (nachgeschlagen 17.09.2026) ──
    #
    # pokewiki.de/Rotom/Sprites_und_3D-Modelle fuehrt sechs CMP-Icons.
    # Die Zuordnung steht NICHT in der Reihenfolge, sondern im `alt`-Text
    # des jeweiligen Bildes — so wurde sie auch gelesen:
    #
    #   479  Rotom          479a Hitze-Rotom   479b Wasch-Rotom
    #   479c Frost-Rotom    479d Wirbel-Rotom  479e Schneid-Rotom
    #
    # ANLASS: die vier fehlenden Formen kamen am 17.09.2026 in den Kader
    # („es sind nicht alle Rotoms waehlbar beim Gegner gerade gesehen").
    # Ohne Eintrag hier haette schluessel() fuer jede None geliefert und
    # der Spiegel haette abgebrochen.
    # ── NIGIRAGI und QUAJUTSU (WZ-55, 04.12.2026) ──────────────────────
    # pokewiki.de/Nigiragi/Sprites_und_3D-Modelle, alt-Text der CMP-Icons:
    #   978 (Gebogene Form)  978a (Haengende Form)  978b (Gestreckte Form)
    #   978m1 "Mega-Nigiragi (Gebogene Form)" — UND dieselbe Datei 978m1
    #   noch einmal mit alt "Mega-Nigiragi (Haengende Form)"; fuer die
    #   Gestreckte Mega-Form fuehrt die Seite kein Icon. Zwei Formen, eine
    #   Datei: die Haengende und die Gestreckte Mega-Form bekommen deshalb
    #   KEIN Bild (None -> _meta.ohne_bild), statt das der Gebogenen zu
    #   zeigen. Dasselbe fuer Quajutsu (Freundschaftsakt): pokewiki.de/
    #   Quajutsu/Sprites_und_3D-Modelle zeigt dafuer die Datei 658 der
    #   Grundform.
    "Tatsugiri (Droopy)":      "978a",
    "Tatsugiri (Stretchy)":    "978b",
    "Mega Tatsugiri":          "978m1",
    "Mega Tatsugiri (Droopy)": None,
    "Mega Tatsugiri (Stretchy)": None,
    "Greninja (Bond)":         None,
    "Rotom (Heat)":  "479a",                   # Hitze-Rotom
    "Rotom (Wash)":  "479b",                   # Wasch-Rotom
    "Rotom (Mow)":   "479e",                   # Schneid-Rotom
    # ── PUMPDJINN, drei Groessen (pokewiki.de/Pumpdjinn/Sprites…) ─────
    # 711 Mittelgrosse Sorte (unsere Grundform), 711a Kleine,
    # 711b Grosse, 711c Extragrosse Sorte — ebenfalls aus dem alt-Text.
    # ── RIFFEX (pokewiki.de/Riffex/Sprites_und_3D-Modelle) ───────────
    # 849 Hoch-Form (unsere Grundform), 849a Tief-Form.
    # ── KRAWALLORO (pokewiki.de/Krawalloro/Sprites_und_3D-Modelle) ───
    # 931 Gruengefiedert (unsere Grundform), 931a Blaugefiedert,
    # 931b Gelbgefiedert, 931c Weissgefiedert. Champions fuehrt neben
    # der Grundform nur die gelbe.
    # pokewiki.de/Wolwerock/Sprites_und_3D-Modelle:
    # 745 Tagform, 745a Nachtform, 745b Zwielichtform.
    # Die Nachtform kam am 17.09.2026 in den Kader; ihr Schluessel stand
    # seit dem 31.08. in diesem Kommentar, nur nicht in der Tabelle.
    "Lycanroc (Dusk)": "745b",
    # pokewiki.de/Floette: 670e = Ewigbluetler. Fuer Champions gibt es
    # dort NUR 670e und 670m1 — keine gewoehnliche Floette. Das deckt
    # sich mit der Werte-Korrektur in build_champions_pokedex.py.
    "Floette": "670e",
    # ── MEGA-Z (12.09.2026) ────────────────────────────────────────
    # Der Wochenlauf hat drei Eintraege "(Mega-Z)" in den Pokedex
    # geschrieben. Es sind eigene Formen, keine Dubletten: Absol
    # (Mega-Z) ist Unlicht/Geist, das gewoehnliche Mega Absol
    # Unlicht/Fee; Garchomp (Mega-Z) ist reiner Drache, Mega Garchomp
    # Drache/Boden.
    #
    # QUELLE, vom Betreiber genannt: pokewiki.de. Er hat den Schluessel
    # an einem Beispiel belegt —
    #   https://www.pokewiki.de/Lucario/Sprites_und_3D-Modelle
    #   .../Pok%C3%A9mon-Icon_448m2_CMP.png
    # also Dexnummer + "m2" fuer die zweite Mega-Form. Dasselbe Muster
    # benutzt schluessel() schon fuer Mega Y (siehe unten); fuer diese
    # drei gibt es kein X/Y, ihre gewoehnliche Mega-Form traegt m1.
    #
    # Geraten ist hier nichts: das Skript laedt jede Datei und bricht
    # ab, wenn sie fehlt — ein falscher Schluessel faellt sofort auf.
    "Garchomp (Mega-Z)": "445m2",
    "Lucario (Mega-Z)":  "448m2",
    "Absol (Mega-Z)":    "359m2",
}

REGION_PRAEFIX = ("Alolan ", "Galarian ", "Hisuian ", "Paldean ")


def schluessel(e):
    """Pokédex-Eintrag -> PokeWiki-Formschluessel, z. B. '376m1'."""
    en = e["en"]
    if en in FORM_UEBERSTEUERUNG:
        return FORM_UEBERSTEUERUNG[en]
    dex = "%03d" % int(e["dex"])
    if en.startswith("Mega "):
        if en.endswith(" X"):
            return dex + "m1"
        if en.endswith(" Y"):
            return dex + "m2"
        return dex + "m1"
    if en.startswith(REGION_PRAEFIX):
        return dex + "a"
    # ── GESCHLECHTSFORMEN (15.09.2026) ─────────────────────────────
    #
    # Nachgeschlagen, nicht geraten — dieselbe Quelle wie fuer jeden
    # anderen Schluessel hier, je Art einzeln geoeffnet:
    #   pokewiki.de/Salmagnis/Sprites_und_3D-Modelle  902  / 902a
    #   pokewiki.de/Servol/Sprites_und_3D-Modelle     876  / 876a
    #   pokewiki.de/Psiaugon/Sprites_und_3D-Modelle   678  / 678a  (+678m1)
    # Die weibliche Form traegt also dasselbe "a" wie eine Regionalform.
    #
    # Das ist nur solange gefahrlos, wie eine Art nicht BEIDES hat —
    # sonst zeigten zwei Eintraege dasselbe Bild. Auf Verdacht verlassen
    # wird sich darauf nicht: test_keine_zwei_eintraege_teilen_sich_ein_bild
    # faellt in dem Fall um, und dann gehoert der Fall in
    # FORM_UEBERSTEUERUNG. Heute trifft es keine der drei Arten.
    if e.get("form") == "Geschlecht":
        return dex + "a"
    if "(" in en:
        # Eine Klammerform ohne Eintrag oben waere geraten. Lieber laut
        # abbrechen als ein plausibles falsches Bild spiegeln.
        return None
    return dex


def datei_name(key):
    return DATEI_MUSTER.format(key=key)


def quelle(key):
    fn = datei_name(key)
    h = hashlib.md5(fn.encode("utf-8")).hexdigest()
    return f"{WIKI}/images/{h[0]}/{h[0:2]}/" + urllib.parse.quote(fn)


def lokal_name(en):
    """Stabiler eigener Dateiname — unabhaengig von fremden Slugs."""
    return re.sub(r"-+", "-", re.sub(r"[^a-z0-9]+", "-", en.lower())).strip("-")


def png_masse(b):
    """(Breite, Hoehe) aus dem IHDR, oder None wenn es kein PNG ist."""
    if len(b) < 24 or b[:8] != b"\x89PNG\r\n\x1a\n" or b[12:16] != b"IHDR":
        return None
    return (int.from_bytes(b[16:20], "big"), int.from_bytes(b[20:24], "big"))


def hole(url):
    req = urllib.request.Request(url, headers={"User-Agent": UA})
    with urllib.request.urlopen(req, timeout=30) as r:
        return r.read()


def luecken_fortschreiben(sprites, eintraege, alt, heute):
    """Die Pokedex-Eintraege ohne gespiegeltes Bild — BENANNT und DATIERT.

    ANLASS (29.09.2026). Eine neue Art im Pokedex (der Nachtlauf
    champions-usage-refresh nimmt sie auf) hat in der Regel noch kein Bild:
    gespiegelt wird nur von Hand (champions-sprites.yml). Bis heute verlangte
    tests/nebenbereiche/unit/test-champions-sprites.js eine LEERE Liste im
    Testcode — die neue Art machte den Test rot und hielt seit dem 29.09.
    (Tor vor dem Push) den ganzen Champions-Nachtlauf an. Gemessen mit einer
    Probe-Art im Pokedex: 2 Zusicherungen rot.

    Die Regel aus CLAUDE.md: eine geduldete Luecke steht in den DATEN, mit
    Datum, und die Liste wird in beide Richtungen geprueft. Hier: jeder
    Eintrag ohne Bild steht in _meta.ohne_bild mit dem Tag, an dem er zuerst
    ohne Bild gesehen wurde; bekommt er ein Bild, faellt er heraus. Das
    Frontend zeigt bis dahin den Ersatz (championsSprite.ersatz).
    """
    alt = alt if isinstance(alt, dict) else {}
    raus = {}
    for e in eintraege:
        en = e["en"]
        if en in sprites:
            continue
        raus[en] = alt.get(en) or heute
    return dict(sorted(raus.items()))


def nur_luecken():
    """--nur-luecken: ohne Netz, nur _meta.ohne_bild im Manifest nachziehen."""
    import datetime as _dt
    with open(DEX_PATH, encoding="utf-8") as f:
        eintraege = json.load(f)["entries"]
    with open(MANIFEST, encoding="utf-8") as f:
        daten = json.load(f)
    meta = daten.setdefault("_meta", {})
    heute = _dt.datetime.now(_dt.timezone.utc).date().isoformat()
    neu = luecken_fortschreiben(daten.get("sprites") or {}, eintraege,
                                meta.get("ohne_bild"), heute)
    if neu == (meta.get("ohne_bild") or {}) and "ohne_bild" in meta:
        print(f"champions_sprites.json: {len(neu)} Eintraege ohne Bild, unveraendert")
        return 0
    meta["ohne_bild"] = neu
    with open(MANIFEST, "w", encoding="utf-8") as f:
        json.dump(daten, f, ensure_ascii=False, indent=1)
        f.write("\n")
    if neu:
        print("::warning::Champions-Pokedex: %d Eintrag/Eintraege ohne gespiegeltes "
              "Bild (benannt in data/champions_sprites.json, _meta.ohne_bild): %s — "
              "champions-sprites.yml von Hand starten" % (len(neu), ", ".join(neu)))
    else:
        print("champions_sprites.json: jeder Pokedex-Eintrag hat ein Bild")
    return 0


def main():
    if "--nur-luecken" in sys.argv[1:]:
        return nur_luecken()
    ap = argparse.ArgumentParser()
    ap.add_argument("--force", action="store_true",
                    help="auch bereits vorhandene Dateien neu laden")
    ap.add_argument("--pruefen", action="store_true",
                    help="nichts laden, nur Bestand und Zuordnung melden")
    args = ap.parse_args()

    with open(DEX_PATH, encoding="utf-8") as f:
        dex = json.load(f)
    eintraege = dex["entries"]

    os.makedirs(BILD_DIR, exist_ok=True)

    # SC-36 (17.10.2026): hier stieg der Lauf aus, sobald EIN Eintrag keine
    # belegte Formzuordnung hatte — dann bekam auch keiner der anderen sein
    # Bild. Am 15.10. kam „Aegislash (Blade)" aus der Quelle in den Pokedex.
    # Geraten wird weiter nichts: ein Eintrag ohne Zuordnung wird NICHT
    # gespiegelt, sondern steht in _meta.ohne_bild (benannt, datiert), bis
    # jemand den Schluessel MIT Quelle in FORM_UEBERSTEUERUNG eintraegt.
    ohne_regel = [e["en"] for e in eintraege if schluessel(e) is None]
    if ohne_regel:
        print("::warning::Champions-Sprites: keine belegte Formzuordnung fuer "
              + ", ".join(ohne_regel) + " — nicht gespiegelt, steht in "
              "_meta.ohne_bild. Eintrag in FORM_UEBERSTEUERUNG ergaenzen — MIT Quelle.")
    eintraege = [e for e in eintraege if schluessel(e) is not None]

    # Zwei Eintraege duerfen nie auf dieselbe Datei zeigen.
    belegt = {}
    for e in eintraege:
        k = schluessel(e)
        if k in belegt:
            print(f"FEHLER: {e['en']} und {belegt[k]} zeigen beide auf {k}",
                  file=sys.stderr)
            return 1
        belegt[k] = e["en"]

    manifest = {}
    neu = uebersprungen = 0
    fehler = []

    for e in eintraege:
        key = schluessel(e)
        lok = lokal_name(e["en"]) + ".png"
        pfad = os.path.join(BILD_DIR, lok)
        url = quelle(key)
        eintrag = {"datei": "images/champions/" + lok,
                   "formschluessel": key, "quelle": url}

        if os.path.exists(pfad) and not args.force:
            with open(pfad, "rb") as f:
                masse = png_masse(f.read(32))
            if masse:
                eintrag["breite"], eintrag["hoehe"] = masse
                eintrag["bytes"] = os.path.getsize(pfad)
                manifest[e["en"]] = eintrag
                uebersprungen += 1
                continue

        if args.pruefen:
            fehler.append(f"{e['en']}: Datei fehlt ({lok})")
            continue

        try:
            roh = hole(url)
        except Exception as ex:  # noqa: BLE001
            fehler.append(f"{e['en']}: Abruf fehlgeschlagen ({ex}) — {url}")
            time.sleep(PAUSE_S)
            continue

        masse = png_masse(roh)
        if not masse:
            fehler.append(f"{e['en']}: Antwort ist kein PNG ({len(roh)} Bytes) — {url}")
            time.sleep(PAUSE_S)
            continue
        if masse != (ERWARTETE_KANTE, ERWARTETE_KANTE):
            # Eine abweichende Groesse ist kein Weltuntergang, aber sie
            # gehoert gemeldet statt still uebernommen.
            print(f"WARN: {e['en']} ist {masse[0]}x{masse[1]}, erwartet "
                  f"{ERWARTETE_KANTE}x{ERWARTETE_KANTE}")

        with open(pfad, "wb") as f:
            f.write(roh)
        eintrag["breite"], eintrag["hoehe"] = masse
        eintrag["bytes"] = len(roh)
        manifest[e["en"]] = eintrag
        neu += 1
        time.sleep(PAUSE_S)

    if fehler:
        print("\nFEHLER bei %d Eintraegen:" % len(fehler), file=sys.stderr)
        for z in fehler:
            print("  " + z, file=sys.stderr)
        return 1

    gesamt = sum(v["bytes"] for v in manifest.values())
    import datetime as _dt
    heute = _dt.datetime.now(_dt.timezone.utc).date().isoformat()
    try:
        with open(MANIFEST, encoding="utf-8") as f:
            alt_luecken = (json.load(f).get("_meta") or {}).get("ohne_bild") or {}
    except (OSError, ValueError):
        alt_luecken = {}
    with open(MANIFEST, "w", encoding="utf-8") as f:
        json.dump({
            "_meta": {
                "zweck": "Pokémon-Champions-Icons, gespiegelt nach images/champions/. "
                         "Eine Zeile je Pokédex-Eintrag, mit der Adresse, aus der "
                         "die Datei stammt.",
                "quelle": WIKI + "/Liste_der_Pok%C3%A9mon_in_Pok%C3%A9mon_Champions",
                "rechte": "Die Icons sind Spiel-Screenshots. Rechteinhaber: "
                          "The Pokémon Company / Nintendo / GAME FREAK. PokeWiki "
                          "fuehrt sie als Bildzitat nach § 51 UrhG; die dortige "
                          "CC-BY-SA-Lizenz gilt nur fuer den Wiki-Text, nicht "
                          "fuer diese Bilder.",
                "erzeuger": "scripts/build_champions_sprites.py",
                "anzahl": len(manifest),
                "bytes": gesamt,
                # Nach einem vollstaendigen Lauf stehen hier nur noch die
                # Eintraege ohne belegte Formzuordnung (SC-36), mit dem Tag,
                # an dem sie zuerst ohne Bild gesehen wurden.
                "ohne_bild": luecken_fortschreiben(manifest, dex["entries"],
                                                   alt_luecken, heute),
            },
            "sprites": manifest,
        }, f, ensure_ascii=False, indent=1)
        f.write("\n")

    print(f"{len(manifest)} Icons ({neu} neu geladen, {uebersprungen} schon da), "
          f"{gesamt/1024:.0f} KB gesamt")
    print(f"Manifest: {MANIFEST}")
    return 0


if __name__ == "__main__":
    sys.exit(main())
