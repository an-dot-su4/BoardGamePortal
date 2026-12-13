import test from 'node:test';
import assert from 'node:assert/strict';
import * as M from '../games/make10/logic.js';
import { GameError, seededRng } from '../js/util.js';
import { makePlayers } from './sim-helpers.js';

const ten = r => r.value && r.value[0] === 10 && r.value[1] === 1;

test('式の読みとり（全角・×÷・わり切れない途中の値）', () => {
  assert.ok(ten(M.parse('1+2+3+4')));
  assert.ok(ten(M.parse('（１＋２）×３＋１')));
  assert.ok(ten(M.parse('8÷(1-1÷5)')), 'とちゅうが分数でも計算できる');
  assert.ok(ten(M.parse('9 x (1 + 1 / 9)')));
  assert.match(M.parse('12-2').error, /つなげて/);
  assert.match(M.parse('3/(1-1)').error, /0 で/);
  assert.match(M.parse('-1+11').error, /形/);
  assert.match(M.parse('(1+2').error, /かっこ/);
  assert.match(M.parse('1+a').error, /使えるのは/);
  assert.deepEqual(M.parse('(5-1)*2+2').digits.sort(), [1, 2, 2, 5]);
});

test('解き方が見つけた式は、かならず10になる', () => {
  for (const nums of [[1, 1, 9, 9], [1, 1, 5, 8], [9, 9, 9, 9], [0, 0, 1, 9], [3, 4, 7, 8]]) {
    const s = M.solve(nums);
    assert.ok(s, `${nums} が解けない`);
    const r = M.parse(s);
    assert.ok(ten(r), `${s} が10にならない`);
    assert.deepEqual(r.digits.sort(), nums.slice().sort());
  }
  assert.equal(M.solve([0, 0, 0, 0]), null);
});

test('正しい式で1点。まちがいはお休み、全員お休みなら次へ', () => {
  const g = M.setup(makePlayers(2), seededRng(1));
  const [a, b] = g.players;
  assert.ok(M.solve(g.nums), 'かならず作れる問題');
  // 数字のちがう式・10にならない式はお休み
  M.act(g, a, { type: 'answer', expr: '1+1' });
  assert.equal(g.out[a], 'miss');
  assert.throws(() => M.act(g, a, { type: 'answer', expr: g.solution }), /お休み/);
  // 形がおかしい式はお休みにしない
  assert.throws(() => M.act(g, b, { type: 'answer', expr: '((' }), GameError);
  assert.equal(g.out[b], undefined);
  M.act(g, b, { type: 'answer', expr: g.solution });
  assert.equal(g.scores[b], 1);
  assert.equal(g.phase, 'answer');
  M.act(g, a, { type: 'next' });
  assert.equal(g.round, 2);
  for (const p of g.players) M.act(g, p, { type: 'giveup' });
  assert.equal(g.phase, 'answer');
  assert.equal(g.result.by, null);
});

test('CPU だけでも最後まで（速さ3つ・同じ問題は出ない）', () => {
  for (const cpu of Object.keys(M.CPU_SPEEDS)) for (let n = 1; n <= 3; n++) {
    const rng = seededRng(n * 5 + cpu.length);
    const g = M.setup(Array.from({ length: n }, (_, i) => ({ id: 'c' + i, name: 'CPU', bot: true })), rng, { cpu, rounds: 15 });
    let steps = 0;
    while (g.phase !== 'end') {
      assert.ok(steps++ < 5000, '終わらない');
      let did = false;
      for (const p of g.players) { const a = M.bot(g, p, rng); if (a) { M.act(g, p, a, rng); did = true; break; } }
      assert.ok(did, 'CPU が止まった');
    }
    assert.equal(g.players.reduce((s, p) => s + g.scores[p], 0), 15);
    assert.equal(new Set(g.used).size, 15);
    M.act(g, g.players[0], { type: 'restart' }, rng);
    assert.equal(g.round, 1);
  }
});

test('人がランダムに答えても必ず終わる', () => {
  const rng = seededRng(9);
  for (let n = 1; n <= 8; n++) {
    const g = M.setup(makePlayers(n), rng, { rounds: 5 });
    let steps = 0;
    while (g.phase !== 'end') {
      assert.ok(steps++ < 500, '終わらない');
      if (g.phase === 'answer') { M.act(g, g.players[0], { type: 'next' }, rng); continue; }
      const p = g.players.find(x => !g.out[x]);
      const r = rng();
      M.act(g, p, r < 0.4 ? { type: 'answer', expr: g.solution } : r < 0.7 ? { type: 'answer', expr: g.nums.join('+') } : { type: 'giveup' }, rng);
    }
  }
});

test('不正な操作は拒否される', () => {
  const g = M.setup(makePlayers(2), seededRng(2));
  const [a] = g.players;
  assert.throws(() => M.act(g, a, { type: 'answer', expr: 123 }), GameError);
  assert.throws(() => M.act(g, a, { type: 'answer', expr: '1'.repeat(80) }), GameError);
  assert.throws(() => M.act(g, a, { type: 'wait' }), GameError, '人は wait を使えない');
  assert.throws(() => M.act(g, a, { type: 'next' }), GameError);
  assert.throws(() => M.act(g, a, { type: 'restart' }), GameError);
  assert.throws(() => M.act(g, 'nobody', { type: 'answer', expr: g.solution }), GameError);
  assert.throws(() => M.act(g, a, { type: 'hint' }), GameError);
});

test('答えの一例は、問題が終わるまで view に出ない', () => {
  const g = M.setup(makePlayers(2), seededRng(3));
  const v = M.view(g, g.players[0]);
  assert.equal(v.result, null);
  assert.ok(!JSON.stringify(v).includes(g.solution));
  for (const p of g.players) M.act(g, p, { type: 'giveup' });
  assert.equal(M.view(g, null).result.example, g.solution);
});
