import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { YAKU } from '../mahjong/yakulist.js';
import { parse } from '../mahjong/tiles.js';
import { score } from '../mahjong/score.js';

const all = YAKU.flatMap(g => g.list);
const names = new Set(all.map(y => y.name));
// score.js の役名 → 役一覧での名前
const listName = n => n.replace(/^自風 .*/, '自風牌').replace(/^場風 .*/, '場風牌');

test('score.js が数える役は、すべて役一覧にのっている', () => {
  const src = readFileSync(new URL('../mahjong/score.js', import.meta.url), 'utf8');
  const found = new Set();
  for (const m of src.matchAll(/(?:add|yakuman\.push)\(['`]([^'`$]+)['`]/g)) found.add(m[1]);
  for (const m of src.matchAll(/add\(tsumo \? '([^']+)' : '([^']+)'/g)) { found.add(m[1]); found.add(m[2]); }
  found.add('自風 東'); found.add('場風 東'); found.add('ドラ'); found.add('裏ドラ');
  assert.ok(found.size > 30, `役名を読み取れている（${found.size}）`);
  for (const n of found) assert.ok(names.has(listName(n)), `${n} が役一覧にない`);
});

test('ドラの種類と、役満・ダブル役満がのっている', () => {
  for (const n of ['ドラ', '裏ドラ', '槓ドラ', '槓裏ドラ', '赤ドラ']) assert.ok(names.has(n), n);
  for (const n of ['国士無双', '四暗刻', '大三元', '小四喜', '字一色', '緑一色', '清老頭', '四槓子', '九蓮宝燈', '天和', '地和',
    '国士無双十三面待ち', '四暗刻単騎', '純正九蓮宝燈', '大四喜']) assert.ok(names.has(n), n);
});

test('例の牌は正しい表記で、14枚の例はその役でアガれる', () => {
  for (const y of all) {
    if (!y.ex) continue;
    const tiles = parse(y.ex);
    if (tiles.length !== 14 || y.local || y.calc === false) continue;
    const r = score({ hand: tiles, winTile: tiles.at(-1), seatWind: '2z', roundWind: '1z' });
    assert.ok(r.ok, `${y.name} の例: ${r.reason}`);
    assert.ok(r.yaku.some(x => listName(x.name) === y.name), `${y.name} の例でつく役: ${r.yaku.map(x => x.name).join('・')}`);
  }
});
