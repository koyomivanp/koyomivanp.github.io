/* game: 部品をつないで1本のゲームにする。新しいゲームは GF.createGame() を呼ぶだけ。

   共通で面倒を見るもの:
   - ポーズ（pausable なシーンの右上ボタンと P/Esc だけ。明示的な操作でしか止まらない）
   - 画面が裏に回っている間は進めず、戻ったら少し間を置いて自動で再開（ボタン操作は不要）
   - ポーズ画面の 再開・やり直し・ホーム・ミュート
   - M キーのミュート、ミュート設定の保存、デバッグ表示
   - シーン切り替え直後の押しっぱなしや連打が次の画面に漏れないようにする */
(function (GF) {
  function createGame(config) {
    const win = config.window || globalThis;
    const doc = win.document;
    const canvas = config.canvas || doc.getElementById('game');
    const width = config.width || 360, height = config.height || 640;
    const query = new win.URLSearchParams(win.location.search);
    const fixedSeed = query.get('seed');

    const store = GF.createStore({
      id: config.id,
      version: config.saveVersion || 1,
      defaults: Object.assign({ muted: false }, config.saveDefaults),
      migrations: config.migrations,
    });
    const audio = GF.createAudio({ muted: store.get('muted'), sounds: config.sounds });
    const screen = GF.createScreen(canvas, width, height, win);
    const input = GF.createInput({
      element: canvas, keyTarget: win,
      toLogical: screen.toLogical, onGesture: audio.unlock,
    });
    const debug = GF.createDebug(query.get('debug') === '1');
    const reduced = !!(win.matchMedia && win.matchMedia('(prefers-reduced-motion: reduce)').matches);

    let paused = false;
    let ready = 0; // 画面に戻った直後の、再開までの秒数
    const READY = 1;
    const game = {
      store, audio, input,
      view: screen.view,
      reducedMotion: reduced,
      rng: null,
      // シーンを移る。params.seed を渡すと同じ並びでやり直せる
      go(name, params) { scenes.go(name, params); },
      newRng(seed) {
        game.rng = GF.createRng(seed ?? fixedSeed ?? GF.randomSeed());
        return game.rng;
      },
      toggleMute() {
        audio.muted = !audio.muted;
        store.set('muted', audio.muted);
        audio.unlock();
        audio.play('tap');
      },
      pause() {
        if (paused || scenes.pending || !scenes.current.pausable) return;
        paused = true;
        ready = 0;
        input.softReset();
      },
      resume() {
        if (!paused) return;
        paused = false;
        input.softReset();
        loop.reset();
      },
      get paused() { return paused; },
      get ready() { return ready; },
      // ミュートボタンの icon にそのまま渡せる
      muteIcon: () => (audio.muted ? 'muted' : 'sound'),
    };

    const scenes = GF.createScenes(
      Object.fromEntries(Object.entries(config.scenes).map(([n, make]) => [n, () => make(game)])),
      () => { paused = false; ready = 0; input.softReset(); },
    );

    const pauseButton = { id: 'pause', x: width - 36, y: 36, r: 26, icon: 'pause' };
    const pauseMenu = [
      { id: 'resume', x: width / 2, y: height / 2 - 40, r: 56, icon: 'play', primary: true },
      { id: 'home', x: width / 2 - 100, y: height / 2 + 100, r: 34, icon: 'home' },
      { id: 'retry', x: width / 2, y: height / 2 + 100, r: 34, icon: 'retry' },
      { id: 'mute', x: width / 2 + 100, y: height / 2 + 100, r: 34, icon: game.muteIcon },
    ];

    function runPauseMenu() {
      let id = GF.ui.hitButton(pauseMenu, input.taps);
      if (input.pressed('pause') || input.pressed('action')) id = 'resume';
      if (input.pressed('retry')) id = 'retry';
      if (input.pressed('home')) id = 'home';
      if (input.pressed('mute')) id = 'mute';
      if (!id) return;
      if (id === 'mute') return game.toggleMute();
      audio.play('tap');
      if (id === 'resume') game.resume();
      else if (id === 'retry') scenes.go(scenes.name, { seed: game.rng && game.rng.seed });
      else scenes.go(config.start);
    }

    function update(dt) {
      try {
        debug.update(dt, input, screen.view);
        if (doc.hidden) return; // 見えていない間は進めない
        if (paused) runPauseMenu();
        else {
          const scene = scenes.current;
          if (input.pressed('mute')) game.toggleMute();
          // 操作中の指とは別の指（持ち手など）が右上に触れても止めない
          const taps = input.taps.filter((t) => t.primary);
          if (scene.pausable && (input.pressed('pause') || GF.ui.hitButton([pauseButton], taps))) {
            audio.play('tap');
            game.pause();
          } else if (ready > 0) ready = Math.max(0, ready - dt);
          else scene.update(dt);
        }
      } finally { // ゲーム側で例外が出ても、同じタップを繰り返し処理しない
        input.endStep();
        scenes.flush();
      }
    }

    function render(alpha) {
      screen.begin();
      GF.ui.setView(screen.view);
      const g = screen.ctx, v = screen.view, scene = scenes.current;
      g.fillStyle = config.background || '#1b1630';
      g.fillRect(v.left, v.top, v.right - v.left, v.bottom - v.top);
      scene.render(g, paused || ready > 0 ? 1 : alpha);
      if (scene.pausable && !paused) GF.ui.drawButton(g, pauseButton);
      if (ready > 0) { // 再開まで、残り時間の輪を出す
        g.strokeStyle = '#ffcf3f';
        g.lineWidth = 8;
        g.beginPath();
        g.arc(width / 2, height / 2, 36, -Math.PI / 2, -Math.PI / 2 + (Math.PI * 2 * ready) / READY);
        g.stroke();
      }
      if (paused) {
        g.fillStyle = 'rgba(10,8,24,0.78)';
        g.fillRect(v.left, v.top, v.right - v.left, v.bottom - v.top);
        for (const b of pauseMenu) GF.ui.drawButton(g, b);
      }
      debug.draw(g, v, [
        'GF ' + GF.VERSION + '  fps ' + loop.fps + '  ' + scenes.name + (paused ? ' (pause)' : ''),
        'css ' + Math.round(screen.cssSize.w) + 'x' + Math.round(screen.cssSize.h) + '  dpr ' + screen.dpr,
        'audio ' + audio.state + (audio.muted ? ' muted' : ''),
        'seed ' + (game.rng ? game.rng.seed : '-') + (store.persistent ? '' : '  no-save'),
      ].concat(scene.debugInfo ? [scene.debugInfo()] : []));
    }

    const loop = GF.createLoop({ update, render });
    // 以前は blur や裏に回っただけで一時停止し、戻っても止まったままだった。
    // blur は画面が見えたままでも起きるので何もしない（押しっぱなしの解除は input が行う）
    doc.addEventListener('visibilitychange', () => {
      input.releaseAll(); // 離した通知が届かないことがある
      if (doc.hidden) return;
      loop.reset();
      if (scenes.current.pausable && !paused) ready = READY;
    });

    scenes.go(config.start);
    scenes.flush();
    loop.start();

    game.scenes = scenes;
    game.loop = loop;
    game.debug = debug;
    game.pauseButton = pauseButton;
    game.pauseMenu = pauseMenu;
    win.__gf = game; // 開発と自動テスト用
    return game;
  }
  GF.createGame = createGame;
})(globalThis.GF = globalThis.GF || {});
