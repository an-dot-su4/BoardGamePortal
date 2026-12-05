// なわばり争奪（オリジナル。点の違う土地に、全員がこっそり兵を割り振る。いちばん多く置いた人がその土地の点を取る）
//
// 採用ルール:
//   - 兵はゲーム全体で1人40人。使った兵は戻らない
//   - 毎ラウンド、5つの土地に 1〜6 の点が出る（全員に見える）
//   - 全員が同時に、残りの兵から好きなだけ土地に割り振る（0人でもよい）。全員が決めたらいっせいに開く
//   - 土地ごとに、いちばん多く置いた人がその点を取る。いちばんが同数なら、だれも取れない
//   - 5ラウンドの合計点がいちばん多い人の勝ち（同点なら残りの兵が多い人）
import { GameError } from '../../js/util.js';

export const LANDS = 5;
export const ROUNDS = 5;
export const ARMY = 40;
export const LAND_NAMES = ['北の森', '東の港', '南の畑', '西の山', 'まんなかの町'];
export const LAND_ICONS = ['🌲', '⚓', '🌾', '⛰️', '🏘️'];

const name = (g, p) => g.names[p];
const log = (g, text) => {
  g.log.push(text);
  if (g.log.length > 40) g.log.splice(0, g.log.length - 40);
};

export function setup(players, rng = Math.random) {
  if (players.length < 2 || players.length > 6) throw new GameError('なわばり争奪は2〜6人で遊びます');
  const ids = players.map(p => p.id);
  const g = {
    players: ids,
    names: Object.fromEntries(players.map(p => [p.id, p.name])),
    bots: players.filter(p => p.bot).map(p => p.id),
    scores: Object.fromEntries(ids.map(p => [p, 0])),
    army: Object.fromEntries(ids.map(p => [p, ARMY])),
    wins: Object.fromEntries(ids.map(p => [p, 0])),
    history: [],
    round: 0,
    log: [],
    seq: 0,
  };
  startRound(g, rng);
  return g;
}

function startRound(g, rng) {
  g.round++;
  g.values = Array.from({ length: LANDS }, () => 1 + Math.floor(rng() * 6));
  g.orders = {};
  g.phase = 'plan';
  g.result = null;
}

function reveal(g) {
  const won = Array(LANDS).fill(null);
  const gained = Object.fromEntries(g.players.map(p => [p, 0]));
  for (let i = 0; i < LANDS; i++) {
    const top = Math.max(...g.players.map(p => g.orders[p][i]));
    if (top <= 0) continue;
    const at = g.players.filter(p => g.orders[p][i] === top);
    if (at.length === 1) { won[i] = at[0]; gained[at[0]] += g.values[i]; }
  }
  for (const p of g.players) {
    g.scores[p] += gained[p];
    g.army[p] -= g.orders[p].reduce((a, b) => a + b, 0);
  }
  g.result = { values: g.values, orders: g.orders, won, gained };
  g.history.push(g.result);
  log(g, `第${g.round}ラウンド: ${g.players.map(p => `${name(g, p)} +${gained[p]}`).join('・')}`);
  if (g.round >= ROUNDS) {
    g.phase = 'end';
    const key = p => g.scores[p] * 1000 + g.army[p];
    const top = Math.max(...g.players.map(key));
    g.winners = g.players.filter(p => key(p) === top);
    for (const p of g.winners) g.wins[p]++;
    log(g, `🏆 ${g.winners.map(p => name(g, p)).join('・')} さんの勝ち！`);
  } else g.phase = 'result';
}

