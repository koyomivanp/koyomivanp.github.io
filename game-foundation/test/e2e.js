/* 実ブラウザ検証（Playwright + Chromium）。node test/e2e.js
   390px と 320px のタッチ端末、PCのキーボードとマウス、file:// 直開き、静的配信を通しで確かめ、
   スクリーンショットと実測値を evidence/ に残す。 */
const http = require('http');
const fs = require('fs');
const path = require('path');
const { pathToFileURL } = require('url');
const { chromium } = require('playwright');

const root = path.resolve(__dirname, '..');
const out = path.join(root, 'evidence');
const results = [];
const measures = {};
const check = (name, ok, detail) => {
  results.push({ name, ok: !!ok, detail });
  console.log((ok ? 'PASS ' : 'FAIL ') + name + (detail === undefined ? '' : '  ' + JSON.stringify(detail)));
};

const server = http.createServer((req, res) => {
  const file = path.join(root, path.normalize(decodeURIComponent(req.url.split('?')[0])));
  if (!file.startsWith(root) || !fs.existsSync(file) || fs.statSync(file).isDirectory()) { res.writeHead(404); return res.end(); }
  const type = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css' }[path.extname(file)];
  res.writeHead(200, { 'content-type': (type || 'application/octet-stream') + '; charset=utf-8' });
  fs.createReadStream(file).pipe(res);
});

function watch(page, errors, urls) {
  page.on('pageerror', (e) => errors.push(e.message));
  page.on('console', (m) => { if (m.type() === 'error' || m.type() === 'warning') errors.push(m.text()); });
  page.on('request', (r) => urls.push(r.url()));
}
const state = (page) => page.evaluate(() => ({
  scene: __gf.scenes.name, paused: __gf.paused, audio: __gf.audio.state, muted: __gf.audio.muted, played: __gf.audio.played,
  peek: __gf.scenes.current.peek ? __gf.scenes.current.peek() : null, ranking: __gf.store.get('ranking'),
}));
const toClient = (page, x, y) => page.evaluate(([x, y]) => {
  const r = document.getElementById('game').getBoundingClientRect();
  return { x: r.left + __gf.view.offsetX + x * __gf.view.scale, y: r.top + __gf.view.offsetY + y * __gf.view.scale };
}, [x, y]);
const waitScene = (page, name, timeout) => page.waitForFunction((n) => __gf.scenes.name === n, name, { timeout: timeout || 5000 });

// 落下物を見て、受ける星へ動き爆弾は避ける（人の代わり）
function aim(peek) {
  const bombs = peek.items.filter((i) => i.kind === 'bomb' && i.y > 380 && i.y < 580);
  const danger = (x) => bombs.some((b) => Math.abs(b.x - x) < 70);
  const stars = peek.items.filter((i) => i.kind !== 'bomb' && i.y < 560).sort((a, b) => b.y - a.y);
  for (const s of stars) if (!danger(s.x)) return s.x;
  for (const x of [180, 60, 300, 120, 240]) if (!danger(x)) return x;
  return peek.x;
}

