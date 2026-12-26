# はみがきマラソン

[![CI](https://github.com/ypsilonmeister/hamigaki-marathon/actions/workflows/ci.yml/badge.svg)](https://github.com/ypsilonmeister/hamigaki-marathon/actions/workflows/ci.yml)

子ども向けの歯みがき支援アプリ。カメラで歯ブラシの動きを追跡し（色は補助）、「適切に動かせていた時間」と移動距離を集計します。点数や磨き残しで責めない設計です。

- 公開: GitHub Pages（HTTPS） — **https://ypsilonmeister.github.io/hamigaki-marathon/** （このURLを開くだけで使えます）
- 映像は端末内処理のみ。外部送信・録画なし
- 実装時に決めたしきい値と判断の根拠: [DESIGN_NOTES.md](DESIGN_NOTES.md)

## 使い方
1. 初回は「歯ブラシの色を登録する」で、柄の色を枠内でサンプリングし（任意。静止時の保持を強くするための補助）、顔幅スライダーを合わせる
2. 「はじめる」で3分（15ゾーン）。適切に動いている間だけタイマーが進む
   - みがく場所は、かがみと同じ向きの歯の図に表示されます。自分の右の歯は図の右です。色のついた面がみがく場所です。そとがわは歯列の外向きの面、うちがわは口の中向きの面だけを塗り、矢印で示します。かむところは歯の中央の十字です。図はタイマーに沿った案内で、磨けた部位の検出ではありません。
3. 終了後に結果画面、履歴画面で累計距離（マラソン）・日別・週合計・連続日数を確認
4. カメラが使えない環境では「タイマーだけのモード」にフォールバック

## 開発時の確認
- ES Modules を使うので `file://` では動きません。`python3 -m http.server` で配信して `http://localhost:8000/` を開く
- テスト: `node test/run-tests.mjs`（静的チェック・各モジュールの単体テスト・分割前との特性テスト）

- 画面の回帰確認（任意・Playwright と Chromium が必要）: `node test/brush-browser.cjs`。5種類の画面サイズ、カメラの代替入力と拒否、15ゾーンの図と左右、完走・履歴、オフライン起動を確認します。
