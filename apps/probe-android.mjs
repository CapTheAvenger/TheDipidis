/**
 * Prüft die Showdown-App im Emulator (Prüfbau, damit die Seite von außen bedienbar ist): Start, Bilder laden, dann OHNE
 * NETZ neu starten und eine Partie beginnen, zuletzt das Replay als Video. Rot, wenn Start oder Üben ohne Netz scheitert.
 *   node apps/probe-android.mjs <Ordner für Bilder>
 */
import { execFileSync } from 'node:child_process';
import { createRequire } from 'node:module';
import { appendFileSync, mkdirSync, writeFileSync } from 'node:fs';
const { _android } = createRequire(import.meta.url)(`${process.env.RUNNER_TEMP}/pw/node_modules/playwright-core`);
const AUS = process.argv[2], ID = 'app.thedipidis.showdown'; mkdirSync(AUS, { recursive: true });
const adb = (...a) => execFileSync('adb', a, { encoding: 'utf8', maxBuffer: 1e8 }), sh = (c) => adb('shell', c);
const warte = (ms) => new Promise((r) => setTimeout(r, ms));
const bild = (n) => writeFileSync(`${AUS}/${n}.png`, execFileSync('adb', ['exec-out', 'screencap', '-p'], { maxBuffer: 1e8 }));
const notiz = (t) => { console.log(t); appendFileSync(`${AUS}/protokoll.txt`, t + '\n'); };
const UNTERWEGS = 'text=/^Üben ohne Netz$|^Practise offline$/';
let rot = 0; const pruefe = (n, ok, was = '') => { notiz(`${ok ? 'ok ' : 'ROT'} ${n} ${was}`); if (!ok) { rot++; console.log(`::error::${n} ${was}`); } };

