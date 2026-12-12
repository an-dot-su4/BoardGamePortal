import test from 'node:test';
import assert from 'node:assert/strict';
import * as O from '../games/oboete/logic.js';
import { GameError, seededRng } from '../js/util.js';
import { makePlayers } from './sim-helpers.js';

const readyAll = g => { for (const p of g.players) O.act(g, p, { type: 'ready' }); };

test('全員が「覚えた」で答える番。リレーで正しく押すとクリアして1つ増える', () => {
  const g = O.setup(makePlayers(2), seededRng(1));
  const [a, b] = g.players;
  assert.equal(g.pattern.length, O.START_LEN);
  O.act(g, a, { type: 'ready' });
  assert.equal(g.phase, 'show');
  O.act(g, b, { type: 'ready' });
  assert.equal(g.phase, 'input');
  // 1つ目は a、2つ目は b、3つ目はまた a
  assert.equal(O.answerer(g), a);
  assert.throws(() => O.act(g, b, { type: 'press', color: g.pattern[0] }), /あなたの番/);
  O.act(g, a, { type: 'press', color: g.pattern[0] });
  assert.equal(O.answerer(g), b);
  O.act(g, b, { type: 'press', color: g.pattern[1] });
  O.act(g, a, { type: 'press', color: g.pattern[2] });
  assert.equal(g.cleared, 3);
  assert.equal(g.pattern.length, 4);
  assert.equal(g.phase, 'show');
  readyAll(g);
  assert.equal(O.answerer(g), b, '次の回は答えはじめる人がずれる');
});

test('まちがえるとライフが減り、同じ並びでやり直し。ライフ0で終わり', () => {
  const g = O.setup(makePlayers(1), seededRng(2));
  const [a] = g.players;
  const pat = g.pattern.slice();
  for (let i = 0; i < O.LIVES; i++) {
    readyAll(g);
    O.act(g, a, { type: 'press', color: (g.pattern[0] + 1) % 4 });
    assert.equal(g.lives, O.LIVES - 1 - i);
    assert.deepEqual(g.pattern, pat, '並びは変わらない');
  }
  assert.equal(g.phase, 'end');
  O.act(g, a, { type: 'restart' });
  assert.equal(g.lives, O.LIVES);
});

test('CPU だけでも最後まで進み、記録が残る（1〜8人・4色と6色）', () => {
  for (let n = 1; n <= 8; n++) for (const colors of O.COLOR_COUNTS) {
    const rng = seededRng(n * 7 + colors);
    const g = O.setup(Array.from({ length: n }, (_, i) => ({ id: 'c' + i, name: 'CPU', bot: true })), rng, { colors });
    let steps = 0;
    while (g.phase !== 'end') {
      assert.ok(steps++ < 5000, '終わらない');
      let did = false;
      for (const p of g.players) { const a = O.bot(g, p, rng); if (a) { O.act(g, p, a, rng); did = true; break; } }
      assert.ok(did, 'CPU が止まった');
    }
    assert.ok(g.best >= g.cleared);
    assert.ok(g.pattern.every(c => c >= 0 && c < colors));
  }
});

test('不正な操作は拒否される', () => {
  const g = O.setup(makePlayers(2), seededRng(3));
  const [a] = g.players;
  assert.throws(() => O.act(g, a, { type: 'press', color: 0 }), /まだ答える/);
  readyAll(g);
  assert.throws(() => O.act(g, a, { type: 'press', color: 4 }), GameError);
  assert.throws(() => O.act(g, a, { type: 'press', color: '1' }), GameError);
  assert.throws(() => O.act(g, a, { type: 'ready' }), GameError);
  assert.throws(() => O.act(g, a, { type: 'restart' }), GameError);
  assert.throws(() => O.act(g, 'nobody', { type: 'press', color: 0 }), GameError);
  assert.throws(() => O.act(g, a, { type: 'peek' }), GameError);
});

test('答えている間は、まだ答えていない並びが view に出ない', () => {
  const g = O.setup(makePlayers(2), seededRng(4));
  assert.equal(O.view(g, g.players[0]).pattern.length, O.START_LEN, '見る時間は全部見える');
  readyAll(g);
  assert.deepEqual(O.view(g, g.players[0]).pattern, []);
  O.act(g, g.players[0], { type: 'press', color: g.pattern[0] });
  assert.deepEqual(O.view(g, null).pattern, [g.pattern[0]]);
});
