/* audio: WebAudio の合成効果音（音声ファイルなし）。
   unlock() は指やキーを押した「その場」のイベント内で呼ぶ（input が自動で呼ぶ）。 */
(function (GF) {
  // [波形, 開始Hz, 終了Hz, 長さ秒, 遅れ秒, 音量]
  const SOUNDS = {
    tap: [['triangle', 520, 700, 0.07, 0, 0.5]],
    coin: [['square', 880, 880, 0.06, 0, 0.25], ['square', 1320, 1320, 0.1, 0.06, 0.25]],
    bad: [['sawtooth', 220, 60, 0.25, 0, 0.45]],
    over: [['triangle', 440, 440, 0.12, 0, 0.5], ['triangle', 330, 330, 0.12, 0.13, 0.5], ['triangle', 220, 160, 0.3, 0.26, 0.5]],
  };

  function createAudio(opts) {
    opts = opts || {};
    const Ctx = 'Context' in opts ? opts.Context : (globalThis.AudioContext || globalThis.webkitAudioContext);
    const sounds = Object.assign({}, SOUNDS, opts.sounds);
    let ctx = null, master = null, muted = !!opts.muted, played = 0;

    function unlock() {
      if (!Ctx) return;
      try {
        if (!ctx) {
          ctx = new Ctx();
          master = ctx.createGain();
          master.gain.value = muted ? 0 : 0.5;
          master.connect(ctx.destination);
        }
        // iOS は中断後に 'interrupted' になるので running 以外はすべて再開を試す
        if (ctx.state !== 'running') {
          const p = ctx.resume();
          if (p && p.catch) p.catch(() => {});
        }
      } catch (e) { ctx = null; }
    }
    function play(name) {
      const notes = sounds[name];
      if (!notes || muted || !ctx) return false;
      const now = ctx.currentTime;
      for (const [type, from, to, dur, delay, vol] of notes) {
        const osc = ctx.createOscillator(), gain = ctx.createGain(), t = now + delay;
        osc.type = type;
        osc.frequency.setValueAtTime(from, t);
        osc.frequency.exponentialRampToValueAtTime(to, t + dur);
        gain.gain.setValueAtTime(vol, t);
        gain.gain.exponentialRampToValueAtTime(0.001, t + dur);
        osc.connect(gain);
        gain.connect(master);
        osc.start(t);
        osc.stop(t + dur + 0.02);
      }
      played++;
      return true;
    }
    return {
      unlock,
      play,
      get muted() { return muted; },
      set muted(v) {
        muted = !!v;
        if (master) master.gain.value = muted ? 0 : 0.5;
      },
      get state() { return ctx ? ctx.state : 'locked'; },
      get played() { return played; },
    };
  }
  GF.createAudio = createAudio;
})(globalThis.GF = globalThis.GF || {});
