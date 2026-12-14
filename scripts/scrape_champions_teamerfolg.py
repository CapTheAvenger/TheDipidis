#!/usr/bin/env python3
"""Champions-Teams nach Erfolg (FE-87, Hausi 14.12.2026).

Quelle: Pikalytics Team-Usage, ``/api/team-usage/championstournaments``.
Gemessen am 14.12.2026 im Browser: 2.927 Zusammenstellungen aus 5.654
Turnierteams (117 Limitless-Turniere). Jede Zusammenstellung hat genau
sechs Pokémon, Einsätze, Siege/Niederlagen und die Einzelteams mit
Spieler, Platz, Bilanz und Turnier. Die Turnierliste nennt Pikalytics
„Pokemon Champions VGC 2026 Tournament“; ein Zeitraum steht nicht dabei.

Warum über die Zusammenstellung und nicht über den Replika-Code: 103 der
120 VGCPastes-Teams tragen keine Platzierung, und kein einziger Paste-Link
taucht in den Turnierlisten auf (gemessen 14.12.2026). Erfolg gibt es nur je
Zusammenstellung, unsere Codes hängen wir daran.

Ausgabe ``data/champions_team_erfolg.json``:

* ``zusammenstellungen``: ab MIN_EINSAETZE_SPEICHERN Einsätzen, dazu jede, für
  die wir einen Replika-Code haben; je Eintrag Siegquote, untere
  Wilson-Grenze (95 %), Spielstil, beste Platzierung, bis zu fünf Teams
  und unsere Codes.
* ``kerne4``: Vierer-Kerne über ALLE Zusammenstellungen, ab
  MIN_EINSAETZE_RANG Einsätzen, mit den Codes, deren Team den Kern enthält.
* ``arten``: Einsätze und Siegquote der Teams je Pokémon.
* ``verlauf``: Anteil je Pokémon pro Lauftag (für den Trend), die letzten
  VERLAUF_TAGE Läufe.

Spielstil ist UNSERE Regel über die Teamdaten (Attacken, Fähigkeiten und
Mega-Fähigkeit aus ``data/champions_pokedex.json``), steht in
``_meta.spielstil_regel`` und gilt, wenn mindestens die Hälfte der Teams
einer Zusammenstellung ihn hat.

Netz: die Sandkiste erreicht pikalytics.com nicht (Proxy 403), CI schon
(NICHT GEPRÜFT bis zum ersten Lauf). Fail-soft: ist die Quelle nicht lesbar
oder ihr Aufbau anders, bleibt die Bestandsdatei stehen, mit
``::warning::`` — der Lauf wird nicht rot.
"""

import argparse
import datetime as dt
import itertools
import json
import math
import os
import re
import sys
import urllib.request

QUELLE_URL = "https://www.pikalytics.com/api/team-usage/championstournaments"
QUELLE_SEITE = "https://www.pikalytics.com/team-usage"
UA = {"User-Agent": "Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 "
                    "(KHTML, like Gecko) Chrome/124 Safari/537.36",
      "Accept": "application/json"}

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.dirname(HERE)
AUS = os.path.join(ROOT, "data", "champions_team_erfolg.json")
POKEDEX = os.path.join(ROOT, "data", "champions_pokedex.json")
REPLIKA_DATEIEN = [
    ("VGCPastes", os.path.join(ROOT, "data", "champions_replica_teams.json")),
    ("Victory Road", os.path.join(ROOT, "data", "victory_road_replika_teams.json")),
    ("Victory Road Major", os.path.join(ROOT, "data", "victory_road_major_teams.json")),
]

# Entscheidung Hausi 14.12.2026: ab 10 Einsätzen zählt eine
# Zusammenstellung für die Erfolgs-Sortierung.
MIN_EINSAETZE_RANG = 10
# Gespeichert wird breiter, damit „Beliebtheit“ und Codes etwas finden.
MIN_EINSAETZE_SPEICHERN = 3
TEAMS_JE_ZUSAMMENSTELLUNG = 5
KERNE_MAX = 80
VERLAUF_TAGE = 21
# Gemessen 14.12.2026: 2.927 Zusammenstellungen. Darunter gilt die Quelle
# als nicht gelesen (umgebaut oder leer), die Bestandsdatei bleibt.
MINDEST_GRUPPEN = 200

