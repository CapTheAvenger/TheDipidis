#!/usr/bin/env python3
"""data/pokemon_go_liste.json — welche Arten in Pokemon GO verfuegbar sind.

QUELLE: https://www.pokewiki.de/Liste_der_Pokémon_in_Pokémon_GO
Vom Betreiber am 09.09.2026 ausdruecklich als Quelle benannt. Dieselbe
Domain, aus der schon die Champions-Icons kommen (data/champions_sprites.json).

DIE QUELLE WARNT VOR SICH SELBST. Oben auf der Seite steht ein Kasten:

    "Dieser Artikel ist seit Anfang 2026 veraltet. [...] Es fehlen nicht
     nur Aktualisierungen, es befinden sich auch einige Fehler innerhalb
     der Liste."

Solange dieser Kasten dasteht, gilt fuer Arten, die nur PokeWiki fuehrt:

  * Ein Treffer heisst "war Anfang 2026 in GO verfuegbar" — das haelt,
    weil GO Arten praktisch nie wieder entfernt.
  * KEIN Treffer heisst "steht nicht in dieser Liste (Stand Anfang
    2026)", NICHT "gibt es in GO nicht". Alles ab 2026 fehlt hier
    systematisch.

Ein hartes Nein waere aus dieser Datei nicht belegbar, und deshalb darf
die Oberflaeche keines anzeigen. Der Test
tests/unit/test-champions-raster.js haelt genau das fest.

NACHTRAG UI-171 (04.12.2026, Hausi: "dass musst du bitte automatisch
machen"): die Liste vereinigt jetzt DREI Quellen, jede fail-soft fuer
sich — PokeWiki, pogoapi.net/released_pokemon.json und LeekDuck
(shiny/pms.json, jede Art und Regionalform mit veroeffentlichtem Shiny
ist in GO). Gemessen 04.12.2026: pogoapi 937 Arten, fehlen dort aber
u. a. Toxel (Shiny seit 11/2024); PokeWiki 903, als veraltet markiert.
Keine Quelle allein ist aktuell, die Vereinigung schon eher. Der
Warnkasten der PokeWiki wird nicht mehr abgelegt und nicht angezeigt;
welche Quelle was beitraegt, steht in _meta.quellen.

Netz: pokewiki blockt allgemeine Bots; hier laeuft es wie beim
Sprite-Scraper mit Browser-Kennung in CI. Fail-soft — schlaegt der Lauf
fehl, bleibt die eingecheckte Datei stehen.
"""

import json
import os
import re
import sys
import urllib.request

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.dirname(HERE)
AUS = os.path.join(ROOT, "data", "pokemon_go_liste.json")

URL = ("https://www.pokewiki.de/"
       "Liste_der_Pok%C3%A9mon_in_Pok%C3%A9mon_GO")
UA = {"User-Agent": "Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 "
                    "(KHTML, like Gecko) Chrome/124 Safari/537.36"}

# Die Regionalformen, die im Champions-Roster vorkommen. Andere Formen
# der Seite (Rotom-Varianten, Wetterformen, Umhaenge) sind fuer das
# Raster ohne Belang und werden nicht gefuehrt.
REGIONEN = {
    "Alola-Form": "alola",
    "Galar-Form": "galar",
    "Hisui-Form": "hisui",
    "Paldea-Form": "paldea",
    "Gefechtvariante": "paldea",
    "Flammenvariante": "paldea",
    "Flutenvariante": "paldea",
}

MINDESTZEILEN = 800  # gemessen 09.09.2026: 1068

HOECHSTENS_NEU = 160   # groesste Generation: 156 Arten (Einall)
POGOAPI_URL = "https://pogoapi.net/api/v1/released_pokemon.json"
LEEKDUCK_URL = "https://leekduck.com/shiny/pms.json"
POGOAPI_MINDEST = 800   # gemessen 04.12.2026: 937
LEEKDUCK_MINDEST = 800  # gemessen 04.12.2026: 1513 Eintraege

# LeekDuck-Formkennung (aa_fn ".fALOLA" usw.) -> unser Regionsschluessel
LEEK_REGION = {
    "ALOLA": "alola", "GALARIAN": "galar", "HISUIAN": "hisui",
    "PALDEA": "paldea", "PALDEA_AQUA": "paldea", "PALDEA_BLAZE": "paldea",
    "PALDEA_COMBAT": "paldea",
}


