# COFFEEMAP NAGANO | 長野コーヒーマップ

長野県内のスペシャルティコーヒーショップ・自家焙煎カフェ・コーヒースタンドを網羅した案内板です。

## サイトURL
https://coffeemapnagano.github.io/coffeemapnagano/

## 主な機能
- **エリア・市町村別ガイド**：長野県内10エリア＋オンライン/イベント出店（計260店舗・全281ページ）
- **絞り込み＆並び替え**：店名・市町村検索、オンラインストア有無、お気に入り、「行った」記録
- **お役立ちツール**：カスタムウォーター配合計算、ドリップレシピ＆円形タイマー
- **オフライン対応（PWA）・ダークモード対応**

## 開発・更新方法（運営者向け）
外部 npm パッケージ依存ゼロ（Node.js 20以上のみで動作）で構築されています。詳しい手順は [OPERATIONS.md](./OPERATIONS.md) を参照してください。

```bash
npm run admin        # ローカル専用 店舗・お知らせ管理画面 (http://127.0.0.1:8787/)
npm run build        # データ検証＆静的HTML生成
npm run preview      # ローカル表示確認 (http://127.0.0.1:8080/coffeemapnagano/)
npm run check:links  # 外部リンク切れ検査
```
