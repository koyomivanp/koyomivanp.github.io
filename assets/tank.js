// 戦車発進！：押すと敵の戦車が画面の上と横から出てきて、サイトの文字を撃ち壊していく。
// 右クリック（スマホは長押し）で味方を置き、ドラッグで味方どうしを重ねると合体して砲台の形が変わる。
// 敵の弾は文字に当たると止まり、味方の弾は文字をすり抜ける。だから文字の奥に置くと強い。
(() => {
  "use strict";

  const MAX_ALLIES = 7;    // 1回で出せる味方の数（合体しても戻らない）
  const LAST_WAVE = 12;
  const FAIL_RATIO = 0.18; // 重要度で重み付けした文字がこれだけ壊れたら負け
  const CELL = 48;         // 文字の当たり判定に使う格子の大きさ

  const COLOR = {
    ally: "#22d3ee", allyLine: "#0e7490",
    enemy: "#ff2d55", enemyLine: "#9f1239",
    barrel: "#a1a1aa", barrelLine: "#3f3f46",
    allyShot: "#67e8f9", enemyShot: "#ff2d55",
  };

  // 敵の種類。barrels の off は砲身の横のずれ、len と w は体の半径に対する長さと太さ
  const ENEMY = {
    scout: { r: 13, hp: 4, speed: 75, rate: 1.4, range: 300, barrels: [{ off: 0, len: 1.8, w: 0.8 }], shot: { r: 4, speed: 300, dmg: 1, pierce: 1 } },
    twin: { r: 17, hp: 8, speed: 58, rate: 1.6, range: 300, barrels: [{ off: -0.42, len: 1.7, w: 0.62 }, { off: 0.42, len: 1.7, w: 0.62 }], shot: { r: 4, speed: 300, dmg: 1, pierce: 1 } },
    heavy: { r: 25, hp: 20, speed: 36, rate: 2.6, range: 340, barrels: [{ off: 0, len: 1.9, w: 1.05 }], shot: { r: 8, speed: 240, dmg: 3, pierce: 4 } },
    shield: { r: 20, hp: 16, speed: 44, rate: 1.9, range: 320, barrels: [{ off: 0, len: 1.7, w: 0.9 }], shot: { r: 5, speed: 320, dmg: 1.5, pierce: 2 } },
    sniper: { r: 14, hp: 7, speed: 48, rate: 2.3, range: 560, barrels: [{ off: 0, len: 2.6, w: 0.55 }], shot: { r: 4, speed: 720, dmg: 2, pierce: 3 } },
    splitter: { r: 19, hp: 11, speed: 62, rate: 1.5, range: 300, barrels: [{ off: 0, len: 1.6, w: 0.75 }], shot: { r: 4, speed: 330, dmg: 1, pierce: 1 } },
    thief: { r: 13, hp: 6, speed: 112, rate: 2.8, range: 260, barrels: [{ off: 0, len: 1.4, w: 0.6 }], shot: { r: 4, speed: 360, dmg: 1, pierce: 2 } },
    boss: { r: 42, hp: 150, speed: 27, rate: 1.35, range: 430, barrels: [{ off: -0.55, len: 1.8, w: 0.8 }, { off: 0, len: 2.1, w: 1.05 }, { off: 0.55, len: 1.8, w: 0.8 }], shot: { r: 7, speed: 330, dmg: 2.5, pierce: 4 } },
  };

  const ring = (n, len, w, from = 0) => [...Array(n)].map((_, i) => ({ a: from + (i * Math.PI * 2) / n, off: 0, len, w }));

  // 味方の砲台の形。合体した数（tier）で候補が決まり、その中からランダムに1つ。
  // 武器（weapons）ごとに撃つ間隔を持つ。spin のある武器は回りながら全方向に撃つ
  const FORMS = {
    single: { name: "単砲", weapons: [{ barrels: [{ a: 0, off: 0, len: 1.9, w: 0.8 }], rate: 0.6, dmg: 1, speed: 440, range: 340, br: 4.5 }] },
    twin: { name: "並列砲", weapons: [{ barrels: [{ a: 0, off: -0.42, len: 1.8, w: 0.62 }, { a: 0, off: 0.42, len: 1.8, w: 0.62 }], rate: 0.2, dmg: 1, speed: 440, range: 340, br: 4.5, alternate: true }] },
    rapid: { name: "速射砲", weapons: [{ barrels: [{ a: 0, off: 0, len: 1.75, w: 0.85, flare: 1.6 }], rate: 0.12, dmg: 0.55, speed: 460, range: 320, br: 3.8, spread: 0.22 }] },
    trident: { name: "三叉砲", weapons: [{ barrels: [-0.5, 0, 0.5].map((a) => ({ a, off: 0, len: 1.85, w: 0.68 })), rate: 0.5, dmg: 1, speed: 440, range: 340, br: 4.5 }] },
    sniper: { name: "長距離砲", weapons: [{ barrels: [{ a: 0, off: 0, len: 2.7, w: 0.7 }], rate: 1.1, dmg: 4, speed: 760, range: 680, br: 5, pierce: 3 }] },
    cross: { name: "四方砲", weapons: [{ barrels: ring(4, 1.8, 0.68), rate: 0.42, dmg: 1.2, speed: 420, range: 320, br: 5, spin: 1.4 }] },
    shotgun: { name: "散弾砲", weapons: [{ barrels: [{ a: 0, off: 0, len: 1.6, w: 1.0, flare: 1.9 }], rate: 0.95, dmg: 0.9, speed: 470, range: 280, br: 4, pellets: 7, spread: 0.7 }] },
    star: { name: "八方砲", weapons: [{ barrels: ring(8, 1.65, 0.55), rate: 0.42, dmg: 1.2, speed: 420, range: 340, br: 5, spin: 1.1 }] },
    cannon: { name: "巨砲", weapons: [{ barrels: [{ a: 0, off: 0, len: 2.0, w: 1.25 }], rate: 1.7, dmg: 6, speed: 380, range: 520, br: 11, blast: 70 }] },
    fortress: {
      name: "要塞",
      weapons: [
        { barrels: [{ a: 0, off: 0, len: 2.1, w: 0.9 }], rate: 0.5, dmg: 3, speed: 560, range: 560, br: 7, pierce: 2 },
        { barrels: ring(6, 1.45, 0.45, Math.PI / 6), rate: 0.5, dmg: 1, speed: 420, range: 320, br: 4.5, spin: -0.9 },
      ],
    },
  };
  const FORM_BY_TIER = [null, ["single"], ["twin", "rapid"], ["trident", "sniper"], ["cross", "shotgun"], ["cross", "shotgun", "sniper"], ["star", "cannon"], ["star", "cannon"], ["fortress"], ["fortress"], ["fortress"]];

  const allyRadius = (tier) => 13 + 3.4 * (tier - 1);
  const allyHp = (tier) => 8 + 7 * tier;
  const allyPower = (tier) => 1 + 0.18 * (tier - 1);

  let G = null; // 遊んでいる間の状態

  document.querySelectorAll("[data-tank-start]").forEach((b) => {
    b.dataset.label = b.textContent;
    b.addEventListener("click", (e) => {
      e.preventDefault();
      G ? stop() : start();
    });
  });

  // ---- 開始と終了 ----

  function start() {
    document.body.classList.add("tank-on");
    const { chars, restore } = splitText(document.querySelector(".wrap"));
    const canvas = document.createElement("canvas");
    canvas.className = "tank-canvas tank-ui";
    const hud = makeHud();
    document.body.append(canvas, hud.root, hud.banner);
    G = {
      chars, restore, canvas, ctx: canvas.getContext("2d"), hud,
      enemies: [], allies: [], bullets: [], fx: [],
      wave: 0, queue: [], spawnT: 0, waveT: 2.2, used: 0, kills: 0, broken: 0, total: 0, placeT: 0, repairAt: 5, shieldT: 0,
      over: null, last: performance.now(), measureT: 2, hudT: 0, drag: null, press: null, touchAt: 0,
    };
    measure();
    G.total = G.chars.filter((c) => !c.skip).reduce((sum, c) => sum + c.weight, 0) || 1;
    resize();
    bind();
    setButtons("撤退");
    banner("活字防衛線", "重要な文字ほど狙われる。右クリックで味方を置こう（スマホは長押し）");
    updateHud();
    G.raf = requestAnimationFrame(loop);
  }

  function stop() {
    if (!G) return;
    cancelAnimationFrame(G.raf);
    clearTimeout(G.bannerTimer);
    unbind();
    G.restore.forEach(([wrapper, node]) => wrapper.replaceWith(node));
    G.canvas.remove();
    G.hud.root.remove();
    G.hud.banner.remove();
    document.body.classList.remove("tank-on");
    G = null;
    setButtons(null);
  }

  function setButtons(label) {
    document.querySelectorAll("[data-tank-start]").forEach((b) => {
      b.textContent = label || b.dataset.label;
      b.classList.toggle("is-on", !!label);
    });
  }

  function finish(win) {
    G.over = win ? "win" : "lose";
    const pct = ((G.broken / G.total) * 100).toFixed(1);
    banner(
      win ? "防衛成功！" : "サイト陥落…",
      win ? `WAVE ${LAST_WAVE} まで守りきった　撃破 ${G.kills}・文字の被害 ${pct}%` : `WAVE ${G.wave} で文字の ${Math.round(FAIL_RATIO * 100)}% が壊された　撃破 ${G.kills}`,
      true
    );
  }

  // ---- 文字を1文字ずつ分ける ----

  function splitText(root) {
    const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT, {
      acceptNode(n) {
        if (!n.nodeValue.trim()) return NodeFilter.FILTER_REJECT;
        const p = n.parentElement;
        if (!p || p.closest("script, style, noscript, nav, .tank-ui, [data-tank-start]")) return NodeFilter.FILTER_REJECT;
        return NodeFilter.FILTER_ACCEPT;
      },
    });
    const nodes = [];
    while (walker.nextNode()) nodes.push(walker.currentNode);

    const chars = [];
    const restore = [];
    for (const node of nodes) {
      const parent = node.parentElement;
      const important = parent && parent.closest("h1, h2, h3, .logo, .tag, .btn, .skills-label");
      const weight = important ? 4 : /[！？。]/.test(node.nodeValue) ? 2 : 1;
      const wrapper = document.createElement("span");
      wrapper.className = "tank-text";
      let space = "";
      for (const ch of Array.from(node.nodeValue)) {
        if (/\s/.test(ch)) {
          space += ch;
          continue;
        }
        if (space) {
          wrapper.append(space);
          space = "";
        }
        const el = document.createElement("span");
        el.className = "tank-ch";
        el.textContent = ch;
        wrapper.append(el);
        chars.push({ el, ch, alive: true, skip: false, x: 0, y: 0, w: 0, h: 0, weight, important: !!important });
      }
      if (space) wrapper.append(space);
      node.replaceWith(wrapper);
      restore.push([wrapper, node]);
    }
    return { chars, restore };
  }

  // 文字の位置を測り直して、格子に入れる
  function measure() {
    const sx = scrollX, sy = scrollY;
    G.grid = new Map();
    for (const c of G.chars) {
      const r = c.el.getBoundingClientRect();
      c.x = r.left + sx;
      c.y = r.top + sy;
      c.w = r.width;
      c.h = r.height;
      c.skip = !c.w || !c.h;
      if (c.skip || !c.alive) continue;
      const x0 = Math.floor(c.x / CELL), x1 = Math.floor((c.x + c.w) / CELL);
      const y0 = Math.floor(c.y / CELL), y1 = Math.floor((c.y + c.h) / CELL);
      for (let gy = y0; gy <= y1; gy++) {
        for (let gx = x0; gx <= x1; gx++) {
          const key = gy * 1000 + gx;
          let list = G.grid.get(key);
          if (!list) G.grid.set(key, (list = []));
          list.push(c);
        }
      }
    }
  }

  function charAt(x, y, r) {
    const list = G.grid.get(Math.floor(y / CELL) * 1000 + Math.floor(x / CELL));
    if (!list) return null;
    for (const c of list) {
      if (c.alive && x + r > c.x && x - r < c.x + c.w && y + r > c.y + c.h * 0.15 && y - r < c.y + c.h * 0.85) return c;
    }
    return null;
  }

  function punctuationEffect(c) {
    const x = c.x + c.w / 2, y = c.y + c.h / 2;
    if (c.ch === "！" || c.ch === "!") {
      label(x, y - 24, "！爆発", "#ffd166");
      explode(x, y, 92, 7);
    } else if (c.ch === "？" || c.ch === "?") {
      label(x, y - 24, "？混乱", "#a5f3fc");
      for (const e of G.enemies) {
        if (Math.hypot(e.x - x, e.y - y) < 190) { e.strafe *= -1; e.fireT += 1.2; e.retarget = 0; }
      }
    } else if (c.ch === "。") {
      label(x, y - 24, "。結界", "#c4b5fd");
      G.shieldT = Math.max(G.shieldT, 4);
    }
  }

  function breakChar(c, vx, vy) {
    c.alive = false;
    const cs = getComputedStyle(c.el);
    const fill = cs.webkitTextFillColor && cs.webkitTextFillColor !== cs.color ? cs.webkitTextFillColor : cs.color;
    c.el.style.visibility = "hidden";
    G.broken += c.weight;
    punctuationEffect(c);
    const sp = Math.hypot(vx, vy) || 1;
    G.fx.push({
      kind: "ch", ch: c.ch, x: c.x + c.w / 2, y: c.y + c.h / 2,
      vx: (vx / sp) * 120 + (Math.random() - 0.5) * 160, vy: (vy / sp) * 120 - 120 - Math.random() * 120,
      rot: 0, vr: (Math.random() - 0.5) * 12, life: 1.3, max: 1.3,
      font: `${cs.fontStyle} ${cs.fontWeight} ${cs.fontSize} ${cs.fontFamily}`, color: fill,
    });
    sparks(c.x + c.w / 2, c.y + c.h / 2, 4, "#ffd166");
  }

  // ---- 入力 ----

  function bind() {
    G.on = [
      [window, "resize", resize],
      [window, "contextmenu", onContext],
      [window, "mousedown", onMouseDown],
      [window, "mousemove", onMouseMove],
      [window, "mouseup", onMouseUp],
      [window, "click", onClickCapture, true],
      [window, "touchstart", onTouchStart, { passive: false }],
      [window, "touchmove", onTouchMove, { passive: false }],
      [window, "touchend", onTouchEnd, { passive: false }],
      [window, "touchcancel", onTouchEnd, { passive: false }],
      [window, "keydown", onKey],
    ];
    G.on.forEach(([t, ev, fn, opt]) => t.addEventListener(ev, fn, opt));
  }

  function unbind() {
    G.on.forEach(([t, ev, fn, opt]) => t.removeEventListener(ev, fn, opt));
  }

  const isUi = (e) => e.target instanceof Element && e.target.closest(".tank-hud, .tank-banner, [data-tank-start]");

  function onContext(e) {
    if (isUi(e)) return;
    e.preventDefault();
    // スマホの長押しは自前で処理しているので、あとから来る contextmenu は無視する
    if (performance.now() - G.touchAt < 1200) return;
    spawnAlly(e.pageX, e.pageY);
  }

  function onMouseDown(e) {
    if (e.button !== 0 || isUi(e)) return;
    const a = allyAt(e.pageX, e.pageY);
    if (!a) return;
    e.preventDefault();
    G.drag = { a, dx: a.x - e.pageX, dy: a.y - e.pageY, moved: false };
  }

  function onMouseMove(e) {
    if (!G.drag) return;
    G.drag.a.x = e.pageX + G.drag.dx;
    G.drag.a.y = e.pageY + G.drag.dy;
    G.drag.moved = true;
  }

  function onMouseUp() {
    if (!G.drag) return;
    dropAlly(G.drag.a);
    G.blockClick = true;
    G.drag = null;
  }

  // 味方をドラッグしたあとの click で、下のリンクが開かないように
  function onClickCapture(e) {
    if (G.blockClick) {
      e.preventDefault();
      e.stopPropagation();
      G.blockClick = false;
    }
  }

  function onTouchStart(e) {
    if (e.touches.length !== 1 || isUi(e)) return;
    const t = e.touches[0];
    G.touchAt = performance.now();
    const a = allyAt(t.pageX, t.pageY);
    if (a) {
      e.preventDefault();
      G.drag = { a, dx: a.x - t.pageX, dy: a.y - t.pageY, moved: false };
      return;
    }
    const press = { x: t.pageX, y: t.pageY, cx: t.clientX, cy: t.clientY, fired: false };
    press.timer = setTimeout(() => {
      press.fired = true;
      if (navigator.vibrate) navigator.vibrate(15);
      spawnAlly(press.x, press.y);
    }, 480);
    G.press = press;
  }

  function onTouchMove(e) {
    const t = e.touches[0];
    if (G.drag) {
      e.preventDefault();
      const k = Math.max(0.22, 1 - G.drag.a.tier * 0.09);
      G.drag.a.x += (t.pageX + G.drag.dx - G.drag.a.x) * k;
      G.drag.a.y += (t.pageY + G.drag.dy - G.drag.a.y) * k;
      G.drag.moved = true;
      return;
    }
    if (G.press && Math.hypot(t.clientX - G.press.cx, t.clientY - G.press.cy) > 10) {
      clearTimeout(G.press.timer);
      G.press = null;
    }
  }

  function onTouchEnd(e) {
    G.touchAt = performance.now();
    if (G.drag) {
      e.preventDefault();
      dropAlly(G.drag.a);
      G.drag = null;
      return;
    }
    if (G.press) {
      clearTimeout(G.press.timer);
      if (G.press.fired) e.preventDefault();
      G.press = null;
    }
  }

  function onKey(e) {
    if (e.key === "Escape") stop();
  }

  function resize() {
    G.dpr = Math.min(devicePixelRatio || 1, 2);
    G.canvas.width = Math.round(innerWidth * G.dpr);
    G.canvas.height = Math.round(innerHeight * G.dpr);
    measure();
  }

  // ---- 味方 ----

  function makeAlly(x, y, tier, form) {
    const a = { x, y, tier, form, hp: 0, maxhp: 0, r: 0, aim: -Math.PI / 2, spin: 0, alt: 0, hit: 0, t: [], born: 0 };
    shape(a);
    a.hp = a.maxhp;
    return a;
  }

  function shape(a) {
    a.r = allyRadius(a.tier);
    a.maxhp = allyHp(a.tier);
    a.t = FORMS[a.form].weapons.map(() => 0.3);
  }

  function spawnAlly(x, y) {
    if (!G || G.over) return;
    if (G.used >= MAX_ALLIES) {
      label(x, y - 30, "もう出せない！", "#ff8fa3");
      return;
    }
    if (G.placeT > 0) {
      label(x, y - 30, "配置準備中…", "#fbbf24");
      return;
    }
    G.placeT = 0.85;
    G.used++;
    const a = makeAlly(x, y, 1, "single");
    G.allies.push(a);
    G.fx.push({ kind: "ring", x, y, r: 0, R: 34, life: 0.35, max: 0.35, color: COLOR.ally });
    const other = allyNear(a);
    if (other) merge(other, a);
    updateHud();
  }

  function allyAt(x, y) {
    for (let i = G.allies.length - 1; i >= 0; i--) {
      const a = G.allies[i];
      if (Math.hypot(a.x - x, a.y - y) < a.r + 6) return a;
    }
    return null;
  }

  function allyNear(a) {
    let best = null, bestD = Infinity;
    for (const b of G.allies) {
      if (b === a) continue;
      const d = Math.hypot(a.x - b.x, a.y - b.y);
      if (d < a.r + b.r * 0.8 && d < bestD) {
        best = b;
        bestD = d;
      }
    }
    return best;
  }

  function dropAlly(a) {
    const other = allyNear(a);
    if (other) merge(other, a);
  }

  // b を a に合体させる。数は戻らない
  function merge(a, b) {
    const tier = Math.min(10, a.tier + b.tier);
    const options = FORM_BY_TIER[tier];
    const fresh = options.filter((f) => f !== a.form && f !== b.form);
    const pool = fresh.length ? fresh : options;
    a.form = pool[(Math.random() * pool.length) | 0];
    a.tier = tier;
    const hp = a.hp + b.hp;
    shape(a);
    a.hp = Math.min(a.maxhp, hp + 4);
    G.allies = G.allies.filter((x) => x !== b);
    G.fx.push({ kind: "ring", x: a.x, y: a.y, r: a.r, R: a.r + 40, life: 0.45, max: 0.45, color: "#fff" });
    sparks(a.x, a.y, 14, COLOR.ally);
    label(a.x, a.y - a.r - 18, `合体！ ${FORMS[a.form].name}`, "#a5f3fc");
  }

  function updateAlly(a, dt) {
    a.hit = Math.max(0, a.hit - dt);
    a.born = Math.min(1, a.born + dt * 4);
    if (G.drag && G.drag.a === a) return;
    const form = FORMS[a.form];
    const reach = Math.max(...form.weapons.map((w) => w.range));
    const target = nearestEnemy(a.x, a.y, reach);
    form.weapons.forEach((w, i) => {
      if (w.spin) a.spin += w.spin * dt;
      else if (target) a.aim = turn(a.aim, Math.atan2(target.y - a.y, target.x - a.x), 7 * dt);
      a.t[i] -= dt;
      if (a.t[i] > 0 || !target || Math.hypot(target.x - a.x, target.y - a.y) > w.range + target.r) return;
      a.t[i] = w.rate;
      fireAlly(a, w);
    });
  }

  function fireAlly(a, w) {
    const base = w.spin ? a.spin : a.aim;
    const power = allyPower(a.tier);
    let barrels = w.barrels;
    if (w.alternate) {
      a.alt = (a.alt + 1) % barrels.length;
      barrels = [barrels[a.alt]];
    }
    for (const b of barrels) {
      const ang = base + b.a;
      const ox = a.x + Math.cos(ang) * b.len * a.r * 0.9 - Math.sin(ang) * b.off * a.r;
      const oy = a.y + Math.sin(ang) * b.len * a.r * 0.9 + Math.cos(ang) * b.off * a.r;
      const n = w.pellets || 1;
      for (let k = 0; k < n; k++) {
        const s = (Math.random() - 0.5) * (w.spread || 0);
        const sp = w.speed * (w.pellets ? 0.85 + Math.random() * 0.3 : 1);
        G.bullets.push({
          team: "ally", x: ox, y: oy, vx: Math.cos(ang + s) * sp, vy: Math.sin(ang + s) * sp,
          r: w.br * (1 + 0.05 * (a.tier - 1)), dmg: w.dmg * power, pierce: w.pierce || 1, blast: w.blast || 0,
          life: w.range / w.speed, hits: null,
        });
      }
    }
  }

  function nearestEnemy(x, y, range) {
    let best = null, bestD = range;
    for (const e of G.enemies) {
      const d = Math.hypot(e.x - x, e.y - y) - e.r;
      if (d < bestD) {
        best = e;
        bestD = d;
      }
    }
    return best;
  }

  // ---- 敵 ----

  function makeWave(n) {
    if (n === LAST_WAVE) return ["boss", "shield", "sniper", "thief", "splitter", "twin", "thief", "shield"];
    const count = Math.min(4 + n * 2, 26);
    const list = [];
    for (let i = 0; i < count; i++) {
      const r = Math.random();
      if (n >= 6 && r < 0.10) list.push("thief");
      else if (n >= 5 && r < 0.20) list.push("splitter");
      else if (n >= 4 && r < 0.30) list.push("sniper");
      else if (n >= 3 && r < 0.42) list.push("shield");
      else if (n >= 3 && r < 0.55) list.push("heavy");
      else if (n >= 2 && r < 0.78) list.push("twin");
      else list.push("scout");
    }
    return list;
  }

  function spawnEnemy(type) {
    const T = ENEMY[type];
    const sides = G.wave >= 4 ? ["top", "left", "right", "bottom"] : ["top", "left", "right"];
    const side = sides[(Math.random() * sides.length) | 0];
    const vw = innerWidth, vh = innerHeight;
    let x, y;
    if (side === "top" || side === "bottom") {
      x = scrollX + 40 + Math.random() * (vw - 80);
      y = side === "top" ? scrollY - T.r * 2 : scrollY + vh + T.r * 2;
    } else {
      x = side === "left" ? scrollX - T.r * 2 : scrollX + vw + T.r * 2;
      y = scrollY + 90 + Math.random() * Math.max(40, vh - 200);
    }
    const hp = T.hp * (1 + 0.11 * (G.wave - 1));
    G.enemies.push({
      type, x, y, r: T.r, hp, maxhp: hp, angle: Math.PI / 2, hit: 0,
      fireT: 1 + Math.random(), retarget: 0, target: null,
      stand: type === "sniper" ? 330 + Math.random() * 90 : type === "thief" ? 55 + Math.random() * 45 : 140 + Math.random() * 110, strafe: Math.random() < 0.5 ? -1 : 1, speedScale: 1 + 0.025 * (G.wave - 1),
    });
  }

  function targetPos(t) {
    if (!t) return null;
    if (t.kind === "char") return t.c.alive ? { x: t.c.x + t.c.w / 2, y: t.c.y + t.c.h / 2 } : null;
    return G.allies.includes(t.a) ? { x: t.a.x, y: t.a.y } : null;
  }

  function chooseTarget(e) {
    const T = ENEMY[e.type];
    const near = G.allies.filter((a) => Math.hypot(a.x - e.x, a.y - e.y) < T.range * 1.1);
    if (near.length && Math.random() < 0.5) {
      e.target = { kind: "ally", a: near[(Math.random() * near.length) | 0] };
      return;
    }
    // 画面に見えている文字から、近いものを選ぶ
    const top = scrollY + 70, bottom = scrollY + innerHeight, left = scrollX, right = scrollX + innerWidth;
    const seen = [];
    for (const c of G.chars) {
      if (!c.alive || c.skip) continue;
      const cx = c.x + c.w / 2, cy = c.y + c.h / 2;
      if (cy > top && cy < bottom && cx > left && cx < right) seen.push(c);
    }
    let pool = seen;
    if (!pool.length) pool = G.chars.filter((c) => c.alive && !c.skip);
    if (!pool.length) {
      e.target = null;
      return;
    }
    let best = null, bestScore = Infinity;
    for (let i = 0; i < 14; i++) {
      const c = pool[(Math.random() * pool.length) | 0];
      const d = Math.hypot(c.x - e.x, c.y - e.y);
      const score = d / (c.weight * (e.type === "boss" || e.type === "thief" ? 2.2 : 1));
      if (score < bestScore) {
        best = c;
        bestScore = score;
      }
    }
    e.target = { kind: "char", c: best };
  }

  function updateEnemy(e, dt) {
    const T = ENEMY[e.type];
    e.hit = Math.max(0, e.hit - dt);
    e.retarget -= dt;
    if (e.retarget <= 0 || !targetPos(e.target)) {
      chooseTarget(e);
      e.retarget = 2.5 + Math.random() * 2;
    }
    const tp = targetPos(e.target);
    if (!tp) return;
    const dx = tp.x - e.x, dy = tp.y - e.y, d = Math.hypot(dx, dy) || 1;
    e.angle = turn(e.angle, Math.atan2(dy, dx), 4 * dt);
    let mx = 0, my = 0;
    if (d > e.stand) {
      mx = dx / d;
      my = dy / d;
    } else if (d < e.stand * 0.6) {
      mx = (-dx / d) * 0.6;
      my = (-dy / d) * 0.6;
    }
    const flank = e.type === "thief" ? 0.15 : 0.48;
    mx += (-dy / d) * e.strafe * flank;
    my += (dx / d) * e.strafe * flank;
    e.x += mx * T.speed * e.speedScale * dt;
    e.y += my * T.speed * e.speedScale * dt;
    if (Math.random() < dt * 0.15) e.strafe *= -1;

    e.fireT -= dt;
    if (G.over || e.fireT > 0 || d > T.range) return;
    e.fireT = T.rate * (0.85 + Math.random() * 0.3);
    for (const b of T.barrels) {
      const ang = e.angle + (Math.random() - 0.5) * 0.08;
      const ox = e.x + Math.cos(e.angle) * b.len * e.r * 0.9 - Math.sin(e.angle) * b.off * e.r;
      const oy = e.y + Math.sin(e.angle) * b.len * e.r * 0.9 + Math.cos(e.angle) * b.off * e.r;
      const s = T.shot;
      G.bullets.push({
        team: "enemy", x: ox, y: oy, vx: Math.cos(ang) * s.speed, vy: Math.sin(ang) * s.speed,
        r: s.r, dmg: s.dmg, pierce: s.pierce, blast: 0, life: (T.range * 1.4) / s.speed,
      });
    }
  }

  // 敵どうしが重ならないように押し合う
  function separate() {
    const list = G.enemies;
    for (let i = 0; i < list.length; i++) {
      for (let j = i + 1; j < list.length; j++) {
        const a = list[i], b = list[j];
        const dx = b.x - a.x, dy = b.y - a.y, d = Math.hypot(dx, dy) || 0.01, min = a.r + b.r + 4;
        if (d >= min) continue;
        const push = (min - d) / 2;
        a.x -= (dx / d) * push;
        a.y -= (dy / d) * push;
        b.x += (dx / d) * push;
        b.y += (dy / d) * push;
      }
    }
  }

  // ---- 弾 ----

  function updateBullet(b, dt) {
    b.x += b.vx * dt;
    b.y += b.vy * dt;
    b.life -= dt;
    if (b.life <= 0) return false;

    if (b.team === "enemy") {
      for (const a of G.allies) {
        if (Math.hypot(a.x - b.x, a.y - b.y) < a.r + b.r) {
          a.hp -= b.dmg;
          a.hit = 0.12;
          sparks(b.x, b.y, 4, COLOR.enemyShot);
          if (a.hp <= 0) killAlly(a);
          return false;
        }
      }
      const c = charAt(b.x, b.y, b.r);
      if (c) {
        if (G.shieldT > 0) {
          sparks(b.x, b.y, 5, "#c4b5fd");
          return false;
        }
        breakChar(c, b.vx, b.vy);
        if (--b.pierce <= 0) return false;
      }
      return true;
    }

    // 味方の弾は文字をすり抜けて、敵にだけ当たる
    for (const e of G.enemies) {
      if (b.hits && b.hits.includes(e)) continue;
      if (Math.hypot(e.x - b.x, e.y - b.y) >= e.r + b.r) continue;
      if (b.blast) {
        explode(b.x, b.y, b.blast, b.dmg);
        return false;
      }
      let dmg = b.dmg;
      if (e.type === "shield" || e.type === "boss") {
        const incoming = Math.atan2(-b.vy, -b.vx);
        let diff = Math.abs(((incoming - e.angle + Math.PI) % (Math.PI * 2)) - Math.PI);
        if (diff < 0.85) { dmg *= e.type === "boss" ? 0.45 : 0.25; label(e.x, e.y - e.r - 12, "盾！", "#fda4af"); }
      }
      e.hp -= dmg;
      e.hit = 0.1;
      sparks(b.x, b.y, 3, COLOR.allyShot);
      (b.hits ||= []).push(e);
      if (--b.pierce <= 0) return false;
    }
    return true;
  }

  function explode(x, y, radius, dmg) {
    G.fx.push({ kind: "ring", x, y, r: 6, R: radius, life: 0.4, max: 0.4, color: COLOR.allyShot });
    sparks(x, y, 18, "#e0f2fe");
    for (const e of G.enemies) {
      const d = Math.hypot(e.x - x, e.y - y);
      if (d < radius + e.r) {
        e.hp -= dmg * (d < e.r + 10 ? 1 : 0.6);
        e.hit = 0.12;
      }
    }
  }

  function repairText(n) {
    const broken = G.chars.filter((c) => !c.alive && !c.skip);
    for (let i = 0; i < Math.min(n, broken.length); i++) {
      const c = broken[(Math.random() * broken.length) | 0];
      if (!c.alive) {
        c.alive = true;
        c.el.style.visibility = "";
        G.broken = Math.max(0, G.broken - c.weight);
        label(c.x, c.y - 18, "修復", "#4ade80");
      }
    }
    if (broken.length) measure();
  }

  function killEnemy(e) {
    G.kills++;
    if (e.type === "splitter") {
      for (let i = 0; i < 2; i++) {
        spawnEnemy("scout");
        const child = G.enemies[G.enemies.length - 1];
        child.x = e.x + (i ? 24 : -24); child.y = e.y + (i ? 12 : -12); child.hp = child.maxhp *= 0.7;
      }
      label(e.x, e.y - e.r - 14, "分裂！", "#fda4af");
    }
    if (G.kills >= G.repairAt) {
      G.repairAt += 6;
      repairText(4);
      label(e.x, e.y - e.r - 30, "文章修復 +4", "#4ade80");
    }
    G.fx.push({ kind: "ring", x: e.x, y: e.y, r: e.r, R: e.r * 2.6, life: 0.5, max: 0.5, color: COLOR.enemy });
    sparks(e.x, e.y, 16, "#ffb020");
  }

  function killAlly(a) {
    G.allies = G.allies.filter((x) => x !== a);
    if (G.drag && G.drag.a === a) G.drag = null;
    G.fx.push({ kind: "ring", x: a.x, y: a.y, r: a.r, R: a.r * 2.4, life: 0.5, max: 0.5, color: COLOR.ally });
    sparks(a.x, a.y, 16, COLOR.ally);
    label(a.x, a.y - a.r - 14, "やられた…", "#94a3b8");
    updateHud();
  }

  // ---- 演出 ----

  function sparks(x, y, n, color) {
    for (let i = 0; i < n; i++) {
      const a = Math.random() * Math.PI * 2, s = 60 + Math.random() * 180;
      G.fx.push({ kind: "spark", x, y, vx: Math.cos(a) * s, vy: Math.sin(a) * s, life: 0.35 + Math.random() * 0.25, max: 0.6, color });
    }
  }

  function label(x, y, text, color) {
    G.fx.push({ kind: "label", x, y, text, color, life: 1.4, max: 1.4 });
  }

  function updateFx(f, dt) {
    f.life -= dt;
    if (f.kind === "ch") {
      f.vy += 700 * dt;
      f.x += f.vx * dt;
      f.y += f.vy * dt;
      f.rot += f.vr * dt;
    } else if (f.kind === "spark") {
      f.x += f.vx * dt;
      f.y += f.vy * dt;
      f.vx *= 0.92;
      f.vy *= 0.92;
    } else if (f.kind === "ring") {
      f.r += (f.R - f.r) * Math.min(1, dt * 10);
    } else if (f.kind === "label") {
      f.y -= 26 * dt;
    }
    return f.life > 0;
  }

  // ---- 画面の帯とお知らせ ----

  function makeHud() {
    const root = document.createElement("div");
    root.className = "tank-hud tank-ui";
    root.innerHTML = `
      <div class="tank-stats">
        <b data-k="wave"></b><span data-k="kills"></span><span data-k="dmg"></span><span data-k="allies"></span>
        <button type="button" class="tank-quit">撤退</button>
      </div>
      <div class="tank-hint">右クリックで味方を置く（スマホは長押し）・重要な文字ほど狙われる・！は爆発、？は混乱、 。は結界・撃破で文章修復</div>`;
    root.querySelector(".tank-quit").addEventListener("click", stop);
    const bannerEl = document.createElement("div");
    bannerEl.className = "tank-banner tank-ui";
    const pick = (k) => root.querySelector(`[data-k="${k}"]`);
    return { root, banner: bannerEl, wave: pick("wave"), kills: pick("kills"), dmg: pick("dmg"), allies: pick("allies") };
  }

  function updateHud() {
    const h = G.hud;
    h.wave.textContent = `WAVE ${G.wave}/${LAST_WAVE}`;
    h.kills.textContent = `撃破 ${G.kills}`;
    h.dmg.textContent = `被害 ${((G.broken / G.total) * 100).toFixed(1)}%`;
    h.dmg.classList.toggle("danger", G.broken / G.total > FAIL_RATIO * 0.7);
    h.allies.textContent = `味方 あと${MAX_ALLIES - G.used}体${G.placeT > 0 ? "・配置準備中" : ""}${G.shieldT > 0 ? "・結界中" : ""}`;
  }

  function banner(big, sub, final) {
    const el = G.hud.banner;
    clearTimeout(G.bannerTimer);
    el.innerHTML = "";
    const b = document.createElement("div");
    b.className = "big";
    b.textContent = big;
    const s = document.createElement("div");
    s.className = "sub";
    s.textContent = sub;
    el.append(b, s);
    if (final) {
      const row = document.createElement("div");
      row.className = "actions";
      const again = document.createElement("button");
      again.type = "button";
      again.className = "btn btn-primary";
      again.textContent = "もう一度";
      again.addEventListener("click", () => {
        stop();
        start();
      });
      const back = document.createElement("button");
      back.type = "button";
      back.className = "btn btn-ghost";
      back.textContent = "元に戻す";
      back.addEventListener("click", stop);
      row.append(again, back);
      el.append(row);
    }
    el.classList.add("show");
    if (!final) G.bannerTimer = setTimeout(() => el.classList.remove("show"), 2200);
  }

  // ---- ループ ----

  function loop(now) {
    if (!G) return;
    const dt = Math.min(0.05, (now - G.last) / 1000);
    G.last = now;

    G.measureT -= dt;
    if (G.measureT <= 0) {
      measure(); // 画像の読み込みなどで文字の位置が変わることがあるので、ときどき測り直す
      G.measureT = 2;
    }

    G.placeT = Math.max(0, G.placeT - dt);
    G.shieldT = Math.max(0, G.shieldT - dt);
    if (!G.over) waves(dt);
    G.allies.forEach((a) => updateAlly(a, dt));
    G.enemies.forEach((e) => updateEnemy(e, dt));
    separate();
    G.bullets = G.bullets.filter((b) => updateBullet(b, dt));
    G.enemies = G.enemies.filter((e) => {
      if (e.hp > 0) return true;
      killEnemy(e);
      return false;
    });
    G.fx = G.fx.filter((f) => updateFx(f, dt));

    if (!G.over && G.broken / G.total >= FAIL_RATIO) finish(false);

    G.hudT -= dt;
    if (G.hudT <= 0) {
      updateHud();
      G.hudT = 0.2;
    }
    draw();
    G.raf = requestAnimationFrame(loop);
  }

  function waves(dt) {
    if (G.queue.length) {
      G.spawnT -= dt;
      if (G.spawnT <= 0) {
        spawnEnemy(G.queue.shift());
        G.spawnT = Math.max(0.32, 0.72 - G.wave * 0.035);
      }
      return;
    }
    if (G.enemies.length) return;
    if (G.wave >= LAST_WAVE) {
      finish(true);
      return;
    }
    G.waveT -= dt;
    if (G.waveT > 0) return;
    G.wave++;
    G.queue = makeWave(G.wave);
    G.waveT = 3;
    if (G.wave > 1) banner(`WAVE ${G.wave}`, G.wave === LAST_WAVE ? "最後の波！" : `敵 ${G.queue.length} 台`);
    updateHud();
  }

  // ---- 描画 ----

  function draw() {
    const { ctx, canvas, dpr } = G;
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    const sx = scrollX, sy = scrollY;
    ctx.setTransform(dpr, 0, 0, dpr, -sx * dpr, -sy * dpr);
    const vis = (x, y, r) => x + r > sx - 60 && x - r < sx + innerWidth + 60 && y + r > sy - 60 && y - r < sy + innerHeight + 60;

    for (const b of G.bullets) {
      if (!vis(b.x, b.y, b.r)) continue;
      circle(ctx, b.x, b.y, b.r, b.team === "ally" ? COLOR.allyShot : COLOR.enemyShot, b.team === "ally" ? COLOR.allyLine : COLOR.enemyLine, 2);
    }

    // 合体できる相手に印をつける
    if (G.drag) {
      const other = allyNear(G.drag.a);
      if (other) {
        ctx.save();
        ctx.setLineDash([6, 5]);
        ctx.strokeStyle = "#fff";
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.arc(other.x, other.y, other.r + 10, 0, Math.PI * 2);
        ctx.stroke();
        ctx.restore();
      }
    }

    for (const a of G.allies) {
      if (!vis(a.x, a.y, a.r * 3)) continue;
      const form = FORMS[a.form];
      const scale = 0.6 + 0.4 * a.born;
      ctx.save();
      ctx.globalAlpha = 0.92;
      for (const w of form.weapons) {
        for (const b of w.barrels) barrel(ctx, a.x, a.y, (w.spin ? a.spin : a.aim) + b.a, b, a.r * scale);
      }
      circle(ctx, a.x, a.y, a.r * scale, a.hit > 0 ? "#fff" : COLOR.ally, COLOR.allyLine, 3);
      if (a.tier > 1) {
        ctx.fillStyle = "#083344";
        ctx.font = `700 ${Math.round(a.r * 0.75)}px "Bebas Neue", sans-serif`;
        ctx.textAlign = "center";
        ctx.textBaseline = "middle";
        ctx.fillText(String(a.tier), a.x, a.y + 1);
      }
      ctx.restore();
      hpBar(ctx, a.x, a.y + a.r + 8, a.r, a.hp / a.maxhp, "#4ade80");
    }

    for (const e of G.enemies) {
      if (!vis(e.x, e.y, e.r * 3)) continue;
      for (const b of ENEMY[e.type].barrels) barrel(ctx, e.x, e.y, e.angle, { a: 0, ...b }, e.r);
      const enemyColor = { shield: "#fb7185", sniper: "#c084fc", splitter: "#fb923c", thief: "#facc15", boss: "#ef4444" }[e.type] || COLOR.enemy;
      circle(ctx, e.x, e.y, e.r, e.hit > 0 ? "#fff" : enemyColor, COLOR.enemyLine, 3);
      if (e.type === "shield" || e.type === "boss") {
        ctx.save(); ctx.strokeStyle = "#fff"; ctx.lineWidth = 4; ctx.beginPath();
        ctx.arc(e.x, e.y, e.r + 5, e.angle - 0.85, e.angle + 0.85); ctx.stroke(); ctx.restore();
      }
      hpBar(ctx, e.x, e.y + e.r + 8, e.r, e.hp / e.maxhp, "#ff8fa3");
    }

    for (const f of G.fx) {
      if (!vis(f.x, f.y, f.R || 40)) continue;
      const t = Math.max(0, f.life / f.max);
      ctx.save();
      ctx.globalAlpha = t;
      if (f.kind === "ch") {
        ctx.translate(f.x, f.y);
        ctx.rotate(f.rot);
        ctx.font = f.font;
        ctx.fillStyle = f.color;
        ctx.textAlign = "center";
        ctx.textBaseline = "middle";
        ctx.fillText(f.ch, 0, 0);
      } else if (f.kind === "spark") {
        ctx.fillStyle = f.color;
        ctx.fillRect(f.x - 1.5, f.y - 1.5, 3, 3);
      } else if (f.kind === "ring") {
        ctx.strokeStyle = f.color;
        ctx.lineWidth = 3;
        ctx.beginPath();
        ctx.arc(f.x, f.y, f.r, 0, Math.PI * 2);
        ctx.stroke();
      } else if (f.kind === "label") {
        ctx.font = `900 15px "Noto Sans JP", sans-serif`;
        ctx.textAlign = "center";
        ctx.lineWidth = 4;
        ctx.strokeStyle = "#000";
        ctx.strokeText(f.text, f.x, f.y);
        ctx.fillStyle = f.color;
        ctx.fillText(f.text, f.x, f.y);
      }
      ctx.restore();
    }
  }

  function circle(ctx, x, y, r, fill, line, lw) {
    ctx.beginPath();
    ctx.arc(x, y, r, 0, Math.PI * 2);
    ctx.fillStyle = fill;
    ctx.fill();
    ctx.lineWidth = lw;
    ctx.strokeStyle = line;
    ctx.stroke();
  }

  function barrel(ctx, x, y, ang, b, r) {
    const len = b.len * r, half = (b.w * r) / 2, off = b.off * r, flare = b.flare || 1;
    ctx.save();
    ctx.translate(x, y);
    ctx.rotate(ang);
    ctx.beginPath();
    ctx.moveTo(0, off - half);
    ctx.lineTo(len, off - half * flare);
    ctx.lineTo(len, off + half * flare);
    ctx.lineTo(0, off + half);
    ctx.closePath();
    ctx.fillStyle = COLOR.barrel;
    ctx.fill();
    ctx.lineWidth = 2.5;
    ctx.strokeStyle = COLOR.barrelLine;
    ctx.stroke();
    ctx.restore();
  }

  function hpBar(ctx, x, y, r, ratio, color) {
    if (ratio >= 1) return;
    const w = Math.max(24, r * 2);
    ctx.fillStyle = "rgba(0,0,0,0.7)";
    ctx.fillRect(x - w / 2 - 1, y - 1, w + 2, 6);
    ctx.fillStyle = color;
    ctx.fillRect(x - w / 2, y, w * Math.max(0, ratio), 4);
  }

  function turn(from, to, step) {
    let d = ((to - from + Math.PI) % (Math.PI * 2)) - Math.PI;
    if (d < -Math.PI) d += Math.PI * 2;
    return from + Math.max(-step, Math.min(step, d));
  }
})();