def _hole(url):
    req = urllib.request.Request(url, headers=UA)
    with urllib.request.urlopen(req, timeout=60) as r:
        return r.read().decode("utf-8", "replace")


def _entkerne(html):
    """Grobe Textfassung einer Tabellenzelle."""
    t = re.sub(r"<[^>]+>", "\n", html)
    t = (t.replace("&nbsp;", " ").replace("&amp;", "&")
          .replace("&#160;", " ").replace("&quot;", '"'))
    return re.sub(r"\s+", " ", t).strip()


def zerlege(html):
    """Die eine grosse sortierbare Tabelle der Seite auslesen."""
    warnung = ""
    m = re.search(r'<table[^>]*class="[^"]*veraltet[^"]*"[^>]*>(.*?)</table>',
                  html, re.S)
    if m:
        warnung = _entkerne(m.group(1))

    tabellen = re.findall(r"<table[^>]*>(.*?)</table>", html, re.S)
    beste, meiste = None, 0
    for t in tabellen:
        n = t.count("<tr")
        if n > meiste:
            beste, meiste = t, n
    if not beste:
        raise ValueError("keine Tabelle auf der Seite gefunden")

    basis, formen = set(), {}
    for zeile in re.findall(r"<tr[^>]*>(.*?)</tr>", beste, re.S):
        zellen = re.findall(r"<t[hd][^>]*>(.*?)</t[hd]>", zeile, re.S)
        if len(zellen) < 3:
            continue
        nr = _entkerne(zellen[0])
        if not re.fullmatch(r"\d{1,4}", nr):
            continue
        dex = int(nr)
        roh = _entkerne(zellen[2])
        klammer = re.search(r"\(([^)]+)\)", roh)
        form = klammer.group(1).strip() if klammer else ""
        if not form:
            basis.add(dex)
        elif form in REGIONEN:
            formen.setdefault(REGIONEN[form], set()).add(dex)
    return basis, formen, warnung


def lies_pogoapi(daten):
    """pogoapi released_pokemon.json -> Menge der Dex-Nummern."""
    if not isinstance(daten, dict):
        raise ValueError("pogoapi: Wurzel ist kein Objekt")
    out = set()
    for k, v in daten.items():
        nr = (v or {}).get("id", k) if isinstance(v, dict) else k
        try:
            out.add(int(nr))
        except (TypeError, ValueError):
            continue
    return out


def lies_leekduck(daten, heute):
    """LeekDuck shiny/pms.json -> (Grundformen, {region: Dex}).

    Nur Eintraege mit released_date <= heute: die Liste fuehrt auch
    angekuendigte Termine (gemessen 04.12.2026: bis 2027/02/13)."""
    if not isinstance(daten, list):
        raise ValueError("LeekDuck: Wurzel ist keine Liste")
    basis, formen = set(), {}
    for e in daten:
        if not isinstance(e, dict):
            continue
        tag = str(e.get("released_date") or "").replace("/", "-")[:10]
        if not tag or tag > heute:
            continue
        try:
            dex = int(e.get("dex"))
        except (TypeError, ValueError):
            continue
        basis.add(dex)
        fn = str(e.get("aa_fn") or "")
        m = re.search(r"\.f([A-Z_]+?)(?:_STANDARD)?(?:\.|$)", fn)
        if m and m.group(1) in LEEK_REGION:
            formen.setdefault(LEEK_REGION[m.group(1)], set()).add(dex)
    return basis, formen


def vereinige(teile):
    """teile: {name: (basis, formen)} -> (basis, formen, je Quelle Zahlen)."""
    basis, formen, je = set(), {}, {}
    for name, (b, f) in teile.items():
        basis |= b
        for k, v in f.items():
            formen.setdefault(k, set()).update(v)
        je[name] = len(b)
    return basis, formen, je


