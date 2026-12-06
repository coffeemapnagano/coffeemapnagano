// COFFEEMAP NAGANO 静的サイトビルダー（npm 依存ゼロ）
// 実行: node scripts/build.mjs   → dist/ に公開用ファイル一式を出力
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { ROOT, loadAll, validate } from './lib/data.mjs';
import { html, raw, safeHref, icon } from './lib/html.mjs';

const DIST = path.join(ROOT, 'dist');
const SRC = path.join(ROOT, 'src');

// ─── データ読み込みと検証 ─────────────────────────────
const data = loadAll();
const { errors, warnings } = validate(data);
if (errors.length) {
  errors.forEach((e) => console.error('❌ ' + e));
  console.error('\nデータにエラーがあるためビルドを中止しました。上の内容を修正してください。');
  process.exit(1);
}
if (warnings.length) console.log(`⚠️  データに注意点が ${warnings.length} 件あります（node scripts/validate.mjs で詳細表示）`);

const { config, areas, news } = data;
const BUILD_DATE = process.env.BUILD_DATE || new Date(Date.now() + 9 * 3600e3).toISOString().slice(0, 10); // JST
const SITE_URL = config.siteUrl.endsWith('/') ? config.siteUrl : config.siteUrl + '/';
const BASE_PATH = new URL(SITE_URL).pathname;
const YEAR = BUILD_DATE.slice(0, 4);

const areaByName = new Map(areas.map((a) => [a.name, a]));
const areaBySlug = new Map(areas.map((a) => [a.slug, a]));
const areaOrder = new Map(areas.map((a, i) => [a.name, i]));
const cityIndex = (s) => { const i = areaByName.get(s.region).cities.indexOf(s.city); return i < 0 ? 999 : i; };
const shops = data.shops.filter((s) => s.status === 'open')
  .sort((a, b) => areaOrder.get(a.region) - areaOrder.get(b.region) || cityIndex(a) - cityIndex(b) || a.id - b.id);
const shopsInArea = (a) => shops.filter((s) => s.region === a.name);
const physicalAreas = areas.filter((a) => a.slug !== 'online');
const onlineArea = areas.find((a) => a.slug === 'online');
const citiesWithShops = new Set(shops.filter((s) => areaByName.get(s.region).slug !== 'online').map((s) => s.city));
const newestShops = [...shops].sort((a, b) => (b.addedAt || '').localeCompare(a.addedAt || '') || b.id - a.id);

const DAY = 86400e3;
const isNew = (s) => {
  if (!s.addedAt) return false;
  const diff = Date.parse(BUILD_DATE) - Date.parse(s.addedAt);
  return diff >= 0 && diff <= config.newBadgeDays * DAY;
};
const areaShort = (a) => (a.slug === 'online' ? 'オンライン' : a.name.replace(/エリア$/, ''));
const cityLabel = (s) => s.city || '';
const fmtDate = (d) => d.replaceAll('-', '.');

// ─── 出力準備（Windows OneDrive 下での Node fs.rmSync クラッシュ回避のため手動走査）───
function cleanDir(dir) {
  if (!fs.existsSync(dir)) return;
  for (const ent of fs.readdirSync(dir, { withFileTypes: true })) {
    const p = path.join(dir, ent.name);
    if (ent.isDirectory()) { cleanDir(p); fs.rmdirSync(p); }
    else fs.unlinkSync(p);
  }
}
cleanDir(DIST);
fs.mkdirSync(DIST, { recursive: true });
const pages = [];
function write(rel, content, { sitemap = true, lastmod = '' } = {}) {
  const file = path.join(DIST, rel);
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, String(content));
  if (sitemap && rel.endsWith('index.html')) pages.push({ loc: SITE_URL + rel.replace(/index\.html$/, ''), lastmod });
}

// アセットをコピーし、キャッシュ更新用のハッシュを付ける
const assetHash = {};
function copyDir(from, to) {
  fs.mkdirSync(to, { recursive: true });
  for (const ent of fs.readdirSync(from, { withFileTypes: true })) {
    const a = path.join(from, ent.name), b = path.join(to, ent.name);
    if (ent.isDirectory()) copyDir(a, b);
    else fs.writeFileSync(b, fs.readFileSync(a));
  }
}
copyDir(path.join(SRC, 'assets'), path.join(DIST, 'assets'));
// エリアタイルの配置・色CSSを生成して site.css に追記
const tileCss = areas.map((a) => `.tile-${a.slug}{grid-column:${a.tile[0]};grid-row:${a.tile[1]}}`).join('\n');
fs.appendFileSync(path.join(DIST, 'assets/css/site.css'), `\n/* generated: tile positions */\n${tileCss}\n`);
for (const rel of ['css/site.css', 'js/theme.js', 'js/site.js', 'js/shops.js', 'js/water.js', 'js/pourover.js']) {
  assetHash[rel] = crypto.createHash('sha256').update(fs.readFileSync(path.join(DIST, 'assets', rel))).digest('hex').slice(0, 10);
}
const asset = (base, rel) => `${base}assets/${rel}${assetHash[rel] ? '?v=' + assetHash[rel] : ''}`;

// ─── 共通レイアウト ───────────────────────────────────
const CSP = [
  "default-src 'self'", "script-src 'self'", "style-src 'self' https://fonts.googleapis.com",
  "font-src 'self' https://fonts.gstatic.com", "img-src 'self' data:", "connect-src 'self'",
  "manifest-src 'self'", "worker-src 'self'", "base-uri 'self'", "form-action 'self'", "object-src 'none'",
].join('; ');
const FONTS = 'https://fonts.googleapis.com/css2?family=Cormorant+Garamond:ital,wght@0,400;0,600;1,400&family=Noto+Sans+JP:wght@400;500;700&family=Shippori+Mincho:wght@400;600;700&display=swap';

const jsonLd = (obj) => raw(`<script type="application/ld+json">${JSON.stringify(obj).replace(/</g, '\\u003c')}</script>`);
const ext = (url, label, iconName, cls = 'btn-line') => html`<a class="${cls}" href="${safeHref(url)}" target="_blank" rel="noopener noreferrer">${icon(iconName)}<span>${label}</span>${icon('arrow-up-right', 'icon sm arrow')}</a>`;

