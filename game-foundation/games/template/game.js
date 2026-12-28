/* テンプレート: 丸を10秒間タップする最小のゲーム。ここを書き換えて新しいゲームにする。 */
(function (GF) {
  const W = 360, H = 640;
  const { text, drawButton, hitButton } = GF.ui;

  function title(game) {
    const buttons = [
      { id: 'play', x: W / 2, y: 400, r: 56, icon: 'play', primary: true },
      { id: 'mute', x: W / 2, y: 540, r: 30, icon: game.muteIcon },
    ];
    return {
      update() {
        const id = game.input.pressed('action') ? 'play' : hitButton(buttons, game.input.taps);
        if (id === 'mute') game.toggleMute();
        if (id === 'play') { game.audio.play('tap'); game.go('play'); }
      },
      render(g) {
        text(g, '__TITLE__', W / 2, 240, 40);
        for (const b of buttons) drawButton(g, b);
      },
    };
  }

  function play(game) {
    const timer = GF.createTimer(10);
    let target = { x: W / 2, y: H / 2, r: 40 }, score = 0, rng = null;
    function hit() {
      score++;
      game.audio.play('coin');
      target = { x: rng.range(50, W - 50), y: rng.range(140, H - 60), r: 40 };
    }
    return {
      pausable: true,
      enter(params) { rng = game.newRng(params.seed); },
      update(dt) {
        timer.update(dt);
        const touched = game.input.taps.some((t) => GF.math.circlesOverlap({ x: t.x, y: t.y, r: 6 }, target));
        if (touched || game.input.pressed('action')) hit();
        if (timer.done) game.go('result', { score });
      },
      render(g) {
        g.beginPath(); g.arc(target.x, target.y, target.r, 0, Math.PI * 2);
        g.fillStyle = '#ffcf3f'; g.fill();
        text(g, String(score), W / 2, 34, 34);
        text(g, String(Math.ceil(timer.left)), 36, 34, 24);
      },
    };
  }

  function result(game) {
    let t = 0, score = 0;
    const buttons = [
      { id: 'retry', x: W / 2, y: 430, r: 52, icon: 'retry', primary: true },
      { id: 'home', x: W / 2 - 112, y: 430, r: 32, icon: 'home' },
      { id: 'mute', x: W / 2 + 112, y: 430, r: 32, icon: game.muteIcon },
    ];
    return {
      enter(params) {
        score = params.score || 0;
        game.store.set('best', Math.max(score, game.store.get('best')));
      },
      update(dt) {
        t += dt;
        let id = hitButton(buttons, game.input.taps);
        if (game.input.pressed('action') || game.input.pressed('retry')) id = 'retry';
        if (game.input.pressed('home')) id = 'home';
        if (id === 'mute') game.toggleMute();
        // 連打でうっかり飛ばさないよう、少し待つ
        else if (id && t > 0.5) game.go(id === 'retry' ? 'play' : 'title');
      },
      render(g) {
        text(g, String(score), W / 2, 220, 80);
        text(g, 'BEST ' + game.store.get('best'), W / 2, 300, 22, '#ffe066');
        for (const b of buttons) drawButton(g, b);
      },
    };
  }

  GF.createGame({
    id: '__ID__',
    start: 'title',
    saveDefaults: { best: 0 },
    scenes: { title, play, result },
  });
})(globalThis.GF);
