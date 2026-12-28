#!/usr/bin/env node
/* 使い方: node tools/new-game.js <id> ["タイトル"]   例: node tools/new-game.js neko-jump "ねこジャンプ" */
const fs = require('fs');
const path = require('path');

function newGame(root, id, title) {
  if (!/^[a-z0-9][a-z0-9-]*$/.test(id || '')) throw new Error('id は半角の小文字・数字・ハイフンで指定してください');
  title = title || id;
  if (/[<>&"'\\]/.test(title)) throw new Error('タイトルに < > & " \' \\ は使えません');
  const from = path.join(root, 'games', 'template');
  const to = path.join(root, 'games', id);
  if (fs.existsSync(to)) throw new Error('すでにあります: ' + to);
  fs.mkdirSync(to);
  for (const file of fs.readdirSync(from)) {
    const body = fs.readFileSync(path.join(from, file), 'utf8')
      .split('__ID__').join(id).split('__TITLE__').join(title);
    fs.writeFileSync(path.join(to, file), body);
  }
  const index = path.join(root, 'index.html');
  if (fs.existsSync(index)) {
    const link = '<a class="sub" href="games/' + id + '/index.html">▶ ' + title + '</a>\n<!-- games -->';
    fs.writeFileSync(index, fs.readFileSync(index, 'utf8').replace('<!-- games -->', () => link));
  }
  return to;
}

if (require.main === module) {
  try {
    const dir = newGame(path.resolve(__dirname, '..'), process.argv[2], process.argv[3]);
    console.log('作成しました: ' + dir + '\n次に ' + path.join(dir, 'game.js') + ' を書き換えてください。');
  } catch (e) {
    console.error(e.message);
    process.exit(1);
  }
}
module.exports = { newGame };
