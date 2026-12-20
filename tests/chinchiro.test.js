import test from 'node:test';
import assert from 'node:assert/strict';
import * as C from '../games/chinchiro/logic.js';
import { GameError, seededRng } from '../js/util.js';
import { makePlayers } from './sim-helpers.js';

// 決まった目を順に返す rng（1〜6 を rng の値に直す）
const diceRng = faces => {
  let i = 0;
  return () => (faces[i++] - 1) / 6 + 0.01;
};

test('役の判定', () => {
  assert.deepEqual(C.handOf([1, 1, 1]), { kind: 'pinzoro' });
  assert.deepEqual(C.handOf([4, 4, 4]), { kind: 'zoro', n: 4 });
  assert.deepEqual(C.handOf([6, 4, 5]), { kind: 'shigoro' });
  assert.deepEqual(C.handOf([3, 1, 2]), { kind: 'hifumi' });
  assert.deepEqual(C.handOf([2, 5, 2]), { kind: 'me', n: 5 });
  assert.deepEqual(C.handOf([6, 6, 1]), { kind: 'me', n: 1 });
  assert.equal(C.handOf([1, 3, 5]), null);
});

function toRoll(g, ids) {
  for (const c of ids) C.act(g, c, { type: 'bet', amount: 4 });
}

test('親が2〜5の目なら子が振って比べる。役の倍率どおりにやりとり', () => {
  const g = C.setup(makePlayers(4), seededRng(1));
  const par = C.parent(g);
  const kids = g.players.filter(p => p !== par);
  // 子の順番は親の左から
  const order = [1, 2, 3].map(k => g.players[(g.parentIdx + k) % 4]);
  toRoll(g, kids);
  assert.equal(g.phase, 'roll');
  assert.throws(() => C.act(g, order[0], { type: 'roll' }), /振る番/);
  C.act(g, par, { type: 'roll' }, diceRng([3, 3, 4])); // 親: 4の目
  assert.equal(g.roller, order[0]);
  C.act(g, order[0], { type: 'roll' }, diceRng([1, 3, 5])); // 役なし → もう一回
  assert.equal(g.roller, order[0]);
  C.act(g, order[0], { type: 'roll' }, diceRng([5, 5, 6])); // 6の目 → 勝ち
  C.act(g, order[1], { type: 'roll' }, diceRng([1, 2, 3])); // ヒフミ → 2倍負け
  C.act(g, order[2], { type: 'roll' }, diceRng([2, 2, 2])); // ゾロ目 → 3倍勝ち
  assert.equal(g.phase, 'result');
  assert.equal(g.outcome[order[0]], 4);
  assert.equal(g.outcome[order[1]], -8);
  assert.equal(g.outcome[order[2]], 12);
  assert.equal(g.chips[par], C.START_CHIPS - 4 + 8 - 12);
  assert.equal(g.players.reduce((s, p) => s + g.chips[p], 0), C.START_CHIPS * 4, 'チップの合計は変わらない');
});

