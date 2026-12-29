const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const os = require('os');
const path = require('path');

for (const f of ['core', 'math', 'rng', 'store', 'audio', 'input', 'screen', 'loop', 'scenes', 'ui', 'fx', 'debug', 'game']) {
  require('../engine/' + f + '.js');
}
const GF = globalThis.GF;

const memory = (init) => {
  const m = new Map(Object.entries(init || {}));
  return { getItem: (k) => (m.has(k) ? m.get(k) : null), setItem: (k, v) => m.set(k, String(v)), map: m };
};

test('math: 当たり判定は境界を含む', () => {
  const { circlesOverlap, circleRectOverlap, clamp, lerp } = GF.math;
  assert.ok(circlesOverlap({ x: 0, y: 0, r: 5 }, { x: 10, y: 0, r: 5 }));
  assert.ok(!circlesOverlap({ x: 0, y: 0, r: 5 }, { x: 10.01, y: 0, r: 5 }));
  assert.ok(circleRectOverlap({ x: -5, y: 5, r: 5 }, { x: 0, y: 0, w: 10, h: 10 }));
  assert.ok(!circleRectOverlap({ x: -4, y: -4, r: 5 }, { x: 0, y: 0, w: 10, h: 10 }), '角は円として判定');
  assert.strictEqual(clamp(11, 0, 10), 10);
  assert.strictEqual(lerp(0, 10, 0.5), 5);
});

test('rng: 同じシードは同じ並び、違うシードは違う並び', () => {
  const seq = (s) => { const r = GF.createRng(s); return Array.from({ length: 50 }, r.next); };
  assert.deepStrictEqual(seq('a'), seq('a'));
  assert.notDeepStrictEqual(seq('a'), seq('b'));
  assert.ok(seq('x').every((v) => v >= 0 && v < 1));
});

test('rng: range は指定の範囲内に収まる', () => {
  const r = GF.createRng(1);
  for (let i = 0; i < 500; i++) { const v = r.range(2, 4); assert.ok(v >= 2 && v < 4); }
  assert.strictEqual(r.seed, '1');
});

test('store: 保存して読み直せる。ゲームごとにキーが分かれる', () => {
  const s = memory();
  const a = GF.createStore({ id: 'a', defaults: { best: 0 }, storage: s });
  assert.ok(a.set('best', 12));
  assert.strictEqual(GF.createStore({ id: 'a', defaults: { best: 0 }, storage: s }).get('best'), 12);
  assert.strictEqual(GF.createStore({ id: 'b', defaults: { best: 0 }, storage: s }).get('best'), 0);
});

test('store: 版上げの移行が順に走る', () => {
  const s = memory({ 'gf:m': JSON.stringify({ v: 1, data: { high: 7 } }) });
  const st = GF.createStore({
    id: 'm', version: 3, storage: s, defaults: { ranking: [] },
    migrations: { 1: (d) => ({ best: d.high }), 2: (d) => ({ ranking: [d.best] }) },
  });
  assert.deepStrictEqual(st.get('ranking'), [7]);
});

test('store: 壊れたデータと型違いは初期値に戻る', () => {
  for (const raw of ['{', 'null', '"x"', JSON.stringify({ v: 1, data: { best: 'no', list: 5 } })]) {
    const st = GF.createStore({ id: 'c', defaults: { best: 0, list: [] }, storage: memory({ 'gf:c': raw }) });
    assert.strictEqual(st.get('best'), 0, raw);
    assert.deepStrictEqual(st.get('list'), [], raw);
  }
});

test('store: 新しい版のデータは上書きしない', () => {
  const raw = JSON.stringify({ v: 9, data: { best: 5 } });
  const s = memory({ 'gf:n': raw });
  const st = GF.createStore({ id: 'n', version: 1, defaults: { best: 0 }, storage: s });
  assert.strictEqual(st.set('best', 1), false);
  assert.strictEqual(s.map.get('gf:n'), raw);
});

test('store: 保存が使えない・失敗しても例外を出さない', () => {
  const broken = { getItem: () => null, setItem: () => { throw new Error('quota'); } };
  const st = GF.createStore({ id: 'q', defaults: { best: 0 }, storage: broken });
  assert.strictEqual(st.set('best', 3), false);
  assert.strictEqual(st.get('best'), 3, 'メモリ上は使える');
  assert.strictEqual(GF.createStore({ id: 'q', storage: null }).persistent, false);
});

test('store: 初期値にない項目と null の項目も読み戻せる', () => {
  const s = memory();
  const opts = { id: 'u', defaults: { name: null, deep: { a: 0 } }, storage: s };
  const a = GF.createStore(opts);
  a.set('coins', 5);
  a.set('name', 'x');
  a.set('deep', { a: 1, b: 2 });
  const b = GF.createStore(opts);
  assert.strictEqual(b.get('coins'), 5);
  assert.strictEqual(b.get('name'), 'x');
  assert.deepStrictEqual(b.get('deep'), { a: 1, b: 2 });
});

