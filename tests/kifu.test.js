import test from 'node:test';
import assert from 'node:assert/strict';
import * as K from '../games/kifu/logic.js';
import { GameError, seededRng } from '../js/util.js';
import { makePlayers } from './sim-helpers.js';

function playAll(g, plan) {
  // plan(round, player) → 寄付する枚数
  while (g.phase !== 'end') {
    if (g.phase === 'result') { K.act(g, g.players[0], { type: 'next' }); continue; }
    for (const p of g.players) K.act(g, p, { type: 'give', n: Math.min(g.coins[p], plan(g.round, p)) });
  }
}

test('毎ラウンド5枚もらい、全員が決めたら開く', () => {
  const g = K.setup(makePlayers(3), seededRng(1));
  const [a, b, c] = g.players;
  assert.equal(g.coins[a], 5);
  assert.equal(g.target, 36);
  K.act(g, a, { type: 'give', n: 3 });
  assert.equal(g.phase, 'give');
  assert.throws(() => K.act(g, a, { type: 'give', n: 1 }), /もう決めました/);
  K.act(g, b, { type: 'give', n: 5 });
  K.act(g, c, { type: 'give', n: 0 });
  assert.equal(g.phase, 'result');
  assert.equal(g.fund, 8);
  assert.equal(g.coins[a], 2);
  K.act(g, c, { type: 'next' });
  assert.equal(g.coins[a], 7);
  assert.throws(() => K.act(g, a, { type: 'give', n: 8 }), /足りません/);
});

test('目標に届かなければ全員の負け', () => {
  const g = K.setup(makePlayers(3), seededRng(2));
  playAll(g, () => 1);
  assert.equal(g.success, false);
  assert.deepEqual(g.winners, []);
});

test('成功したら、寄付がいちばん少ない人を除いて手元がいちばん多い人の勝ち', () => {
  const g = K.setup(makePlayers(3), seededRng(3));
  const [a, b, c] = g.players;
  // a: 毎回1、b: 毎回2、c: 毎回5 → 資金 48 ≥ 36。a はいちばん少ないので勝てず、b の勝ち
  playAll(g, (r, p) => ({ [a]: 1, [b]: 2, [c]: 5 })[p]);
  assert.equal(g.success, true);
  assert.deepEqual(g.stingy, [a]);
  assert.deepEqual(g.winners, [b]);
  // 全員同じなら、だれも外れず全員の勝ち
  const g2 = K.setup(makePlayers(3), seededRng(4));
  playAll(g2, () => 2);
  assert.equal(g2.success, true);
  assert.equal(g2.winners.length, 3);
  K.act(g2, g2.players[0], { type: 'restart' });
  assert.equal(g2.round, 1);
  assert.equal(g2.wins[g2.players[0]], 1);
});

test('ランダムに最後まで遊んで必ず終わる（2〜8人・むずかしさ3つ）', () => {
  for (let n = 2; n <= 8; n++) for (const level of Object.keys(K.LEVELS)) {
    const rng = seededRng(n * 5 + level.length);
    const g = K.setup(makePlayers(n), rng, { level });
    let steps = 0;
    while (g.phase !== 'end') {
      assert.ok(steps++ < 200, '終わらない');
      if (g.phase === 'result') { K.act(g, g.players[0], { type: 'next' }, rng); continue; }
      for (const p of g.players) if (g.pledges[p] === undefined) {
        const a = rng() < 0.6 ? K.bot(g, p, rng) : { type: 'give', n: Math.floor(rng() * (g.coins[p] + 1)) };
        K.act(g, p, a, rng);
      }
      for (const p of g.players) assert.ok(g.coins[p] >= 0);
    }
    assert.equal(g.round, K.ROUNDS);
    assert.equal(g.fund, g.players.reduce((s, p) => s + g.given[p], 0));
  }
});

test('不正な操作は拒否される', () => {
  const g = K.setup(makePlayers(2), seededRng(5));
  const [a] = g.players;
  assert.throws(() => K.act(g, a, { type: 'give', n: -1 }), GameError);
  assert.throws(() => K.act(g, a, { type: 'give', n: 1.5 }), GameError);
  assert.throws(() => K.act(g, a, { type: 'give', n: '2' }), GameError);
  assert.throws(() => K.act(g, a, { type: 'next' }), GameError);
  assert.throws(() => K.act(g, a, { type: 'restart' }), GameError);
  assert.throws(() => K.act(g, 'nobody', { type: 'give', n: 0 }), GameError);
  assert.throws(() => K.act(g, a, { type: 'steal' }), GameError);
});

test('開く前のほかの人の寄付は view に出ない', () => {
  const g = K.setup(makePlayers(3), seededRng(6));
  const [a, b] = g.players;
  K.act(g, b, { type: 'give', n: 4 });
  const v = K.view(g, a);
  assert.equal(v.myPledge, null);
  assert.equal(v.history.length, 0);
  assert.ok(!JSON.stringify(v).includes('"pledges"'));
  assert.equal(v.players.find(p => p.id === b).decided, true);
  assert.equal(v.players.find(p => p.id === b).coins, 5, '開くまで手元の枚数も変わらない');
  assert.equal(K.view(g, b).myPledge, 4);
});
