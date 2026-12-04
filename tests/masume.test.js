import test from 'node:test';
import assert from 'node:assert/strict';
import * as M from '../games/masume/logic.js';
import { GameError, seededRng } from '../js/util.js';
import { makePlayers } from './sim-helpers.js';

test('役の判定', () => {
  assert.equal(M.handOf([7, 7, 7, 7, 7]), 'five');
  assert.equal(M.handOf([7, 7, 7, 7, 3]), 'four');
  assert.equal(M.handOf([7, 7, 7, 3, 3]), 'full');
  assert.equal(M.handOf([4, 6, 5, 8, 7]), 'straight');
  assert.equal(M.handOf([4, 6, 5, 9, 7]), null);
  assert.equal(M.handOf([7, 7, 7, 3, 4]), 'three');
  assert.equal(M.handOf([7, 7, 3, 3, 4]), 'twopair');
  assert.equal(M.handOf([7, 7, 2, 3, 4]), 'pair');
  assert.equal(M.handOf([7, 0, 0, 0, 7]), 'pair', '書きかけでもついている役');
  assert.equal(M.handOf([3, 4, 5, 6, 0]), null, 'ストレートは5つそろってから');
  assert.equal(M.LINES.length, 10);
  const g = Array(25).fill(0).map((_, i) => (i < 5 ? 7 : 0));
  assert.equal(M.scoreGrid(g).total, 15 + 0);
});

test('全員が書いたら次の目。25回で終わり、点の多い人の勝ち', () => {
  const rng = seededRng(1);
  const g = M.setup(makePlayers(2), rng);
  const [a, b] = g.players;
  const v = g.dice[0] + g.dice[1];
  M.act(g, a, { type: 'place', cell: 0 });
  assert.equal(g.grids[a][0], v);
  assert.throws(() => M.act(g, a, { type: 'place', cell: 1 }), /もう書きこみました/);
  assert.equal(g.rollNo, 1);
  M.act(g, b, { type: 'place', cell: 24 });
  assert.equal(g.rollNo, 2);
  assert.throws(() => M.act(g, a, { type: 'place', cell: 0 }), /もう書いてあります/);
  let k = 1;
  while (g.phase !== 'end') {
    M.act(g, a, { type: 'place', cell: k });
    M.act(g, b, { type: 'place', cell: 24 - k });
    k++;
  }
  assert.equal(k, 25);
  assert.ok(g.grids[a].every(Boolean));
  const ta = M.scoreGrid(g.grids[a]).total, tb = M.scoreGrid(g.grids[b]).total;
  assert.deepEqual(g.winners, ta === tb ? [a, b] : ta > tb ? [a] : [b]);
  M.act(g, a, { type: 'restart' }, rng);
  assert.equal(g.rollNo, 1);
  assert.ok(g.grids[a].every(x => x === 0));
});

test('ランダムに最後まで遊んで必ず終わる（1〜8人）', () => {
  for (let n = 1; n <= 8; n++) {
    const rng = seededRng(n * 3);
    const g = M.setup(makePlayers(n), rng);
    let steps = 0;
    while (g.phase !== 'end') {
      assert.ok(steps++ < 1000, '終わらない');
      for (const p of g.players) if (g.phase === 'place' && g.placed[p] === undefined) M.act(g, p, M.bot(g, p, rng), rng);
    }
    assert.equal(g.rollNo, 25);
    for (const p of g.players) assert.ok(g.grids[p].every(x => x >= 2 && x <= 12));
    assert.ok(g.winners.length >= 1);
  }
});

test('不正な操作は拒否される', () => {
  const g = M.setup(makePlayers(2), seededRng(2));
  const [a] = g.players;
  assert.throws(() => M.act(g, a, { type: 'place', cell: 25 }), GameError);
  assert.throws(() => M.act(g, a, { type: 'place', cell: -1 }), GameError);
  assert.throws(() => M.act(g, a, { type: 'place', cell: '3' }), GameError);
  assert.throws(() => M.act(g, a, { type: 'restart' }), GameError);
  assert.throws(() => M.act(g, 'nobody', { type: 'place', cell: 0 }), GameError);
  assert.throws(() => M.act(g, a, { type: 'reroll' }), GameError);
});

test('隠す情報はない（先の目は振るまで決まっていない）・観戦者も見られる', () => {
  const g = M.setup(makePlayers(2), seededRng(3));
  const v = M.view(g, null);
  assert.equal(v.me, null);
  assert.equal(v.players.length, 2);
  assert.ok(!('rolls' in g), '先の目を持たない');
});