class FakeAudioContext {
  constructor() { this.state = 'suspended'; this.currentTime = 0; this.destination = {}; this.oscillators = 0; FakeAudioContext.last = this; }
  resume() { this.state = 'running'; return Promise.resolve(); }
  createGain() { const p = { value: 1, setValueAtTime() {}, exponentialRampToValueAtTime() {} }; return { gain: p, connect() {} }; }
  createOscillator() {
    this.oscillators++;
    return { frequency: { setValueAtTime() {}, exponentialRampToValueAtTime() {} }, connect() {}, start() {}, stop() {} };
  }
}

test('audio: 解錠前は鳴らさない。解錠後は鳴り、ミュートで止まる', () => {
  const a = GF.createAudio({ Context: FakeAudioContext });
  assert.strictEqual(a.play('coin'), false);
  a.unlock();
  assert.strictEqual(a.state, 'running');
  assert.strictEqual(a.play('coin'), true);
  assert.ok(FakeAudioContext.last.oscillators > 0);
  a.muted = true;
  assert.strictEqual(a.play('coin'), false);
  assert.strictEqual(a.play('nothing'), false);
  FakeAudioContext.last.state = 'interrupted';
  a.unlock();
  assert.strictEqual(a.state, 'running', 'iOS の中断から再開する');
});

test('audio: WebAudio がない環境でも落ちない', () => {
  const a = GF.createAudio({ Context: null });
  a.unlock();
  assert.strictEqual(a.play('tap'), false);
});

function fakeTarget() {
  const fns = {};
  return {
    addEventListener: (t, fn) => { fns[t] = fn; },
    removeEventListener: (t) => { delete fns[t]; },
    fire: (t, e) => fns[t] && fns[t](Object.assign({ button: 0, preventDefault() {}, pointerId: 1, pointerType: 'touch' }, e)),
    fns,
  };
}
function makeInput() {
  const el = fakeTarget(), keys = fakeTarget();
  let gestures = 0;
  const input = GF.createInput({
    element: el, keyTarget: keys, onGesture: () => gestures++,
    toLogical: (x, y) => ({ x: x / 2, y: y / 2 }),
  });
  return { el, keys, input, gestures: () => gestures };
}

test('input: 短いタップも次のステップまで残り、座標は論理座標', () => {
  const { el, input, gestures } = makeInput();
  el.fire('pointerdown', { clientX: 100, clientY: 40 });
  el.fire('pointerup', {});
  assert.deepStrictEqual(input.taps, [{ x: 50, y: 20 }]);
  assert.strictEqual(input.pointer.down, false);
  assert.strictEqual(input.pointer.moved, true);
  assert.ok(gestures() >= 1, '押した場で音を解錠できる');
  input.endStep();
  assert.strictEqual(input.taps.length, 0);
});

test('input: 2本目の指はポインタを奪わないが、タップは拾う', () => {
  const { el, input } = makeInput();
  el.fire('pointerdown', { pointerId: 1, clientX: 20, clientY: 20 });
  el.fire('pointerdown', { pointerId: 2, clientX: 200, clientY: 200 });
  el.fire('pointermove', { pointerId: 2, clientX: 300, clientY: 300 });
  assert.strictEqual(input.pointer.x, 10);
  assert.strictEqual(input.taps.length, 2);
  el.fire('pointerup', { pointerId: 2 });
  assert.strictEqual(input.pointer.down, true);
  el.fire('pointercancel', { pointerId: 1 });
  assert.strictEqual(input.pointer.down, false);
});

test('input: 同じ操作の2キー、キーリピート、blur、右クリック', () => {
  const { el, keys, input } = makeInput();
  keys.fire('keydown', { code: 'ArrowLeft' });
  keys.fire('keydown', { code: 'KeyA' });
  keys.fire('keyup', { code: 'KeyA' });
  assert.ok(input.held('left'));
  input.endStep();
  keys.fire('keydown', { code: 'ArrowLeft', repeat: true });
  assert.ok(!input.pressed('left'));
  keys.fire('blur', {});
  assert.ok(!input.held('left'));
  keys.fire('keydown', { code: 'KeyR', ctrlKey: true });
  assert.ok(!input.pressed('retry'), 'ブラウザの再読み込みは奪わない');
  el.fire('pointerdown', { button: 2, clientX: 0, clientY: 0 });
  assert.strictEqual(input.taps.length, 0);
});