function layout(rel, { title, description, body, current = '', ld = [], scripts = [], noindex = false, absoluteBase = false, ogType = 'website' }) {
  const depth = rel.split('/').length - 1;
  const base = absoluteBase ? BASE_PATH : depth ? '../'.repeat(depth) : './';
  const url = SITE_URL + rel.replace(/index\.html$/, '');
  const fullTitle = rel === 'index.html' ? `${config.siteName} | ${config.tagline}` : `${title} | ${config.siteName}`;
  const nav = [['shops', '店舗一覧', 'shops/'], ['areas', 'エリア', 'area/'], ['news', '新着', 'news/'], ['tools', 'ツール', 'tools/'], ['about', 'About', 'about/']];
  const mnav = [
    ['home', 'ホーム', '', 'house'],
    ['shops', '店舗一覧', 'shops/', 'store'],
    ['areas', 'エリア', 'area/', 'map-pin'],
    ['tools', 'ツール', 'tools/', 'wrench'],
    ['fav', 'お気に入り', 'shops/?f=fav', 'heart'],
  ];
  const activeKey = current || (rel === 'index.html' ? 'home' : '');
  return '<!DOCTYPE html>\n' + html`<html lang="ja">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover">
<meta http-equiv="Content-Security-Policy" content="${CSP}">
<meta name="referrer" content="strict-origin-when-cross-origin">
<title>${fullTitle}</title>
<meta name="description" content="${description}">
${noindex ? raw('<meta name="robots" content="noindex">') : html`<link rel="canonical" href="${url}">`}
<meta property="og:site_name" content="${config.siteName}">
<meta property="og:title" content="${fullTitle}">
<meta property="og:description" content="${description}">
<meta property="og:type" content="${ogType}">
<meta property="og:url" content="${url}">
<meta property="og:image" content="${SITE_URL}assets/og.png">
<meta property="og:locale" content="ja_JP">
<meta name="twitter:card" content="summary_large_image">
<meta name="google-site-verification" content="${config.googleSiteVerification}">
<meta name="theme-color" content="#F6F2EA" media="(prefers-color-scheme: light)">
<meta name="theme-color" content="#1B1613" media="(prefers-color-scheme: dark)">
<link rel="icon" href="${base}assets/favicon.svg" type="image/svg+xml">
<link rel="apple-touch-icon" href="${base}assets/apple-touch-icon.png">
<link rel="manifest" href="${base}manifest.webmanifest">
<link rel="preconnect" href="https://fonts.googleapis.com">
<link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>
<link rel="stylesheet" href="${FONTS}">
<link rel="stylesheet" href="${asset(base, 'css/site.css')}">
<script src="${asset(base, 'js/theme.js')}"></script>
<script src="${asset(base, 'js/site.js')}" defer></script>
${scripts.map((s) => html`<script src="${asset(base, s)}" defer></script>`)}
${ld.map(jsonLd)}
</head>
<body data-base="${base}">
<a class="skip-link" href="#main">本文へスキップ</a>
<header class="site-header">
  <div class="wrap header-inner">
    <a class="logo" href="${base}" aria-label="${config.siteName} トップへ"><span class="logo-mark" aria-hidden="true">珈</span><span class="logo-text">COFFEEMAP<small>NAGANO</small></span></a>
    <nav class="site-nav" id="site-nav" aria-label="メインメニュー">
      ${nav.map(([key, label, href]) => html`<a href="${base}${href}"${current === key ? raw(' aria-current="page"') : ''}>${label}</a>`)}
    </nav>
    <div class="header-actions">
      <a class="icon-btn fav-link" href="${base}shops/?f=fav" aria-label="お気に入り一覧">${icon('heart')}<span class="fav-count" data-fav-count hidden>0</span></a>
      <button class="icon-btn" type="button" data-theme-toggle aria-label="表示テーマを切り替え">${icon('moon', 'icon i-moon')}${icon('sun', 'icon i-sun')}</button>
      <button class="icon-btn menu-btn" type="button" data-menu-toggle aria-controls="site-nav" aria-expanded="false" aria-label="メニューを開く">${icon('menu', 'icon i-menu')}${icon('x', 'icon i-close')}</button>
    </div>
  </div>
</header>
<main id="main">
${body}
</main>
<footer class="site-footer">
  <div class="wrap footer-inner">
    <div class="footer-brand">
      <a class="logo" href="${base}"><span class="logo-mark" aria-hidden="true">珈</span><span class="logo-text">COFFEEMAP<small>NAGANO</small></span></a>
      <p>長野の珈琲と、豊かな時間を繋ぐ。</p>
      <p class="footer-count">Total ${shops.length} Spots Listed</p>
    </div>
    <nav class="footer-nav" aria-label="フッターメニュー">
      <a href="${base}shops/">店舗一覧</a><a href="${base}area/">エリア</a><a href="${base}news/">新着</a><a href="${base}tools/">ツール</a>
      <a href="${base}about/">About</a><a href="${base}contact/">掲載依頼・お問い合わせ</a><a href="${base}privacy/">プライバシーポリシー</a>
    </nav>
  </div>
  <div class="wrap footer-bottom"><span>&copy; ${YEAR} ${config.siteName}</span><span>最終更新 ${fmtDate(BUILD_DATE)}</span></div>
</footer>
<nav class="mobile-dock" aria-label="スマートフォン下部メニュー">
  ${mnav.map(([key, label, href, ic]) => html`<a class="dock-item" href="${base}${href}"${activeKey === key ? raw(' aria-current="page"') : ''}>
    <span class="dock-icon">${icon(ic, 'icon')}${key === 'fav' ? html`<span class="dock-badge" data-fav-count hidden>0</span>` : ''}</span>
    <span class="dock-label">${label}</span>
  </a>`)}
</nav>
<div class="toast" role="status" aria-live="polite" data-toast></div>
</body>
</html>
`;
}

// ─── 部品 ────────────────────────────────────────────
function card(s, base, { showArea = true } = {}) {
  const a = areaByName.get(s.region);
  const search = [s.name, s.nameEn, s.city, s.region, areaShort(a), ...s.tags].join(' ').toLowerCase();
  const place = [showArea ? areaShort(a) : '', cityLabel(s)].filter(Boolean).filter((v, i, arr) => arr.indexOf(v) === i).join(' · ');
  return html`<article class="card" data-shop data-id="${s.id}" data-area="${a.slug}" data-city="${s.city}" data-ig="${s.instagramUrl ? 1 : 0}" data-online="${s.onlineStoreUrl ? 1 : 0}" data-added="${s.addedAt}" data-name="${s.nameEn || s.name}" data-search="${search}">
  ${isNew(s) ? html`<span class="badge-new">NEW</span>` : ''}
  <a class="card-link" href="${base}shop/${s.id}/">
    <span class="card-place">${place}</span>
    <h3 class="card-title">${s.name}</h3>
    ${s.nameEn ? html`<span class="card-sub">${s.nameEn}</span>` : ''}
  </a>
  <div class="card-foot">
    <span class="card-icons">
      ${s.instagramUrl ? html`<span title="Instagramあり">${icon('instagram', 'icon sm')}<span class="sr-only">Instagramあり</span></span>` : ''}
      ${s.onlineStoreUrl ? html`<span title="オンラインストアあり">${icon('shopping-bag', 'icon sm')}<span class="sr-only">オンラインストアあり</span></span>` : ''}
      ${s.googleMapUrl ? html`<span title="地図あり">${icon('map-pin', 'icon sm')}<span class="sr-only">地図あり</span></span>` : ''}
    </span>
    <span class="visited-mark" data-visited-mark hidden>${icon('circle-check', 'icon sm')}行った</span>
    <button class="fav-btn" type="button" data-fav="${s.id}" aria-pressed="false" aria-label="${s.name} をお気に入りに追加">${icon('heart')}</button>
  </div>
</article>`;
}

