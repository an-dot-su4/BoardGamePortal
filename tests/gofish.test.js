import test from 'node:test';
import assert from 'node:assert/strict';
import * as F from '../games/gofish/logic.js';
import { GameError, seededRng } from '../js/util.js';
import { makePlayers } from './sim-helpers.js';

const C = id => ({ id, s: id[0], r: Number(id.slice(1)) });
const total = g => g.players.reduce((s, p) => s + g.hands[p].length + g.books[p].length * 4, 0) + g.pool.length;

test('配り: 2〜3人は7枚・4〜6人は5枚。札は全部で52枚', () => {
  for (let n = 2; n <= 6; n++) {
    const g = F.setup(makePlayers(n), seededRng(n));
    assert.equal(total(g), 52);
    for (const p of g.players) assert.ok(g.hands[p].length + g.books[p].length * 4 === (n <= 3 ? 7 : 5));
  }
});

test('持っていればもらえて、もう一度。なければゴーフィッシュで1枚引いて交代', () => {
  const g = F.setup(makePlayers(2), seededRng(1));
  const [a, b] = g.players;
  g.turn = a;
  g.hands[a] = ['S5', 'H9'].map(C);
  g.hands[b] = ['D5', 'C5', 'S2'].map(C);
  g.books = { [a]: [], [b]: [] };
  g.pool = ['H3', 'D7'].map(C);
  F.act(g, a, { type: 'ask', target: b, rank: 5 });
  assert.equal(g.hands[a].filter(c => c.r === 5).length, 3);
  assert.equal(g.turn, a, 'もらえたのでもう一度');
  assert.ok(g.known[a].includes(5), 'たずねた数字はみんなに知られる');
  F.act(g, a, { type: 'ask', target: b, rank: 9 });
  assert.equal(g.last.fished, true);
  assert.equal(g.hands[a].length, 5, 'うみから1枚');
  assert.equal(g.turn, b);
  assert.equal(total(g) - 0, 2 + 3 + 2 + 0, '（この場面の枚数）');
});

test('4枚そろうとブック。全部のブックができたら終わり', () => {
  const g = F.setup(makePlayers(2), seededRng(2));
  const [a, b] = g.players;
  g.turn = a;
  g.books = { [a]: [1, 2, 3, 4, 5, 6], [b]: [7, 8, 9, 10, 11, 12] };
  g.hands[a] = ['S13', 'H13', 'D13'].map(C);
  g.hands[b] = [C('C13')];
  g.pool = [];
  F.act(g, a, { type: 'ask', target: b, rank: 13 });
  assert.deepEqual(g.books[a].slice(-1), [13]);
  assert.equal(g.phase, 'end');
  assert.deepEqual(g.winners, [a]);
  F.act(g, b, { type: 'restart' });
  assert.equal(total(g), 52);
});

test('ランダムに最後まで遊んで必ず終わる（2〜6人・札の数は変わらない）', () => {
  for (let n = 2; n <= 6; n++) for (let seed = 1; seed <= 6; seed++) {
    const rng = seededRng(seed * 17 + n);
    const g = F.setup(makePlayers(n), rng);
    let steps = 0;
    while (g.phase !== 'end') {
      assert.ok(steps++ < 3000, '終わらない');
      const p = g.turn;
      assert.ok(g.hands[p].length, '手番の人は札を持っている');
      const a = rng() < 0.5 ? F.bot(g, p, rng) : { type: 'ask', target: g.players.filter(x => x !== p)[Math.floor(rng() * (n - 1))], rank: g.hands[p][0].r };
      F.act(g, p, a, rng);
      assert.equal(total(g), 52);
    }
    assert.equal(g.players.reduce((s, p) => s + g.books[p].length, 0), 13);
  }
});

test('不正な操作は拒否される', () => {
  const g = F.setup(makePlayers(3), seededRng(3));
  const p = g.turn;
  const other = g.players.find(x => x !== p);
  const missing = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13].find(r => !g.hands[p].some(c => c.r === r));
  assert.throws(() => F.act(g, other, { type: 'ask', target: p, rank: g.hands[other][0].r }), /あなたの番/);
  assert.throws(() => F.act(g, p, { type: 'ask', target: p, rank: g.hands[p][0].r }), /相手/);
  assert.throws(() => F.act(g, p, { type: 'ask', target: 'nobody', rank: g.hands[p][0].r }), /相手/);
  assert.throws(() => F.act(g, p, { type: 'ask', target: other, rank: missing }), /持っている数字/);
  assert.throws(() => F.act(g, p, { type: 'ask', target: other, rank: '5' }), GameError);
  assert.throws(() => F.act(g, p, { type: 'restart' }), GameError);
  assert.throws(() => F.act(g, 'nobody', { type: 'ask', target: p, rank: 1 }), GameError);
});

test('ほかの人の手札・うみ・引いた札は view に出ない', () => {
  const g = F.setup(makePlayers(3), seededRng(4));
  const [a, b] = g.players;
  const v = F.view(g, a);
  const json = JSON.stringify(v);
  for (const c of [...g.hands[b], ...g.pool]) assert.ok(!json.includes(`"${c.id}"`), `${c.id} が見える`);
  assert.equal(v.hand.length, g.hands[a].length);
  assert.deepEqual(F.view(g, null).hand, []);
});
