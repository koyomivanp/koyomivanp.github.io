/* ぴたり: 左右に往復する針を、的の中で止める。5回の合計点。サンプル2（1ボタン型）。
   操作: 画面のどこかをタップ / Space・Enter。 */
(function (GF) {
  const W = 360, H = 640, ROUNDS = 5;
  const BAR = { x: 30, y: 330, w: 300, h: 36 };
  const { text, drawButton, hitButton } = GF.ui;

  // 往復する針の位置（経過秒から決まるので、端末の速さに左右されない）
  function needleAt(t, speed) {
    const p = (t * speed) % 2;
    return BAR.x + BAR.w * (p < 1 ? p : 2 - p);
  }
  // 中心で100点、的の端で50点、外は0点
  function judge(x, target) {
    const d = Math.abs(x - target.x);
    return d > target.half ? 0 : Math.round(100 - (d / target.half) * 50);
  }
  function bar(g, target, x) {
    g.fillStyle = 'rgba(255,255,255,0.12)';
    g.fillRect(BAR.x, BAR.y, BAR.w, BAR.h);
    g.fillStyle = '#7bdff2';
    g.fillRect(target.x - target.half, BAR.y, target.half * 2, BAR.h);
    g.fillStyle = '#fff';
    g.fillRect(target.x - 1.5, BAR.y, 3, BAR.h);
    g.fillStyle = '#ffcf3f';
    g.fillRect(x - 3, BAR.y - 14, 6, BAR.h + 28);
  }

  function title(game) {
    let t = 0;
    const buttons = [
      { id: 'play', x: W / 2, y: 450, r: 56, icon: 'play', primary: true },
      { id: 'mute', x: W / 2, y: 560, r: 30, icon: game.muteIcon },
    ];
    return {
      update(dt) {
        t += dt;
        const id = game.input.pressed('action') ? 'play' : hitButton(buttons, game.input.taps);
        if (id === 'mute') game.toggleMute();
        if (id === 'play') { game.audio.play('tap'); game.go('play'); }
      },
      render(g) {
        text(g, 'ぴたり', W / 2, 190, 52);
        bar(g, { x: W / 2, half: 34 }, needleAt(t, 0.5));
        const best = game.store.get('best');
        if (best) text(g, 'BEST ' + best, W / 2, 620, 18, '#ffe066');
        for (const b of buttons) drawButton(g, b);
      },
    };
  }

  function play(game) {
    const fx = GF.createFx({ reducedMotion: game.reducedMotion });
    let rng = null, round = 0, score = 0, t = 0, x = BAR.x, prevX = BAR.x, target = null, wait = 0, speed = 0;
    let shown = BAR.x; // 最後に画面に描いた針の位置。判定はこれを使う（見たとおりに止まる）

    function nextRound() {
      round++;
      const half = 40 - round * 4;
      target = { x: rng.range(BAR.x + 70, BAR.x + BAR.w - 40), half };
      speed = 0.6 + round * 0.12;
      t = 0;
      x = prevX = shown = BAR.x;
    }
    function stop() {
      const got = judge(x, target);
      score += got;
      prevX = x;
      wait = 0.8;
      fx.pop(x, BAR.y - 40, '+' + got, got ? '#ffe066' : '#ff4d6d');
      if (got) fx.burst(x, BAR.y + BAR.h / 2, '#ffe066', Math.round(got / 8));
      else fx.shake(12);
      game.audio.play(got ? 'coin' : 'bad');
    }

    return {
      pausable: true,
      enter(params) { rng = game.newRng(params.seed); nextRound(); },
      update(dt) {
        fx.update(dt);
        if (wait > 0) {
          wait -= dt;
          if (wait > 0) return;
          if (round < ROUNDS) return nextRound();
          return game.go('result', { score });
        }
        // 始まった直後の連打では止めない
        if (t > 0.15 && (game.input.taps.length || game.input.pressed('action'))) {
          x = shown;
          return stop();
        }
        t += dt;
        prevX = x;
        x = needleAt(t, speed);
      },
      render(g, alpha) {
        fx.applyShake(g);
        shown = wait > 0 ? x : GF.math.lerp(prevX, x, alpha);
        bar(g, target, shown);
        fx.draw(g);
        g.restore();
        text(g, String(score), W / 2, 34, 34);
        for (let i = 0; i < ROUNDS; i++) {
          g.beginPath(); g.arc(W / 2 - 48 + i * 24, 90, 7, 0, Math.PI * 2);
          g.fillStyle = i < round ? '#ffcf3f' : 'rgba(255,255,255,0.18)';
          g.fill();
        }
        text(g, 'TAP', W / 2, 500, 24, 'rgba(255,255,255,0.45)');
      },
      peek: () => ({ x, shown, score, round, speed, target, waiting: wait > 0, t }),
    };
  }

  function result(game) {
    let t = 0, score = 0, fresh = false;
    const buttons = [
      { id: 'retry', x: W / 2, y: 450, r: 52, icon: 'retry', primary: true },
      { id: 'home', x: W / 2 - 112, y: 450, r: 32, icon: 'home' },
      { id: 'mute', x: W / 2 + 112, y: 450, r: 32, icon: game.muteIcon },
    ];
    return {
      enter(params) {
        score = params.score || 0;
        fresh = score > game.store.get('best');
        if (fresh) game.store.set('best', score);
      },
      update(dt) {
        t += dt;
        let id = hitButton(buttons, game.input.taps);
        if (game.input.pressed('action') || game.input.pressed('retry')) id = 'retry';
        if (game.input.pressed('home') || game.input.pressed('pause')) id = 'home';
        if (id === 'mute') game.toggleMute();
        else if (id && t > 0.5) { game.audio.play('tap'); game.go(id === 'retry' ? 'play' : 'title'); }
      },
      render(g) {
        text(g, String(score), W / 2, 200, 90);
        text(g, '/ ' + ROUNDS * 100, W / 2, 270, 22, '#9d95c4');
        text(g, fresh ? '★ NEW ★' : 'BEST ' + game.store.get('best'), W / 2, 330, 24, '#ffe066');
        for (const b of buttons) drawButton(g, b);
      },
    };
  }

  GF.createGame({
    id: 'pitari',
    start: 'title',
    saveDefaults: { best: 0 },
    scenes: { title, play, result },
  });
})(globalThis.GF);
