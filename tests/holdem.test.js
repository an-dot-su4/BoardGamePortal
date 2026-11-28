import test from 'node:test';
import assert from 'node:assert/strict';
import * as P from '../games/holdem/logic.js';
import { GameError, seededRng } from '../js/util.js';
import { makePlayers } from './sim-helpers.js';

const C = id => ({ id, s: id[0], r: Number(id.slice(1)) });
const cs = s => s.split(' ').map(C);
const cat = s => P.bestHand(cs(s)).rank[0];
const total = g => Object.values(g.chips).reduce((a, b) => a + b, 0) + (g.phase === 'bet' ? P.pot(g) : 0);

test('役の判定と強さの比べ方', () => {
  assert.equal(cat('S14 S13 S12 S11 S10 H2 D3'), 8);
  assert.equal(cat('S9 H9 D9 C9 S2 H3 D4'), 7);
  assert.equal(cat('S9 H9 D9 C2 S2 H3 D4'), 6);
  assert.equal(cat('S9 S2 S5 S7 S11 H3 D4'), 5);
  assert.equal(cat('S14 H2 D3 C4 S5 H9 D11'), 4, 'A-2-3-4-5');
  assert.equal(cat('S9 H9 D9 C2 S3 H5 D12'), 3);
  assert.equal(cat('S9 H9 D2 C2 S3 H5 D12'), 2);
  assert.equal(cat('S9 H9 D2 C4 S6 H11 D12'), 1);
  assert.equal(cat('S9 H13 D2 C4 S6 H11 D12'), 0);
  const r = s => P.bestHand(cs(s)).rank;
  assert.ok(P.compareRank(r('S14 H2 D3 C4 S5'), r('S2 H3 D4 C5 S6')) < 0, '5ハイのストレートは6ハイより弱い');
  assert.ok(P.compareRank(r('S9 H9 D14 C4 S6'), r('C9 D9 S13 C5 S7')) > 0, 'キッカー');
  assert.equal(P.compareRank(r('S9 H9 D14 C4 S6'), r('C9 D9 H14 D4 C6')), 0);
});

test('ブラインドと手番（2人のときはディーラーがスモール）', () => {
  const g = P.setup(makePlayers(2), seededRng(1));
  const btn = g.players[g.button];
  assert.equal(g.sbPlayer, btn);
  assert.equal(g.turn, btn, 'プリフロップはディーラー（スモール）から');
  assert.equal(P.pot(g), 30);
  P.act(g, btn, { type: 'call' });
  const other = g.players.find(p => p !== btn);
  assert.equal(g.turn, other);
  P.act(g, other, { type: 'check' });
  assert.equal(g.street, 'flop');
  assert.equal(g.board.length, 3);
  assert.equal(g.turn, other, 'フロップからはビッグブラインドが先');
});

test('3人: レイズでもう一度回る・おりたらポットを取る', () => {
  const g = P.setup(makePlayers(3), seededRng(2));
  const first = g.turn;
  assert.throws(() => P.act(g, first, { type: 'raise', to: 30 }), /以上/);
  P.act(g, first, { type: 'raise', to: 60 });
  const second = g.turn;
  P.act(g, second, { type: 'fold' });
  const third = g.turn;
  P.act(g, third, { type: 'call' });
  assert.equal(g.street, 'flop');
  const a = g.turn;
  P.act(g, a, { type: 'raise', to: 100 });
  P.act(g, g.turn, { type: 'fold' });
  assert.equal(g.phase, 'showdown');
  assert.equal(g.result.fold, true);
  assert.deepEqual(g.result.shown, {});
  assert.equal(total(g), 3000);
});

test('サイドポット: オールインした人は自分が賭けた分までしか取れない', () => {
  const g = P.setup(makePlayers(3), seededRng(3));
  const [a, b, c] = g.players;
  g.inHand = [a, b, c];
  g.contrib = { [a]: 100, [b]: 300, [c]: 300 };
  g.folded = {};
  g.hole = { [a]: cs('S14 H14'), [b]: cs('S13 H13'), [c]: cs('S2 H7') };
  g.board = cs('D14 C13 D5 C9 S3'); // a はスリーカードA、b はスリーカードK
  g.chips = { [a]: 0, [b]: 0, [c]: 2300 };
  g.street = 'river';
  g.currentBet = 0; g.acted = [a, b, c]; g.bet = { [a]: 0, [b]: 0, [c]: 0 };
  g.allin = { [a]: true, [b]: true };
  g.turn = c;
  P.act(g, c, { type: 'check' });
  assert.equal(g.result.winners[a], 300, 'メインポット 100×3');
  assert.equal(g.result.winners[b], 400, 'サイドポット 200×2');
  assert.equal(g.result.shown[a].hand, 'スリーカード');
});

test('ランダムに最後まで遊んで必ず終わる（チップの合計は変わらない）', () => {
  for (const n of [2, 3, 6]) for (let seed = 1; seed <= 3; seed++) {
    const rng = seededRng(seed * 11 + n);
    const g = P.setup(makePlayers(n), rng, { hands: 10 });
    let steps = 0;
    while (g.phase !== 'end') {
      assert.ok(steps++ < 3000, '終わらない');
      if (g.phase === 'showdown') { P.act(g, g.players[0], { type: 'next' }, rng); continue; }
      const a = P.bot(g, g.turn, rng);
      assert.ok(a);
      P.act(g, g.turn, a, rng);
      assert.equal(total(g), n * P.START_CHIPS);
      assert.ok(Object.values(g.chips).every(x => x >= 0));
    }
    assert.ok(g.winners.length >= 1);
    P.act(g, g.players[0], { type: 'restart' }, rng);
    assert.equal(g.handNo, 1);
  }
});

test('不正な操作は拒否される', () => {
  const g = P.setup(makePlayers(3), seededRng(4));
  const me = g.turn;
  const other = g.players.find(p => p !== me);
  assert.throws(() => P.act(g, other, { type: 'call' }), /あなたの番/);
  assert.throws(() => P.act(g, me, { type: 'check' }), /チェックできません/);
  assert.throws(() => P.act(g, me, { type: 'raise', to: 99999 }), /足りません/);
  assert.throws(() => P.act(g, me, { type: 'raise', to: '100' }), GameError);
  assert.throws(() => P.act(g, me, { type: 'raise', to: 10 }), GameError);
  assert.throws(() => P.act(g, me, { type: 'next' }), GameError);
  assert.throws(() => P.act(g, me, { type: 'restart' }), GameError);
  assert.throws(() => P.act(g, 'nobody', { type: 'fold' }), GameError);
  assert.throws(() => P.act(g, me, { type: 'steal' }), GameError);
});

test('ほかの人の手札と山札は view に出ない（ショーダウンで残った人だけ見える）', () => {
  const g = P.setup(makePlayers(3), seededRng(5));
  const [a, b, c] = g.players;
  const v = P.view(g, a);
  const json = JSON.stringify(v);
  for (const card of [...g.hole[b], ...g.hole[c], ...g.deck]) assert.ok(!json.includes(`"${card.id}"`), `${card.id} が見える`);
  assert.equal(v.hole.length, 2);
  const spec = JSON.stringify(P.view(g, null));
  for (const p of g.players) for (const card of g.hole[p]) assert.ok(!spec.includes(`"${card.id}"`));
});
