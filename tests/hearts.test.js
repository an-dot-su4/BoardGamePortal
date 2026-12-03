import test from 'node:test';
import assert from 'node:assert/strict';
import * as H from '../games/hearts/logic.js';
import { GameError, seededRng } from '../js/util.js';
import { makePlayers } from './sim-helpers.js';

const C = id => ({ id, s: id[0], r: Number(id.slice(1)) });
const allCards = g => g.players.reduce((a, p) => a + g.hands[p].length + g.taken[p].length, 0) + g.trick.length;

function passAll(g, rng) {
  for (const p of g.players) if (!g.passes[p]) H.act(g, p, H.bot(g, p, rng), rng);
}

test('配り: 4人は13枚・3人は17枚（♦2 を抜く）。渡す向きのくり返し', () => {
  const g4 = H.setup(makePlayers(4), seededRng(1));
  for (const p of g4.players) assert.equal(g4.hands[p].length, 13);
  const g3 = H.setup(makePlayers(3), seededRng(1));
  for (const p of g3.players) assert.equal(g3.hands[p].length, 17);
  assert.ok(!g3.players.some(p => g3.hands[p].some(c => c.id === 'D2')));
  assert.deepEqual([1, 2, 3, 4, 5].map(r => H.passOffset(4, r)), [1, -1, 2, 0, 1]);
  assert.deepEqual([1, 2, 3, 4].map(r => H.passOffset(3, r)), [1, -1, 0, 1]);
});

test('3枚を左へ渡し、♣2 を持つ人から始まる', () => {
  const rng = seededRng(2);
  const g = H.setup(makePlayers(4), rng);
  const [a, b] = g.players;
  const give = g.hands[a].slice(0, 3).map(c => c.id);
  assert.throws(() => H.act(g, a, { type: 'pass', cards: give.slice(0, 2) }), /3枚/);
  H.act(g, a, { type: 'pass', cards: give });
  assert.throws(() => H.act(g, a, { type: 'pass', cards: give }), /もう/);
  passAll(g, rng);
  assert.equal(g.phase, 'play');
  for (const id of give) assert.ok(g.hands[b].some(c => c.id === id), '左の人（次の人）に届く');
  assert.ok(g.hands[g.turn].some(c => c.id === 'C2'));
  assert.deepEqual(H.legal(g, g.turn).map(c => c.id), ['C2']);
});

test('同じマークを出す・最初の回は点の札を出せない・♥ はこわれるまで最初に出せない', () => {
  const g = H.setup(makePlayers(3), seededRng(3));
  const [a, b, c] = g.players;
  g.phase = 'play';
  g.hands = { [a]: ['C2', 'H5', 'S3'].map(C), [b]: ['H9', 'S12', 'D7'].map(C), [c]: ['C9', 'H2', 'S5'].map(C) };
  g.turn = a; g.trickNo = 1; g.trick = []; g.broken = false;
  H.act(g, a, { type: 'play', card: 'C2' });
  // b は ♣ がない。最初の回なので ♥ と ♠Q は出せず ♦7 だけ
  assert.deepEqual(H.legal(g, b).map(x => x.id), ['D7']);
  assert.throws(() => H.act(g, b, { type: 'play', card: 'S12' }), /最初の回/);
  H.act(g, b, { type: 'play', card: 'D7' });
  assert.throws(() => H.act(g, c, { type: 'play', card: 'S5' }), /♣ を出して/);
  H.act(g, c, { type: 'play', card: 'C9' });
  assert.equal(g.turn, c, '♣9 が勝ち');
  // ♥ はまだ出せない
  assert.deepEqual(H.legal(g, c).map(x => x.id), ['S5']);
});

test('点数とシュート・ザ・ムーン', () => {
  const g = H.setup(makePlayers(3), seededRng(4));
  const [a, b, c] = g.players;
  g.phase = 'play';
  // 最後の回だけ残っている状態にする
  g.hands = { [a]: [C('S14')], [b]: [C('S2')], [c]: [C('S3')] };
  g.taken = { [a]: [...Array.from({ length: 13 }, (_, i) => C('H' + (i + 2))), C('S12')], [b]: [], [c]: [] };
  g.turn = a; g.trick = []; g.trickNo = 17;
  H.act(g, a, { type: 'play', card: 'S14' });
  H.act(g, b, { type: 'play', card: 'S2' });
  H.act(g, c, { type: 'play', card: 'S3' });
  assert.equal(g.result.moon, a);
  assert.equal(g.scores[a], 0);
  assert.equal(g.scores[b], 26);
});

test('ランダムに最後まで遊んで必ず終わる（3〜4人・札の数が変わらない）', () => {
  for (const n of [3, 4]) for (const limit of H.LIMITS) for (let seed = 1; seed <= 4; seed++) {
    const rng = seededRng(seed * 19 + n + limit);
    const g = H.setup(makePlayers(n), rng, { limit });
    const total = n === 3 ? 51 : 52;
    let steps = 0;
    while (g.phase !== 'end') {
      assert.ok(steps++ < 20000, '終わらない');
      if (g.phase === 'result') { H.act(g, g.players[0], { type: 'next' }, rng); continue; }
      if (g.phase === 'pass') { passAll(g, rng); continue; }
      const L = H.legal(g, g.turn);
      const a = rng() < 0.5 ? H.bot(g, g.turn, rng) : { type: 'play', card: L[Math.floor(rng() * L.length)].id };
      H.act(g, g.turn, a, rng);
      assert.equal(allCards(g), total);
    }
    assert.ok(g.players.some(p => g.scores[p] >= limit));
    assert.ok(g.winners.length >= 1);
    H.act(g, g.players[0], { type: 'restart' }, rng);
    assert.equal(g.round, 1);
  }
});

test('不正な操作は拒否される', () => {
  const rng = seededRng(5);
  const g = H.setup(makePlayers(4), rng);
  const [a, b] = g.players;
  assert.throws(() => H.act(g, a, { type: 'play', card: g.hands[a][0].id }), /出せません/);
  assert.throws(() => H.act(g, a, { type: 'pass', cards: g.hands[b].slice(0, 3).map(c => c.id) }), /手札にない/);
  assert.throws(() => H.act(g, a, { type: 'pass', cards: [g.hands[a][0].id, g.hands[a][0].id, g.hands[a][1].id] }), GameError);
  passAll(g, rng);
  const other = g.players.find(p => p !== g.turn);
  assert.throws(() => H.act(g, other, { type: 'play', card: g.hands[other][0].id }), /あなたの番/);
  assert.throws(() => H.act(g, g.turn, { type: 'next' }), GameError);
  assert.throws(() => H.act(g, g.turn, { type: 'restart' }), GameError);
  assert.throws(() => H.act(g, 'nobody', { type: 'play', card: 'C2' }), GameError);
  assert.throws(() => H.act(g, g.turn, { type: 'cheat' }), GameError);
});

test('ほかの人の手札と渡した札は view に出ない', () => {
  const rng = seededRng(6);
  const g = H.setup(makePlayers(4), rng);
  const [a, b] = g.players;
  H.act(g, b, H.bot(g, b, rng), rng);
  const v = H.view(g, a);
  const json = JSON.stringify(v);
  for (const c of g.hands[b]) assert.ok(!json.includes(`"${c.id}"`), `${c.id} が見える`);
  assert.equal(v.passed, null);
  assert.equal(v.players.find(p => p.id === b).passed, true);
  assert.deepEqual(H.view(g, null).hand, []);
});