async function touchRun(browser, base, w, h, dpr) {
  const tag = w + 'px';
  const context = await browser.newContext({ viewport: { width: w, height: h }, deviceScaleFactor: dpr, hasTouch: true, isMobile: true });
  const page = await context.newPage();
  const errors = [], urls = [];
  watch(page, errors, urls);
  await page.goto(base + 'games/hoshiuke/index.html?seed=e2e');
  const cdp = await context.newCDPSession(page);
  const touch = (type, p) => cdp.send('Input.dispatchTouchEvent', { type, touchPoints: p ? [{ x: p.x, y: p.y, id: 1 }] : [] });
  const tap = async (x, y) => { const c = await toClient(page, x, y); await page.touchscreen.tap(c.x, c.y); await page.waitForTimeout(80); };

  const layout = () => page.evaluate(() => {
    const c = document.getElementById('game'), r = c.getBoundingClientRect(), v = __gf.view;
    return {
      innerWidth, innerHeight, scrollWidth: document.documentElement.scrollWidth, scrollHeight: document.documentElement.scrollHeight,
      canvasCss: [r.width, r.height], canvasPx: [c.width, c.height], dpr: devicePixelRatio,
      scale: +v.scale.toFixed(4), gameCss: [+(360 * v.scale).toFixed(1), +(640 * v.scale).toFixed(1)],
      buttonCss: { pause: +(__gf.pauseButton.r * 2 * v.scale).toFixed(1), smallest: +(Math.min(...__gf.pauseMenu.map((b) => b.r)) * 2 * v.scale).toFixed(1) },
    };
  });
  const noOverflow = (m) => m.scrollWidth <= w && m.scrollHeight <= h && m.canvasCss[0] <= w && m.gameCss[0] <= w + 0.1 && m.innerWidth === w;

  let m = await layout();
  measures[tag] = m;
  check(tag + ' タイトル: 横はみ出しなし', noOverflow(m), m);
  check(tag + ' DPR 対応（実ピクセル = CSS×DPR）', m.canvasPx[0] === Math.round(w * dpr) && m.canvasPx[1] === Math.round(h * dpr), m.canvasPx);
  check(tag + ' 押す場所は44px以上', m.buttonCss.pause >= 44 && m.buttonCss.smallest >= 44, m.buttonCss);
  check(tag + ' 操作前は音が未解錠', (await state(page)).audio === 'locked');
  await page.screenshot({ path: path.join(out, tag + '-1-title.png') });

  await tap(180, 400);
  await waitScene(page, 'play');
  let s = await state(page);
  check(tag + ' タップで開始し、音が解錠される', s.audio === 'running' && s.played >= 1, { audio: s.audio, played: s.played });

  // 実際のタッチドラッグでかごが指についてくる
  let finger = await toClient(page, 180, 600);
  await touch('touchStart', finger);
  const left = await toClient(page, 70, 600);
  await touch('touchMove', left);
  await page.waitForTimeout(400);
  s = await state(page);
  check(tag + ' 指のドラッグにかごが追従', Math.abs(s.peek.x - 70) < 3, +s.peek.x.toFixed(1));

  // ポーズ（タッチ中でも別の指ではなく、指を離してから右上を押す）
  await touch('touchEnd');
  await tap(360 - 34, 34);
  s = await state(page);
  const leftAt = s.peek.left;
  await page.waitForTimeout(500);
  s = await state(page);
  check(tag + ' 右上ボタンでポーズし、時間が止まる', s.paused && s.peek.left === leftAt, { paused: s.paused, left: s.peek.left });
  await page.screenshot({ path: path.join(out, tag + '-3-pause.png') });
  await tap(180 + 100, 320 + 100);
  check(tag + ' ポーズ画面でミュート', (await state(page)).muted === true);
  await tap(180, 320 - 40);
  check(tag + ' 再開できる', (await state(page)).paused === false);
  // 勝手に一時停止しないこと
  const vis = (hidden) => page.evaluate((h) => {
    Object.defineProperty(document, 'hidden', { configurable: true, get: () => h });
    document.dispatchEvent(new Event('visibilitychange'));
  }, hidden);
  await page.evaluate(() => { dispatchEvent(new Event('blur')); dispatchEvent(new Event('focus')); });
  await page.waitForTimeout(100);
  check(tag + ' blur では一時停止しない', (await state(page)).paused === false);
  await vis(true);
  const hiddenAt = (await state(page)).peek.left;
  await page.waitForTimeout(500);
  check(tag + ' 裏に回っている間は時間が進まない', (await state(page)).peek.left === hiddenAt);
  await vis(false);
  await page.waitForTimeout(400);
  s = await state(page);
  check(tag + ' 戻った直後は準備時間（一時停止ではない）', !s.paused && s.peek.left === hiddenAt);
  await page.waitForTimeout(1200);
  s = await state(page);
  check(tag + ' 約1秒後に自動で再開する', !s.paused && s.peek.left < hiddenAt - 0.2, +(hiddenAt - s.peek.left).toFixed(2));
  const main = await toClient(page, 180, 600), other = await toClient(page, 324, 36);
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ ...main, id: 1 }] });
  await page.waitForTimeout(50);
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ ...main, id: 1 }, { ...other, id: 2 }] });
  await page.waitForTimeout(100);
  await touch('touchEnd');
  check(tag + ' 操作中の別の指が右上に触れても止まらない', (await state(page)).paused === false);
  await tap(360 - 34, 34);
  await vis(true); await vis(false);
  await page.waitForTimeout(1300);
  check(tag + ' 自分で押した一時停止は、裏に回って戻っても保つ', (await state(page)).paused === true);
  await page.evaluate(() => { delete document.hidden; });
  await tap(180, 320 - 40);

  // 最後まで実時間で遊ぶ
  finger = await toClient(page, 180, 600);
  await touch('touchStart', finger);
  let shot = false, peak = 0;
  const started = Date.now();
  for (;;) {
    s = await state(page);
    if (s.scene !== 'play' || Date.now() - started > 45000) break;
    peak = Math.max(peak, s.peek.score);
    await touch('touchMove', await toClient(page, aim(s.peek), 600));
    if (!shot && s.peek.left < 20 && s.peek.items.length >= 2) { shot = true; await page.screenshot({ path: path.join(out, tag + '-2-play.png') }); }
    await page.waitForTimeout(40);
  }
  await touch('touchEnd');
  await waitScene(page, 'result');
  await page.waitForTimeout(700);
  s = await state(page);
  check(tag + ' タッチだけで結果まで到達し、得点が順位表に保存', peak > 0 && s.ranking.length === 1 && s.ranking[0] >= peak, { peak, ranking: s.ranking });
  await page.screenshot({ path: path.join(out, tag + '-4-result.png') });
  m = await layout();
  check(tag + ' 結果画面: 横はみ出しなし', noOverflow(m));

  await tap(180, 500);
  await waitScene(page, 'play');
  s = await state(page);
  check(tag + ' リトライで得点・ライフ・時間が初期化', s.peek.score === 0 && s.peek.lives === 3 && s.peek.left > 29, s.peek && { score: s.peek.score, lives: s.peek.lives });

  // ポーズ画面のやり直し（同じシード）とホーム
  await tap(360 - 34, 34);
  await tap(180, 320 + 100);
  s = await state(page);
  check(tag + ' ポーズ画面のやり直し', s.scene === 'play' && !s.paused && s.peek.left > 29.5);
  await tap(360 - 34, 34);
  await tap(180 - 100, 320 + 100);
  check(tag + ' ポーズ画面のホーム', (await state(page)).scene === 'title');

  await page.reload();
  s = await state(page);
  check(tag + ' 再読み込み後もミュートと順位が残る', s.muted === true && s.ranking.length === 1, { muted: s.muted, ranking: s.ranking });

  // 左上5連打でデバッグ表示
  for (let i = 0; i < 5; i++) { await page.touchscreen.tap(16, 16); await page.waitForTimeout(80); }
  check(tag + ' 左上5連打でデバッグ表示', await page.evaluate(() => __gf.debug.visible));
  await page.waitForTimeout(700);
  measures[tag].fps = await page.evaluate(() => __gf.loop.fps);
  await page.screenshot({ path: path.join(out, tag + '-5-debug.png') });

  // 回転（横向き）しても収まる
  await page.setViewportSize({ width: h, height: w });
  await page.waitForTimeout(200);
  const land = await layout();
  const smallest = await page.evaluate(() => Math.min(...[__gf.pauseButton, ...__gf.pauseMenu].map((b) => GF.ui.circle(b).r * 2 * __gf.view.scale)));
  measures[tag].landscapeSmallestButtonCss = +smallest.toFixed(1);
  check(tag + ' 横向きでもボタンは44px以上', smallest >= 43.9, measures[tag].landscapeSmallestButtonCss);
  check(tag + ' 横向きでも画面内に収まる', land.gameCss[0] <= h && land.gameCss[1] <= w + 0.1 && land.scrollWidth <= h, { game: land.gameCss });

  check(tag + ' コンソールのエラー・警告 0', errors.length === 0, errors);
  check(tag + ' 外部への通信なし', urls.every((u) => u.startsWith(base) || u.startsWith('data:')), urls.filter((u) => !u.startsWith(base)));
  await context.close();
}

