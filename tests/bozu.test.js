import test from 'node:test';
import assert from 'node:assert/strict';
import * as B from '../games/bozu/logic.js';
import { GameError, seededRng } from '../js/util.js';
import { makePlayers } from './sim-helpers.js';

const count = g => g.deck.length + g.field + g.pending + g.players.reduce((x, p) => x + g.pile[p], 0);

test('札は100枚（殿67・姫21・坊主12）で、いつも合計100枚', () => {
  const g = B.setup(makePlayers(3), seededRng(1));
  assert.equal(g.deck.length, 100);
  assert.equal(g.deck.filter(x => x === 'tono').length, 67);
  assert.equal(g.deck.filter(x => x === 'hime').length, 21);
  assert.equal(g.deck.filter(x => x === 'bozu').length, 12);
  const rng = seededRng(1);
  while (g.phase === 'play') {
    assert.equal(count(g), 100);
    B.act(g, g.turn, B.bot(g, g.turn, rng), rng);
  }
});

test('殿はめくり中、止めると自分の札。姫は場ごともらう。坊主は全部場へ', () => {
  const g = B.setup(makePlayers(2), seededRng(2));
  const [a, b] = g.players;
  g.turn = a;
  g.deck = ['tono', 'tono', 'bozu', 'tono', 'hime', 'tono', ...g.deck.slice(6)];
  assert.throws(() => B.act(g, a, { type: 'stop' }), /1枚は/);
  B.act(g, a, { type: 'draw' });
  B.act(g, a, { type: 'draw' });
  assert.equal(g.pending, 2);
  B.act(g, a, { type: 'stop' });
  assert.equal(g.pile[a], 2);
  assert.equal(g.turn, b);
  g.pile[b] = 5;
  B.act(g, b, { type: 'draw' }); // 坊主
  assert.equal(g.pile[b], 0);
  assert.equal(g.field, 6);
  assert.equal(g.turn, a);
  B.act(g, a, { type: 'draw' }); // 殿
  B.act(g, a, { type: 'draw' }); // 姫 → 場6 + めくり中1 + 姫1
  assert.equal(g.pile[a], 2 + 8);
  assert.equal(g.field, 0);
  assert.equal(g.turn, a, '姫のあとも続けられる');
});

test('不正な操作は拒否され、山の順番は view に出ない', () => {
  const g = B.setup(makePlayers(2), seededRng(3));
  const p = g.turn;
  const other = g.players.find(x => x !== p);
  const bad = [[other, { type: 'draw' }], [p, { type: 'peek' }], [p, { type: 'restart' }], ['stranger', { type: 'draw' }], [p, null]];
  for (const [who, x] of bad) assert.throws(() => B.act(structuredClone(g), who, x), GameError, JSON.stringify(x));
  const v = B.view(g, p);
  assert.equal(v.deck, undefined);
  assert.equal(v.deckCount, 100);
  assert.deepEqual(v.left, { tono: 67, hime: 21, bozu: 12 });
});

test('CPU だけで必ず終わり、でたらめに止める人より強い', () => {
  let rnd = 0;
  for (const n of [1, 2, 4, 8]) for (let s = 0; s < 20; s++) {
    const rng = seededRng(n * 100 + s);
    const g = B.setup(makePlayers(n), rng);
    let steps = 0;
    while (g.phase === 'play') {
      assert.ok(++steps < 1000);
      const p = g.turn;
      let a = B.bot(g, p, rng);
      if (n === 2 && p === g.players[0]) a = g.flips && rng() < 0.4 ? { type: 'stop' } : { type: 'draw' };
      B.act(g, p, a, rng);
    }
    assert.equal(g.deck.length, 0);
    if (n === 2 && g.winners.includes(g.players[0])) rnd++;
    B.act(g, g.players[0], { type: 'restart' }, rng);
    assert.equal(g.deck.length, 100);
  }
  assert.ok(rnd < 10, `でたらめが ${rnd}/20 勝`);
  assert.throws(() => B.setup(makePlayers(9), seededRng(1)), GameError);
});