SPIELSTIL_REGEL = {
    "tailwind": {"attacken": ["Tailwind"]},
    "trick-room": {"attacken": ["Trick Room"]},
    "sonne": {"attacken": ["Sunny Day"], "faehigkeiten": ["Drought"]},
    "regen": {"attacken": ["Rain Dance"], "faehigkeiten": ["Drizzle"]},
    "sand": {"attacken": ["Sandstorm"], "faehigkeiten": ["Sand Stream"]},
    "schnee": {"attacken": ["Snowscape"], "faehigkeiten": ["Snow Warning"]},
    "perish": {"attacken": ["Perish Song"]},
}


# ── Namen ──────────────────────────────────────────────────────────────

def art_schluessel(name):
    """Pokémon ohne Mega-Endung, klein, nur Buchstaben und Ziffern.

    „Charizard-Mega-Y“ → „charizard“, „Indeedee-F“ → „indeedeef“,
    „Mega Froslass“ → „froslass“. Formen (Indeedee-F, Basculegion-F,
    Floette-Eternal) bleiben getrennt — sie sind verschiedene Pokémon.
    """
    n = str(name or "").strip()
    n = re.sub(r"^mega\s+", "", n, flags=re.I)
    n = re.sub(r"[-\s]mega(?:[-\s]?[xyz])?$", "", n, flags=re.I)
    return re.sub(r"[^a-z0-9]", "", n.lower())


def team_schluessel(namen, steine=()):
    """Sechs Arten ohne Mega-Endung, dazu die Mega-Steine im Team.

    Die Quelle trennt Mega-Formen (Glurak-Mega-X, -Mega-Y, ohne Mega sind
    drei Zusammenstellungen). Die Arten allein würden sie zusammenwerfen
    und einen Code an alle drei hängen; der Stein unterscheidet sie, und
    er steht in der Quelle wie in unseren Replika-Teams beim Item.
    """
    teil = "|".join(sorted(art_schluessel(n) for n in namen))
    st = sorted({str(x).strip().lower() for x in steine if x})
    return teil + ("#" + "|".join(st) if st else "")


def mega_steine(pokedex):
    """Alle Mega-Steine aus dem Champions-Pokédex (klein geschrieben)."""
    return {str((e.get("meta") or {}).get("viaStone") or "").strip().lower()
            for e in (pokedex or {}).get("entries", [])
            if e.get("form") == "Mega" and (e.get("meta") or {}).get("viaStone")}


def steine_im_team(gegenstaende, steine):
    return [g for g in gegenstaende if str(g or "").strip().lower() in steine]


# ── Zahlen ─────────────────────────────────────────────────────────────

def wilson_unten(siege, spiele, z=1.96):
    """Untere Grenze des 95-%-Wilson-Intervalls der Siegquote, in Prozent."""
    if spiele <= 0:
        return 0.0
    p = siege / spiele
    nenner = 1 + z * z / spiele
    mitte = p + z * z / (2 * spiele)
    rand = z * math.sqrt(p * (1 - p) / spiele + z * z / (4 * spiele * spiele))
    return round(100 * (mitte - rand) / nenner, 2)


def quote(siege, niederlagen):
    n = siege + niederlagen
    return round(100 * siege / n, 2) if n else None


def bilanz(text):
    """„11-2“ oder „11-2-0“ → (11, 2, 0); sonst None."""
    m = re.match(r"^\s*(\d+)\s*-\s*(\d+)(?:\s*-\s*(\d+))?\s*$", str(text or ""))
    if not m:
        return None
    return int(m.group(1)), int(m.group(2)), int(m.group(3) or 0)


# ── Spielstil ──────────────────────────────────────────────────────────

def mega_faehigkeiten(pokedex):
    """Mega-Stein → Mega-Fähigkeit aus dem Champions-Pokédex."""
    aus = {}
    for e in (pokedex or {}).get("entries", []):
        if e.get("form") != "Mega" or not e.get("megaAbility"):
            continue
        stein = (e.get("meta") or {}).get("viaStone")
        if stein:
            aus[stein.strip().lower()] = e["megaAbility"]
    return aus


def team_spielstile(team, katalog, gegenstaende, megas):
    attacken = {katalog["moves"][i] for i in team.get("m", []) if 0 <= i < len(katalog["moves"])}
    faehigkeiten = {katalog["abilities"][i] for i in team.get("a", []) if 0 <= i < len(katalog["abilities"])}
    for g in gegenstaende:
        f = megas.get(str(g or "").strip().lower())
        if f:
            faehigkeiten.add(f)
    stile = []
    for stil, regel in SPIELSTIL_REGEL.items():
        if attacken & set(regel.get("attacken", [])) or faehigkeiten & set(regel.get("faehigkeiten", [])):
            stile.append(stil)
    return stile