async function desktopRun(browser) {
  const context = await browser.newContext({ viewport: { width: 1000, height: 720 } });
  const page = await context.newPage();
  const errors = [], urls = [];
  watch(page, errors, urls);
  await page.goto(pathToFileURL(path.join(root, 'games/hoshiuke/index.html')).href);
  await page.keyboard.press('Enter');
  await waitScene(page, 'play');
  check('PC file:// 直開きで起動し Enter で開始', true);
  const x0 = (await state(page)).peek.x;
  await page.keyboard.down('ArrowLeft'); await page.waitForTimeout(250); await page.keyboard.up('ArrowLeft');
  const x1 = (await state(page)).peek.x;
  await page.keyboard.down('KeyD'); await page.waitForTimeout(250); await page.keyboard.up('KeyD');
  const x2 = (await state(page)).peek.x;
  check('PC ←→ / A D で移動', x1 < x0 - 40 && x2 > x1 + 40, [x0, x1, x2].map(Math.round));
  const c = await toClient(page, 300, 600);
  await page.mouse.move(c.x, c.y);
  await page.waitForTimeout(400);
  check('PC マウス移動に追従（押さなくてよい）', Math.abs((await state(page)).peek.x - 300) < 3);
  await page.keyboard.press('KeyP');
  await page.waitForTimeout(60);
  const paused = (await state(page)).paused;
  await page.keyboard.press('Escape');
  await page.waitForTimeout(60);
  check('PC P でポーズ、Esc で再開', paused && !(await state(page)).paused);
  await page.keyboard.press('KeyM');
  await page.waitForTimeout(60);
  check('PC M でミュート', (await state(page)).muted);
  await page.keyboard.press('Backquote');
  await page.waitForTimeout(60);
  check('PC ` でデバッグ表示', await page.evaluate(() => __gf.debug.visible));
  // 放置でも必ず終わる（爆弾か時間切れ）
  await waitScene(page, 'result', 40000);
  await page.waitForTimeout(700);
  await page.keyboard.press('KeyR');
  await waitScene(page, 'play');
  check('PC 放置でも終了し、R でリトライ', true);
  check('PC file:// エラー・警告 0', errors.length === 0, errors);

  // テンプレートと一覧ページ
  await page.goto(pathToFileURL(path.join(root, 'index.html')).href);
  await page.click('text=テンプレート');
  await page.waitForFunction(() => window.__gf);
  await page.keyboard.press('Space');
  await waitScene(page, 'play');
  await page.keyboard.press('Space');
  await waitScene(page, 'result', 15000);
  await page.waitForTimeout(700);
  const best = await page.evaluate(() => __gf.store.get('best'));
  await page.keyboard.press('Space');
  await waitScene(page, 'play');
  check('テンプレート: 一覧から開き、開始→結果→リトライ', best === 1, { best });
  check('テンプレート: エラー・警告 0', errors.length === 0, errors);
  await context.close();
}

