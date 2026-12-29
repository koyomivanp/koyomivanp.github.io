/* input: タッチ・マウス・ペン（Pointer Events）とキーボードをまとめる。
   update() の中で読む値:
     input.pointer {x, y, down, moved}  … 画面の論理座標。moved はこの1ステップで動いた
     input.taps    [{x, y}]             … このステップで押された場所
     input.held('left')                 … 押しっぱなし
     input.pressed('action')            … 押した瞬間
   「押した瞬間」は次の固定ステップが読むまで残るので、短いタップも落ちない。 */
(function (GF) {
  const KEYS = {
    ArrowLeft: 'left', KeyA: 'left', ArrowRight: 'right', KeyD: 'right',
    Space: 'action', Enter: 'action', NumpadEnter: 'action',
    Escape: 'pause', KeyP: 'pause', KeyM: 'mute', KeyR: 'retry', KeyH: 'home',
    Backquote: 'debug', F2: 'debug',
  };

  function createInput(opts) {
    const el = opts.element, keyTarget = opts.keyTarget;
    const toLogical = opts.toLogical;
    const onGesture = opts.onGesture || (() => {});
    const pointer = { x: 0, y: 0, down: false, moved: false };
    const taps = [];
    const heldKeys = new Set(); // 物理キー単位（A と ← を同時に押しても片方離しただけでは止まらない）
    const pressedActions = new Set();
    let activeId = null;

    const move = (e) => {
      const p = toLogical(e.clientX, e.clientY);
      pointer.x = p.x;
      pointer.y = p.y;
    };
    function down(e) {
      if (e.button > 0) return; // 右・中ボタンは無視
      if (e.cancelable) e.preventDefault();
      onGesture();
      const p = toLogical(e.clientX, e.clientY);
      taps.push({ x: p.x, y: p.y, primary: e.isPrimary !== false }); // 2本目以降の指は false
      if (activeId === null) {
        activeId = e.pointerId;
        move(e);
        pointer.down = true;
        pointer.moved = true;
        if (el.setPointerCapture) { try { el.setPointerCapture(e.pointerId); } catch (err) { /* 合成イベントでは失敗する */ } }
      }
    }
    function moved(e) {
      if (activeId === null ? e.pointerType !== 'mouse' : e.pointerId !== activeId) return;
      if (activeId !== null) pointer.down = true; // 画面が切り替わった後も、同じ指で続けて操作できる
      move(e);
      pointer.moved = true;
    }
    function up(e) {
      onGesture(); // iOS は指を離したときでないと音が解錠できないことがある
      if (e.pointerId !== activeId) return;
      activeId = null;
      pointer.down = false;
    }
    function keydown(e) {
      const action = KEYS[e.code];
      if (!action || e.ctrlKey || e.metaKey || e.altKey) return;
      e.preventDefault();
      onGesture();
      if (e.repeat) return;
      heldKeys.add(e.code);
      pressedActions.add(action);
    }
    function keyup(e) { heldKeys.delete(e.code); }
    function releaseAll() {
      heldKeys.clear();
      activeId = null;
      pointer.down = false;
    }
    // 画面の切り替えやポーズ用。前の画面のタップだけ捨て、指とキーの押しっぱなしは引き継ぐ
    function softReset() {
      taps.length = 0;
      pressedActions.clear();
      pointer.down = false;
      pointer.moved = false;
    }
    const block = (e) => e.preventDefault();

    const listeners = [
      [el, 'pointerdown', down], [el, 'pointermove', moved], [el, 'pointerup', up],
      [el, 'pointercancel', up], [el, 'contextmenu', block], [el, 'touchend', onGesture],
      [keyTarget, 'keydown', keydown], [keyTarget, 'keyup', keyup], [keyTarget, 'blur', releaseAll],
    ];
    for (const [t, type, fn] of listeners) t.addEventListener(type, fn, { passive: false });

    return {
      pointer,
      taps,
      held: (action) => { for (const code of heldKeys) if (KEYS[code] === action) return true; return false; },
      pressed: (action) => pressedActions.has(action),
      // 固定ステップ1回ごとに呼ぶ（エンジンが呼ぶ）
      endStep() { taps.length = 0; pressedActions.clear(); pointer.moved = false; },
      releaseAll,
      softReset,
    };
  }
  GF.createInput = createInput;
})(globalThis.GF = globalThis.GF || {});
