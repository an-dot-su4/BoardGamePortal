import test from 'node:test';
import assert from 'node:assert/strict';
import * as K from '../games/kabu/logic.js';
import { GameError, seededRng } from '../js/util.js';
import { makePlayers } from './sim-helpers.js';

test('配りとはじめの状態', () => {
  const g = K.setup(makePlayers(3), seededRng(1));
  for (const p of g.players) {
    assert.equal(g.rumors[p].length, 2);
    assert.equal(K.worth(g, p), K.START_CASH);
  }
  assert.ok(g.news);
  assert.equal(g.turn, g.order[0]);
});

test('売りが先・買いはお金の範囲で。全員が終わるとうわさとニュースの合計で株価が動く', () => {
  const g = K.setup(makePlayers(2), seededRng(2));
  const [a, b] = g.order;
  g.rumors[a] = [{ c: 'A', d: 3 }, { c: 'B', d: -2 }];
  g.rumors[b] = [{ c: 'A', d: 1 }, { c: 'C', d: 4 }];
  g.news = { c: 'D', d: -1 };
  assert.throws(() => K.act(g, a, { type: 'trade', orders: { A: 11 } }), /お金が足りません/);
  assert.throws(() => K.act(g, a, { type: 'trade', orders: { A: -1 } }), /持っていません/);
  K.act(g, a, { type: 'trade', orders: { A: 10 } });
  assert.equal(g.cash[a], 0);
  assert.equal(g.shares[a].A, 10);
  assert.equal(g.turn, b);
  K.act(g, b, { type: 'trade', orders: { C: 5 } });
  assert.equal(g.phase, 'result');
  assert.deepEqual(g.price, { A: 14, B: 8, C: 14, D: 9 });
  assert.equal(K.worth(g, a), 140);
  K.act(g, b, { type: 'next' });
  assert.equal(g.round, 2);
  // 売ったお金で買える
  g.turn = g.order[0];
  const p = g.turn;
  g.cash[p] = 0; g.shares[p] = { A: 10, B: 0, C: 0, D: 0 };
  g.price = { A: 10, B: 10, C: 5, D: 10 };
  K.act(g, p, { type: 'trade', orders: { A: -10, C: 20 } });
  assert.equal(g.shares[p].C, 20);
  assert.equal(g.cash[p], 0);
});

test('株価は 1〜50 の間', () => {
  const g = K.setup(makePlayers(2), seededRng(3));
  g.price.A = 2; g.price.B = 49;
  for (const p of g.players) g.rumors[p] = [{ c: 'A', d: -4 }, { c: 'B', d: 4 }];
  g.news = { c: 'C', d: 1 };
  for (const p of g.order) K.act(g, p, { type: 'trade', orders: {} });
  assert.equal(g.price.A, 1);
  assert.equal(g.price.B, 50);
});

test('ランダムに最後まで遊んで必ず終わる（2〜6人）', () => {
  for (let n = 2; n <= 6; n++) for (const rounds of K.ROUND_COUNTS) {
    const rng = seededRng(n * 13 + rounds);
    const g = K.setup(makePlayers(n), rng, { rounds });
    let steps = 0;
    while (g.phase !== 'end') {
      assert.ok(steps++ < 500, '終わらない');
      if (g.phase === 'result') { K.act(g, g.players[0], { type: 'next' }, rng); continue; }
      K.act(g, g.turn, K.bot(g, g.turn, rng), rng);
      for (const p of g.players) {
        assert.ok(g.cash[p] >= 0);
        for (const c of Object.values(g.shares[p])) assert.ok(c >= 0);
      }
    }
    assert.equal(g.round, rounds);
    assert.ok(g.winners.length >= 1);
    K.act(g, g.players[0], { type: 'restart' }, rng);
    assert.equal(g.round, 1);
  }
});

test('不正な操作は拒否される', () => {
  const g = K.setup(makePlayers(3), seededRng(4));
  const me = g.turn;
  const other = g.order[1];
  assert.throws(() => K.act(g, other, { type: 'trade', orders: {} }), /あなたの番/);
  assert.throws(() => K.act(g, me, { type: 'trade', orders: { A: 1.5 } }), GameError);
  assert.throws(() => K.act(g, me, { type: 'trade', orders: { A: '3' } }), GameError);
  assert.throws(() => K.act(g, me, { type: 'trade', orders: { Z: 1 } }), GameError);
  assert.throws(() => K.act(g, me, { type: 'trade', orders: null }), GameError);
  assert.throws(() => K.act(g, me, { type: 'next' }), GameError);
  assert.throws(() => K.act(g, me, { type: 'restart' }), GameError);
  assert.throws(() => K.act(g, 'nobody', { type: 'trade', orders: {} }), GameError);
  assert.throws(() => K.act(g, me, { type: 'steal' }), GameError);
});

test('ほかの人のうわさは取引中の view に出ない（ラウンドの終わりに開く）', () => {
  const g = K.setup(makePlayers(3), seededRng(5));
  const [a, b] = g.players;
  const v = K.view(g, a);
  assert.deepEqual(v.myRumors, g.rumors[a]);
  assert.equal(v.result, null);
  assert.ok(!JSON.stringify(v).includes(JSON.stringify(g.rumors[b])));
  assert.deepEqual(K.view(g, null).myRumors, []);
  for (const p of g.order) K.act(g, p, { type: 'trade', orders: {} });
  assert.deepEqual(K.view(g, a).result.rumors[b], g.rumors[b]);
});
