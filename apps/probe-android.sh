#!/usr/bin/env bash
# Startet die Showdown-APK im Emulator, folgt einem Link und legt Bilder ab. Rot, wenn die App abstuerzt.
set -euo pipefail
AUS=$1; mkdir -p "$AUS"; ID=app.thedipidis.showdown
adb install -r fertig/TCG-Showdown-Android.apk
bild() { adb exec-out screencap -p > "$AUS/$1.png"; }
adb shell am start -W -n $ID/.MainActivity; sleep 45; bild 1-geladen
adb shell am start -W -a android.intent.action.VIEW -d "'tcgshowdown://open?p=%2Fshowdown%2F%3Fziel%3Donline'" $ID; sleep 15; bild 2-link
adb shell input keyevent KEYCODE_BACK; sleep 3; bild 3-zurueck
adb shell svc wifi disable; adb shell svc data disable; adb shell am force-stop $ID; sleep 2
adb shell am start -W -n $ID/.MainActivity; sleep 20; bild 4-ohne-netz
adb shell svc wifi enable; adb shell svc data enable
adb shell dumpsys package $ID | grep -A3 -iE "domain|versionName" | head -12 > "$AUS/protokoll.txt" || true
adb logcat -d | grep -iE "Capacitor|chromium|FATAL" | tail -60 >> "$AUS/protokoll.txt" || true
adb logcat -d | grep -A6 "FATAL EXCEPTION" | grep -q "$ID" && { echo "::error::Absturz"; exit 1; } || true
