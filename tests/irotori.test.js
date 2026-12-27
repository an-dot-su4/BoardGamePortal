import test from 'node:test';
import assert from 'node:assert/strict';
import * as I from '../games/irotori/logic.js';
import { GameError, seededRng } from '../js/util.js';
import { makePlayers } from './sim-helpers.js';

function small(seed) {
  const g = I.setup(makePlayers(2), seededRng(seed), { size: 8 });
  // 4×4 の小さな盤にしてためす
  g.size = 4;
  g.color = [
    0, 1, 1, 2,
    1, 1, 3, 2,
    4, 3, 3, 2,
    4, 4, 5, 5,
  ];
  g.owner = new Array(16).fill(-1);
  g.owner[0] = 0;
  g.owner[15] = 1;
  g.turnIdx = 0;
  g.idle = 0;
  return g;
}

test('色を選ぶとつながった同じ色のマスを取りこむ。自分と相手の色は選べない', () => {
  const g = small(1);
  const [a, b] = g.players;
  assert.equal(I.gainOf(g, 0, 1), 4);
  assert.throws(() => I.act(g, a, { type: 'pick', color: 0 }), /自分の色/);
  assert.throws(() => I.act(g, a, { type: 'pick', color: 5 }), /ほかの人/);
  I.act(g, a, { type: 'pick', color: 1 });
  assert.equal(I.countOf(g, 0), 5);
  assert.equal(I.playerColor(g, 0), 1);
  assert.equal(g.turnIdx, 1);
  assert.throws(() => I.act(g, a, { type: 'pick', color: 3 }), /あなたの番/);
  // 右下（5）の隣は 2（右の列）。2 を選ぶと縦につながった3マスを取る
  I.act(g, b, { type: 'pick', color: 2 });
  assert.equal(g.last.gained, 3);
  assert.equal(I.countOf(g, 1), 4);
});

test('全部のマスが埋まるか、だれも広げられない手番が一周したら終わり', () => {
  const g = small(2);
  let steps = 0;
  while (g.phase === 'play') {
    assert.ok(++steps < 100);
    const p = g.players[g.turnIdx];
    I.act(g, p, I.bot(g, p, seededRng(steps)));
  }
  const total = I.countOf(g, 0) + I.countOf(g, 1);
  assert.ok(total === 16 || g.idle >= 2);
  assert.ok(g.winners.length >= 1);
});

test('不正な操作は拒否される', () => {
  const g = I.setup(makePlayers(3), seededRng(3));
  const p = g.players[g.turnIdx];
  const bad = [
    [p, { type: 'pick', color: -1 }],
    [p, { type: 'pick', color: 6 }],
    [p, { type: 'pick', color: 1.5 }],
    [p, { type: 'pick', color: '1' }],
    [p, { type: 'restart' }],
    [p, { type: 'paint' }],
    ['stranger', { type: 'pick', color: 0 }],
    [p, null],
  ];
  for (const [who, x] of bad) assert.throws(() => I.act(structuredClone(g), who, x), GameError, JSON.stringify(x));
  assert.throws(() => I.setup(makePlayers(5), seededRng(1)), GameError);
  assert.deepEqual(I.normalizeOptions({ size: 10 }), { size: 12 });
});

test('はじめは角どうしが別の色で、view は全員に同じ盤を見せる（隠す情報はない）', () => {
  for (const n of [2, 3, 4]) {
    const g = I.setup(makePlayers(n), seededRng(n));
    const cs = I.corners(g.size).slice(0, n);
    assert.equal(new Set(cs.map(i => g.color[i])).size, n);
    const v0 = I.view(g, g.players[0]);
    const vs = I.view(g, null);
    assert.deepEqual(v0.color, vs.color);
    assert.deepEqual(v0.owner, vs.owner);
    // 手番でない人には選べる色の情報を出さない
    const other = g.players.find(p => p !== g.players[g.turnIdx]);
    assert.equal(I.view(g, other).gains, null);
  }
});

test('CPU どうしで必ず終わり、でたらめに選ぶ人にはほぼ勝つ。もう一回もできる', () => {
  let rnd = 0;
  for (const n of [2, 3, 4]) for (const size of I.SIZES) for (let s = 0; s < 6; s++) {
    const rng = seededRng(n * 1000 + size * 10 + s);
    const g = I.setup(makePlayers(n), rng, { size });
    let steps = 0;
    while (g.phase === 'play') {
      assert.ok(++steps < 2000, '終わらない');
      const p = g.players[g.turnIdx];
      let a = I.bot(g, p, rng);
      if (p === g.players[0]) {
        const bl = I.blocked(g, 0);
        const opts = [0, 1, 2, 3, 4, 5].filter(c => !bl.has(c));
        a = { type: 'pick', color: opts[Math.floor(rng() * opts.length)] };
      }
      I.act(g, p, a, rng);
    }
    if (g.winners.includes(g.players[0])) rnd++;
    I.act(g, g.players[1], { type: 'restart' }, rng);
    assert.equal(g.phase, 'play');
    assert.equal(g.games, 2);
  }
  assert.ok(rnd <= 8, `でたらめが ${rnd} 勝`);
});
