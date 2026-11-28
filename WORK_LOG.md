# COFFEEMAP NAGANO — 作業ログ

次回作業時はこのファイルを確認し、過去の変更履歴と現状を把握すること。

---

## ▶ 再開ポイント（常に最新に更新すること）

**最終更新：2026-11-28 22:10**

### 前提（確定事項）
- 公開URL：https://coffeemapnagano.github.io/coffeemapnagano/ （GitHub: coffeemapnagano/coffeemapnagano, main）
- 現在の公開運用：GitHub の Web 画面から「Add files via upload」で手動アップロード（Jekyll + jekyll-sitemap）
- **公開中サイトは古い版**（pourover.js なし＝ツール類未反映）。data.js は公開版と同一
- ユーザー方針：全面リデザイン（モック承認制）／自動検知はしない（手動更新を楽にする）／全フェーズ実施
- デザイン案の選択は**未回答**。暫定で「案A Editorial の配色・書体 ＋ 案B のタイル型エリアマップ」で実装を進め、
  デザイントークン（CSS変数）で差し替え可能にする。**公開中のファイル（ルート直下の index.html 等）は承認まで触らない**

### 新サイトの構成方針
- `src/`（データ・テンプレート・CSS・JS）→ `node scripts/build.mjs` → `dist/`（静的HTML）
- **npm 依存ゼロ**（Node 標準のみ）＝サプライチェーン攻撃対策
- 店舗ごと `/shop/<id>/`、エリアごと `/area/<slug>/` を静的生成（SEO）、JSON-LD、sitemap.xml、robots.txt
- 一覧はサーバー生成HTML＋JSは表示/非表示の切替のみ（innerHTML でデータを描画しない＝XSS面を最小化）
- CSP は `<meta http-equiv>`（GitHub Pages はヘッダー設定不可）。外部は Google Fonts のみ許可
- ツール（ウォーター/ドリップ）は既存ロジックを移植。Tailwind クラスは Tailwind 公式 standalone CLI で
  **一度だけ事前コンパイルした静的CSS**を同梱（CDN廃止）
- 旧URL `#shop-123` は新URL `shop/123/` へ転送
- デプロイは GitHub Actions（push で build → Pages）。push はユーザーが行う（AIは push しない）

### 進捗チェックリスト
- [x] Phase 0：Git化・XSS対策・noopener・manifest修正（commit e63b6c8）
- [x] デザインモック3案作成（承認待ち）
- [ ] 新サイト基盤：データ移行（data.js → src/data/shops.json）・検証スクリプト
- [ ] 新サイト基盤：ビルドスクリプト・ローカルサーバー
- [ ] 全ページ実装（トップ／一覧／店舗／エリア／新着／About／Contact／Privacy／404）
- [ ] ツール移植（ウォーター計算・ドリップレシピ）
- [ ] SEO（JSON-LD・sitemap・robots・OGP画像・favicon）
- [ ] PWA（Service Worker・manifest）
- [ ] 手動更新ツール（ローカル管理画面 admin/、リンク切れチェック）
- [ ] セキュリティ（CSP・依存ゼロ確認・GitHub設定手順書）
- [ ] デプロイ用ワークフロー＆手順書
- [ ] 総合テスト（CDP自動テスト）・スクリーンショット確認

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
