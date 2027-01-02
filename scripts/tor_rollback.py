#!/usr/bin/env python3
"""Rote Datendatei zurueckrollen, statt den ganzen Lauf zu verwerfen.

Aufruf (nur aus scripts/tor_vor_dem_push.sh):
    python3 scripts/tor_rollback.py suchen  <protokollordner> <sicherung>
    python3 scripts/tor_rollback.py zurueck <sicherung>

WARUM (07.10.2026): fuenf der sieben roten Planlaeufe seit dem 25.09. waren
das Tor, das an einer DATENABHAENGIGEN Zusicherung haengenblieb — eine neue
Art im Pokedex, ein Name ohne Mehrheit, ein Quellenfehler. Jedes Mal wurde
die eine Zusicherung repariert, und der naechste Tagesstand kippte die
naechste. Wer dann pusht, haelt mit rotem main den Deploy an; wer nicht
pusht, verliert den ganzen Lauf. Dieses Skript tut das Dritte: es findet
die Datendatei(en), die die roten Zusicherungen brechen, laesst sie auf dem
Stand von gestern und gibt den Rest frei. main bleibt gruen.

Ablauf `suchen`:
  1. Die roten Zusicherungen aus den Tor-Protokollen lesen (pytest `FAILED`,
     JS `✗ datei`). Ist etwas rot, das sich nicht benennen laesst (Absturz
     beim Einsammeln, unlesbare Meldung), ist das KEIN Datenbefund: Abbruch.
  2. Kandidaten = geaenderte oder neue Dateien unter data/ gegen den
     Ausgangsstand (origin/main, wenn HEAD davor liegt, sonst HEAD).
  3. Alle Kandidaten zurueck: werden die roten Zusicherungen dadurch nicht
     gruen, liegt es nicht an den Daten: Abbruch, alles wie vorher.
  4. Sonst Datei fuer Datei: bleibt es gruen, wenn die Datei ihren neuen
     Stand behaelt, behaelt sie ihn. Uebrig bleibt eine minimale Menge.
  5. Die Menge steht in der Sicherung/manifest.json; die Dateien liegen
     dort im neuen Stand, damit `zurueck` alles herstellen kann.

Rueckgabe 0 = Menge gefunden und angewendet (der Aufrufer prueft danach
noch einmal ALLE Suiten), 2 = nicht heilbar, alles unveraendert,
3 = beim zweiten Lauf von selbst gruen (unstabiler Test): nichts zurueckgerollt.

SC-29, 09.10.2026 (Usage #114, Replica #150): die erste Feldprobe rollte
champions_usage zurueck und liess den daraus GEBAUTEN Pokedex frisch — der
zweite Durchlauf fiel an „Anteil 58.1 statt 74.4" um. Zwei Sicherungen:
FAMILIEN (die Champions-Dateien rollen nur gemeinsam, PR #955) und das
Orakel aus KONSISTENZTESTS (jede Testdatei, die zwei geaenderte Dateien
nennt; Altbefunde zaehlen nicht, PR #956). Das Luecken-Inventar wird nach
jedem Umschalten neu erzeugt; Konsole und Manifest nennen, was im ERSTEN
Durchlauf rot war.
"""
import json
import os
import re
import shutil
import subprocess
import sys
import time

MAX_KANDIDATEN = 80
# abgeleitet: data_stand.json wird nach dem Rebase neu gebaut, das
# Luecken-Inventar nach jedem Zurueckrollen (SC-29, siehe LUECKEN).
NIE_ZURUECK = {"data/data_stand.json", "data/datenluecken.json"}