export function act(g, pid, action, rng = Math.random) {
  if (!g.players.includes(pid)) throw new GameError('観戦中は操作できません');
  const type = action?.type;
  if (type === 'restart') {
    if (g.phase !== 'end') throw new GameError('まだゲームの途中です');
    const keep = g.wins;
    const next = setup(g.players.map(p => ({ id: p, name: g.names[p], bot: g.bots.includes(p) })), rng);
    for (const k of Object.keys(g)) delete g[k];
    Object.assign(g, next, { wins: keep });
    return;
  }
  if (type === 'next') {
    if (g.phase !== 'result') throw new GameError('まだ次のラウンドには進めません');
    startRound(g, rng);
    g.seq++;
    return;
  }
  if (type !== 'plan') throw new GameError('不明な操作です');
  if (g.phase !== 'plan') throw new GameError('今は兵を割り振れません');
  if (g.orders[pid]) throw new GameError('このラウンドはもう決めました');
  const a = action.alloc;
  if (!Array.isArray(a) || a.length !== LANDS || !a.every(n => Number.isInteger(n) && n >= 0 && n <= ARMY)) throw new GameError('土地ごとの兵の数を決めてください');
  const sum = a.reduce((x, y) => x + y, 0);
  if (sum > g.army[pid]) throw new GameError(`兵が足りません（残り${g.army[pid]}人）`);
  g.orders[pid] = a.slice();
  g.seq++;
  if (g.players.every(p => g.orders[p])) reveal(g);
}

export function view(g, pid) {
  const seated = g.players.includes(pid);
  return {
    phase: g.phase,
    seq: g.seq,
    me: seated ? pid : null,
    round: g.round,
    totalRounds: ROUNDS,
    values: g.values,
    myOrder: seated ? g.orders[pid] ?? null : null,
    result: g.phase === 'plan' ? null : g.result,
    history: g.history,
    winners: g.phase === 'end' ? g.winners : null,
    log: g.log.slice(-10),
    players: g.players.map(p => ({
      id: p, name: g.names[p], bot: g.bots.includes(p), score: g.scores[p], army: g.army[p], wins: g.wins[p], decided: !!g.orders[p],
    })),
  };
}

// ---- CPU ----
// ほかの人がそれぞれの土地に置きそうな数を、これまでの置き方（点の高い順に何人置いたか）から見こみ、
// 「点 ÷ 取るのに要る兵」が大きい土地から順に、見こみより1人多く置く
function expectedBids(g, q) {
  const left = ROUNDS - g.round + 1;
  const pace = g.army[q] / left;
  const rank = g.values.map((v, i) => ({ v, i })).sort((a, b) => b.v - a.v);
  const out = Array(LANDS).fill(0);
  if (!g.history.length) {
    const tot = g.values.reduce((a, b) => a + b, 0);
    g.values.forEach((v, i) => { out[i] = (pace * v) / tot; });
    return out;
  }
  // 過去のラウンドで、点の高い順 r 番目の土地に使った割合の平均
  const share = Array(LANDS).fill(0);
  for (const h of g.history) {
    const spent = h.orders[q].reduce((a, b) => a + b, 0) || 1;
    const order = h.values.map((v, i) => ({ v, i })).sort((a, b) => b.v - a.v);
    order.forEach((x, r) => { share[r] += h.orders[q][x.i] / spent / g.history.length; });
  }
  rank.forEach((x, r) => { out[x.i] = pace * share[r]; });
  return out;
}

export function bot(g, pid, rng = Math.random) {
  if (g.phase !== 'plan' || g.orders[pid]) return null;
  const left = ROUNDS - g.round + 1;
  const budget = left === 1 ? g.army[pid] : Math.min(g.army[pid], Math.round((g.army[pid] / left) * (0.8 + rng() * 0.5)));
  const others = g.players.filter(p => p !== pid).map(q => expectedBids(g, q));
  const cost = g.values.map((_, i) => Math.max(1, Math.floor(Math.max(...others.map(b => b[i]))) + 1 + (rng() < 0.3 ? 1 : 0)));
  // 見こみに少しゆらぎを入れて、CPU どうしが同じ土地を同じ数で取り合わない（同数はだれも取れない）ようにする
  const lands = g.values.map((v, i) => ({ i, v, c: cost[i], r: (v / cost[i]) * (0.4 + rng() * 1.2) })).sort((a, b) => b.r - a.r);
  const alloc = Array(LANDS).fill(0);
  let rest = budget;
  const taken = [];
  for (const x of lands) if (x.c <= rest) { alloc[x.i] = x.c; rest -= x.c; taken.push(x.i); }
  // あまった兵は、取りにいく土地の点の高い順に上乗せ
  const order = taken.length ? taken.slice().sort((a, b) => g.values[b] - g.values[a]) : [lands[0].i];
  while (rest > 0) { alloc[order[Math.floor(rng() * order.length)]]++; rest--; }
  return { type: 'plan', alloc };
}
