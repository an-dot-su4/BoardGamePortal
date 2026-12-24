import test from 'node:test';
import assert from 'node:assert/strict';
import * as Z from '../games/nazotoki/logic.js';
import { GameError, seededRng } from '../js/util.js';
import { makePlayers } from './sim-helpers.js';

test('答えは各種類1枚ずつで、残り15枚が全員に配られる', () => {
  for (const n of [3, 4, 6]) {
    const g = Z.setup(makePlayers(n), seededRng(n));
    const dealt = g.players.flatMap(p => g.hands[p]);
    assert.equal(dealt.length, 15);
    assert.equal(new Set([...dealt, ...Object.values(g.answer)]).size, 18);
    assert.ok(Z.CATS.every(c => Z.CARD_CAT[g.answer[c.id]] === c.id));
  }
});

function fix(g, hands, answer) {
  g.hands = hands;
  g.answer = answer;
}

test('推理: 左から順に、持っている人が1枚見せる。2枚以上あれば選ぶ', () => {
  const g = Z.setup(makePlayers(3), seededRng(1));
  const [a, b, c] = g.players;
  fix(g, {
    [a]: ['neko', 'daidokoro', 'cake', 'inu', 'ima'],
    [b]: ['usagi', 'shinshitsu', 'tebukuro', 'kuma', 'niwa'],
    [c]: ['ehon', 'kitsune', 'yaneura', 'suzu', 'boushi'],
  }, { who: 'tanuki', where: 'ofuro', what: 'mafura' });
  g.turn = a;
  // b は持っていない → c が「ehon」1枚だけ持つので自動で見せる
  Z.act(g, a, { type: 'ask', ask: { who: 'tanuki', where: 'ofuro', what: 'ehon' } });
  assert.deepEqual(g.history[0].passes, [b]);
  assert.equal(g.history[0].refuter, c);
  assert.deepEqual(g.seen[a], [{ card: 'ehon', from: c }]);
  assert.equal(g.turn, b);
  // 見せた札は、見せた人と見た人だけに見える
  assert.equal(Z.view(g, a).history[0].shown, 'ehon');
  assert.equal(Z.view(g, c).history[0].shown, 'ehon');
  assert.equal(Z.view(g, b).history[0].shown, null);
  // c が2枚持っている → c が選ぶ
  Z.act(g, b, { type: 'ask', ask: { who: 'kitsune', where: 'yaneura', what: 'mafura' } });
  assert.equal(g.phase, 'show');
  assert.throws(() => Z.act(g, a, { type: 'show', card: 'kitsune' }), /見せる番/);
  assert.throws(() => Z.act(g, c, { type: 'show', card: 'ehon' }), /言われた札/);
  Z.act(g, c, { type: 'show', card: 'yaneura' });
  assert.equal(g.phase, 'turn');
  assert.equal(g.turn, c);
  // だれも持っていない
  Z.act(g, c, { type: 'ask', ask: { who: 'tanuki', where: 'ofuro', what: 'mafura' } });
  assert.equal(g.history[2].refuter, null);
});

test('告発: 外れたらもう勝てず手番が飛ぶ。当たれば勝ち', () => {
  const g = Z.setup(makePlayers(3), seededRng(2));
  const [a, b, c] = g.players;
  g.turn = a;
  const ans = { ...g.answer };
  const wrong = { ...ans, who: Z.CATS[0].cards.map(([id]) => id).find(x => x !== ans.who) };
  Z.act(g, a, { type: 'accuse', ask: wrong });
  assert.equal(g.out[a], true);
  assert.equal(g.turn, b);
  Z.act(g, b, { type: 'ask', ask: wrong });
  if (g.phase === 'show') Z.act(g, g.pending.refuter, Z.bot(g, g.pending.refuter));
  assert.equal(g.turn, c, 'a は飛ばされる');
  Z.act(g, c, { type: 'accuse', ask: ans });
  assert.equal(g.phase, 'end');
  assert.equal(g.winner, c);
  assert.ok(Z.view(g, a).answer);
  Z.act(g, a, { type: 'restart' });
  assert.equal(g.phase, 'turn');
});

test('不正な操作は拒否され、答え・他人の札は view に出ない', () => {
  const g = Z.setup(makePlayers(4), seededRng(3));
  const p = g.turn;
  const other = g.players.find(x => x !== p);
  const bad = [
    [other, { type: 'ask', ask: { who: 'neko', where: 'ima', what: 'cake' } }],
    [p, { type: 'ask', ask: { who: 'ima', where: 'ima', what: 'cake' } }],
    [p, { type: 'ask', ask: { who: 'neko', where: 'ima' } }],
    [p, { type: 'ask', ask: null }],
    [p, { type: 'show', card: 'neko' }],
    [p, { type: 'restart' }],
    ['stranger', { type: 'ask', ask: { who: 'neko', where: 'ima', what: 'cake' } }],
    [p, null],
  ];
  for (const [who, x] of bad) assert.throws(() => Z.act(structuredClone(g), who, x), GameError, JSON.stringify(x));
  for (const q of g.players) {
    const v = Z.view(g, q);
    assert.equal(v.answer, null);
    const text = JSON.stringify({ ...v, hand: null });
    for (const r of g.players) if (r !== q) for (const c of g.hands[r]) assert.ok(!text.includes(`"${c}"`), `${c} が見える`);
  }
});

test('CPU だけで必ず終わり、知っていることだけで推理してまちがった告発をしない', () => {
  for (const n of [3, 4, 5, 6]) for (let s = 0; s < 25; s++) {
    const rng = seededRng(n * 1000 + s);
    const g = Z.setup(makePlayers(n), rng);
    let steps = 0;
    while (g.phase !== 'end') {
      assert.ok(++steps < 1000, '終わらない');
      const p = g.players.find(q => Z.bot(g, q, rng));
      assert.ok(p, 'だれも動けない');
      Z.act(g, p, Z.bot(g, p, rng), rng);
    }
    assert.ok(g.winner);
    assert.equal(Object.keys(g.out).length, 0);
  }
  assert.throws(() => Z.setup(makePlayers(2), seededRng(1)), GameError);
});
