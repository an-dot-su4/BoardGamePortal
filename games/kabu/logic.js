// うわさの株式市場（オリジナル。こっそり知った「うわさ」をもとに株を売り買いして、いちばんのお金持ちを目指す）
//
// 採用ルール:
//   - 会社は4つ。株価はどれも 10 から。各自 100 円を持って始める
//   - 毎ラウンドのはじめに、全員に「うわさ」カードを2枚ずつこっそり配る（例: 鉄道 +3）。
//     さらに「ニュース」を1枚、全員に見えるように開く
//   - 順番に1人ずつ、今の株価で好きなだけ売り買いする（売りが先、そのお金で買える）。前の人の売り買いは全員に見える
//   - 全員が終わったら、全員のうわさとニュースを開き、その合計だけ各社の株価が動く（1〜50 の間）
//   - 決めたラウンド数（標準6）のあと、お金＋持ち株の値打ち がいちばん多い人の勝ち
import { GameError, shuffle } from '../../js/util.js';

export const COMPANIES = [
  { id: 'A', name: 'おにぎり屋', icon: '🍙' },
  { id: 'B', name: '鉄道', icon: '🚃' },
  { id: 'C', name: 'ゲーム会社', icon: '🎮' },
  { id: 'D', name: '農園', icon: '🌾' },
];
const IDS = COMPANIES.map(c => c.id);
const DELTAS = [-4, -3, -2, -2, -1, -1, 1, 1, 2, 2, 3, 4];
export const ROUND_COUNTS = [4, 6, 8];
export const START_PRICE = 10;
export const START_CASH = 100;
const MIN_PRICE = 1, MAX_PRICE = 50;
const RUMORS = 2;

export function normalizeOptions(o) {
  return { rounds: ROUND_COUNTS.includes(Number(o?.rounds)) ? Number(o.rounds) : 6 };
}

export const companyName = id => COMPANIES.find(c => c.id === id)?.name ?? '?';
export const cardLabel = c => `${companyName(c.c)} ${c.d > 0 ? '+' : ''}${c.d}`;
const name = (g, p) => g.names[p];
const log = (g, text) => {
  g.log.push(text);
  if (g.log.length > 40) g.log.splice(0, g.log.length - 40);
};
export const worth = (g, p) => g.cash[p] + IDS.reduce((s, c) => s + g.shares[p][c] * g.price[c], 0);

export function setup(players, rng = Math.random, options = {}) {
  if (players.length < 2 || players.length > 6) throw new GameError('うわさの株式市場は2〜6人で遊びます');
  const ids = players.map(p => p.id);
  const g = {
    players: ids,
    names: Object.fromEntries(players.map(p => [p.id, p.name])),
    bots: players.filter(p => p.bot).map(p => p.id),
    options: normalizeOptions(options),
    price: Object.fromEntries(IDS.map(c => [c, START_PRICE])),
    cash: Object.fromEntries(ids.map(p => [p, START_CASH])),
    shares: Object.fromEntries(ids.map(p => [p, Object.fromEntries(IDS.map(c => [c, 0]))])),
    history: [Object.fromEntries(IDS.map(c => [c, START_PRICE]))],
    round: 0,
    first: Math.floor(rng() * ids.length),
    log: [],
    seq: 0,
  };
  startRound(g, rng);
  return g;
}

function startRound(g, rng) {
  g.round++;
  const deck = shuffle(IDS.flatMap(c => DELTAS.map(d => ({ c, d }))), rng);
  g.rumors = Object.fromEntries(g.players.map(p => [p, deck.splice(0, RUMORS)]));
  g.news = deck.pop();
  g.trades = []; // [{ by, orders }]
  g.order = g.players.map((_, i) => g.players[(g.first + g.round - 1 + i) % g.players.length]);
  g.turn = g.order[0];
  g.phase = 'trade';
  g.result = null;
  log(g, `第${g.round}ラウンド。ニュース: ${cardLabel(g.news)}`);
}

function resolve(g) {
  const change = Object.fromEntries(IDS.map(c => [c, 0]));
  change[g.news.c] += g.news.d;
  for (const p of g.players) for (const r of g.rumors[p]) change[r.c] += r.d;
  const before = { ...g.price };
  for (const c of IDS) g.price[c] = Math.min(MAX_PRICE, Math.max(MIN_PRICE, g.price[c] + change[c]));
  g.history.push({ ...g.price });
  g.result = { before, change, rumors: g.rumors, news: g.news };
  log(g, `株価: ${COMPANIES.map(c => `${c.icon}${g.price[c.id]}（${g.price[c.id] - before[c.id] >= 0 ? '+' : ''}${g.price[c.id] - before[c.id]}）`).join(' ')}`);
  g.turn = null;
  if (g.round >= g.options.rounds) {
    g.phase = 'end';
    const top = Math.max(...g.players.map(p => worth(g, p)));
    g.winners = g.players.filter(p => worth(g, p) === top);
    log(g, `🏆 ${g.winners.map(p => name(g, p)).join('・')} さんの勝ち！（${top}円）`);
  } else g.phase = 'result';
}