function tileMap(base, currentSlug = '') {
  return html`<nav class="tilemap" aria-label="エリアマップ（位置関係を簡略化した模式図）">
  ${areas.map((a) => html`<a class="tile tile-${a.slug} area-${a.slug}" href="${base}area/${a.slug}/"${currentSlug === a.slug ? raw(' aria-current="page"') : ''}>
    <span class="tile-name">${areaShort(a)}</span><span class="tile-en">${a.en}</span><span class="tile-count">${shopsInArea(a).length}</span>
  </a>`)}
</nav>`;
}

const crumbs = (base, items) => html`<nav class="breadcrumb" aria-label="パンくずリスト"><ol>
  <li><a href="${base}">ホーム</a></li>
  ${items.map(([label, href]) => (href ? html`<li><a href="${base}${href}">${label}</a></li>` : html`<li aria-current="page">${label}</li>`))}
</ol></nav>`;
const crumbsLd = (items) => ({
  '@context': 'https://schema.org', '@type': 'BreadcrumbList',
  itemListElement: [['ホーム', ''], ...items].map(([name, href], i) => ({ '@type': 'ListItem', position: i + 1, name, ...(href !== null ? { item: SITE_URL + (href || '') } : {}) })),
});
const pageHead = (eyebrow, title, lead) => html`<header class="page-head wrap"><p class="eyebrow">${eyebrow}</p><h1 class="page-title">${title}</h1>${lead ? html`<p class="lead">${lead}</p>` : ''}</header>`;
const randomIds = shops.map((s) => s.id).join(',');

// ─── トップページ ─────────────────────────────────────
{
  const rel = 'index.html', base = './';
  const latest = newestShops.slice(0, 6);
  const body = html`
<section class="hero wrap">
  <div class="hero-text">
    <p class="eyebrow">Discover your cup — Nagano</p>
    <h1 class="hero-title">長野の珈琲と、<br>出会う。</h1>
    <p class="lead">信州に点在するロースタリー、喫茶、コーヒースタンド。<br class="pc">エリアや気分から、次の一杯を探せる案内板です。</p>
    <form class="search" action="shops/" method="get" role="search">
      <label class="sr-only" for="hero-q">店名・市町村で探す</label>
      <input id="hero-q" name="q" type="search" placeholder="店名・市町村で探す" autocomplete="off" enterkeyhint="search">
      <button type="submit">${icon('search')}<span>探す</span></button>
    </form>
    <div class="hero-actions">
      <button class="btn" type="button" data-random="${randomIds}">${icon('shuffle')}<span>ランダムに出会う</span></button>
      ${ext(config.googleMyMapsUrl, 'Googleマップで全店舗を見る', 'map', 'btn btn-ghost')}
    </div>
    <dl class="stats">
      <div><dt>掲載店</dt><dd>${shops.length}</dd></div>
      <div><dt>エリア</dt><dd>${physicalAreas.length}</dd></div>
      <div><dt>市町村</dt><dd>${citiesWithShops.size}</dd></div>
      <div><dt>オンライン・イベント</dt><dd>${shopsInArea(onlineArea).length}</dd></div>
    </dl>
  </div>
  <p class="tate" aria-hidden="true">山と水と、一杯の珈琲</p>
</section>

<section class="section wrap" id="areas" aria-labelledby="areas-h">
  <header class="section-head"><h2 id="areas-h">エリアから探す</h2><span class="eyebrow">Area</span></header>
  <div class="area-layout">
    ${tileMap(base)}
    <ol class="area-index">
      ${areas.map((a, i) => html`<li><a href="area/${a.slug}/"><span class="no">${String(i + 1).padStart(2, '0')}</span><span class="nm">${a.name}</span><span class="ct">${shopsInArea(a).length} 店</span></a></li>`)}
    </ol>
  </div>
</section>

<section class="section wrap" aria-labelledby="latest-h">
  <header class="section-head"><h2 id="latest-h">最近掲載したお店</h2><a class="more" href="shops/?sort=new">すべて見る ${icon('arrow-right', 'icon sm')}</a></header>
  <div class="grid">${latest.map((s) => card(s, base))}</div>
</section>

<section class="section wrap split" aria-labelledby="tools-h">
  <div>
    <header class="section-head"><h2 id="tools-h">お役立ちツール</h2><span class="eyebrow">Tools</span></header>
    <div class="tool-cards">
      <a class="tool-card" href="tools/water/">${icon('droplets', 'icon lg')}<span><strong>カスタムウォーター計算</strong><small>Mg・Ca・KH の配合を計算</small></span></a>
      <a class="tool-card" href="tools/pourover/">${icon('flask-conical', 'icon lg')}<span><strong>ドリップレシピ＆タイマー</strong><small>抽出ステップを組み立てて計測</small></span></a>
    </div>
  </div>
  <div>
    <header class="section-head"><h2>お知らせ</h2><a class="more" href="news/">一覧 ${icon('arrow-right', 'icon sm')}</a></header>
    <ul class="news-list">${news.slice(0, 3).map((n) => html`<li><time datetime="${n.date}">${fmtDate(n.date)}</time><span>${n.title}</span></li>`)}</ul>
    <a class="btn btn-ghost block" href="contact/">${icon('mail')}<span>掲載依頼・情報の修正はこちら</span></a>
  </div>
</section>`;
  write(rel, layout(rel, {
    title: config.siteName, description: config.description, body,
    ld: [{ '@context': 'https://schema.org', '@type': 'WebSite', name: config.siteName, alternateName: config.siteNameJa, url: SITE_URL, inLanguage: 'ja',
      potentialAction: { '@type': 'SearchAction', target: `${SITE_URL}shops/?q={search_term_string}`, 'query-input': 'required name=search_term_string' } }],
  }), { lastmod: BUILD_DATE });
}

