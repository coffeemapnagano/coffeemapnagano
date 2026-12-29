# COFFEEMAP NAGANO — 作業ログ

次回作業時はこのファイルを確認し、過去の変更履歴と現状を把握すること。

---

## ▶ 再開ポイント（常に最新に更新すること）

**最終更新：2026-12-29 23:20（無彩色ミニマルデザイン刷新・両サイト本番公開＆検証完了）**

### 前提（確定事項）
- 公開URL：https://coffeemapnagano.github.io/coffeemapnagano/ （GitHub: coffeemapnagano/coffeemapnagano, main）
- リモート `origin` 設定済み・旧公開版の履歴（`f0b5abb`）も統合済み・旧ローカル版は Git タグ `v1-legacy` で保護済み
- 全281ページをルート直下に同期して本番公開済み（`c23a65d`）。本番HTTPS環境にてトップ・一覧・店舗個別・エリア・抽出ツール・sitemap・robots・OGP・旧URL転送（`#shop-1` → `/shop/1/`）・Service Worker・CSP違反ゼロをすべて確認完了

### 進捗チェックリスト（全項目完了）
- [x] Phase 0：Git化・XSS対策・noopener・manifest修正（commit `e63b6c8`）
- [x] デザインモック3案作成（`design_mockups.md`）
- [x] 新サイト基盤：データ移行（`data.js` → `src/data/shops.json`、地名不整合4件を事実確認のうえ修正）・検証スクリプト（commit `c8c4f35`）
- [x] 新サイト基盤：ビルドスクリプト（`scripts/build.mjs`）・ローカルサーバー（`scripts/serve.mjs`）
- [x] 全281ページ実装（トップ／一覧／店舗260件／エリア11件／新着／About／Contact／Privacy／404／オフライン）
- [x] ツール移植（カスタムウォーター計算・ドリップレシピ＆タイマー、CSP完全準拠）
- [x] SEO（JSON-LD・sitemap.xml 281件・robots.txt・OGP画像 1200x630・favicon.svg）
- [x] PWA（Service Worker `sw.js`・`manifest.webmanifest`・各種アイコンPNG）
- [x] 手動更新ツール（ローカル管理画面 `scripts/admin.mjs`、リンク切れ検査 `scripts/check-links.mjs`）
- [x] セキュリティ（CSP `script-src 'self'`・npm依存ゼロ・CSRF対策・運用手順書 `OPERATIONS.md`）
- [x] デプロイ用ワークフロー（`.github/workflows/deploy.yml` 最小権限）
- [x] 総合テスト（Edge CDP 自動検証 全23項目合格・CSP違反0・JS例外0）・スクリーンショット確認

---

## [2026-09-22] ローディング画面停止・ボタン機能停止バグの修正

### 対応者
AI アシスタント（Antigravity）

### 報告された問題
1. `index.html` を開くとローディング画面（COFFEEMAP / Nagano Prefecture）から先に進まない
2. ローダー問題修正後、全ボタンが機能しない
3. （一時的）async 属性追加によるデザイン崩壊 → 同セッション内で解消

### 根本原因
`app.js` 612行目 `renderWcPresets()` 関数内のテンプレートリテラルに構文エラーがあった。
バッククォートがバックスラッシュ付き（`\`` → 正しくは `` ` ``）で記述されており、
**app.js ファイル全体がブラウザでパースできず**、全関数が未定義状態になっていた。

```
// 修正前（構文エラー）
return \`<button onclick="applyWcPreset(\${p.mg},...)">...\`;

// 修正後（正常）
return `<button onclick="applyWcPreset(${p.mg},...)">...`;
```

### 変更ファイルと内容

#### app.js
- `renderWcPresets()` のテンプレートリテラル構文エラー修正 (L612-617)
- `dismissLoader()` 関数を新規追加 (L83-91)
- `DOMContentLoaded` リスナーを try-catch で保護 (L94-113)
- `lucide`, DOM要素の null チェック追加

#### index.html
- `<head>` にローダー用インラインCSS追加（CSSアニメーションで3秒後自動フェードアウト）(L23-34)
- ローダーHTML直後にインラインスクリプト安全弁追加（3秒後強制解除）(L63-68)
- Lucide Icons CDN を `@latest` → `@0.468.0` にバージョン固定 (L47)
- Tailwind CSS / Lucide Icons は同期読み込みを維持（async不可）