# FAMILIEN (SC-29, 09.10.2026): Dateien, die im selben Lauf auseinander
# gebaut werden, rollen nur GEMEINSAM zurueck. Lauf #150 (Champions Replica
# Scrape) liess champions_usage.json und champions_resources.json alt, den
# daraus gebauten champions_pokedex.json aber neu — die Suche prueft nur die
# zuerst roten Zusicherungen, der Gesamtlauf danach fand den Widerspruch
# ("Mega Baxcalibur: Anteil 58.1 statt 74.4"), und der ganze Tag war weg.
# Die Champions-Bauer lesen sich kreuz und quer (Pokedex <- Nutzung,
# Kader, Namen; Ressourcen <- Nutzung, op.gg; Merkmale <- Ressourcen),
# deshalb ist die Familie das ganze Champions-Datenpaket.
FAMILIEN = [
    # DA-113 (02.01.2027): rund 100 Setdateien aendern sich jeden Tag gemeinsam (Preise je Fassung, ein
    # Erzeuger). Einzeln gezaehlt rissen sie MAX_KANDIDATEN, und das Zurueckrollen war fuer JEDE Datei aus.
    ("kartenvarianten", re.compile(r"^data/kartenvarianten(/.+|_luecken\.json)$")),
    ("champions", re.compile(r"^(data/(champions_[^/]+|opgg_champions_moves\.json)"
                             r"|images/champions(-items)?/[^/]+)$")),
    # SC-39 (17.10.2026): der Wochenlauf rollt jetzt auch zurueck. Seine
    # Turnierdaten bauen aufeinander auf (Labs-Listen -> Listen je Spieler ->
    # Day-2-Kontinuitaet -> Deckempfehlung -> Masterclass-Zahlen); eine davon
    # alt und den Rest frisch zu pushen, waere ein Stand, den es nie gab
    # (vgl. SC-29). Sie gehen nur gemeinsam zurueck.
    ("turnierdaten", re.compile(r"^data/(labs_[^/]+|tournament_decklists_per_player[^/]*"
                                r"|player_continuity[^/]*|major_paarungen[^/]*|deckempfehlung[^/]*"
                                r"|masterclass[^/]*(/.+)?|hall_of_fame/.+)$")),
    # SC-42 (27.10.2026): das Online-Fenster und seine Kopfdaten. Wochenlauf
    # #189 hielt die CSV zurueck und lieferte die Meta-Datei — auf main stand
    # die Tabelle fuer 09.–23.10. unter dem Kopf 13.–27.10.
    ("onlinefenster", re.compile(r"^data/limitless_online_fenster(\.csv|_meta\.json)$")),
]
# SC-36 (17.10.2026): Bilder gehoeren zur Familie. Replica #161 rollte
# data/champions_item_sprites.json zurueck, die im selben Lauf gespiegelten
# 40 Icons unter images/champions-items/ blieben liegen — der zweite
# Durchlauf fand „Dateien ohne Eintrag im Manifest" und das Tor blieb zu.
# Ein Zurueckrollen, das selbst einen Widerspruch erzeugt, heilt nie.
#
# SC-38 (17.10.2026): WELCHE Ordner ausser data/ ein Lauf schreibt, steht
# nicht mehr hier von Hand, sondern kommt aus den `git add`-Zeilen der
# Ablaufdateien — alles, was ein Ablauf commitet, kann das Tor auch
# zurueckrollen. Dass jeder solche Ordner in einer Familie steht (sonst
# rollte ein Bild ohne sein Manifest zurueck), haelt
# tests/python/test_tor_familie_deckt_die_ausgaben.py fest.
ABLAUFORDNER = ".github/workflows"


def _git_add_pfade(text):
    """Alle Pfade aus `git add`-Aufrufen (samt Fortsetzungszeilen)."""
    # Kommentarzeilen zuerst weg: dort steht „git add" in Prosa (Prueffund 17.10.).
    pfade, zeilen, i = [], [z for z in text.splitlines() if not z.lstrip().startswith("#")], 0
    while i < len(zeilen):
        if re.search(r"\bgit add\b", zeilen[i]):
            block = zeilen[i]
            while block.rstrip().endswith("\\") and i + 1 < len(zeilen):
                i += 1
                block += " " + zeilen[i]
            teil = block.split("git add", 1)[1]
            teil = re.split(r"\|\||&&|;|\||#", teil)[0]
            pfade += [w for w in teil.replace("\\", " ").split()
                      if not w.startswith(("-", "$", "/")) and w not in (".",)]
        i += 1
    return pfade