// ─── 店舗一覧 ─────────────────────────────────────────
{
  const rel = 'shops/index.html', base = '../';
  const cityOptions = areas.flatMap((a) => a.cities.filter((c) => shops.some((s) => s.region === a.name && s.city === c)).map((c) => [a, c]));
  const flags = [['online', 'shopping-bag', 'オンラインストア'], ['ig', 'instagram', 'Instagram'], ['fav', 'heart', 'お気に入り'], ['visited', 'circle-check', '行った'], ['notvisited', 'coffee', 'まだ行ってない']];
  const body = html`
${pageHead('Shops', '店舗一覧', `長野県内のコーヒーショップ・ロースタリー ${shops.length} 店を掲載しています。`)}
<section class="wrap">
  <form class="filters" data-filters role="search" onsubmit="return false">
    <div class="filter-search">${icon('search')}<label class="sr-only" for="f-q">店名・市町村で絞り込み</label><input id="f-q" type="search" name="q" placeholder="店名・市町村で絞り込み" autocomplete="off" data-filter-q></div>
    <div class="filter-row">
      <label class="select"><span class="sr-only">エリア</span><select name="area" data-filter-area><option value="">すべてのエリア</option>${areas.map((a) => html`<option value="${a.slug}">${areaShort(a)}（${shopsInArea(a).length}）</option>`)}</select></label>
      <label class="select"><span class="sr-only">市町村</span><select name="city" data-filter-city><option value="">すべての市町村</option>${cityOptions.map(([a, c]) => html`<option value="${c}" data-area="${a.slug}">${c}</option>`)}</select></label>
      <label class="select"><span class="sr-only">並び順</span><select name="sort" data-filter-sort><option value="area">エリア順</option><option value="new">掲載が新しい順</option><option value="name">名前順</option></select></label>
    </div>
    <div class="chips" role="group" aria-label="絞り込み条件">
      ${flags.map(([k, ic, label]) => html`<button class="chip" type="button" data-filter-flag="${k}" aria-pressed="false">${icon(ic, 'icon sm')}<span>${label}</span></button>`)}
      <button class="chip chip-reset" type="button" data-filter-reset>${icon('rotate-ccw', 'icon sm')}<span>リセット</span></button>
    </div>
  </form>
  <p class="result-count" aria-live="polite"><strong data-result-count>${shops.length}</strong> 件</p>
  <div class="grid" data-grid>${shops.map((s) => card(s, base))}</div>
  <div class="empty" data-empty hidden>
    ${icon('coffee', 'icon xl')}<p>条件に一致するお店が見つかりませんでした。</p>
    <button class="btn btn-ghost" type="button" data-filter-reset>条件をリセット</button>
  </div>
</section>`;
  write(rel, layout(rel, {
    title: '店舗一覧', current: 'shops', body, scripts: ['js/shops.js'],
    description: `長野県内のスペシャルティコーヒーショップ・自家焙煎店・ロースタリー ${shops.length} 店の一覧。エリア・市町村・オンラインストアの有無で絞り込めます。`,
    ld: [crumbsLd([['店舗一覧', null]])],
  }).replace(' onsubmit="return false"', ''), { lastmod: BUILD_DATE });
}

// ─── エリア一覧・エリア別ページ ───────────────────────
{
  const rel = 'area/index.html', base = '../';
  const body = html`
${crumbs(base, [['エリア', null]])}
${pageHead('Area', 'エリアから探す', '長野県を10のエリアに分けて掲載しています。地図は位置関係を簡略化した模式図です。')}
<section class="wrap area-layout">
  ${tileMap(base)}
  <ol class="area-index">${areas.map((a, i) => html`<li><a href="${a.slug}/"><span class="no">${String(i + 1).padStart(2, '0')}</span><span class="nm">${a.name}</span><span class="ct">${shopsInArea(a).length} 店</span></a></li>`)}</ol>
</section>`;
  write(rel, layout(rel, { title: 'エリアから探す', current: 'areas', body, description: '長野県内のコーヒーショップをエリア別に探せます。松本・佐久・長野・上田・諏訪・上伊那・北アルプス・南信州・北信・木曽。', ld: [crumbsLd([['エリア', null]])] }));
}
for (const a of areas) {
  const rel = `area/${a.slug}/index.html`, base = '../../';
  const list = shopsInArea(a);
  const groups = a.slug === 'online'
    ? [['', list]]
    : a.cities.map((c) => [c, list.filter((s) => s.city === c)]).filter(([, l]) => l.length);
  const body = html`
${crumbs(base, [['エリア', 'area/'], [a.name, null]])}
${pageHead(a.en, a.name, `${a.name}で掲載中のコーヒーショップ ${list.length} 店${a.slug === 'online' ? '（実店舗を持たず、オンライン販売やイベント出店を中心に活動するお店）' : ''}。`)}
<section class="wrap">
  ${groups.length > 1 ? html`<nav class="city-chips" aria-label="市町村へ移動">${groups.map(([c, l], i) => html`<a class="chip" href="#city-${i}">${c}<span>${l.length}</span></a>`)}</nav>` : ''}
  ${groups.map(([c, l], i) => html`<section class="city-group" id="city-${i}" aria-label="${c || a.name}">
    ${c ? html`<h2 class="city-title">${c}<span>${l.length} 店</span></h2>` : ''}
    <div class="grid">${l.map((s) => card(s, base, { showArea: false }))}</div>
  </section>`)}
</section>
<section class="section wrap">
  <header class="section-head"><h2>ほかのエリア</h2><span class="eyebrow">Other areas</span></header>
  ${tileMap(base, a.slug)}
</section>`;
  write(rel, layout(rel, {
    title: `${a.name}のコーヒーショップ`, current: 'areas', body,
    description: `${a.name}${a.slug === 'online' ? '' : `（${groups.map(([c]) => c).slice(0, 6).join('・')}など）`}のスペシャルティコーヒー・自家焙煎店 ${list.length} 店を掲載。`,
    ld: [crumbsLd([['エリア', 'area/'], [a.name, null]])],
  }));
}

