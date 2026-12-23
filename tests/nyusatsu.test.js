import test from 'node:test';
import assert from 'node:assert/strict';
import * as N from '../games/nyusatsu/logic.js';
import { GameError, seededRng } from '../js/util.js';
import { makePlayers } from './sim-helpers.js';

test('いちばん大きい数を出した人が賞品をもらう。同じなら持ち越し', () => {
  const g = N.setup(makePlayers(3), seededRng(1));
  const [a, b, c] = g.players;
  g.pot = [5];
  g.prizes = [8, 2, ...g.prizes.filter(x => x !== 5 && x !== 8 && x !== 2)];
  N.act(g, a, { type: 'pick', card: 10 });
  N.act(g, b, { type: 'pick', card: 10 });
  N.act(g, c, { type: 'pick', card: 3 });
  assert.deepEqual(g.pot, [5, 8], '持ち越し');
  assert.equal(g.lastReveal.winner, null);
  assert.ok(!g.hands[a].includes(10));
  N.act(g, a, { type: 'pick', card: 1 });
  N.act(g, b, { type: 'pick', card: 2 });
  N.act(g, c, { type: 'pick', card: 13 });
  assert.deepEqual(g.won[c], [5, 8]);
  assert.equal(N.scoreOf(g, c), 13);
  assert.deepEqual(g.pot, [2]);
});

test('全員がそろうまで選び直せ、ほかの人の選んだ札は見えない', () => {
  const g = N.setup(makePlayers(3), seededRng(2));
  const [a, b] = g.players;
  N.act(g, a, { type: 'pick', card: 7 });
  N.act(g, a, { type: 'pick', card: 9 });
  assert.equal(g.picks[a], 9);
  const vb = N.view(g, b);
  assert.equal(vb.myPick, null);
  assert.equal(vb.players.find(p => p.id === a).picked, true);
  assert.equal(vb.lastReveal, null, 'まだだれの札も見えない');
  assert.equal(N.view(g, a).myPick, 9);
  // 賞品の順番は秘密（残りは並べかえて見せる）
  const rest = N.view(g, null).remainingPrizes;
  assert.deepEqual(rest, rest.slice().sort((x, y) => x - y));
  N.act(g, a, { type: 'unpick' });
  assert.equal(g.picks[a], undefined);
  assert.throws(() => N.act(g, a, { type: 'unpick' }), /まだ選んで/);
});

test('不正な操作は拒否される', () => {
  const g = N.setup(makePlayers(2), seededRng(3));
  const [a, b] = g.players;
  const bad = [
    [a, { type: 'pick', card: 0 }],
    [a, { type: 'pick', card: 14 }],
    [a, { type: 'pick', card: 2.5 }],
    [a, { type: 'pick', card: '3' }],
    [a, { type: 'restart' }],
    [a, { type: 'bid', card: 3 }],
    ['stranger', { type: 'pick', card: 3 }],
    [a, null],
  ];
  for (const [who, x] of bad) assert.throws(() => N.act(structuredClone(g), who, x), GameError, JSON.stringify(x));
  N.act(g, a, { type: 'pick', card: 4 });
  N.act(g, b, { type: 'pick', card: 5 });
  assert.throws(() => N.act(g, a, { type: 'pick', card: 4 }), /手札にない/);
});

test('13回で終わり、最後の持ち越しは無効。もう一回できる', () => {
  for (const n of [2, 3, 5]) for (let s = 0; s < 20; s++) {
    const rng = seededRng(n * 100 + s);
    const g = N.setup(makePlayers(n), rng);
    let rounds = 0;
    while (g.phase === 'bid') {
      for (const p of g.players) if (g.phase === 'bid' && g.picks[p] === undefined) N.act(g, p, N.bot(g, p, rng), rng);
      rounds++;
    }
    assert.equal(rounds, 13);
    assert.ok(g.players.every(p => g.hands[p].length === 0));
    const total = g.players.reduce((x, p) => x + N.scoreOf(g, p), 0);
    const leftover = g.lastReveal.winner ? 0 : g.lastReveal.pot.reduce((x, y) => x + y, 0);
    assert.equal(total + leftover, 91, '賞品の合計は 1+…+13=91');
    assert.ok(g.winners.length >= 1);
    N.act(g, g.players[0], { type: 'restart' }, rng);
    assert.equal(g.phase, 'bid');
    assert.equal(g.round, 1);
  }
});

test('2人なら CPU はでたらめに出す人にほぼ勝つ', () => {
  let randomWins = 0;
  for (let s = 0; s < 100; s++) {
    const rng = seededRng(900 + s);
    const g = N.setup(makePlayers(2), rng);
    const [r, b] = g.players;
    while (g.phase === 'bid') {
      const h = g.hands[r];
      N.act(g, r, { type: 'pick', card: h[Math.floor(rng() * h.length)] }, rng);
      N.act(g, b, N.bot(g, b, rng), rng);
    }
    if (g.winners.includes(r)) randomWins++;
  }
  assert.ok(randomWins < 25, `でたらめが ${randomWins} 勝`);
  assert.throws(() => N.setup(makePlayers(6), seededRng(1)), GameError);
});
