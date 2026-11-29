import test from 'node:test';
import assert from 'node:assert/strict';
import * as N from '../games/ngword/logic.js';
import { TOPICS, WORDS } from '../games/ngword/words.js';
import { GameError, seededRng } from '../js/util.js';
import { makePlayers } from './sim-helpers.js';

const idx = show => WORDS.findIndex(w => w.show === show);

test('言葉の候補がそろっている（重複なし・人数分以上）', () => {
  assert.ok(WORDS.length >= 50);
  assert.equal(new Set(WORDS.map(w => w.show)).size, WORDS.length);
  assert.ok(TOPICS.length >= 20);
  for (const w of WORDS) {
    assert.ok(w.forms.length >= 1 && w.forms.every(f => N.norm(f).length >= 1), w.show);
    assert.ok(N.hits(w.show, w), `画面に出す「${w.show}」そのものを書いてもアウトになる`);
  }
});

test('ひらがな・カタカナ・漢字・全角半角をそろえて見つける', () => {
  const w = WORDS[idx('すごい')];
  assert.ok(N.hits('それスゴイね', w));
  assert.ok(N.hits('凄いじゃん', w));
  assert.ok(N.hits('す ご い', w), '空白をはさんでもアウト');
  assert.ok(!N.hits('すてきだね', w));
  assert.ok(N.hits('ＧＡＭＥしよう', WORDS[idx('ゲーム')]));
  assert.ok(N.hits('ﾗｰﾒﾝ食べたい', WORDS[idx('ラーメン')]), '半角カナ');
});

test('自分の NGワードを言うとアウト。最後の1人で終わり', () => {
  const g = N.setup(makePlayers(3), seededRng(1));
  const [a, b, c] = g.players;
  g.word = { [a]: idx('すごい'), [b]: idx('猫'), [c]: idx('雨') };
  N.act(g, a, { type: 'say', text: 'ねこが好き' }); // ほかの人の言葉はセーフ
  assert.equal(g.out[a], undefined);
  N.act(g, b, { type: 'say', text: 'うちのネコがね' });
  assert.ok(g.out[b]);
  assert.equal(g.msgs.at(-1).hit, '猫');
  N.act(g, b, { type: 'say', text: 'ネコネコ' }); // アウト後も話せる
  assert.equal(g.phase, 'talk');
  N.act(g, c, { type: 'say', text: '明日は雨かな' });
  assert.equal(g.phase, 'end');
  assert.deepEqual(g.winners, [a]);
  assert.equal(g.wins[a], 1);
  N.act(g, b, { type: 'restart' });
  assert.equal(g.phase, 'talk');
  assert.equal(g.count, 0);
});

test('発言数の上限で終わり、残った人の勝ち', () => {
  const rng = seededRng(2);
  for (let n = 2; n <= 8; n++) for (const limit of N.LIMITS) {
    const g = N.setup(makePlayers(n), rng, { limit });
    let k = 0;
    while (g.phase !== 'end') {
      assert.ok(k++ < 500, '終わらない');
      const p = g.players[Math.floor(rng() * n)];
      const w = WORDS[Math.floor(rng() * WORDS.length)];
      N.act(g, p, { type: 'say', text: `それは${w.forms[0]}だよ` }, rng);
    }
    assert.ok(g.count <= limit);
    assert.ok(g.winners.every(p => !g.out[p]));
    assert.ok(g.winners.length <= 1 || g.count === limit);
  }
});

test('不正な操作は拒否される・ゲーム中は共通チャットを止める', () => {
  const g = N.setup(makePlayers(2), seededRng(3));
  const [a] = g.players;
  assert.equal(N.canChat(g, a), false);
  assert.throws(() => N.act(g, a, { type: 'say', text: '' }), GameError);
  assert.throws(() => N.act(g, a, { type: 'say', text: '   ' }), GameError);
  assert.throws(() => N.act(g, a, { type: 'say', text: 'あ'.repeat(81) }), GameError);
  assert.throws(() => N.act(g, a, { type: 'say', text: 123 }), GameError);
  assert.throws(() => N.act(g, a, { type: 'restart' }), GameError);
  assert.throws(() => N.act(g, 'nobody', { type: 'say', text: 'こんにちは' }), GameError);
  assert.throws(() => N.act(g, a, { type: 'fly' }), GameError);
  const before = g.topic;
  N.act(g, a, { type: 'topic' });
  assert.notEqual(g.topic, before);
  assert.equal(g.count, 0, 'お題の変更は発言数に数えない');
});

test('自分の NGワードは view に出ない（アウトか終わったら見える）', () => {
  const g = N.setup(makePlayers(3), seededRng(4));
  const [a, b] = g.players;
  const v = N.view(g, a);
  const mine = WORDS[g.word[a]];
  assert.equal(v.players.find(p => p.id === a).word, null);
  assert.equal(v.players.find(p => p.id === b).word, WORDS[g.word[b]].show);
  const json = JSON.stringify(v);
  assert.ok(!json.includes(`"${mine.show}"`));
  assert.ok(!json.includes('"word":' + g.word[a]));
  // 観戦者は全員の言葉が見える
  assert.ok(N.view(g, null).players.every(p => p.word));
  N.act(g, a, { type: 'say', text: `${mine.forms[0]}!` });
  assert.equal(N.view(g, a).players.find(p => p.id === a).word, mine.show);
});
