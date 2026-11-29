// OGP画像 (1200x630) と PWA / Apple Touch アイコン PNG を生成して src/assets/ に保存するスクリプト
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

const { shops, areas } = loadAll();
const openCount = shops.filter((s) => s.status === 'open').length;
const areaCount = areas.filter((a) => a.slug !== 'online').length;
const assetsDir = path.join(ROOT, 'src/assets');
const tmp = mkdtempSync(path.join(tmpdir(), 'cm-media-'));

const ogHtml = `<!DOCTYPE html><html lang="ja"><head><meta charset="utf-8">
<link href="https://fonts.googleapis.com/css2?family=Cormorant+Garamond:wght@500;600&family=Noto+Sans+JP:wght@400;500&family=Shippori+Mincho:wght@600;700&display=swap" rel="stylesheet">
<style>
*{box-sizing:border-box;margin:0}
body{width:1200px;height:630px;background:#F6F2EA;color:#2B211D;font-family:'Noto Sans JP',sans-serif;display:grid;place-items:center;
  background-image:radial-gradient(rgba(43,33,29,.05) 1px,transparent 1px);background-size:6px 6px}
.frame{width:1128px;height:558px;border:1.5px solid #BFB2A0;padding:54px 64px;display:grid;grid-template-columns:1fr auto;align-items:space-between;position:relative;background:rgba(255,253,249,.65)}
.left{display:flex;flex-direction:column;justify-content:space-between}
.brand{display:flex;align-items:center;gap:16px}
.mark{width:52px;height:52px;border:1.5px solid #2B211D;border-radius:50%;display:grid;place-items:center;font-family:'Shippori Mincho',serif;font-size:22px;font-weight:600}
.btxt{font-family:'Cormorant Garamond',serif;font-size:24px;font-weight:600;letter-spacing:.22em}
.btxt small{display:block;font-size:12px;letter-spacing:.34em;color:#76685C}
h1{font-family:'Shippori Mincho',serif;font-size:66px;line-height:1.28;letter-spacing:.04em;font-weight:600}
.eyebrow{font-family:'Cormorant Garamond',serif;font-size:18px;letter-spacing:.26em;color:#58702C;text-transform:uppercase;margin-bottom:14px;font-weight:600}
.meta{display:flex;gap:38px;align-items:baseline;border-top:1px solid #DED5C7;padding-top:22px}
.meta b{font-family:'Cormorant Garamond',serif;font-size:42px;font-weight:600;margin-right:8px}
.meta span{font-size:15px;color:#76685C;letter-spacing:.08em}
.tate{writing-mode:vertical-rl;font-family:'Shippori Mincho',serif;font-size:20px;letter-spacing:.5em;color:#76685C;border-left:1px solid #DED5C7;padding-left:28px;align-self:center;height:380px}
</style></head><body>
<div class="frame">
  <div class="left">
    <div class="brand"><div class="mark">珈</div><div class="btxt">COFFEEMAP<small>NAGANO</small></div></div>
    <div><p class="eyebrow">Specialty Coffee &amp; Roasters Guide</p><h1>長野の珈琲と、<br>出会う。</h1></div>
    <div class="meta"><div><b>${openCount}</b><span>SPOTS</span></div><div><b>${areaCount}</b><span>AREAS</span></div><div><span>信州のロースタリー・喫茶・コーヒースタンド案内板</span></div></div>
  </div>
  <div class="tate">山と水と、一杯の珈琲</div>
</div>
</body></html>`;

const iconHtml = (size, maskable) => {
  const pad = maskable ? Math.round(size * 0.14) : 0;
  const rx = maskable ? 0 : Math.round(size * 0.22);
  const r = Math.round((size - pad * 2) * 0.36);
  const fs = Math.round((size - pad * 2) * 0.42);
  return `<!DOCTYPE html><html lang="ja"><head><meta charset="utf-8">
<link href="https://fonts.googleapis.com/css2?family=Shippori+Mincho:wght@600&display=swap" rel="stylesheet">
<style>*{margin:0}body{width:${size}px;height:${size}px;background:transparent;overflow:hidden}</style></head><body>
<svg xmlns="http://www.w3.org/2000/svg" width="${size}" height="${size}" viewBox="0 0 ${size} ${size}">
  <rect width="${size}" height="${size}" rx="${rx}" fill="#2B211D"/>
  <circle cx="${size / 2}" cy="${size / 2}" r="${r}" fill="none" stroke="#EAE0D2" stroke-width="${Math.max(2, Math.round(size * 0.018))}" opacity="0.55"/>
  <text x="${size / 2}" y="${Math.round(size / 2 + fs * 0.34)}" text-anchor="middle" font-family="'Shippori Mincho',serif" font-size="${fs}" font-weight="600" fill="#FAF7F2">珈</text>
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
  await send('Emulation.setDefaultBackgroundColorOverride', { color: { r: 0, g: 0, b: 0, a: 0 } });
  await send('Page.navigate', { url: pathToFileURL(htmlPath).href });
  await new Promise((r) => setTimeout(r, 1800));
  const shot = await send('Page.captureScreenshot', {
    format: 'png',
    clip: { x: 0, y: 0, width: job.w, height: job.h, scale: 1 },
  });
  const outPath = path.join(assetsDir, job.file);
  fs.writeFileSync(outPath, Buffer.from(shot.result.data, 'base64'));
  console.log(`✅ ${job.file} (${job.w}x${job.h}, ${fs.statSync(outPath).size} bytes)`);
}

try { ws.close(); } catch {}
proc.kill();
