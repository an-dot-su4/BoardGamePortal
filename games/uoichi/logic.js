// 朝の魚市場（オリジナルの競り上げ。魚の箱を1つずつ競りにかけ、同じ種類を集めるほど点が大きくなる）
//
// 採用ルール:
//   - 各自 30 文から。魚の箱は5種類（まぐろ・たい・さば・いか・えび）×4箱＝20箱。よく混ぜて15箱を競りにかける
//   - 1箱ずつ開いて競る。競り人の左の人から順に「値を上げる」か「おりる」。おりた人はその箱ではもう競れない
//     ほかの全員がおりたら、いちばん高い値をつけた人がその値を払って箱をもらう（だれも値をつけなければ流れる）
//   - 競り人は箱ごとに左へ回る
//   - 15箱が終わったら点を数える。同じ魚が 1箱=1点・2箱=3点・3箱=6点・4箱=10点。残ったお金は5文ごとに1点
//   - 点の多い人の勝ち（同点なら残ったお金が多い人）
import { GameError, shuffle } from '../../js/util.js';

export const FISH = [
  { id: 'maguro', name: 'まぐろ', icon: '🐟' },
  { id: 'tai', name: 'たい', icon: '🎏' },
  { id: 'saba', name: 'さば', icon: '🐠' },
  { id: 'ika', name: 'いか', icon: '🦑' },
  { id: 'ebi', name: 'えび', icon: '🦐' },
];
export const START_MONEY = 30;
export const LOTS = 15;
export const SET_POINTS = [0, 1, 3, 6, 10];
export const MONEY_PER_POINT = 5;

const name = (g, p) => g.names[p];
const log = (g, text) => {
  g.log.push(text);
  if (g.log.length > 40) g.log.splice(0, g.log.length - 40);
};
export const fishName = id => FISH.find(f => f.id === id)?.name ?? '?';

export function scoreOf(g, p) {
  const sets = FISH.reduce((s, f) => s + SET_POINTS[g.catch[p][f.id]], 0);
  return sets + Math.floor(g.money[p] / MONEY_PER_POINT);
}

export function setup(players, rng = Math.random) {
  if (players.length < 2 || players.length > 6) throw new GameError('朝の魚市場は2〜6人で遊びます');
  const ids = players.map(p => p.id);
  const g = {
    players: ids,
    names: Object.fromEntries(players.map(p => [p.id, p.name])),
    bots: players.filter(p => p.bot).map(p => p.id),
    wins: Object.fromEntries(ids.map(p => [p, 0])),
    games: 0,
    first: Math.floor(rng() * ids.length),
    log: [],
    seq: 0,
  };
  startGame(g, rng);
  return g;
}

function startGame(g, rng) {
  g.games++;
  g.deck = shuffle(FISH.flatMap(f => [f.id, f.id, f.id, f.id]), rng).slice(0, LOTS);
  g.money = Object.fromEntries(g.players.map(p => [p, START_MONEY]));
  g.catch = Object.fromEntries(g.players.map(p => [p, Object.fromEntries(FISH.map(f => [f.id, 0]))]));
  g.lotNo = 0;
  g.auctioneer = g.first % g.players.length;
  g.first++;
  g.winners = null;
  g.last = null;
  startLot(g);
}

function startLot(g) {
  g.lot = g.deck[g.lotNo];
  g.high = 0;
  g.highBy = null;
  g.out = {};
  // お金がない人は最初からおりている
  for (const p of g.players) if (g.money[p] <= 0) g.out[p] = true;
  g.phase = 'bid';
  g.turn = null;
  g.turn = nextBidder(g, g.players[g.auctioneer]);
  if (!g.turn) closeLot(g);
}

// from の次から順に、まだ競っている人を探す（最高値の人には回さない）
function nextBidder(g, from) {
  const n = g.players.length;
  const i = g.players.indexOf(from);
  for (let k = 1; k <= n; k++) {
    const q = g.players[(i + k) % n];
    if (!g.out[q] && q !== g.highBy) return q;
  }
  return null;
}

