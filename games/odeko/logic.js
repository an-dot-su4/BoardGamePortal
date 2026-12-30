// おでこポーカー（昔からあるパーティーのかけひき遊び。自分の札だけ見えず、ほかの人の札は見える状態でチップを賭ける）
//
// 採用ルール:
//   - 全員チップ20枚から。1回ごとに参加料1枚を出し、札を1枚ずつ配る（A がいちばん強く、2 がいちばん弱い）
//   - 自分の札は見えない（おでこに当てているつもり）。ほかの人の札は見える
//   - 親の左から順に「おりる」「コール（いまの賭けにそろえる）」「レイズ（1〜3枚上乗せ）」。全員がそろったら勝負
//   - 賭けの上限は、残っている人のうち一番少ない人が出せるところまで（足りない人が出ないように）
//   - 勝負: 残った人のうち札がいちばん強い人が場のチップを全部もらう（同じ強さなら山分け、あまりは親の左から）。1人以外がおりたらその人の勝ち
//   - チップが0になったら見学。決めた回数（標準8回）か、1人だけになったら終わり。チップがいちばん多い人の勝ち
import { GameError, shuffle } from '../../js/util.js';

export const START = 20;
export const ROUND_COUNTS = [5, 8, 12];
export const RANK_LABEL = { 2: '2', 3: '3', 4: '4', 5: '5', 6: '6', 7: '7', 8: '8', 9: '9', 10: '10', 11: 'J', 12: 'Q', 13: 'K', 14: 'A' };
export const rankOf = id => Number(id.slice(1));

export function normalizeOptions(o) {
  return { rounds: ROUND_COUNTS.includes(Number(o?.rounds)) ? Number(o.rounds) : 8 };
}

const name = (g, p) => g.names[p];
const log = (g, text) => {
  g.log.push(text);
  if (g.log.length > 40) g.log.splice(0, g.log.length - 40);
};
const SUITS = ['S', 'H', 'D', 'C'];

export function setup(players, rng = Math.random, options) {
  if (players.length < 2 || players.length > 8) throw new GameError('おでこポーカーは2〜8人で遊びます');
  const ids = players.map(p => p.id);
  const g = {
    players: ids,
    names: Object.fromEntries(players.map(p => [p.id, p.name])),
    bots: players.filter(p => p.bot).map(p => p.id),
    options: normalizeOptions(options),
    wins: Object.fromEntries(ids.map(p => [p, 0])),
    games: 0,
    dealer: Math.floor(rng() * ids.length),
    log: [],
  };
  startGame(g, rng);
  return g;
}

function startGame(g, rng) {
  g.games++;
  g.round = 0;
  g.chips = Object.fromEntries(g.players.map(p => [p, START]));
  g.winners = null;
  startRound(g, rng);
}

const seated = g => g.players.filter(p => g.chips[p] > 0);

function startRound(g, rng) {
  g.round++;
  const deck = shuffle(SUITS.flatMap(s => Array.from({ length: 13 }, (_, i) => s + (i + 2))), rng);
  const n = g.players.length;
  // 親はチップのある人の中で回す
  do { g.dealer = (g.dealer + 1) % n; } while (g.chips[g.players[g.dealer]] <= 0);
  g.in = Object.fromEntries(g.players.map(p => [p, g.chips[p] > 0]));
  g.card = {};
  g.bet = {};
  g.pot = 0;
  for (const p of g.players) {
    if (!g.in[p]) continue;
    g.card[p] = deck.pop();
    g.chips[p] -= 1;
    g.bet[p] = 1;
    g.pot += 1;
  }
  g.current = 1;
  g.acted = {};
  g.turn = nextIn(g, g.players[g.dealer]);
  g.phase = 'bet';
  g.result = null;
  log(g, `第${g.round}回: 親は ${name(g, g.players[g.dealer])} さん。参加料1枚ずつ`);
}

function nextIn(g, from) {
  const n = g.players.length;
  const i = g.players.indexOf(from);
  for (let k = 1; k <= n; k++) {
    const p = g.players[(i + k) % n];
    if (g.in[p]) return p;
  }
  return from;
}

const active = g => g.players.filter(p => g.in[p]);
// 賭けの上限（残っている人のうち一番少ない人が出せる合計）
export const cap = g => Math.min(...active(g).map(p => g.chips[p] + g.bet[p]));