// ─── 店舗ページ ───────────────────────────────────────
for (const s of shops) {
  const rel = `shop/${s.id}/index.html`, base = '../../';
  const a = areaByName.get(s.region);
  const isOnline = a.slug === 'online';
  const related = [...shops.filter((x) => x.id !== s.id && x.region === s.region && x.city === s.city),
    ...shops.filter((x) => x.id !== s.id && x.region === s.region && x.city !== s.city)].slice(0, 6);
  const mail = `mailto:${config.contactEmail}?subject=${encodeURIComponent(`[掲載情報の修正] ${s.name} (id:${s.id})`)}`;
  const shareUrl = SITE_URL + `shop/${s.id}/`;
  const place = isOnline ? (s.city || 'オンライン・イベント出店') : `長野県${s.city}`;
  const body = html`
${crumbs(base, [[a.name, `area/${a.slug}/`], [s.name, null]])}
<article class="shop wrap">
  <header class="shop-head">
    <p class="eyebrow">${a.en}${s.city ? ` · ${s.city}` : ''}</p>
    <h1 class="shop-title">${s.name}</h1>
    ${s.nameEn ? html`<p class="shop-sub">${s.nameEn}</p>` : ''}
    <div class="shop-tools">
      <button class="pill" type="button" data-fav="${s.id}" aria-pressed="false">${icon('heart')}<span>お気に入り</span></button>
      <button class="pill" type="button" data-visited="${s.id}" aria-pressed="false">${icon('circle-check')}<span>行った</span></button>
      <button class="pill" type="button" data-share data-title="${s.name} | ${config.siteName}" data-url="${shareUrl}">${icon('share-2')}<span>シェア</span></button>
    </div>
  </header>
  <div class="shop-body">
    <div class="shop-links">
      ${s.comment ? html`<p class="shop-comment">${s.comment}</p>` : ''}
      ${s.googleMapUrl ? ext(s.googleMapUrl, 'Googleマップで開く', 'map-pin', 'btn-line primary') : ''}
      ${s.instagramUrl ? ext(s.instagramUrl, 'Instagram', 'instagram') : ''}
      ${s.onlineStoreUrl ? ext(s.onlineStoreUrl, 'オンラインストア', 'shopping-bag') : ''}
      ${s.websiteUrl ? ext(s.websiteUrl, '公式サイト', 'globe') : ''}
      <p class="note">営業日・営業時間は変更されることがあります。お出かけ前に各店の公式情報をご確認ください。</p>
    </div>
    <dl class="shop-info">
      <dt>エリア</dt><dd><a href="${base}area/${a.slug}/">${a.name}</a></dd>
      ${s.city ? html`<dt>${isOnline ? '形態' : '市町村'}</dt><dd>${s.city}</dd>` : ''}
      ${s.address ? html`<dt>住所</dt><dd>${s.address}</dd>` : ''}
      ${s.tags.length ? html`<dt>タグ</dt><dd class="tags">${s.tags.map((t) => html`<span>${t}</span>`)}</dd>` : ''}
      ${s.addedAt ? html`<dt>掲載日</dt><dd>${fmtDate(s.addedAt)}</dd>` : ''}
      ${s.updatedAt ? html`<dt>最終確認</dt><dd>${fmtDate(s.updatedAt)}</dd>` : ''}
      <dt>情報の修正</dt><dd><a href="${mail}">誤りを報告する</a></dd>
    </dl>
  </div>
</article>
${related.length ? html`<section class="section wrap">
  <header class="section-head"><h2>${s.city && !isOnline ? `${s.city}・${a.name}の` : `${a.name}の`}ほかのお店</h2><a class="more" href="${base}area/${a.slug}/">${a.name}をすべて見る ${icon('arrow-right', 'icon sm')}</a></header>
  <div class="grid">${related.map((x) => card(x, base))}</div>
</section>` : ''}`;
  const sameAs = [s.instagramUrl, s.websiteUrl, s.onlineStoreUrl].filter(Boolean).map(safeHref).filter((u) => u !== '#');
  const ld = {
    '@context': 'https://schema.org', '@type': isOnline ? 'Organization' : 'CafeOrCoffeeShop', name: s.name,
    ...(s.nameEn ? { alternateName: s.nameEn } : {}), url: shareUrl,
    ...(isOnline ? {} : { address: { '@type': 'PostalAddress', addressRegion: '長野県', addressLocality: s.city, addressCountry: 'JP', ...(s.address ? { streetAddress: s.address } : {}) } }),
    ...(!isOnline && s.googleMapUrl ? { hasMap: safeHref(s.googleMapUrl) } : {}),
    ...(sameAs.length ? { sameAs } : {}),
  };
  write(rel, layout(rel, {
    title: `${s.name}（${isOnline ? 'オンライン・イベント' : s.city}）`, current: 'shops', body, ogType: 'article',
    description: `${s.name}${s.nameEn ? `（${s.nameEn}）` : ''}は${place}${isOnline ? 'を中心に活動する' : 'にある'}コーヒーショップです。${[s.googleMapUrl && '地図', s.instagramUrl && 'Instagram', s.onlineStoreUrl && 'オンラインストア'].filter(Boolean).join('・')}へのリンクを掲載。`,
    ld: [ld, crumbsLd([[a.name, `area/${a.slug}/`], [s.name, null]])],
  }), { lastmod: s.updatedAt || s.addedAt });
}

// ─── 新着・お知らせ ───────────────────────────────────
{
  const rel = 'news/index.html', base = '../';
  const dated = newestShops.filter((s) => s.addedAt).slice(0, 30);
  const body = html`
${crumbs(base, [['新着・お知らせ', null]])}
${pageHead('News', '新着・お知らせ', 'サイトの更新情報と、新しく掲載したお店のお知らせです。')}
<section class="wrap narrow">
  <ul class="news-list large">${news.map((n) => html`<li><time datetime="${n.date}">${fmtDate(n.date)}</time><div><strong>${n.title}</strong>${n.body ? html`<p>${n.body}</p>` : ''}</div></li>`)}</ul>
</section>
<section class="section wrap">
  <header class="section-head"><h2>${dated.length ? '新しく掲載したお店' : '最近掲載したお店'}</h2><a class="more" href="${base}shops/?sort=new">すべて見る ${icon('arrow-right', 'icon sm')}</a></header>
  <div class="grid">${(dated.length ? dated : newestShops.slice(0, 9)).map((s) => card(s, base))}</div>
</section>`;
  write(rel, layout(rel, { title: '新着・お知らせ', current: 'news', body, description: 'COFFEEMAP NAGANO の更新情報と、新しく掲載した長野県内のコーヒーショップのお知らせ。', ld: [crumbsLd([['新着・お知らせ', null]])] }), { lastmod: news[0]?.date || BUILD_DATE });
}