#### style.css
- `#loader` に `animation: loaderFadeOut` を追加（JS不要フォールバック）(L76-94)

### 検証結果
- `node -c app.js / data.js / pourover.js` — 全ファイル構文エラーなし
- onclick ハンドラ全27種の関数定義を確認 — 未定義0件
- ローカル HTTP サーバーでの動作確認 — 正常

### 注意事項
- **Tailwind CSS CDN に `async` を付けてはならない**（デザインが崩壊する）
- テンプレートリテラル内でバッククォートを使う場合はエスケープ不要（ネスト可）
- ローダー解除は3重保護構成:
  1. JS正常時: 800ms で解除
  2. JSエラー時: インラインスクリプトが 3秒で強制解除
  3. JS完全不能時: CSSアニメーションが 3秒で自動フェードアウト

---

## [2026-11-28] サイト総合改善の調査・提案書作成（コード変更なし）

### 依頼内容
- サイトをより良くし、多くの人に見てもらうための改善案
- 長野県内の新店舗・閉店情報の自動収集（ファクトチェック必須、不可能なら不要）
- 最先端のデザイン・使いやすさへの改善
- セキュリティ対策（AI生成サイトは狙われやすいという懸念）

### 調査で判明した事実
- **バージョン管理なし**：Gitルートが `OneDrive/ドキュメント` 全体でコミット0件
- **Tailwind Play CDN を本番使用**（公式非推奨。ローダー停止問題の根本原因でもある）
- app.js が生成する外部リンク（Instagram/地図/ストア）に `rel="noopener"` なし
- `innerHTML` にデータを未エスケープで挿入（自動収集導入時にXSSリスク）
- `manifest.json` の description とアイコン文字が文字化け
- プライバシーポリシーに「Googleアナリティクス使用」と記載があるが、実際は未導入
- OGP画像・og:url・favicon・sitemap.xml・robots.txt なし
- 店舗データ 260件。desc/hours/address はほぼ全件 "-"、tags は全件同一
- エリア別件数：松本53 / 佐久45 / 長野36 / ONLINE32 / 上田28 / 諏訪23 / 上伊那15 / 北アルプス14 / 南信州9 / 北信4 / 木曽1
- 隣フォルダ `coffee-monitor`（GitHub: coffeemapnagano/coffee-monitor）は全国528店のオンラインストア更新検知ツール。
  `data/updates.json` に Git 競合マーカー（<<<<<<< 等）がコミットされたままでJSONが壊れている
- サイトの公開先（ホスティング）は未確認 → ユーザーに確認中

### 結論・提案
- 新店舗の**完全自動掲載は非推奨**（正確性を保証できない・SNS/地図のスクレイピングは規約違反・攻撃面の増加）
- 代替案：Google Places API（公式）で候補を毎週検知 → 根拠URL付きで通知 → **オーナー承認後に反映**する半自動方式
- ロードマップ Phase 0〜5 を作成（見た目を変えない作業と変える作業を分離、見た目の変更は事前モック承認制）
- 提案書：会話アーティファクト `improvement_plan.md`

### 次回の作業
- ユーザーの回答（公開先・デザイン方針・APIキー取得可否・着手範囲）を受けて Phase 0 から着手予定

### ユーザー回答（同日）
- 公開先：**GitHub Pages**（→ HTTPヘッダーを設定できないため CSP は `<meta>` タグで実装する）
- デザイン：**全面的に作り直す**（事前にモック確認）
- 自動検知：**やらない**。手動更新を楽にする仕組みのみ
- 着手範囲：**全フェーズを順番に最後まで**

---

## [2026-11-28] Phase 0：安全網づくり・緊急セキュリティ修正

### 実施内容
- プロジェクト専用 Git リポジトリを作成（ブランチ `main`）
  - `d3444f9` 改修前の状態を保存（ベースライン）
  - `e63b6c8` Phase0 修正
  - ※ 親フォルダ `OneDrive/ドキュメント` にも空の .git があるが触っていない
