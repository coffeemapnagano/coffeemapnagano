// ローカル専用 店舗・お知らせ管理ツール（npm 依存ゼロ）
// 実行: npm run admin  （または node scripts/admin.mjs）
// セキュリティ設計:
//   - 127.0.0.1（自身のPC内）のみ待ち受け、外部ネットワークからは接続不可
//   - 起動ごとにランダムな CSRF トークンを発行し、Origin 検証と併用して他タブからの不正操作を遮断
//   - 保存前に必ず validate() を通し、不整合データの書き込みを防止
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { spawnSync } from 'node:child_process';
import { ROOT, loadAll, validate } from './lib/data.mjs';

const PORT = Number(process.argv[2] || process.env.ADMIN_PORT || 8787);
const TOKEN = crypto.randomBytes(24).toString('hex');
const SHOPS_PATH = path.join(ROOT, 'src/data/shops.json');
const NEWS_PATH = path.join(ROOT, 'src/data/news.json');
const DIST_DIR = path.join(ROOT, 'dist');

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.webmanifest': 'application/manifest+json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
};

const ADMIN_CSS = `
*{box-sizing:border-box}
body{margin:0;font-family:"Noto Sans JP",system-ui,sans-serif;background:#F6F2EA;color:#2B211D;line-height:1.6}
header{position:sticky;top:0;z-index:10;background:#2B211D;color:#FAF7F2;padding:12px 24px;display:flex;align-items:center;justify-content:space-between;gap:16px;flex-wrap:wrap}
header h1{margin:0;font-size:16px;letter-spacing:.08em}
header .actions{display:flex;gap:8px;align-items:center;flex-wrap:wrap}
.layout{display:grid;grid-template-columns:360px 1fr;min-height:calc(100dvh - 58px)}
.sidebar{border-right:1px solid #DED5C7;background:#FFFDF9;display:flex;flex-direction:column;max-height:calc(100dvh - 58px)}
.side-top{padding:14px;border-bottom:1px solid #DED5C7;display:flex;flex-direction:column;gap:8px}
.list{overflow-y:auto;flex:1}
.item{width:100%;text-align:left;padding:11px 14px;border:0;border-bottom:1px solid #EFEAE0;background:transparent;cursor:pointer;font:inherit;display:flex;justify-content:space-between;align-items:center;gap:8px}
.item:hover{background:#F6F2EA}
.item.active{background:#E9EFE0;font-weight:700}
.item small{color:#76685C;font-size:11.5px;display:block}
.badge{font-size:10.5px;padding:2px 7px;border-radius:99px;background:#EFEAE0;color:#4A3B34;flex-shrink:0}
.badge.closed{background:#FDECE9;color:#C24136}
.badge.hidden{background:#E5E7EB;color:#4B5563}
.main{padding:26px 32px;max-width:820px}
.card{background:#FFFDF9;border:1px solid #DED5C7;border-radius:12px;padding:22px;margin-bottom:22px}
.card h2{margin:0 0 16px;font-size:18px}
.row{display:grid;grid-template-columns:1fr 1fr;gap:14px}
label{display:block;font-size:12px;font-weight:700;color:#76685C;margin:12px 0 4px}
input,select,textarea{width:100%;padding:9px 11px;border:1px solid #BFB2A0;border-radius:6px;font:inherit;font-size:14px;background:#fff;color:#2B211D}
.btn{padding:9px 16px;border-radius:6px;border:1px solid #3B2D27;background:#3B2D27;color:#FAF7F2;font:inherit;font-size:13px;font-weight:600;cursor:pointer;text-decoration:none;display:inline-flex;align-items:center;gap:6px}
.btn.sec{background:#FFFDF9;color:#2B211D;border-color:#BFB2A0}
.btn.acc{background:#58702C;border-color:#58702C;color:#fff}
.form-foot{margin-top:18px}
.tag-presets{display:flex;flex-wrap:wrap;gap:6px;margin-top:6px}
.tag-presets button{font-size:11.5px;padding:3px 9px;border-radius:99px;border:1px solid #BFB2A0;background:#F6F2EA;cursor:pointer}
.status-msg{padding:10px 14px;border-radius:8px;margin-bottom:16px;font-size:13.5px}
.status-msg.ok{background:#E9EFE0;color:#2F4414}
.status-msg.err{background:#FDECE9;color:#991B1B;white-space:pre-wrap}
@media(max-width:860px){.layout{grid-template-columns:1fr}.sidebar{max-height:320px}.row{grid-template-columns:1fr}}
`;

