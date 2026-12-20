// チンチロリン（昔からあるサイコロ3つの遊び。親と子が出た「役」をくらべてチップをやりとりする）
//
// 採用ルール（よくある遊び方）:
//   - 全員チップ50枚から。親は1回ごとに左へ回る（全員が決めた周数だけ親をしたら終わり）
//   - 子は先に賭けるチップ（1〜10枚）を決める。全員が決めたら親から振る
//   - サイコロ3つを、役が出るまで3回まで振れる。役（強い順）:
//       ピンゾロ（1・1・1）＞ ゾロ目（2〜6の3つぞろい）＞ シゴロ（4・5・6）＞ 目（2つが同じで、残り1つの数が「目」。6が強い）
//       ＞ 目なし（3回振っても役が出ない）＞ ヒフミ（1・2・3）
//   - 親の役で決まることがある: ピンゾロ・ゾロ目・シゴロ・6の目 → 子全員から取る／目なし・1の目 → 子全員に払う／ヒフミ → 子全員に2倍払う
//     それ以外（2〜5の目）なら、子が順番に振って親の目とくらべる
//   - 子の役: ピンゾロ 5倍・ゾロ目 3倍・シゴロ 2倍で勝ち／ヒフミは2倍負け／目なしは負け／目は親より大きければ勝ち、同じなら引き分け、小さければ負け
//   - 親が勝ったときも同じ倍率（ピンゾロ5倍・ゾロ目3倍・シゴロ2倍）で子から取る
//   - チップはマイナスになっても続ける（借り）。最後にチップがいちばん多い人の勝ち
import { GameError } from '../../js/util.js';

export const START_CHIPS = 50;
export const MAX_BET = 10;
export const LAPS = [1, 2, 3];
export const TRIES = 3;

export function normalizeOptions(o) {
  return { laps: LAPS.includes(Number(o?.laps)) ? Number(o.laps) : 1 };
}

const name = (g, p) => g.names[p];
const log = (g, text) => {
  g.log.push(text);
  if (g.log.length > 40) g.log.splice(0, g.log.length - 40);
};

// 役を調べる。決まらなければ null
export function handOf(dice) {
  const d = dice.slice().sort((a, b) => a - b);
  if (d[0] === d[2]) return d[0] === 1 ? { kind: 'pinzoro' } : { kind: 'zoro', n: d[0] };
  if (d[0] === 4 && d[1] === 5 && d[2] === 6) return { kind: 'shigoro' };
  if (d[0] === 1 && d[1] === 2 && d[2] === 3) return { kind: 'hifumi' };
  if (d[0] === d[1]) return { kind: 'me', n: d[2] };
  if (d[1] === d[2]) return { kind: 'me', n: d[0] };
  return null;
}

export function handName(h) {
  if (!h) return '—';
  switch (h.kind) {
    case 'pinzoro': return 'ピンゾロ';
    case 'zoro': return `${h.n}のゾロ目`;
    case 'shigoro': return 'シゴロ';
    case 'hifumi': return 'ヒフミ';
    case 'me': return `${h.n}の目`;
    default: return '目なし';
  }
}

// 勝ったときの倍率（強い役）
const WIN_MULT = { pinzoro: 5, zoro: 3, shigoro: 2 };

export function setup(players, rng = Math.random, options) {
  if (players.length < 2 || players.length > 8) throw new GameError('チンチロリンは2〜8人で遊びます');
  const ids = players.map(p => p.id);
  const g = {
    players: ids,
    names: Object.fromEntries(players.map(p => [p.id, p.name])),
    bots: players.filter(p => p.bot).map(p => p.id),
    options: normalizeOptions(options),
    wins: Object.fromEntries(ids.map(p => [p, 0])),
    games: 0,
    first: Math.floor(rng() * ids.length),
    log: [],
  };
  startGame(g);
  return g;
}

function startGame(g) {
  g.games++;
  g.chips = Object.fromEntries(g.players.map(p => [p, START_CHIPS]));
  g.round = 0;
  g.totalRounds = g.players.length * g.options.laps;
  g.parentIdx = (g.first++) % g.players.length;
  g.winners = null;
  startRound(g);
}

function startRound(g) {
  g.round++;
  g.phase = 'bet';
  g.bets = {};
  g.rolls = Object.fromEntries(g.players.map(p => [p, { dice: [], tries: 0, hand: null, done: false }]));
  g.roller = null;
  g.childOrder = [];
  g.outcome = {};
  log(g, `第${g.round}回: 親は ${name(g, parent(g))} さん`);
}

export const parent = g => g.players[g.parentIdx];
const children = g => {
  const n = g.players.length;
  return Array.from({ length: n - 1 }, (_, k) => g.players[(g.parentIdx + 1 + k) % n]);
};

function pay(g, from, to, amount) {
  g.chips[from] -= amount;
  g.chips[to] += amount;
}

// 子 c と親のやりとり。正なら子の勝ち（子が受け取る枚数）
function settle(g, c, delta) {
  const p = parent(g);
  if (delta > 0) pay(g, p, c, delta);
  else if (delta < 0) pay(g, c, p, -delta);
  g.outcome[c] = delta;
}