- `app.js`：`escapeHtml()` / `safeUrl()` を追加し、店名・エリア名・URL を innerHTML へ入れる前に必ず通すよう変更
- `app.js`：外部リンク（地図/Instagram/ストア）に `rel="noopener noreferrer"` 付与
- `app.js`：お気に入りの localStorage が壊れていてもクラッシュしないよう try-catch
- `pourover.js`：`poEsc()` を追加し、ユーザー入力（ステップ名・メモ）をエスケープ
- `manifest.json`：文字化けを修正（UTF-8で再作成、アイコン文字「珈」をURLエンコード）

### 検証（Edge ヘッドレスを CDP で自動操作するテスト、全15項目合格）
- ローダー解除 / 件数表示 / エリア→市区町村→検索結果 / 店舗詳細 / noopener 付与
- キーワード検索 / お気に入り保存 / ランダム / メニュー / ウォーター計算 / ドリップ計算
- XSS攻撃データ（`<img onerror>`・`javascript:` URL）を流し込んでも実行されないこと
- テストスクリプト：会話アーティファクト `scratch/cdp.mjs`・`scratch/test_current_site.mjs`
- 改修前スクリーンショット：`scratch/baseline/`

---

## [2026-11-28] 新デザインのモック3案を作成（承認待ち）
- 案A Editorial（和モダン・雑誌風、現行に近い）
- 案B Map-first（10エリアのタイル型マップが主役、アプリ風）
- 案C Bold（ダーク基調・大きな英字タイポ・ベントーグリッド）
- ファイル：会話アーティファクト `scratch/mockups/*.html` と各スクリーンショット、比較資料 `design_mockups.md`
- 店名・件数は実データ（掲載市町村数 41 は data.js から算出）。NEWバッジ等は表示例と明記
- 注意：「現在地から探す」「地図表示」には各店舗の座標が必要だが、現データは住所も "-" のため未対応

---

## プロジェクト構成（2026-09-22時点）

```
coffeemapnagano/
├── index.html      — メインHTML、全モーダル含む (647行)
├── app.js          — アプリロジック、ウォーター計算 (637行)
├── data.js         — 店舗データ 261件 (290行)
├── pourover.js     — ドリップレシピ計算・タイマー (526行)
├── style.css       — カスタムスタイル (179行)
├── manifest.json   — PWA マニフェスト
└── WORK_LOG.md     — この作業ログ
```

## 実装済み機能一覧
- エリア検索（10エリア + ONLINE/EVENT → 市区町村選択）
- キーワード検索（リアルタイム + Enter対応）
- ランダム検索
- お気に入り（LocalStorage保存）
- 店舗詳細モーダル（Instagram / オンラインストア / Google Maps）
- カスタムウォーター計算（Mg/Ca/KH スライダー + プリセット）
- ドリップレシピ計算（Pour Over）— ステップ編集 + タイマー
- ツールモーダル（上記2ツールへの導線）
- About / Contact / Privacy モーダル
- PWA対応（manifest.json）

---

## [2026-11-29] 新サイト全面構築・手動管理ツール・セキュリティ強化・総合検証（完了）

### 1. データ移行と事実確認に基づくデータ修正
- `scripts/migrate-from-datajs.mjs` で旧 `data.js` から `src/data/shops.json`（260店舗）・`src/data/areas.json`（11エリア）を生成
- データ監査で検出した地名不整合4件を事実確認のうえ修正：
  - `id=202 古民家カフェ精晴堂`：所在地が東筑摩郡麻績村麻3118であることを複数情報源で確認し、`南信州エリア` → `松本エリア` に修正
  - `id=207 イノシカ珈琲` / `id=208 会染焙煎工房` / `id=209 HOP FROG CAFE`：長野県に存在しない `池田市` を北アルプスエリアの `池田町` に修正
- `scripts/validate.mjs`（`npm run validate`）で ID重複・エリア/市町村整合性・URLスキーム/ドメイン（`share.google` 対応含む）を自動検証