const ADMIN_HTML = `<!DOCTYPE html><html lang="ja"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<meta http-equiv="Content-Security-Policy" content="default-src 'self'; script-src 'self'; style-src 'self'">
<title>COFFEEMAP NAGANO 管理ツール（ローカル専用）</title>
<link rel="icon" href="/preview/assets/favicon.svg" type="image/svg+xml">
<link rel="stylesheet" href="/admin.css">
<script src="/admin.js" defer></script>
</head><body data-token="${TOKEN}">
<header>
  <h1>☕ COFFEEMAP NAGANO 管理ツール（127.0.0.1 専用）</h1>
  <div class="actions">
    <button class="btn sec" type="button" id="btn-new">＋ 新しい店舗を追加</button>
    <button class="btn acc" type="button" id="btn-build">サイトを再ビルド</button>
    <a class="btn sec" href="/preview/" target="_blank" rel="noopener">プレビューを開く ↗</a>
  </div>
</header>
<div class="layout">
  <aside class="sidebar">
    <div class="side-top">
      <input type="search" id="q" placeholder="店名・市町村・IDで検索">
      <div class="row">
        <select id="f-area"><option value="">全エリア</option></select>
        <select id="f-status">
          <option value="">全ステータス</option>
          <option value="open">掲載中 (open)</option>
          <option value="closed">閉店 (closed)</option>
          <option value="hidden">非表示 (hidden)</option>
        </select>
      </div>
      <small id="count-label"></small>
    </div>
    <div class="list" id="shop-list"></div>
  </aside>
  <main class="main">
    <div id="msg" hidden></div>
    <form class="card" id="shop-form">
      <h2 id="form-title">店舗を編集</h2>
      <div class="row">
        <div><label for="f_id">ID（自動採番・変更不可）</label><input id="f_id" name="id" readonly></div>
        <div><label for="f_status">公開状態</label>
          <select id="f_status" name="status">
            <option value="open">open（公開中）</option>
            <option value="closed">closed（閉店 → サイト非表示・記録保持）</option>
            <option value="hidden">hidden（下書き・一時非表示）</option>
          </select>
        </div>
      </div>
      <div class="row">
        <div><label for="f_name">店名（必須）</label><input id="f_name" name="name" required maxlength="80"></div>
        <div><label for="f_nameEn">英語名・読み・補足</label><input id="f_nameEn" name="nameEn" maxlength="80"></div>
      </div>
      <div class="row">
        <div><label for="f_region">エリア（必須）</label><select id="f_region" name="region" required></select></div>
        <div><label for="f_city">市町村</label><select id="f_city" name="city"></select></div>
      </div>
      <label for="f_address">住所（任意）</label>
      <input id="f_address" name="address" placeholder="例: 松本市中央1-2-3">
      <label for="f_comment">紹介メモ・特徴（任意・400文字まで）</label>
      <textarea id="f_comment" name="comment" rows="3" maxlength="400" placeholder="実在確認できた事実のみを記載してください"></textarea>
      <label for="f_tags">タグ（カンマ区切り）</label>
      <input id="f_tags" name="tags" placeholder="自家焙煎, スペシャルティ, 豆販売">
      <div class="tag-presets" id="tag-presets"></div>
      <div class="row">
        <div><label for="f_map">Googleマップ URL</label><input id="f_map" name="googleMapUrl" type="url" placeholder="https://maps.app.goo.gl/..."></div>
        <div><label for="f_ig">Instagram URL</label><input id="f_ig" name="instagramUrl" type="url" placeholder="https://www.instagram.com/.../"></div>
      </div>
      <div class="row">
        <div><label for="f_store">オンラインストア URL</label><input id="f_store" name="onlineStoreUrl" type="url" placeholder="https://..."></div>
        <div><label for="f_web">公式サイト URL</label><input id="f_web" name="websiteUrl" type="url" placeholder="https://..."></div>
      </div>
      <div class="row">
        <div><label for="f_added">掲載日 (YYYY-MM-DD・60日間NEW表示)</label><input id="f_added" name="addedAt" placeholder="2026-11-29"></div>
        <div><label for="f_updated">最終確認日 (YYYY-MM-DD)</label><input id="f_updated" name="updatedAt" placeholder="2026-11-29"></div>
      </div>
      <div class="form-foot"><button class="btn" type="submit">この店舗を保存する</button></div>
    </form>

    <form class="card" id="news-form">
      <h2>お知らせを追加（新着ページ・トップに表示）</h2>
      <div class="row">
        <div><label for="n_date">日付 (YYYY-MM-DD)</label><input id="n_date" required></div>
        <div><label for="n_title">見出し</label><input id="n_title" required placeholder="例: 松本・諏訪エリアに3店舗追加しました"></div>
      </div>
      <label for="n_body">本文（任意）</label>
      <textarea id="n_body" rows="2"></textarea>
      <div class="form-foot"><button class="btn sec" type="submit">お知らせを追加</button></div>
    </form>
  </main>
</div>
</body></html>`;