// ─── ツール ───────────────────────────────────────────
{
  const rel = 'tools/index.html', base = '../';
  const body = html`
${crumbs(base, [['ツール', null]])}
${pageHead('Tools', 'お役立ちツール', 'コーヒーをもっと楽しむための、ブラウザで使える便利なツールです。')}
<section class="wrap narrow tool-cards stack">
  <a class="tool-card" href="water/">${icon('droplets', 'icon lg')}<span><strong>カスタムウォーター計算</strong><small>硬度（Mg・Ca）とアルカリ度（KH）を調整して、抽出に使う水の配合を計算します。</small></span>${icon('chevron-right')}</a>
  <a class="tool-card" href="pourover/">${icon('flask-conical', 'icon lg')}<span><strong>ドリップレシピ＆タイマー</strong><small>豆の量と比率から湯量を算出し、ステップごとのタイマーで抽出をサポートします。</small></span>${icon('chevron-right')}</a>
  <a class="tool-card" href="${safeHref(config.coffeeMonitorUrl)}" target="_blank" rel="noopener noreferrer">${icon('bell-ring', 'icon lg')}<span><strong>オンラインストア更新チェック</strong><small>全国のコーヒーショップのオンラインストア更新をチェックできます（別サイト）。</small></span>${icon('arrow-up-right')}</a>
</section>`;
  write(rel, layout(rel, { title: 'お役立ちツール', current: 'tools', body, description: 'カスタムウォーター計算、ドリップレシピ＆タイマーなど、コーヒーを楽しむための無料ツール。', ld: [crumbsLd([['ツール', null]])] }));
}
{
  const rel = 'tools/water/index.html', base = '../../';
  const slider = (id, label, sub, unit, min, max, step, value, tone) => html`<div class="field">
    <div class="field-head"><label for="${id}"><span class="dot tone-${tone}"></span>${label}</label><output class="field-value tone-${tone}" for="${id}"><span id="${id}Val">${value}</span><small>${unit}</small></output></div>
    ${sub ? html`<p class="field-sub">${sub}</p>` : ''}
    <input type="range" id="${id}" min="${min}" max="${max}" step="${step}" value="${value}" class="range tone-${tone}" data-wc>
  </div>`;
  const guide = (key, tone, title, item, gram, note) => html`<div class="guide tone-${tone}"><div class="guide-head"><span class="guide-badge">${key}</span><h3>${title}</h3></div>
    <dl><dt>用意するもの</dt><dd>${item}</dd><dt>配合</dt><dd><strong>${gram}</strong> を1Lの水に溶かす</dd></dl>${note ? html`<p class="note">${note}</p>` : ''}</div>`;
  const body = html`
${crumbs(base, [['ツール', 'tools/'], ['カスタムウォーター計算', null]])}
${pageHead('Custom Water Calc', 'カスタムウォーター計算', '硬度GH（Mg/Ca）とアルカリ度KHを調整して、カスタムウォーターの配合を計算します。')}
<section class="wrap narrow tool">
  <div class="presets"><p class="eyebrow">Presets</p><div class="chips" data-wc-presets>
    <button class="chip" type="button" data-preset="80,0,40" aria-pressed="false">Barista Hustle</button>
    <button class="chip" type="button" data-preset="24,0,11" aria-pressed="false">Melbourne</button>
  </div></div>
  <div class="panel">
    ${slider('wcVolume', '作成する総量', '', 'ml', 100, 5000, 10, 1000, 'ink')}
    <div class="scale"><span>100ml</span><span>2500ml</span><span>5000ml</span></div>
    <hr>
    ${slider('wcMg', 'Magnesium (Mg)', 'フルーティーさ、甘さ、酸味の明確化', 'ppm', 0, 200, 1, 68, 'teal')}
    ${slider('wcCa', 'Calcium (Ca)', 'ボディ感、クリーム感、質感の向上', 'ppm', 0, 200, 1, 0, 'amber')}
    ${slider('wcKh', 'Alkalinity (KH)', '酸味の緩和、バッファー効果', 'ppm', 0, 150, 1, 40, 'blue')}
  </div>
  <div class="panel dark">
    <p class="eyebrow light">Recipe</p>
    <dl class="recipe">
      <div><dt>Mg Solution<small>硬度成分（マグネシウム原液）</small></dt><dd><span data-out="mg">0</span><small>g</small></dd></div>
      <div><dt>Ca Solution<small>硬度成分（カルシウム原液）</small></dt><dd><span data-out="ca">0</span><small>g</small></dd></div>
      <div><dt>KH Solution<small>緩衝成分（アルカリ度原液）</small></dt><dd><span data-out="kh">0</span><small>g</small></dd></div>
      <div class="total"><dt>Purified Water<small>精製水</small></dt><dd><span data-out="water">0</span><small>g</small></dd></div>
    </dl>
    <p class="recipe-foot"><span>TARGET: <span data-out="volume">1000</span>g</span><span>Total GH: <span data-out="gh">68</span> / KH: <span data-out="kh2">40</span></span></p>
  </div>
  <div class="panel">
    <h2 class="panel-title">${icon('coffee', 'icon sm')}作成ステップ</h2>
    <ol class="steps">
      <li>ケトルをスケールに乗せ、計測を始める</li>
      <li>Mg原液 <strong class="tone-teal" data-out="mg">0</strong>g を加える</li>
      <li>Ca原液 <strong class="tone-amber" data-out="ca">0</strong>g を加える</li>
      <li>KH原液 <strong class="tone-blue" data-out="kh">0</strong>g を加える</li>
      <li>総量 <strong data-out="volume">1000</strong>g まで精製水を注ぐ</li>
    </ol>
  </div>
  <details class="panel guide-wrap">
    <summary>${icon('info', 'icon sm')}原液のレシピを見る</summary>
    ${guide('Mg', 'teal', 'マグネシウム原液', 'エプソムソルト', '2.45g', '')}
    ${guide('Ca', 'amber', 'カルシウム原液', '塩化カルシウム（二水和物）', '1.47g', '※ 無水物の場合は 1.11g を使用')}
    ${guide('KH', 'blue', 'アルカリ度原液', '重曹（炭酸水素ナトリウム）', '1.68g', '')}
    <p class="note center">※ Barista Hustle の情報を基に計算しています。</p>
  </details>
</section>`;
  write(rel, layout(rel, { title: 'カスタムウォーター計算', current: 'tools', body, scripts: ['js/water.js'], description: 'コーヒー抽出用のカスタムウォーターを、マグネシウム・カルシウム・アルカリ度（KH）の目標値から計算できる無料ツール。', ld: [crumbsLd([['ツール', 'tools/'], ['カスタムウォーター計算', null]])] }));
}
{
  const rel = 'tools/pourover/index.html', base = '../../';
  const body = html`
${crumbs(base, [['ツール', 'tools/'], ['ドリップレシピ＆タイマー', null]])}
${pageHead('Pour-over Calc', 'ドリップレシピ＆タイマー', 'ハンドドリップの抽出レシピを組み立てて、タイマーで管理できます。')}
<section class="wrap narrow tool">
  <div class="tool-bar"><button class="pill" type="button" data-po="reset-default">${icon('rotate-ccw', 'icon sm')}<span>デフォルトに戻す</span></button></div>
  <div id="po-app" class="po" aria-live="polite"><p class="note">読み込み中…（JavaScript を有効にしてください）</p></div>
</section>
<dialog class="dialog" id="po-dialog" aria-labelledby="po-dialog-title">
  <form method="dialog" class="dialog-inner" data-po-form>
    <header class="dialog-head"><h2 id="po-dialog-title">ステップの設定</h2><button class="icon-btn" value="cancel" aria-label="閉じる">${icon('x')}</button></header>
    <div class="dialog-body">
      <label class="field-label" for="po-name">ステップ名</label>
      <input class="input" id="po-name" name="name" maxlength="30" placeholder="例: 1湯目">
      <div class="field tone-box teal">
        <div class="field-head"><label for="po-water">${icon('droplets', 'icon sm')}湯量</label><span class="num"><input class="input num" id="po-water" name="water" type="number" min="0" max="1000" inputmode="numeric"><small>ml</small></span></div>
        <input class="range" type="range" min="0" max="300" step="1" data-sync="po-water">
      </div>
      <div class="field tone-box amber">
        <div class="field-head"><label for="po-time">${icon('clock', 'icon sm')}時間</label><span class="num"><input class="input num" id="po-time" name="time" type="number" min="0" max="600" inputmode="numeric"><small>秒</small></span></div>
        <input class="range" type="range" min="0" max="180" step="1" data-sync="po-time">
      </div>
      <label class="field-label" for="po-desc">メモ・コツ</label>
      <textarea class="input" id="po-desc" name="description" rows="3" maxlength="120" placeholder="例: 円を描くように優しく注ぐ"></textarea>
    </div>
    <footer class="dialog-foot">
      <button class="icon-btn danger" type="button" data-po="delete-step" aria-label="このステップを削除">${icon('trash-2')}</button>
      <button class="btn grow" type="submit" value="save">${icon('save', 'icon sm')}<span>保存する</span></button>
    </footer>
  </form>
</dialog>`;
  write(rel, layout(rel, { title: 'ドリップレシピ＆タイマー', current: 'tools', body, scripts: ['js/pourover.js'], description: 'ハンドドリップの抽出レシピ（豆の量・比率・注湯ステップ）を組み立て、音付きタイマーで抽出をサポートする無料ツール。', ld: [crumbsLd([['ツール', 'tools/'], ['ドリップレシピ＆タイマー', null]])] }));
}