def ausgabeordner(ordner=ABLAUFORDNER):
    """Pfade ausserhalb von data/, die ein Ablauf mit Tor nach main commitet."""
    raus = set()
    if not os.path.isdir(ordner):
        return ()
    for name in sorted(os.listdir(ordner)):
        if not name.endswith((".yml", ".yaml")):
            continue
        with open(os.path.join(ordner, name), encoding="utf-8") as fh:
            text = fh.read()
        if "tor_vor_dem_push.sh" not in text or not re.search(
                r"git push|push_nach_rebase\.sh|daten_pushen\.sh", text):
            continue                  # nur Ablaeufe, die das Tor fahren UND nach main schieben
                                      # (setwechsel-probe commitet nur im Wegwerf-Baum)
        for p in _git_add_pfade(text):
            p = p.strip("'\"").rstrip("/")
            if not p or p == "data" or p.startswith("data/"):
                continue
            if not os.path.exists(p):
                continue          # Platzhalter, Variablen, /dev/null
            if sh("git", "check-ignore", "-q", p).returncode == 0:
                continue          # z. B. backend/core/data: Saat, nie commitet
            raus.add(p + "/" if os.path.isdir(p) else p)
    return tuple(sorted(raus))


def sh(*cmd, **kw):
    return subprocess.run(list(cmd), capture_output=True, text=True, **kw)


def ausgangsstand():
    if sh("git", "rev-parse", "-q", "--verify", "origin/main").returncode == 0:
        if sh("git", "rev-list", "origin/main..HEAD").stdout.strip():
            return "origin/main"
    return "HEAD"


def kandidaten(basis):
    ordner = ("data/",) + ausgabeordner()
    geaendert = sh("git", "diff", "--name-only", basis, "--", *ordner).stdout.split()
    neu = sh("git", "ls-files", "-o", "--exclude-standard", *ordner).stdout.split()
    return sorted({f for f in geaendert + neu if f not in NIE_ZURUECK})


def rote_zusicherungen(ordner):
    py, js, unlesbar = [], [], []
    for name in sorted(os.listdir(ordner)):
        if not name.endswith(".log"):
            continue
        text = open(os.path.join(ordner, name), encoding="utf-8", errors="replace").read()
        vorher = (len(py), len(js))
        py += re.findall(r"^FAILED (\S+?::.+?)(?: - .*)?$", text, re.M)
        js += re.findall(r"^✗ (\S+) —", text, re.M)
        if re.search(r"^ERROR ", text, re.M):
            unlesbar.append(name + ": Fehler beim Einsammeln")
        if name.startswith("js") and re.search(r"abgebrochen|gemeldet, aber nur", text):
            unlesbar.append(name + ": Absturz ohne gezaehlten Fehlschlag")
        rot = re.search(r"[1-9]\d* (failed|error)|^✗", text, re.M)
        if rot and (len(py), len(js)) == vorher:
            unlesbar.append(name + ": rot, aber keine Zusicherung benennbar")
    return sorted(set(py)), sorted(set(js)), unlesbar


def einheiten(dateien):
    """Kandidaten zu Einheiten buendeln: eine Familie ist EINE Einheit."""
    familien, einzeln = {}, []
    for f in dateien:
        name = next((n for n, muster in FAMILIEN if muster.match(f)), None)
        if name:
            familien.setdefault(name, []).append(f)
        else:
            einzeln.append([f])
    return [familien[n] for n in sorted(familien)] + einzeln


LUECKEN = "scripts/datenluecken.py"
TESTORDNER_KERN = ("tests/unit", "tests/python")
TESTORDNER_NEBEN = ("tests/nebenbereiche/unit", "tests/nebenbereiche/python")


def bereich_aus_protokollen(ordner):
    """`alle`, wenn das Tor die Nebenbereiche gefahren hat (js-neben.log liegt vor)."""
    return "alle" if os.path.exists(os.path.join(ordner, "js-neben.log")) else "kern"


