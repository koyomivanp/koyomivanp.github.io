/* store: バージョン付きセーブ。localStorage が使えなくてもゲームは止まらない。
   - キーは 'gf:<ゲームID>'（同じサイトに複数のゲームを置いても混ざらない）
   - 保存形式の版を上げるときは version を増やし、migrations[旧版] に変換を書く
   - 壊れたデータは defaults に戻す。新しい版のデータは上書きしない */
(function (GF) {
  const clone = (v) => JSON.parse(JSON.stringify(v));
  const isObj = (v) => v !== null && typeof v === 'object' && !Array.isArray(v);

  // 保存済みの値を初期値に重ねる。型が違うものは初期値に戻す。
  // 初期値に書いていない項目も残す。初期値が null の項目はどんな型でも受け付ける
  function merge(defaults, data) {
    const out = clone(defaults);
    if (!isObj(data)) return out;
    for (const k of Object.keys(data)) {
      if (k === '__proto__') continue;
      const v = data[k];
      if (!Object.prototype.hasOwnProperty.call(out, k) || out[k] === null) { out[k] = v; continue; }
      const d = out[k];
      if (isObj(d)) out[k] = Object.keys(d).length ? merge(d, v) : (isObj(v) ? v : d);
      else if (Array.isArray(d)) out[k] = Array.isArray(v) ? v : d;
      else if (typeof v === typeof d) out[k] = v;
    }
    return out;
  }

  function safeStorage() {
    try { return globalThis.localStorage || null; } catch (e) { return null; }
  }

  function createStore(opts) {
    const key = 'gf:' + opts.id;
    const version = opts.version || 1;
    const defaults = opts.defaults || {};
    const migrations = opts.migrations || {};
    const storage = 'storage' in opts ? opts.storage : safeStorage();
    let writable = !!storage;
    let data = clone(defaults);

    function load() {
      if (!storage) return;
      let raw;
      try { raw = storage.getItem(key); } catch (e) { writable = false; return; }
      if (raw === null) return;
      try {
        const saved = JSON.parse(raw);
        if (!isObj(saved) || !Number.isInteger(saved.v)) return;
        if (saved.v > version) { writable = false; return; }
        let d = saved.data;
        for (let v = saved.v; v < version; v++) if (migrations[v]) d = migrations[v](d);
        data = merge(defaults, d);
      } catch (e) { data = clone(defaults); }
    }
    function save() {
      if (!writable) return false;
      try {
        storage.setItem(key, JSON.stringify({ v: version, data }));
        return true;
      } catch (e) { return false; }
    }
    load();
    return {
      key,
      get: (name) => data[name],
      set(name, value) { data[name] = value; return save(); },
      get persistent() { return writable; },
    };
  }
  GF.createStore = createStore;
})(globalThis.GF = globalThis.GF || {});
