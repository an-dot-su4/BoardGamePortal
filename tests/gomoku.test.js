import test from 'node:test';
import assert from 'node:assert/strict';
import * as G from '../games/gomoku/logic.js';
import { GameError, seededRng } from '../js/util.js';
import { makePlayers } from './sim-helpers.js';

const at = (g, r, c) => r * g.size + c;

test('交互に置き、5つ並べたら勝ち（ななめも、6つ以上も）', () => {
  const g = G.setup(makePlayers(2), seededRng(1));
  const [b, w] = g.order;
  assert.equal(g.color[b], 0);
  for (let k = 0; k < 4; k++) {
    G.act(g, b, { type: 'place', cell: at(g, k, k) });
    G.act(g, w, { type: 'place', cell: at(g, k, 10) });
  }
  assert.equal(g.phase, 'play');
  G.act(g, b, { type: 'place', cell: at(g, 4, 4) });
  assert.equal(g.phase, 'end');
  assert.equal(g.winner, b);
  assert.equal(g.line.length, 5);
  assert.equal(g.wins[b], 1);

  // 6つ以上（4つ＋間を埋める）
  G.act(g, w, { type: 'restart' });
  const [b2, w2] = g.order;
  assert.equal(b2, w, '先手が交代する');
  const row = [0, 1, 2, 4, 5];
  for (const c of row) {
    G.act(g, b2, { type: 'place', cell: at(g, 7, c) });
    G.act(g, w2, { type: 'place', cell: at(g, 12, c * 2 + 1) });
  }
  assert.equal(g.phase, 'play', '途切れた5つは勝ちではない');
  G.act(g, b2, { type: 'place', cell: at(g, 7, 3) });
  assert.equal(g.winner, b2);
  assert.equal(g.line.length, 6);
});

test('不正な操作は拒否される', () => {
  const g = G.setup(makePlayers(2), seededRng(2));
  const [b, w] = g.order;
  const bad = [
    [w, { type: 'place', cell: 0 }],
    [b, { type: 'place', cell: -1 }],
    [b, { type: 'place', cell: 225 }],
    [b, { type: 'place', cell: 1.5 }],
    [b, { type: 'place', cell: '3' }],
    [b, { type: 'restart' }],
    [b, { type: 'fly' }],
    ['stranger', { type: 'place', cell: 0 }],
    [b, null],
  ];
  for (const [who, a] of bad) assert.throws(() => G.act(structuredClone(g), who, a), GameError, JSON.stringify(a));
  G.act(g, b, { type: 'place', cell: 0 });
  assert.throws(() => G.act(g, w, { type: 'place', cell: 0 }), /もう石/);
  G.act(g, w, { type: 'resign' });
  assert.equal(g.winner, b);
  assert.throws(() => G.act(g, b, { type: 'place', cell: 5 }), /終わりました/);
  assert.throws(() => G.setup(makePlayers(3), seededRng(1)), GameError);
  assert.deepEqual(G.normalizeOptions({ size: 10 }), { size: 15 });
  assert.equal(G.setup(makePlayers(2), seededRng(1), { size: 9 }).board.length, 81);
});

test('盤が埋まったら引き分け。view は全員に同じ公開情報だけ', () => {
  const g = G.setup(makePlayers(2), seededRng(3), { size: 9 });
  // 5つ並ばないように2列ずつ色を入れかえて埋める（最後の1手まで）
  const color = i => (Math.floor((i % 9) / 2) + Math.floor(i / 9)) % 2;
  const cells0 = [], cells1 = [];
  for (let i = 0; i < 81; i++) (color(i) === 0 ? cells0 : cells1).push(i);
  assert.equal(Math.abs(cells0.length - cells1.length) <= 1, true);
  const [first, second] = cells0.length >= cells1.length ? [cells0, cells1] : [cells1, cells0];
  for (let k = 0; g.phase === 'play'; k++) {
    G.act(g, g.order[0], { type: 'place', cell: first[k] });
    if (g.phase !== 'play') break;
    G.act(g, g.order[1], { type: 'place', cell: second[k] });
  }
  assert.equal(g.winner, null);
  assert.match(g.log.at(-1), /引き分け/);
  const v = G.view(g, null);
  assert.equal(v.me, null);
  assert.deepEqual(G.view(g, g.players[0]).board, v.board);
});

test('CPU 同士で最後まで遊んで必ず終わり、でたらめに置く人には負けない', () => {
  for (let s = 0; s < 20; s++) {
    const rng = seededRng(100 + s);
    const g = G.setup(makePlayers(2), rng, { size: G.SIZES[s % 3] });
    while (g.phase === 'play') {
      const p = g.order[g.turnIdx];
      G.act(g, p, G.bot(g, p, rng));
    }
    assert.ok(g.moves.length <= g.board.length);
    G.act(g, g.players[0], { type: 'restart' });
    assert.equal(g.phase, 'play');
  }
  let lost = 0;
  for (let s = 0; s < 20; s++) {
    const rng = seededRng(300 + s);
    const g = G.setup(makePlayers(2), rng);
    const [r] = g.players;
    while (g.phase === 'play') {
      const p = g.order[g.turnIdx];
      let a;
      if (p === r) {
        const free = g.board.map((x, i) => (x < 0 ? i : -1)).filter(i => i >= 0);
        a = { type: 'place', cell: free[Math.floor(rng() * free.length)] };
      } else a = G.bot(g, p, rng);
      G.act(g, p, a);
    }
    if (g.winner !== g.players[1]) lost++;
  }
  assert.equal(lost, 0);
});

test('CPU は自分の4つを5つにし、相手の4つは止める', () => {
  const g = G.setup(makePlayers(2), seededRng(4));
  const [b, w] = g.order;
  // 黒が横に4つ（端が片方空き）。白の番で、白は止める
  g.board[at(g, 7, 3)] = 0; g.board[at(g, 7, 4)] = 0; g.board[at(g, 7, 5)] = 0; g.board[at(g, 7, 6)] = 0;
  g.board[at(g, 7, 2)] = 1;
  g.board[at(g, 0, 0)] = 1; g.board[at(g, 0, 14)] = 1; g.board[at(g, 14, 0)] = 1;
  g.moves = [1, 2, 3, 4, 5, 6, 7, 8];
  g.turnIdx = 1;
  assert.deepEqual(G.bot(g, w, seededRng(1)), { type: 'place', cell: at(g, 7, 7) });
  // 黒の番なら5つ目を置いて勝つ
  g.turnIdx = 0;
  assert.deepEqual(G.bot(g, b, seededRng(1)), { type: 'place', cell: at(g, 7, 7) });
});