test('input: 画面の切り替えでは、指とキーの押しっぱなしを引き継ぐ', () => {
  const { el, keys, input } = makeInput();
  el.fire('pointerdown', { clientX: 10, clientY: 10 });
  keys.fire('keydown', { code: 'ArrowLeft' });
  input.softReset();
  assert.strictEqual(input.taps.length, 0);
  assert.strictEqual(input.pointer.down, false);
  assert.ok(input.held('left') && !input.pressed('left'));
  el.fire('pointermove', { clientX: 60, clientY: 10 });
  assert.deepStrictEqual([input.pointer.x, input.pointer.down], [30, true]);
  input.releaseAll();
  el.fire('pointermove', { clientX: 90, clientY: 10 });
  assert.deepStrictEqual([input.pointer.x, input.pointer.down], [30, false]);
});

test('ui: 縮んだ画面でもボタンは直径44px以上で、画面の外に出ない', () => {
  const v = GF.fit(568, 320, 360, 640);
  GF.ui.setView(v);
  const b = { id: 'x', x: 324, y: 36, r: 26 };
  const c = GF.ui.circle(b);
  assert.ok(c.r * 2 * v.scale >= 44 - 1e-9);
  assert.ok(c.y - c.r >= v.top - 1e-9 && c.x + c.r <= v.right + 1e-9);
  assert.strictEqual(GF.ui.hitButton([b], [{ x: c.x, y: c.y + c.r }]), 'x');
  GF.ui.setView(GF.fit(360, 640, 360, 640));
  assert.deepStrictEqual(GF.ui.circle(b), { x: 324, y: 36, r: 26 });
});

test('loop: update が例外を出しても次のフレームは予約される', () => {
  const queue = [];
  let calls = 0;
  const loop = GF.createLoop({ raf: (fn) => queue.push(fn), render() {}, update() { if (calls++ === 0) throw new Error('boom'); } });
  loop.start();
  queue.shift()(0);
  assert.throws(() => queue.shift()(17), /boom/);
  queue.shift()(34);
  assert.ok(calls >= 2 && queue.length === 1);
});

test('screen: 390x844 と 320x568 で横がはみ出さない', () => {
  for (const [w, h] of [[390, 844], [320, 568], [844, 390]]) {
    const v = GF.fit(w, h, 360, 640);
    assert.ok(360 * v.scale <= w + 1e-9 && 640 * v.scale <= h + 1e-9);
    assert.ok(Math.abs((v.right - v.left) * v.scale - w) < 1e-9);
    assert.ok(Math.abs((v.bottom - v.top) * v.scale - h) < 1e-9);
  }
});

test('loop: 60Hz でも 120Hz でも1秒で60ステップ', () => {
  for (const hz of [30, 60, 120, 144]) {
    let n = 0;
    const loop = GF.createLoop({ update: () => n++, render: (a) => assert.ok(a >= 0 && a < 1.001) });
    for (let i = 0; i < hz; i++) loop.tick(1 / hz);
    assert.ok(Math.abs(n - 60) <= 1, hz + 'Hz → ' + n);
  }
});

test('loop: 長く止まっても早送りしない', () => {
  let n = 0;
  const loop = GF.createLoop({ update: () => n++, render() {} });
  loop.tick(10);
  assert.ok(n <= 6, String(n));
});

test('scenes: 切り替えは flush まで遅れ、シーンは作り直される', () => {
  let made = 0;
  const s = GF.createScenes({ a: () => ({ id: ++made }), b: () => ({}) });
  s.go('a');
  assert.strictEqual(s.current, null);
  s.flush();
  const first = s.current.id;
  s.go('a');
  s.flush();
  assert.notStrictEqual(s.current.id, first);
  assert.throws(() => s.go('zzz'), /unknown scene/);
});

test('fx: タイマーは0で止まり、順位表は上位5件', () => {
  const t = GF.createTimer(1);
  for (let i = 0; i < 60; i++) t.update(1 / 60);
  assert.ok(t.done);
  assert.strictEqual(t.left, 0);
  assert.deepStrictEqual(GF.addRanking([50, 30], 40, 5), { list: [50, 40, 30], rank: 1 });
  assert.deepStrictEqual(GF.addRanking([9, 8, 7, 6, 5], 1, 5), { list: [9, 8, 7, 6, 5], rank: -1 });
  assert.strictEqual(GF.addRanking([], 0, 5).rank, -1, '0点は NEW にしない');
  assert.strictEqual(GF.addRanking([10], 10, 5).rank, 1, '同点は先の記録が上');
  const fx = GF.createFx();
  fx.burst(0, 0, '#fff', 1000);
  assert.ok(fx.count <= 300);
  for (let i = 0; i < 60; i++) fx.update(1 / 60);
  assert.strictEqual(fx.count, 0);
});

