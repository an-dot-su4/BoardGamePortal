import test from 'node:test';
import assert from 'node:assert/strict';
import * as R from '../games/reversi/logic.js';
import { GameError, seededRng } from '../js/util.js';
import { makePlayers } from './sim-helpers.js';

test('人数ごとの盤とはじめの石。だれでもはじめは置ける', () => {
  for (let n = 2; n <= 4; n++) {
    const g = R.setup(makePlayers(n), seededRng(n));
    assert.equal(g.size, R.sizeFor(n));
    const c = R.counts(g);
    assert.ok(c.every(x => x === c[0] && x > 0), '全員同じ数');
    for (const p of g.players) assert.ok(R.moves(g, p).length > 0, `${n}人: ${p} が置けない`);
  }
});

test('はさんだ石が自分の色になる（ほかの人ならだれの色でも）', () => {
  const n = 8;
  const board = Array(n * n).fill(-1);
  // 0 _ 1 2 0 の並び（行 0）。0 が 1 に置くと 1・2 の石をはさむ
  board[0] = 0; board[2] = 1; board[3] = 2; board[4] = 0;
  assert.deepEqual(R.flipsAt(board, n, 1, 0).sort(), [2, 3]);
  assert.deepEqual(R.flipsAt(board, n, 5, 3), [], '自分の石がなければはさめない');
  assert.deepEqual(R.flipsAt(board, n, 5, 1).sort(), [3, 4], '左へ 0・2 の石をはさむ');
});

test('置くと返り、置けないところは拒否される。全部うまれば終わり', () => {
  const g = R.setup(makePlayers(2), seededRng(1));
  const p = g.turn;
  const m = R.moves(g, p);
  const before = R.counts(g)[g.players.indexOf(p)];
  R.act(g, p, { type: 'place', cell: m[0] });
  assert.ok(R.counts(g)[g.players.indexOf(p)] >= before + 2);
  assert.notEqual(g.turn, p);
  const q = g.turn;
  const bad = g.board.findIndex((v, i) => v === -1 && !R.moves(g, q).includes(i));
  assert.throws(() => R.act(g, q, { type: 'place', cell: bad }), /置けません/);
  assert.throws(() => R.act(g, q, { type: 'place', cell: m[0] }), /置けません/, 'もう石がある');
});

test('置けない人は自動でパス。だれも置けなければ終わり', () => {
  const g = R.setup(makePlayers(2), seededRng(2));
  const [a, b] = g.players;
  const n = g.size;
  g.board.fill(-1);
  // a の石と b の石が1つずつ、a が b をはさんで置ける形 → 置いたら b の石がなくなり終わり
  g.board[0] = 0; g.board[1] = 1;
  g.turn = a;
  R.act(g, a, { type: 'place', cell: 2 });
  assert.equal(g.phase, 'end');
  assert.deepEqual(g.winners, [a]);
  R.act(g, b, { type: 'restart' });
  assert.equal(g.phase, 'play');
  assert.equal(g.wins[a], 1);
  assert.equal(n, 8);
});

test('ランダムに最後まで遊んで必ず終わる（2〜4人）', () => {
  for (let n = 2; n <= 4; n++) for (let seed = 1; seed <= 8; seed++) {
    const rng = seededRng(seed * 13 + n);
    const g = R.setup(makePlayers(n), rng);
    let steps = 0;
    while (g.phase !== 'end') {
      assert.ok(steps++ < 200, '終わらない');
      const m = R.moves(g, g.turn);
      assert.ok(m.length, '手番の人は置けるはず');
      const a = rng() < 0.5 ? R.bot(g, g.turn, rng) : { type: 'place', cell: m[Math.floor(rng() * m.length)] };
      R.act(g, g.turn, a, rng);
    }
    assert.ok(g.winners.length >= 1);
    for (const p of g.players) assert.equal(R.moves(g, p).length, 0, '終わったら、だれも置けない');
  }
});

test('不正な操作は拒否される', () => {
  const g = R.setup(makePlayers(3), seededRng(3));
  const p = g.turn;
  const other = g.players.find(x => x !== p);
  assert.throws(() => R.act(g, other, { type: 'place', cell: R.moves(g, p)[0] }), /あなたの番/);
  assert.throws(() => R.act(g, p, { type: 'place', cell: -1 }), GameError);
  assert.throws(() => R.act(g, p, { type: 'place', cell: 999 }), GameError);
  assert.throws(() => R.act(g, p, { type: 'place', cell: '5' }), GameError);
  assert.throws(() => R.act(g, p, { type: 'restart' }), GameError);
  assert.throws(() => R.act(g, 'nobody', { type: 'place', cell: 0 }), GameError);
  assert.throws(() => R.act(g, p, { type: 'pass' }), GameError, 'パスは自動');
});

test('隠す情報はない（観戦者も同じ盤）', () => {
  const g = R.setup(makePlayers(2), seededRng(4));
  assert.deepEqual(R.view(g, null).board, R.view(g, g.players[0]).board);
});