// 押したまま次の画面へ進んでも、そのまま操作できる
async function holdRun(browser, base) {
  const context = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, hasTouch: true, isMobile: true });
  const page = await context.newPage();
  const errors = [], urls = [];
  watch(page, errors, urls);
  await page.goto(base + 'games/hoshiuke/index.html');
  const cdp = await context.newCDPSession(page);
  const touch = async (type, x, y) => {
    const c = type === 'touchEnd' ? null : await toClient(page, x, y);
    await cdp.send('Input.dispatchTouchEvent', { type, touchPoints: c ? [{ x: c.x, y: c.y, id: 1 }] : [] });
  };
  const x = async () => (await state(page)).peek.x;
  await touch('touchStart', 180, 400);
  await waitScene(page, 'play');
  await touch('touchMove', 70, 560);
  await page.waitForTimeout(400);
  check('▶を押したままドラッグして動かせる', Math.abs((await x()) - 70) < 3, +(await x()).toFixed(1));
  await touch('touchEnd');
  await page.touchscreen.tap(...Object.values(await toClient(page, 324, 36)));
  await page.waitForTimeout(80);
  await touch('touchStart', 180, 280);
  await page.waitForTimeout(80);
  await touch('touchMove', 290, 560);
  await page.waitForTimeout(400);
  check('再開ボタンを押したままドラッグして動かせる', Math.abs((await x()) - 290) < 3, +(await x()).toFixed(1));
  await touch('touchEnd');

  await page.reload();
  await page.keyboard.down('ArrowLeft');
  await page.keyboard.press('Enter');
  await waitScene(page, 'play');
  await page.waitForTimeout(300);
  check('← を押したまま開始してもそのまま移動', (await x()) < 100, Math.round(await x()));
  await page.keyboard.up('ArrowLeft');

  // ゲーム側で1回のタップが例外を出しても、繰り返さず、次の操作は効く
  await page.goto(base + 'games/template/index.html');
  const thrown = [];
  page.on('pageerror', (e) => { if (e.message === 'boom') thrown.push(e); });
  await page.evaluate(() => {
    const scene = __gf.scenes.current, update = scene.update;
    scene.update = (dt) => { if (__gf.input.taps.some((t) => t.y > 600)) throw new Error('boom'); update(dt); };
  });
  const at = async (x, y) => { const c = await toClient(page, x, y); await page.touchscreen.tap(c.x, c.y); await page.waitForTimeout(150); };
  await at(30, 630);
  await at(180, 400);
  check('例外が出たタップは1回だけで、次の操作は効く', thrown.length === 1 && (await state(page)).scene === 'play', { thrown: thrown.length });
  errors.splice(0, errors.length, ...errors.filter((e) => e !== 'boom'));
  check('押したまま操作の間もエラー 0', errors.length === 0, errors);
  await context.close();
}