adb('install', '-r', 'apps/showdown/android/app/build/outputs/apk/debug/app-debug.apk');
const [geraet] = await _android.devices();
geraet.setDefaultTimeout(60000);
const starte = async () => { sh(`am force-stop ${ID}`); await warte(1500); sh(`am start -W -n ${ID}/.MainActivity`); const p = await (await geraet.webView({ pkg: ID })).page(); await p.waitForSelector('[data-bereich="practice"]', { timeout: 90000 }); return p; };
sh(`am start -W -n ${ID}/.WidgetBild`); await warte(25000); bild('0-widget'); {
  const w = sh(`run-as ${ID} cat shared_prefs/widget.xml || true`);
  pruefe('Widget hat die Prognose geladen', w.includes('meta_prognose') && w.includes('archetyp_name'), sh('logcat -d -s Widget:W | tail -3'));
  pruefe('Widget hat die Termine geladen', w.includes('major_termine') && w.includes('datum'));
}
try {
  let p = await starte();
  notiz(await p.evaluate(() => navigator.userAgent + ' Brücke ' + !!window.DipidisApp + ' Plugins ' + Object.keys(Capacitor.Plugins).join(',')));
  pruefe('Brücke läuft in der App', await p.evaluate(() => !!window.DipidisApp));
  bild('1-start');
  await p.click('[data-bereich="practice"]'); await p.waitForSelector(UNTERWEGS, { timeout: 60000 });
  const lies = () => p.evaluate(() => [...document.querySelectorAll('h2')].find((h) => /^(Üben ohne Netz|Practise offline)$/.test(h.innerText.trim()))?.parentElement.innerText.replace(/\n/g, ' | '));
  await warte(4000); notiz('Netz ' + await p.evaluate(async () => JSON.stringify(await Capacitor.Plugins.Network.getStatus())) + ' ' + await lies());
  await p.click('[data-unterwegs-decks]', { timeout: 2000 }).catch(() => {});
  let letzte = ''; for (let i = 0; i < 60; i++) { await warte(5000); const t = await lies(); if (/MB/.test(t)) letzte = t; else break; }
  notiz('Bilder: ' + letzte + ' -> ' + await lies()); bild('2-bilder');
  pruefe('Bilder der Decks liegen auf dem Handy', /Alle Decks|Every deck/.test(await lies()), await lies());

  sh('svc wifi disable'); sh('svc data disable'); await warte(3000);
  p = await starte(); pruefe('Start ohne Netz', true, 'navigator.onLine ' + await p.evaluate(() => navigator.onLine));
  await p.click('[data-bereich="practice"]'); await warte(3000);
  await p.click('text=/^Beide Seiten$|^Both sides$/').catch(() => {}); await warte(500);
  for (const n of [0, 1]) { await p.evaluate((k) => { const d = [...document.querySelectorAll('button,[role=button]')].filter((b) => /Tier 1/.test(b.innerText)); d[k]?.click(); }, n); await warte(700); }
  bild('3-decks-ohne-netz');
  await p.click('text=/^Partie starten$|^Start game$/'); await warte(5000);
  bild('4-partie-ohne-netz');
  const b = await p.evaluate(() => { const i = [...document.images].filter((x) => x.src.startsWith('http') && x.complete); return { n: i.length, kaputt: i.filter((x) => !x.naturalWidth).length, text: document.body.innerText.slice(0, 200) }; });
  pruefe('Partie ohne Netz, alle Kartenbilder da', b.n > 5 && b.kaputt === 0, JSON.stringify(b));

  // Video: ein kurzes Replay reicht. Das Erlaubnis-Fenster gehört Android und wird über seine Beschriftung bedient.
  // Manchmal steht hier erst ein Mulligan-Fenster
  for (let i = 0; i < 4; i++) { if (!(await p.evaluate(() => { const b = [...document.querySelectorAll('.fixed button')].find((x) => /^(Weiter|Continue)$/.test(x.innerText.trim())); b?.click(); return !!b; }))) break; await warte(800); }
  await p.evaluate(() => { window.confirm = () => true; }); await p.click('text=/^TCG Showdown$/'); await warte(1500);
  await p.click('[data-bereich="replays"]'); await p.click('text=/^Ansehen$|^View$|^Watch$/'); await p.click('[data-replay-video]'); await warte(500); bild('5-video-frage'); await p.click('[data-video-los]');
  await warte(4000);
  for (let i = 0; i < 4; i++) {
    sh('uiautomator dump /sdcard/u.xml'); const x = sh('cat /sdcard/u.xml');
    const k = [...x.matchAll(/text="([^"]*)"[^>]*?bounds="\[(\d+),(\d+)\]\[(\d+),(\d+)\]"/g)].find((m) => /^(start now|start recording|start|share screen|next|jetzt starten|starten)$/i.test(m[1]));
    if (!k) { notiz('kein Knopf mehr: ' + [...x.matchAll(/text="([^"]+)"/g)].map((m) => m[1]).slice(0, 12).join(' / ')); break; }
    notiz('tippe ' + k[1]); sh(`input tap ${(+k[2] + +k[4]) / 2} ${(+k[3] + +k[5]) / 2}`); await warte(2500);
  }
  bild('6-aufnahme'); await warte(15000); bild('7-teilen');
  const f = sh(`run-as ${ID} ls -la cache`).split('\n').find((z) => /\.mp4/.test(z)) || ''; notiz('Video ' + f);
  pruefe('Video ist entstanden', +(/\s(\d{4,})\s/.exec(f)?.[1] ?? 0) > 20000, f);
  const name = /(\S+\.mp4)/.exec(f)?.[1]; if (name) writeFileSync(`${AUS}/replay.mp4`, execFileSync('adb', ['exec-out', 'run-as', ID, 'cat', `cache/${name}`], { maxBuffer: 2e8 }));
} catch (e) { pruefe('Ablauf', false, String(e).slice(0, 400)); bild('9-abbruch'); }
sh('svc wifi enable'); sh('svc data enable');
appendFileSync(`${AUS}/protokoll.txt`, execFileSync('bash', ['-c', `adb logcat -d | grep -iE "Capacitor|Aufnahme|FATAL|AndroidRuntime" | tail -60`], { encoding: 'utf8' }));
appendFileSync(`${AUS}/protokoll.txt`, sh(`dumpsys package ${ID}`).split('\n').filter((z) => /thedipidis\.app:|versionName/.test(z)).join('\n'));
process.exit(rot ? 1 : 0);
