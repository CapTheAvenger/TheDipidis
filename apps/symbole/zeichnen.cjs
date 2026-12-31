/* Zeichnet die Symbole und Startbilder der Apps aus der Marke (images/marke). Aufruf: PLAYWRIGHT_MODUL=$(npm root -g)/playwright node apps/symbole/zeichnen.cjs */
const { chromium } = require(process.env.PLAYWRIGHT_MODUL || 'playwright'), fs = require('fs'), path = require('path');
const M = path.join(__dirname, '../../images/marke'), uri = (f) => 'data:image/webp;base64,' + fs.readFileSync(path.join(M, f)).toString('base64');
const b0 = uri('b0.webp'), b1 = uri('b1.webp'), logo = uri('logo.webp');
const karte = (dreh, x, innen) => `<div style="position:absolute;left:50%;top:50%;width:380px;height:532px;margin:-266px 0 0 -190px;border-radius:40px;transform:translateX(${x}px) rotate(${dreh}deg);background:linear-gradient(160deg,#4d2a63,#221433);border:14px solid #c08be0;box-shadow:0 0 60px #9a4fd077,0 20px 50px #0009;display:flex;align-items:center;justify-content:center">${innen}</div>`;
const D = `${karte(-13, -165, '')}${karte(13, 165, '')}${karte(0, 0, '')}<img src="${b0}" style="position:absolute;left:50%;top:50%;width:600px;transform:translate(-50%,-50%);filter:drop-shadow(0 16px 26px #000b)">`;
const blitz = '<svg viewBox="0 0 64 64" width="560" height="560" style="position:absolute;left:50%;top:50%;transform:translate(-50%,-50%);filter:drop-shadow(0 14px 22px #000c)"><path d="M37 5 14 36h15l-5 23 26-33H34z" fill="#f7d046" stroke="#fff3c0" stroke-width="1.4" stroke-linejoin="round"/></svg>';
const S = `${karte(-15, -150, '')}${karte(15, 150, '')}${blitz}<img src="${b1}" style="position:absolute;width:250px;right:120px;bottom:120px;transform:rotate(14deg);filter:drop-shadow(0 10px 16px #000b)">`;
const G = { dipidis: 'radial-gradient(circle at 50% 42%,#4a2560,#14101f 78%)', showdown: 'radial-gradient(circle at 50% 42%,#8b3f68,#3a1a34 80%)' };
(async () => {
  const br = await chromium.launch(), p = await br.newPage({ viewport: { width: 1024, height: 1024 } });
  const bild = async (datei, w, html, klar) => { await p.setViewportSize({ width: w, height: w }); await p.setContent(`<body style="margin:0;width:${w}px;height:${w}px;overflow:hidden;position:relative;font-family:sans-serif;${html[0]}">${html[1]}`); await p.waitForTimeout(150); await p.screenshot({ path: path.join(__dirname, datei), omitBackground: !!klar }); };
  for (const [a, m] of [['dipidis', D], ['showdown', S]]) {
    await bild(`${a}-1024.png`, 1024, [`background:${G[a]}`, m]);
    // Android schneidet das Vordergrundbild rund zu: Motiv in die inneren zwei Drittel
    await bild(`${a}-vorn.png`, 1024, ['', `<div style="position:absolute;inset:0;transform:scale(.62)">${m}</div>`], true);
  }
  await bild('dipidis-start.png', 1366, ['background:#14142b', `<div style="position:absolute;inset:0;display:flex;align-items:center;justify-content:center"><img src="${logo}" style="width:560px;clip-path:inset(0 0 12% 0);mix-blend-mode:lighten"></div>`]);
  await bild('showdown-start.png', 1366, ['background:#14142b', `<div style="position:absolute;inset:0;transform:scale(.3)">${S.replace(/right:120px;bottom:120px/, 'left:760px;top:760px')}</div><div style="position:absolute;top:880px;width:100%;text-align:center;color:#fff;font-weight:900;font-size:58px">TCG Showdown</div>`]);
  await br.close();
})();
