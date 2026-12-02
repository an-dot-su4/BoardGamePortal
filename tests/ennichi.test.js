import test from 'node:test';
import assert from 'node:assert/strict';
import * as E from '../games/ennichi/logic.js';
import { GameError, seededRng } from '../js/util.js';
import { makePlayers } from './sim-helpers.js';

const C = (k, v, i = 0) => ({ id: `${k}x${v}${i}`, k, v });

test('55枚・人数ごとの手札', () => {
  assert.equal(E.makeDeck().length, 55);
  assert.equal(new Set(E.makeDeck().map(c => c.id)).size, 55);
  for (let n = 2; n <= 6; n++) assert.ok(E.handSize(n) * n <= 55);
  const g = E.setup(makePlayers(5), seededRng(1));
  for (const p of g.players) assert.equal(g.hands[p].length, 7);
});

test('点数: 1位5点・2位2点・同点・5種そろい', () => {
  const sc = E.scoreRound({
    a: [C('dango', 3), C('dango', 1, 1), C('kakigori', 2), C('kingyo', 1), C('shateki', 1), C('wataame', 1)],
    b: [C('dango', 2), C('kakigori', 2, 1)],
    c: [C('dango', 1, 2)],
  });
  assert.equal(sc.a.dango, 5);
  assert.equal(sc.b.dango, 2);
  assert.equal(sc.c.dango, 0);
  assert.equal(sc.a.kakigori, 5, '同点の1位はどちらも5点');
  assert.equal(sc.b.kakigori, 5);
  assert.equal(sc.a.all, 3);
  assert.equal(sc.a.kingyo, 5);
  assert.equal(sc.a.total, 5 + 5 + 5 + 5 + 5 + 3);
  // 1位が同点なら2位はなし
  const sc2 = E.scoreRound({ a: [C('dango', 2)], b: [C('dango', 2, 1)], c: [C('dango', 1)] });
  assert.equal(sc2.c.dango, 0);
});

test('全員が選ぶとそろって開き、手札がとなりへ回る', () => {
  const g = E.setup(makePlayers(3), seededRng(2));
  const [a, b, c] = g.players;
  const handB = g.hands[b].map(x => x.id);
  const pickA = g.hands[a][0].id;
  E.act(g, a, { type: 'pick', card: pickA });
  assert.throws(() => E.act(g, a, { type: 'pick', card: g.hands[a][1].id }), /もう選びました/);
  assert.equal(g.tableau[a].length, 0, 'まだ開かない');
  E.act(g, b, { type: 'pick', card: handB[0] });
  E.act(g, c, { type: 'pick', card: g.hands[c][0].id });
  assert.equal(g.tableau[a][0].id, pickA);
  // 1ラウンド目は左（次の人）へ: a の手札は c から来る… b の残りは c へ
  assert.deepEqual(g.hands[c].map(x => x.id), handB.slice(1));
  assert.equal(g.turnNo, 2);
});

test('ランダムに最後まで遊んで必ず終わる（2〜6人）', () => {
  for (let n = 2; n <= 6; n++) for (let seed = 1; seed <= 5; seed++) {
    const rng = seededRng(seed * 7 + n);
    const g = E.setup(makePlayers(n), rng);
    let steps = 0;
    while (g.phase !== 'end') {
      assert.ok(steps++ < 1000, '終わらない');
      if (g.phase === 'result') { E.act(g, g.players[0], { type: 'next' }, rng); continue; }
      for (const p of g.players) if (g.phase === 'pick' && !g.picked[p]) E.act(g, p, E.bot(g, p, rng), rng);
    }
    assert.equal(g.round, E.ROUNDS);
    assert.ok(g.winners.length >= 1);
    for (const p of g.players) assert.equal(g.tableau[p].length, E.handSize(n));
    E.act(g, g.players[0], { type: 'restart' }, rng);
    assert.equal(g.round, 1);
  }
});

test('不正な操作は拒否される', () => {
  const g = E.setup(makePlayers(3), seededRng(3));
  const [a, b] = g.players;
  assert.throws(() => E.act(g, a, { type: 'pick', card: g.hands[b][0].id }), /手札にない/);
  assert.throws(() => E.act(g, a, { type: 'pick', card: 5 }), GameError);
  assert.throws(() => E.act(g, a, { type: 'next' }), GameError);
  assert.throws(() => E.act(g, a, { type: 'restart' }), GameError);
  assert.throws(() => E.act(g, 'nobody', { type: 'pick', card: g.hands[a][0].id }), GameError);
  assert.throws(() => E.act(g, a, { type: 'grab' }), GameError);
});

test('ほかの人の手札と、開く前の選んだカードは view に出ない', () => {
  const g = E.setup(makePlayers(3), seededRng(4));
  const [a, b] = g.players;
  E.act(g, b, { type: 'pick', card: g.hands[b][0].id });
  const v = E.view(g, a);
  const json = JSON.stringify(v);
  for (const c of g.hands[b]) assert.ok(!json.includes(`"${c.id}"`), `${c.id} が見える`);
  assert.equal(v.players.find(p => p.id === b).picked, true);
  assert.equal(v.myPick, null);
  assert.deepEqual(E.view(g, null).hand, []);
});
