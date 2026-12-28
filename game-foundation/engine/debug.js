/* debug: FPS などの表示。?debug=1、` か F2 キー、左上すみの5連打で出し入れする。 */
(function (GF) {
  function createDebug(visible) {
    let taps = [], clock = 0;
    const api = {
      visible: !!visible,
      toggle() { api.visible = !api.visible; },
      update(dt, input, view) {
        clock += dt;
        if (input.pressed('debug')) api.toggle();
        for (const t of input.taps) {
          if (t.x < view.left + 56 && t.y < view.top + 56) taps.push(clock);
        }
        taps = taps.filter((t) => clock - t < 1.5);
        if (taps.length >= 5) { api.toggle(); taps = []; }
      },
      draw(g, view, lines) {
        if (!api.visible) return;
        const x = view.left + 6, y = view.bottom - 8 - lines.length * 14;
        g.fillStyle = 'rgba(0,0,0,0.7)';
        g.fillRect(x, y - 4, 220, lines.length * 14 + 8);
        g.font = '11px ui-monospace, Menlo, monospace';
        g.fillStyle = '#7CFC9A';
        g.textAlign = 'left';
        g.textBaseline = 'top';
        lines.forEach((line, i) => g.fillText(line, x + 6, y + i * 14));
      },
    };
    return api;
  }
  GF.createDebug = createDebug;
})(globalThis.GF = globalThis.GF || {});
