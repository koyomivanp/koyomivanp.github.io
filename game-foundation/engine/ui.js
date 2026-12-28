/* ui: 文字と丸ボタン。ボタンはアイコン中心で、文字を減らす。 */
(function (GF) {
  const FONT = 'system-ui, -apple-system, "Hiragino Sans", "Noto Sans JP", sans-serif';

  function text(g, str, x, y, size, color, align) {
    g.font = '800 ' + size + 'px ' + FONT;
    g.fillStyle = color || '#fff';
    g.textAlign = align || 'center';
    g.textBaseline = 'middle';
    g.fillText(str, x, y);
  }

  const ICONS = {
    play(g, s) { g.beginPath(); g.moveTo(-s * 0.3, -s * 0.45); g.lineTo(s * 0.5, 0); g.lineTo(-s * 0.3, s * 0.45); g.fill(); },
    pause(g, s) { g.fillRect(-s * 0.36, -s * 0.4, s * 0.24, s * 0.8); g.fillRect(s * 0.12, -s * 0.4, s * 0.24, s * 0.8); },
    retry(g, s) {
      g.beginPath(); g.arc(0, 0, s * 0.36, -Math.PI * 0.35, Math.PI * 1.4); g.stroke();
      g.beginPath(); g.moveTo(s * 0.05, -s * 0.52); g.lineTo(s * 0.45, -s * 0.3); g.lineTo(s * 0.08, -s * 0.06); g.fill();
    },
    home(g, s) {
      g.beginPath(); g.moveTo(-s * 0.48, -s * 0.02); g.lineTo(0, -s * 0.46); g.lineTo(s * 0.48, -s * 0.02); g.fill();
      g.fillRect(-s * 0.3, -s * 0.06, s * 0.6, s * 0.46);
    },
    sound(g, s) {
      ICONS.speaker(g, s);
      g.beginPath(); g.arc(0, 0, s * 0.3, -0.8, 0.8); g.stroke();
      g.beginPath(); g.arc(0, 0, s * 0.48, -0.8, 0.8); g.stroke();
    },
    muted(g, s) {
      ICONS.speaker(g, s);
      g.beginPath(); g.moveTo(s * 0.14, -s * 0.2); g.lineTo(s * 0.48, s * 0.2);
      g.moveTo(s * 0.48, -s * 0.2); g.lineTo(s * 0.14, s * 0.2); g.stroke();
    },
    speaker(g, s) {
      g.beginPath(); g.moveTo(-s * 0.46, -s * 0.16); g.lineTo(-s * 0.26, -s * 0.16); g.lineTo(0, -s * 0.4);
      g.lineTo(0, s * 0.4); g.lineTo(-s * 0.26, s * 0.16); g.lineTo(-s * 0.46, s * 0.16); g.fill();
    },
  };

  // 横向きなど画面が小さく縮むときも、ボタンは直径44px（CSS）を下回らず、画面の外にも出ない
  let view = null;
  const setView = (v) => { view = v; };
  function circle(b) {
    if (!view) return { x: b.x, y: b.y, r: b.r };
    const r = Math.max(b.r, 22 / view.scale);
    return { x: GF.math.clamp(b.x, view.left + r, view.right - r), y: GF.math.clamp(b.y, view.top + r, view.bottom - r), r };
  }

  // button: {id, x, y, r, icon}  x,y は中心。icon は関数か名前
  function drawButton(g, b) {
    g.save();
    const { x, y, r } = circle(b);
    g.translate(x, y);
    g.beginPath(); g.arc(0, 0, r, 0, Math.PI * 2);
    g.fillStyle = b.primary ? '#ffcf3f' : 'rgba(255,255,255,0.16)';
    g.fill();
    g.fillStyle = g.strokeStyle = b.primary ? '#2a2140' : '#fff';
    g.lineWidth = r * 0.11;
    g.lineCap = g.lineJoin = 'round';
    const icon = typeof b.icon === 'function' ? b.icon() : b.icon;
    ICONS[icon](g, r);
    g.restore();
  }

  // 指の太さを見込んで、見た目より少し広く当てる
  function hitButton(list, taps) {
    for (const t of taps) {
      for (const b of list) {
        if (GF.math.circlesOverlap({ x: t.x, y: t.y, r: 6 }, circle(b))) return b.id;
      }
    }
    return null;
  }
  GF.ui = { text, drawButton, hitButton, setView, circle };
})(globalThis.GF = globalThis.GF || {});
