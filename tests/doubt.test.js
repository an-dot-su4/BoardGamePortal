import test from 'node:test';
import assert from 'node:assert/strict';
import * as D from '../games/doubt/logic.js';
import { GameError, seededRng } from '../js/util.js';
import { makePlayers } from './sim-helpers.js';

const C = id => ({ id, s: id[0], r: Number(id.slice(1)) });
const total = g => g.players.reduce((s, p) => s + g.hands[p].length, 0) + g.pile.length;

test('52枚を全員に配り、「1」から始まる', () => {
  for (let n = 3; n <= 8; n++) {
    const g = D.setup(makePlayers(n), seededRng(n));
    assert.equal(total(g), 52);
    assert.equal(g.need, 1);
  }
});

test('うそにダウト → 出した人が引き取る。本当にダウト → 言った人が引き取る', () => {
  const g = D.setup(makePlayers(3), seededRng(1));
  const [a, b, c] = g.players;
  g.turn = a; g.need = 5;
  g.hands[a] = ['S5', 'H9', 'D2'].map(C);
  g.hands[b] = ['C5', 'S7'].map(C);
  g.hands[c] = ['D5', 'H5'].map(C);
  g.pile = ['S1', 'S2'].map(C);
  D.act(g, a, { type: 'play', cards: ['S5', 'H9'] });
  assert.equal(g.need, 6);
  assert.equal(g.turn, b);
  assert.throws(() => D.act(g, a, { type: 'doubt' }), /自分の/);
  D.act(g, c, { type: 'doubt' });
  assert.equal(g.reveal.lie, true);
  assert.equal(g.hands[a].length, 1 + 4, 'うそがばれて場の4枚を引き取る');
  assert.equal(g.pile.length, 0);
  assert.equal(g.claim, null);
  // 本当の場合
  g.turn = b; g.need = 7;
  D.act(g, b, { type: 'play', cards: ['S7'] });
  D.act(g, a, { type: 'doubt' });
  assert.equal(g.reveal.lie, false);
  assert.equal(g.reveal.loser, a);
  assert.equal(g.hands[b].length, 1);
});

test('最後の札が通ったら勝ち。うそがばれたら勝てない', () => {
  const g = D.setup(makePlayers(3), seededRng(2));
  const [a, b] = g.players;
  g.turn = a; g.need = 3;
  g.hands[a] = [C('S9')];
  g.hands[b] = ['S3', 'H3'].map(C);
  g.pile = [];
  D.act(g, a, { type: 'play', cards: ['S9'] });
  assert.equal(g.phase, 'play', 'まだダウトされるかもしれない');
  D.act(g, b, { type: 'doubt' });
  assert.equal(g.hands[a].length, 1, 'うそがばれて引き取った');
  // 次は本当の札で出しきり、次の人が出したら勝ち
  g.turn = a; g.need = 9;
  D.act(g, a, { type: 'play', cards: ['S9'] });
  D.act(g, b, { type: 'play', cards: ['S3'] });
  assert.equal(g.phase, 'end');
  assert.deepEqual(g.winners, [a]);
  D.act(g, b, { type: 'restart' });
  assert.equal(total(g), 52);
  assert.equal(g.wins[a], 1);
});

test('ランダムに最後まで遊んで必ず終わる（3〜8人・札の数は変わらない）', () => {
  for (let n = 3; n <= 8; n++) for (let seed = 1; seed <= 4; seed++) {
    const rng = seededRng(seed * 31 + n);
    const g = D.setup(makePlayers(n), rng);
    let steps = 0;
    while (g.phase !== 'end') {
      assert.ok(steps++ < 20000, '終わらない');
      const p = g.turn;
      if (g.claim && rng() < 0.15) {
        const q = g.players.filter(x => x !== g.claim.by)[Math.floor(rng() * (n - 1))];
        D.act(g, q, { type: 'doubt' }, rng);
      } else {
        const hand = g.hands[p];
        const k = 1 + Math.floor(rng() * Math.min(4, hand.length));
        D.act(g, p, { type: 'play', cards: hand.slice(0, k).map(c => c.id) }, rng);
      }
      assert.equal(total(g), 52);
    }
    assert.equal(g.winners.length, 1);
  }
});

test('CPU どうしでも終わり、勝ちが席でかたよりすぎない', () => {
  const w = {};
  for (let seed = 1; seed <= 60; seed++) {
    const rng = seededRng(seed);
    const g = D.setup([1, 2, 3].map(i => ({ id: 'c' + i, name: 'CPU', bot: true })), rng);
    let steps = 0;
    while (g.phase !== 'end') {
      assert.ok(steps++ < 20000, '終わらない');
      let did = false;
      for (const p of g.players) { const a = D.bot(g, p, rng); if (a) { D.act(g, p, a, rng); did = true; break; } }
      assert.ok(did, 'CPU が止まった');
    }
    w[g.winners[0]] = (w[g.winners[0]] ?? 0) + 1;
  }
  for (const p of ['c1', 'c2', 'c3']) assert.ok((w[p] ?? 0) >= 8, `${p} の勝ちが少なすぎる: ${JSON.stringify(w)}`);
});

test('不正な操作は拒否される', () => {
  const g = D.setup(makePlayers(3), seededRng(3));
  const p = g.turn;
  const other = g.players.find(x => x !== p);
  assert.throws(() => D.act(g, other, { type: 'play', cards: [g.hands[other][0].id] }), /あなたの番/);
  assert.throws(() => D.act(g, p, { type: 'play', cards: [] }), GameError);
  assert.throws(() => D.act(g, p, { type: 'play', cards: g.hands[p].slice(0, 5).map(c => c.id) }), GameError);
  assert.throws(() => D.act(g, p, { type: 'play', cards: [g.hands[other][0].id] }), /手札にない/);
  assert.throws(() => D.act(g, p, { type: 'doubt' }), /ダウトできる札がありません/);
  assert.throws(() => D.act(g, p, { type: 'wait' }), GameError);
  assert.throws(() => D.act(g, p, { type: 'restart' }), GameError);
  assert.throws(() => D.act(g, 'nobody', { type: 'doubt' }), GameError);
});

test('ほかの人の手札と、出した札の中身は view に出ない（ダウトで開いたときだけ見える）', () => {
  const g = D.setup(makePlayers(3), seededRng(4));
  const [a, b] = g.players;
  g.turn = b;
  const played = g.hands[b][0];
  D.act(g, b, { type: 'play', cards: [played.id] });
  const v = D.view(g, a);
  const json = JSON.stringify(v);
  for (const c of [...g.hands[b], played]) assert.ok(!json.includes(`"${c.id}"`), `${c.id} が見える`);
  assert.equal(v.claim.count, 1);
  assert.ok(!('cards' in v.claim));
  D.act(g, a, { type: 'doubt' });
  assert.ok(JSON.stringify(D.view(g, null).reveal).includes(`"${played.id}"`));
});
