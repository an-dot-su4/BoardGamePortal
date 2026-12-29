import test from 'node:test';
import assert from 'node:assert/strict';
import * as F from '../games/fukuwarai/logic.js';
import { GameError, seededRng } from '../js/util.js';
import { makePlayers } from './sim-helpers.js';

test('点はもとの場所に近いほど高い（ぴったり10点・離れると0点）', () => {
  assert.equal(F.partScore([0.5, 0.5], [0.5, 0.5]), 10);
  assert.equal(F.partScore([0.6, 0.5], [0.5, 0.5]), 5);
  assert.equal(F.partScore([0.9, 0.9], [0.5, 0.5]), 0);
  for (const f of F.FACES) assert.deepEqual(Object.keys(f.target).sort(), F.PARTS.map(p => p.id).sort());
});

test('全員が6つ置いたら見せ合い、点を数える。置いた場所はそれまで自分にも見えない', () => {
  const g = F.setup(makePlayers(2), seededRng(1));
  const [a, b] = g.players;
  const t = F.FACES[g.face].target;
  for (const part of F.PARTS) F.act(g, a, { type: 'place', x: t[part.id][0], y: t[part.id][1] });
  assert.equal(g.phase, 'place');
  const va = F.view(g, a);
  assert.equal(va.myCount, 6);
  assert.ok(va.players.every(p => p.placed === null), '置いた場所は見えない');
  assert.equal(va.target, null, 'もとの場所もまだ見えない');
  assert.throws(() => F.act(g, a, { type: 'place', x: 0.5, y: 0.5 }), /全部置きました/);
  for (let k = 0; k < 6; k++) F.act(g, b, { type: 'place', x: 0.05, y: 0.95 });
  assert.equal(g.phase, 'reveal');
  assert.equal(g.scores[a].sum, 60);
  assert.ok(g.scores[b].sum < 10);
  const v = F.view(g, b);
  assert.ok(v.players.every(p => p.placed && p.placed.length === 6));
  assert.ok(v.target);
  F.act(g, b, { type: 'next' });
  assert.equal(g.round, 2);
  assert.equal(g.phase, 'place');
  assert.notEqual(g.face, g.faceOrder[0], '次は別の顔');
});

test('不正な操作は拒否される', () => {
  const g = F.setup(makePlayers(2), seededRng(2));
  const [a] = g.players;
  const bad = [
    [a, { type: 'place', x: -0.1, y: 0.5 }],
    [a, { type: 'place', x: 0.5, y: 1.2 }],
    [a, { type: 'place', x: '0.5', y: 0.5 }],
    [a, { type: 'place', x: NaN, y: 0.5 }],
    [a, { type: 'place' }],
    [a, { type: 'next' }],
    [a, { type: 'restart' }],
    ['stranger', { type: 'place', x: 0.5, y: 0.5 }],
    [a, null],
  ];
  for (const [who, x] of bad) assert.throws(() => F.act(structuredClone(g), who, x), GameError, JSON.stringify(x));
  assert.throws(() => F.setup(makePlayers(9), seededRng(1)), GameError);
});

test('CPU だけで最後まで遊んで必ず終わり、CPU はでたらめより上手', () => {
  for (const n of [1, 3, 8]) for (let s = 0; s < 8; s++) {
    const rng = seededRng(n * 100 + s);
    const g = F.setup(makePlayers(n), rng, { rounds: 4 });
    let steps = 0;
    while (g.phase !== 'end') {
      assert.ok(++steps < 1000);
      if (g.phase === 'reveal') { F.act(g, g.players[0], { type: 'next' }, rng); continue; }
      const p = g.players.find(q => F.bot(g, q, rng));
      F.act(g, p, F.bot(g, p, rng), rng);
    }
    assert.equal(g.round, 4);
    assert.equal(new Set(g.history.map(x => x.face)).size, 4, '4回とも別の顔');
    F.act(g, g.players[0], { type: 'restart' }, rng);
    assert.equal(g.round, 1);
  }
  let botSum = 0, rndSum = 0;
  const rng = seededRng(9);
  for (let s = 0; s < 50; s++) {
    const g = F.setup(makePlayers(2), rng, { rounds: 1 });
    const [r, b] = g.players;
    while (g.phase === 'place') {
      if (g.placed[r].length < 6) F.act(g, r, { type: 'place', x: rng(), y: rng() });
      if (g.placed[b].length < 6) F.act(g, b, F.bot(g, b, rng));
    }
    botSum += g.scores[b].sum; rndSum += g.scores[r].sum;
  }
  assert.ok(botSum > rndSum * 2, `CPU ${botSum}・でたらめ ${rndSum}`);
});
