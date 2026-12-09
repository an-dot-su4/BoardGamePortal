import test from 'node:test';
import assert from 'node:assert/strict';
import * as K from '../games/karuta/logic.js';
import { CARDS } from '../games/karuta/cards.js';
import { GameError, seededRng } from '../js/util.js';
import { makePlayers } from './sim-helpers.js';

test('札の文字は重ならず、場に並ぶ数は設定どおり', () => {
  assert.equal(new Set(CARDS.map(c => c.kana)).size, CARDS.length);
  assert.ok(CARDS.length >= Math.max(...K.FIELD_SIZES));
  for (const field of K.FIELD_SIZES) {
    const g = K.setup(makePlayers(2), seededRng(1), { field });
    assert.equal(g.field.length, field);
    assert.ok(g.field.includes(g.current));
  }
});

test('正しい札を早く押した人が取る。お手つきは1点減ってその札はもう取れない', () => {
  const g = K.setup(makePlayers(3), seededRng(2));
  const [a, b, c] = g.players;
  const wrong = g.field.find(x => x !== g.current);
  K.act(g, a, { type: 'grab', card: wrong });
  assert.equal(g.misses[a], 1);
  assert.throws(() => K.act(g, a, { type: 'grab', card: g.current }), /お手つき/);
  K.act(g, b, { type: 'grab', card: g.current });
  assert.equal(g.phase, 'got');
  assert.equal(g.taken[b].length, 1);
  assert.equal(K.score(g, a), -1);
  assert.throws(() => K.act(g, c, { type: 'grab', card: g.current }), GameError);
  K.act(g, c, { type: 'next' });
  assert.equal(g.phase, 'read');
  assert.equal(g.field.filter(x => x !== null).length, 19);
});

test('全員がお手つきしたら、その札はだれのものにもならない', () => {
  const g = K.setup(makePlayers(2), seededRng(3));
  const wrong = g.field.find(x => x !== g.current);
  for (const p of g.players) K.act(g, p, { type: 'grab', card: wrong });
  assert.equal(g.phase, 'got');
  assert.equal(g.result.by, null);
  assert.ok(!g.field.includes(g.result.card));
});

test('CPU だけでも最後まで進み、取った札の数が合う', () => {
  for (const cpu of Object.keys(K.CPU_SPEEDS)) for (let n = 1; n <= 4; n++) {
    const rng = seededRng(n * 3 + cpu.length);
    const players = Array.from({ length: n }, (_, i) => ({ id: 'c' + i, name: 'CPU', bot: true }));
    const g = K.setup(players, rng, { cpu, field: 12 });
    let steps = 0;
    while (g.phase !== 'end') {
      assert.ok(steps++ < 5000, '終わらない');
      // ホストと同じく、CPU を順に見て最初に操作を返した1人だけ動かす
      for (const p of g.players) {
        const a = K.bot(g, p, rng);
        if (a) { K.act(g, p, a, rng); break; }
      }
    }
    const taken = g.players.reduce((s, p) => s + g.taken[p].length, 0);
    assert.ok(taken <= 12);
    assert.ok(g.winners.length >= 1);
    K.act(g, g.players[0], { type: 'restart' }, rng);
    assert.equal(g.phase, 'read');
  }
});

test('人がランダムに押しても必ず終わる', () => {
  const rng = seededRng(5);
  for (let n = 1; n <= 8; n++) {
    const g = K.setup(makePlayers(n), rng, { field: 12 });
    let steps = 0;
    while (g.phase !== 'end') {
      assert.ok(steps++ < 2000, '終わらない');
      if (g.phase === 'got') { K.act(g, g.players[0], { type: 'next' }, rng); continue; }
      const p = g.players.filter(x => !g.locked[x])[0];
      const cards = g.field.filter(x => x !== null);
      K.act(g, p, { type: 'grab', card: rng() < 0.6 ? g.current : cards[Math.floor(rng() * cards.length)] }, rng);
    }
  }
});

test('不正な操作は拒否される', () => {
  const g = K.setup(makePlayers(2), seededRng(6));
  const [a] = g.players;
  assert.throws(() => K.act(g, a, { type: 'grab', card: 999 }), GameError);
  assert.throws(() => K.act(g, a, { type: 'grab', card: '0' }), GameError);
  assert.throws(() => K.act(g, a, { type: 'wait' }), GameError, '人は wait を使えない');
  assert.throws(() => K.act(g, a, { type: 'next' }), GameError);
  assert.throws(() => K.act(g, a, { type: 'restart' }), GameError);
  assert.throws(() => K.act(g, 'nobody', { type: 'grab', card: g.current }), GameError);
  assert.throws(() => K.act(g, a, { type: 'peek' }), GameError);
});

test('view: 読む順（先の札）は出ない。答えは取られたあとだけ', () => {
  const g = K.setup(makePlayers(2), seededRng(7));
  const v = K.view(g, g.players[0]);
  assert.ok(!('order' in v));
  assert.equal(v.answer, null);
  assert.equal(v.reading, CARDS[g.current].text);
  K.act(g, g.players[0], { type: 'grab', card: g.current });
  assert.equal(K.view(g, null).answer, CARDS[g.current].kana);
});
