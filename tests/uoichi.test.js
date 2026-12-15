import test from 'node:test';
import assert from 'node:assert/strict';
import * as U from '../games/uoichi/logic.js';
import { GameError, seededRng } from '../js/util.js';
import { makePlayers } from './sim-helpers.js';

test('競り人の左から順に競り、ほかが全員おりたら最高値の人が払ってもらう', () => {
  const g = U.setup(makePlayers(3), seededRng(1));
  const [a, b, c] = g.players;
  g.auctioneer = 0; // a が競り人 → b から
  g.high = 0; g.highBy = null; g.out = {};
  g.turn = b;
  const lot = g.lot;
  U.act(g, b, { type: 'bid', amount: 3 });
  assert.equal(g.turn, c);
  assert.throws(() => U.act(g, c, { type: 'bid', amount: 3 }), /高く/);
  U.act(g, c, { type: 'bid', amount: 5 });
  assert.equal(g.turn, a);
  U.act(g, a, { type: 'pass' });
  assert.equal(g.turn, b);
  U.act(g, b, { type: 'pass' });
  assert.equal(g.catch[c][lot], 1);
  assert.equal(g.money[c], U.START_MONEY - 5);
  assert.equal(g.lotNo, 1);
});

test('だれも値をつけなければ流れる。お金より高くはつけられない', () => {
  const g = U.setup(makePlayers(2), seededRng(2));
  const p = g.turn;
  assert.throws(() => U.act(g, p, { type: 'bid', amount: U.START_MONEY + 1 }), /お金が足りません/);
  U.act(g, p, { type: 'pass' });
  U.act(g, g.turn, { type: 'pass' });
  assert.equal(g.last.by, null);
  assert.equal(g.lotNo, 1);
});

test('点数: 同じ魚 1=1・2=3・3=6・4=10、残りのお金は5文で1点', () => {
  const g = U.setup(makePlayers(2), seededRng(3));
  const [a] = g.players;
  g.catch[a] = { maguro: 4, tai: 2, saba: 1, ika: 0, ebi: 3 };
  g.money[a] = 12;
  assert.equal(U.scoreOf(g, a), 10 + 3 + 1 + 0 + 6 + 2);
});

test('ランダムに最後まで遊んで必ず終わる（2〜6人）', () => {
  for (let n = 2; n <= 6; n++) for (let seed = 1; seed <= 8; seed++) {
    const rng = seededRng(seed * 11 + n);
    const g = U.setup(makePlayers(n), rng);
    let steps = 0;
    while (g.phase !== 'end') {
      assert.ok(steps++ < 3000, '終わらない');
      const p = g.turn;
      const a = rng() < 0.5 ? U.bot(g, p, rng) : (rng() < 0.5 && g.high < g.money[p] ? { type: 'bid', amount: g.high + 1 + Math.floor(rng() * Math.min(3, g.money[p] - g.high)) } : { type: 'pass' });
      U.act(g, p, a, rng);
      for (const q of g.players) assert.ok(g.money[q] >= 0);
    }
    assert.equal(g.lotNo, U.LOTS);
    const bought = g.players.reduce((s, p) => s + Object.values(g.catch[p]).reduce((x, y) => x + y, 0), 0);
    assert.ok(bought <= U.LOTS);
    U.act(g, g.players[0], { type: 'restart' }, rng);
    assert.equal(g.lotNo, 0);
  }
});

test('不正な操作は拒否される', () => {
  const g = U.setup(makePlayers(3), seededRng(4));
  const p = g.turn;
  const other = g.players.find(x => x !== p);
  assert.throws(() => U.act(g, other, { type: 'bid', amount: 1 }), /あなたの番/);
  assert.throws(() => U.act(g, p, { type: 'bid', amount: 0 }), GameError);
  assert.throws(() => U.act(g, p, { type: 'bid', amount: 1.5 }), GameError);
  assert.throws(() => U.act(g, p, { type: 'bid', amount: '3' }), GameError);
  assert.throws(() => U.act(g, p, { type: 'restart' }), GameError);
  assert.throws(() => U.act(g, 'nobody', { type: 'pass' }), GameError);
  assert.throws(() => U.act(g, p, { type: 'steal' }), GameError);
});

test('残りの箱の順番は view に出ない（種類ごとの数だけ）', () => {
  const g = U.setup(makePlayers(2), seededRng(5));
  const v = U.view(g, g.players[0]);
  assert.ok(!('deck' in v));
  const total = Object.values(v.remaining).reduce((a, b) => a + b, 0);
  assert.equal(total, U.LOTS - 1);
});
