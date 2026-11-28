// 店舗データの読み込みと検証（build / validate / admin で共通利用）
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

export const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const readJson = (p) => JSON.parse(fs.readFileSync(path.join(ROOT, p), 'utf8'));

export const STATUSES = ['open', 'closed', 'hidden'];
const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;
const URL_RULES = {
  instagramUrl: ['instagram.com'],
  googleMapUrl: ['maps.app.goo.gl', 'goo.gl', 'share.google', 'google.com', 'maps.google.com', 'google.co.jp'],
  onlineStoreUrl: null,
  websiteUrl: null,
};

export function loadAll() {
  return {
    config: readJson('src/site.config.json'),
    areas: readJson('src/data/areas.json'),
    shops: readJson('src/data/shops.json'),
    news: readJson('src/data/news.json'),
  };
}

/** @returns {{errors: string[], warnings: string[]}} */
export function validate({ areas, shops, news }) {
  const errors = [], warnings = [];
  const areaMap = new Map(areas.map((a) => [a.name, a]));
  const ids = new Set();
  const names = new Map();
  for (const [i, s] of shops.entries()) {
    const at = `#${i + 1}(id=${s.id} ${s.name ?? ''})`;
    if (!Number.isInteger(s.id) || s.id <= 0) errors.push(`${at}: id は正の整数にしてください`);
    if (ids.has(s.id)) errors.push(`${at}: id ${s.id} が重複しています`);
    ids.add(s.id);
    if (typeof s.name !== 'string' || !s.name.trim()) errors.push(`${at}: 店名が空です`);
    else {
      if (s.name.length > 80) errors.push(`${at}: 店名が長すぎます（80文字まで）`);
      if (/[<>]/.test(s.name + (s.nameEn || ''))) errors.push(`${at}: 店名に < > は使えません`);
      const key = s.name.toLowerCase().replace(/\s+/g, '');
      if (names.has(key)) warnings.push(`${at}: 店名が id=${names.get(key)} と同じです（重複登録の可能性）`);
      names.set(key, s.id);
    }
    const area = areaMap.get(s.region);
    if (!area) errors.push(`${at}: エリア「${s.region}」は areas.json にありません`);
    else if (area.slug !== 'online' && !area.cities.includes(s.city)) errors.push(`${at}: 「${s.city}」は ${s.region} の市町村ではありません`);
    if (!Array.isArray(s.tags) || s.tags.some((t) => typeof t !== 'string' || t.length > 20)) errors.push(`${at}: tags は20文字以内の文字列の配列にしてください`);
    if ((s.comment || '').length > 400) errors.push(`${at}: コメントは400文字までです`);
    if (!STATUSES.includes(s.status)) errors.push(`${at}: status は ${STATUSES.join(' / ')} のいずれかです`);
    for (const k of ['addedAt', 'updatedAt']) if (s[k] && !DATE_RE.test(s[k])) errors.push(`${at}: ${k} は YYYY-MM-DD 形式にしてください`);
    for (const [k, hosts] of Object.entries(URL_RULES)) {
      const v = s[k];
      if (!v) continue;
      let u;
      try { u = new URL(v); } catch { errors.push(`${at}: ${k} がURLとして正しくありません: ${v}`); continue; }
      if (u.protocol !== 'https:' && u.protocol !== 'http:') { errors.push(`${at}: ${k} は http(s) のURLのみ使えます`); continue; }
      if (u.protocol === 'http:') warnings.push(`${at}: ${k} が暗号化されていない http:// です（https があれば変更推奨）`);
      if (hosts && !hosts.some((h) => u.hostname === h || u.hostname.endsWith('.' + h))) errors.push(`${at}: ${k} のドメイン(${u.hostname})が想定外です`);
    }
    if (s.status === 'open' && area && area.slug !== 'online' && !s.googleMapUrl) warnings.push(`${at}: Googleマップのリンクがありません`);
  }
  for (const [i, n] of (news || []).entries()) {
    if (!DATE_RE.test(n.date || '')) errors.push(`news #${i + 1}: date は YYYY-MM-DD 形式にしてください`);
    if (!n.title) errors.push(`news #${i + 1}: title が空です`);
  }
  return { errors, warnings };
}