// 2本目「ぴたり」: タップだけで5回止めて、結果とリトライまで
async function pitariRun(browser, base, w, h) {
  const context = await browser.newContext({ viewport: { width: w, height: h }, deviceScaleFactor: 2, hasTouch: true, isMobile: true });
  const page = await context.newPage();
  const errors = [], urls = [];
  watch(page, errors, urls);
  await page.goto(base + 'games/pitari/index.html?seed=e2e');
  const tap = async (x, y) => { const c = await toClient(page, x, y); await page.touchscreen.tap(c.x, c.y); };
  await page.screenshot({ path: path.join(out, w + 'px-pitari-1-title.png') });
  await tap(180, 450);
  await waitScene(page, 'play');
  const diffs = [];
  for (let round = 1; round <= 5; round++) {
    await page.waitForFunction((r) => { const p = __gf.scenes.current.peek(); return p.round === r && !p.waiting && p.t > 0.2 && Math.abs(p.x - p.target.x) < p.target.half; }, round, { polling: 'raf', timeout: 10000 });
    // 押す直前に描かれていた位置で判定されること
    // タップを受けてから判定するまでに描き直しが入ることがあるので、判定する更新の直前の描画位置を記録する
    await page.evaluate(() => {
      const scene = __gf.scenes.current, update = scene.update;
      scene.update = (dt) => {
        const before = scene.peek();
        update(dt);
        if (!before.waiting && scene.peek().waiting) { window.__seen = before.shown; scene.update = update; }
      };
    });
    await tap(180, 500);
    await page.waitForFunction(() => __gf.scenes.current.peek().waiting);
    diffs.push(await page.evaluate(() => Math.abs(__gf.scenes.current.peek().x - window.__seen)));
    if (round === 3) await page.screenshot({ path: path.join(out, w + 'px-pitari-2-play.png') });
    await page.waitForTimeout(100);
  }
  check('ぴたり ' + w + 'px: 見えていた位置で止まる', Math.max(...diffs) < 0.01, diffs);
  await waitScene(page, 'result');
  await page.waitForTimeout(700);
  const best = await page.evaluate(() => __gf.store.get('best'));
  await page.screenshot({ path: path.join(out, w + 'px-pitari-3-result.png') });
  const size = await page.evaluate(() => [document.documentElement.scrollWidth, document.getElementById('game').getBoundingClientRect().width]);
  check('ぴたり ' + w + 'px: タップだけで5回→結果、横はみ出しなし', best > 0 && size[0] === w && size[1] === w, { best, size });
  await tap(180, 450);
  await waitScene(page, 'play');
  check('ぴたり ' + w + 'px: リトライで初期化', (await state(page)).peek.score === 0);
  check('ぴたり ' + w + 'px: エラー・警告 0', errors.length === 0, errors);
  await context.close();
}

