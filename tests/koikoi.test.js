import test from 'node:test';
import assert from 'node:assert/strict';
import * as K from '../games/koikoi/logic.js';
import { CARDS, yakuOf, yakuPoints } from '../games/koikoi/cards.js';
import { GameError, seededRng } from '../js/util.js';
import { makePlayers } from './sim-helpers.js';

test('札は48枚、各月4枚で、光5・タネ9・短冊10・カス24', () => {
  assert.equal(CARDS.length, 48);
  for (let m = 1; m <= 12; m++) assert.equal(CARDS.filter(c => c.m === m).length, 4);
  const n = t => CARDS.filter(c => c.type === t).length;
  assert.deepEqual([n('hikari'), n('tane'), n('tan'), n('kasu')], [5, 9, 10, 24]);
});

test('役の点', () => {
  assert.equal(yakuPoints(['1a', '3a', '8a', '11a', '12a']), 10);
  assert.equal(yakuPoints(['1a', '3a', '8a', '12a']), 8);
  assert.equal(yakuPoints(['1a', '3a', '8a', '11a']), 7);
  assert.equal(yakuPoints(['1a', '3a', '11a']), 0, '雨入りの3枚は役にならない');
  assert.equal(yakuPoints(['1a', '3a', '8a']), 5);
  assert.equal(yakuPoints(['3a', '9a']), 5, '花見で一杯');
  assert.equal(yakuPoints(['6a', '7a', '10a']), 5, '猪鹿蝶');
  assert.equal(yakuPoints(['1b', '2b', '3b']), 5, '赤短');
  assert.equal(yakuPoints(['6b', '9b', '10b']), 5, '青短');
  assert.equal(yakuPoints(['1b', '2b', '3b', '4b', '5b', '7b']), 5 + 2, '赤短＋タン6枚');
  const kasu = CARDS.filter(c => c.type === 'kasu').slice(0, 11).map(c => c.id);
  assert.equal(yakuPoints(kasu), 2);
  assert.ok(yakuOf(kasu)[0][0].startsWith('カス'));
});

function fixed(seed) {
  const g = K.setup(makePlayers(2), seededRng(seed));
  const [a, b] = g.players;
  g.turn = a;
  return { g, a, b };
}

test('同じ月を合わせて取る。2枚あれば選ぶ、3枚なら全部、なければ場に置く', () => {
  const { g, a } = fixed(1);
  g.hands[a] = ['1a', '2a', '3a', '4a', '5a', '6a', '7a', '8a'];
  g.field = ['1c', '2c', '2d', '3b', '3c', '3d', '9c', '10c'];
  g.deck = ['12b', '12c', ...g.deck.filter(x => !['12b', '12c'].includes(x))];
  assert.throws(() => K.act(g, a, { type: 'play', card: '2a' }), /選んで/);
  K.act(g, a, { type: 'play', card: '2a', target: '2d' });
  assert.deepEqual(g.taken[a].slice(0, 2), ['2a', '2d']);
  assert.ok(g.field.includes('2c'));
  assert.ok(g.field.includes('12b'), 'めくった札は合わず場へ');
  g.turn = a;
  g.phase = 'play';
  K.act(g, a, { type: 'play', card: '3a' });
  assert.ok(['3a', '3b', '3c', '3d'].every(x => g.taken[a].includes(x)), '3枚なら4枚とも取る');
});

test('役ができたら こいこい／勝負。7点以上は2倍、相手のこいこい後はさらに2倍', () => {
  const { g, a, b } = fixed(2);
  g.taken[a] = ['1a', '3a'];
  g.hands[a] = ['8a', '4c', '5c'];
  g.field = ['8c', '6c', '7c'];
  g.deck = ['11d', ...g.deck.filter(x => x !== '11d')];
  g.koi[b] = 1;
  K.act(g, a, { type: 'play', card: '8a' });
  assert.equal(g.phase, 'koikoi');
  assert.throws(() => K.act(g, b, { type: 'stop' }), /あなたの番/);
  assert.throws(() => K.act(g, a, { type: 'play', card: '4c' }), /こいこい/);
  K.act(g, a, { type: 'stop' });
  assert.equal(g.phase, 'result');
  assert.equal(g.result.points, 10, '三光5 × 相手のこいこい2');
  assert.equal(g.score[a], 10);
  K.act(g, b, { type: 'next' });
  assert.equal(g.phase, 'play');
  assert.equal(g.round, 2);
  assert.equal(g.turn, a, '勝った人が親');
});

test('不正な操作は拒否され、相手の手札・山札は view に出ない', () => {
  const { g, a, b } = fixed(3);
  const bad = [
    [b, { type: 'play', card: g.hands[b][0] }],
    [a, { type: 'play', card: g.hands[b][0] }],
    [a, { type: 'play', card: 'zz' }],
    [a, { type: 'koi' }],
    [a, { type: 'next' }],
    [a, { type: 'restart' }],
    ['stranger', { type: 'play', card: g.hands[a][0] }],
    [a, null],
  ];
  for (const [who, x] of bad) assert.throws(() => K.act(structuredClone(g), who, x), GameError, JSON.stringify(x));
  const text = JSON.stringify({ ...K.view(g, a), hand: null });
  for (const c of [...g.hands[b], ...g.deck]) assert.ok(!text.includes(`"${c}"`), `${c} が見える`);
  assert.equal(K.view(g, null).hand, null);
});

test('CPU どうしで最後まで遊んで必ず終わり、札はいつも48枚', () => {
  for (let s = 0; s < 40; s++) {
    const rng = seededRng(500 + s);
    const g = K.setup(makePlayers(2), rng, { rounds: 3 });
    let steps = 0;
    while (g.phase !== 'end') {
      assert.ok(++steps < 2000);
      if (g.phase === 'result') { K.act(g, g.players[0], { type: 'next' }, rng); continue; }
      const all = [...g.field, ...g.deck, ...g.players.flatMap(p => [...g.hands[p], ...g.taken[p]])];
      assert.equal(new Set(all).size, 48);
      const p = g.turn;
      K.act(g, p, K.bot(g, p, rng), rng);
    }
    assert.equal(g.round, 3);
    K.act(g, g.players[1], { type: 'restart' }, rng);
    assert.equal(g.phase, 'play');
  }
  assert.throws(() => K.setup(makePlayers(3), seededRng(1)), GameError);
});
