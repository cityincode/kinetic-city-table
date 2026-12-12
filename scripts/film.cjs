// node scripts/film.cjs <shot> <out.mp4 | out-prefix> [fps] [t1,t2,...]   Times given: stills only.
const puppeteer = require(process.env.PUPPETEER_CORE), { spawn } = require('child_process');
const [shot, out, fps = '30', times] = process.argv.slice(2);
(async () => {
  const b = await puppeteer.launch({ executablePath: process.env.CHROME_PATH, args: ['--no-sandbox', '--ignore-gpu-blocklist', '--enable-gpu', '--use-angle=d3d11', '--enable-unsafe-swiftshader'] });
  const p = await b.newPage();
  p.on('console', m => /error|log/.test(m.type()) && console.log(`[${m.type()}]`, m.text().slice(0, 300))); p.on('pageerror', e => console.log('ERR', e.message));
  await p.setViewport({ width: 1920, height: 1080, deviceScaleFactor: +(process.env.SCALE ?? 1) });
  // virtual clock: time only moves when step() is called
  await p.evaluateOnNewDocument(() => {
    let now = 1000, id = 0, q = new Map();
    performance.now = () => now;
    window.requestAnimationFrame = f => (q.set(++id, f), id); window.cancelAnimationFrame = i => q.delete(i);
    window.__step = ms => { now += ms; const c = q; q = new Map(); for (const f of c.values()) f(now); };
  });
  await p.goto('http://127.0.0.1:8172/film.html?shot=' + shot);
  for (let i = 0; i < 400; i++) { if (await p.evaluate(() => { __step(40); return !!window.film?.ready(); })) break; await new Promise(r => setTimeout(r, 50)); }
  if (!await p.evaluate(() => !!window.film?.ready())) throw 'not ready';
  for (let i = 0; i < 45; i++) { await p.evaluate(() => { film.apply(-1); __step(200); }); await new Promise(r => setTimeout(r, 20)); }
  console.log(shot, await p.evaluate(() => { const g = document.createElement('canvas').getContext('webgl'), e = g.getExtension('WEBGL_debug_renderer_info'); return g.getParameter(e.UNMASKED_RENDERER_WEBGL); }));
  console.log(JSON.stringify(await p.evaluate(() => film.state())));
  const dur = await p.evaluate(() => film.duration), n = Math.round(dur * fps), want = times?.split(',').map(x => Math.round(x * fps));
  const ff = want ? null : spawn('ffmpeg', ['-y', '-loglevel', 'error', '-f', 'image2pipe', '-framerate', fps, '-i', '-', '-vf', 'scale=1920:1080:flags=lanczos', '-c:v', 'libx264', '-crf', '12', '-preset', 'medium', '-pix_fmt', 'yuv420p', out], { stdio: ['pipe', 'inherit', 'inherit'] });
  await p.evaluate(ms => { for (let s = film.pre * 1000; s > 0; s -= ms) { film.apply(0); __step(ms); } }, 1000 / fps);
  for (let i = 0; i < n; i++) {
    await p.evaluate((t, ms) => { film.apply(t); __step(ms); }, i / fps, 1000 / fps);
    if (want && !want.includes(i)) continue;
    const img = await p.screenshot({ type: 'jpeg', quality: 97 });
    if (want) require('fs').writeFileSync(`${out}-${(i / fps).toFixed(1)}.jpg`, img); else if (!ff.stdin.write(img)) await new Promise(r => ff.stdin.once('drain', r));
  }
  console.log('state', JSON.stringify(await p.evaluate(() => film.state())));
  if (ff) { ff.stdin.end(); await new Promise(r => ff.on('close', r)); }
  await b.close();
})().catch(e => { console.error(e); process.exit(1); });
