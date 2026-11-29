// 掲載店舗の外部リンク（オンラインストア・公式サイト）死活チェッカー（読み取り専用）
// ※ Instagram は未ログイン自動アクセスに制限があるため既定では対象外（誤検知防止）
// ※ 自動でデータを書き換えることは一切ありません。運営者の目視確認用のレポートを出力します。
// 実行: npm run check:links            （全件チェック）
//       node scripts/check-links.mjs --limit=15   （先頭15件のみテスト実行）
import { loadAll } from './lib/data.mjs';

const args = Object.fromEntries(process.argv.slice(2).map((a) => a.replace(/^--/, '').split('=')));
const LIMIT = args.limit ? Number(args.limit) : Infinity;
const CONCURRENCY = 5;
const TIMEOUT_MS = 12000;

const { shops } = loadAll();
const targets = [];
for (const s of shops) {
  if (s.status !== 'open') continue;
  for (const field of ['onlineStoreUrl', 'websiteUrl']) {
    if (s[field]) targets.push({ id: s.id, name: s.name, region: s.region, field, url: s[field] });
  }
}

const slice = targets.slice(0, LIMIT);
console.log(`🔍 リンク検査開始: ${slice.length} 件（全 ${targets.length} 件中）...\n`);

async function checkOne(item) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), TIMEOUT_MS);
  try {
    const res = await fetch(item.url, {
      method: 'GET',
      redirect: 'follow',
      signal: controller.signal,
      headers: { 'User-Agent': 'CoffeemMapNagano-LinkChecker/1.0 (+https://coffeemapnagano.github.io/coffeemapnagano/)' },
    });
    clearTimeout(timer);
    return { ...item, ok: res.status >= 200 && res.status < 400, status: res.status, finalUrl: res.url };
  } catch (e) {
    clearTimeout(timer);
    return { ...item, ok: false, status: 0, error: e.cause?.code || e.name || e.message };
  }
}

const results = [];
let cursor = 0;
async function worker() {
  while (cursor < slice.length) {
    const idx = cursor++;
    const r = await checkOne(slice[idx]);
    results.push(r);
    if (!r.ok) {
      console.log(`⚠️  [id=${r.id}] ${r.name} (${r.region}) — ${r.field}: ${r.status || r.error}  ${r.url}`);
    }
  }
}

await Promise.all(Array.from({ length: Math.min(CONCURRENCY, slice.length || 1) }, worker));

const broken = results.filter((r) => !r.ok);
const upgraded = results.filter((r) => r.ok && r.url.startsWith('http://') && r.finalUrl?.startsWith('https://'));

console.log('\n────────────────────────────────────────');
console.log(`検査完了: 正常 ${results.length - broken.length} 件 / 要確認 ${broken.length} 件`);
if (upgraded.length) {
  console.log(`\n💡 https:// へ更新可能なURL (${upgraded.length} 件):`);
  for (const u of upgraded) console.log(`  - [id=${u.id}] ${u.name}: ${u.url} -> ${u.finalUrl}`);
}
if (broken.length) {
  console.log('\n※ 要確認の店舗はブラウザで実際に開き、移転・URL変更・閉店のいずれかを確認してください。');
}