def gruppen_spielstil(gruppe, katalog, megas):
    teams = gruppe.get("teams") or []
    if not teams:
        return []
    gegenstaende = [p.get("item") for p in gruppe.get("pokemon", [])]
    zaehler = {}
    for t in teams:
        for s in team_spielstile(t, katalog, gegenstaende, megas):
            zaehler[s] = zaehler.get(s, 0) + 1
    return [s for s in SPIELSTIL_REGEL if zaehler.get(s, 0) * 2 >= len(teams)]


# ── Codes aus unseren Replika-Dateien ──────────────────────────────────

def codes_lesen(dateien, steine=frozenset()):
    """[{code, schluessel, arten, quelle, name, paste}] aus den Replika-Dateien."""
    aus = []
    for quelle, pfad in dateien:
        try:
            with open(pfad, encoding="utf-8") as f:
                daten = json.load(f)
        except (OSError, ValueError):
            continue
        for t in daten.get("teams", []):
            code = str(t.get("replica_code") or t.get("code") or "").strip()
            namen = [p.get("name") or p.get("art") or p.get("en") for p in (t.get("pokemon") or [])]
            namen = [n for n in namen if n]
            if not code or len(namen) != 6:
                continue
            items = [p.get("item") for p in (t.get("pokemon") or [])]
            aus.append({
                "code": code,
                "schluessel": team_schluessel(namen, steine_im_team(items, steine)),
                "arten": sorted(art_schluessel(n) for n in namen),
                "quelle": quelle,
                "name": t.get("team_name") or t.get("name") or "",
                "paste": t.get("pokepaste_url") or t.get("paste_url") or "",
            })
    return aus


# ── Auswertung ─────────────────────────────────────────────────────────

def pruefe_aufbau(daten):
    if not isinstance(daten, dict) or not isinstance(daten.get("groups"), list):
        raise ValueError("kein groups-Feld")
    kat = daten.get("filterCatalog") or {}
    for k in ("moves", "abilities"):
        if not isinstance(kat.get(k), list):
            raise ValueError(f"filterCatalog.{k} fehlt")
    for g in daten["groups"][:20]:
        for feld in ("key", "pokemon", "uses", "wins", "losses", "teams"):
            if feld not in g:
                raise ValueError(f"Gruppe ohne {feld}")


def team_eintrag(t):
    b = bilanz(t.get("record"))
    return {
        "spieler": t.get("author") or "",
        "platz": t.get("tournamentRanking") or t.get("ranking"),
        "bilanz": t.get("record") or "",
        "siege": b[0] if b else None,
        "turnier": t.get("tournamentLabel") or "",
        "turnier_slug": t.get("tournamentSlug") or "",
        "quelle": t.get("source") or "",
    }


def beste_platzierung(teams):
    kandidaten = [t for t in teams if isinstance(t.get("platz"), int)]
    if not kandidaten:
        return None
    return sorted(kandidaten, key=lambda t: (t["platz"], -(t.get("siege") or 0)))[0]


