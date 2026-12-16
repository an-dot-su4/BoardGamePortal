import test from 'node:test';
import assert from 'node:assert/strict';
import * as K from '../games/kaisen/logic.js';
import { GameError, seededRng } from '../js/util.js';
import { makePlayers } from './sim-helpers.js';

function ready(g) {
  for (const p of g.players) K.act(g, p, { type: 'ready' });
}

test('おまかせの置き方は船の数・長さが正しく、船どうしがくっつかない', () => {
  for (let s = 0; s < 200; s++) {
    const ships = K.randomFleet(seededRng(s));
    assert.deepEqual(ships.map(x => x.len), K.FLEET);
    const all = ships.flatMap(x => x.cells);
    assert.equal(new Set(all).size, K.TOTAL);
    for (const [i, a] of ships.entries()) for (const b of ships.slice(i + 1)) for (const x of a.cells) for (const y of b.cells) {
      const dr = Math.abs(Math.floor(x / K.SIZE) - Math.floor(y / K.SIZE));
      const dc = Math.abs((x % K.SIZE) - (y % K.SIZE));
      assert.ok(dr > 1 || dc > 1, 'くっついている');
    }
  }
});

test('全員がOKで開始。はずれで次の人、命中ならもう1回、撃沈でまわりに印', () => {
  const g = K.setup(makePlayers(3), seededRng(1));
  const [a, b, c] = g.players;
  assert.throws(() => K.act(g, a, { type: 'fire', target: b, cell: 0 }), GameError);
  K.act(g, a, { type: 'ready' });
  assert.throws(() => K.act(g, a, { type: 'shuffle' }), /取り消して/);
  K.act(g, b, { type: 'ready' });
  K.act(g, c, { type: 'ready' });
  assert.equal(g.phase, 'play');
  g.turn = a;
  g.ships[b] = [{ len: 2, cells: [0, 1], sunk: false }, { len: 4, cells: [44, 45, 46, 47], sunk: false }];
  const water = 24;
  K.act(g, a, { type: 'fire', target: b, cell: water });
  assert.equal(g.board[b][water], 'm');
  assert.equal(g.turn, b);
  g.turn = a;
  K.act(g, a, { type: 'fire', target: b, cell: 0 });
  assert.equal(g.turn, a);
  assert.equal(g.board[b][0], 'h');
  K.act(g, a, { type: 'fire', target: b, cell: 1 });
  assert.equal(g.board[b][0], 's');
  assert.equal(g.board[b][2], 'w');
  assert.equal(g.board[b][K.SIZE], 'w');
  assert.equal(g.last.result, 'sunk');
  assert.equal(g.turn, a);
});

test('不正な操作は拒否される', () => {
  const g = K.setup(makePlayers(3), seededRng(2));
  ready(g);
  const p = g.turn;
  const other = g.players.find(x => x !== p);
  const bad = [
    [other, { type: 'fire', target: p, cell: 0 }],
    [p, { type: 'fire', target: p, cell: 0 }],
    [p, { type: 'fire', target: 'nobody', cell: 0 }],
    [p, { type: 'fire', target: other, cell: -1 }],
    [p, { type: 'fire', target: other, cell: 49 }],
    [p, { type: 'fire', target: other, cell: 1.5 }],
    [p, { type: 'fire', target: other, cell: '3' }],
    [p, { type: 'restart' }],
    [p, { type: 'shuffle' }],
    ['stranger', { type: 'fire', target: other, cell: 0 }],
    [p, null],
  ];
  for (const [who, a] of bad) assert.throws(() => K.act(structuredClone(g), who, a), GameError, JSON.stringify(a));
  K.act(g, p, { type: 'fire', target: other, cell: 0 });
  const q = g.turn;
  if (q === p) assert.throws(() => K.act(g, p, { type: 'fire', target: other, cell: 0 }), /もう撃って/);
});

test('ほかの人の船の位置は view に出ない（終わったら公開）', () => {
  const g = K.setup(makePlayers(3), seededRng(3));
  ready(g);
  const [a, b] = g.players;
  const v = K.view(g, a);
  assert.ok(v.players.find(p => p.id === a).ships);
  for (const p of v.players.filter(p => p.id !== a)) assert.equal(p.ships, null);
  const spec = K.view(g, null);
  assert.ok(spec.players.every(p => p.ships === null));
  const text = JSON.stringify(v);
  assert.ok(!text.includes('cells') || v.players.filter(p => p.ships).length === 1);
  assert.equal(K.view(g, b).players.find(p => p.id === a).ships, null);
});

test('CPU だけでランダムに最後まで遊んで必ず終わり、もう一回もできる', () => {
  for (const n of [2, 3, 4, 6]) for (let s = 0; s < 15; s++) {
    const rng = seededRng(n * 100 + s);
    const g = K.setup(makePlayers(n), rng);
    let steps = 0;
    while (g.phase !== 'end') {
      assert.ok(++steps < 3000, '終わらない');
      const acted = g.players.some(p => {
        const a = K.bot(g, p, rng);
        if (!a) return false;
        K.act(g, p, a, rng);
        return true;
      });
      assert.ok(acted, 'だれも動けない');
    }
    assert.ok(g.winner);
    assert.equal(g.players.filter(p => g.alive[p]).length, 1);
    const v = K.view(g, g.players[0]);
    assert.ok(v.players.every(p => p.ships));
    K.act(g, g.players[0], { type: 'restart' }, rng);
    assert.equal(g.phase, 'place');
    assert.equal(g.games, 2);
  }
});

test('CPU はでたらめに撃つ人にほぼ勝つ', () => {
  let randomWins = 0;
  for (let s = 0; s < 60; s++) {
    const rng = seededRng(500 + s);
    const g = K.setup(makePlayers(2), rng);
    ready(g);
    const [r] = g.players;
    while (g.phase === 'play') {
      const p = g.turn;
      let a;
      if (p === r) {
        const t = g.players.find(x => x !== r);
        const free = g.board[t].map((x, i) => (x === null ? i : -1)).filter(i => i >= 0);
        a = { type: 'fire', target: t, cell: free[Math.floor(rng() * free.length)] };
      } else a = K.bot(g, p, rng);
      K.act(g, p, a, rng);
    }
    if (g.winner === r) randomWins++;
  }
  assert.ok(randomWins <= 6, `でたらめが ${randomWins} 勝`);
});