### 2. 静的サイトビルダーと新デザイン実装（npm 依存ゼロ）
- `scripts/build.mjs`（`npm run build`）により、全 **281ページ**（トップ、店舗一覧、エリア一覧＋11エリア別ページ、260店舗個別ページ、新着、ツール3種、About、Contact、Privacy、404、オフライン）を `dist/` に1秒未満で出力
  - ※ Windows OneDrive（ReparsePoint）環境で Node v24 の `fs.rmSync` がクラッシュする事象を特定し、安全な再帰削除関数 `cleanDir()` で解消
- `src/assets/css/site.css`：Tailwind CDN を廃止し、和モダン雑誌風（Editorial）× 11エリア位置タイルマップの独自デザインシステムを構築。ライト／ダークモード、モバイルメニュー、View Transitions、`prefers-reduced-motion` 対応
- `src/assets/js/{theme,site,shops,water,pourover}.js`：
  - お気に入り（旧サイトと同じ `coffeemap_favorites` キーで互換維持）＋新機能「行った」記録（`coffeemap_visited`）
  - エリア・市町村連動セレクト、オンラインストア／Instagram／お気に入り／行った／未訪問フィルター、並び替え、URLクエリ同期
  - 旧URL `#shop-123` から新URL `/shop/123/` への即時転送（初期読込時＋`hashchange` 両対応）
  - カスタムウォーター計算・ドリップレシピ＆円形タイマー（レシピのローカル保存対応）

### 3. SEO・集客・PWA強化
- 全店舗ページに `CafeOrCoffeeShop` 構造化データ（JSON-LD）と `BreadcrumbList` を出力、トップに `WebSite` + `SearchAction` を出力
- `sitemap.xml`（281 URL収録）、`robots.txt`、OGPカード画像 `src/assets/og.png`（1200×630）、`favicon.svg`、PWAアイコン一式、オフライン対応 `sw.js` を生成

### 4. 手動更新支援ツールとセキュリティ・デプロイ整備
- `scripts/admin.mjs`（`npm run admin`）：`127.0.0.1` 限定・CSRFトークン＋Origin検証付きのブラウザ管理画面。新店舗の追加（自動採番・60日間NEWバッジ付与）、閉店ステータス切替（`closed`）、お知らせ追加、ワンクリック再ビルド＆プレビューが可能
- `scripts/check-links.mjs`（`npm run check:links`）：オンラインストア・公式サイトのリンク切れ／HTTPS移行可能URLを検査する読み取り専用ツール
- セキュリティ：全ページに厳格な CSP（`default-src 'self'; script-src 'self'` 等）、自動HTMLエスケープ、`safeHref`、外部リンク `noopener noreferrer`、npm パッケージ依存 **0個**
- `.github/workflows/deploy.yml`（最小権限 `contents: read, pages: write`）と運用手順書 `OPERATIONS.md` を作成

### 5. 総合検証結果
- `scratch/test_new_site.mjs`（Edge ヘッドレス自動操作）により全23項目を検証し、**全項目合格（JS例外 0件・CSP違反 0件・CSRF不正リクエスト 403遮断確認）**
- スクリーンショット一式：`scratch/new_site_shots/`

---

## [2026-11-29] 姉妹サイト `coffee-monitor` のデザイン統一・セキュリティ強化・公開

- 隣フォルダ `..\coffee-monitor`（https://coffeemapnagano.github.io/coffee-monitor/ ）を `COFFEEMAP NAGANO` と同じ和モダンデザイン・ダークモード・厳格CSP構成へ刷新
- Tailwind CDN / React UMD / Babel Standalone（約3MB）を全廃し、高速な標準DOM描画＋お気に入り機能＋地方別都道府県/EC種別絞り込みを実装
- `.github/workflows/check-updates.yml` に `git pull --rebase` を追加して日次自動更新との競合を防止
- 詳細ログ：`..\coffee-monitor\WORK_LOG.md`

---

## [2026-12-06] スマートフォン・小型端末向けUI/UX最適化（両サイト共通・本番公開）

### 実機相当診断（幅360px / 375px）で特定・解消した課題
1. **親指操作向け「スマホ下部固定タブバー（Mobile Dock）」を両サイトに新設**
   - `COFFEEMAP NAGANO`：`ホーム` / `店舗一覧` / `エリア` / `ツール` / `お気に入り`（件数バッジ・現在地ハイライト・iPhone セーフエリア `env(safe-area-inset-bottom)` 対応）
   - `COFFEE MONITOR`：`本日の更新` / `全店舗` / `長野県` / `お気に入り` / `長野マップ`
