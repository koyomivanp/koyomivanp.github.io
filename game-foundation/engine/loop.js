/* loop: 固定タイムステップ。update は常に 1/60 秒刻み、render は画面の更新ごと。
   端末の速さ（60Hz/120Hz）が違ってもゲームの速さは同じになる。 */
(function (GF) {
  function createLoop(opts) {
    const step = opts.step || 1 / 60;
    const maxFrame = 0.1; // 裏から戻ったときなどに一気に進まないようにする
    const raf = opts.raf || ((fn) => globalThis.requestAnimationFrame(fn));
    let acc = 0, last = null, running = false, frames = 0, fpsTime = 0, fps = 0;

    function tick(seconds) {
      const elapsed = Math.max(0, seconds);
      frames++;
      fpsTime += elapsed;
      if (fpsTime >= 0.5) { fps = Math.round(frames / fpsTime); frames = 0; fpsTime = 0; }
      acc += Math.min(elapsed, maxFrame);
      while (acc >= step - 1e-9) {
        acc -= step;
        opts.update(step);
      }
      opts.render(Math.max(0, acc / step));
    }
    function frame(ms) {
      if (!running) return;
      raf(frame); // 先に次を予約する。ゲーム側で例外が出ても画面が固まらない
      const prev = last;
      last = ms;
      if (prev !== null) tick((ms - prev) / 1000);
    }
    return {
      tick,
      start() { if (running) return; running = true; last = null; raf(frame); },
      // 時間の貯金を捨てる（ポーズ解除や画面復帰で早送りしないように）
      reset() { acc = 0; },
      get fps() { return fps; },
    };
  }
  GF.createLoop = createLoop;
})(globalThis.GF = globalThis.GF || {});
