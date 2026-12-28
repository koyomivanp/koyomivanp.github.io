/* screen: 画面サイズと DPR への対応。
   ゲームは固定の論理サイズ（例 360x640）で作る。画面に収まるように拡大縮小し、
   余った部分は view.left/top/right/bottom まで背景を塗れる。 */
(function (GF) {
  function fit(cssW, cssH, width, height) {
    const scale = Math.min(cssW / width, cssH / height) || 1;
    const offsetX = (cssW - width * scale) / 2;
    const offsetY = (cssH - height * scale) / 2;
    return {
      scale, offsetX, offsetY, width, height,
      left: -offsetX / scale, top: -offsetY / scale,
      right: width + offsetX / scale, bottom: height + offsetY / scale,
    };
  }

  function createScreen(canvas, width, height, win) {
    win = win || globalThis;
    const ctx = canvas.getContext('2d');
    const view = {};
    let dpr = 0, cssW = 0, cssH = 0, dirty = true;

    function refresh() {
      const nextDpr = Math.min(win.devicePixelRatio || 1, 3);
      if (!dirty && nextDpr === dpr) return;
      const rect = canvas.getBoundingClientRect();
      dirty = false;
      cssW = rect.width; cssH = rect.height; dpr = nextDpr;
      canvas.width = Math.max(1, Math.round(cssW * dpr));
      canvas.height = Math.max(1, Math.round(cssH * dpr));
      Object.assign(view, fit(cssW, cssH, width, height));
    }
    const invalidate = () => { dirty = true; };
    win.addEventListener('resize', invalidate);
    win.addEventListener('orientationchange', invalidate);
    if (win.ResizeObserver) new win.ResizeObserver(invalidate).observe(canvas);
    refresh();

    return {
      ctx,
      view,
      refresh,
      // 描画の直前に呼ぶ。以降の描画は論理座標で書ける
      begin() {
        refresh();
        ctx.setTransform(dpr * view.scale, 0, 0, dpr * view.scale, dpr * view.offsetX, dpr * view.offsetY);
      },
      toLogical(clientX, clientY) {
        const rect = canvas.getBoundingClientRect();
        return {
          x: (clientX - rect.left - view.offsetX) / view.scale,
          y: (clientY - rect.top - view.offsetY) / view.scale,
        };
      },
      get dpr() { return dpr; },
      get cssSize() { return { w: cssW, h: cssH }; },
    };
  }
  GF.fit = fit;
  GF.createScreen = createScreen;
})(globalThis.GF = globalThis.GF || {});
