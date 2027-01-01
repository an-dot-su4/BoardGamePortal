import test from 'node:test';
import assert from 'node:assert/strict';
import * as T from '../games/takara/logic.js';
import { GameError, seededRng } from '../js/util.js';
import { makePlayers } from './sim-helpers.js';

const withBots = n => makePlayers(n).map(p => ({ ...p, bot: true }));
const okCells = (g, clues) => Array.from({ length: 36 }, (_, i) => i).filter(i => clues.every(c => T.clueOk(g.map, c, i)));

test('全員のヒントを合わせると宝の1マスだけになり、ひとつ欠けると決まらない', () => {
  for (const n of [1, 2, 3, 4, 5]) for (let s = 0; s < 6; s++) {
    const g = T.setup(makePlayers(n), seededRng(n * 10 + s));
    const all = g.players.flatMap(p => g.clues[p]);
    assert.deepEqual(okCells(g, all), [g.treasure]);
    if (all.length > 1) for (let k = 0; k < all.length; k++) assert.ok(okCells(g, all.filter((_, j) => j !== k)).length > 1);
    assert.ok(g.players.every(p => g.clues[p].length >= 1));
  }
});

test('消せるのは自分のヒントで宝がありえないマスだけ。掘ってはずれるとシャベルが減る', () => {
  const g = T.setup(makePlayers(2), seededRng(3));
  const p = g.turn;
  const mine = g.clues[p];
  const ok = okCells(g, mine);
  const bad = Array.from({ length: 36 }, (_, i) => i).filter(i => !ok.includes(i));
  assert.ok(ok.includes(g.treasure));
  assert.throws(() => T.act(g, p, { type: 'erase', cells: [ok[0]] }), /ヒントでは/);
  T.act(g, p, { type: 'erase', cells: bad.slice(0, 3) });
  assert.ok(bad.slice(0, 3).every(i => g.gone[i] === 'x'));
  const q = g.turn;
  assert.notEqual(q, p);
  const miss = Array.from({ length: 36 }, (_, i) => i).find(i => i !== g.treasure && !g.gone[i]);
  T.act(g, q, { type: 'dig', cell: miss });
  assert.equal(g.digs, 2);
  assert.throws(() => T.act(g, p, { type: 'dig', cell: miss }), /消えて/);
  T.act(g, p, { type: 'dig', cell: g.treasure });
  assert.equal(g.phase, 'won');
  T.act(g, q, { type: 'restart' });
  assert.equal(g.phase, 'play');
  assert.equal(g.games, 2);
});

test('不正な操作は拒否され、ほかの人のヒントと宝の場所は view に出ない。さがす間はチャットできない', () => {
  const g = T.setup(makePlayers(3), seededRng(4));
  const p = g.turn;
  const other = g.players.find(x => x !== p);
  const bad = [
    [other, { type: 'dig', cell: 0 }],
    [p, { type: 'erase', cells: [] }],
    [p, { type: 'erase', cells: [1, 2, 3, 4] }],
    [p, { type: 'erase', cells: [1, 1] }],
    [p, { type: 'erase', cells: [36] }],
    [p, { type: 'dig', cell: -1 }],
    [p, { type: 'dig', cell: 1.5 }],
    [p, { type: 'restart' }],
    ['stranger', { type: 'dig', cell: 0 }],
    [p, null],
  ];
  for (const [who, x] of bad) assert.throws(() => T.act(structuredClone(g), who, x), GameError, JSON.stringify(x));
  for (const q of g.players) {
    const v = T.view(g, q);
    assert.equal(v.treasure, null);
    assert.equal(v.allClues, null);
    const others = g.players.filter(r => r !== q).flatMap(r => g.clues[r].map(T.clueText));
    const text = JSON.stringify({ ...v, myClues: null });
    for (const c of others) assert.ok(!text.includes(c), `${c} が見える`);
  }
  assert.equal(T.canChat(g), false);
  g.phase = 'won';
  assert.equal(T.canChat(g), true);
});

test('シャベルか手番がなくなったら負け', () => {
  const g = T.setup(makePlayers(1), seededRng(5), { level: 'hard' });
  const p = g.players[0];
  const misses = Array.from({ length: 36 }, (_, i) => i).filter(i => i !== g.treasure);
  T.act(g, p, { type: 'dig', cell: misses[0] });
  T.act(g, p, { type: 'dig', cell: misses[1] });
  assert.equal(g.phase, 'lost');
  assert.equal(T.view(g, p).treasure, g.treasure);
  const h = T.setup(makePlayers(1), seededRng(6), { level: 'hard' });
  const erasable = () => Array.from({ length: 36 }, (_, i) => i).filter(i => !h.gone[i] && !h.clues[h.players[0]].every(c => T.clueOk(h.map, c, i)));
  for (let k = 0; k < 9 && h.phase === 'play'; k++) {
    const cells = erasable().slice(0, 1);
    if (!cells.length) break;
    T.act(h, h.players[0], { type: 'erase', cells });
  }
  assert.ok(h.phase === 'lost' || h.turnsLeft > 0);
});

test('CPU だけでも、ふつうなら多くの地図で宝を見つける', () => {
  for (const n of [1, 3]) {
    let won = 0;
    for (let s = 0; s < 30; s++) {
      const rng = seededRng(900 + n * 50 + s);
      const g = T.setup(withBots(n), rng);
      let steps = 0;
      while (g.phase === 'play') {
        assert.ok(++steps < 100);
        T.act(g, g.turn, T.bot(g, g.turn, rng), rng);
      }
      if (g.phase === 'won') won++;
    }
    assert.ok(won >= (n === 1 ? 28 : 15), `${n}人で ${won}/30`);
  }
  assert.throws(() => T.setup(makePlayers(6), seededRng(1)), GameError);
});