def baue(holen=_hole, heute=None, bestand=None):
    from datetime import datetime, timezone
    heute = heute or datetime.now(timezone.utc).strftime("%Y-%m-%d")
    teile, fehler = {}, {}
    try:
        b, f, _ = zerlege(holen(URL))
        if len(b) < MINDESTZEILEN:
            raise ValueError(f"nur {len(b)} Grundformen (mind. {MINDESTZEILEN})")
        teile["pokewiki"] = (b, f)
    except Exception as e:  # noqa: BLE001 — jede Quelle fail-soft
        fehler["pokewiki"] = str(e)
    try:
        b = lies_pogoapi(json.loads(holen(POGOAPI_URL)))
        if len(b) < POGOAPI_MINDEST:
            raise ValueError(f"nur {len(b)} Arten (mind. {POGOAPI_MINDEST})")
        teile["pogoapi"] = (b, {})
    except Exception as e:  # noqa: BLE001
        fehler["pogoapi"] = str(e)
    try:
        roh = json.loads(holen(LEEKDUCK_URL))
        if not isinstance(roh, list) or len(roh) < LEEKDUCK_MINDEST:
            raise ValueError("zu wenige Eintraege")
        teile["leekduck"] = lies_leekduck(roh, heute)
    except Exception as e:  # noqa: BLE001
        fehler["leekduck"] = str(e)
    # Weil nichts wieder verschwindet, bliebe auch ein Quellenfehler fuer immer:
    # eine Quelle, die auf einmal mehr als eine ganze Generation neu meldet, zaehlt nicht.
    alt = {int(d) for d in (bestand or {}).get("basis") or []}
    if len(alt) >= MINDESTZEILEN:
        for name in list(teile):
            neu = len(teile[name][0] - alt)
            if neu > HOECHSTENS_NEU:
                fehler[name] = f"{neu} neue Arten auf einmal, nicht glaubhaft"
                del teile[name]
    if not teile:
        raise ValueError("keine Quelle lieferbar: " + "; ".join(
            f"{k}: {v}" for k, v in fehler.items()))
    # In GO wird praktisch nie eine Art entfernt: was schon belegt war, bleibt,
    # auch wenn heute die Quelle ausfaellt, die es allein fuehrte.
    if bestand:
        teile["bestand"] = (
            {int(d) for d in bestand.get("basis") or []},
            {k: {int(d) for d in v} for k, v in (bestand.get("regional") or {}).items()})
    basis, formen, je = vereinige(teile)
    if len(basis) < MINDESTZEILEN:
        raise ValueError(f"nur {len(basis)} Grundformen vereinigt")
    return {
        "_meta": {
            "zweck": "Arten, die in Pokemon GO verfuegbar sind — Vereinigung "
                     "mehrerer Quellen, taeglich neu.",
            "quellen": {
                "pokewiki": URL, "pogoapi": POGOAPI_URL,
                "leekduck": LEEKDUCK_URL,
            },
            "je_quelle": je,
            "ausgefallen": fehler,
            "stand": heute,
            "lesart_treffer": "mindestens eine Quelle fuehrt die Art in GO",
            "lesart_kein_treffer": "keine der Quellen fuehrt sie — kein "
                                   "sicherer Beleg, dass es sie in GO nicht "
                                   "gibt",
            "grundformen": len(basis),
            "regionalformen": {k: len(v) for k, v in sorted(formen.items())},
        },
        "basis": sorted(basis),
        "regional": {k: sorted(v) for k, v in sorted(formen.items())},
    }


def main():
    try:
        with open(AUS, encoding="utf-8") as f:
            bestand = json.load(f)
    except (OSError, ValueError):
        bestand = None
    try:
        daten = baue(bestand=bestand)
    except Exception as e:
        print(f"::warning::GO-Liste nicht geholt ({e}) — bestehende "
              f"{os.path.basename(AUS)} bleibt unveraendert")
        return 1
    with open(AUS, "w", encoding="utf-8") as f:
        json.dump(daten, f, ensure_ascii=False, indent=1)
        f.write("\n")
    m = daten["_meta"]
    for name, grund in m["ausgefallen"].items():
        print(f"::warning::GO-Liste: Quelle {name} ausgefallen ({grund})")
    print(f"pokemon_go_liste.json: {m['grundformen']} Grundformen, "
          f"Regionalformen {m['regionalformen']}, je Quelle {m['je_quelle']}")
    return 0


if __name__ == "__main__":
    sys.exit(main())
