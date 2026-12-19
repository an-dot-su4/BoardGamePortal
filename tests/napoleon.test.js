import test from 'node:test';
import assert from 'node:assert/strict';
import * as N from '../games/napoleon/logic.js';
import { GameError, seededRng } from '../js/util.js';
import { makePlayers } from './sim-helpers.js';

test('配る枚数: 4人13枚・5人10枚＋山2・6人8枚＋山4', () => {
  for (const [n, per, w] of [[4, 13, 0], [5, 10, 2], [6, 8, 4]]) {
    const g = N.setup(makePlayers(n), seededRng(n));
    assert.ok(g.players.every(p => g.hands[p].length === per));
    assert.equal(g.widow.length, w);
    assert.equal(new Set([...g.players.flatMap(p => g.hands[p]), ...g.widow]).size, 52);
  }
});

test('札の強さ: マイティ＞正J＞裏J＞切り札＞最初のマーク、よろめきはマイティに勝つ', () => {
  const T = 'H';
  const w = cards => N.trickWinner(cards.map((card, i) => ({ by: 'p' + i, card })), T);
  assert.equal(w(['C14', 'H2']), 'p1', '切り札は強い');
  assert.equal(w(['C5', 'C14', 'D14']), 'p1', '最初のマーク以外は弱い');
  assert.equal(w(['H14', 'D11']), 'p1', '裏J（♦J）は切り札のAより強い');
  assert.equal(w(['D11', 'H11']), 'p1', '正J は裏J より強い');
  assert.equal(w(['H11', 'S14']), 'p1', 'マイティがいちばん');
  assert.equal(w(['S14', 'C3', 'H12']), 'p2', 'よろめき');
  assert.equal(N.effSuit('D11', 'H'), 'H');
  assert.equal(N.effSuit('D11', 'S'), 'D');
});

function playOut(g, rng) {
  let steps = 0;
  while (g.phase === 'bid' || g.phase === 'call' || g.phase === 'exchange' || g.phase === 'play') {
    assert.ok(++steps < 5000);
    const p = g.players.find(q => N.bot(g, q, rng));
    assert.ok(p, `だれも動けない (${g.phase})`);
    N.act(g, p, N.bot(g, p, rng), rng);
  }
}

test('宣言 → 切り札と副官 → 山と入れかえ → 出す札の決まり', () => {
  const g = N.setup(makePlayers(5), seededRng(7));
  const order = [];
  for (let k = 0; k < 5; k++) order.push(g.players[(g.dealer + 1 + k) % 5]);
  const [a, b, c, d, e] = order;
  assert.throws(() => N.act(g, b, { type: 'bid', amount: 13 }), /あなたの番/);
  assert.throws(() => N.act(g, a, { type: 'bid', amount: 11 }), /12〜20/);
  N.act(g, a, { type: 'bid', amount: 13 });
  assert.throws(() => N.act(g, b, { type: 'bid', amount: 13 }), /より大きく/);
  N.act(g, b, { type: 'bid', amount: 14 });
  for (const p of [c, d, e, a]) N.act(g, p, { type: 'pass' });
  assert.equal(g.phase, 'call');
  assert.equal(g.napoleon, b);
  // 副官の札は a が持っている札にする
  const adj = g.hands[a][0];
  assert.throws(() => N.act(g, a, { type: 'call', trump: 'S', adjutant: adj }), /ナポレオンではありません/);
  assert.throws(() => N.act(g, b, { type: 'call', trump: 'X', adjutant: adj }), GameError);
  assert.throws(() => N.act(g, b, { type: 'call', trump: 'S', adjutant: 'S15' }), GameError);
  N.act(g, b, { type: 'call', trump: 'S', adjutant: adj });
  assert.equal(g.adjutant, a);
  assert.equal(g.phase, 'exchange');
  assert.equal(g.hands[b].length, 12);
  // 副官はまだ秘密
  assert.equal(N.view(g, c).adjutant, null);
  assert.equal(N.view(g, a).adjutant, a);
  assert.equal(N.view(g, c).widow, null);
  assert.deepEqual(N.view(g, b).widow.length, 2);
  const hb = g.hands[b];
  assert.throws(() => N.act(g, b, { type: 'discard', cards: [hb[0]] }), /2枚/);
  assert.throws(() => N.act(g, b, { type: 'discard', cards: [hb[0], hb[0]] }), /2枚/);
  assert.throws(() => N.act(g, b, { type: 'discard', cards: [hb[0], g.hands[a][1]] }), /手札にない/);
  N.act(g, b, { type: 'discard', cards: [hb[0], hb[1]] });
  assert.equal(g.phase, 'play');
  assert.equal(g.turn, b);
  // 出されたマークがあれば必ず出す
  const lead = g.hands[b].find(x => x !== 'S14');
  N.act(g, b, { type: 'play', card: lead });
  const next = g.turn;
  const led = N.effSuit(lead, 'S');
  const has = g.hands[next].filter(x => N.effSuit(x, 'S') === led);
  const other = g.hands[next].find(x => N.effSuit(x, 'S') !== led);
  if (has.length && other) assert.throws(() => N.act(g, next, { type: 'play', card: other }), /マーク/);
  assert.throws(() => N.act(g, next, { type: 'play', card: 'Z9' }), /手札にない/);
});

