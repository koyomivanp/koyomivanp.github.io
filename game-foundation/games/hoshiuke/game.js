/* ほしうけ: 落ちてくる星をかごで受けるサンプル。爆弾は避ける。30秒・ライフ3。
   開始直後は爆弾なし。当たった後は少しの間、爆弾が当たらない。
   操作: 指/マウスで左右にドラッグ、または ←→ / A D。 */
(function (GF) {
  const W = 360, H = 640, SECONDS = 30, LIVES = 3;
  const GRACE = 6; // 最初のこの秒数は爆弾を出さない（遊び方を覚える時間）
  const BOMB_FROM = 0.15, BOMB_TO = 0.3; // 爆弾の割合（GRACE の直後 → 終了間際）
  const SAFE = 1.5; // 爆弾に当たった後、次の爆弾が当たらない秒数
  const { clamp, lerp, circleRectOverlap } = GF.math;
  const { text, drawButton, hitButton } = GF.ui;
  const COLORS = { star: '#ffe066', gold: '#ff9f1c', bomb: '#ff4d6d' };

  function star(g, x, y, r, color) {
    g.beginPath();
    for (let i = 0; i < 10; i++) {
      const a = -Math.PI / 2 + (i * Math.PI) / 5, d = i % 2 ? r * 0.48 : r;
      g.lineTo(x + Math.cos(a) * d, y + Math.sin(a) * d);
    }
    g.closePath();
    g.fillStyle = color;
    g.fill();
  }
  // 黒い玉＋赤いふち＋火花。集める物（黄色い星）やライフ（ハート）と見間違えない形にする
  function bomb(g, x, y, r) {
    g.strokeStyle = '#fff';
    g.lineWidth = 2.5;
    g.beginPath(); g.moveTo(x + r * 0.4, y - r * 0.8); g.quadraticCurveTo(x + r * 0.6, y - r * 1.6, x + r * 1.15, y - r * 1.4); g.stroke();
    star(g, x + r * 1.2, y - r * 1.4, 7, COLORS.gold);
    g.beginPath(); g.arc(x, y, r, 0, Math.PI * 2);
    g.fillStyle = '#07050e'; g.fill();
    g.strokeStyle = COLORS.bomb;
    g.lineWidth = 3;
    g.stroke();
    g.beginPath();
    g.moveTo(x - r * 0.4, y - r * 0.4); g.lineTo(x + r * 0.4, y + r * 0.4);
    g.moveTo(x + r * 0.4, y - r * 0.4); g.lineTo(x - r * 0.4, y + r * 0.4);
    g.stroke();
  }
  function heart(g, x, y, color) {
    g.fillStyle = color;
    g.beginPath();
    g.moveTo(x, y + 8);
    g.bezierCurveTo(x - 14, y - 2, x - 7, y - 12, x, y - 4);
    g.bezierCurveTo(x + 7, y - 12, x + 14, y - 2, x, y + 8);
    g.fill();
  }
  // 「星はとる、爆弾はよける」の絵札（タイトルと開始直後に出す）
  function howTo(g, y) {
    star(g, 100, y, 15, COLORS.star);
    text(g, 'とる', 140, y, 18, '#7CFC9A');
    bomb(g, 222, y + 2, 13);
    text(g, 'よける', 272, y, 18, COLORS.bomb);
  }
  function basket(g, x, y, w) {
    g.fillStyle = '#7bdff2';
    g.beginPath();
    g.moveTo(x - w / 2, y); g.lineTo(x + w / 2, y);
    g.lineTo(x + w / 2 - 12, y + 30); g.lineTo(x - w / 2 + 12, y + 30);
    g.closePath(); g.fill();
    g.fillStyle = '#fff';
    g.fillRect(x - w / 2 - 3, y - 4, w + 6, 6);
  }
  function sky(g, view) {
    const grd = g.createLinearGradient(0, view.top, 0, view.bottom);
    grd.addColorStop(0, '#241b4a');
    grd.addColorStop(1, '#0f0b22');
    g.fillStyle = grd;
    g.fillRect(view.left, view.top, view.right - view.left, view.bottom - view.top);
    g.fillStyle = 'rgba(255,255,255,0.35)';
    for (let i = 0; i < 40; i++) g.fillRect((i * 97) % W, (i * 211) % H, 2, 2);
  }

  function title(game) {
    let t = 0;
    const buttons = [
      { id: 'play', x: W / 2, y: 400, r: 56, icon: 'play', primary: true },
      { id: 'mute', x: W / 2, y: 540, r: 30, icon: game.muteIcon },
    ];
    return {
      update(dt) {
        t += dt;
        let id = hitButton(buttons, game.input.taps);
        if (game.input.pressed('action')) id = 'play';
        if (id === 'mute') game.toggleMute();
        if (id === 'play') { game.audio.play('tap'); game.go('play'); }
      },
      render(g) {
        sky(g, game.view);
        star(g, W / 2, 150 + Math.sin(t * 2) * 6, 44, COLORS.star);
        text(g, 'ほしうけ', W / 2, 245, 48);
        basket(g, W / 2 + Math.sin(t * 1.3) * 70, 290, 84);
        howTo(g, 590);
        for (const b of buttons) drawButton(g, b);
        const best = game.store.get('ranking')[0];
        if (best) text(g, 'BEST ' + best, W / 2, 480, 20, '#ffe066');
      },
    };
  }

  function play(game) {
    const timer = GF.createTimer(SECONDS);
    const fx = GF.createFx({ reducedMotion: game.reducedMotion });
    const player = { x: W / 2, prevX: W / 2, y: 540, w: 84, target: W / 2 };
    let items = [], spawnIn = 0.4, score = 0, combo = 0, lives = LIVES, rng = null, ending = null, safe = 0, warned = 0;

    function spawn() {
      const roll = rng.next();
      const progress = timer.elapsed / SECONDS;
      const chance = timer.elapsed < GRACE ? 0 : lerp(BOMB_FROM, BOMB_TO, (timer.elapsed - GRACE) / (SECONDS - GRACE));
      const kind = roll < chance ? 'bomb' : roll > 0.93 ? 'gold' : 'star';
      const vy = rng.range(170, 220) + progress * 150 + (kind === 'gold' ? 60 : 0);
      const warn = kind === 'bomb' && warned++ < 2; // 最初の2個には注意書きを付ける
      items.push({ kind, warn, x: rng.range(24, W - 24), y: -20, prevY: -20, r: 16, vy });
    }
    function lose(x, y) {
      lives--;
      safe = SAFE;
      combo = 0;
      fx.shake(14);
      fx.burst(x, y, COLORS.bomb, 18);
      game.audio.play('bad');
    }
    function catchItem(it) {
      if (it.kind === 'bomb') return lose(it.x, it.y);
      combo++;
      const gain = (it.kind === 'gold' ? 50 : 10) * Math.min(5, 1 + Math.floor(combo / 5));
      score += gain;
      fx.pop(it.x, it.y - 20, '+' + gain, COLORS[it.kind]);
      fx.burst(it.x, it.y, COLORS[it.kind], 8);
      game.audio.play(it.kind === 'gold' ? 'bonus' : 'coin');
    }

    return {
      pausable: true,
      enter(params) { rng = game.newRng(params.seed); },
      update(dt) {
        fx.update(dt);
        safe = Math.max(0, safe - dt);
        if (ending !== null) { // 終了の演出を少し見せてから結果へ
          player.prevX = player.x;
          for (const it of items) it.prevY = it.y;
          ending -= dt;
          if (ending <= 0) game.go('result', { score, seed: rng.seed });
          return;
        }
        const input = game.input, p = input.pointer;
        const dir = (input.held('right') ? 1 : 0) - (input.held('left') ? 1 : 0);
        if (dir) player.target = player.x + dir * 420 * dt;
        else if (p.down || p.moved) player.target = p.x;
        player.target = clamp(player.target, player.w / 2, W - player.w / 2);
        player.prevX = player.x;
        player.x += clamp(player.target - player.x, -1400 * dt, 1400 * dt);

        timer.update(dt);
        spawnIn -= dt;
        if (spawnIn <= 0 && !timer.done) {
          spawn();
          spawnIn = lerp(0.62, 0.3, timer.elapsed / SECONDS);
        }
        const mouth = { x: player.x - player.w / 2, y: player.y - 6, w: player.w, h: 20 };
        items = items.filter((it) => {
          it.prevY = it.y;
          it.y += it.vy * dt;
          const passes = it.kind === 'bomb' && safe > 0; // 当たった直後の爆弾はすり抜ける
          if (lives > 0 && !passes && circleRectOverlap({ x: it.x, y: it.y, r: it.kind === 'bomb' ? 12 : it.r }, mouth)) {
            catchItem(it);
            return false;
          }
          if (it.y > H + 30) {
            if (it.kind !== 'bomb') combo = 0;
            return false;
          }
          return true;
        });
        if (lives <= 0 || timer.done) {
          ending = 0.9;
          game.audio.play('over');
        }
      },
      render(g, alpha) {
        sky(g, game.view);
        fx.applyShake(g);
        for (const it of items) {
          const y = lerp(it.prevY, it.y, alpha);
          if (it.kind === 'bomb') {
            bomb(g, it.x, y, it.r);
            if (it.warn) text(g, 'よけて！', clamp(it.x, 40, W - 40), y - 40, 18, COLORS.bomb);
          }
          else star(g, it.x, y, it.r * 1.15, COLORS[it.kind]);
        }
        if (safe > 0 && Math.floor(safe * 10) % 2 === 0) g.globalAlpha = 0.35; // 当たらない間は点滅
        basket(g, lerp(player.prevX, player.x, alpha), player.y, player.w);
        g.globalAlpha = 1;
        fx.draw(g);
        g.restore();
        text(g, String(score), W / 2, 34, 34);
        for (let i = 0; i < LIVES; i++) {
          heart(g, 22 + i * 24, 26, i < lives ? '#ff7aa8' : 'rgba(255,255,255,0.18)');
        }
        g.fillStyle = 'rgba(255,255,255,0.18)';
        g.fillRect(16, 74, W - 32, 6);
        g.fillStyle = '#7bdff2';
        g.fillRect(16, 74, ((W - 32) * timer.left) / SECONDS, 6);
        if (combo >= 5) text(g, '×' + Math.min(5, 1 + Math.floor(combo / 5)), W / 2, 102, 20, '#ffe066');
        // 指で隠れないよう、かごの下を操作の余白にしている
        if (timer.elapsed < 3) howTo(g, 300);
        if (timer.elapsed < 3) text(g, '◀ ●  ▶', W / 2, 610, 20, 'rgba(255,255,255,0.5)');
      },
      // テストとデバッグ表示用
      debugInfo: () => 'items ' + items.length + '  fx ' + fx.count + '  t ' + timer.left.toFixed(1),
      peek: () => ({ x: player.x, score, lives, safe, left: timer.left, items: items.map((i) => ({ kind: i.kind, x: i.x, y: i.y, vy: i.vy })) }),
    };
  }

  function result(game) {
    let t = 0, score = 0, rank = -1, seed = '';
    const buttons = [
      { id: 'retry', x: W / 2, y: 500, r: 52, icon: 'retry', primary: true },
      { id: 'home', x: W / 2 - 112, y: 500, r: 32, icon: 'home' },
      { id: 'mute', x: W / 2 + 112, y: 500, r: 32, icon: game.muteIcon },
    ];
    return {
      enter(params) {
        score = params.score || 0;
        seed = params.seed || '';
        const added = GF.addRanking(game.store.get('ranking'), score, 5);
        rank = added.rank;
        game.store.set('ranking', added.list);
      },
      update(dt) {
        t += dt;
        if (game.input.pressed('mute')) return;
        let id = hitButton(buttons, game.input.taps);
        if (game.input.pressed('action') || game.input.pressed('retry')) id = 'retry';
        if (game.input.pressed('home') || game.input.pressed('pause')) id = 'home';
        if (id === 'mute') game.toggleMute();
        // 連打でうっかり飛ばさないよう、少し待つ
        else if (id && t > 0.5) {
          game.audio.play('tap');
          game.go(id === 'retry' ? 'play' : 'title');
        }
      },
      render(g) {
        sky(g, game.view);
        text(g, String(score), W / 2, 110, 72);
        if (rank === 0) text(g, '★ NEW ★', W / 2, 170, 22, '#ffe066');
        const list = game.store.get('ranking');
        for (let i = 0; i < 5; i++) {
          const y = 222 + i * 38, mine = i === rank;
          g.fillStyle = mine ? 'rgba(255,224,102,0.22)' : 'rgba(255,255,255,0.07)';
          g.fillRect(70, y - 16, W - 140, 32);
          text(g, String(i + 1), 96, y, 18, mine ? '#ffe066' : '#9d95c4');
          text(g, i < list.length ? String(list[i]) : '-', W - 90, y, 20, mine ? '#ffe066' : '#fff', 'right');
        }
        for (const b of buttons) drawButton(g, b);
        text(g, '#' + seed, W / 2, 612, 12, 'rgba(255,255,255,0.35)');
      },
    };
  }

  GF.createGame({
    id: 'hoshiuke',
    start: 'title',
    saveVersion: 1,
    saveDefaults: { ranking: [] },
    sounds: { // [波形, 開始Hz, 終了Hz, 長さ秒, 遅れ秒, 音量]
      bonus: [['square', 660, 660, 0.07, 0, 0.25], ['square', 990, 990, 0.07, 0.07, 0.25], ['square', 1320, 1760, 0.18, 0.14, 0.25]],
    },
    scenes: { title, play, result },
  });
})(globalThis.GF);