def konsistenztests(kand, bereich):
    """KONSISTENZTESTS ALS ORAKEL (SC-29, 09.10.2026, zweiter Teil).

    Die Familie oben faengt die Champions-Dateien. Dieselbe Bauart gibt es
    aber ueberall, wo ein Bauer aus einer Datei eine zweite macht: eine
    Zusicherung, die beide GEGENEINANDER haelt, ist im ersten Durchlauf
    gruen (beide frisch) und kippt erst, wenn eine Haelfte zurueckgeht.
    Deshalb nimmt die Suche jede Testdatei ins Orakel, die ZWEI oder mehr
    der geaenderten Dateien im Quelltext nennt. Rueckgabe (py, js)."""
    namen = {os.path.basename(f) for f in kand}
    if len(namen) < 2:
        return [], []
    ordner = TESTORDNER_KERN + (TESTORDNER_NEBEN if bereich == "alle" else ())
    py, js = [], []
    for o in ordner:
        if not os.path.isdir(o):
            continue
        for n in sorted(os.listdir(o)):
            if not n.startswith("test") or not n.endswith((".py", ".js")):
                continue
            pfad = os.path.join(o, n)
            try:
                text = open(pfad, encoding="utf-8", errors="replace").read()
            except OSError:
                continue
            if sum(1 for name in namen if name in text) >= 2:
                (py if n.endswith(".py") else js).append(pfad)
    return py, js


def genannt_in(dateien, test_pfade):
    """Welche der Dateien nennt eine der Testdateien (Pfad ohne ::-Knoten)?"""
    texte = []
    for t in test_pfade:
        try:
            texte.append(open(t.split("::", 1)[0], encoding="utf-8", errors="replace").read())
        except OSError:
            continue
    return {f for f in dateien if any(os.path.basename(f) in tx for tx in texte)}


def altbefunde(py_extra, js_extra):
    """Im Zustand „alles alt": welche Konsistenztests sind JETZT schon rot?
    Die sind ein Altbefund auf main und zaehlen nicht als Orakel — sonst
    machte ein alter roter Test jedes Zurueckrollen unmoeglich."""
    rot = []
    if py_extra:
        r = sh(sys.executable, "-m", "pytest", "-q", "-p", "no:cacheprovider", *py_extra)
        if r.returncode != 0:
            rot += sorted({m.split("::", 1)[0] for m in re.findall(r"^FAILED (\S+)", r.stdout, re.M)})
            if not rot:
                rot += list(py_extra)  # Absturz beim Einsammeln: alle abziehen
    for datei in js_extra:
        r = sh("node", "--test", datei)
        if r.returncode != 0 or re.search(r"^not ok ", r.stdout, re.M):
            rot.append(datei)
    return rot


def luecken_neu():
    """SC-29: data/datenluecken.json ist aus den Daten abgeleitet. Nach jedem
    Umschalten neu erzeugen, sonst ist es nach dem Zurueckrollen veraltet
    (test_datenluecken.py: "datenluecken.json ist veraltet")."""
    if os.path.exists(LUECKEN):
        sh(sys.executable, LUECKEN)


def nachschlagetabellen():
    os.makedirs("backend/core/data", exist_ok=True)
    for f in os.listdir("data"):
        if f.endswith((".csv", ".json")):
            ziel = os.path.join("backend/core/data", f)
            if os.path.lexists(ziel):
                os.remove(ziel)  # Hartverknuepfung vom Tor loesen, sonst schreibt man data/ mit
            shutil.copyfile(os.path.join("data", f), ziel)


def stand_setzen(basis, dateien, sicherung, zuruck):
    """zuruck=True: Dateien auf den Ausgangsstand; False: auf den neuen Stand."""
    for f in dateien:
        if zuruck:
            alt = subprocess.run(["git", "show", f"{basis}:{f}"], capture_output=True)
            if alt.returncode == 0:
                open(f, "wb").write(alt.stdout)
            elif os.path.exists(f):
                os.remove(f)
        else:
            src = os.path.join(sicherung, "neu", f)
            if os.path.exists(src):
                os.makedirs(os.path.dirname(f), exist_ok=True)
                shutil.copyfile(src, f)
            elif os.path.exists(os.path.join(sicherung, "geloescht", f)) and os.path.exists(f):
                os.remove(f)  # der Lauf hat die Datei geloescht: so wieder herstellen
    sh("git", "reset", "-q", "--", *dateien) if dateien else None  # nichts Rotes im Index
    nachschlagetabellen()
    luecken_neu()


