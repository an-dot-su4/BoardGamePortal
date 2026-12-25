// こいこい（花札の2人遊び。同じ月の札を合わせて取り、役ができたら「こいこい」で続けるか「勝負」で上がるかを決める）
//
// 採用ルール（よくある遊び方を少しかんたんにしたもの）:
//   - 48枚。2人に8枚ずつ、場に8枚。残りは山札。場に同じ月が4枚出たら配り直し
//   - 手番: 手札を1枚出し、場に同じ月の札があれば合わせて2枚とも取る（2枚あればどちらかを選ぶ。3枚あれば4枚とも取る）。
//     なければその札を場に置く。続けて山札を1枚めくり、同じように合わせる（2枚あるときは点の高い方を取る）
//   - 役（光・タネ・短冊・カスの組み合わせ）ができたり増えたりしたら、「こいこい」（続ける）か「勝負」（上がる）を選ぶ
//   - 勝負: 役の点をもらう。7点以上なら2倍。相手が「こいこい」していたらさらに2倍
//   - 2人とも手札がなくなったら流れ（点なし）。決めた月数（標準6か月）で合計点の多い人の勝ち
import { GameError, shuffle } from '../../js/util.js';
import { CARD, CARDS, TYPE_VALUE, yakuOf, yakuPoints } from './cards.js';

export const ROUND_COUNTS = [3, 6, 12];

export function normalizeOptions(o) {
  return { rounds: ROUND_COUNTS.includes(Number(o?.rounds)) ? Number(o.rounds) : 6 };
}

const name = (g, p) => g.names[p];
const log = (g, text) => {
  g.log.push(text);
  if (g.log.length > 40) g.log.splice(0, g.log.length - 40);
};
const value = id => TYPE_VALUE[CARD[id].type];

export function setup(players, rng = Math.random, options) {
  if (players.length !== 2) throw new GameError('こいこいは2人で遊びます');
  const ids = players.map(p => p.id);
  const g = {
    players: ids,
    names: Object.fromEntries(players.map(p => [p.id, p.name])),
    bots: players.filter(p => p.bot).map(p => p.id),
    options: normalizeOptions(options),
    wins: Object.fromEntries(ids.map(p => [p, 0])),
    games: 0,
    dealer: Math.floor(rng() * 2),
    log: [],
  };
  startGame(g, rng);
  return g;
}

function startGame(g, rng) {
  g.games++;
  g.round = 0;
  g.score = Object.fromEntries(g.players.map(p => [p, 0]));
  g.winners = null;
  startRound(g, rng);
}

function startRound(g, rng) {
  g.round++;
  for (let t = 0; t < 100; t++) {
    const deck = shuffle(CARDS.map(c => c.id), rng);
    const field = deck.slice(16, 24);
    const months = {};
    for (const id of field) months[CARD[id].m] = (months[CARD[id].m] || 0) + 1;
    if (Object.values(months).some(n => n >= 4)) continue;
    g.hands = { [g.players[0]]: deck.slice(0, 8), [g.players[1]]: deck.slice(8, 16) };
    g.field = field;
    g.deck = deck.slice(24);
    break;
  }
  g.taken = Object.fromEntries(g.players.map(p => [p, []]));
  g.koi = Object.fromEntries(g.players.map(p => [p, 0])); // こいこいした回数
  g.yakuPts = Object.fromEntries(g.players.map(p => [p, 0]));
  g.turn = g.players[g.dealer % 2];
  g.phase = 'play';
  g.last = null;
  g.result = null;
  log(g, `第${g.round}月: 親は ${name(g, g.turn)} さん`);
}

// 札 id を場に出したときに合わせて取る。target は合わせる場の札（2枚候補のとき）
function match(g, pid, id, target) {
  const same = g.field.filter(f => CARD[f].m === CARD[id].m);
  if (!same.length) { g.field.push(id); return []; }
  let got;
  if (same.length === 1) got = [same[0]];
  else if (same.length === 3) got = same;
  else got = [target && same.includes(target) ? target : same.slice().sort((a, b) => value(b) - value(a))[0]];
  g.field = g.field.filter(f => !got.includes(f));
  g.taken[pid].push(id, ...got);
  return [id, ...got];
}

