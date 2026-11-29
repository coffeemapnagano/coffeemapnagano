// 安全なHTML生成ユーティリティ
// html`...` タグ付きテンプレートは、埋め込んだ値を「自動的にエスケープ」する。
// 事前に組み立てたHTML（html`` の戻り値や raw()）だけがそのまま出力される。
import fs from 'node:fs';
import path from 'node:path';
import { ROOT } from './data.mjs';

class Raw { constructor(s) { this.s = s; } toString() { return this.s; } }
export const raw = (s) => new Raw(String(s));

export function esc(value) {
  return String(value ?? '')
    .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;').replace(/'/g, '&#39;');
}

function render(v) {
  if (v instanceof Raw) return v.s;
  if (Array.isArray(v)) return v.map(render).join('');
  if (v === null || v === undefined || v === false) return '';
  return esc(v);
}

export function html(strings, ...values) {
  let out = strings[0];
  values.forEach((v, i) => { out += render(v) + strings[i + 1]; });
  return new Raw(out);
}

/** http(s) 以外のURL（javascript: 等）は '#' にする */
export function safeHref(url) {
  try {
    const u = new URL(String(url));
    return u.protocol === 'https:' || u.protocol === 'http:' ? u.href : '#';
  } catch { return '#'; }
}

const ICONS = JSON.parse(fs.readFileSync(path.join(ROOT, 'scripts/lib/icons.generated.json'), 'utf8')).icons;
/** 同梱済みの Lucide アイコンをインラインSVGで出力 */
export function icon(name, cls = 'icon') {
  const inner = ICONS[name];
  if (!inner) throw new Error(`アイコン "${name}" は未登録です（scripts/fetch-icons.mjs に追加して実行）`);
  return raw(`<svg class="${esc(cls)}" xmlns="http://www.w3.org/2000/svg" width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" focusable="false">${inner}</svg>`);
}