STAND = "data/data_stand.json"


def stand_nachziehen(basis, zurueck):
    """DA-53 (07.10.2026): data_stand.json wird VOR dem Tor gestempelt. Eine
    zurueckgerollte Datei behielte sonst den Zeitpunkt dieses Laufs, obwohl
    sie den Stand von gestern traegt. Fuer jede zurueckgerollte Datei gelten
    wieder die Angaben des Ausgangsstands (oder keine, wenn es dort keine gab)."""
    if not zurueck or not os.path.exists(STAND):
        return []
    alt_roh = subprocess.run(["git", "show", f"{basis}:{STAND}"], capture_output=True, text=True)
    try:
        alt = json.loads(alt_roh.stdout) if alt_roh.returncode == 0 else {}
        neu = json.load(open(STAND, encoding="utf-8"))
    except ValueError:
        return []
    namen = {os.path.basename(f) for f in zurueck}
    geaendert = []
    for feld in ("dateien", "inhalt_bis"):
        a, n = alt.get(feld) or {}, neu.get(feld)
        if not isinstance(n, dict):
            continue
        for name in namen:
            vorher = n.get(name)
            if name in a:
                n[name] = a[name]
            else:
                n.pop(name, None)
            if n.get(name) != vorher:
                geaendert.append(f"{feld}/{name}")
    for feld in ("leer", "ohne_stand", "inhaltsspalte_unlesbar"):
        a, n = alt.get(feld) or [], neu.get(feld)
        if not isinstance(n, list):
            continue
        rest = [x for x in n if not any(name in str(x) for name in namen)]
        rest += [x for x in a if any(name in str(x) for name in namen)]
        if rest != n:
            neu[feld] = rest
            geaendert.append(feld)
    if geaendert:
        with open(STAND, "w", encoding="utf-8") as fh:
            json.dump(neu, fh, indent=2, ensure_ascii=False)
            fh.write("\n")
    return geaendert


def gruen(py, js):
    if py:
        r = sh(sys.executable, "-m", "pytest", "-q", "-x", "-p", "no:cacheprovider", *py)
        if r.returncode != 0:
            return False
    if js:
        r = sh("node", "--test", *js)  # ein Aufruf: node faehrt die Dateien parallel
        if r.returncode != 0 or re.search(r"^not ok ", r.stdout, re.M):
            return False
    return True


# SC-41 (20.10.2026, Wochenlauf #186): die Suche probierte jede Einheit
# einzeln — 43 Einheiten x ~3 min Orakel = 2 h 37 min im Tor. Jetzt halbierend
# (k schuldige unter n Einheiten: etwa 2k*log2(n) Durchlaeufe statt n) und mit
# einer Frist: was bis dahin nicht geprueft ist, bleibt alt (Bestandsschutz,
# kein Abbruch, kein Raten).
SUCHE_SEKUNDEN = int(os.environ.get("TOR_SUCHE_SEKUNDEN", "2400"))


