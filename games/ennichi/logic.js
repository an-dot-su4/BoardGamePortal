// 縁日めぐり（オリジナルのドラフト。手札から1枚取って、残りをとなりの人へ回す）
//
// 採用ルール:
//   - カードは屋台5種（だんご・かき氷・金魚すくい・射的・わたあめ）で、それぞれ 1〜3 の数字（1が4枚・2が4枚・3が3枚。全55枚）
//   - ラウンドのはじめに全員へ同じ枚数の手札を配る（2〜4人は8枚・5人は7枚・6人は6枚）
//   - 全員が同時に手札から1枚選んで自分の前に表向きに置き、残りの手札をとなりへ回す（ラウンドごとに左・右・左）。手札がなくなるまで続ける
//   - ラウンドの終わりに、屋台ごとに数字の合計をくらべる。1位は5点・2位は2点（同点はどちらも同じ点。そのあとの順位は1つ下がる）
//     5種類すべてそろえた人は +3点
//   - 3ラウンドの合計点で勝負
import { GameError, shuffle } from '../../js/util.js';

export const KINDS = [
  { id: 'dango', name: 'だんご', icon: '🍡' },
  { id: 'kakigori', name: 'かき氷', icon: '🍧' },
  { id: 'kingyo', name: '金魚すくい', icon: '🐟' },
  { id: 'shateki', name: '射的', icon: '🎯' },
  { id: 'wataame', name: 'わたあめ', icon: '🍭' },
];
const KIND_IDS = KINDS.map(k => k.id);
export const FIRST = 5, SECOND = 2, ALL_KINDS = 3;
export const ROUNDS = 3;
const VALUES = [1, 1, 1, 1, 2, 2, 2, 2, 3, 3, 3];

export const handSize = n => (n <= 4 ? 8 : n === 5 ? 7 : 6);
export const kindOf = id => KINDS.find(k => k.id === id);
export const cardLabel = c => `${kindOf(c.k).icon}${c.v}`;
const name = (g, p) => g.names[p];
const log = (g, text) => {
  g.log.push(text);
  if (g.log.length > 40) g.log.splice(0, g.log.length - 40);
};

export function makeDeck() {
  const deck = [];
  for (const k of KIND_IDS) VALUES.forEach((v, i) => deck.push({ id: `${k}${i}`, k, v }));
  return deck;
}

// 前に置いたカードから、屋台ごとの合計
export const totals = cards => Object.fromEntries(KIND_IDS.map(k => [k, cards.filter(c => c.k === k).reduce((s, c) => s + c.v, 0)]));

// ラウンドの点数（{ 人: { 屋台: 点, all: 点, total } }）
export function scoreRound(tableaus) {
  const ps = Object.keys(tableaus);
  const tot = Object.fromEntries(ps.map(p => [p, totals(tableaus[p])]));
  const out = Object.fromEntries(ps.map(p => [p, { total: 0 }]));
  for (const k of KIND_IDS) {
    const vals = [...new Set(ps.map(p => tot[p][k]).filter(v => v > 0))].sort((a, b) => b - a);
    for (const p of ps) {
      const v = tot[p][k];
      const pts = v <= 0 ? 0 : v === vals[0] ? FIRST : v === vals[1] && ps.filter(q => tot[q][k] === vals[0]).length === 1 ? SECOND : 0;
      out[p][k] = pts;
      out[p].total += pts;
    }
  }
  for (const p of ps) {
    const all = KIND_IDS.every(k => tot[p][k] > 0) ? ALL_KINDS : 0;
    out[p].all = all;
    out[p].total += all;
  }
  return out;
}

export function setup(players, rng = Math.random) {
  if (players.length < 2 || players.length > 6) throw new GameError('縁日めぐりは2〜6人で遊びます');
  const ids = players.map(p => p.id);
  const g = {
    players: ids,
    names: Object.fromEntries(players.map(p => [p.id, p.name])),
    bots: players.filter(p => p.bot).map(p => p.id),
    scores: Object.fromEntries(ids.map(p => [p, 0])),
    round: 0,
    log: [],
    seq: 0,
  };
  startRound(g, rng);
  return g;
}

