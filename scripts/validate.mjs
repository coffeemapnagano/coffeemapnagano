// データ検証のみを実行する（ビルド前のチェック・GitHub Actions でも使用）
// 実行: node scripts/validate.mjs
import { loadAll, validate } from './lib/data.mjs';

const data = loadAll();
const { errors, warnings } = validate(data);
for (const w of warnings) console.log('⚠️  ' + w);
for (const e of errors) console.log('❌ ' + e);
console.log(`\n店舗 ${data.shops.length}件 / エラー ${errors.length}件 / 注意 ${warnings.length}件`);
process.exit(errors.length ? 1 : 0);