def auswerten(daten, codes, pokedex, verlauf_alt, heute):
    pruefe_aufbau(daten)
    katalog = daten["filterCatalog"]
    megas = mega_faehigkeiten(pokedex)
    codes_je_team = {}
    for c in codes:
        codes_je_team.setdefault(c["schluessel"], []).append(c)

    steine = mega_steine(pokedex)
    zusammen_je = {}
    kerne = {}
    arten = {}
    teams_gesamt = 0
    for g in daten["groups"]:
        namen = [p.get("name") for p in g.get("pokemon", [])]
        if len(namen) != 6:
            continue
        einsaetze = int(g.get("uses") or 0)
        siege, nieder = int(g.get("wins") or 0), int(g.get("losses") or 0)
        teams_gesamt += einsaetze
        schl = team_schluessel(namen, steine_im_team([p.get("item") for p in g["pokemon"]], steine))
        arten_schl = sorted(art_schluessel(n) for n in namen)

        for a in set(arten_schl):
            e = arten.setdefault(a, {"einsaetze": 0, "siege": 0, "niederlagen": 0})
            e["einsaetze"] += einsaetze
            e["siege"] += siege
            e["niederlagen"] += nieder
        for kern in itertools.combinations(arten_schl, 4):
            e = kerne.setdefault(kern, {"einsaetze": 0, "siege": 0, "niederlagen": 0, "zusammenstellungen": 0})
            e["einsaetze"] += einsaetze
            e["siege"] += siege
            e["niederlagen"] += nieder
            e["zusammenstellungen"] += 1

        teams = [team_eintrag(t) for t in (g.get("teams") or [])]
        da = zusammen_je.get(schl)
        if da:
            # gleiche Arten und gleiche Steine, in der Quelle zwei Gruppen
            # (z. B. andere Form-Schreibweise): zusammenzählen, nicht doppelt zeigen
            da["einsaetze"] += einsaetze
            da["siege"] += siege
            da["niederlagen"] += nieder
            da["_teams"].extend(teams)
            da["_spielstil_teams"].append((g, len(g.get("teams") or [])))
            continue
        zusammen_je[schl] = {
            "schluessel": schl,
            "pokemon": [{"name": p.get("name"), "anzeige": p.get("display_name") or p.get("name"),
                         "item": p.get("item") or ""} for p in g["pokemon"]],
            "einsaetze": einsaetze,
            "siege": siege,
            "niederlagen": nieder,
            "siegquote": quote(siege, nieder),
            "wilson_unten": wilson_unten(siege, siege + nieder),
            "spielstil": gruppen_spielstil(g, katalog, megas),
            "_teams": teams,
            "_spielstil_teams": [(g, len(g.get("teams") or []))],
        }

    zusammen = []
    for schl, z in zusammen_je.items():
        unsere = codes_je_team.get(schl, [])
        if z["einsaetze"] < MIN_EINSAETZE_SPEICHERN and not unsere:
            continue
        teams = z.pop("_teams")
        z.pop("_spielstil_teams")
        z["siegquote"] = quote(z["siege"], z["niederlagen"])
        z["wilson_unten"] = wilson_unten(z["siege"], z["siege"] + z["niederlagen"])
        z["beste_platzierung"] = beste_platzierung(teams)
        z["teams"] = sorted(teams, key=lambda t: (t["platz"] if isinstance(t["platz"], int) else 9999,
                                                  -(t.get("siege") or 0)))[:TEAMS_JE_ZUSAMMENSTELLUNG]
        z["codes"] = [{"code": c["code"], "quelle": c["quelle"], "name": c["name"], "paste": c["paste"]}
                      for c in unsere]
        zusammen.append(z)

    zusammen.sort(key=lambda z: (-z["einsaetze"], -z["wilson_unten"]))

    kern_liste = []
    for kern, e in kerne.items():
        if e["einsaetze"] < MIN_EINSAETZE_RANG:
            continue
        kern_set = set(kern)
        passende = [c for c in codes if kern_set <= set(c["arten"])]
        kern_liste.append({
            "arten": list(kern),
            "einsaetze": e["einsaetze"],
            "zusammenstellungen": e["zusammenstellungen"],
            "siege": e["siege"],
            "niederlagen": e["niederlagen"],
            "siegquote": quote(e["siege"], e["niederlagen"]),
            "wilson_unten": wilson_unten(e["siege"], e["siege"] + e["niederlagen"]),
            "codes": [{"code": c["code"], "quelle": c["quelle"]} for c in passende][:12],
            "codes_gesamt": len(passende),
        })
    kern_liste.sort(key=lambda k: -k["wilson_unten"])
    kern_liste = kern_liste[:KERNE_MAX]

    arten_aus = {}
    for a, e in arten.items():
        arten_aus[a] = dict(e, siegquote=quote(e["siege"], e["niederlagen"]),
                            anteil=round(100 * e["einsaetze"] / teams_gesamt, 2) if teams_gesamt else None)

    verlauf = [v for v in (verlauf_alt or []) if v.get("datum") != heute]
    verlauf.append({"datum": heute, "anteil": {a: v["anteil"] for a, v in arten_aus.items()}})
    verlauf = sorted(verlauf, key=lambda v: v["datum"])[-VERLAUF_TAGE:]

    passend = sum(1 for z in zusammen if z["codes"])
    return {
        "_meta": {
            "quelle": "Pikalytics Team-Usage",
            "quelle_url": QUELLE_SEITE,
            "format": daten.get("format"),
            "format_label": daten.get("formatLabel"),
            "quelle_stand": daten.get("generatedAt"),
            "abgerufen_am": heute,
            "erzeugt_am": heute,
            "teams_gesamt": daten.get("totalTeams"),
            "zusammenstellungen_gesamt": len(daten["groups"]),
            "zusammenstellungen_gespeichert": len(zusammen),
            "mit_code": passend,
            "codes_gelesen": len(codes),
            "min_einsaetze_rang": MIN_EINSAETZE_RANG,
            "min_einsaetze_gespeichert": MIN_EINSAETZE_SPEICHERN,
            "rangregel": "untere Grenze des 95-%-Wilson-Intervalls der Siegquote (Siege/(Siege+Niederlagen))",
            "spielstil_regel": SPIELSTIL_REGEL,
            "spielstil_schwelle": "mindestens die Hälfte der Teams einer Zusammenstellung",
            "zuordnung": "Codes je Zusammenstellung über die sechs Pokémon ohne Mega-Endung plus die Mega-Steine im Team",
            "beste_platzierung_regel": "kleinster Platz, bei Gleichstand mehr Siege; die Turniergröße ist NICHT gewichtet (Platz 1 bei 8 Spielern zählt wie Platz 1 bei 200)",
        },
        "zusammenstellungen": zusammen,
        "kerne4": kern_liste,
        "arten": arten_aus,
        "verlauf": verlauf,
    }