// ─── About / Contact / Privacy ────────────────────────
{
  const rel = 'about/index.html', base = '../';
  const body = html`
${crumbs(base, [['About', null]])}
${pageHead('About', '長野の珈琲と、豊かな時間を繋ぐ。', '')}
<section class="wrap narrow prose">
  <p>「COFFEEMAP NAGANO」は、長野県内に点在する魅力的なカフェやロースタリー、形態を問わずこだわりのコーヒーを提供する方々を紹介する案内板です。</p>
  <p>雄大な山々に囲まれ、清らかな水が流れる長野県は、美味しいコーヒーを楽しむのに最適な場所。古民家を改装した落ち着きのあるカフェから、最新のスペシャルティコーヒーを提供するスタンドまで、多様なコーヒーカルチャーが根付いています。</p>
  <p>私は、一杯のコーヒーがもたらす豊かさを信じています。それは単なる飲み物ではなく、旅の目的であり、日常の休息であり、誰かと繋がるきっかけでもあります。このサイトを通じて、あなたにとっての「最高の一杯」や「お気に入りの場所」が見つかることを願っています。</p>
  <h2>掲載情報について</h2>
  <p>掲載内容は運営者が確認した情報をもとにしています。営業日・営業時間・メニューなどは変更されることがあるため、お出かけ前に各店の公式情報（Instagram・公式サイト・Googleマップ）をご確認ください。情報の誤りに気づかれた場合は、各店舗ページの「誤りを報告する」またはお問い合わせからお知らせください。</p>
  <p class="center">${ext(config.authorUrl, `作成者：${config.authorName}`, 'external-link', 'btn btn-ghost')}</p>
</section>`;
  write(rel, layout(rel, { title: 'About', current: 'about', body, description: 'COFFEEMAP NAGANO について。長野県内のカフェやロースタリーを紹介する案内板です。', ld: [crumbsLd([['About', null]])] }));
}
{
  const rel = 'contact/index.html', base = '../';
  const subjectNew = encodeURIComponent('[掲載依頼] 店名：');
  const bodyNew = encodeURIComponent('店名：\nエリア・市町村：\nInstagram：\nオンラインストア：\nGoogleマップ：\n（店舗の方からのご依頼か、利用者からの情報提供かもお知らせください）\n');
  const body = html`
${crumbs(base, [['お問い合わせ', null]])}
${pageHead('Contact', '掲載依頼・お問い合わせ', '掲載のご依頼や情報の修正につきましては、下記よりメールでお問い合わせください。')}
<section class="wrap narrow prose">
  <div class="contact-cards">
    <a class="tool-card" href="mailto:${config.contactEmail}?subject=${raw(subjectNew)}&amp;body=${raw(bodyNew)}">${icon('store', 'icon lg')}<span><strong>掲載を依頼する</strong><small>店名・市町村・Instagram などのリンクをお知らせください。</small></span></a>
    <a class="tool-card" href="mailto:${config.contactEmail}?subject=${raw(encodeURIComponent('[掲載情報の修正]'))}">${icon('info', 'icon lg')}<span><strong>情報の修正・閉店のお知らせ</strong><small>各店舗ページの「誤りを報告する」からも送れます。</small></span></a>
    <a class="tool-card" href="mailto:${config.contactEmail}">${icon('mail', 'icon lg')}<span><strong>その他のお問い合わせ</strong><small>${config.contactEmail}</small></span></a>
  </div>
  <p class="note">いただいた情報は運営者が内容を確認したうえで反映します。反映までお時間をいただく場合や、掲載を見送らせていただく場合があります。</p>
</section>`;
  write(rel, layout(rel, { title: '掲載依頼・お問い合わせ', body, description: 'COFFEEMAP NAGANO への掲載依頼、掲載情報の修正、お問い合わせはこちら。', ld: [crumbsLd([['お問い合わせ', null]])] }));
}
{
  const rel = 'privacy/index.html', base = '../';
  const body = html`
${crumbs(base, [['プライバシーポリシー', null]])}
${pageHead('Privacy Policy', 'プライバシーポリシー', '')}
<section class="wrap narrow prose">
  <h2>1. 基本方針</h2>
  <p>COFFEEMAP NAGANO（以下「当サイト」）は、利用者のプライバシーを尊重し、個人情報の保護に努めます。</p>
  <h2>2. 個人情報の取得と利用</h2>
  <p>当サイトが個人情報（お名前・メールアドレス等）を取得するのは、利用者がメールでお問い合わせをされた場合のみです。取得した情報はお問い合わせへの対応と掲載情報の更新のためにのみ利用し、法令に基づく場合を除き、本人の同意なく第三者に提供することはありません。</p>
  <h2>3. 端末内への保存（ローカルストレージ）</h2>
  <p>お気に入り・「行った」記録・表示テーマ（ライト／ダーク）の設定は、利用者の端末のブラウザ内（ローカルストレージ）にのみ保存されます。これらの情報が当サイトや第三者のサーバーに送信されることはありません。ブラウザの設定から削除できます。</p>
  <h2>4. アクセス解析・Cookie</h2>
  <p>当サイトは現在、アクセス解析ツールおよび広告配信のための Cookie を使用していません。今後導入する場合は、本ポリシーを改定してお知らせします。</p>
  <h2>5. 外部サービスの利用</h2>
  <p>当サイトは文字の表示に Google Fonts（Google LLC）を利用しています。フォントの読み込みの際、利用者のIPアドレス等が Google に送信される場合があります。詳しくは <a href="https://policies.google.com/privacy?hl=ja" target="_blank" rel="noopener noreferrer">Google のプライバシーポリシー</a> をご覧ください。また、各店舗の Instagram・オンラインストア・Googleマップ等へのリンク先は、それぞれの運営者のポリシーに従います。</p>
  <h2>6. 免責事項</h2>
  <p>当サイトに掲載されている情報の正確性には万全を期していますが、内容を保証するものではありません。当サイトの情報を用いて行う一切の行為について、当サイトは責任を負いかねます。</p>
  <h2>7. 改定</h2>
  <p>本ポリシーは必要に応じて改定することがあります。</p>
  <p class="note right">制定日：2025年11月30日<br>改定日：2026年11月28日</p>
</section>`;
  write(rel, layout(rel, { title: 'プライバシーポリシー', body, description: 'COFFEEMAP NAGANO のプライバシーポリシー。', ld: [crumbsLd([['プライバシーポリシー', null]])] }));
}

