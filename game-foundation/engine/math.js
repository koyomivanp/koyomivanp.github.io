/* math: 小さい計算と当たり判定。円は {x,y,r}、矩形は {x,y,w,h}（x,y は左上）。 */
(function (GF) {
  const clamp = (v, lo, hi) => (v < lo ? lo : v > hi ? hi : v);
  const lerp = (a, b, t) => a + (b - a) * t;
  const circlesOverlap = (a, b) => {
    const dx = a.x - b.x, dy = a.y - b.y, rr = a.r + b.r;
    return dx * dx + dy * dy <= rr * rr;
  };
  const circleRectOverlap = (c, r) => {
    const dx = c.x - clamp(c.x, r.x, r.x + r.w);
    const dy = c.y - clamp(c.y, r.y, r.y + r.h);
    return dx * dx + dy * dy <= c.r * c.r;
  };
  GF.math = { clamp, lerp, circlesOverlap, circleRectOverlap };
})(globalThis.GF = globalThis.GF || {});
