// いっせい入札（昔からあるトランプの入札遊び。全員が同時に1枚ずつ出して、めくられた賞品札を取り合う）
//
// 採用ルール:
//   - 全員が 1〜13 の札を1枚ずつ持つ。賞品札も 1〜13（数字がそのまま点）をよく混ぜて1枚ずつめくる
//   - 賞品札がめくられたら、全員が手札から1枚をこっそり選ぶ。全員が選んだら同時に見せる
//   - いちばん大きい数字を出した人が賞品をもらう。いちばん大きい数字が同じ人どうしなら、だれももらえず賞品は次へ持ち越し（次の賞品と合わせて取り合う）
//   - 出した札は使い切り。13回やって、もらった点の合計がいちばん多い人の勝ち（最後の持ち越しは無効）
import { GameError, shuffle } from '../../js/util.js';

export const CARDS = Array.from({ length: 13 }, (_, i) => i + 1);
export const LABEL = n => ({ 1: 'A', 11: 'J', 12: 'Q', 13: 'K' })[n] ?? String(n);

const name = (g, p) => g.names[p];
const log = (g, text) => {
  g.log.push(text);
  if (g.log.length > 30) g.log.splice(0, g.log.length - 30);
};

export function setup(players, rng = Math.random) {
  if (players.length < 2 || players.length > 5) throw new GameError('いっせい入札は2〜5人で遊びます');
  const ids = players.map(p => p.id);
  const g = {
    players: ids,
    names: Object.fromEntries(players.map(p => [p.id, p.name])),
    bots: players.filter(p => p.bot).map(p => p.id),
    wins: Object.fromEntries(ids.map(p => [p, 0])),
    games: 0,
    log: [],
  };
  startGame(g, rng);
  return g;
}

function startGame(g, rng) {
  g.games++;
  g.prizes = shuffle(CARDS, rng);
  g.hands = Object.fromEntries(g.players.map(p => [p, CARDS.slice()]));
  g.won = Object.fromEntries(g.players.map(p => [p, []]));
  g.pot = [g.prizes.shift()]; // いま取り合っている賞品（持ち越し分を含む）
  g.round = 1;
  g.picks = {};
  g.lastReveal = null;
  g.phase = 'bid';
  g.winners = null;
  log(g, `第${g.games}戦スタート`);
}

export const scoreOf = (g, p) => g.won[p].reduce((a, b) => a + b, 0);

export function act(g, pid, action, rng = Math.random) {
  if (!g.players.includes(pid)) throw new GameError('参加者ではありません');
  const type = action?.type;
  if (type === 'restart') {
    if (g.phase !== 'end') throw new GameError('まだ途中です');
    startGame(g, rng);
    return;
  }
  if (g.phase !== 'bid') throw new GameError('勝負は終わりました');
  if (type === 'unpick') {
    if (g.picks[pid] === undefined) throw new GameError('まだ選んでいません');
    delete g.picks[pid];
    return;
  }
  if (type !== 'pick') throw new GameError('その操作はできません');
  const c = action.card;
  if (!Number.isInteger(c) || !g.hands[pid].includes(c)) throw new GameError('手札にない札です');
  g.picks[pid] = c; // 全員がそろうまでは選び直せる
  if (g.players.every(p => g.picks[p] !== undefined)) reveal(g);
}

function reveal(g) {
  const picks = { ...g.picks };
  for (const p of g.players) g.hands[p] = g.hands[p].filter(c => c !== picks[p]);
  const top = Math.max(...Object.values(picks));
  const tops = g.players.filter(p => picks[p] === top);
  const pot = g.pot.slice();
  const value = pot.reduce((a, b) => a + b, 0);
  let winner = null;
  if (tops.length === 1) {
    winner = tops[0];
    g.won[winner].push(...pot);
    g.pot = [];
    log(g, `🏅 ${name(g, winner)} さんが ${LABEL(top)} で ${pot.map(LABEL).join('+')}（${value}点）をもらった`);
  } else {
    log(g, `🤝 ${tops.map(p => name(g, p)).join('・')} さんが ${LABEL(top)} で同じ。賞品は持ち越し`);
  }
  g.lastReveal = { round: g.round, picks, pot, winner, top };
  g.picks = {};
  if (!g.prizes.length) {
    if (g.pot.length) log(g, `最後の持ち越し（${g.pot.reduce((a, b) => a + b, 0)}点）はだれのものにもならない`);
    finish(g);
    return;
  }
  g.round++;
  g.pot.push(g.prizes.shift());
}

function finish(g) {
  g.phase = 'end';
  const top = Math.max(...g.players.map(p => scoreOf(g, p)));
  g.winners = g.players.filter(p => scoreOf(g, p) === top);
  for (const p of g.winners) g.wins[p]++;
  log(g, `🏆 ${g.winners.map(p => name(g, p)).join('・')} さんの勝ち！（${top}点）`);
}

export function view(g, pid) {
  const me = g.players.includes(pid) ? pid : null;
  return {
    phase: g.phase,
    games: g.games,
    round: g.round,
    me,
    pot: g.pot.slice(),
    prizesLeft: g.prizes.length,
    remainingPrizes: g.prizes.slice().sort((a, b) => a - b), // 残りの賞品（順番は秘密）
    myPick: me && g.picks[me] !== undefined ? g.picks[me] : null,
    lastReveal: g.lastReveal ? { ...g.lastReveal, picks: { ...g.lastReveal.picks }, pot: g.lastReveal.pot.slice() } : null,
    winners: g.winners,
    log: g.log.slice(-8),
    players: g.players.map(p => ({
      id: p,
      name: g.names[p],
      bot: g.bots.includes(p),
      hand: g.hands[p].slice(), // 使った札は全員が見ているので、残りの札も公開
      picked: g.picks[p] !== undefined,
      won: g.won[p].slice(),
      score: scoreOf(g, p),
      wins: g.wins[p],
    })),
  };
}

export function bot(g, pid, rng = Math.random) {
  if (g.phase !== 'bid' || g.picks[pid] !== undefined) return null;
  const hand = g.hands[pid];
  const value = g.pot.reduce((a, b) => a + b, 0);
  // 残りの賞品（いまの分も含む）の中で、いまの賞品がどのくらい大きいか
  const all = [value, ...g.prizes].sort((a, b) => a - b);
  const rank = all.length > 1 ? all.indexOf(value) / (all.length - 1) : 1;
  // CPU ごとに「強気・弱気」のくせをつける（同じ札でぶつかってばかりにならないように）
  const style = ((g.players.indexOf(pid) * 7) % 5 - 2) * 0.6;
  let i = Math.round(rank * (hand.length - 1) + style + (rng() - 0.5) * 6);
  if (rank > 0.7 && rng() < 0.5) i = hand.length - 1 - Math.floor(rng() * 2);
  i = Math.max(0, Math.min(hand.length - 1, i));
  let card = hand[i];
  // 相手の最高札より上なら、それを少し上回る札で十分
  const rivalMax = Math.max(...g.players.filter(p => p !== pid).map(p => Math.max(0, ...g.hands[p])));
  if (card > rivalMax) card = hand.find(c => c > rivalMax) ?? card;
  // 小さい賞品には一番小さい札を捨てることも
  if (value <= 3 && rng() < 0.6) card = hand[0];
  return { type: 'pick', card };
}
