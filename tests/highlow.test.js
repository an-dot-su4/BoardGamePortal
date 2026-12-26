import test from 'node:test';
import assert from 'node:assert/strict';
import * as H from '../games/highlow/logic.js';
import { GameError, seededRng } from '../js/util.js';
import { makePlayers } from './sim-helpers.js';

test('点は当てにくい予想ほど大きい', () => {
  assert.equal(H.gainOf(7, 'high'), 2);
  assert.equal(H.gainOf(7, 'low'), 2);
  assert.equal(H.gainOf(2, 'low'), 12);
  assert.equal(H.gainOf(2, 'high'), 1);
  assert.equal(H.gainOf(13, 'high'), 0);
  assert.equal(H.gainOf(1, 'low'), 0);
  assert.equal(H.gainOf(10, 'high'), 4);
});

function fixed(n, seed, row, next) {
  const g = H.setup(makePlayers(n), seededRng(seed));
  g.row = [row];
  g.deck = [next, ...g.deck.filter(x => x !== next && x !== row)];
  return g;
}

test('全員がそろったらめくる。当たりは点、はずれは休み、降りると点が入る', () => {
  const g = fixed(3, 1, 'S7', 'H10');
  const [a, b, c] = g.players;
  H.act(g, a, { type: 'choose', choice: 'low' });
  H.act(g, a, { type: 'choose', choice: 'high' }); // 選び直し
  H.act(g, b, { type: 'choose', choice: 'low' });
  assert.equal(g.row.length, 1, 'まだそろっていない');
  H.act(g, c, { type: 'choose', choice: 'high' });
  assert.equal(g.row.length, 2);
  assert.equal(g.pot[a], 2);
  assert.equal(g.pot[c], 2);
  assert.equal(g.state[b], 'bust');
  assert.throws(() => H.act(g, b, { type: 'choose', choice: 'high' }), /休み/);
  // 10 のあと: a は降りる、c は低い → 次は同じ10
  g.deck = ['D10', ...g.deck.filter(x => x !== 'D10')];
  H.act(g, a, { type: 'choose', choice: 'bank' });
  H.act(g, c, { type: 'choose', choice: 'low' });
  assert.equal(g.total[a], 2);
  assert.equal(g.state[a], 'banked');
  assert.equal(g.pot[c], 2, '同じ数ならたまりはそのまま');
  assert.equal(g.state[c], 'in');
  H.act(g, c, { type: 'choose', choice: 'bank' });
  assert.equal(g.phase, 'roundEnd');
  assert.equal(g.total[c], 2);
  H.act(g, b, { type: 'next' });
  assert.equal(g.round, 2);
  assert.equal(g.phase, 'guess');
});

test('不正な操作は拒否され、ほかの人の選んだ向きはめくるまで見えない', () => {
  const g = fixed(2, 2, 'S13', 'H3');
  const [a, b] = g.players;
  const bad = [
    [a, { type: 'choose', choice: 'high' }], // K より高い数はない
    [a, { type: 'choose', choice: 'up' }],
    [a, { type: 'choose' }],
    [a, { type: 'next' }],
    [a, { type: 'restart' }],
    ['stranger', { type: 'choose', choice: 'low' }],
    [a, null],
  ];
  for (const [who, x] of bad) assert.throws(() => H.act(structuredClone(g), who, x), GameError, JSON.stringify(x));
  H.act(g, a, { type: 'choose', choice: 'low' });
  const vb = H.view(g, b);
  assert.equal(vb.myChoice, null);
  assert.equal(vb.players.find(p => p.id === a).chose, true);
  assert.ok(!JSON.stringify(vb).includes('"low"'));
  assert.equal(H.view(g, a).myChoice, 'low');
  // 山札の順番は view に出ない
  const text = JSON.stringify(H.view(g, a));
  assert.ok(!text.includes('"H3"'));
});

test('CPU だけで最後まで遊んで必ず終わり、山がなくなっても混ぜ直して続く', () => {
  for (const n of [1, 3, 8]) for (let s = 0; s < 15; s++) {
    const rng = seededRng(n * 100 + s);
    const g = H.setup(makePlayers(n), rng, { rounds: 8 });
    let steps = 0;
    while (g.phase !== 'end') {
      assert.ok(++steps < 5000);
      if (g.phase === 'roundEnd') { H.act(g, g.players[0], { type: 'next' }, rng); continue; }
      const p = g.players.find(q => H.bot(g, q, rng));
      assert.ok(p, 'だれも動けない');
      H.act(g, p, H.bot(g, p, rng), rng);
    }
    assert.equal(g.round, 8);
    assert.ok(g.winners.length >= 1);
    H.act(g, g.players[0], { type: 'restart' }, rng);
    assert.equal(g.round, 1);
  }
  // 山札を使い切る
  const rng = seededRng(9);
  const g = H.setup(makePlayers(1), rng);
  g.deck = g.deck.slice(0, 2);
  for (let k = 0; k < 6 && g.phase === 'guess'; k++) {
    const c = H.gainOf(H.current(g), 'high') ? 'high' : 'low';
    H.act(g, g.players[0], { type: 'choose', choice: c }, rng);
  }
  assert.ok(g.deck.length > 0 || g.phase !== 'guess');
  assert.throws(() => H.setup(makePlayers(9), seededRng(1)), GameError);
});

test('CPU はでたらめに選ぶ人より強い', () => {
  let rnd = 0;
  for (let s = 0; s < 100; s++) {
    const rng = seededRng(2000 + s);
    const g = H.setup(makePlayers(2), rng);
    const [r] = g.players;
    while (g.phase !== 'end') {
      if (g.phase === 'roundEnd') { H.act(g, r, { type: 'next' }, rng); continue; }
      for (const p of g.players) {
        if (g.phase !== 'guess' || g.state[p] !== 'in' || g.choice[p]) continue;
        let a = H.bot(g, p, rng);
        if (p === r) {
          const opts = ['high', 'low', 'bank'].filter(d => d === 'bank' || H.gainOf(H.current(g), d) > 0);
          a = { type: 'choose', choice: opts[Math.floor(rng() * opts.length)] };
        }
        H.act(g, p, a, rng);
      }
    }
    if (g.winners.length === 1 && g.winners[0] === r) rnd++;
  }
  assert.ok(rnd < 40, `でたらめが ${rnd} 勝`);
});
