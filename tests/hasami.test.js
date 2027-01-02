import test from 'node:test';
import assert from 'node:assert/strict';
import * as H from '../games/hasami/logic.js';
import { GameError, seededRng } from '../js/util.js';
import { makePlayers } from './sim-helpers.js';

const at = (r, c) => r * 9 + c;
function empty(seed = 1) {
  const g = H.setup(makePlayers(2), seededRng(seed));
  g.board = new Array(81).fill(-1);
  return g;
}

test('はじめは手前の列に9枚ずつ。駒はたて・よこにまっすぐ、飛びこえずに動く', () => {
  const g = H.setup(makePlayers(2), seededRng(1));
  assert.equal(g.board.filter(x => x === 0).length, 9);
  assert.equal(g.board.filter(x => x === 1).length, 9);
  assert.ok(g.board.slice(72).every(x => x === 0));
  const p = g.order[0];
  assert.throws(() => H.act(g, p, { type: 'move', from: at(8, 0), to: at(7, 1) }), /たてかよこ/);
  assert.throws(() => H.act(g, p, { type: 'move', from: at(8, 0), to: at(8, 1) }), /たてかよこ/);
  assert.throws(() => H.act(g, p, { type: 'move', from: at(0, 0), to: at(1, 0) }), /自分の駒/);
  assert.throws(() => H.act(g, g.order[1], { type: 'move', from: at(0, 0), to: at(1, 0) }), /あなたの番/);
  H.act(g, p, { type: 'move', from: at(8, 0), to: at(1, 0) });
  assert.equal(g.board[at(1, 0)], 0);
  assert.equal(g.side, 1);
});

test('はさむと取る（何枚並んでいても）。すみはふさいで取る。自分から入ったときは取られない', () => {
  const g = empty();
  // 横に2枚の相手をはさむ
  g.board[at(4, 1)] = 1; g.board[at(4, 2)] = 1; g.board[at(4, 0)] = 0; g.board[at(6, 3)] = 0;
  g.board[at(0, 8)] = 1;
  g.side = 0;
  H.act(g, g.order[0], { type: 'move', from: at(6, 3), to: at(4, 3) });
  assert.deepEqual(g.last.got.sort((a, b) => a - b), [at(4, 1), at(4, 2)]);
  assert.equal(g.taken[0], 2);
  // 自分から相手の間に入っても取られない
  const h = empty(2);
  h.board[at(3, 3)] = 0; h.board[at(3, 5)] = 0; h.board[at(6, 4)] = 1; h.board[at(8, 8)] = 0;
  h.side = 1;
  H.act(h, h.order[1], { type: 'move', from: at(6, 4), to: at(3, 4) });
  assert.equal(h.board[at(3, 4)], 1);
  assert.equal(h.taken[0], 0);
  // すみ
  const k = empty(3);
  k.board[at(0, 0)] = 1; k.board[at(0, 1)] = 0; k.board[at(5, 0)] = 0; k.board[at(8, 8)] = 1;
  k.side = 0;
  H.act(k, k.order[0], { type: 'move', from: at(5, 0), to: at(1, 0) });
  assert.ok(k.last.got.includes(at(0, 0)));
});

test('決めた枚数を取ったら勝ち。動かせなくなったら負け', () => {
  const g = H.setup(makePlayers(2), seededRng(4), { goal: 3 });
  assert.equal(g.goal, 3);
  g.board = new Array(81).fill(-1);
  g.board[at(4, 1)] = 1; g.board[at(4, 2)] = 1; g.board[at(4, 3)] = 1; g.board[at(4, 0)] = 0; g.board[at(6, 4)] = 0; g.board[at(0, 8)] = 1;
  g.side = 0;
  H.act(g, g.order[0], { type: 'move', from: at(6, 4), to: at(4, 4) });
  assert.equal(g.phase, 'end');
  assert.equal(g.winner, g.order[0]);
  H.act(g, g.order[1], { type: 'restart' });
  assert.equal(g.phase, 'play');
  // 後手の駒が1枚だけで、すみに閉じこめられて動けない
  const h = empty(5);
  h.board[at(0, 0)] = 1; h.board[at(1, 0)] = 0; h.board[at(0, 2)] = 0; h.board[at(8, 8)] = 0;
  h.side = 0;
  H.act(h, h.order[0], { type: 'move', from: at(0, 2), to: at(0, 1) });
  assert.equal(h.phase, 'end');
  assert.equal(h.winner, h.order[0]);
});

test('不正な操作は拒否され、view は全員に同じ盤（隠す情報はない）', () => {
  const g = H.setup(makePlayers(2), seededRng(6));
  const p = g.order[0];
  const bad = [
    [p, { type: 'move', from: -1, to: 0 }],
    [p, { type: 'move', from: at(8, 0), to: 81 }],
    [p, { type: 'move', from: '72', to: 63 }],
    [p, { type: 'move' }],
    [p, { type: 'restart' }],
    ['stranger', { type: 'move', from: at(8, 0), to: at(7, 0) }],
    [p, null],
  ];
  for (const [who, x] of bad) assert.throws(() => H.act(structuredClone(g), who, x), GameError, JSON.stringify(x));
  assert.deepEqual(H.view(g, g.players[0]).board, H.view(g, null).board);
  assert.throws(() => H.setup(makePlayers(3), seededRng(1)), GameError);
  assert.deepEqual(H.normalizeOptions({ goal: 4 }), { goal: 5 });
});

test('CPU どうしで必ず終わり、でたらめに動かす人には負けない', () => {
  let lost = 0;
  for (let s = 0; s < 8; s++) {
    const rng = seededRng(700 + s);
    const g = H.setup(makePlayers(2), rng, { goal: 3 });
    const randomSide = s % 2 ? g.players[0] : null;
    while (g.phase === 'play') {
      const p = g.order[g.side];
      let a = H.bot(g, p, rng);
      if (p === randomSide) { const ms = H.allMoves(g.board, g.side); const [from, to] = ms[Math.floor(rng() * ms.length)]; a = { type: 'move', from, to }; }
      H.act(g, p, a);
    }
    assert.ok(g.plies <= H.MAX_PLIES);
    if (randomSide && g.winner === randomSide) lost++;
  }
  assert.equal(lost, 0);
});