// ─── 404 ──────────────────────────────────────────────
{
  const body = html`<section class="wrap narrow center notfound">
  <p class="eyebrow">404 — Not found</p>
  <h1 class="page-title">ページが見つかりませんでした</h1>
  <p class="lead">お探しのページは移動または削除された可能性があります。</p>
  <p><a class="btn" href="${BASE_PATH}">${icon('house')}<span>トップへ戻る</span></a> <a class="btn btn-ghost" href="${BASE_PATH}shops/">${icon('list')}<span>店舗一覧</span></a></p>
</section>`;
  write('404.html', layout('404.html', { title: 'ページが見つかりません', body, description: 'ページが見つかりませんでした。', noindex: true, absoluteBase: true }), { sitemap: false });
}

// ─── sitemap / robots / manifest / service worker ─────
write('sitemap.xml', `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${pages.map((p) => `  <url><loc>${p.loc}</loc>${p.lastmod ? `<lastmod>${p.lastmod}</lastmod>` : ''}</url>`).join('\n')}\n</urlset>\n`, { sitemap: false });
write('robots.txt', `User-agent: *\nAllow: /\n\nSitemap: ${SITE_URL}sitemap.xml\n`, { sitemap: false });
write('manifest.webmanifest', JSON.stringify({
  name: config.siteName, short_name: 'COFFEEMAP', description: config.description, lang: 'ja',
  start_url: './', scope: './', display: 'standalone', background_color: '#F6F2EA', theme_color: config.themeColor,
  icons: [
    { src: 'assets/icon-192.png', sizes: '192x192', type: 'image/png' },
    { src: 'assets/icon-512.png', sizes: '512x512', type: 'image/png' },
    { src: 'assets/icon-maskable-512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
  ],
}, null, 2), { sitemap: false });
const version = crypto.createHash('sha256').update(JSON.stringify(assetHash) + BUILD_DATE + shops.length).digest('hex').slice(0, 10);
const precache = ['./', 'shops/', 'offline.html', ...Object.keys(assetHash).map((r) => `assets/${r}?v=${assetHash[r]}`), 'assets/favicon.svg'];
write('sw.js', fs.readFileSync(path.join(SRC, 'sw.template.js'), 'utf8')
  .replace('__VERSION__', version).replace('"__PRECACHE__"', JSON.stringify(precache)), { sitemap: false });
write('offline.html', layout('offline.html', {
  title: 'オフライン', noindex: true, description: 'オフラインです。',
  body: html`<section class="wrap narrow center notfound"><p class="eyebrow">Offline</p><h1 class="page-title">オフラインです</h1><p class="lead">インターネットに接続すると、最新の情報を表示できます。一度開いたページはオフラインでも表示できます。</p><p><a class="btn" href="./">${icon('house')}<span>トップへ</span></a></p></section>`,
}), { sitemap: false });
write('.nojekyll', '', { sitemap: false });
write('licenses.txt', `本サイトは以下のオープンソースソフトウェアを含みます。\n\nLucide Icons (https://lucide.dev) — ISC License\nCopyright (c) for portions of Lucide are held by Cole Bemis 2013-2022 as part of Feather (MIT). All other copyright (c) for Lucide are held by Lucide Contributors 2022.\nPermission to use, copy, modify, and/or distribute this software for any purpose with or without fee is hereby granted, provided that the above copyright notice and this permission notice appear in all copies.\n`, { sitemap: false });

// GitHub Pages (main ブランチ直下配信) 用に dist/ の生成物をルートへ同期する
const ROOT_MANAGED_DIRS = ['assets', 'shops', 'area', 'shop', 'news', 'tools', 'about', 'contact', 'privacy'];
const ROOT_MANAGED_FILES = ['index.html', '404.html', 'offline.html', 'sitemap.xml', 'robots.txt', 'manifest.webmanifest', 'sw.js', '.nojekyll', 'licenses.txt'];

for (const d of ROOT_MANAGED_DIRS) {
  const dest = path.join(ROOT, d);
  if (fs.existsSync(dest)) { cleanDir(dest); fs.rmdirSync(dest); }
  copyDir(path.join(DIST, d), dest);
}
for (const f of ROOT_MANAGED_FILES) {
  fs.writeFileSync(path.join(ROOT, f), fs.readFileSync(path.join(DIST, f)));
}

console.log(`✅ ビルド完了: ${pages.length} ページ（店舗 ${shops.length} / エリア ${areas.length}）→ dist/ ＆ ルート同期済み [${BUILD_DATE}]`);
