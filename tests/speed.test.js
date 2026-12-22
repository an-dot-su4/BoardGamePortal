import test from 'node:test';
import assert from 'node:assert/strict';
import * as S from '../games/speed/logic.js';
import { GameError, seededRng } from '../js/util.js';
import { makePlayers } from './sim-helpers.js';

const withBots = (n, bots) => makePlayers(n).map((p, i) => (i < bots ? { ...p, bot: true } : p));

function start(seed) {
  const g = S.setup(makePlayers(2), seededRng(seed));
  for (const p of g.players) S.act(g, p, { type: 'ready' });
  return g;
}

test('数字が1つちがえば出せる（KとAもつながる）', () => {
  assert.ok(S.fits('H5', 'S6'));
  assert.ok(S.fits('H5', 'S4'));
  assert.ok(S.fits('H13', 'C1'));
  assert.ok(S.fits('D1', 'S13'));
  assert.ok(!S.fits('H5', 'S5'));
  assert.ok(!S.fits('H5', 'S7'));
});

test('配り方と開始: 赤と黒26枚ずつ、手元4枚、せーので台に1枚ずつ', () => {
  const g = S.setup(makePlayers(2), seededRng(1));
  const [a, b] = g.players;
  assert.equal(g.phase, 'ready');
  assert.equal(g.deck[a].length + g.field[a].length, 26);
  assert.ok([...g.deck[a], ...g.field[a]].every(c => 'HD'.includes(c[0])));
  assert.ok([...g.deck[b], ...g.field[b]].every(c => 'SC'.includes(c[0])));
  assert.throws(() => S.act(g, a, { type: 'play', slot: 0, pile: 0 }), /いまは出せません/);
  S.act(g, a, { type: 'ready' });
  assert.equal(g.phase, 'ready');
  S.act(g, b, { type: 'ready' });
  assert.equal(g.phase, 'play');
  assert.equal(g.piles[0].length, 1);
  assert.equal(g.piles[1].length, 1);
  assert.equal(g.deck[a].length, 21);
});

test('出すと山から補われる。出せない札・不正な操作は拒否', () => {
  const g = start(2);
  const [a, b] = g.players;
  g.piles = [['S7'], ['C2']];
  g.field[a] = ['H8', 'D5', 'H1', 'D13'];
  const nextTop = g.deck[a][0];
  S.act(g, a, { type: 'play', slot: 0, pile: 0 });
  assert.deepEqual(g.piles[0], ['S7', 'H8']);
  assert.equal(g.field[a][0], nextTop);
  S.act(g, a, { type: 'play', slot: 2, pile: 1 });
  assert.equal(g.piles[1].at(-1), 'H1');
  S.act(g, a, { type: 'play', slot: 3, pile: 1 }); // K は A の隣
  const bad = [
    [a, { type: 'play', slot: 1, pile: 0 }],
    [a, { type: 'play', slot: 4, pile: 0 }],
    [a, { type: 'play', slot: -1, pile: 0 }],
    [a, { type: 'play', slot: 0, pile: 2 }],
    [a, { type: 'play', slot: '0', pile: 0 }],
    [a, { type: 'tick' }],
    [a, { type: 'restart' }],
    ['stranger', { type: 'play', slot: 0, pile: 0 }],
    [b, null],
  ];
  g.field[a][1] = 'D5';
  for (const [who, x] of bad) assert.throws(() => S.act(structuredClone(g), who, x), GameError, JSON.stringify(x));
});

test('2人とも出せないときだけめくれる。山がなければ手元から', () => {
  const g = start(3);
  const [a, b] = g.players;
  g.piles = [['S7'], ['C7']];
  g.field[a] = ['H1', 'H2', 'H3', 'H4'];
  g.field[b] = ['S10', 'S11', 'C10', 'C11'];
  assert.ok(S.stalled(g));
  g.field[b][0] = 'S6';
  assert.throws(() => S.act(g, a, { type: 'flip' }), /まだ出せる/);
  g.field[b][0] = 'S10';
  const da = g.deck[a][0];
  S.act(g, b, { type: 'flip' });
  assert.equal(g.piles[0].at(-1), da);
  g.deck[a] = [];
  g.piles = [['S7'], ['C7']];
  S.act(g, a, { type: 'flip' });
  assert.equal(g.piles[0].at(-1), 'H1');
  assert.equal(g.field[a][0], null);
});

test('先に出しきった人の勝ち。view に山の中身は出ない', () => {
  const g = start(4);
  const [a, b] = g.players;
  g.deck[a] = [];
  g.field[a] = ['H8', null, null, null];
  g.piles = [['S7'], ['C2']];
  const v = S.view(g, b);
  assert.equal(v.players[0].deck, 0);
  const vb = JSON.stringify(S.view(g, a));
  for (const c of g.deck[b].filter(c => !g.piles.flat().includes(c))) assert.ok(!vb.includes(`"${c}"`), `${c} が見える`);
  S.act(g, a, { type: 'play', slot: 0, pile: 0 });
  assert.equal(g.phase, 'end');
  assert.equal(g.winner, a);
  assert.equal(g.wins[a], 1);
  S.act(g, b, { type: 'restart' });
  assert.equal(g.phase, 'ready');
  assert.ok([...g.deck[a], ...g.field[a]].every(c => 'SC'.includes(c[0])), '色が入れかわる');
});

test('CPU どうしで必ず終わり、どちらの席もほぼ同じくらい勝つ', () => {
  const wins = {};
  for (let s = 0; s < 120; s++) {
    const rng = seededRng(700 + s);
    const g = S.setup(withBots(2, 2), rng, { cpu: 'fast' });
    let steps = 0;
    while (g.phase !== 'end') {
      assert.ok(++steps < 3000, '終わらない');
      const p = g.players.find(q => S.bot(g, q, rng));
      assert.ok(p, 'だれも動けない');
      S.act(g, p, S.bot(g, p, rng), rng);
    }
    wins[g.winner ?? 'draw'] = (wins[g.winner ?? 'draw'] || 0) + 1;
  }
  assert.ok(wins.p0 > 30 && wins.p1 > 30, JSON.stringify(wins));
  assert.throws(() => S.setup(makePlayers(3), seededRng(1)), GameError);
  assert.deepEqual(S.normalizeOptions({ cpu: 'x' }), { cpu: 'normal' });
});
