# ゲーム土台（スマホ向け小型Webゲーム用スターターキット）

素の HTML / Canvas / JavaScript だけ。ビルド不要、外部ライブラリ・画像・音声ファイル・CDN なし。
`index.html` をブラウザで開けばそのまま動き、静的配信にそのまま置けます。

## 5分で動かす

1. このフォルダの `index.html` を開く（ダブルクリックでよい）。「ほしうけ」が遊べる。
2. 新しいゲームを作る（Node がある場合）:
   ```bash
   node tools/new-game.js neko-jump "ねこジャンプ"
   ```
   Node がなければ `games/template/` を `games/neko-jump/` にコピーし、`index.html` の `__TITLE__`、
   `game.js` の `__TITLE__` と `__ID__` を書き換える。
3. `games/neko-jump/index.html` を開く。丸を10秒タップするゲームがもう動く。
4. **最初に触るのは `games/neko-jump/game.js` だけ。** 順番は次のとおり。
   - `play` の `update(dt)`: ルール（動き・当たり判定・得点）
   - `play` の `render(g)`: 見た目（論理サイズ 360×640 で描く）
   - `title` / `result`: 入口と結果
   - `createGame` の `saveDefaults`: 保存したい値
5. スマホで確かめる: 同じ Wi-Fi で次を実行し、スマホで `http://<PCのIP>:8000/` を開く。
   ```bash
   python3 -m http.server 8000
   ```

`id` はセーブの鍵（`gf:<id>`）になるので、公開したあとは変えないこと。

## ゲームの書き方

```js
GF.createGame({
  id: 'neko-jump', start: 'title',
  saveDefaults: { best: 0 },           // muted は土台が自動で足す
  scenes: { title, play, result },     // それぞれ function(game) { return {enter, update, render} }
});
```

- シーンは入るたびに作り直される。リトライ時の初期化を書き忘れる心配がない。
- `pausable: true` のシーンには右上にポーズボタンが出る。**右上の約72×72（横向きの小さい画面では約90×90）と、左上すみの連打（5回でデバッグ表示）はゲームの操作に使わない。**
- 移動は `game.go('result', { score })`。値は移動先の `enter(params)` に届く。
- 進行の乱数は `rng = game.newRng(params.seed)` を使う。`?seed=abc` を付けると毎回同じ展開になる。
  見た目だけの乱れには `Math.random` を使ってよい。
- 速いものを描くときは前の位置を覚え、`GF.math.lerp(prev, now, alpha)` で滑らかにする。

### 入力
画面が切り替わると前のタップは捨てるが、指やキーの押しっぱなしは引き継ぐ。
ただし指の `pointer.down` は切り替え後いったん false になり、指が動くと true に戻る（長押しで遊ぶゲームは注意）。
`game.input.pointer`（x, y, down, moved）、`taps`、`held('left'|'right')`、`pressed('action')`。
キー: ←→ / A D、Space・Enter、P・Esc（ポーズ）、M（ミュート）、R（やり直し）、H（ホーム）、\`・F2（デバッグ）。
上下などを足すときは `engine/input.js` の `KEYS` に1行足す。

### 音
`game.audio.play('tap'|'coin'|'bad'|'over')`。ゲーム専用の音は `createGame({ sounds: { 名前: [[波形, 開始Hz, 終了Hz, 長さ, 遅れ, 音量]] } })`。
ブラウザの制限で、最初に画面を押すまで音は出ない（土台が自動で解錠する）。

### セーブ
`game.store.get(名前)` / `set(名前, 値)`。使う項目は `saveDefaults` に初期値を書く
（型が違う保存値は初期値に戻る。型が決まらない項目は `null`）。配列や入れ子を書き換えたら `set` し直す。
保存の形を変えるときは `saveVersion` を上げて移行を書く。

```js
saveVersion: 2,
saveDefaults: { ranking: [] },
migrations: { 1: (old) => ({ ranking: [old.best] }) },  // 版1 → 版2
```

### デバッグ
`?debug=1`、\` か F2、または画面の左上すみを5回続けてタップ。FPS・画面サイズ・DPR・音の状態・シードが出る。
コンソールからは `__gf`（ゲーム本体）を触れる。

## モジュールの役割（engine/）

| ファイル | 役割 | 主な入口 |
|---|---|---|
| core.js | 名前空間 `GF` と版番号 | `GF.VERSION` |
| math.js | 範囲に収める・補間・当たり判定（円と円、円と矩形） | `GF.math` |
| rng.js | シード付き乱数 | `game.newRng(seed)` |
| store.js | 版付きセーブ。壊れたデータ・保存不可でも止まらない | `game.store` |
| audio.js | 合成効果音・解錠・ミュート | `game.audio` |
| input.js | タッチ・マウス・キーボードの統一 | `game.input` |
| screen.js | リサイズ・DPR・画面への収め方 | `game.view` |
| loop.js | 1/60秒の固定ステップ | 内部で使用 |
| scenes.js | シーンの切り替え | `game.go()` |
| ui.js | 文字・丸ボタン・押した判定 | `GF.ui` |
| fx.js | 粒・浮き文字・画面ゆれ・タイマー・順位表 | `GF.createFx/createTimer/addRanking` |
| debug.js | FPS などの表示 | 内部で使用 |
| game.js | 全部をつなぐ。ポーズ画面・自動ポーズ・ミュート保存 | `GF.createGame()` |
| base.css | 画面いっぱい表示、スクロール・拡大の抑止、ノッチ対応 | |

## サンプル「ほしうけ」の遊び方

落ちてくる星をかごで受け、爆弾は避ける。30秒、ライフ3。最初の6秒は爆弾が出ず、当たった後の1.5秒は次の爆弾が当たらない
（`games/hoshiuke/game.js` 冒頭の定数で調整）。指（またはマウス）を左右に動かすか、←→ / A D。
連続で受けると最大5倍。金の星は5倍の点。結果画面に上位5件が残る。

## サンプル2「ぴたり」の遊び方

往復する針を、青い的の中でタップ（Space・Enter）して止める。中心ほど高得点、5回の合計。
1ボタンで遊ぶ型のゲームは、これをコピー元にすると早い。

## 渡す・配る

ゲーム1本を単体の HTML 1ファイルにまとめる（`dist/<id>.html`）。

```bash
node tools/bundle.js hoshiuke
```

## テスト

```bash
node --test test/unit.test.js
```
```bash
node test/e2e.js
```
2つ目を初めて動かすPCでは、先に入れる:
```bash
npm i --no-save playwright
```
```bash
npx playwright install chromium
```
1つ目は Node 22 以上で追加インストールなし。2つ目は Playwright と Chromium が必要で、390px・320px のタッチ端末、
PC のキーボード・マウス、`file://` 直開きを通しで確かめ、`evidence/` の画像と実測値を上書きする。

## 分かっている限界

- iPhone の実機（Safari）では未確認。確認は Chromium の端末エミュレーションのみ。
- iPhone は本体の消音スイッチがオンだと WebAudio が鳴らないことがある。
- 画像スプライトの読み込み、BGM、オフライン対応（PWA）は入れていない。
- 一度に追うポインタは1本。2本指の同時操作（左右の仮想ボタンなど）が要るゲームでは `input.js` の拡張が必要。