export function act(g, pid, action, rng = Math.random) {
  if (!g.players.includes(pid)) throw new GameError('観戦中は取引できません');
  const type = action?.type;
  if (type === 'restart') {
    if (g.phase !== 'end') throw new GameError('まだゲームの途中です');
    const next = setup(g.players.map(p => ({ id: p, name: g.names[p], bot: g.bots.includes(p) })), rng, g.options);
    for (const k of Object.keys(g)) delete g[k];
    Object.assign(g, next);
    return;
  }
  if (type === 'next') {
    if (g.phase !== 'result') throw new GameError('まだ次のラウンドには進めません');
    startRound(g, rng);
    g.seq++;
    return;
  }
  if (type !== 'trade') throw new GameError('不明な操作です');
  if (g.phase !== 'trade') throw new GameError('今は取引できません');
  if (g.turn !== pid) throw new GameError('あなたの番ではありません');
  const raw = action.orders;
  if (!raw || typeof raw !== 'object') throw new GameError('売り買いの数を決めてください');
  const orders = {};
  for (const c of IDS) {
    const n = raw[c] ?? 0;
    if (!Number.isInteger(n) || Math.abs(n) > 9999) throw new GameError('株の数は整数で決めてください');
    if (n < 0 && -n > g.shares[pid][c]) throw new GameError(`${companyName(c)}の株はそんなに持っていません`);
    orders[c] = n;
  }
  if (Object.keys(raw).some(k => !IDS.includes(k))) throw new GameError('ない会社です');
  const cost = IDS.reduce((s, c) => s + orders[c] * g.price[c], 0);
  if (cost > g.cash[pid]) throw new GameError('お金が足りません');
  for (const c of IDS) g.shares[pid][c] += orders[c];
  g.cash[pid] -= cost;
  g.trades.push({ by: pid, orders });
  const text = IDS.filter(c => orders[c]).map(c => `${companyName(c)}を${Math.abs(orders[c])}株${orders[c] > 0 ? '買い' : '売り'}`).join('、');
  log(g, `${name(g, pid)}: ${text || '見送り'}`);
  g.seq++;
  const i = g.order.indexOf(pid);
  if (i + 1 < g.order.length) g.turn = g.order[i + 1];
  else resolve(g);
}

export function view(g, pid) {
  const seated = g.players.includes(pid);
  const open = g.phase !== 'trade';
  return {
    phase: g.phase,
    seq: g.seq,
    me: seated ? pid : null,
    round: g.round,
    totalRounds: g.options.rounds,
    companies: COMPANIES,
    price: g.price,
    history: g.history,
    news: g.news,
    myRumors: seated ? g.rumors[pid] : [],
    turn: g.turn,
    order: g.order,
    trades: g.trades,
    result: open ? g.result : null,
    winners: g.phase === 'end' ? g.winners : null,
    log: g.log.slice(-12),
    players: g.players.map(p => ({
      id: p, name: g.names[p], bot: g.bots.includes(p), cash: g.cash[p], shares: g.shares[p], worth: worth(g, p),
    })),
  };
}

// ---- CPU ----
// 自分のうわさ＋ニュースで値動きを見こみ、前の人の売り買いからもうわさを読む（買った会社は上がりそう）
export function bot(g, pid, rng = Math.random) {
  if (g.phase !== 'trade' || g.turn !== pid) return null;
  const est = Object.fromEntries(IDS.map(c => [c, 0]));
  est[g.news.c] += g.news.d;
  for (const r of g.rumors[pid]) est[r.c] += r.d;
  for (const t of g.trades) for (const c of IDS) if (t.orders[c]) est[c] += Math.sign(t.orders[c]) * 1.2;
  for (const c of IDS) est[c] += (rng() - 0.5) * 0.6;
  const orders = Object.fromEntries(IDS.map(c => [c, 0]));
  let cash = g.cash[pid];
  // 下がりそうな株は売る
  for (const c of IDS) if (est[c] < 0.5 && g.shares[pid][c]) { orders[c] = -g.shares[pid][c]; cash += g.shares[pid][c] * g.price[c]; }
  // いちばん上がりそうな株を、値上がり率の高い順に買う
  const picks = IDS.filter(c => est[c] >= 1).sort((a, b) => est[b] / g.price[b] - est[a] / g.price[a]);
  if (picks.length) {
    const c = picks[0];
    const n = Math.floor(cash / g.price[c]);
    if (n > 0) orders[c] += n;
  }
  return { type: 'trade', orders };
}