test('全員パスなら配り直し。副官を自分の札にすると1人', () => {
  const g = N.setup(makePlayers(4), seededRng(8));
  const first = g.bidTurn;
  for (let k = 0; k < 4; k++) N.act(g, g.bidTurn, { type: 'pass' });
  assert.equal(g.phase, 'bid');
  assert.equal(g.bidTurn, first);
  N.act(g, g.bidTurn, { type: 'bid', amount: 12 });
  for (let k = 0; k < 3; k++) N.act(g, g.bidTurn, { type: 'pass' });
  const nap = g.napoleon;
  N.act(g, nap, { type: 'call', trump: 'D', adjutant: g.hands[nap][0] });
  assert.equal(g.adjutant, null);
  assert.equal(g.phase, 'play', '4人は山がないのですぐ始まる');
});

test('点数: 絵札が宣言に届けばナポレオン側の勝ち', () => {
  for (let s = 0; s < 30; s++) {
    const rng = seededRng(200 + s);
    const g = N.setup(makePlayers(5), rng, { hands: 1 });
    playOut(g, rng);
    assert.equal(g.phase, 'result');
    const r = g.result;
    const total = g.players.reduce((x, p) => x + g.faces[p], 0) + r.discardFaces;
    assert.equal(total, 20, '絵札は全部で20枚');
    const team = [r.napoleon, r.adjutant].filter(Boolean);
    assert.equal(r.got, team.reduce((x, p) => x + g.faces[p], 0) + r.discardFaces);
    assert.equal(r.ok, r.got >= r.bid);
    for (const p of g.players) {
      const want = p === r.napoleon ? (r.ok ? (r.adjutant ? 2 : 4) : -2) : p === r.adjutant ? (r.ok ? 1 : -1) : r.ok ? -1 : 1;
      assert.equal(r.add[p], want);
    }
  }
});

test('隠す情報（ほかの人の手札・山・捨て札・副官）が view に出ない', () => {
  const rng = seededRng(9);
  const g = N.setup(makePlayers(5), rng);
  while (g.phase !== 'play') { const p = g.players.find(q => N.bot(g, q, rng)); N.act(g, p, N.bot(g, p, rng), rng); }
  for (const p of g.players) {
    const v = N.view(g, p);
    const text = JSON.stringify({ ...v, hand: null, myDiscards: null, adjCard: null, trick: null, lastTrick: null });
    for (const q of g.players) if (q !== p) for (const c of g.hands[q]) assert.ok(!text.includes(`"${c}"`), `${c} が見える`);
    if (p !== g.napoleon) assert.equal(v.myDiscards, null);
    if (p !== g.adjutant && !g.revealed) assert.equal(v.adjutant, null);
  }
  const spec = N.view(g, null);
  assert.equal(spec.hand, null);
  assert.equal(spec.adjutant, null);
});

test('CPU とランダムに最後まで遊んで必ず終わり、もう一度遊べる', () => {
  for (const n of [4, 5, 6]) for (let s = 0; s < 8; s++) {
    const rng = seededRng(n * 1000 + s);
    const g = N.setup(makePlayers(n), rng);
    let steps = 0;
    while (g.phase !== 'end') {
      assert.ok(++steps < 20000);
      if (g.phase === 'result') { N.act(g, g.players[0], { type: 'next' }, rng); continue; }
      const p = g.players.find(q => N.bot(g, q, rng));
      let a = N.bot(g, p, rng);
      // 1人はでたらめに出す
      if (p === g.players[0] && g.phase === 'play') { const l = N.legal(g, p); a = { type: 'play', card: l[Math.floor(rng() * l.length)] }; }
      N.act(g, p, a, rng);
    }
    assert.equal(g.handNo, 3);
    assert.ok(g.players.every(p => Number.isInteger(g.score[p])) && g.winners.length >= 1);
    N.act(g, g.players[1], { type: 'restart' }, rng);
    assert.equal(g.phase, 'bid');
    assert.ok(g.players.every(p => g.score[p] === 0));
  }
  assert.throws(() => N.setup(makePlayers(3), seededRng(1)), GameError);
  assert.deepEqual(N.normalizeOptions({ hands: 2 }), { hands: 3 });
});
