#!/usr/bin/env bash
# Startet die App im Simulator, folgt einem Link aus der anderen App, startet einmal ohne Netz und legt Bilder ab.
#   probe-iphone.sh <dipidis|showdown> <Ordner fuer Bilder>      (im Ordner ios/App)
set -euo pipefail
APP=$1; AUS=$2; mkdir -p "$AUS"
ID=app.thedipidis.$APP; SCHEMA=$([ "$APP" = dipidis ] && echo thedipidis || echo tcgshowdown)
SIM=$(xcrun simctl list devices available -j | python3 -c "
import json,sys
d=json.load(sys.stdin)['devices']
print(next(g['udid'] for r in sorted(d,reverse=True) if 'iOS' in r for g in d[r] if g['name'].startswith('iPhone') and 'Pro' in g['name'] and 'Max' not in g['name']))")
xcodebuild -project App.xcodeproj -scheme App -configuration Debug -sdk iphonesimulator -destination "id=$SIM" -derivedDataPath "$RUNNER_TEMP/sim" CODE_SIGNING_ALLOWED=NO build 2>&1 | grep -E "error:|BUILD"
xcrun simctl boot "$SIM" || true; xcrun simctl bootstatus "$SIM" -b >/dev/null
xcrun simctl install "$SIM" "$RUNNER_TEMP/sim/Build/Products/Debug-iphonesimulator/App.app"
bild() { xcrun simctl io "$SIM" screenshot "$AUS/$1.png" >/dev/null 2>&1; sips -Z 1300 "$AUS/$1.png" >/dev/null; }
start() { xcrun simctl terminate "$SIM" "$ID" 2>/dev/null || true; sleep 2; xcrun simctl launch "$SIM" "$ID" -AppleLanguages "(de)" -AppleLocale de_DE "$@"; }
start; sleep 3; bild 1-start; sleep 40; bild 2-geladen
if [ "$APP" = dipidis ]; then start -widgetbild 1; sleep 25; bild 0-widget
  test -d "$RUNNER_TEMP/sim/Build/Products/Debug-iphonesimulator/App.app/PlugIns/DipidisWidget.appex" || { echo "::error::Das Widget steckt nicht in der App"; exit 1; }
  plutil -p "$(xcrun simctl get_app_container "$SIM" "$ID" data)/Library/Preferences/$ID.plist" | grep -c widget-stand || { echo "::error::Das Widget hat keine Daten geladen"; exit 1; }
fi
if [ "$APP" = dipidis ]; then ZIEL='%2F%23meta-call'; else ZIEL='%2Fshowdown%2F%3Fziel%3Dpractice'; fi
start -startlink "$SCHEMA://open?p=$ZIEL"; sleep 45; bild 3-link
# Ohne Netz: die Namen der Server zeigen ins Leere, der Lauf selbst behaelt seine Verbindung
echo "127.0.0.1 thedipidis.app limitlesstcg.nyc3.cdn.digitaloceanspaces.com www.pokemonproxies.com pokemonproxies.com" | sudo tee -a /etc/hosts >/dev/null
sudo dscacheutil -flushcache; sudo killall -HUP mDNSResponder || true
start -startlink "$SCHEMA://open?p=$ZIEL"; sleep 30; bild 4-ohne-netz
sudo sed -i '' '/thedipidis.app limitless/d' /etc/hosts
LISTE=$(xcrun simctl spawn "$SIM" launchctl list)
grep -q "$ID" <<<"$LISTE" || { echo "::error::$ID laeuft nicht mehr"; exit 1; }
xcrun simctl spawn "$SIM" log show --last 5m --predicate 'process == "App" AND (eventMessage CONTAINS "JS" OR eventMessage CONTAINS "Capacitor" OR eventMessage CONTAINS "⚡")' --style compact 2>/dev/null | tail -80 > "$AUS/protokoll.txt" || true
