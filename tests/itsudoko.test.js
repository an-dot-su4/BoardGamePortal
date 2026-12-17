import test from 'node:test';
import assert from 'node:assert/strict';
import * as I from '../games/itsudoko/logic.js';
import { GameError, seededRng } from '../js/util.js';
import { makePlayers } from './sim-helpers.js';

const words = tag => ({ when: `いつ${tag}`, where: `どこ${tag}`, who: `だれ${tag}`, what: `なに${tag}` });

test('全員が書くと人数分の文ができ、4人以上なら1つの文に同じ人の言葉が重ならない', () => {
  for (const n of [3, 4, 6, 8]) {
    const g = I.setup(makePlayers(n), seededRng(n));
    g.players.forEach((p, i) => I.act(g, p, { type: 'write', ...words(i) }, seededRng(n)));
    assert.equal(g.phase, 'vote');
    assert.equal(g.sentences.length, n);
    for (const part of I.PARTS) assert.deepEqual(g.sentences.map(s => s[part.id]).sort(), g.players.slice().sort());
    if (n >= 4) for (const s of g.sentences) assert.equal(new Set(Object.values(s)).size, 4);
  }
});

test('票が入った文の作者に1票1点。自分の票は自分の点にならない', () => {
  const g = I.setup(makePlayers(3), seededRng(1));
  const [a, b, c] = g.players;
  for (const p of g.players) I.act(g, p, { type: 'write', ...words(p) });
  g.sentences = [
    { when: a, where: b, who: c, what: a },
    { when: b, where: c, who: a, what: b },
    { when: c, where: a, who: b, what: c },
  ];
  I.act(g, a, { type: 'vote', index: 0 });
  I.act(g, b, { type: 'vote', index: 0 });
  I.act(g, c, { type: 'vote', index: 1 });
  assert.equal(g.phase, 'result');
  // 文0: a の票 → b,c に1点ずつ／b の票 → a に2点・c に1点。文1: c の票 → b に2点・a に1点
  assert.deepEqual(g.gained, { [a]: 3, [b]: 3, [c]: 2 });
  assert.match(g.log.at(-1), /いつ.*（2票）/);
});

test('不正な操作は拒否される', () => {
  const g = I.setup(makePlayers(3), seededRng(2));
  const [a, b] = g.players;
  const bad = [
    [a, { type: 'write', ...words(1), who: '' }],
    [a, { type: 'write', ...words(1), what: '   ' }],
    [a, { type: 'write', ...words(1), when: 'あ'.repeat(21) }],
    [a, { type: 'write', ...words(1), where: 5 }],
    [a, { type: 'vote', index: 0 }],
    [a, { type: 'next' }],
    [a, { type: 'restart' }],
    ['stranger', { type: 'write', ...words(1) }],
    [a, null],
  ];
  for (const [who, x] of bad) assert.throws(() => I.act(structuredClone(g), who, x), GameError, JSON.stringify(x));
  I.act(g, a, { type: 'write', ...words(1) });
  assert.throws(() => I.act(g, a, { type: 'write', ...words(1) }), /もう書きました/);
  I.act(g, b, { type: 'write', ...words(2) });
  I.act(g, g.players[2], { type: 'write', ...words(3) });
  for (const index of [-1, 3, 1.5, '0', null]) assert.throws(() => I.act(structuredClone(g), a, { type: 'vote', index }), GameError);
  I.act(g, a, { type: 'vote', index: 0 });
  assert.throws(() => I.act(g, a, { type: 'vote', index: 1 }), /もう投票/);
  assert.equal(I.cleanWord('  ねこ\u0007が\n '), 'ねこが');
});

test('書く間は他人の言葉、投票の間は作者とほかの人の票が view に出ない', () => {
  const g = I.setup(makePlayers(4), seededRng(3));
  const [a, b, c, d] = g.players;
  I.act(g, a, { type: 'write', ...words('ひみつA') });
  const vb = JSON.stringify(I.view(g, b));
  assert.ok(!vb.includes('ひみつA'));
  assert.ok(JSON.stringify(I.view(g, a)).includes('ひみつA'));
  for (const p of [b, c, d]) I.act(g, p, { type: 'write', ...words(p) });
  I.act(g, a, { type: 'vote', index: 2 });
  const v = I.view(g, b);
  assert.ok(v.sentences.every(s => s.authors === null && s.votes === null && s.voters === null));
  assert.equal(v.myVote, null);
  assert.ok(!JSON.stringify(I.view(g, null)).includes('"authors":["'));
});

test('CPU とランダムで最後まで遊んで必ず終わり、もう一回もできる', () => {
  for (const n of [3, 5, 8]) for (let s = 0; s < 10; s++) {
    const rng = seededRng(n * 50 + s);
    const g = I.setup(makePlayers(n), rng, { rounds: 1 + (s % 5) });
    let steps = 0;
    while (g.phase !== 'end') {
      assert.ok(++steps < 500);
      if (g.phase === 'result') { I.act(g, g.players[s % n], { type: 'next' }, rng); continue; }
      const p = g.players.find(q => I.bot(g, q, rng));
      assert.ok(p, 'だれも動けない');
      I.act(g, p, I.bot(g, p, rng), rng);
    }
    assert.equal(g.round, 1 + (s % 5));
    const total = g.players.reduce((x, p) => x + g.score[p], 0);
    assert.ok(total > 0);
    assert.ok(g.winners.length >= 1);
    I.act(g, g.players[0], { type: 'restart' }, rng);
    assert.equal(g.phase, 'write');
    assert.equal(g.round, 1);
    assert.ok(g.players.every(p => g.score[p] === 0));
  }
  assert.deepEqual(I.normalizeOptions({ rounds: 9 }), { rounds: 3 });
  assert.throws(() => I.setup(makePlayers(2), seededRng(1)), GameError);
});
