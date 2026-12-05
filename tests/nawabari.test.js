import test from 'node:test';
import assert from 'node:assert/strict';
import * as N from '../games/nawabari/logic.js';
import { GameError, seededRng } from '../js/util.js';
import { makePlayers } from './sim-helpers.js';

test('いちばん多く置いた人が点を取る・同数はだれも取れない・使った兵は減る', () => {
  const g = N.setup(makePlayers(3), seededRng(1));
  const [a, b, c] = g.players;
  g.values = [5, 4, 3, 2, 1];
  N.act(g, a, { type: 'plan', alloc: [5, 0, 2, 0, 0] });
  assert.equal(g.phase, 'plan', '全員そろうまで開かない');
  N.act(g, b, { type: 'plan', alloc: [3, 1, 2, 0, 0] });
  N.act(g, c, { type: 'plan', alloc: [0, 0, 0, 0, 0] });
  assert.equal(g.phase, 'result');
  assert.deepEqual(g.result.won, [a, b, null, null, null]);
  assert.equal(g.scores[a], 5);
  assert.equal(g.scores[b], 4);
  assert.equal(g.army[a], N.ARMY - 7);
  assert.equal(g.army[c], N.ARMY);
  N.act(g, c, { type: 'next' });
  assert.equal(g.round, 2);
  assert.throws(() => N.act(g, a, { type: 'plan', alloc: [34, 0, 0, 0, 0] }), /兵が足りません/);
});

test('5ラウンドで終わり。同点なら残りの兵が多い人の勝ち', () => {
  const rng = seededRng(2);
  const g = N.setup(makePlayers(2), rng);
  const [a, b] = g.players;
  for (let r = 1; r <= N.ROUNDS; r++) {
    N.act(g, a, { type: 'plan', alloc: [0, 0, 0, 0, 0] });
    N.act(g, b, { type: 'plan', alloc: r === 1 ? [1, 0, 0, 0, 0] : [0, 0, 0, 0, 0] });
    if (g.phase === 'result') N.act(g, a, { type: 'next' }, rng);
  }
  assert.equal(g.phase, 'end');
  assert.deepEqual(g.winners, [b]);
  // 点が同じなら兵の多いほう
  const g2 = N.setup(makePlayers(2), rng);
  for (let r = 1; r <= N.ROUNDS; r++) {
    N.act(g2, g2.players[0], { type: 'plan', alloc: [0, 0, 0, 0, 0] });
    N.act(g2, g2.players[1], { type: 'plan', alloc: [0, 0, 0, 0, 0] });
    if (g2.phase === 'result') N.act(g2, g2.players[0], { type: 'next' }, rng);
  }
  assert.equal(g2.winners.length, 2);
});

test('ランダムに最後まで遊んで必ず終わる（2〜6人）', () => {
  for (let n = 2; n <= 6; n++) for (let seed = 1; seed <= 10; seed++) {
    const rng = seededRng(seed * 11 + n);
    const g = N.setup(makePlayers(n), rng);
    let steps = 0;
    while (g.phase !== 'end') {
      assert.ok(steps++ < 200, '終わらない');
      if (g.phase === 'result') { N.act(g, g.players[0], { type: 'next' }, rng); continue; }
      for (const p of g.players) if (g.phase === 'plan' && !g.orders[p]) N.act(g, p, N.bot(g, p, rng), rng);
      for (const p of g.players) assert.ok(g.army[p] >= 0);
    }
    assert.equal(g.round, N.ROUNDS);
    assert.ok(g.winners.length >= 1);
    N.act(g, g.players[0], { type: 'restart' }, rng);
    assert.equal(g.round, 1);
    assert.ok(Object.values(g.army).every(x => x === N.ARMY));
  }
});

test('不正な操作は拒否される', () => {
  const g = N.setup(makePlayers(2), seededRng(3));
  const [a] = g.players;
  assert.throws(() => N.act(g, a, { type: 'plan', alloc: [1, 2, 3] }), GameError);
  assert.throws(() => N.act(g, a, { type: 'plan', alloc: [-1, 0, 0, 0, 0] }), GameError);
  assert.throws(() => N.act(g, a, { type: 'plan', alloc: [1.5, 0, 0, 0, 0] }), GameError);
  assert.throws(() => N.act(g, a, { type: 'plan', alloc: '1,0,0,0,0' }), GameError);
  assert.throws(() => N.act(g, a, { type: 'plan', alloc: [41, 0, 0, 0, 0] }), GameError);
  N.act(g, a, { type: 'plan', alloc: [1, 0, 0, 0, 0] });
  assert.throws(() => N.act(g, a, { type: 'plan', alloc: [1, 0, 0, 0, 0] }), /もう決めました/);
  assert.throws(() => N.act(g, a, { type: 'next' }), GameError);
  assert.throws(() => N.act(g, a, { type: 'restart' }), GameError);
  assert.throws(() => N.act(g, 'nobody', { type: 'plan', alloc: [0, 0, 0, 0, 0] }), GameError);
});

test('開く前のほかの人の割り振りは view に出ない', () => {
  const g = N.setup(makePlayers(3), seededRng(4));
  const [a, b] = g.players;
  N.act(g, b, { type: 'plan', alloc: [7, 3, 0, 0, 1] });
  const v = N.view(g, a);
  assert.equal(v.result, null);
  assert.equal(v.myOrder, null);
  assert.ok(!JSON.stringify(v).includes('[7,3,0,0,1]'));
  assert.equal(v.players.find(p => p.id === b).decided, true);
  assert.deepEqual(N.view(g, b).myOrder, [7, 3, 0, 0, 1]);
});