export function act(g, pid, action, rng = Math.random) {
  if (!g.players.includes(pid)) throw new GameError('参加者ではありません');
  const type = action?.type;
  if (type === 'restart') {
    if (g.phase !== 'end') throw new GameError('まだ途中です');
    startGame(g, rng);
    return;
  }
  if (type === 'next') {
    if (g.phase !== 'show') throw new GameError('まだ次へは進めません');
    if (g.round >= g.options.rounds || seated(g).length <= 1) finish(g);
    else startRound(g, rng);
    return;
  }
  if (g.phase !== 'bet') throw new GameError('いまは賭けられません');
  if (g.turn !== pid) throw new GameError('あなたの番ではありません');
  if (type === 'fold') {
    g.in[pid] = false;
    log(g, `${name(g, pid)}: おりる`);
  } else if (type === 'call') {
    const need = g.current - g.bet[pid];
    g.chips[pid] -= need;
    g.bet[pid] += need;
    g.pot += need;
    log(g, `${name(g, pid)}: ${need ? `コール（${need}枚）` : 'そのまま'}`);
  } else if (type === 'raise') {
    const by = action.by;
    if (!Number.isInteger(by) || by < 1 || by > 3) throw new GameError('上乗せは1〜3枚です');
    const to = g.current + by;
    if (to > cap(g)) throw new GameError(`賭けは${cap(g)}枚までです`);
    const need = to - g.bet[pid];
    g.chips[pid] -= need;
    g.bet[pid] = to;
    g.pot += need;
    g.current = to;
    g.acted = {};
    log(g, `${name(g, pid)}: レイズ（${to}枚に）`);
  } else throw new GameError('その操作はできません');
  g.acted[pid] = true;
  const left = active(g);
  if (left.length === 1) { showdown(g); return; }
  if (left.every(p => g.acted[p] && g.bet[p] === g.current)) { showdown(g); return; }
  g.turn = nextIn(g, pid);
}

function showdown(g) {
  const left = active(g);
  const best = Math.max(...left.map(p => rankOf(g.card[p])));
  const winners = left.filter(p => rankOf(g.card[p]) === best);
  const share = Math.floor(g.pot / winners.length);
  let rest = g.pot - share * winners.length;
  const gain = {};
  // あまりは親の左から順に1枚ずつ
  const order = [];
  for (let k = 1; k <= g.players.length; k++) order.push(g.players[(g.dealer + k) % g.players.length]);
  for (const p of order) {
    if (!winners.includes(p)) continue;
    gain[p] = share + (rest > 0 ? 1 : 0);
    if (rest > 0) rest--;
    g.chips[p] += gain[p];
  }
  g.result = { winners, gain, pot: g.pot, alone: left.length === 1 };
  g.phase = 'show';
  g.turn = null;
  log(g, left.length === 1
    ? `🏅 ほかの人がおりたので ${name(g, winners[0])} さんが ${g.pot}枚もらった`
    : `🃏 勝負！ ${winners.map(p => name(g, p)).join('・')} さんの勝ち（${g.pot}枚）`);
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
  const open = g.phase === 'show' || g.phase === 'end';
  return {
    phase: g.phase,
    games: g.games,
    round: g.round,
    rounds: g.options.rounds,
    me,
    dealer: g.players[g.dealer],
    turn: g.turn,
    pot: g.pot,
    current: g.current,
    cap: g.phase === 'bet' ? cap(g) : null,
    result: g.result ? { ...g.result, winners: g.result.winners.slice(), gain: { ...g.result.gain } } : null,
    winners: g.winners,
    log: g.log.slice(-8),
    players: g.players.map(p => ({
      id: p,
      name: g.names[p],
      bot: g.bots.includes(p),
      chips: g.chips[p],
      bet: g.bet[p] ?? 0,
      in: !!g.in[p],
      playing: g.card[p] !== undefined,
      // 自分の札だけは、勝負が終わるまで見えない（観戦者には全部見える）
      card: g.card[p] === undefined ? null : open || me === null || p !== me ? g.card[p] : null,
      wins: g.wins[p],
    })),
  };
}

// CPU: 見えている札から、自分の札が勝てる見こみを数える
export function winChance(g, pid) {
  const seen = new Set(Object.entries(g.card).filter(([p]) => p !== pid).map(([, c]) => c));
  const rivals = active(g).filter(p => p !== pid).map(p => rankOf(g.card[p]));
  const top = rivals.length ? Math.max(...rivals) : 0;
  let win = 0, total = 0;
  for (const s of SUITS) for (let r = 2; r <= 14; r++) {
    if (seen.has(s + r)) continue;
    total++;
    if (r > top) win++;
    else if (r === top) win += 0.5;
  }
  return total ? win / total : 0;
}

export function bot(g, pid, rng = Math.random) {
  if (g.phase !== 'bet' || g.turn !== pid) return null;
  const p = winChance(g, pid);
  const need = g.current - g.bet[pid];
  const room = cap(g) - g.current;
  const bluff = rng() < 0.12;
  if ((p > 0.68 || bluff) && room > 0 && !g.acted[pid]) return { type: 'raise', by: Math.min(room, p > 0.85 ? 3 : 1 + Math.floor(rng() * 2)) };
  if (need > 0 && p < 0.3 && !bluff) return { type: 'fold' };
  if (need > 3 && p < 0.45) return { type: 'fold' };
  return { type: 'call' };
}
