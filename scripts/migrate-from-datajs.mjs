// 旧 data.js → src/data/shops.json / areas.json への一回限りの移行スクリプト
// 実行: node scripts/migrate-from-datajs.mjs
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const src = fs.readFileSync(path.join(root, 'data.js'), 'utf8');
const { OFFICIAL_REGIONS, CITY_DATA, cafes } = new Function(src + ';return { OFFICIAL_REGIONS, CITY_DATA, cafes };')();

// 根拠のある修正のみ（WORK_LOG.md に記録）
const CORRECTIONS = {
  202: { region: '松本エリア', _why: '所在地は東筑摩郡麻績村麻3118（複数の店舗紹介サイトで確認）。麻績村は松本エリア' },
  207: { city: '池田町', _why: '「池田市」は長野県に存在しない。北アルプスエリアの池田町の誤記' },
  208: { city: '池田町', _why: '同上（会染は池田町の地区名）' },
  209: { city: '池田町', _why: '同上' },
};

const clean = (v) => (v === '-' || v == null ? '' : String(v).trim());
const shops = cafes.map((c) => {
  const fix = CORRECTIONS[c.id] || {};
  const s = {
    id: c.id,
    name: clean(c.name),
    nameEn: clean(c.nameEn),
    region: fix.region || c.region,
    city: clean(fix.city || c.city),
    tags: Array.isArray(c.tags) ? c.tags : [],
    comment: clean(c.desc),
    address: clean(c.address),
    instagramUrl: clean(c.instagramUrl),
    onlineStoreUrl: clean(c.onlineStoreUrl),
    googleMapUrl: clean(c.googleMapUrl),
    websiteUrl: '',
    status: 'open',
    addedAt: '',
    updatedAt: '',
  };
  if (fix._why) console.log(`修正 id=${c.id} ${c.name}: ${fix._why}`);
  return s;
}).sort((a, b) => a.id - b.id);

// エリア定義（slug・英語名・タイルマップ上の位置[列,行]）
const META = {
  '北アルプスエリア': ['kita-alps', 'Kita-Alps', [1, 1]],
  '長野エリア': ['nagano', 'Nagano', [2, 1]],
  '北信エリア': ['hokushin', 'Hokushin', [3, 1]],
  '松本エリア': ['matsumoto', 'Matsumoto', [1, 2]],
  '上田エリア': ['ueda', 'Ueda', [2, 2]],
  '佐久エリア': ['saku', 'Saku', [3, 2]],
  '木曽エリア': ['kiso', 'Kiso', [1, 3]],
  '上伊那エリア': ['kamiina', 'Kami-Ina', [2, 3]],
  '諏訪エリア': ['suwa', 'Suwa', [3, 3]],
  '南信州エリア': ['minamishinshu', 'Minami-Shinshu', [2, 4]],
  'ONLINE、EVENT出店メイン': ['online', 'Online / Event', [3, 4]],
};
const areas = OFFICIAL_REGIONS.map((name) => {
  const [slug, en, tile] = META[name];
  return { name, slug, en, tile, cities: CITY_DATA[name] || [] };
});

fs.mkdirSync(path.join(root, 'src/data'), { recursive: true });
fs.writeFileSync(path.join(root, 'src/data/shops.json'), JSON.stringify(shops, null, 2) + '\n');
fs.writeFileSync(path.join(root, 'src/data/areas.json'), JSON.stringify(areas, null, 2) + '\n');
console.log(`shops.json: ${shops.length}件 / areas.json: ${areas.length}エリア を出力しました`);
