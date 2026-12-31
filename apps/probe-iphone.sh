#!/usr/bin/env bash
# Startet die App im Simulator, folgt einem Link aus der anderen App und legt Bilder ab. Rot, wenn sie nicht startet.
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
bild() { xcrun simctl io "$SIM" screenshot "$AUS/$1.png" >/dev/null 2>&1; sips -Z 1100 "$AUS/$1.png" >/dev/null; }
xcrun simctl launch "$SIM" "$ID"; sleep 3; bild 1-start; sleep 30; bild 2-geladen
if [ "$APP" = dipidis ]; then ZIEL='%2F%23meta-call'; else ZIEL='%2Fshowdown%2F%3Fziel%3Donline'; fi
xcrun simctl openurl "$SIM" "$SCHEMA://open?p=$ZIEL"; sleep 3; bild 3-frage; sleep 12; bild 4-link
xcrun simctl spawn "$SIM" launchctl list | grep -q "$ID" || { echo "::error::$ID laeuft nicht mehr"; exit 1; }
xcrun simctl spawn "$SIM" log show --last 2m --predicate 'process == "App"' --style compact 2>/dev/null | grep -iE "⚡|error" | head -60 > "$AUS/protokoll.txt" || true
