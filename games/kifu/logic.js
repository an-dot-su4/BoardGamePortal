// お祭りの寄付あつめ（オリジナルの半協力ゲーム。みんなで目標額を集めないと全員の負け。集まったら手元のお金がいちばん多い人の勝ち）
//
// 採用ルール:
//   - 6ラウンド。毎ラウンドのはじめに全員が5枚の小判を受け取る
//   - 全員が同時に、手元の小判から好きな枚数（0枚でもよい）をお祭り資金へこっそり寄付する。全員が決めたらいっせいに開く（だれがいくら出したかは全員に見える）
//   - 6ラウンド後、資金が目標（人数×12枚。ロビーで やさしい×9・きびしい×15）に届いていればお祭りは大成功。
//     ただし寄付の合計がいちばん少なかった人（同じなら全員）は勝てない。残りの人のうち、手元の小判がいちばん多い人の勝ち
//   - 目標に届かなければお祭りは中止で、全員の負け
import { GameError } from '../../js/util.js';

export const ROUNDS = 6;
export const INCOME = 5;
export const LEVELS = { easy: { label: 'やさしい', per: 9 }, normal: { label: 'ふつう', per: 12 }, hard: { label: 'きびしい', per: 15 } };

export function normalizeOptions(o) {
  return { level: o?.level in LEVELS ? o.level : 'normal' };
}

const name = (g, p) => g.names[p];
const log = (g, text) => {
  g.log.push(text);
  if (g.log.length > 40) g.log.splice(0, g.log.length - 40);
};

export function setup(players, rng = Math.random, options = {}) {
  if (players.length < 2 || players.length > 8) throw new GameError('お祭りの寄付あつめは2〜8人で遊びます');
  const ids = players.map(p => p.id);
  const opts = normalizeOptions(options);
  const g = {
    players: ids,
    names: Object.fromEntries(players.map(p => [p.id, p.name])),
    bots: players.filter(p => p.bot).map(p => p.id),
    options: opts,
    target: LEVELS[opts.level].per * ids.length,
    coins: Object.fromEntries(ids.map(p => [p, 0])),
    given: Object.fromEntries(ids.map(p => [p, 0])),
    fund: 0,
    history: [],
    wins: Object.fromEntries(ids.map(p => [p, 0])),
    round: 0,
    log: [],
    seq: 0,
  };
  startRound(g);
  return g;
}

function startRound(g) {
  g.round++;
  for (const p of g.players) g.coins[p] += INCOME;
  g.pledges = {};
  g.phase = 'give';
}

function reveal(g) {
  let sum = 0;
  for (const p of g.players) {
    const n = g.pledges[p];
    g.coins[p] -= n;
    g.given[p] += n;
    sum += n;
  }
  g.fund += sum;
  g.history.push({ round: g.round, pledges: { ...g.pledges }, sum, fund: g.fund });
  log(g, `第${g.round}ラウンド: 寄付 ${sum}枚（${g.players.map(p => `${name(g, p)} ${g.pledges[p]}`).join('・')}）。資金 ${g.fund}/${g.target}`);
  if (g.round < ROUNDS) { g.phase = 'result'; return; }
  g.phase = 'end';
  g.success = g.fund >= g.target;
  if (g.success) {
    // 寄付がいちばん少なかった人は勝てない（全員同じなら、だれも外れない）
    const low = Math.min(...g.players.map(p => g.given[p]));
    const allSame = g.players.every(p => g.given[p] === low);
    g.stingy = allSame ? [] : g.players.filter(p => g.given[p] === low);
    const cands = g.players.filter(p => !g.stingy.includes(p));
    const top = Math.max(...cands.map(p => g.coins[p]));
    g.winners = cands.filter(p => g.coins[p] === top);
    for (const p of g.winners) g.wins[p]++;
    if (g.stingy.length) log(g, `🙅 寄付がいちばん少なかった ${g.stingy.map(p => name(g, p)).join('・')} さんは勝てません`);
    log(g, `🎆 お祭りは大成功！ ${g.winners.map(p => name(g, p)).join('・')} さんの勝ち（手元 ${top}枚）`);
  } else {
    g.winners = [];
    log(g, `🌧️ 資金が ${g.target - g.fund}枚足りず、お祭りは中止…全員の負け`);
  }
}