test('debug: 左上5連打で出し入れ。ばらけた5回では出ない', () => {
  const d = GF.createDebug(false), view = { left: 0, top: 0 };
  const tap = { pressed: () => false, taps: [{ x: 5, y: 5 }] };
  for (let i = 0; i < 5; i++) d.update(1, tap, view);
  assert.strictEqual(d.visible, false);
  for (let i = 0; i < 5; i++) d.update(0.1, tap, view);
  assert.strictEqual(d.visible, true);
});

test('new-game: コピーして置き換え、一覧にリンクを足す。二重作成は拒否', () => {
  const { newGame } = require('../tools/new-game.js');
  const { bundle } = require('../tools/bundle.js');
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'gf-'));
  try {
    for (const d of ['engine', 'games/template']) fs.cpSync(path.join(__dirname, '..', d), path.join(root, d), { recursive: true });
    fs.copyFileSync(path.join(__dirname, '..', 'index.html'), path.join(root, 'index.html'));
    newGame(root, 'neko-jump', 'ねこ$&ジャンプ'.replace('&', ''));
    const js = fs.readFileSync(path.join(root, 'games/neko-jump/game.js'), 'utf8');
    assert.ok(js.includes("id: 'neko-jump'") && !js.includes('__TITLE__') && !js.includes('__ID__'));
    assert.ok(fs.readFileSync(path.join(root, 'index.html'), 'utf8').includes('games/neko-jump/index.html'));
    assert.throws(() => newGame(root, 'neko-jump'), /すでに/);
    assert.throws(() => newGame(root, '../x'), /id/);
    assert.throws(() => newGame(root, 'q', "a'b"), /タイトル/);
    const out = fs.readFileSync(bundle(root, 'neko-jump'), 'utf8');
    assert.ok(!/<script src=|<link rel="stylesheet"/.test(out), '外部参照が残らない');
  } finally {
    fs.rmSync(root, { recursive: true, force: true });
  }
});

test('構成: 全ゲームが engine を全部同じ順で読み、外部URLがない', () => {
  const root = path.join(__dirname, '..');
  const engine = fs.readdirSync(path.join(root, 'engine')).filter((f) => f.endsWith('.js'));
  const orders = fs.readdirSync(path.join(root, 'games')).map((g) => {
    const html = fs.readFileSync(path.join(root, 'games', g, 'index.html'), 'utf8');
    return [...html.matchAll(/engine\/([a-z]+\.js)/g)].map((m) => m[1]).join();
  });
  assert.strictEqual(new Set(orders).size, 1);
  assert.strictEqual(orders[0].split(',').length, engine.length);
  for (const dir of ['engine', ...fs.readdirSync(path.join(root, 'games')).map((g) => 'games/' + g)]) {
    for (const f of fs.readdirSync(path.join(root, dir))) {
      assert.ok(!/https?:\/\//.test(fs.readFileSync(path.join(root, dir, f), 'utf8')), dir + '/' + f);
    }
  }
});

// 「開始してすぐゲームオーバー」の再発防止。下手な遊び方でも、すぐには終わらないこと
test('ほしうけ: 爆弾を避けない遊び方でも、10秒以内には終わらない。爆弾は最初の6秒は出ない', () => {
  let cfg;
  const real = GF.createGame;
  GF.createGame = (c) => { cfg = c; };
  require('../games/hoshiuke/game.js');
  GF.createGame = real;
  const lowest = (items) => items.filter((i) => i.y > 0 && i.y < 560).sort((a, b) => b.y - a.y)[0];
  const policies = { idle: () => null, catchAll: (p) => lowest(p.items), starsOnly: (p) => lowest(p.items.filter((i) => i.kind !== 'bomb')) };
  let deaths = 0;
  for (const [name, aim] of Object.entries(policies)) {
    for (let n = 0; n < 300; n++) {
      const pointer = { x: 180, down: false, moved: false };
      let done = false;
      const scene = cfg.scenes.play({
        reducedMotion: true, audio: { play() {} }, newRng: () => GF.createRng('t' + n), go: () => { done = true; },
        input: { pointer, held: () => false },
      });
      scene.enter({});
      for (let step = 1; !done && step < 2400; step++) {
        const target = aim(scene.peek());
        if (target) { pointer.x = target.x; pointer.down = true; }
        scene.update(1 / 60);
        const now = scene.peek();
        if (step <= 6 * 60) assert.ok(!now.items.some((i) => i.kind === 'bomb'), name + ' 爆弾が早すぎる');
        if (step <= 10 * 60) assert.ok(now.lives > 0, name + ' seed t' + n + ' ' + (step / 60).toFixed(1) + '秒で終了');
        if (now.lives === 0 && !done) { deaths++; break; }
      }
    }
  }
  assert.ok(deaths > 50, '簡単すぎない（避けなければ終わることがある）: ' + deaths);
});
