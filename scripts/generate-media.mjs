// 無彩色ミニマルデザインの OGP画像 (1200x630) と PWA / Apple Touch アイコン PNG を生成
// 実行: node scripts/generate-media.mjs
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { ROOT, loadAll } from './lib/data.mjs';

const EDGE_CANDIDATES = [
  'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe',
  'C:\\Program Files\\Microsoft\\Edge\\Application\\msedge.exe',
  'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe',
];
const BROWSER = EDGE_CANDIDATES.find((p) => fs.existsSync(p));
if (!BROWSER) throw new Error('Edge または Chrome が見つかりません');

const { shops } = loadAll();
const openCount = shops.filter((s) => s.status === 'open').length;
const assetsDir = path.join(ROOT, 'src/assets');
const bandSvg = fs.readFileSync(path.join(assetsDir, 'monochrome-band.svg'), 'utf8');
const bandDataUri = 'data:image/svg+xml;base64,' + Buffer.from(bandSvg).toString('base64');
const tmp = mkdtempSync(path.join(tmpdir(), 'cm-media-'));

const ogHtml = `<!DOCTYPE html><html lang="ja"><head><meta charset="utf-8">
<link href="https://fonts.googleapis.com/css2?family=Cormorant+Garamond:wght@400;500&family=Shippori+Mincho:wght@400;500&display=swap" rel="stylesheet">
<style>
*{box-sizing:border-box;margin:0}
body{width:1200px;height:630px;background:#FFFFFF;color:#121212;padding:56px 72px 36px;display:flex;flex-direction:column;justify-content:space-between}
.top{display:grid;grid-template-columns:1fr auto;flex:1;padding-bottom:22px}
.left{display:flex;flex-direction:column;justify-content:space-between}
.eyebrow{font-family:'Cormorant Garamond',serif;font-size:15px;letter-spacing:.28em;text-transform:uppercase;color:#767676}
.title{font-family:'Cormorant Garamond',serif;font-size:74px;font-weight:400;line-height:1.05;letter-spacing:.01em}
.sub{font-family:'Shippori Mincho',serif;font-size:18px;letter-spacing:.24em;color:#767676;margin-top:12px}
.tate{writing-mode:vertical-rl;font-family:'Shippori Mincho',serif;font-size:13.5px;line-height:2.15;letter-spacing:.18em;color:#3B3B3B;height:330px}
.vis{position:relative;padding-top:16px}
.sage{position:absolute;top:0;left:0;width:236px;height:26px;background:#98A89D}
.band{width:100%;height:142px;object-fit:cover;display:block}
.folio{font-family:'Cormorant Garamond',serif;font-size:17px;text-align:right;margin-top:10px;color:#3B3B3B;letter-spacing:.08em}
</style></head><body>
<div class="top">
  <div class="left">
    <p class="eyebrow">COFFEEMAP NAGANO — Specialty Coffee Index</p>
    <div><h1 class="title">Nagano Coffee</h1><p class="sub">長野の珈琲と、出会う。</p></div>
  </div>
  <div class="tate">味わいに絶対の正解はない。だからこそ一人の感覚に委ねられた静かな自由がある。信州の水と空気のなかで出会った一杯の栞。</div>
</div>
<div class="vis">
  <div class="sage"></div>
  <img class="band" src="${bandDataUri}" alt="">
  <div class="folio">${openCount}</div>
</div>
</body></html>`;

const iconHtml = (size, maskable) => {
  const pad = maskable ? Math.round(size * 0.16) : Math.round(size * 0.08);
  const inner = size - pad * 2;
  const fs = Math.round(inner * 0.5);
  return `<!DOCTYPE html><html lang="ja"><head><meta charset="utf-8">
<link href="https://fonts.googleapis.com/css2?family=Shippori+Mincho:wght@400&display=swap" rel="stylesheet">
<style>*{margin:0}body{width:${size}px;height:${size}px;background:#FFFFFF;overflow:hidden}</style></head><body>
<svg xmlns="http://www.w3.org/2000/svg" width="${size}" height="${size}" viewBox="0 0 ${size} ${size}">
  <rect width="${size}" height="${size}" fill="#FFFFFF"/>
  <rect x="${pad}" y="${pad}" width="${inner}" height="${inner}" fill="none" stroke="#121212" stroke-width="${Math.max(2, Math.round(size * 0.024))}"/>
  <text x="${size / 2}" y="${Math.round(size / 2 + fs * 0.35)}" text-anchor="middle" font-family="'Shippori Mincho',serif" font-size="${fs}" fill="#121212">珈</text>
</svg></body></html>`;
};

const jobs = [
  { file: 'og.png', w: 1200, h: 630, html: ogHtml },
  { file: 'apple-touch-icon.png', w: 180, h: 180, html: iconHtml(180, false) },
  { file: 'icon-192.png', w: 192, h: 192, html: iconHtml(192, false) },
  { file: 'icon-512.png', w: 512, h: 512, html: iconHtml(512, false) },
  { file: 'icon-maskable-512.png', w: 512, h: 512, html: iconHtml(512, true) },
];

const port = 9450 + Math.floor(Math.random() * 300);
const proc = spawn(BROWSER, [
  '--headless=new', '--disable-gpu', '--no-first-run', '--no-default-browser-check',
  `--remote-debugging-port=${port}`, `--user-data-dir=${path.join(tmp, 'profile')}`, 'about:blank',
], { stdio: 'ignore' });

let targets;
for (let i = 0; i < 50; i++) {
  try { targets = await (await fetch(`http://127.0.0.1:${port}/json`)).json(); if (targets.find((t) => t.type === 'page')) break; } catch {}
  await new Promise((r) => setTimeout(r, 200));
}
const ws = new WebSocket(targets.find((t) => t.type === 'page').webSocketDebuggerUrl);
await new Promise((r) => ws.addEventListener('open', r, { once: true }));
let seq = 0; const pending = new Map();
ws.addEventListener('message', (ev) => {
  const m = JSON.parse(ev.data);
  if (m.id && pending.has(m.id)) { pending.get(m.id)(m); pending.delete(m.id); }
});
const send = (method, params = {}) => new Promise((res) => { const id = ++seq; pending.set(id, res); ws.send(JSON.stringify({ id, method, params })); });
await send('Page.enable');

for (const job of jobs) {
  const htmlPath = path.join(tmp, job.file + '.html');
  fs.writeFileSync(htmlPath, job.html);
  await send('Emulation.setDeviceMetricsOverride', { width: job.w, height: job.h, deviceScaleFactor: 1, mobile: false });
  await send('Page.navigate', { url: pathToFileURL(htmlPath).href });
  await new Promise((r) => setTimeout(r, 1800));
  const shot = await send('Page.captureScreenshot', { format: 'png', clip: { x: 0, y: 0, width: job.w, height: job.h, scale: 1 } });
  const outPath = path.join(assetsDir, job.file);
  fs.writeFileSync(outPath, Buffer.from(shot.result.data, 'base64'));
  console.log(`✅ ${job.file} (${job.w}x${job.h}, ${fs.statSync(outPath).size} bytes)`);
}

try { ws.close(); } catch {}
proc.kill();
process.exit(0);