export function act(g, pid, action, rng = Math.random) {
  if (!g.players.includes(pid)) throw new GameError('観戦中は寄付できません');
  const type = action?.type;
  if (type === 'restart') {
    if (g.phase !== 'end') throw new GameError('まだゲームの途中です');
    const keep = g.wins;
    const next = setup(g.players.map(p => ({ id: p, name: g.names[p], bot: g.bots.includes(p) })), rng, g.options);
    for (const k of Object.keys(g)) delete g[k];
    Object.assign(g, next, { wins: keep });
    return;
  }
  if (type === 'next') {
    if (g.phase !== 'result') throw new GameError('まだ次のラウンドには進めません');
    startRound(g);
    g.seq++;
    return;
  }
  if (type !== 'give') throw new GameError('不明な操作です');
  if (g.phase !== 'give') throw new GameError('今は寄付できません');
  if (g.pledges[pid] !== undefined) throw new GameError('このラウンドはもう決めました');
  const n = action.n;
  if (!Number.isInteger(n) || n < 0) throw new GameError('寄付する枚数を決めてください');
  if (n > g.coins[pid]) throw new GameError(`小判が足りません（手元 ${g.coins[pid]}枚）`);
  g.pledges[pid] = n;
  g.seq++;
  if (g.players.every(p => g.pledges[p] !== undefined)) reveal(g);
}

export function view(g, pid) {
  const seated = g.players.includes(pid);
  return {
    phase: g.phase,
    seq: g.seq,
    me: seated ? pid : null,
    round: g.round,
    totalRounds: ROUNDS,
    target: g.target,
    level: g.options.level,
    fund: g.fund,
    myPledge: seated ? g.pledges[pid] ?? null : null,
    history: g.history,
    success: g.phase === 'end' ? g.success : null,
    stingy: g.phase === 'end' ? g.stingy ?? [] : [],
    winners: g.phase === 'end' ? g.winners : null,
    log: g.log.slice(-10),
    players: g.players.map(p => ({
      id: p, name: g.names[p], bot: g.bots.includes(p), coins: g.coins[p], given: g.given[p], wins: g.wins[p],
      decided: g.pledges[p] !== undefined,
    })),
  };
}

// ---- CPU ----
// 「あと何枚要るか ÷ 残りの人数ぶん」を目安に寄付する。ほかの人が出し渋っていれば少し多めに、
// 最終ラウンドで目標に届きそうにないときは、自分の手元が残る範囲で足りない分を出す
export function bot(g, pid, rng = Math.random) {
  if (g.phase !== 'give' || g.pledges[pid] !== undefined) return null;
  const n = g.players.length;
  const left = ROUNDS - g.round + 1;
  const need = Math.max(0, g.target - g.fund);
  const fair = need / left / n;
  // これまでのほかの人の寄付ぶり（目安との比）
  let stingy = 1;
  if (g.history.length) {
    const avgOther = g.history.reduce((s, h) => s + g.players.filter(p => p !== pid).reduce((a, p) => a + h.pledges[p], 0) / (n - 1), 0) / g.history.length;
    const expect = g.target / ROUNDS / n;
    stingy = avgOther < expect * 0.8 ? 1.3 : avgOther > expect * 1.2 ? 0.85 : 1;
  }
  let give = Math.round(fair * stingy * (0.85 + rng() * 0.3));
  // 寄付がいちばん少ない人にならないよう、ほかの人の合計の最小より少し多くなるまで出す
  const lowOther = Math.min(...g.players.filter(p => p !== pid).map(p => g.given[p]));
  const pace = g.target / ROUNDS / n;
  const safe = lowOther + pace * (rng() < 0.5 ? 1 : 1.3) - g.given[pid];
  if (left <= 2) give = Math.max(give, Math.ceil(safe));
  if (left === 1) {
    // ほかの人は目安くらい出すと見こみ、足りない分を出す
    const othersGuess = Math.round(fair * (n - 1) * 0.9);
    give = Math.max(give, need - othersGuess);
  }
  return { type: 'give', n: Math.max(0, Math.min(g.coins[pid], give)) };
}