// 同じシードと同じ操作なら、30秒の全落下物と得点が完全に一致する。
// requestAnimationFrame を手動にして、実時間に左右されずに進める。
async function seedRun(browser, base) {
  const run = async (seed, frameMs) => {
    const page = await browser.newPage();
    await page.addInitScript(() => { window.requestAnimationFrame = (fn) => { window.__frame = fn; }; });
    await page.goto(base + 'games/hoshiuke/index.html?seed=' + seed);
    const trace = await page.evaluate((frameMs) => {
      let now = 0;
      const pump = () => { now += frameMs; window.__frame(now); };
      __gf.go('play');
      const seen = [];
      let next = 1;
      for (let i = 0; i < 6000 && __gf.scenes.name !== 'result'; i++) {
        pump();
        const p = __gf.scenes.current.peek && __gf.scenes.current.peek();
        if (p && 30 - p.left >= next) {
          next++;
          seen.push(p.items.map((v) => v.kind + Math.round(v.x)).join(' ') + ' =' + p.score + '/' + p.lives);
        }
      }
      return seen;
    }, frameMs);
    await page.close();
    return trace.join('|');
  };
  const a = await run('abc', 1000 / 60), b = await run('abc', 1000 / 120), c = await run('xyz', 1000 / 60);
  check('同じシードは 60Hz と 120Hz で同じ展開、違うシードは違う展開', a.length > 50 && a === b && a !== c, { length: a.length, same: a === b });
}

(async () => {
  fs.mkdirSync(out, { recursive: true });
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  const base = 'http://127.0.0.1:' + server.address().port + '/';
  const browser = await chromium.launch();
  try {
    await touchRun(browser, base, 390, 844, 3);
    await touchRun(browser, base, 320, 568, 2);
    await desktopRun(browser);
    await holdRun(browser, base);
    await pitariRun(browser, base, 390, 844);
    await pitariRun(browser, base, 320, 568);
    await seedRun(browser, base);
  } catch (e) {
    check('検証スクリプトが最後まで走る', false, e.stack);
  }
  await browser.close();
  server.close();
  const pass = results.filter((r) => r.ok).length;
  fs.writeFileSync(path.join(out, 'e2e-result.json'), JSON.stringify({ at: new Date().toISOString(), pass, total: results.length, measures, results }, null, 2));
  console.log('\n' + pass + '/' + results.length + ' passed');
  process.exit(pass === results.length ? 0 : 1);
})();
