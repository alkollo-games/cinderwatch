// Records a short check clip of one monster: walk with the camera turning around it, two attacks, then death.
// Usage: node tools/anim.js <type> <out.mp4>   (serve the repo first: python3 -m http.server 8770 --bind 127.0.0.1)
const { spawn, execFileSync } = require('child_process'); const fs = require('fs'); const path = require('path'); const os = require('os');
const [type, out] = process.argv.slice(2), S = 640, port = 9800 + Math.floor(Math.random() * 100), prof = path.join(os.tmpdir(), 'cw-anim-' + port);
const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'cw-frames-'));
const chrome = spawn('/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', ['--headless=new', '--use-angle=metal', '--enable-gpu', '--ignore-gpu-blocklist', '--force-device-scale-factor=1', '--window-size=' + S + ',' + S, '--remote-debugging-port=' + port, '--user-data-dir=' + prof, '--mute-audio', 'about:blank'], { stdio: 'ignore' });
const sleep = ms => new Promise(r => setTimeout(r, ms));
const SETUP = (type) => '(' + function (type) {
  const cw = window.__cw, { G, CAM, MON, FX, R } = cw, B = G.B, dt = 1 / 60, T = window.THREE, P = new T.Vector3();
  document.getElementById('hud').style.display = 'none';
  for (const m of G.mons) cw.removeMonster(m); cw.tick(dt);
  B.group.visible = false; for (const f of B.flames) f.y = -500; for (const p of B.pads) p.y -= 500;
  const key = new T.DirectionalLight(0xfff0dc, 2.6); R.scene.add(key, key.target);
  const fx = Math.sin(CAM.yaw + .6), fz = Math.cos(CAM.yaw + .6); let at = 0, best = -1e9;
  for (let i = Math.floor(B.n * .35); i < B.n - 40; i++) { const v = B.tx[i] * fx + B.tz[i] * fz; if (v > best) { best = v; at = i; } }
  const m = cw.spawnMonster(type, { s: at / (B.n - 1) * B.L, lat: 0 }), def = MON[type], yaw0 = CAM.yaw;
  if (m.fly) { m.x = B.px[at]; m.z = B.pz[at]; m.y = B.py[at] + m.alt; m.side = 0; }
  for (let k = 0; k < 20; k++) cw.tick(dt);
  const se = Math.sin(CAM.elev), ce = Math.cos(CAM.elev), h = def.top * m.scale / def.scale, r = Math.max(m.rad, .25) * m.scale / def.scale * 1.6;
  const size = Math.max(h * ce + 2 * r * se, 2 * r) * 1.5; let ex = 0, ey = 0, f = 0;
  window.__step = () => {
    if (f < 240) CAM.yaw = yaw0 + f / 240 * Math.PI * 2; else CAM.yaw = yaw0;
    if (f === 250 || f === 305) m.atk = 0, m.struck = false;
    if (f === 365 && !m.dead) cw.hitMonster(m, 99999, 'blast', .6, .4, null);
    const sy = Math.sin(CAM.yaw), cy = Math.cos(CAM.yaw), py = m.y + (m.fly ? 0 : h * .45), t = (py - CAM.y) / se;
    if (!m.dead || f < 366) { m.cx = m.x; m.cz = m.z; m.cy = py; }
    const t2 = (m.cy - CAM.y) / se, right = ex * size / 2, up = ey * size / 2 / se;
    cw.lock = [m.cx - t2 * ce * sy + right * cy - up * sy, m.cz - t2 * ce * cy - right * sy - up * cy, CAM.base / size];
    key.target.position.set(m.cx, m.cy, m.cz); key.position.set(m.cx + 8 * Math.sin(CAM.yaw - .9), m.cy + 9, m.cz + 8 * Math.cos(CAM.yaw - .9));
    FX.shake = 0; cw.tick(dt, true);
    if (f === 0) { P.set(m.cx, m.cy, m.cz).project(R.cam); ex = P.x; ey = P.y; }
    return f++;
  };
  return 'ok ' + m.type + ' size ' + size.toFixed(2);
} + ')(' + JSON.stringify(type) + ')';
(async () => {
  let ws = null;
  for (let i = 0; i < 60 && !ws; i++) { await sleep(150); try { const j = await (await fetch('http://127.0.0.1:' + port + '/json')).json(); const pg = j.find(t => t.type === 'page'); if (pg) ws = new WebSocket(pg.webSocketDebuggerUrl); } catch (e) { } }
  await new Promise(r => ws.addEventListener('open', r));
  let id = 0; const pend = new Map();
  ws.addEventListener('message', ev => { const m = JSON.parse(ev.data); if (m.id && pend.has(m.id)) { pend.get(m.id)(m); pend.delete(m.id); } else if (m.method === 'Runtime.exceptionThrown') { const d = m.params.exceptionDetails; console.log('[EXCEPTION]', (d.exception && d.exception.description || d.text).slice(0, 600)); } });
  const send = (method, params = {}) => new Promise(r => { const i = ++id; pend.set(i, r); ws.send(JSON.stringify({ id: i, method, params })); });
  const ev = async e => { const r = await send('Runtime.evaluate', { expression: e, returnByValue: true }); if (r.result.exceptionDetails) throw new Error(r.result.exceptionDetails.exception.description); return r.result.result.value; };
  await send('Runtime.enable'); await send('Page.enable');
  await send('Emulation.setDeviceMetricsOverride', { width: S, height: S, deviceScaleFactor: 1, mobile: false });
  await send('Page.navigate', { url: 'http://127.0.0.1:8770/index.html#lab=1&manual=1&nodof=1&noscale=1&seed=4&biome=ashen' });
  for (let i = 0; i < 100 && !(await ev('!!(window.__cw && __cw.G.B)')); i++) await sleep(100);
  console.log(await ev(SETUP(type)));
  for (let f = 0; f < 480; f++) {
    await ev('__step()');
    const r = await send('Page.captureScreenshot', { format: 'png' });
    fs.writeFileSync(path.join(dir, String(f).padStart(4, '0') + '.png'), Buffer.from(r.result.data, 'base64'));
  }
  ws.close(); chrome.kill();
  execFileSync('ffmpeg', ['-y', '-loglevel', 'error', '-framerate', '60', '-i', path.join(dir, '%04d.png'), '-c:v', 'libx264', '-pix_fmt', 'yuv420p', '-crf', '18', out]);
  fs.copyFileSync(path.join(dir, '0060.png'), out.replace(/\.mp4$/, '-walk.png'));
  fs.copyFileSync(path.join(dir, '0262.png'), out.replace(/\.mp4$/, '-attack.png'));
  fs.copyFileSync(path.join(dir, '0400.png'), out.replace(/\.mp4$/, '-death.png'));
  fs.rmSync(dir, { recursive: true, force: true }); try { fs.rmSync(prof, { recursive: true, force: true }); } catch (e) { }
  console.log('wrote', out); process.exit(0);
})();
