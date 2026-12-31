/**
 * Macht aus der Vorlage von Capacitor das fertige iPhone- bzw. Android-Projekt (31.12.2026).
 *   node apps/bauen.mjs <dipidis|showdown> <ios|android>
 * Die Projekte selbst liegen nicht im Repo: Sie entstehen bei jedem Lauf neu aus den festen Fassungen im Lockfile, und
 * hier steht nur, was an ihnen anders ist. Findet eine Ersetzung ihre Stelle nicht, bricht der Lauf ab.
 */
import { execFileSync } from 'node:child_process';
import { cpSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const HIER = dirname(fileURLToPath(import.meta.url));
const [app, plattform] = process.argv.slice(2);
export const APPS = {
  dipidis: {
    schema: 'thedipidis', andere: 'tcgshowdown', andereId: 'app.thedipidis.showdown',
    kurz: [['Meta', '/#current-meta'], ['Meine Decks', '/#decks'], ['Battle Journal', '/#journal'], ['Meta Call', '/#meta-call']],
    ios: { NSPhotoLibraryAddUsageDescription: 'Damit du Deckbilder in deinen Fotos sichern kannst.', NSCameraUsageDescription: 'Damit du Karten scannen und Bilder direkt aufnehmen kannst.', NSPhotoLibraryUsageDescription: 'Damit du Bilder auswählen kannst.' },
  },
  showdown: {
    schema: 'tcgshowdown', andere: 'thedipidis', andereId: 'app.thedipidis.dipidis',
    kurz: [['Üben', '/showdown/?ziel=practice'], ['Lobby und Code', '/showdown/?ziel=online'], ['Meine Decks', '/showdown/?ziel=decks'], ['Replays', '/showdown/?ziel=replays']],
    ios: { NSPhotoLibraryAddUsageDescription: 'Damit du Bilder in deinen Fotos sichern kannst.' },
  },
};
const A = APPS[app];
if (!A || !['ios', 'android'].includes(plattform)) { console.error('Aufruf: node apps/bauen.mjs <dipidis|showdown> <ios|android>'); process.exit(2); }
const ORDNER = join(HIER, app);
const xml = (s) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/"/g, '&quot;');
const link = (p) => `${A.schema}://open?${new URLSearchParams({ p })}`;
function aendere(datei, paare) {
  const pfad = join(ORDNER, datei);
  let s = readFileSync(pfad, 'utf8');
  for (const [alt, neu] of paare) {
    if (!s.includes(alt)) throw new Error(`${datei}: Stelle nicht gefunden: ${alt}`);
    s = s.split(alt).join(neu);
  }
  writeFileSync(pfad, s);
}

rmSync(join(ORDNER, plattform), { recursive: true, force: true });
execFileSync('npx', ['cap', 'add', plattform], { cwd: ORDNER, stdio: 'inherit' });

if (plattform === 'ios') {
  const strings = (l) => `<array>${l.map((x) => `<string>${xml(x)}</string>`).join('')}</array>`;
  const kurz = A.kurz.map(([t, p], i) => `<dict><key>UIApplicationShortcutItemType</key><string>k${i}</string><key>UIApplicationShortcutItemTitle</key><string>${xml(t)}</string><key>UIApplicationShortcutItemUserInfo</key><dict><key>url</key><string>${xml(link(p))}</string></dict></dict>`).join('');
  aendere('ios/App/App/Info.plist', [['<key>UILaunchStoryboardName</key>',
    `<key>WKAppBoundDomains</key>${strings(['thedipidis.app', 'localhost'])}
	<key>LSApplicationQueriesSchemes</key>${strings([A.andere])}
	<key>CFBundleURLTypes</key><array><dict><key>CFBundleURLName</key><string>app.thedipidis.${app}</string><key>CFBundleURLSchemes</key>${strings([A.schema])}</dict></array>
	<key>UIApplicationShortcutItems</key><array>${kurz}</array>
	<key>ITSAppUsesNonExemptEncryption</key><false/>
	${Object.entries(A.ios).map(([k, v]) => `<key>${k}</key><string>${xml(v)}</string>`).join('\n\t')}
	<key>UILaunchStoryboardName</key>`],
    ['<key>CFBundleDevelopmentRegion</key>\n\t<string>en</string>', '<key>CFBundleDevelopmentRegion</key>\n\t<string>de</string>'],
    ['<string>armv7</string>', '<string>arm64</string>']]);
  const delegate = join(ORDNER, 'ios/App/App/AppDelegate.swift');
  writeFileSync(delegate, readFileSync(delegate, 'utf8').replace('import Capacitor', 'import AVFoundation\nimport Capacitor\nimport ReplayKit\nimport SwiftUI\nimport Vision\nimport VisionKit\nimport WebKit')
    + readFileSync(join(HIER, 'nativ/AppViewController.swift'), 'utf8').replace('// @dipidis', app === 'dipidis' ? 'bridge?.registerPluginInstance(KartenScanPlugin())' : '').replace('// @widgetbild', app === 'dipidis' ? readFileSync(join(HIER, 'nativ/Widgetbild.swift'), 'utf8').trim() : '')
    + (app === 'dipidis' ? readFileSync(join(HIER, 'nativ/KartenScan.swift'), 'utf8') : ''));
  if (app === 'dipidis') {
    // Startbildschirm-Widget (TS-53) als eigenes Ziel; belegt bei Sideloadly eine zweite App-Kennung
    const w = join(ORDNER, 'ios/App/DipidisWidget');
    mkdirSync(w, { recursive: true });
    for (const n of ['Widget.swift', 'WidgetStart.swift']) cpSync(join(HIER, 'nativ', n), join(w, n));
    cpSync(join(HIER, 'nativ/Widget-Info.plist'), join(w, 'Info.plist'));
    execFileSync('ruby', [join(HIER, 'nativ/widget-ziel.rb'), join(ORDNER, 'ios/App/App.xcodeproj'), 'app.thedipidis.dipidis.widget'], { stdio: 'inherit' });
  }
  // Kurzbefehle auf dem Symbol: als Link an dieselbe Stelle geben, die auch Links aus der anderen App annimmt.
  aendere('ios/App/App/SceneDelegate.swift', [
    ['window?.rootViewController = CAPBridgeViewController()', 'window?.rootViewController = RahmenViewController()'],
    ['willConnectTo: session, options: connectionOptions)\n', 'willConnectTo: session, options: connectionOptions)\n        oeffneKurzbefehl(connectionOptions.shortcutItem)\n        pruefLink()\n'],
    ['    func scene(_ scene: UIScene, continue userActivity', readFileSync(join(HIER, 'nativ/Kurzbefehle.swift'), 'utf8') + '    func scene(_ scene: UIScene, continue userActivity'],
  ]);
  cpSync(join(HIER, `symbole/${app}-1024.png`), join(ORDNER, 'ios/App/App/Assets.xcassets/AppIcon.appiconset/AppIcon-512@2x.png'));
  for (const n of ['', '-1', '-2']) cpSync(join(HIER, `symbole/${app}-start.png`), join(ORDNER, `ios/App/App/Assets.xcassets/Splash.imageset/splash-2732x2732${n}.png`));
} else {
  const main = 'android/app/src/main';
  const filter = `
            <intent-filter>
                <action android:name="android.intent.action.VIEW" />
                <category android:name="android.intent.category.DEFAULT" />
                <category android:name="android.intent.category.BROWSABLE" />
                <data android:scheme="${A.schema}" />
            </intent-filter>
            <intent-filter android:autoVerify="true">
                <action android:name="android.intent.action.VIEW" />
                <category android:name="android.intent.category.DEFAULT" />
                <category android:name="android.intent.category.BROWSABLE" />
                <data android:scheme="https" android:host="thedipidis.app" android:pathPrefix="/showdown" />
            </intent-filter>
            <meta-data android:name="android.app.shortcuts" android:resource="@xml/kurzbefehle" />

        </activity>`;
  aendere(`${main}/AndroidManifest.xml`, [['\n        </activity>', filter],
    ['<uses-permission android:name="android.permission.INTERNET" />', `<uses-permission android:name="android.permission.INTERNET" />
    <uses-permission android:name="android.permission.VIBRATE" />
    <uses-permission android:name="android.permission.FOREGROUND_SERVICE" />
    <uses-permission android:name="android.permission.FOREGROUND_SERVICE_MEDIA_PROJECTION" />
    <queries><package android:name="${A.andereId}" /><intent><action android:name="android.intent.action.VIEW" /><data android:scheme="${A.andere}" /></intent></queries>`],
    ['android:allowBackup="true"', 'android:allowBackup="false"'],
    ['\n        <provider', '\n        <service android:name=".AufnahmeDienst" android:foregroundServiceType="mediaProjection" android:exported="false" />\n        <receiver android:name=".WidgetAnbieter" android:exported="false"><intent-filter><action android:name="android.appwidget.action.APPWIDGET_UPDATE" /></intent-filter><meta-data android:name="android.appwidget.provider" android:resource="@xml/widget_info" /></receiver>\n\n        <provider']]);
  for (const n of ['MainActivity', 'AufnahmePlugin', 'AufnahmeDienst', 'WidgetAnbieter']) writeFileSync(join(ORDNER, main, `java/app/thedipidis/${app}/${n}.java`), `package app.thedipidis.${app};\n\n${readFileSync(join(HIER, `nativ/${n}.java`), 'utf8')}`);
  const res = join(ORDNER, main, 'res');
  mkdirSync(join(res, 'xml'), { recursive: true });
  // Startbildschirm-Widget (TS-53) und sein Prüfbild, das nur im Prüfbau steckt
  mkdirSync(join(res, 'layout'), { recursive: true }); cpSync(join(HIER, 'nativ/widget.xml'), join(res, 'layout/widget.xml'));
  writeFileSync(join(res, 'drawable/widget_grund.xml'), '<shape xmlns:android="http://schemas.android.com/apk/res/android"><solid android:color="#14142b" /><corners android:radius="20dp" /></shape>\n');
  writeFileSync(join(res, 'xml/widget_info.xml'), '<appwidget-provider xmlns:android="http://schemas.android.com/apk/res/android" android:minWidth="250dp" android:minHeight="110dp" android:targetCellWidth="4" android:targetCellHeight="2" android:resizeMode="horizontal|vertical" android:updatePeriodMillis="21600000" android:initialLayout="@layout/widget" android:previewLayout="@layout/widget" android:widgetCategory="home_screen" />\n');
  const pruef = join(ORDNER, 'android/app/src/debug'); mkdirSync(join(pruef, `java/app/thedipidis/${app}`), { recursive: true });
  writeFileSync(join(pruef, `java/app/thedipidis/${app}/WidgetBild.java`), `package app.thedipidis.${app};\n\n${readFileSync(join(HIER, 'nativ/WidgetBild.java'), 'utf8')}`);
  writeFileSync(join(pruef, 'AndroidManifest.xml'), '<manifest xmlns:android="http://schemas.android.com/apk/res/android"><application><activity android:name=".WidgetBild" android:exported="true" android:theme="@android:style/Theme.NoTitleBar.Fullscreen" /></application></manifest>\n');
  writeFileSync(join(res, 'xml/kurzbefehle.xml'), `<?xml version="1.0" encoding="utf-8"?>
<shortcuts xmlns:android="http://schemas.android.com/apk/res/android">
${A.kurz.map(([, p], i) => `  <shortcut android:shortcutId="k${i}" android:enabled="true" android:icon="@mipmap/ic_launcher" android:shortcutShortLabel="@string/kurz_${i}"><intent android:action="android.intent.action.VIEW" android:targetPackage="app.thedipidis.${app}" android:targetClass="app.thedipidis.${app}.MainActivity" android:data="${xml(link(p))}" /></shortcut>`).join('\n')}
</shortcuts>
`);
  aendere(`${main}/res/values/strings.xml`, [['</resources>', `${A.kurz.map(([t], i) => `    <string name="kurz_${i}">${xml(t)}</string>`).join('\n')}\n</resources>`]]);
  rmSync(join(res, 'drawable-v24/ic_launcher_foreground.xml'));
  for (const [d, n] of Object.entries({ mdpi: 1, hdpi: 1.5, xhdpi: 2, xxhdpi: 3, xxxhdpi: 4 })) {
    const bild = (quelle, px, ziel) => execFileSync('python3', [join(HIER, 'symbole/klein.py'), join(HIER, `symbole/${app}-${quelle}.png`), String(px), join(res, `mipmap-${d}`, ziel)]);
    bild('1024', 48 * n, 'ic_launcher.png'); bild('1024', 48 * n, 'ic_launcher_round.png'); bild('vorn', 108 * n, 'ic_launcher_foreground.png');
  }
  aendere(`${main}/res/values/ic_launcher_background.xml`, [['#FFFFFF', '#14142b']]);
  // Fassung und Unterschrift: der Prüfschlüssel liegt im Repo (apps/README.md), damit neue Fassungen über alte installierbar bleiben.
  const nr = process.env.APP_NUMMER || '1';
  aendere('android/app/build.gradle', [['versionCode 1\n', `versionCode ${nr}\n`], ['versionName "1.0"', `versionName "1.0.${nr}"`],
    ['    buildTypes {\n', `    signingConfigs {\n        test { storeFile file('${join(HIER, 'nativ/test.keystore').replace(/\\/g, '/')}'); storePassword 'android'; keyAlias 'androiddebugkey'; keyPassword 'android' }\n    }\n    buildTypes {\n`],
    ['            minifyEnabled false\n', '            minifyEnabled false\n            signingConfig signingConfigs.test\n']]);
}
console.log(`${app}/${plattform} vorbereitet`);
