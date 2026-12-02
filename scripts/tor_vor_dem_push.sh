#!/bin/bash
# DAS TOR VOR DEM PUSH — fuer jeden Ablauf, der nach `main` schreibt.
#
# Aufruf:
#   bash scripts/tor_vor_dem_push.sh kern    # TCG-Kern: tests/unit + tests/python
#   bash scripts/tor_vor_dem_push.sh alle    # Kern + tests/nebenbereiche/{unit,python}
#
# Rueckgabewert 0 = nichts Sperrendes rot, der Ablauf darf pushen — seit
#   SC-50 (09.11.2026) auch mit nicht sperrenden Tor-Befunden (Annotation
#   „Tor-Befund", Sperrliste in scripts/tor_sperrliste.py).
# Rueckgabewert 1 = etwas ist rot (oder das Tor konnte nicht pruefen) —
#                   NICHTS pushen.
#
# WARUM ES DAS GIBT (29.09.2026)
# ------------------------------
# Seit dem 22.09.2026 prueft der Wochenlauf seine eigene Ausgabe, bevor er
# pusht. Alle anderen Ablaeufe, die nach main schreiben, taten das nicht:
# die Champions-Nachtlaeufe (04:00, 05:00 UTC), die Pocket-Liste, der
# Limitless-API-Lauf (03:40) und der Preislauf (08:00). Ein Tagesstand,
# der eine Zusicherung rot macht, landete damit ungeprueft auf main —
# und hielt zwei Dinge an: den Deploy (test-Job) UND das Tor des naechsten
# Wochenlaufs, der main plus frische Daten prueft. Gemessen am 29.09.2026:
# eine einzige neue Art im Champions-Pokedex macht zwei JS-Zusicherungen
# rot.
#
# Die Regel: WER NACH MAIN SCHREIBT, PRUEFT VORHER. Dann ist main immer
# gruen, und ein roter Befund bleibt bei dem Ablauf, der ihn verursacht.
#
# Die Paketliste ist dieselbe wie im Testschritt von deploy-pages.yml
# (tests/python/test_tor_und_testschritt_ziehen_gleich.py haelt das fest).
# TOR_OHNE_INSTALL=1 ueberspringt die Installation (fuer die Zusicherung,
# die dieses Skript ausfuehrt).
set -u
cd "$(dirname "$0")/.."

bereich="${1:-kern}"
case "$bereich" in
    kern|alle) ;;
    *) echo "::error::tor_vor_dem_push.sh: unbekannter Bereich '$bereich' (kern|alle)"; exit 1 ;;
esac

zusammenfassung="${GITHUB_STEP_SUMMARY:-/dev/null}"
protokolle="${RUNNER_TEMP:-/tmp}/tor"
mkdir -p "$protokolle"

if ! command -v node >/dev/null 2>&1; then
    echo "::error::node fehlt — das Tor kann nicht pruefen und laesst deshalb NICHTS durch."
    exit 1
fi

if [ "${TOR_OHNE_INSTALL:-0}" != "1" ]; then
    npm install --no-save papaparse >/dev/null 2>&1
    python3 -m pip install --quiet \
        pytest beautifulsoup4 requests lxml \
        zxing-cpp segno Pillow PyYAML >/dev/null 2>&1
fi

