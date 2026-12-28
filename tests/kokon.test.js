import test from 'node:test';
import assert from 'node:assert/strict';
import * as K from '../games/kokon/logic.js';
import { THEMES, normalize } from '../games/kokon/themes.js';
import { GameError, seededRng } from '../js/util.js';
import { makePlayers } from './sim-helpers.js';

test('お題はどれも言葉が15以上あり、読みのだぶりがない', () => {
  assert.ok(THEMES.length >= 20);
  for (const t of THEMES) {
    assert.ok(t.words.length >= 15, t.name);
    assert.equal(new Set(t.words.map(normalize)).size, t.words.length, t.name);
  }
  assert.equal(normalize('リンゴ'), normalize('りんご'));
  assert.equal(normalize(' みかん '), 'みかん');
});

test('言う → みんなが判定。だめが多ければ抜け、同じ数ならOK', () => {
  const g = K.setup(makePlayers(3), seededRng(1));
  g.turn = g.players[0];
  const [a, b, c] = g.players;
  K.act(g, a, { type: 'say', word: 'りんご' });
  assert.equal(g.phase, 'vote');
  assert.throws(() => K.act(g, a, { type: 'vote', value: 'ok' }), /自分/);
  K.act(g, b, { type: 'vote', value: 'ok' });
  K.act(g, c, { type: 'vote', value: 'ng' });
  assert.equal(g.alive[a], true, '同じ数なら OK');
  assert.equal(g.turn, b);
  K.act(g, b, { type: 'say', word: 'ほげほげ' });
  K.act(g, a, { type: 'vote', value: 'ng' });
  K.act(g, c, { type: 'vote', value: 'ng' });
  assert.equal(g.alive[b], false);
  assert.equal(g.turn, c);
  // だぶり（カタカナでも）は自動ではずれ → 残りは a だけでこの回の勝ち
  K.act(g, c, { type: 'say', word: 'リンゴ' });
  assert.equal(g.alive[c], false);
  assert.equal(g.phase, 'roundEnd');
  assert.equal(g.roundWinner, a);
  assert.equal(g.score[a], 1);
  K.act(g, b, { type: 'next' });
  assert.equal(g.round, 2);
  assert.equal(g.phase, 'say');
  assert.ok(g.players.every(p => g.alive[p]));
});

test('パスで抜ける。不正な操作は拒否される', () => {
  const g = K.setup(makePlayers(2), seededRng(2));
  const p = g.turn;
  const other = g.players.find(x => x !== p);
  const bad = [
    [other, { type: 'say', word: 'りんご' }],
    [p, { type: 'say', word: '' }],
    [p, { type: 'say', word: '   ' }],
    [p, { type: 'say', word: 'あ'.repeat(21) }],
    [p, { type: 'say', word: 5 }],
    [p, { type: 'vote', value: 'ok' }],
    [p, { type: 'next' }],
    [p, { type: 'restart' }],
    ['stranger', { type: 'say', word: 'りんご' }],
    [p, null],
  ];
  for (const [who, x] of bad) assert.throws(() => K.act(structuredClone(g), who, x), GameError, JSON.stringify(x));
  K.act(g, p, { type: 'say', word: 'テスト' });
  assert.throws(() => K.act(g, other, { type: 'vote', value: 'maybe' }), GameError);
  K.act(g, other, { type: 'vote', value: 'ok' });
  K.act(g, other, { type: 'pass' });
  assert.equal(g.roundWinner, p);
});

test('判定中、だれが何に投票したかは見えない', () => {
  const g = K.setup(makePlayers(4), seededRng(3));
  const [a, b, c] = [g.turn, ...g.players.filter(x => x !== g.turn)];
  K.act(g, a, { type: 'say', word: 'みかん' });
  K.act(g, b, { type: 'vote', value: 'ng' });
  const vc = K.view(g, c);
  assert.deepEqual(vc.pending.voted, [b]);
  assert.equal(vc.pending.myVote, null);
  assert.ok(!JSON.stringify(vc).includes('"ng"'));
  assert.equal(K.view(g, b).pending.myVote, 'ng');
});

test('CPU だけで最後まで遊んで必ず終わる', () => {
  for (const n of [2, 4, 8]) for (let s = 0; s < 10; s++) {
    const rng = seededRng(n * 100 + s);
    const g = K.setup(makePlayers(n), rng, { rounds: 5 });
    let steps = 0;
    while (g.phase !== 'end') {
      assert.ok(++steps < 3000, '終わらない');
      if (g.phase === 'roundEnd') { K.act(g, g.players[0], { type: 'next' }, rng); continue; }
      const p = g.players.find(q => K.bot(g, q, rng));
      assert.ok(p, 'だれも動けない');
      K.act(g, p, K.bot(g, p, rng), rng);
    }
    assert.equal(g.round, 5);
    assert.equal(g.players.reduce((x, p) => x + g.score[p], 0) <= 5, true);
    K.act(g, g.players[0], { type: 'restart' }, rng);
    assert.equal(g.round, 1);
  }
  assert.throws(() => K.setup(makePlayers(1), seededRng(1)), GameError);
});