const ADMIN_JS = `
(function(){
  'use strict';
  var token = document.body.getAttribute('data-token');
  var state = { areas: [], shops: [], news: [], currentId: null, isNew: false };
  var PRESET_TAGS = ['自家焙煎','スペシャルティ','豆販売','イートイン','テイクアウト','コーヒースタンド','喫茶','駐車場あり','デカフェあり'];
  var today = new Date(Date.now() + 9 * 3600e3).toISOString().slice(0, 10);

  function msg(text, ok) {
    var el = document.getElementById('msg');
    el.hidden = false;
    el.className = 'status-msg ' + (ok ? 'ok' : 'err');
    el.textContent = text;
  }

  async function api(url, body) {
    var res = await fetch(url, {
      method: body ? 'POST' : 'GET',
      headers: { 'Content-Type': 'application/json', 'X-CSRF-Token': token },
      body: body ? JSON.stringify(body) : undefined,
    });
    var json = await res.json();
    if (!res.ok) throw new Error(json.error || 'エラーが発生しました');
    return json;
  }

  function populateAreas() {
    var fArea = document.getElementById('f-area');
    var rSel = document.getElementById('f_region');
    fArea.replaceChildren(new Option('全エリア', ''));
    rSel.replaceChildren();
    state.areas.forEach(function(a){
      fArea.appendChild(new Option(a.name, a.name));
      rSel.appendChild(new Option(a.name, a.name));
    });
  }

  function populateCities(region, selectedCity) {
    var cSel = document.getElementById('f_city');
    cSel.replaceChildren();
    var area = state.areas.find(function(a){ return a.name === region; });
    if (!area || area.slug === 'online') {
      ['', 'イベント出店', 'オンライン販売'].forEach(function(v){ cSel.appendChild(new Option(v || '（指定なし）', v)); });
    } else {
      area.cities.forEach(function(c){ cSel.appendChild(new Option(c, c)); });
    }
    if (selectedCity !== undefined) cSel.value = selectedCity;
  }

  function renderList() {
    var q = document.getElementById('q').value.trim().toLowerCase();
    var area = document.getElementById('f-area').value;
    var st = document.getElementById('f-status').value;
    var listEl = document.getElementById('shop-list');
    listEl.replaceChildren();
    var filtered = state.shops.filter(function(s){
      if (area && s.region !== area) return false;
      if (st && s.status !== st) return false;
      if (q && (String(s.id) + ' ' + s.name + ' ' + (s.nameEn || '') + ' ' + s.city).toLowerCase().indexOf(q) === -1) return false;
      return true;
    });
    document.getElementById('count-label').textContent = filtered.length + ' / ' + state.shops.length + ' 件';
    filtered.forEach(function(s){
      var btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'item' + (!state.isNew && s.id === state.currentId ? ' active' : '');
      var left = document.createElement('div');
      var title = document.createElement('div');
      title.textContent = '#' + s.id + ' ' + s.name;
      var sub = document.createElement('small');
      sub.textContent = s.region + (s.city ? ' · ' + s.city : '');
      left.appendChild(title); left.appendChild(sub);
      var badge = document.createElement('span');
      badge.className = 'badge ' + s.status;
      badge.textContent = s.status;
      btn.appendChild(left); btn.appendChild(badge);
      btn.addEventListener('click', function(){ selectShop(s.id); });
      listEl.appendChild(btn);
    });
  }

  function fillForm(s, isNew) {
    state.currentId = s.id;
    state.isNew = isNew;
    document.getElementById('form-title').textContent = isNew ? '新しい店舗を追加' : ('店舗を編集: #' + s.id + ' ' + s.name);
    document.getElementById('f_id').value = s.id;
    document.getElementById('f_status').value = s.status || 'open';
    document.getElementById('f_name').value = s.name || '';
    document.getElementById('f_nameEn').value = s.nameEn || '';
    document.getElementById('f_region').value = s.region;
    populateCities(s.region, s.city || '');
    document.getElementById('f_address').value = s.address || '';
    document.getElementById('f_comment').value = s.comment || '';
    document.getElementById('f_tags').value = (s.tags || []).join(', ');
    document.getElementById('f_map').value = s.googleMapUrl || '';
    document.getElementById('f_ig').value = s.instagramUrl || '';
    document.getElementById('f_store').value = s.onlineStoreUrl || '';
    document.getElementById('f_web').value = s.websiteUrl || '';
    document.getElementById('f_added').value = s.addedAt || (isNew ? today : '');
    document.getElementById('f_updated').value = s.updatedAt || today;
    renderList();
  }

  function selectShop(id) {
    var s = state.shops.find(function(x){ return x.id === id; });
    if (s) fillForm(s, false);
  }

  function startNewShop() {
    var maxId = state.shops.reduce(function(m, s){ return Math.max(m, s.id); }, 0);
    var firstArea = state.areas[0];
    fillForm({
      id: maxId + 1, status: 'open', name: '', nameEn: '',
      region: firstArea.name, city: firstArea.cities[0] || '',
      tags: ['自家焙煎', 'スペシャルティ'], comment: '', address: '',
      googleMapUrl: '', instagramUrl: '', onlineStoreUrl: '', websiteUrl: '',
      addedAt: today, updatedAt: today,
    }, true);
  }

  document.getElementById('f_region').addEventListener('change', function(e){
    populateCities(e.target.value);
  });
  ['q','f-area','f-status'].forEach(function(id){
    document.getElementById(id).addEventListener('input', renderList);
    document.getElementById(id).addEventListener('change', renderList);
  });
  document.getElementById('btn-new').addEventListener('click', startNewShop);

  var presetsEl = document.getElementById('tag-presets');
  PRESET_TAGS.forEach(function(t){
    var b = document.createElement('button');
    b.type = 'button';
    b.textContent = '+ ' + t;
    b.addEventListener('click', function(){
      var input = document.getElementById('f_tags');
      var list = input.value.split(',').map(function(x){ return x.trim(); }).filter(Boolean);
      if (list.indexOf(t) === -1) list.push(t);
      input.value = list.join(', ');
    });
    presetsEl.appendChild(b);
  });

  document.getElementById('shop-form').addEventListener('submit', async function(e){
    e.preventDefault();
    var entry = {
      id: Number(document.getElementById('f_id').value),
      name: document.getElementById('f_name').value.trim(),
      nameEn: document.getElementById('f_nameEn').value.trim(),
      region: document.getElementById('f_region').value,
      city: document.getElementById('f_city').value,
      tags: document.getElementById('f_tags').value.split(',').map(function(x){ return x.trim(); }).filter(Boolean),
      comment: document.getElementById('f_comment').value.trim(),
      address: document.getElementById('f_address').value.trim(),
      instagramUrl: document.getElementById('f_ig').value.trim(),
      onlineStoreUrl: document.getElementById('f_store').value.trim(),
      googleMapUrl: document.getElementById('f_map').value.trim(),
      websiteUrl: document.getElementById('f_web').value.trim(),
      status: document.getElementById('f_status').value,
      addedAt: document.getElementById('f_added').value.trim(),
      updatedAt: document.getElementById('f_updated').value.trim(),
    };
    try {
      var res = await api('/api/shop', { shop: entry });
      state.shops = res.shops;
      state.isNew = false;
      renderList();
      msg('保存しました（#' + entry.id + ' ' + entry.name + '）。公開用ファイルを更新するには「サイトを再ビルド」を押してください。', true);
    } catch (err) {
      msg(err.message, false);
    }
  });

  document.getElementById('news-form').addEventListener('submit', async function(e){
    e.preventDefault();
    try {
      var item = {
        date: document.getElementById('n_date').value.trim(),
        title: document.getElementById('n_title').value.trim(),
        body: document.getElementById('n_body').value.trim(),
      };
      await api('/api/news', { item: item });
      document.getElementById('n_title').value = '';
      document.getElementById('n_body').value = '';
      msg('お知らせを追加しました。「サイトを再ビルド」で反映されます。', true);
    } catch (err) {
      msg(err.message, false);
    }
  });

  document.getElementById('btn-build').addEventListener('click', async function(){
    try {
      msg('ビルド中…', true);
      var res = await api('/api/build', {});
      msg(res.output, true);
    } catch (err) {
      msg(err.message, false);
    }
  });

  document.getElementById('n_date').value = today;
  api('/api/data').then(function(d){
    state.areas = d.areas;
    state.shops = d.shops;
    state.news = d.news;
    populateAreas();
    if (state.shops.length) selectShop(state.shops[0].id);
  }).catch(function(err){ msg(err.message, false); });
})();
`;