function closeLot(g) {
  const lot = g.lot;
  if (g.highBy) {
    g.money[g.highBy] -= g.high;
    g.catch[g.highBy][lot]++;
    log(g, `${FISH.find(f => f.id === lot).icon} ${fishName(lot)} → ${name(g, g.highBy)} さんが ${g.high}文で落札`);
  } else log(g, `${FISH.find(f => f.id === lot).icon} ${fishName(lot)} はだれも買わず、流れた`);
  g.last = { lot, by: g.highBy, price: g.high };
  g.lotNo++;
  g.auctioneer = (g.auctioneer + 1) % g.players.length;
  if (g.lotNo >= LOTS) return finish(g);
  startLot(g);
}

function finish(g) {
  g.phase = 'end';
  g.turn = null;
  const key = p => scoreOf(g, p) * 1000 + g.money[p];
  const top = Math.max(...g.players.map(key));
  g.winners = g.players.filter(p => key(p) === top);
  for (const p of g.winners) g.wins[p]++;
  log(g, `🏆 ${g.winners.map(p => name(g, p)).join('・')} さんの勝ち！（${scoreOf(g, g.winners[0])}点）`);
}

export function act(g, pid, action, rng = Math.random) {
  if (!g.players.includes(pid)) throw new GameError('観戦中は競れません');
  const type = action?.type;
  if (type === 'restart') {
    if (g.phase !== 'end') throw new GameError('まだゲームの途中です');
    startGame(g, rng);
    g.seq++;
    return;
  }
  if (g.phase !== 'bid') throw new GameError('今は競れません');
  if (g.turn !== pid) throw new GameError('あなたの番ではありません');
  if (type === 'bid') {
    const v = action.amount;
    if (!Number.isInteger(v) || v <= g.high) throw new GameError(`今の値（${g.high}文）より高くしてください`);
    if (v > g.money[pid]) throw new GameError(`お金が足りません（${g.money[pid]}文）`);
    g.high = v;
    g.highBy = pid;
  } else if (type === 'pass') {
    g.out[pid] = true;
  } else throw new GameError('不明な操作です');
  g.seq++;
  const next = nextBidder(g, pid);
  // 最高値の人以外が全員おりた／だれも値をつけずに全員おりた
  if (!next) return closeLot(g);
  g.turn = next;
}

export function view(g, pid) {
  return {
    phase: g.phase,
    seq: g.seq,
    me: g.players.includes(pid) ? pid : null,
    games: g.games,
    lotNo: g.lotNo,
    lots: LOTS,
    lot: g.phase === 'end' ? null : g.lot,
    // 残りの箱は、種類ごとの数だけ（順番は見せない）
    remaining: Object.fromEntries(FISH.map(f => [f.id, g.deck.slice(g.lotNo + (g.phase === 'end' ? 0 : 1)).filter(x => x === f.id).length])),
    high: g.high,
    highBy: g.highBy,
    turn: g.turn,
    auctioneer: g.players[g.auctioneer],
    last: g.last,
    winners: g.winners,
    log: g.log.slice(-10),
    players: g.players.map(p => ({
      id: p, name: g.names[p], bot: g.bots.includes(p), money: g.money[p], catch: g.catch[p], out: !!g.out[p],
      score: scoreOf(g, p), wins: g.wins[p],
    })),
  };
}

// ---- CPU ----
// この箱を取ったら何点ふえるか × 1点あたりの値うち、まで値を上げる
export function bot(g, pid, rng = Math.random) {
  if (g.phase !== 'bid' || g.turn !== pid) return null;
  const have = g.catch[pid][g.lot];
  const gain = SET_POINTS[Math.min(4, have + 1)] - SET_POINTS[have];
  const left = LOTS - g.lotNo;
  // 残りのお金を、残りの箱で使い切るくらいの目安
  const perPoint = Math.max(1.2, g.money[pid] / Math.max(1, left * 0.9));
  // ほかの人がこの魚を集めていれば、じゃまする値うちも少しある
  const rival = Math.max(...g.players.filter(p => p !== pid).map(p => g.catch[p][g.lot]));
  const limit = Math.min(g.money[pid], Math.floor(gain * perPoint * (0.8 + rng() * 0.5) + rival * 0.6));
  if (g.high + 1 <= limit) return { type: 'bid', amount: g.high + 1 + (rng() < 0.25 && g.high + 2 <= limit ? 1 : 0) };
  return { type: 'pass' };
}
