import test from 'node:test';
import assert from 'node:assert/strict';
import * as O from '../games/odeko/logic.js';
import { GameError, seededRng } from '../js/util.js';
import { makePlayers } from './sim-helpers.js';

const total = g => g.players.reduce((x, p) => x + g.chips[p], 0) + (g.phase === 'bet' ? g.pot : 0);

test('自分の札だけ見えず、ほかの人の札は見える。勝負のあとは全部見える', () => {
  const g = O.setup(makePlayers(3), seededRng(1));
  for (const p of g.players) {
    const v = O.view(g, p);
    for (const q of v.players) {
      if (q.id === p) assert.equal(q.card, null, '自分の札は見えない');
      else assert.equal(q.card, g.card[q.id]);
    }
  }
  assert.ok(O.view(g, null).players.every(q => q.card), '観戦者には全部見える');
  while (g.phase === 'bet') O.act(g, g.turn, { type: 'call' });
  assert.equal(g.phase, 'show');
  for (const p of g.players) assert.ok(O.view(g, p).players.every(q => q.card));
});

test('レイズ・コール・おりるの流れと、いちばん強い札の人が場をもらう', () => {
  const g = O.setup(makePlayers(3), seededRng(2));
  const a = g.turn;
  g.card = { [g.players[0]]: 'S14', [g.players[1]]: 'H5', [g.players[2]]: 'D9' };
  O.act(g, a, { type: 'raise', by: 2 });
  assert.equal(g.current, 3);
  const b = g.turn;
  O.act(g, b, { type: 'call' });
  const c = g.turn;
  assert.equal(g.phase, 'bet');
  O.act(g, c, { type: 'fold' });
  assert.equal(g.phase, 'show');
  assert.equal(g.pot, 3 + 3 + 1);
  const winner = [a, b].sort((x, y) => O.rankOf(g.card[y]) - O.rankOf(g.card[x]))[0];
  assert.deepEqual(g.result.winners, [winner]);
  assert.equal(total(g), 60);
});

test('同じ強さは山分け。1人以外がおりたらその人の勝ち', () => {
  const g = O.setup(makePlayers(2), seededRng(3));
  const [x, y] = g.players;
  g.card = { [x]: 'S10', [y]: 'H10' };
  while (g.phase === 'bet') O.act(g, g.turn, { type: 'call' });
  assert.deepEqual(g.result.winners.sort(), [x, y].sort());
  assert.equal(g.chips[x], 20);
  assert.equal(g.chips[y], 20);
  O.act(g, x, { type: 'next' });
  O.act(g, g.turn, { type: 'fold' });
  assert.equal(g.result.alone, true);
});

test('不正な操作は拒否され、賭けの上限を超えられない', () => {
  const g = O.setup(makePlayers(2), seededRng(4));
  const p = g.turn;
  const other = g.players.find(q => q !== p);
  const bad = [
    [other, { type: 'call' }],
    [p, { type: 'raise', by: 0 }],
    [p, { type: 'raise', by: 4 }],
    [p, { type: 'raise', by: '1' }],
    [p, { type: 'next' }],
    [p, { type: 'restart' }],
    [p, { type: 'peek' }],
    ['stranger', { type: 'call' }],
    [p, null],
  ];
  for (const [who, x] of bad) assert.throws(() => O.act(structuredClone(g), who, x), GameError, JSON.stringify(x));
  g.chips[other] = 1; // 相手は合計2枚までしか出せない
  assert.equal(O.cap(g), 2);
  assert.throws(() => O.act(g, p, { type: 'raise', by: 2 }), /までです/);
  O.act(g, p, { type: 'raise', by: 1 });
  assert.throws(() => O.act(g, other, { type: 'raise', by: 1 }), /までです/);
});

test('CPU とでたらめで最後まで遊んで必ず終わり、チップの合計は変わらない', () => {
  for (const n of [2, 5, 8]) for (let s = 0; s < 15; s++) {
    const rng = seededRng(n * 100 + s);
    const g = O.setup(makePlayers(n), rng, { rounds: 12 });
    let steps = 0;
    while (g.phase !== 'end') {
      assert.ok(++steps < 5000);
      assert.equal(total(g), 20 * n);
      if (g.phase === 'show') { O.act(g, g.players[0], { type: 'next' }, rng); continue; }
      const p = g.turn;
      let a = O.bot(g, p, rng);
      if (p === g.players[0]) { const r = rng(); a = r < 0.3 ? { type: 'fold' } : { type: 'call' }; }
      O.act(g, p, a, rng);
    }
    assert.ok(g.players.every(p => g.chips[p] >= 0));
    O.act(g, g.players[0], { type: 'restart' }, rng);
    assert.equal(g.round, 1);
  }
  assert.throws(() => O.setup(makePlayers(1), seededRng(1)), GameError);
});