function startRound(g, rng) {
  g.round++;
  const deck = shuffle(makeDeck(), rng);
  const n = handSize(g.players.length);
  g.hands = Object.fromEntries(g.players.map(p => [p, deck.splice(0, n)]));
  g.tableau = Object.fromEntries(g.players.map(p => [p, []]));
  g.picked = {}; // 人 → このターンに選んだカード（全員そろうまで秘密）
  g.dir = g.round % 2 === 1 ? 1 : -1; // 1: 左（次の人）へ
  g.turnNo = 1;
  g.phase = 'pick';
  g.result = null;
  g.lastPicks = null;
  log(g, `第${g.round}ラウンド。手札は${n}枚、${g.dir === 1 ? '左' : '右'}へ回します`);
}

function reveal(g) {
  const shown = {};
  for (const p of g.players) {
    const c = g.picked[p];
    g.hands[p] = g.hands[p].filter(x => x.id !== c.id);
    g.tableau[p].push(c);
    shown[p] = c;
  }
  g.lastPicks = shown;
  g.picked = {};
  // 手札を回す
  const n = g.players.length;
  const next = {};
  g.players.forEach((p, i) => { next[g.players[(i + g.dir + n) % n]] = g.hands[p]; });
  g.hands = next;
  if (g.hands[g.players[0]].length === 0) return endRound(g);
  g.turnNo++;
}

function endRound(g) {
  const sc = scoreRound(g.tableau);
  for (const p of g.players) g.scores[p] += sc[p].total;
  g.result = sc;
  log(g, `第${g.round}ラウンドの点: ${g.players.map(p => `${name(g, p)} +${sc[p].total}`).join('・')}`);
  if (g.round >= ROUNDS) {
    g.phase = 'end';
    const top = Math.max(...g.players.map(p => g.scores[p]));
    g.winners = g.players.filter(p => g.scores[p] === top);
    log(g, `🏆 ${g.winners.map(p => name(g, p)).join('・')} さんの勝ち！（${top}点）`);
  } else g.phase = 'result';
}

export function act(g, pid, action, rng = Math.random) {
  if (!g.players.includes(pid)) throw new GameError('観戦中は選べません');
  const type = action?.type;
  if (type === 'restart') {
    if (g.phase !== 'end') throw new GameError('まだゲームの途中です');
    const next = setup(g.players.map(p => ({ id: p, name: g.names[p], bot: g.bots.includes(p) })), rng);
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
  if (type !== 'pick') throw new GameError('不明な操作です');
  if (g.phase !== 'pick') throw new GameError('今は選べません');
  if (g.picked[pid]) throw new GameError('このターンはもう選びました');
  const c = g.hands[pid].find(x => x.id === action.card);
  if (!c) throw new GameError('手札にないカードです');
  g.picked[pid] = c;
  g.seq++;
  if (g.players.every(p => g.picked[p])) reveal(g);
}

export function view(g, pid) {
  const seated = g.players.includes(pid);
  return {
    phase: g.phase,
    seq: g.seq,
    me: seated ? pid : null,
    round: g.round,
    totalRounds: ROUNDS,
    turnNo: g.turnNo,
    turns: handSize(g.players.length),
    dir: g.dir,
    hand: seated ? g.hands[pid] : [],
    myPick: seated ? g.picked[pid]?.id ?? null : null,
    lastPicks: g.lastPicks,
    result: g.result,
    winners: g.phase === 'end' ? g.winners : null,
    log: g.log.slice(-12),
    players: g.players.map(p => ({
      id: p, name: g.names[p], bot: g.bots.includes(p), score: g.scores[p],
      tableau: g.tableau[p], picked: !!g.picked[p], handCount: g.hands[p].length,
    })),
  };
}

// ---- CPU ----
// 今のみんなの前のカードで点数を計算し、取ったときにいちばん点が増えるカードを選ぶ
export function bot(g, pid, rng = Math.random) {
  if (g.phase !== 'pick' || g.picked[pid]) return null;
  const base = scoreRound(g.tableau)[pid].total;
  let best = [], top = -Infinity;
  for (const c of g.hands[pid]) {
    const tab = { ...g.tableau, [pid]: [...g.tableau[pid], c] };
    const mine = totals(g.tableau[pid]);
    let s = scoreRound(tab)[pid].total - base;
    s += c.v * 0.4 + (mine[c.k] === 0 ? 0.6 : 0) + rng() * 0.3;
    if (s > top) { top = s; best = [c]; } else if (s === top) best.push(c);
  }
  return { type: 'pick', card: best[0].id };
}
