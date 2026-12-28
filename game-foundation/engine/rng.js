/* rng: シード付き乱数（mulberry32）。同じシードなら同じ並びになる。
   ゲームの進行には必ずこれを使い、見た目だけの乱れ（粒など）は別の乱数にする。 */
(function (GF) {
  function hashSeed(seed) {
    const s = String(seed);
    let h = 2166136261;
    for (let i = 0; i < s.length; i++) {
      h ^= s.charCodeAt(i);
      h = Math.imul(h, 16777619);
    }
    return h >>> 0;
  }
  function createRng(seed) {
    let a = hashSeed(seed);
    function next() {
      a = (a + 0x6d2b79f5) >>> 0;
      let t = a;
      t = Math.imul(t ^ (t >>> 15), t | 1);
      t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    }
    return {
      seed: String(seed),
      next,
      range: (lo, hi) => lo + next() * (hi - lo),
    };
  }
  const randomSeed = () => Math.floor(Math.random() * 1e9).toString(36);
  GF.createRng = createRng;
  GF.randomSeed = randomSeed;
})(globalThis.GF = globalThis.GF || {});