test('親の役で決まる: ピンゾロ5倍取り・目なし払い・ヒフミ2倍払い・同じ目は分け', () => {
  const cases = [[[1, 1, 1], -20], [[6, 6, 6], -12], [[4, 5, 6], -8], [[2, 2, 6], -4], [[3, 3, 1], 4], [[1, 2, 3], 8]];
  for (const [faces, each] of cases) {
    const g = C.setup(makePlayers(3), seededRng(2));
    const par = C.parent(g);
    toRoll(g, g.players.filter(p => p !== par));
    C.act(g, par, { type: 'roll' }, diceRng(faces));
    assert.equal(g.phase, 'result', faces.join());
    for (const c of g.players.filter(p => p !== par)) assert.equal(g.outcome[c], each, faces.join());
  }
  // 3回振っても役なし → 目なしで子全員に払う
  const g = C.setup(makePlayers(3), seededRng(3));
  const par = C.parent(g);
  toRoll(g, g.players.filter(p => p !== par));
  C.act(g, par, { type: 'roll' }, diceRng([1, 3, 5]));
  C.act(g, par, { type: 'roll' }, diceRng([2, 4, 6]));
  assert.equal(g.phase, 'roll');
  C.act(g, par, { type: 'roll' }, diceRng([1, 4, 6]));
  assert.equal(g.rolls[par].hand.kind, 'none');
  assert.equal(g.phase, 'result');
  // 同じ目は引き分け
  const g2 = C.setup(makePlayers(2), seededRng(4));
  const p2 = C.parent(g2);
  const c2 = g2.players.find(p => p !== p2);
  C.act(g2, c2, { type: 'bet', amount: 5 });
  C.act(g2, p2, { type: 'roll' }, diceRng([4, 4, 3]));
  C.act(g2, c2, { type: 'roll' }, diceRng([3, 1, 1]));
  assert.equal(g2.outcome[c2], 0);
});

test('不正な操作は拒否され、賭けた枚数は振る前はほかの人に見えない', () => {
  const g = C.setup(makePlayers(3), seededRng(5));
  const par = C.parent(g);
  const [k1, k2] = g.players.filter(p => p !== par);
  const bad = [
    [par, { type: 'bet', amount: 3 }],
    [k1, { type: 'bet', amount: 0 }],
    [k1, { type: 'bet', amount: 11 }],
    [k1, { type: 'bet', amount: 2.5 }],
    [k1, { type: 'bet', amount: '3' }],
    [par, { type: 'roll' }],
    [k1, { type: 'next' }],
    [k1, { type: 'restart' }],
    ['stranger', { type: 'bet', amount: 1 }],
    [k1, null],
  ];
  for (const [who, a] of bad) assert.throws(() => C.act(structuredClone(g), who, a), GameError, JSON.stringify(a));
  C.act(g, k1, { type: 'bet', amount: 7 });
  assert.throws(() => C.act(g, k1, { type: 'bet', amount: 3 }), /もう賭けました/);
  assert.equal(C.view(g, k2).players.find(p => p.id === k1).bet, 0);
  assert.equal(C.view(g, null).players.find(p => p.id === k1).bet, 0);
  assert.equal(C.view(g, k1).players.find(p => p.id === k1).bet, 7);
  C.act(g, k2, { type: 'bet', amount: 2 });
  assert.equal(C.view(g, k2).players.find(p => p.id === k1).bet, 7);
});

test('CPU だけで最後まで遊んで必ず終わり、全員が同じ回数だけ親をする', () => {
  for (const n of [2, 4, 8]) for (let s = 0; s < 10; s++) {
    const rng = seededRng(n * 100 + s);
    const g = C.setup(makePlayers(n), rng, { laps: 1 + (s % 3) });
    const parents = {};
    let steps = 0;
    while (g.phase !== 'end') {
      assert.ok(++steps < 5000);
      if (g.phase === 'result') {
        parents[C.parent(g)] = (parents[C.parent(g)] || 0) + 1;
        C.act(g, g.players[0], { type: 'next' }, rng);
        continue;
      }
      const p = g.players.find(q => C.bot(g, q, rng));
      assert.ok(p, 'だれも動けない');
      C.act(g, p, C.bot(g, p, rng), rng);
    }
    assert.ok(g.players.every(p => parents[p] === 1 + (s % 3)));
    assert.equal(g.players.reduce((x, p) => x + g.chips[p], 0), C.START_CHIPS * n);
    C.act(g, g.players[0], { type: 'restart' }, rng);
    assert.equal(g.phase, 'bet');
    assert.ok(g.players.every(p => g.chips[p] === C.START_CHIPS));
  }
  assert.throws(() => C.setup(makePlayers(1), seededRng(1)), GameError);
  assert.deepEqual(C.normalizeOptions({ laps: 9 }), { laps: 1 });
});