2. **iOS Safari の入力欄タップ時自動ズーム防止**
   - スマホ表示時の全 `<input>` / `<select>` / `<textarea>` の文字サイズを `16px` に統一
3. **文字折り返し・見切れ・縦スクロール量の改善**
   - `word-break: auto-phrase` と `text-wrap: balance / pretty` により、見出し末尾の1文字落ち（例：`ドリップレシピ＆タイマ` / `ー`、`オンラインスト` / `ア`）を解消
   - エリアタイルマップの小画面での英字見切れを解消し、エリア索引リストをコンパクトな2列グリッド化
   - `COFFEE MONITOR` ヘッダーロゴの4行折り返しを解消し、統計表示を2×2グリッド化、切替タブを全幅セグメント化
   - 絞り込みチップ・市町村チップを横スワイプ可能な1行レール化し、ファーストビューから店舗カードが見える高さに圧縮
   - 店舗詳細ページの「お気に入り・行った・シェア」ボタンを横1列の3等分グリッドに整列
4. **タッチ操作性の改善**
   - 抽出ツールのスライダーつまみを大径（24px）化、カードのお気に入りボタンを 40×40px に拡大
   - タッチ端末でのホバー残り防止（`@media (hover: none)`）とタップ時の押し込みフィードバック（`:active`）を追加
   - Windows OneDrive 環境での `fs.copyFileSync` エラー（`errno -4094`）を `readFileSync` + `writeFileSync` に置き換えて解消

### 検証結果
- 幅360px（小型Android）・375px（iPhone）・1440px（PC回帰確認）にて全14項目合格（横はみ出しゼロ・入力欄16px以上・JS例外ゼロ・CSP違反ゼロ）
- 追補（同日）：ユーザー要望によりトップページおよびお知らせページから「最近掲載したお店」セクションを削除し本番反映済み

---

## [2026-12-29] 無彩色（モノクローム）ミニマルデザインへの全面刷新（両サイト統一）

### コンセプト
- ユーザー提示の書籍ページ風デザイン（純白の大きな余白、右端の縦組テキスト、左下見出し、モノクロームの竹林調バンドに重なるグレーセージ `#98A89D` のフラットな矩形バー、右下のページ番号、角丸・影の完全排除）を反映し、「色のないこと自体が個性となる」装いへ刷新。

### 実施内容
1. **色彩・装飾の極小化**
   - 背景を純白 `#FFFFFF`（ダーク時は `#0E0E0E`）、文字・罫線を墨色 `#121212` と無彩色グレー階層（`#3B3B3B` / `#767676` / `#E6E6E6`）のみに統一。
   - エリアマップの11色カラータイル、緑アクセント、赤ハート、オレンジ/青/ティール等の有彩色バッジ・スライダー色、角丸（`border-radius`）、ドロップシャドウ、背景ドット模様をすべて撤廃。
   - エリアマップは白地に1px細線の建築図面調モノクログリッド（ホバーで黒反転）へ変更。
2. **ヒーロー・OGP・アイコン刷新**
   - 書籍見開き風の余白構成（縦組エッセイ＋`Nagano Coffee` 見出し＋グレーセージ矩形バー＋モノクロ竹林調SVGバンド `assets/monochrome-band.svg`＋右下の掲載数フォリオ番号）を実装。
   - `og.png`（1200×630）・`favicon.svg`・PWAアイコン一式も同デザインで再生成。
   - **同日微調整**：ユーザー要望により右上の縦組エッセイと参考画像の模倣になっていた竹林調バンド・グレーセージバーを削除し、無彩色ミニマルのトーンは維持したまま、サイト固有のシンプルな見出し（「長野で、珈琲を。」）と細線統計グリッドの構成へ整理（`og.png` も再生成）。
3. **姉妹サイト `coffee-monitor` も同一デザインへ統一**
   - リモートの最新日次更新データ（2026-12-29分）を同期したうえで、同じ無彩色ミニマルデザイン・OGP・ファビコンへ統一。