# Die Nachschlagetabellen wie im Deploy-Test (deploy-pages.yml, Schritt
# "Nachschlagetabellen fuer die Tests saeen"): 22 Python-Tests lesen
# backend/core/data. Ohne diesen Schritt prueft das Tor etwas anderes als
# der Deploy.
mkdir -p backend/core/data
cp -al data/*.csv data/*.json backend/core/data/ 2>/dev/null \
    || cp -f data/*.csv data/*.json backend/core/data/ 2>/dev/null || true

# SCHRUMPF-WAECHTER (WZ-38, Hausi 07.10.2026) — scripts/schrumpf_waechter.py.
# Unter 0,75 des gestrigen Umfangs: Warnung. Unter 0,5: die Datei bleibt auf
# dem Stand von gestern, der Rest geht durch. Vor den Suiten, damit sie den
# Stand pruefen, der gepusht wird. TOR_OHNE_SCHRUMPF=1 schaltet das ab.
schrumpf=""
if [ "${TOR_OHNE_SCHRUMPF:-0}" != "1" ] && [ -f scripts/schrumpf_waechter.py ]; then
    schrumpf="$(python3 scripts/schrumpf_waechter.py pruefen)"
    if [ -n "$schrumpf" ]; then
        echo "$schrumpf"
        {
            echo ""
            echo "### Schrumpf-Waechter"
            echo ""
            echo "$schrumpf" | sed 's/^/- /'
            echo ""
            echo "STOPP-Dateien bleiben auf dem Stand von gestern (unter 0,5 des alten Umfangs)."
        } >> "$zusammenfassung"
        echo "$schrumpf" | grep -E '^(WARNUNG|STOPP|STOPP-FAMILIE):' | sed 's/^/::warning::Schrumpf-Waechter /'
        # Steht der Commit schon, die zurueckgesetzten Dateien in ihn aufnehmen.
        stopp_dateien="$(echo "$schrumpf" | sed -n -e 's/^STOPP: \([^ ]*\) .*/\1/p' \
            -e 's/^STOPP-FAMILIE: \(.*\) (gehen mit .*/\1/p' | tr ' ' '\n' | grep -v '^$' || true)"
        # SC-41: wie Zurueckgerolltes ansagen (Frischepruefung, Rebase-Tor, SC-37).
        [ -n "$stopp_dateien" ] && echo "$stopp_dateien" >> "${RUNNER_TEMP:-/tmp}/tor_zurueckgerollt.txt"
        if [ -n "$stopp_dateien" ] && git rev-parse -q --verify origin/main >/dev/null \
           && [ -n "$(git rev-list origin/main..HEAD)" ]; then
            # Je Datei einzeln: ein geloeschter, nie getrackter Pfad liesse ein
            # gemeinsames `git add` mit „pathspec did not match" scheitern —
            # und dann waere auch die STOPP-Datei nicht im Commit (Prueffund).
            for f in $stopp_dateien; do git add -A -- "$f" 2>/dev/null || true; done
            [ -f data/data_stand.json ] && git add -- data/data_stand.json
        [ -f data/datenluecken.json ] && git add -- data/datenluecken.json  # SC-29: neu erzeugt
            git commit -q --amend --no-edit || true
        fi
    fi
fi

# SC-37: hat ein frueheres Tor in diesem Job zurueckgerollt (Rebase-Tor in
# push_nach_rebase.sh), gilt dessen Liste auch hier — sonst meldete die
# Frischepruefung den gewollt alten Stempel als Lieferfehler.
if [ -s "${RUNNER_TEMP:-/tmp}/tor_zurueckgerollt.txt" ]; then
    TOR_ZURUECKGEROLLT="${TOR_ZURUECKGEROLLT:-} $(cat "${RUNNER_TEMP:-/tmp}/tor_zurueckgerollt.txt")"
    export TOR_ZURUECKGEROLLT
fi

# WZ-51 (20.11.2026): DIE MELDUNG, NICHT NUR DER NAME. Wochenlauf
# 44686101979 war rot an "3 errors" der Python-Suite und an einer
# JS-Datei — welche Zusicherung mit welcher Meldung, stand nur in den
# Protokollen, und die Artefakte sind ohne Anmeldung nicht lesbar (auch
# nicht aus der Cloud-Sitzung: Blob-Speicher gesperrt). Hier die ersten
# Fehlerzeilen als Hinweis-Annotation (notice: eigenes Kontingent von 10,
# die Warnungen bleiben fuer Schrumpf-Waechter und Tor-Sammelzeile frei).
# WZ-54 (02.12.2026): auch der Abbruch eines ganzen Testprozesses ("✗ …
# abgebrochen", "FATAL ERROR … heap out of memory") — der JS-Laeufer
# druckt dann keine error:-Zeile, und die Detailzeile fehlte ganz.
# EINE Zeile je Suite (hoechstens 4 im Modus alle): die Sammelzeile
# "Tor-Befunde", die zurueckgehalten.py liest (WZ-48), kommt danach und
# darf nicht aus dem Kontingent fallen (Prueffund 20.11.).
tor_detail() {  # $1 Suitenname, $2 Protokoll
    { grep -E '^(ERROR|FAILED) |^✗ .*(abgebrochen|gestorben)|FATAL ERROR' "$2"
      grep -E '^E +[A-Za-z]|^[[:space:]]+error: |^[[:space:]]+not ok [0-9]+ - ' "$2"
    } 2>/dev/null \
        | grep -vE "^[[:space:]]+error: 'test failed'$|^E +assert " \
        | awk '!gesehen[$0]++' \
        | head -n "${TOR_DETAIL_ZEILEN:-3}" | cut -c1-200 \
        | sed -e 's/^[[:space:]]*//' | paste -sd'|' - | sed -e 's/|/ | /g' \
        | cut -c1-700 | sed -e 's/%/%25/g' -e '/^$/d' -e "s/^/::notice::Tor-Detail $1: /" || true
}

rot=0
laeufe=("js-kern|bash scripts/run-js-unit-tests.sh tests/unit"
        "py-kern|python3 -m pytest tests/python -q")
if [ "$bereich" = "alle" ]; then
    laeufe+=("js-neben|bash scripts/run-js-unit-tests.sh tests/nebenbereiche/unit"
             "py-neben|python3 -m pytest tests/nebenbereiche/python -q")
fi

{
    echo "## Tor vor dem Push ($bereich)"
    echo ""
    echo "| Suite | Rueckgabewert | Ergebnis |"
    echo "| --- | ---: | --- |"
} >> "$zusammenfassung"

for lauf in "${laeufe[@]}"; do
    name="${lauf%%|*}"
    befehl="${lauf#*|}"
    log="$protokolle/$name.log"
    bash -c "$befehl" > "$log" 2>&1
    rc=$?
    echo "$rc" > "$protokolle/$name.rc"   # SC-50: die Einordnung braucht ihn (B1)
    ergebnis=$(grep -E 'JS unit tests:|[0-9]+ (passed|failed|error)' "$log" | tail -n 1)
    echo "| $name | $rc | $ergebnis |" >> "$zusammenfassung"
    echo "$name: Rueckgabewert $rc — $ergebnis"
    if [ "$rc" -ne 0 ]; then
        rot=1
        tor_detail "$name" "$log"
    fi
done

# ── SC-50 (09.11.2026): FESTE SPERRLISTE ─────────────────────────────
# Entscheidung Hausi nach Wochenlauf #200: nur die benannten
# Schadenspruefungen in scripts/tor_sperrliste.py sperren (dazu jedes Rot,
# das sich keiner Zusicherung zuordnen laesst). Jede andere rote
# Zusicherung ist ein TOR-BEFUND: die Daten gehen raus, der Befund steht
# als Warnung im Lauf, und steht er zwei Laeufe in Folge, wird der Data
# Guardian rot (WZ-48). Begruendung und Liste: scripts/tor_sperrliste.py.
befunde_datei="$protokolle/befunde.txt"
: > "$befunde_datei"
einordnung() {  # $1 Protokolle, $2 Ausgabe — Rueckgabe 0: nichts sperrt
    [ "${TOR_OHNE_SPERRLISTE:-0}" = "1" ] && return 1
    python3 scripts/tor_sperrliste.py einordnen "$1" "$2"
}
suchordner=""
rm -rf "$protokolle/einordnung" "$protokolle/einordnung2"   # kein Rest eines frueheren Tors
if [ "$rot" -ne 0 ]; then
    mkdir -p "$protokolle/erstlauf" && cp "$protokolle"/*.log "$protokolle/erstlauf/" 2>/dev/null
    if einordnung "$protokolle" "$protokolle/einordnung"; then
        rot=0
        cp "$protokolle/einordnung/befunde.txt" "$befunde_datei" 2>/dev/null || true
    elif [ -d "$protokolle/einordnung" ]; then
        # Die Rueckroll-Suche sieht nur die SPERRENDEN Zeilen — sonst rollte
        # sie Dateien zurueck, nur um einen Befund gruen zu bekommen.
        suchordner="$protokolle/einordnung"
    fi
fi

# ROTE DATEI ZURUECKROLLEN (07.10.2026) — scripts/tor_rollback.py.
# Ist etwas rot, sucht das Tor die Datendatei(en), die es brechen, laesst sie
# auf dem Stand von gestern und prueft ALLE Suiten noch einmal. Gruen = der
# Rest wird freigegeben, laut gemeldet. Nicht heilbar = rot wie bisher.
# TOR_OHNE_ROLLBACK=1 schaltet das ab.
rollback=""
rollback_versucht=0
if [ "$rot" -ne 0 ] && [ "${TOR_OHNE_ROLLBACK:-0}" != "1" ] && [ -f scripts/tor_rollback.py ]; then
    sicherung="$protokolle/rollback"
    rm -rf "$sicherung"; mkdir -p "$sicherung"
    mkdir -p "$protokolle/erstlauf" && cp "$protokolle"/*.log "$protokolle/erstlauf/" 2>/dev/null
    rollback_versucht=1
    if python3 scripts/tor_rollback.py suchen "${suchordner:-$protokolle/erstlauf}" "$sicherung"; then
        # SC-37 (17.10.2026): eine zurueckgerollte Datei traegt den Stempel von
        # gestern, obwohl ihr Erzeuger heute lief. Die Frischepruefung meldete
        # das am dritten Tag als „kommt nicht an (git-add-Liste?)" und machte
        # den zweiten Durchlauf rot (Replica #161). Der Grund ist hier bekannt
        # und benannt — die Frischepruefung nimmt diese Dateien aus; wer laenger
        # als einen Lauf zurueckhaelt, meldet der Data Guardian (zurueckgehalten.py).
        # Vereinigt mit einem frueheren Tor DESSELBEN Jobs (Rebase-Tor in
        # push_nach_rebase.sh): dort ist die zurueckgerollte Datei kein
        # Kandidat mehr, ihr alter Stempel aber weiter gewollt. Die Liste lebt
        # in $RUNNER_TEMP (bleibt ueber die Schritte eines Jobs erhalten).
        TOR_ZURUECKGEROLLT="$(cat "${RUNNER_TEMP:-/tmp}/tor_zurueckgerollt.txt" 2>/dev/null || true) $(python3 -c "import json,sys;print(' '.join(json.load(open(sys.argv[1])).get('zurueck') or []))" "$sicherung/manifest.json" 2>/dev/null || true)"
        export TOR_ZURUECKGEROLLT
        rot2=0
        for lauf in "${laeufe[@]}"; do
            name="${lauf%%|*}"; befehl="${lauf#*|}"
            bash -c "$befehl" > "$protokolle/$name.log" 2>&1
            rc2=$?
            echo "$rc2" > "$protokolle/$name.rc"
            [ "$rc2" -ne 0 ] && rot2=1
        done
        # SC-50: auch nach dem Zurueckrollen sperrt nur, was auf der Liste steht.
        if [ "$rot2" -ne 0 ] && einordnung "$protokolle" "$protokolle/einordnung2"; then
            rot2=0
            cp "$protokolle/einordnung2/befunde.txt" "$befunde_datei" 2>/dev/null || true
        fi
        if [ "$rot2" -eq 0 ]; then
            rot=0
            rollback="$(python3 -c "import json,sys;print(' '.join(json.load(open(sys.argv[1]))['zurueck']))" "$sicherung/manifest.json")"
        else
            python3 scripts/tor_rollback.py zurueck "$sicherung"
            echo "Zurueckrollen heilt nicht alle Suiten — alles wieder wie der Lauf es baute."
            # SC-29 (09.10.2026): die Meldungen des ERSTEN Laufs sind die
            # Ursache; der zweite Lauf zeigt nur, was nach dem Zurueckrollen
            # nicht zusammenpasste. Lauf #150 zeigte ausschliesslich den
            # zweiten und fuehrte damit auf die falsche Spur.
            zweitlauf="$(grep -hE '^✗|^FAILED' "$protokolle"/*.log 2>/dev/null | head -20 || true)"
            cp "$protokolle/erstlauf/"*.log "$protokolle/" 2>/dev/null
            {
                echo ""
                echo "### Zurueckrollen versucht — Zweiter Lauf blieb rot"
                echo ""
                echo "Die Meldungen unten stammen aus dem ERSTEN Lauf (die Ursache). Im zweiten Lauf, nach dem Zurueckrollen, waren rot:"
                echo '```'
                echo "$zweitlauf"
                echo '```'
            } >> "$zusammenfassung"
        fi
    fi
fi
# WAS IM ERSTEN DURCHLAUF ROT WAR (SC-29, 09.10.2026): nach dem Zurueckrollen
# zeigen Protokoll und Zusammenfassung sonst nur den ZWEITEN Durchlauf — die
# Ursache, wegen der eine Datei alt bleibt, waere unsichtbar. Hier wird sie
# benannt, geheilt oder nicht.
# SAMMELZEILE ZUERST (SC-37, Prueffund 17.10.2026): GitHub nimmt hoechstens
# 10 Warnungen je Schritt an. Bei Replica #160 fielen so champions_usage.json
# und weitere Einzelzeilen weg — der Data Guardian (zurueckgehalten.py) haette
# sie nie gesehen. Diese eine Zeile kommt vor allen anderen und nennt jede
# zurueckgehaltene Datei unter data/ (Bilder nur gezaehlt).
if [ -n "$rollback" ]; then
    echo "$rollback" | tr ' ' '\n' | grep -v '^$' >> "${RUNNER_TEMP:-/tmp}/tor_zurueckgerollt.txt"
    daten_gehalten="$(echo "$rollback" | tr ' ' '\n' | grep '^data/' | tr '\n' ' ' | sed 's/ $//')"
    bilder_gehalten="$(echo "$rollback" | tr ' ' '\n' | grep -vc -e '^data/' -e '^$' || true)"
    echo "::warning::Tor hielt zurueck: ${daten_gehalten:-keine Datei unter data/} | Bilder: ${bilder_gehalten:-0}"
fi
if [ "$rollback_versucht" -eq 1 ]; then
    erstlauf_rot="$(grep -hE '^✗|^FAILED' "$protokolle"/erstlauf/*.log 2>/dev/null | head -40 || true)"
    {
        echo ""
        echo "### Rot im ERSTEN Durchlauf (vor dem Zurueckrollen)"
        echo '```'
        echo "${erstlauf_rot:-keine benennbare Zusicherung}"
        echo '```'
        if [ -f "$protokolle/rollback/manifest.json" ]; then
            python3 - "$protokolle/rollback/manifest.json" <<'PY'
import json, sys
m = json.load(open(sys.argv[1]))
for k, t in (("kandidaten", "geaendert in diesem Lauf"), ("zurueck", "auf dem Stand von gestern gelassen"),
             ("einheiten", "Familien (rollen nur gemeinsam)"),
             ("konsistenztests", "Konsistenztests im Orakel"), ("altbefund", "Altbefund, nicht als Orakel gezaehlt")):
    v = m.get(k) or []
    if v:
        print(f"- {t}: " + ", ".join("`" + (" + ".join(x) if isinstance(x, list) else x) + "`" for x in v))
PY
        fi
    } >> "$zusammenfassung"
    echo "$erstlauf_rot" | grep -E '^✗|^FAILED' | head -5 | sed 's/^/::warning::Tor, erster Durchlauf: /' || true
fi
if [ -n "$rollback" ]; then
    {
        echo ""
        echo "### ACHTUNG: Datei(en) auf dem Stand von gestern gelassen"
        echo ""
        echo "Diese Dateien machen Zusicherungen rot und werden NICHT gepusht (main behaelt die alte Fassung):"
        for f in $rollback; do echo "- \`$f\`"; done
        echo ""
        echo "Ursache beheben, dann zieht der naechste Lauf sie nach. Die Daten sind einen Lauf veraltet."
    } >> "$zusammenfassung"
    for f in $rollback; do echo "::warning::Tor: $f bleibt auf dem alten Stand (macht Zusicherungen rot)"; done
    [ -n "${GITHUB_OUTPUT:-}" ] && echo "rollback=$rollback" >> "$GITHUB_OUTPUT"
    # Steht der Commit schon (Lauf nach dem Rebase), die Rueckrollung in ihn aufnehmen.
    if git rev-parse -q --verify origin/main >/dev/null && [ -n "$(git rev-list origin/main..HEAD)" ]; then
        # shellcheck disable=SC2086
        git add -A -- $rollback || true
        [ -f data/data_stand.json ] && git add -- data/data_stand.json
        [ -f data/datenluecken.json ] && git add -- data/datenluecken.json  # SC-29: neu erzeugt
        # WZ-35 (07.10.2026): liegen mehrere Commits vor main, stand die
        # Ruecknahme nur im obersten — die Historie trug die rote Datei
        # weiter. Dann alle Commits zu einem zusammenfassen (Botschaften bleiben).
        if [ "$(git rev-list --count origin/main..HEAD)" -gt 1 ]; then
            botschaft="$(git log --reverse --format='%B' origin/main..HEAD)"
            git reset -q --soft origin/main && git commit -q -m "$botschaft" || true
        else
            git commit -q --amend --no-edit || true
        fi
    fi
fi

if [ "$rot" -ne 0 ]; then
    {
        echo ""
        echo "**Es wird NICHTS gepusht.** \`main\` bleibt auf dem letzten guten Stand."
        echo ""
        echo "### Rot — die Meldungen"
        echo '```'
        grep -hE '^✗|^FAILED|^ *error:|^ *[A-Za-z]*Error|^E ' "$protokolle"/*.log 2>/dev/null | head -80 || true
        echo '```'
        for log in "$protokolle"/*.log; do
            echo ""
            echo "<details><summary>$(basename "$log"), letzte 120 Zeilen</summary>"
            echo ""
            echo '```'
            tail -n 120 "$log"
            echo '```'
            echo "</details>"
        done
    } >> "$zusammenfassung"
    grep -hE '^✗|^FAILED' "$protokolle"/*.log 2>/dev/null | head -20 || true
    echo "::error::Das Tor ist zu: Zusicherungen rot ($bereich) — nicht gepusht. Siehe Zusammenfassung."
    exit 1
fi
if [ -s "$befunde_datei" ]; then
    anzahl_befunde="$(grep -c . "$befunde_datei")"
    {
        echo ""
        echo "### Tor-Befunde (nicht sperrend) — die Daten wurden trotzdem geliefert"
        echo ""
        echo "Diese Zusicherungen sind rot, stehen aber nicht auf der Sperrliste"
        echo "(\`scripts/tor_sperrliste.py\`). Steht ein Befund zwei Laeufe in Folge,"
        echo "wird der Data Guardian rot."
        echo '```'
        cat "$befunde_datei"
        echo '```'
    } >> "$zusammenfassung"
    # Die Annotation ist der Kanal, den scripts/zurueckgehalten.py liest
    # (Zusammenfassungen sind ohne Anmeldung unsichtbar, WZ-41).
    # GitHub nimmt je Schritt nur 10 Warnungen an (SC-37, Replica #160) —
    # deshalb ALLE Befunde zusaetzlich als eine Sammelzeile mit eigenem
    # Kontingent (::notice::). scripts/zurueckgehalten.py liest beide Formen.
    echo "::notice::Tor-Befunde: $(paste -sd'|' "$befunde_datei" | sed 's/|/ | /g')"
    head -n 5 "$befunde_datei" | sed 's/^/::warning::Tor-Befund (nicht sperrend): /'
    [ -n "${GITHUB_OUTPUT:-}" ] && echo "befunde=$anzahl_befunde" >> "$GITHUB_OUTPUT"
    echo "Tor offen mit $anzahl_befunde Befund(en), nichts davon sperrend ($bereich)${rollback:+ — nach Zurueckrollen von: $rollback}."
    exit 0
fi
echo "Tor offen: alle Suiten gruen ($bereich)${rollback:+ — nach Zurueckrollen von: $rollback}."
exit 0