# ── Lauf ───────────────────────────────────────────────────────────────

def holen(url=QUELLE_URL):
    req = urllib.request.Request(url, headers=UA)
    with urllib.request.urlopen(req, timeout=60) as r:
        if r.status != 200:
            raise RuntimeError(f"HTTP {r.status}")
        return json.loads(r.read().decode("utf-8"))


# Zweite Quelle, Entscheidung Hausi 14.12.2026: der erste CI-Lauf bekam
# von der Pikalytics-API 403 (Lauf 49395026376). Ob LabMaus GitHub Actions
# antwortet, wird hier gemessen: EIN gewöhnlicher Abruf je Lauf, derselbe
# Kopf wie oben, Ergebnis als ::notice::. Noch keine Daten aus LabMaus.
LABMAUS_MESS_URL = "https://labmaus.net/api/top_teams?language=en"


def labmaus_messen(url=LABMAUS_MESS_URL):
    try:
        req = urllib.request.Request(url, headers=UA)
        with urllib.request.urlopen(req, timeout=60) as r:
            roh = r.read()
            gruppen = json.loads(roh.decode("utf-8"))
            n = sum(len(c.get("teams") or []) for c in gruppen) if isinstance(gruppen, list) else 0
            print(f"::notice::LabMaus erreichbar: HTTP {r.status}, {len(roh)} Bytes, {n} Gruppen")
            return True
    except Exception as e:  # noqa: BLE001 — Messung, kein Abbruch
        print(f"::notice::LabMaus nicht erreichbar: {e}")
        return False


def lesen(pfad):
    try:
        with open(pfad, encoding="utf-8") as f:
            return json.load(f)
    except (OSError, ValueError):
        return None


def main(argv=None):
    ap = argparse.ArgumentParser()
    ap.add_argument("--eingabe", help="Quelle aus einer Datei statt aus dem Netz (Tests, Probe)")
    ap.add_argument("--aus", default=AUS)
    ap.add_argument("--heute", default=dt.date.today().isoformat())
    args = ap.parse_args(argv)

    if not args.eingabe:
        labmaus_messen()
    bestand = lesen(args.aus) or {}
    try:
        daten = lesen(args.eingabe) if args.eingabe else holen()
        if not daten:
            raise ValueError("Eingabe leer")
        pruefe_aufbau(daten)
        if len(daten["groups"]) < MINDEST_GRUPPEN and not args.eingabe:
            raise ValueError(f"nur {len(daten['groups'])} Zusammenstellungen (erwartet >= {MINDEST_GRUPPEN})")
        pokedex = lesen(POKEDEX)
        aus = auswerten(daten, codes_lesen(REPLIKA_DATEIEN, mega_steine(pokedex)), pokedex,
                        bestand.get("verlauf"), args.heute)
    except Exception as e:  # noqa: BLE001 — fail-soft, Grund steht in der Warnung
        print(f"::warning::Pikalytics Team-Usage nicht gelesen ({e}) — Bestandsdatei bleibt.")
        # eigener Rückgabewert: der Ablaufschritt fängt ihn ab (exit 0),
        # schreibt aber FAIL in die Bilanz — eine tote Quelle bleibt sichtbar
        return 3

    with open(args.aus, "w", encoding="utf-8") as f:
        json.dump(aus, f, ensure_ascii=False, separators=(",", ":"))
        f.write("\n")
    m = aus["_meta"]
    print(f"::notice::Teamerfolg: {m['zusammenstellungen_gesamt']} Zusammenstellungen, "
          f"{m['zusammenstellungen_gespeichert']} gespeichert, {m['mit_code']} mit Code "
          f"(von {m['codes_gelesen']} Codes), {len(aus['kerne4'])} Vierer-Kerne")
    return 0


if __name__ == "__main__":
    sys.exit(main())
