import test from 'node:test';
import assert from 'node:assert/strict';
import * as L from '../games/ludo/logic.js';
import { GameError, seededRng } from '../js/util.js';
import { makePlayers } from './sim-helpers.js';

// 決まった目を出す rng（1〜6 → その目）
const dieRng = (...faces) => { let i = 0; return () => (faces[i++ % faces.length] - 1) / 6 + 0.01; };

test('コースは52マス・重なりなし。色ごとのスタートと通路', () => {
  assert.equal(L.PATH.length, 52);
  assert.equal(new Set(L.PATH.map(x => x.join(','))).size, 52);
  for (let i = 1; i < 52; i++) {
    const [a, b] = [L.PATH[i - 1], L.PATH[i]];
    assert.ok(Math.abs(a[0] - b[0]) + Math.abs(a[1] - b[1]) <= 2, `${i} がとなりでない`);
  }
  assert.equal(L.trackIndex(1, 0), 13);
  assert.equal(L.trackIndex(0, 51), null, '通路はコースではない');
  assert.equal(L.GOAL, 56);
});

test('6 でないと巣から出られない。6 はもう1回振れる', () => {
  const g = L.setup(makePlayers(2), seededRng(1));
  const p = g.turn;
  L.act(g, p, { type: 'roll' }, dieRng(3));
  assert.equal(g.phase, 'roll', '動かせないので次の人へ');
  assert.notEqual(g.turn, p);
  const q = g.turn;
  L.act(g, q, { type: 'roll' }, dieRng(6));
  assert.equal(g.phase, 'move');
  assert.deepEqual(L.movable(g, q, 6), [0, 1, 2, 3]);
  L.act(g, q, { type: 'move', piece: 0 });
  assert.equal(g.pieces[q][0], 0);
  assert.equal(g.turn, q, '6 なのでもう1回');
  L.act(g, q, { type: 'roll' }, dieRng(4));
  L.act(g, q, { type: 'move', piece: 0 });
  assert.equal(g.pieces[q][0], 4);
  assert.equal(g.turn, p);
});

test('ぴったり止まると相手を巣へ戻す。安全なマスでは戻らない', () => {
  const g = L.setup(makePlayers(2), seededRng(2)); // 赤(0) と 黄(2)
  const [a, b] = g.players;
  g.turn = a; g.phase = 'roll';
  g.pieces[a] = [10, -1, -1, -1];
  // 黄のコマを赤の 14 歩目（コース 14）に置く: 黄の歩数 = (14 - 26 + 52) % 52 = 40
  g.pieces[b] = [40, -1, -1, -1];
  L.act(g, a, { type: 'roll' }, dieRng(4));
  L.act(g, a, { type: 'move', piece: 0 });
  assert.equal(g.pieces[b][0], -1, '戻された');
  assert.equal(g.turn, a, '取ったらもう1回');
  // 安全なマス（コース 21 = ★）
  g.phase = 'roll';
  g.pieces[a] = [17, -1, -1, -1];
  g.pieces[b] = [(21 - 26 + 52) % 52, -1, -1, -1];
  L.act(g, a, { type: 'roll' }, dieRng(4));
  L.act(g, a, { type: 'move', piece: 0 });
  assert.notEqual(g.pieces[b][0], -1, '★では戻らない');
});

test('ゴールはちょうどの目で。全部入れたら勝ち', () => {
  const g = L.setup(makePlayers(2), seededRng(3), { pieces: 2 });
  const [a] = g.players;
  g.turn = a; g.phase = 'roll';
  g.pieces[a] = [L.GOAL, 53];
  L.act(g, a, { type: 'roll' }, dieRng(5));
  assert.equal(g.phase, 'roll', '多すぎて動かせない');
  g.turn = a;
  L.act(g, a, { type: 'roll' }, dieRng(3));
  L.act(g, a, { type: 'move', piece: 1 });
  assert.equal(g.phase, 'end');
  assert.deepEqual(g.winners, [a]);
  L.act(g, a, { type: 'restart' });
  assert.ok(g.pieces[a].every(s => s === -1));
  assert.equal(g.wins[a], 1);
});

test('6 が3回続くと手番終わり', () => {
  const g = L.setup(makePlayers(2), seededRng(4));
  const p = g.turn;
  g.pieces[p] = [5, 5, 5, 5];
  for (let i = 0; i < 2; i++) {
    L.act(g, p, { type: 'roll' }, dieRng(6));
    L.act(g, p, { type: 'move', piece: 0 });
  }
  L.act(g, p, { type: 'roll' }, dieRng(6));
  assert.notEqual(g.turn, p);
});

test('ランダムに最後まで遊んで必ず終わる（2〜4人）', () => {
  for (let n = 2; n <= 4; n++) for (const pieces of L.PIECE_COUNTS) for (let seed = 1; seed <= 5; seed++) {
    const rng = seededRng(seed * 13 + n + pieces);
    const g = L.setup(makePlayers(n), rng, { pieces });
    let steps = 0;
    while (g.phase !== 'end') {
      assert.ok(steps++ < 20000, '終わらない');
      L.act(g, g.turn, L.bot(g, g.turn, rng), rng);
      for (const p of g.players) assert.ok(g.pieces[p].every(s => s >= -1 && s <= L.GOAL));
    }
    assert.equal(g.winners.length, 1);
  }
});

test('不正な操作は拒否される', () => {
  const g = L.setup(makePlayers(3), seededRng(5));
  const p = g.turn;
  const other = g.players.find(x => x !== p);
  assert.throws(() => L.act(g, other, { type: 'roll' }), /あなたの番/);
  assert.throws(() => L.act(g, p, { type: 'move', piece: 0 }), /先にサイコロ/);
  L.act(g, p, { type: 'roll' }, dieRng(6));
  assert.throws(() => L.act(g, p, { type: 'roll' }), /先にコマ/);
  assert.throws(() => L.act(g, p, { type: 'move', piece: 9 }), GameError);
  assert.throws(() => L.act(g, p, { type: 'move', piece: '0' }), GameError);
  assert.throws(() => L.act(g, p, { type: 'restart' }), GameError);
  assert.throws(() => L.act(g, 'nobody', { type: 'roll' }), GameError);
  assert.throws(() => L.act(g, p, { type: 'teleport' }), GameError);
});

test('隠す情報はない（観戦者も同じ盤を見る）', () => {
  const g = L.setup(makePlayers(2), seededRng(6));
  assert.deepEqual(L.view(g, null).players, L.view(g, g.players[0]).players);
});