export function act(g, pid, action, rng = Math.random) {
  if (!g.players.includes(pid)) throw new GameError('参加者ではありません');
  const type = action?.type;
  if (type === 'restart') {
    if (g.phase !== 'end') throw new GameError('まだ途中です');
    startGame(g);
    return;
  }
  if (type === 'next') {
    if (g.phase !== 'result') throw new GameError('まだ次へは進めません');
    if (g.round >= g.totalRounds) finish(g);
    else {
      g.parentIdx = (g.parentIdx + 1) % g.players.length;
      startRound(g);
    }
    return;
  }
  if (type === 'bet') {
    if (g.phase !== 'bet') throw new GameError('いまは賭けるときではありません');
    if (pid === parent(g)) throw new GameError('親は賭けません');
    if (g.bets[pid] !== undefined) throw new GameError('もう賭けました');
    const a = action.amount;
    if (!Number.isInteger(a) || a < 1 || a > MAX_BET) throw new GameError(`賭けるチップは1〜${MAX_BET}枚です`);
    g.bets[pid] = a;
    if (children(g).every(c => g.bets[c] !== undefined)) {
      g.phase = 'roll';
      g.roller = parent(g);
    }
    return;
  }
  if (type !== 'roll') throw new GameError('その操作はできません');
  if (g.phase !== 'roll') throw new GameError('いまは振るときではありません');
  if (g.roller !== pid) throw new GameError('あなたが振る番ではありません');
  const r = g.rolls[pid];
  r.dice = [1, 2, 3].map(() => 1 + Math.floor(rng() * 6));
  r.tries++;
  r.hand = handOf(r.dice);
  g.seq = (g.seq ?? 0) + 1;
  if (!r.hand && r.tries < TRIES) return; // まだ振れる
  if (!r.hand) r.hand = { kind: 'none' };
  r.done = true;
  log(g, `🎲 ${name(g, pid)}: ${r.dice.join('・')} → ${handName(r.hand)}${pid === parent(g) ? '（親）' : ''}`);
  if (pid === parent(g)) parentDone(g);
  else childDone(g, pid);
}

function parentDone(g) {
  const h = g.rolls[parent(g)].hand;
  const kids = children(g);
  let decided = null; // 子から見た倍率（負なら子の負け）
  if (WIN_MULT[h.kind]) decided = -WIN_MULT[h.kind];
  else if (h.kind === 'me' && h.n === 6) decided = -1;
  else if (h.kind === 'hifumi') decided = 2;
  else if (h.kind === 'none' || (h.kind === 'me' && h.n === 1)) decided = 1;
  if (decided !== null) {
    for (const c of kids) settle(g, c, decided * g.bets[c]);
    log(g, decided < 0 ? `親の ${handName(h)} で子全員から取る` : `親の ${handName(h)} で子全員に払う`);
    endRound(g);
    return;
  }
  g.childOrder = kids;
  g.roller = kids[0];
}

function childDone(g, c) {
  const h = g.rolls[c].hand;
  const ph = g.rolls[parent(g)].hand;
  const bet = g.bets[c];
  let mult;
  if (WIN_MULT[h.kind]) mult = WIN_MULT[h.kind];
  else if (h.kind === 'hifumi') mult = -2;
  else if (h.kind === 'none') mult = -1;
  else mult = Math.sign(h.n - ph.n);
  settle(g, c, mult * bet);
  const i = g.childOrder.indexOf(c);
  if (i + 1 < g.childOrder.length) g.roller = g.childOrder[i + 1];
  else endRound(g);
}

function endRound(g) {
  g.phase = 'result';
  g.roller = null;
}

function finish(g) {
  g.phase = 'end';
  const top = Math.max(...g.players.map(p => g.chips[p]));
  g.winners = g.players.filter(p => g.chips[p] === top);
  for (const p of g.winners) g.wins[p]++;
  log(g, `🏆 ${g.winners.map(p => name(g, p)).join('・')} さんの勝ち！（${top}枚）`);
}

export function view(g, pid) {
  const me = g.players.includes(pid) ? pid : null;
  const betsOpen = g.phase !== 'bet';
  return {
    phase: g.phase,
    games: g.games,
    round: g.round,
    totalRounds: g.totalRounds,
    me,
    parent: parent(g),
    roller: g.roller,
    seq: g.seq ?? 0,
    winners: g.winners,
    log: g.log.slice(-10),
    players: g.players.map(p => ({
      id: p,
      name: g.names[p],
      bot: g.bots.includes(p),
      chips: g.chips[p],
      wins: g.wins[p],
      bet: g.bets[p] === undefined ? null : betsOpen || p === me ? g.bets[p] : 0, // 0 = 賭けた（枚数は秘密）
      dice: g.rolls[p].dice.slice(),
      tries: g.rolls[p].tries,
      hand: g.rolls[p].hand ? { ...g.rolls[p].hand } : null,
      done: g.rolls[p].done,
      outcome: g.outcome[p] ?? null,
    })),
  };
}

export function bot(g, pid, rng = Math.random) {
  if (g.phase === 'bet' && pid !== parent(g) && g.bets[pid] === undefined) {
    // チップが少ないときは控えめ、多いときは大きめに
    const base = g.chips[pid] < 20 ? 2 : g.chips[pid] > 70 ? 6 : 4;
    return { type: 'bet', amount: Math.max(1, Math.min(MAX_BET, base + Math.floor(rng() * 5) - 2)) };
  }
  if (g.phase === 'roll' && g.roller === pid) return { type: 'roll' };
  return null;
}
