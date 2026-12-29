#!/usr/bin/env node
/* ゲーム1本を単体の HTML にまとめる（人に送る・どこかに置くとき用）。
   使い方: node tools/bundle.js <id>   → dist/<id>.html */
const fs = require('fs');
const path = require('path');

function bundle(root, id) {
  const dir = path.join(root, 'games', id);
  let html = fs.readFileSync(path.join(dir, 'index.html'), 'utf8');
  const read = (rel) => fs.readFileSync(path.resolve(dir, rel.split('?')[0]), 'utf8'); // ?v=2 などは無視する
  html = html.replace(/<link rel="stylesheet" href="([^"]+)">/g, (_, rel) => '<style>\n' + read(rel) + '</style>');
  html = html.replace(/<script src="([^"]+)"><\/script>/g,
    (_, rel) => '<script>\n' + read(rel).replace(/<\/script/gi, '<\\/script') + '</script>');
  const out = path.join(root, 'dist', id + '.html');
  fs.mkdirSync(path.dirname(out), { recursive: true });
  fs.writeFileSync(out, html);
  return out;
}

if (require.main === module) {
  try {
    console.log(bundle(path.resolve(__dirname, '..'), process.argv[2] || 'hoshiuke'));
  } catch (e) {
    console.error(e.message);
    process.exit(1);
  }
}
module.exports = { bundle };