function readBody(req) {
  return new Promise((resolve, reject) => {
    let buf = '';
    req.on('data', (chunk) => {
      buf += chunk;
      if (buf.length > 512 * 1024) { reject(new Error('リクエストが大きすぎます')); req.destroy(); }
    });
    req.on('end', () => {
      try { resolve(buf ? JSON.parse(buf) : {}); } catch { reject(new Error('JSON形式が不正です')); }
    });
  });
}

function sendJson(res, code, obj) {
  res.writeHead(code, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' });
  res.end(JSON.stringify(obj));
}

const server = http.createServer(async (req, res) => {
  const url = new URL(req.url, `http://127.0.0.1:${PORT}`);
  const p = decodeURIComponent(url.pathname);

  if (req.method === 'POST') {
    const origin = req.headers.origin || '';
    if (origin !== `http://127.0.0.1:${PORT}` && origin !== `http://localhost:${PORT}`) {
      return sendJson(res, 403, { error: '不正な送信元 (Origin) です' });
    }
    if (req.headers['x-csrf-token'] !== TOKEN) {
      return sendJson(res, 403, { error: 'セキュリティトークンが一致しません。ページを再読み込みしてください。' });
    }
  }

  if (p === '/' && req.method === 'GET') {
    res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store' });
    return res.end(ADMIN_HTML);
  }
  if (p === '/admin.css') {
    res.writeHead(200, { 'Content-Type': 'text/css; charset=utf-8' });
    return res.end(ADMIN_CSS);
  }
  if (p === '/admin.js') {
    res.writeHead(200, { 'Content-Type': 'text/javascript; charset=utf-8' });
    return res.end(ADMIN_JS);
  }

  // dist/ のプレビュー配信 (/preview/...)
  if (p === '/preview' || p.startsWith('/preview/')) {
    if (p === '/preview') { res.writeHead(301, { Location: '/preview/' }); return res.end(); }
    const rel = p.slice('/preview/'.length);
    let file = path.resolve(DIST_DIR, rel);
    if (!file.startsWith(DIST_DIR)) { res.writeHead(403); return res.end('Forbidden'); }
    if (fs.existsSync(file) && fs.statSync(file).isDirectory()) {
      if (!p.endsWith('/')) { res.writeHead(301, { Location: p + '/' + url.search }); return res.end(); }
      file = path.join(file, 'index.html');
    }
    if (!fs.existsSync(file) || !fs.statSync(file).isFile()) { res.writeHead(404); return res.end('先に「サイトを再ビルド」を実行してください'); }
    res.writeHead(200, { 'Content-Type': MIME[path.extname(file).toLowerCase()] || 'application/octet-stream' });
    return res.end(fs.readFileSync(file));
  }

  if (p === '/api/data' && req.method === 'GET') {
    return sendJson(res, 200, loadAll());
  }

  if (p === '/api/shop' && req.method === 'POST') {
    try {
      const { shop } = await readBody(req);
      const current = loadAll();
      const idx = current.shops.findIndex((s) => s.id === shop.id);
      const nextShops = idx >= 0
        ? current.shops.map((s, i) => (i === idx ? shop : s))
        : [...current.shops, shop];
      nextShops.sort((a, b) => a.id - b.id);
      const check = validate({ ...current, shops: nextShops });
      if (check.errors.length) return sendJson(res, 400, { error: check.errors.join('\n') });
      fs.writeFileSync(SHOPS_PATH, JSON.stringify(nextShops, null, 2) + '\n');
      return sendJson(res, 200, { ok: true, shops: nextShops });
    } catch (e) {
      return sendJson(res, 400, { error: e.message });
    }
  }

  if (p === '/api/news' && req.method === 'POST') {
    try {
      const { item } = await readBody(req);
      const current = loadAll();
      const nextNews = [item, ...current.news];
      const check = validate({ ...current, news: nextNews });
      if (check.errors.length) return sendJson(res, 400, { error: check.errors.join('\n') });
      fs.writeFileSync(NEWS_PATH, JSON.stringify(nextNews, null, 2) + '\n');
      return sendJson(res, 200, { ok: true, news: nextNews });
    } catch (e) {
      return sendJson(res, 400, { error: e.message });
    }
  }

  if (p === '/api/build' && req.method === 'POST') {
    const r = spawnSync(process.execPath, [path.join(ROOT, 'scripts/build.mjs')], { encoding: 'utf8' });
    if (r.status !== 0) return sendJson(res, 500, { error: (r.stderr || r.stdout || 'ビルドに失敗しました').trim() });
    return sendJson(res, 200, { ok: true, output: r.stdout.trim() });
  }

  res.writeHead(404);
  res.end('Not Found');
});

server.listen(PORT, '127.0.0.1', () => {
  console.log(`🔧 管理ツール起動: http://127.0.0.1:${PORT}/  （終了は Ctrl+C）`);
});
