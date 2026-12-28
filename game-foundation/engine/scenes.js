/* scenes: タイトル→プレイ→結果などの切り替え。
   シーンは { pausable, enter(params), update(dt), render(g, alpha) } のオブジェクトを返す関数。
   go() は予約だけして、そのステップの最後に切り替える（途中で状態が壊れない）。
   切り替えのたびにシーンを作り直すので、リトライで前回の値が残らない。 */
(function (GF) {
  function createScenes(factories, onChange) {
    let current = null, name = null, next = null;
    function go(to, params) {
      if (!factories[to]) throw new Error('unknown scene: ' + to);
      next = { to, params };
    }
    function flush() {
      if (!next) return false;
      const { to, params } = next;
      next = null;
      name = to;
      current = factories[to]();
      if (current.enter) current.enter(params || {});
      if (onChange) onChange(to);
      return true;
    }
    return {
      go,
      flush,
      get current() { return current; },
      get name() { return name; },
      get pending() { return next !== null; },
    };
  }
  GF.createScenes = createScenes;
})(globalThis.GF = globalThis.GF || {});
