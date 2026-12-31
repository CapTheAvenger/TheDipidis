'use strict';
/* WZ-31 (390-px-Pruefung als Warnung) und WZ-37 (Pin auf ubuntu-24.04),
   Hausi 07.10.2026. Die Befundregel wird ausgefuehrt, die Ablaufdateien gelesen
   (Kommentare vorher entfernt). */
const { describe, it } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const W = path.join(__dirname, '..', '..');
const ohneKommentare = (s) => s.split('\n').map((z) => z.replace(/(^|\s)#.*$/, '')).join('\n');

describe('WZ-37: alle Ablaeufe auf ubuntu-24.04 festgelegt', () => {
    const ordner = path.join(W, '.github', 'workflows');
    const dateien = fs.readdirSync(ordner).filter((f) => /\.ya?ml$/.test(f));
    it('kein Ablauf laeuft auf ubuntu-latest (wechselt am 19.10.2026 auf Ubuntu 26)', () => {
        const latest = dateien.filter((f) => /runs-on:\s*ubuntu-latest/.test(ohneKommentare(fs.readFileSync(path.join(ordner, f), 'utf8'))));
        assert.deepEqual(latest, []);
    });
    it('jeder runs-on nennt eine feste Version', () => {
        for (const f of dateien) {
            for (const m of ohneKommentare(fs.readFileSync(path.join(ordner, f), 'utf8')).matchAll(/runs-on:\s*(\S+)/g)) {
                assert.match(m[1], /^(ubuntu-\d\d\.\d\d|macos-\d\d)$/, `${f}: ${m[1]}`);
            }
        }
    });
});

describe('WZ-31: 390-px-Pruefung sperrt Code, warnt bei Daten', () => {
    const lies = (f) => ohneKommentare(fs.readFileSync(path.join(W, '.github', 'workflows', f), 'utf8'));
    const schritt = (yml, aufruf) => {
        const i = yml.indexOf(aufruf);
        assert.ok(i > 0, 'Schritt fehlt: ' + aufruf);
        return yml.slice(yml.lastIndexOf('- name:', i), i + aufruf.length);
    };
    it('im PR scharf, vor dem Merge', () => {
        const b = schritt(lies('visual-nonmeta.yml'), 'node pruefe-390.js ..');
        assert.match(b, /PRUEF_390_SPERRE:\s*'1'/);
        assert.match(b, /github\.event_name == 'pull_request'/);
        assert.doesNotMatch(b, /continue-on-error/);
    });
    it('im Deploy: die Bedingung wird ausgefuehrt — Code sperrt, reiner Datenpush warnt', () => {
        const { execFileSync } = require('child_process');
        const deploy = lies('deploy-pages.yml');
        const b = schritt(deploy, 'node pruefe-390.js ../_site');
        assert.doesNotMatch(b, /continue-on-error/);
        assert.match(deploy.slice(deploy.indexOf('\n  build:'), deploy.indexOf('node pruefe-390.js')), /fetch-depth: 2/);
        const skript = b.slice(b.indexOf('export PRUEF_390_SPERRE=0'), b.indexOf('rc=0'));
        const fahre = (ereignis, dateien) => execFileSync('bash', ['-c',
            `git() { [ -n "${'$'}DATEIEN" ] && printf '%s\\n' ${'$'}DATEIEN; }\n`
            + skript.replace('${{ github.event_name }}', ereignis) + '\necho $PRUEF_390_SPERRE'],
            { env: { ...process.env, DATEIEN: dateien } }).toString().trim();
        assert.equal(fahre('push', 'css/a.css data/x.csv'), '1');
        assert.equal(fahre('push', 'data/x.csv images/b.png'), '0');
        assert.equal(fahre('push', ''), '0');
        assert.equal(fahre('workflow_dispatch', 'css/a.css'), '0');
        // Das Ende: ein Absturz der Messung haelt nur mit Sperre an.
        const ab = deploy.indexOf('rc=0', deploy.indexOf('export PRUEF_390_SPERRE=0'));
        const ende = deploy.slice(ab, deploy.indexOf('exit "$rc"', ab) + 10);
        const rc = (sperre, code = 7) => { try { execFileSync('bash', ['-ec', `timeout() { return ${code}; }\n` + ende], { env: { ...process.env, PRUEF_390_SPERRE: sperre } }); return 0; } catch (e) { return e.status; } };
        assert.equal(rc('0'), 0);
        assert.equal(rc('1'), 7);
        // Haengt der Browser (timeout: 124), ist nichts gemessen — das sperrt nicht.
        assert.equal(rc('1', 124), 0);
    });
    it('gesperrt wird nur bei einem echten Fund', async () => {
        const m = await import(path.join(W, 'prerender', 'pruefe-390.js'));
        const quer = m.befunde('x', { breite: 390, quer: true, scrollBreite: 420, querVerursacher: [], klein: [] });
        const klein = m.befunde('x', { breite: 390, quer: false, scrollBreite: 390, querVerursacher: [], klein: ['span 10.0 px'] });
        assert.equal(m.sperrt(quer, true), true);
        assert.equal(m.sperrt(klein, true), true);
        assert.equal(m.sperrt(klein, false), false);
        assert.equal(m.sperrt(m.befunde('y', null), true), false);
        assert.equal(m.sperrt([], true), false);
    });
    it('Befundregel: seitlicher Bildlauf und kleine Schrift werden gemeldet', async () => {
        const m = await import(path.join(W, 'prerender', 'pruefe-390.js'));
        assert.deepEqual(m.befunde('x', { breite: 390, quer: false, scrollBreite: 390, querVerursacher: [], klein: [] }), []);
        const z = m.befunde('meta', { breite: 390, quer: true, scrollBreite: 420, querVerursacher: ['table.a'], klein: ['span 10.0 px'] });
        assert.equal(z.length, 2);
        assert.match(z[0], /seitlicher Bildlauf \(420 > 390\) — table\.a/);
        assert.match(z[1], /1 Text\(e\) unter 11 px/);
        assert.deepEqual(m.befunde('y', null), ['y: nicht gemessen']);
        assert.equal(m.SCHRIFTBODEN, 11);
    });
});
