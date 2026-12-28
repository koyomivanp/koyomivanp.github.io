/* fx: 見た目の演出（粒・浮き文字・画面ゆれ）。ゲームの進行には影響しない。 */
(function (GF) {
  function createFx(opts) {
    const reduced = !!(opts && opts.reducedMotion);
    let parts = [], words = [], shake = 0;
    return {
      burst(x, y, color, count) {
        const n = reduced ? Math.ceil((count || 10) / 3) : count || 10;
        for (let i = 0; i < n; i++) {
          const a = Math.random() * Math.PI * 2, v = 60 + Math.random() * 180;
          parts.push({ x, y, vx: Math.cos(a) * v, vy: Math.sin(a) * v - 60, life: 0.5, color });
        }
        if (parts.length > 300) parts = parts.slice(-300);
      },
      pop(x, y, str, color) { words.push({ x, y, str, color, life: 0.7 }); },
      shake(power) { if (!reduced) shake = power; },
      update(dt) {
        for (const p of parts) { p.x += p.vx * dt; p.y += p.vy * dt; p.vy += 420 * dt; p.life -= dt; }
        for (const w of words) { w.y -= 40 * dt; w.life -= dt; }
        parts = parts.filter((p) => p.life > 0);
        words = words.filter((w) => w.life > 0);
        shake = Math.max(0, shake - 30 * dt);
      },
      // 揺らしたい描画の前に呼び、後で g.restore()
      applyShake(g) {
        g.save();
        if (shake > 0) g.translate((Math.random() - 0.5) * shake, (Math.random() - 0.5) * shake);
      },
      draw(g) {
        for (const p of parts) {
          g.globalAlpha = Math.min(1, p.life * 3);
          g.fillStyle = p.color;
          g.fillRect(p.x - 3, p.y - 3, 6, 6);
        }
        for (const w of words) {
          g.globalAlpha = Math.min(1, w.life * 3);
          GF.ui.text(g, w.str, w.x, w.y, 22, w.color);
        }
        g.globalAlpha = 1;
      },
      get count() { return parts.length + words.length; },
    };
  }

  // 残り時間などのカウントダウン
  function createTimer(seconds) {
    let left = seconds;
    return {
      update(dt) { left = Math.max(0, left - dt); if (left < 1e-6) left = 0; },
      get left() { return left; },
      get elapsed() { return seconds - left; },
      get done() { return left === 0; },
    };
  }

  // 上位 n 件の順位表。新しい一覧と、入った順位（圏外は -1）を返す
  function addRanking(list, score, n) {
    const scores = (Array.isArray(list) ? list : []).filter(Number.isFinite);
    let rank = scores.findIndex((s) => score > s);
    if (rank === -1) rank = scores.length;
    scores.splice(rank, 0, score);
    const max = n || 5;
    return { list: scores.slice(0, max), rank: rank < max && score > 0 ? rank : -1 };
  }
  GF.createFx = createFx;
  GF.createTimer = createTimer;
  GF.addRanking = addRanking;
})(globalThis.GF = globalThis.GF || {});