def halbierend(einheiten_, probe, frist=None, jetzt=None, ganz_rot=False):
    """Gibt (frisch, uebrig) zurueck. probe(gruppe) setzt die Gruppe frisch
    und meldet, ob das Orakel gruen bleibt (sonst setzt sie sie zurueck).
    Eine gruene Gruppe bleibt frisch; eine rote wird geteilt, bis die
    schuldigen Einheiten einzeln feststehen. Nach der Frist wird nichts mehr
    probiert — der Rest kommt als `uebrig` zurueck und bleibt alt.
    ganz_rot: die ganze Menge ist schon als rot bekannt (der erste Durchlauf
    des Tors) — dann gleich teilen statt sie noch einmal zu probieren."""
    jetzt = jetzt or time.monotonic
    alle = list(einheiten_)
    if ganz_rot and len(alle) > 1:
        stapel = [alle[:len(alle) // 2], alle[len(alle) // 2:]]
    else:
        stapel = [alle] if alle else []
    frisch, uebrig = [], []
    while stapel:
        gruppe = stapel.pop(0)
        if frist is not None and jetzt() > frist:
            uebrig += gruppe
            continue
        if probe(gruppe):
            frisch += gruppe
        elif len(gruppe) > 1:
            mitte = len(gruppe) // 2
            stapel[:0] = [gruppe[:mitte], gruppe[mitte:]]
    return frisch, uebrig


def suchen(ordner, sicherung):
    py, js, unlesbar = rote_zusicherungen(ordner)
    if unlesbar or not (py or js):
        print("Kein Datenbefund — nicht zurueckgerollt: " + ("; ".join(unlesbar) or "keine rote Zusicherung benennbar"))
        return 2
    print("Rot im ersten Durchlauf: " + " ".join(py + js))
    basis = ausgangsstand()
    kand = kandidaten(basis)
    # SC-36: gezaehlt werden EINHEITEN, nicht Dateien — seit die Bildordner
    # zur Champions-Familie gehoeren, wuerde ein Lauf mit vielen neuen Icons
    # sonst die Grenze reissen, obwohl die Suche nur eine Einheit probiert.
    if not kand or len(einheiten(kand)) > MAX_KANDIDATEN:
        print(f"Kein Datenbefund — {len(kand)} geaenderte Dateien unter data/ und den "
              f"Champions-Bildordnern in {len(einheiten(kand))} Einheiten "
              f"(1..{MAX_KANDIDATEN} noetig)")
        return 2
    for f in kand:  # neuen Stand sichern (auch: geloescht)
        if os.path.exists(f):
            os.makedirs(os.path.dirname(os.path.join(sicherung, "neu", f)), exist_ok=True)
            shutil.copyfile(f, os.path.join(sicherung, "neu", f))
        else:
            ziel = os.path.join(sicherung, "geloescht", f)
            os.makedirs(os.path.dirname(ziel), exist_ok=True)
            open(ziel, "w").close()
    if os.path.exists("data/datenluecken.json"):  # SC-29: so, wie der Lauf es baute
        shutil.copyfile("data/datenluecken.json", os.path.join(sicherung, "datenluecken.vorher.json"))
    json.dump({"basis": basis, "kandidaten": kand, "zurueck": [], "rot": py + js},
              open(os.path.join(sicherung, "manifest.json"), "w"))
    stand_setzen(basis, kand, sicherung, True)
    if not gruen(py, js):
        stand_setzen(basis, kand, sicherung, False)
        luecken_zurueck(sicherung)
        print(f"Kein Datenbefund — auch mit allen {len(kand)} Dateien auf dem Stand von {basis} bleiben "
              f"{len(py) + len(js)} Zusicherung(en) rot")
        return 2
    # Das Orakel der Minimierung: die roten Tests PLUS die Konsistenztests,
    # abzueglich dessen, was schon im Zustand „alles alt" rot ist.
    py_extra, js_extra = konsistenztests(kand, bereich_aus_protokollen(ordner))
    py_extra = [p for p in py_extra if p not in {x.split("::", 1)[0] for x in py}]
    js_extra = [j for j in js_extra if j not in js]
    # SC-50 (Pruefagent S1, 09.11.2026): ein Konsistenztest, der im ersten
    # Durchlauf als nicht sperrender BEFUND rot war, gehoert nicht ins
    # Orakel — sonst rollte die Suche seine Datei zurueck, nur um einen
    # Befund gruen zu bekommen. tor_sperrliste.py legt die Befunde neben die
    # gefilterten Protokolle (befunde.txt).
    befunde_pfad = os.path.join(ordner, "befunde.txt")
    if os.path.exists(befunde_pfad):
        befund_dateien = {z.strip().split("::", 1)[0]
                          for z in open(befunde_pfad, encoding="utf-8") if z.strip()}
        py_extra = [p for p in py_extra if p not in befund_dateien]
        js_extra = [j for j in js_extra if j not in befund_dateien]
    alt = altbefunde(py_extra, js_extra)
    if alt:
        print("Altbefund (schon mit allen Dateien alt rot, zaehlt nicht als Orakel): " + " ".join(alt))
    py_extra = [p for p in py_extra if p not in alt]
    js_extra = [j for j in js_extra if j not in alt]
    orakel_py, orakel_js = py + py_extra, js + js_extra
    if py_extra or js_extra:
        print("Konsistenztests im Orakel: " + " ".join(py_extra + js_extra))

    zurueck = list(kand)
    alle_einheiten = einheiten(kand)
    # Erst alle Einheiten, die kein roter Test nennt, gemeinsam frisch: meist
    # unschuldig, und ein Durchlauf statt einer je Einheit.
    verdaechtig = genannt_in(kand, py + js)
    unschuldig = [e for e in alle_einheiten if not any(f in verdaechtig for f in e)]
    flach = [f for e in unschuldig for f in e]
    if flach:
        stand_setzen(basis, flach, sicherung, False)
        if gruen(orakel_py, orakel_js):
            zurueck = [x for x in zurueck if x not in flach]
        else:
            stand_setzen(basis, flach, sicherung, True)
            unschuldig = []  # einzeln probieren
    offen = [e for e in alle_einheiten if e not in unschuldig]

    def probe(gruppe):
        """Gruppe frisch setzen; gruen -> bleibt frisch, sonst wieder alt."""
        flach = [f for e in gruppe for f in e]
        stand_setzen(basis, flach, sicherung, False)
        if gruen(orakel_py, orakel_js):
            return True
        stand_setzen(basis, flach, sicherung, True)
        return False

    # „offen frisch" (plus die schon frischen unschuldigen) ist genau der rote
    # erste Durchlauf — gleich teilen statt ihn noch einmal zu fahren.
    frisch, uebrig = halbierend(offen, probe, frist=time.monotonic() + SUCHE_SEKUNDEN,
                                ganz_rot=True)
    zurueck = [x for x in zurueck if not any(x in e for e in frisch)]
    if uebrig:
        print(f"Suchzeit ({SUCHE_SEKUNDEN} s) erreicht — {len(uebrig)} nicht gepruefte "
              "Einheit(en) bleiben auf dem alten Stand: "
              + " ".join(f for e in uebrig for f in e))
    manifest = {"basis": basis, "kandidaten": kand, "zurueck": zurueck,
                "rot": py + js, "konsistenztests": py_extra + js_extra, "altbefund": alt,
                "einheiten": [e for e in alle_einheiten if len(e) > 1]}
    json.dump(manifest, open(os.path.join(sicherung, "manifest.json"), "w"), indent=1)
    if not zurueck:
        luecken_zurueck(sicherung)
        print("Kein Datenbefund — die Zusicherungen wurden beim zweiten Lauf von selbst gruen "
              "(unstabiler Test?). Nichts zurueckgerollt, aber gemeldet.")
        print("ZURUECK: ")
        return 3
    if os.path.exists(STAND):
        shutil.copyfile(STAND, os.path.join(sicherung, "data_stand.vorher.json"))
    nachgezogen = stand_nachziehen(basis, zurueck)
    if nachgezogen:
        print("data_stand.json fuer die zurueckgerollten Dateien auf den Ausgangsstand gesetzt: "
              + ", ".join(nachgezogen))
    print("ZURUECK: " + " ".join(zurueck))
    return 0


def luecken_zurueck(sicherung):
    vorher = os.path.join(sicherung, "datenluecken.vorher.json")
    if os.path.exists(vorher):
        shutil.copyfile(vorher, "data/datenluecken.json")


def zurueck(sicherung):
    m = json.load(open(os.path.join(sicherung, "manifest.json")))
    stand_setzen(m["basis"], m["kandidaten"], sicherung, False)
    luecken_zurueck(sicherung)  # SC-29: das Inventar wie der Lauf es baute
    vorher = os.path.join(sicherung, "data_stand.vorher.json")
    if os.path.exists(vorher):
        shutil.copyfile(vorher, STAND)  # DA-53: auch den Datenstand wie der Lauf ihn baute
    print("Alle Dateien wieder auf dem Stand des Laufs.")
    return 0


if __name__ == "__main__":
    if len(sys.argv) == 4 and sys.argv[1] == "suchen":
        sys.exit(suchen(sys.argv[2], sys.argv[3]))
    if len(sys.argv) == 3 and sys.argv[1] == "zurueck":
        sys.exit(zurueck(sys.argv[2]))
    print(__doc__)
    sys.exit(1)