export function act(g, pid, action, rng = Math.random) {
  if (!g.players.includes(pid)) throw new GameError('参加者ではありません');
  const type = action?.type;
  if (type === 'restart') {
    if (g.phase !== 'end') throw new GameError('まだ途中です');
    startGame(g, rng);
    return;
  }
  if (type === 'next') {
    if (g.phase !== 'result') throw new GameError('まだ次へは進めません');
    if (g.round >= g.options.rounds) finish(g);
    else startRound(g, rng);
    return;
  }
  if (g.turn !== pid) throw new GameError('あなたの番ではありません');
  if (g.phase === 'koikoi') {
    if (type === 'koi') {
      g.koi[pid]++;
      log(g, `🔥 ${name(g, pid)} さん「こいこい！」`);
      endTurn(g);
      return;
    }
    if (type === 'stop') {
      win(g, pid);
      return;
    }
    throw new GameError('「こいこい」か「勝負」を選んでください');
  }
  if (g.phase !== 'play') throw new GameError('いまは出せません');
  if (type !== 'play') throw new GameError('その操作はできません');
  const id = action.card;
  if (typeof id !== 'string' || !g.hands[pid].includes(id)) throw new GameError('手札にない札です');
  const same = g.field.filter(f => CARD[f].m === CARD[id].m);
  if (same.length === 2 && !same.includes(action.target)) throw new GameError('合わせる場の札を選んでください');
  const before = yakuPoints(g.taken[pid]);
  g.hands[pid] = g.hands[pid].filter(c => c !== id);
  const got1 = match(g, pid, id, action.target);
  const drawn = g.deck.shift() ?? null;
  const got2 = drawn ? match(g, pid, drawn, null) : [];
  g.last = { by: pid, played: id, drawn, got: [...got1, ...got2] };
  const after = yakuPoints(g.taken[pid]);
  g.yakuPts[pid] = after;
  if (after > before) {
    log(g, `✨ ${name(g, pid)} さんの役: ${yakuOf(g.taken[pid]).map(([n, p]) => `${n}${p}点`).join('・')}`);
    // 手札がもうなければ自動で勝負
    if (!g.hands[pid].length) { win(g, pid); return; }
    g.phase = 'koikoi';
    return;
  }
  endTurn(g);
}

function endTurn(g) {
  g.phase = 'play';
  const other = g.players.find(p => p !== g.turn);
  if (!g.hands[other].length && !g.hands[g.turn].length) {
    g.phase = 'result';
    g.result = { winner: null, points: 0, yaku: [] };
    g.dealer++;
    log(g, '手札がなくなって流れ（点なし）');
    return;
  }
  g.turn = g.hands[other].length ? other : g.turn;
}

function win(g, pid) {
  const other = g.players.find(p => p !== pid);
  const yaku = yakuOf(g.taken[pid]);
  let pts = yaku.reduce((s, [, p]) => s + p, 0);
  const mult = [];
  if (pts >= 7) { pts *= 2; mult.push('7点以上で2倍'); }
  if (g.koi[other] > 0) { pts *= 2; mult.push('相手のこいこい返しで2倍'); }
  g.score[pid] += pts;
  g.phase = 'result';
  g.result = { winner: pid, points: pts, yaku, mult };
  g.dealer = g.players.indexOf(pid); // 勝った人が次の親
  log(g, `🎉 ${name(g, pid)} さん「勝負！」 ${pts}点${mult.length ? `（${mult.join('・')}）` : ''}`);
}

function finish(g) {
  g.phase = 'end';
  const top = Math.max(...g.players.map(p => g.score[p]));
  g.winners = g.players.filter(p => g.score[p] === top);
  for (const p of g.winners) g.wins[p]++;
  log(g, `🏆 ${g.winners.map(p => name(g, p)).join('・')} さんの勝ち！（${top}点）`);
}

export function view(g, pid) {
  const me = g.players.includes(pid) ? pid : null;
  return {
    phase: g.phase,
    games: g.games,
    round: g.round,
    rounds: g.options.rounds,
    me,
    turn: g.turn,
    field: g.field.slice(),
    deckCount: g.deck.length,
    hand: me ? g.hands[me].slice() : null,
    last: g.last ? { ...g.last, got: g.last.got.slice() } : null,
    result: g.result ? { ...g.result, yaku: g.result.yaku.map(y => y.slice()), mult: (g.result.mult ?? []).slice() } : null,
    winners: g.winners,
    log: g.log.slice(-8),
    players: g.players.map(p => ({
      id: p,
      name: g.names[p],
      bot: g.bots.includes(p),
      handCount: g.hands[p].length,
      taken: g.taken[p].slice(),
      yaku: yakuOf(g.taken[p]),
      koi: g.koi[p],
      score: g.score[p],
      wins: g.wins[p],
    })),
  };
}

// ── CPU ──
export function bot(g, pid, rng = Math.random) {
  if (g.turn !== pid) return null;
  if (g.phase === 'koikoi') {
    const pts = yakuPoints(g.taken[pid]);
    const other = g.players.find(p => p !== pid);
    const danger = yakuPoints(g.taken[other]) > 0 || g.koi[other] > 0;
    // 点が十分・残りが少ない・相手が役に近いときは勝負
    if (pts >= 5 || g.hands[pid].length <= 2 || danger || rng() < 0.4) return { type: 'stop' };
    return { type: 'koi' };
  }
  if (g.phase !== 'play') return null;
  const hand = g.hands[pid];
  let best = null, bestV = -Infinity;
  for (const id of hand) {
    const same = g.field.filter(f => CARD[f].m === CARD[id].m);
    if (same.length) {
      const target = same.length === 2 ? same.slice().sort((a, b) => value(b) - value(a))[0] : undefined;
      const got = same.length === 2 ? [target] : same;
      const trial = [...g.taken[pid], id, ...got];
      const v = got.reduce((s, c) => s + value(c), value(id)) + (yakuPoints(trial) - yakuPoints(g.taken[pid])) * 30 + rng();
      if (v > bestV) { bestV = v; best = { type: 'play', card: id, target }; }
    } else {
      // 取れないときは、点の低い札を場に捨てる
      const v = -value(id) * 2 + rng();
      if (v > bestV) { bestV = v; best = { type: 'play', card: id }; }
    }
  }
  return best;
}
