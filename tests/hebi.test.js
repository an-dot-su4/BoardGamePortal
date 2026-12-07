import test from 'node:test';
import assert from 'node:assert/strict';
import * as H from '../games/hebi/logic.js';
import { GameError, seededRng } from '../js/util.js';
import { makePlayers } from './sim-helpers.js';

test('盤の大きさ・スタート・岩はスタートのまわりにない', () => {
  const g2 = H.setup(makePlayers(2), seededRng(1));
  assert.equal(g2.size, 12);
  const g4 = H.setup(makePlayers(4), seededRng(1));
  assert.equal(g4.size, 14);
  for (const p of g4.players) assert.equal(H.options(g4, p).length, 4, 'はじめは四方に動ける');
  assert.ok(g4.board.some(x => x === -1), '岩がある');
});

test('伸ばすと通ったあとが残り、そこへは戻れない', () => {
  const g = H.setup(makePlayers(2), seededRng(2));
  const p = g.turn;
  const start = g.heads[p];
  H.act(g, p, { type: 'move', dir: 'right' });
  assert.equal(g.heads[p], start + 1);
  assert.equal(g.length[p], 2);
  const q = g.turn;
  assert.notEqual(q, p);
  H.act(g, q, { type: 'move', dir: H.options(g, q)[0] });
  assert.ok(!H.options(g, p).includes('left'), '来た道は壁');
  assert.throws(() => H.act(g, p, { type: 'move', dir: 'left' }), /伸ばせません/);
});

test('動けなくなったら脱落し、最後の1人が勝ち', () => {
  const g = H.setup(makePlayers(2), seededRng(3));
  const [a, b] = g.players;
  const n = g.size;
  // a を左上のすみに閉じこめる: a の頭 (0,0)、右と下を岩に
  g.board.fill(null);
  g.board[0] = 0; g.heads[a] = 0; g.board[1] = -1; g.board[n] = -1;
  g.board[5 * n + 5] = 1; g.heads[b] = 5 * n + 5;
  g.turn = b;
  H.act(g, b, { type: 'move', dir: 'up' });
  assert.equal(g.phase, 'end');
  assert.deepEqual(g.winners, [b]);
  assert.deepEqual(g.out, [a]);
  H.act(g, a, { type: 'restart' });
  assert.equal(g.phase, 'play');
  assert.equal(g.wins[b], 1);
});

test('ランダムに最後まで遊んで必ず終わる（2〜4人）', () => {
  for (let n = 2; n <= 4; n++) for (let seed = 1; seed <= 8; seed++) {
    const rng = seededRng(seed * 7 + n);
    const g = H.setup(makePlayers(n), rng);
    let steps = 0;
    while (g.phase !== 'end') {
      assert.ok(steps++ < 1000, '終わらない');
      const o = H.options(g, g.turn);
      const a = rng() < 0.5 ? H.bot(g, g.turn, rng) : { type: 'move', dir: o[Math.floor(rng() * o.length)] };
      H.act(g, g.turn, a, rng);
    }
    assert.ok(g.winners.length <= 1);
    assert.equal(g.out.length + g.winners.length, n);
  }
});

test('不正な操作は拒否される', () => {
  const g = H.setup(makePlayers(3), seededRng(4));
  const p = g.turn;
  const other = g.players.find(x => x !== p);
  assert.throws(() => H.act(g, other, { type: 'move', dir: 'up' }), /あなたの番/);
  assert.throws(() => H.act(g, p, { type: 'move', dir: 'jump' }), GameError);
  assert.throws(() => H.act(g, p, { type: 'move' }), GameError);
  assert.throws(() => H.act(g, p, { type: 'restart' }), GameError);
  assert.throws(() => H.act(g, 'nobody', { type: 'move', dir: 'up' }), GameError);
  assert.throws(() => H.act(g, p, { type: 'fly' }), GameError);
});

test('隠す情報はない（観戦者も同じ盤）', () => {
  const g = H.setup(makePlayers(2), seededRng(5));
  assert.deepEqual(H.view(g, null).board, H.view(g, g.players[0]).board);
});
