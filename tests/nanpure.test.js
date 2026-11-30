import test from 'node:test';
import assert from 'node:assert/strict';
import * as N from '../games/nanpure/logic.js';
import { GameError, seededRng } from '../js/util.js';
import { makePlayers } from './sim-helpers.js';

const validFull = grid => N.UNITS.every(u => new Set(u.map(i => grid[i])).size === 9 && u.every(i => grid[i] >= 1 && grid[i] <= 9));

test('問題は答えがただ1つ・答えは正しい・難しさごとのヒント数', () => {
  for (const [lv, { givens }] of Object.entries(N.LEVELS)) for (let s = 1; s <= 5; s++) {
    const { puzzle, solution } = N.makePuzzle(seededRng(s * 3), givens);
    assert.ok(validFull(solution), lv);
    assert.equal(N.solve(puzzle, 2), 1, '答えがただ1つ');
    assert.ok(puzzle.every((v, i) => !v || v === solution[i]));
    assert.ok(puzzle.filter(Boolean).length <= givens + 6, `${lv} のヒントが多すぎる`);
  }
  assert.notDeepEqual(N.makePuzzle(seededRng(1), 32).solution, N.makePuzzle(seededRng(2), 32).solution, '毎回ちがう問題');
});

test('正しい数字は入り、違う数字はライフが減る。0 で失敗', () => {
  const g = N.setup(makePlayers(2), seededRng(1), { lives: 3 });
  const [a, b] = g.players;
  const empty = g.grid.findIndex(v => !v);
  const right = g.solution[empty];
  const wrong = right === 9 ? 1 : right + 1;
  N.act(g, a, { type: 'place', cell: empty, n: wrong });
  assert.equal(g.lives, 2);
  assert.equal(g.grid[empty], 0);
  assert.equal(g.miss.by, a);
  N.act(g, b, { type: 'place', cell: empty, n: right });
  assert.equal(g.grid[empty], right);
  assert.equal(g.filled[b], 1);
  assert.throws(() => N.act(g, a, { type: 'place', cell: empty, n: right }), /埋まって/);
  const e2 = g.grid.findIndex(v => !v);
  const w2 = g.solution[e2] === 9 ? 1 : g.solution[e2] + 1;
  N.act(g, a, { type: 'place', cell: e2, n: w2 });
  N.act(g, a, { type: 'place', cell: e2, n: w2 });
  assert.equal(g.phase, 'lost');
  assert.ok(N.view(g, a).solution, '失敗したら答えを見せる');
  N.act(g, a, { type: 'restart' });
  assert.equal(g.phase, 'play');
  assert.equal(g.lives, 3);
});

test('CPU だけでも最後まで解ける（見えている盤だけで考える）', () => {
  for (const level of Object.keys(N.LEVELS)) for (let seed = 1; seed <= 3; seed++) {
    const rng = seededRng(seed * 17);
    const players = [{ id: 'c1', name: 'CPU1', bot: true }, { id: 'c2', name: 'CPU2', bot: true }];
    const g = N.setup(players, rng, { level, lives: 1 });
    let steps = 0;
    while (g.phase === 'play') {
      assert.ok(steps++ < 3000, '終わらない');
      for (const p of g.players) {
        const a = N.bot(g, p, rng);
        if (a) N.act(g, p, a, rng);
        if (g.phase !== 'play') break;
      }
    }
    assert.equal(g.phase, 'won', 'CPU はまちがえない');
    assert.ok(validFull(g.grid));
    assert.equal(g.clears, 1);
  }
});

test('人がランダムに入れても必ず終わる', () => {
  for (let n = 1; n <= 6; n++) {
    const rng = seededRng(n * 5);
    const g = N.setup(makePlayers(n), rng, { level: 'easy', lives: 5 });
    let steps = 0;
    while (g.phase === 'play') {
      assert.ok(steps++ < 2000, '終わらない');
      const p = g.players[Math.floor(rng() * n)];
      const empty = g.grid.map((v, i) => (v ? -1 : i)).filter(i => i >= 0);
      const cell = empty[Math.floor(rng() * empty.length)];
      const num = rng() < 0.8 ? g.solution[cell] : 1 + Math.floor(rng() * 9);
      N.act(g, p, { type: 'place', cell, n: num }, rng);
    }
    assert.ok(['won', 'lost'].includes(g.phase));
  }
});

test('不正な操作は拒否される', () => {
  const g = N.setup(makePlayers(2), seededRng(4));
  const [a] = g.players;
  const given = g.given.findIndex(Boolean);
  const empty = g.grid.findIndex(v => !v);
  assert.throws(() => N.act(g, a, { type: 'place', cell: given, n: 1 }), /埋まって/);
  assert.throws(() => N.act(g, a, { type: 'place', cell: 81, n: 1 }), GameError);
  assert.throws(() => N.act(g, a, { type: 'place', cell: '3', n: 1 }), GameError);
  assert.throws(() => N.act(g, a, { type: 'place', cell: empty, n: 0 }), GameError);
  assert.throws(() => N.act(g, a, { type: 'place', cell: empty, n: 10 }), GameError);
  assert.throws(() => N.act(g, a, { type: 'think' }), GameError, '人は think を使えない');
  assert.throws(() => N.act(g, a, { type: 'restart' }), GameError);
  assert.throws(() => N.act(g, 'nobody', { type: 'place', cell: empty, n: 1 }), GameError);
  assert.throws(() => N.act(g, a, { type: 'peek' }), GameError);
});

test('答えは解いている間 view に出ない', () => {
  const g = N.setup(makePlayers(2), seededRng(5));
  const v = N.view(g, g.players[0]);
  assert.equal(v.solution, null);
  assert.ok(!('solution' in v && v.solution));
  // 空いたマスの答えはどこにも入っていない
  assert.deepEqual(v.grid, g.grid);
  assert.ok(v.grid.some(x => x === 0));
  assert.equal(N.view(g, null).solution, null);
});
