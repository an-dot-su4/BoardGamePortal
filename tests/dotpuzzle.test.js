import test from 'node:test';
import assert from 'node:assert/strict';
import * as D from '../games/dotpuzzle/logic.js';
import { PICTURES } from '../games/dotpuzzle/pictures.js';
import { clueOf, solvable, solveLine } from '../games/dotpuzzle/solver.js';
import { GameError, seededRng } from '../js/util.js';
import { makePlayers } from './sim-helpers.js';

const withBots = (n, bots) => makePlayers(n).map((p, i) => (i < bots ? { ...p, bot: true } : p));

test('絵はどれも 10×10 で、ヒントだけで順に解ける', () => {
  assert.equal(PICTURES.length, 10);
  for (const p of PICTURES) {
    assert.equal(p.rows.length, 10, p.name);
    assert.ok(p.rows.every(r => /^[#.]{10}$/.test(r)), p.name);
    const sol = p.rows.join('').split('').map(c => (c === '#' ? 1 : 0));
    assert.ok(solvable(sol, 10, 10), `${p.name} が解けない`);
  }
});

test('1行の解き方', () => {
  assert.deepEqual(clueOf([1, 1, 0, 1, 0, 0, 1, 1, 1]), [2, 1, 3]);
  assert.deepEqual(solveLine([5], [-1, -1, -1, -1, -1, -1, -1, -1]), [-1, -1, -1, 1, 1, -1, -1, -1]);
  assert.deepEqual(solveLine([3, 1], [-1, -1, -1, -1, -1]), [1, 1, 1, 0, 1]);
  assert.deepEqual(solveLine([], [-1, -1]), [0, 0]);
  assert.equal(solveLine([3], [-1, 0, -1, -1]), null);
});

test('正しいマスを全部塗るとクリア。まちがえるとライフが減り、0で失敗', () => {
  const g = D.setup(makePlayers(2), seededRng(1));
  const [a, b] = g.players;
  const wrong = g.solution.findIndex(x => !x);
  D.act(g, a, { type: 'fill', cell: wrong });
  assert.equal(g.cells[wrong], 2);
  assert.equal(g.lives, 2);
  assert.throws(() => D.act(g, a, { type: 'fill', cell: wrong }), /決まって/);
  const cells = g.solution.map((x, i) => (x ? i : -1)).filter(i => i >= 0);
  // ✕メモのマスは塗れない
  D.act(g, b, { type: 'mark', cell: cells[0] });
  assert.throws(() => D.act(g, a, { type: 'fill', cell: cells[0] }), /✕/);
  D.act(g, a, { type: 'mark', cell: cells[0] });
  for (const [k, c] of cells.entries()) D.act(g, k % 2 ? a : b, { type: 'fill', cell: c });
  assert.equal(g.phase, 'clear');
  assert.equal(g.contrib[a] + g.contrib[b], g.need);
  const v = D.view(g, a);
  assert.ok(v.title && v.solution);
  D.act(g, b, { type: 'next' });
  assert.equal(g.phase, 'play');
  assert.equal(g.puzzleNo, 2);
  assert.equal(g.lives, 3);

  const empties = g.solution.map((x, i) => (x ? -1 : i)).filter(i => i >= 0);
  for (const c of empties.slice(0, 3)) D.act(g, a, { type: 'fill', cell: c });
  assert.equal(g.phase, 'over');
  assert.equal(g.failed, 1);
  assert.throws(() => D.act(g, a, { type: 'fill', cell: empties[4] }), /終わりました/);
});

test('不正な操作は拒否され、答えは解き終わるまで view に出ない', () => {
  const g = D.setup(makePlayers(2), seededRng(2));
  const [a] = g.players;
  const bad = [
    [a, { type: 'fill', cell: -1 }],
    [a, { type: 'fill', cell: 100 }],
    [a, { type: 'fill', cell: 1.5 }],
    [a, { type: 'fill', cell: '3' }],
    [a, { type: 'tick' }],
    [a, { type: 'next' }],
    [a, { type: 'paint', cell: 1 }],
    ['stranger', { type: 'fill', cell: 0 }],
    [a, null],
  ];
  for (const [who, x] of bad) assert.throws(() => D.act(structuredClone(g), who, x), GameError, JSON.stringify(x));
  const v = D.view(g, a);
  assert.equal(v.solution, null);
  assert.equal(v.title, null);
  assert.equal(D.view(g, null).solution, null);
});

test('5×5 の練習はランダムでも必ずヒントだけで解ける', () => {
  for (let s = 0; s < 30; s++) {
    const g = D.setup(makePlayers(1), seededRng(s), { size: 'small' });
    assert.equal(g.w, 5);
    assert.ok(solvable(g.solution, 5, 5));
  }
});

test('CPU だけでもまちがえずに全問クリアする（ゆっくり塗る）', () => {
  for (const size of ['picture', 'small']) for (let s = 0; s < 12; s++) {
    const rng = seededRng(100 + s);
    const g = D.setup(withBots(3, 3), rng, { size, cpu: 'fast' });
    let steps = 0, ticks = 0;
    while (g.phase === 'play') {
      assert.ok(++steps < 2000);
      const p = g.players.find(q => D.bot(g, q, rng));
      assert.ok(p, 'だれも動けない');
      const a = D.bot(g, p, rng);
      if (a.type === 'tick') ticks++;
      D.act(g, p, a, rng);
    }
    assert.equal(g.phase, 'clear');
    assert.equal(g.lives, 3);
    assert.ok(ticks >= g.need * 2, '塗るまでに待つ');
    // 3人の CPU が順番に塗る
    assert.ok(g.players.every(p => g.contrib[p] > 0));
  }
  assert.deepEqual(D.normalizeOptions({ size: 'x', lives: 4, cpu: 'y' }), { size: 'picture', lives: 3, cpu: 'normal' });
  assert.throws(() => D.setup(makePlayers(7), seededRng(1)), GameError);
});
