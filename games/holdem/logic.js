// ホールデム・ポーカー（テキサスホールデム。手札2枚と場の5枚で役をつくり、チップを賭け合う）
//
// 採用ルール:
//   - 52枚。各自 1000 チップから。ディーラーの左がスモールブラインド、その左がビッグブラインド（2人のときはディーラーがスモール）
//   - 各自に2枚ずつ配り、賭け（プリフロップ）→ 場に3枚（フロップ）→ 賭け → 1枚（ターン）→ 賭け → 1枚（リバー）→ 賭け
//   - 賭けの手番では フォールド（おりる）／チェック／コール／レイズ（最低でも直前の上げ幅だけ上げる）／オールイン
//   - 最後まで残った人で手札を見せ合い（ショーダウン）、手札2枚と場の5枚から選んだ5枚の役がいちばん強い人がポットを取る
//     オールインした人は、自分が賭けた額までの分（サイドポット）しか取れない。同じ強さなら山分け
//   - ブラインドは5ハンドごとに2倍。決めたハンド数（標準20）を遊ぶか、チップが残り1人になったら終わり。チップの多い順
//   - 簡単にするため、少ない額のオールインでも、ほかの人はもう一度レイズできる
import { GameError, shuffle } from '../../js/util.js';

export const SUITS = ['S', 'H', 'D', 'C'];
export const SUIT_MARK = { S: '♠', H: '♥', D: '♦', C: '♣' };
export const RANK_LABEL = { 2: '2', 3: '3', 4: '4', 5: '5', 6: '6', 7: '7', 8: '8', 9: '9', 10: '10', 11: 'J', 12: 'Q', 13: 'K', 14: 'A' };
export const HAND_COUNTS = [10, 20, 30];
export const START_CHIPS = 1000;
const BASE_BB = 20;
const LEVEL_HANDS = 5;

export function normalizeOptions(o) {
  return { hands: HAND_COUNTS.includes(Number(o?.hands)) ? Number(o.hands) : 20 };
}

export const cardLabel = c => SUIT_MARK[c.s] + RANK_LABEL[c.r];
export function makeDeck() {
  const deck = [];
  for (const s of SUITS) for (let r = 2; r <= 14; r++) deck.push({ id: s + r, s, r });
  return deck;
}

// ---- 役の判定 ----
export const HAND_NAMES = ['ハイカード', 'ワンペア', 'ツーペア', 'スリーカード', 'ストレート', 'フラッシュ', 'フルハウス', 'フォーカード', 'ストレートフラッシュ'];

// 5枚の強さ [役, 比べる数字...]
function rank5(cards) {
  const rs = cards.map(c => c.r).sort((a, b) => b - a);
  const flush = cards.every(c => c.s === cards[0].s);
  const uniq = [...new Set(rs)];
  let straightHigh = 0;
  if (uniq.length === 5) {
    if (rs[0] - rs[4] === 4) straightHigh = rs[0];
    else if (rs[0] === 14 && rs[1] === 5) straightHigh = 5; // A-2-3-4-5
  }
  const cnt = {};
  for (const r of rs) cnt[r] = (cnt[r] ?? 0) + 1;
  const groups = Object.entries(cnt).map(([r, n]) => [n, Number(r)]).sort((a, b) => b[0] - a[0] || b[1] - a[1]);
  const byGroup = groups.map(g => g[1]);
  if (straightHigh && flush) return [8, straightHigh];
  if (groups[0][0] === 4) return [7, ...byGroup];
  if (groups[0][0] === 3 && groups[1][0] === 2) return [6, ...byGroup];
  if (flush) return [5, ...rs];
  if (straightHigh) return [4, straightHigh];
  if (groups[0][0] === 3) return [3, ...byGroup];
  if (groups[0][0] === 2 && groups[1][0] === 2) return [2, ...byGroup];
  if (groups[0][0] === 2) return [1, ...byGroup];
  return [0, ...rs];
}

export function compareRank(a, b) {
  for (let i = 0; i < Math.max(a.length, b.length); i++) {
    const d = (a[i] ?? 0) - (b[i] ?? 0);
    if (d) return d;
  }
  return 0;
}

// 5〜7枚からいちばん強い5枚
export function bestHand(cards) {
  let best = null;
  const n = cards.length;
  const pick = [];
  const rec = start => {
    if (pick.length === 5) {
      const five = pick.map(i => cards[i]);
      const r = rank5(five);
      if (!best || compareRank(r, best.rank) > 0) best = { rank: r, cards: five };
      return;
    }
    for (let i = start; i <= n - (5 - pick.length); i++) {
      pick.push(i);
      rec(i + 1);
      pick.pop();
    }
  };
  rec(0);
  return best;
}

// ---- 進行 ----
const name = (g, p) => g.names[p];
const log = (g, text) => {
  g.log.push(text);
  if (g.log.length > 40) g.log.splice(0, g.log.length - 40);
};

export function setup(players, rng = Math.random, options = {}) {
  if (players.length < 2 || players.length > 8) throw new GameError('ホールデム・ポーカーは2〜8人で遊びます');
  const ids = players.map(p => p.id);
  const g = {
    players: ids,
    names: Object.fromEntries(players.map(p => [p.id, p.name])),
    bots: players.filter(p => p.bot).map(p => p.id),
    options: normalizeOptions(options),
    chips: Object.fromEntries(ids.map(p => [p, START_CHIPS])),
    handNo: 0,
    button: Math.floor(rng() * ids.length) - 1,
    log: [],
    seq: 0,
  };
  startHand(g, rng);
  return g;
}

const seatAfter = (g, i, ok) => {
  const n = g.players.length;
  for (let k = 1; k <= n; k++) {
    const j = (i + k + n) % n;
    if (ok(g.players[j])) return j;
  }
  return -1;
};

export const bigBlind = handNo => BASE_BB * 2 ** Math.floor((handNo - 1) / LEVEL_HANDS);

function startHand(g, rng) {
  g.handNo++;
  const alive = p => g.chips[p] > 0;
  g.button = seatAfter(g, g.button, alive);
  g.inHand = g.players.filter(alive);
  g.folded = {};
  g.allin = {};
  g.bet = Object.fromEntries(g.inHand.map(p => [p, 0]));
  g.contrib = Object.fromEntries(g.inHand.map(p => [p, 0]));
  g.board = [];
  g.street = 'preflop';
  g.phase = 'bet';
  g.result = null;
  g.last = null;
  const deck = shuffle(makeDeck(), rng);
  g.hole = Object.fromEntries(g.inHand.map(p => [p, [deck.pop(), deck.pop()]]));
  g.deck = deck;
  g.bb = bigBlind(g.handNo);
  const heads = g.inHand.length === 2;
  const sbSeat = heads ? g.button : seatAfter(g, g.button, alive);
  const bbSeat = seatAfter(g, sbSeat, alive);
  g.sbPlayer = g.players[sbSeat];
  g.bbPlayer = g.players[bbSeat];
  log(g, `第${g.handNo}ハンド（ブラインド ${g.bb / 2}/${g.bb}）。ディーラーは ${name(g, g.players[g.button])} さん`);
  post(g, g.sbPlayer, g.bb / 2);
  post(g, g.bbPlayer, g.bb);
  g.currentBet = g.bb;
  g.minRaise = g.bb;
  g.acted = [];
  g.turn = g.players[bbSeat];
  nextActor(g, rng);
}

function post(g, p, amount) {
  const a = Math.min(amount, g.chips[p]);
  g.chips[p] -= a;
  g.bet[p] += a;
  g.contrib[p] += a;
  if (g.chips[p] === 0) g.allin[p] = true;
}

const live = g => g.inHand.filter(p => !g.folded[p]);
const canAct = (g, p) => !g.folded[p] && !g.allin[p];
export const pot = g => Object.values(g.contrib).reduce((a, b) => a + b, 0);

// 次に賭ける人を決める。いなければ次の場へ
function nextActor(g, rng) {
  if (live(g).length === 1) return awardFold(g);
  const idx = g.players.indexOf(g.turn);
  const j = seatAfter(g, idx, p => g.inHand.includes(p) && canAct(g, p) && (!g.acted.includes(p) || g.bet[p] < g.currentBet));
  if (j >= 0) {
    g.turn = g.players[j];
    return;
  }
  nextStreet(g, rng);
}

function nextStreet(g, rng) {
  for (const p of g.inHand) g.bet[p] = 0;
  g.currentBet = 0;
  g.minRaise = g.bb;
  g.acted = [];
  const actors = live(g).filter(p => !g.allin[p]);
  const deal = n => { for (let i = 0; i < n; i++) g.board.push(g.deck.pop()); };
  const order = ['preflop', 'flop', 'turn', 'river'];
  const i = order.indexOf(g.street);
  if (i === 3) return showdown(g);
  g.street = order[i + 1];
  deal(g.street === 'flop' ? 3 : 1);
  log(g, `${{ flop: 'フロップ', turn: 'ターン', river: 'リバー' }[g.street]}: ${g.board.map(cardLabel).join(' ')}`);
  if (actors.length <= 1) return nextStreet(g, rng); // 賭けられる人がいなければ最後までめくる
  g.turn = g.players[g.button];
  nextActor(g, rng);
}

function awardFold(g) {
  const [w] = live(g);
  const total = pot(g);
  g.chips[w] += total;
  g.result = { fold: true, winners: { [w]: total }, shown: {} };
  log(g, `${name(g, w)} さんがポット ${total} を取りました（ほかの人がおりた）`);
  finishHand(g);
}

function showdown(g) {
  const contenders = live(g);
  const ranks = Object.fromEntries(contenders.map(p => [p, bestHand([...g.hole[p], ...g.board])]));
  const levels = [...new Set(g.inHand.map(p => g.contrib[p]).filter(x => x > 0))].sort((a, b) => a - b);
  const won = {};
  let prev = 0;
  for (const L of levels) {
    const amount = g.inHand.reduce((s, p) => s + Math.min(g.contrib[p], L) - Math.min(g.contrib[p], prev), 0);
    prev = L;
    if (!amount) continue;
    let eligible = contenders.filter(p => g.contrib[p] >= L);
    if (!eligible.length) eligible = contenders;
    let best = null;
    for (const p of eligible) if (!best || compareRank(ranks[p].rank, best) > 0) best = ranks[p].rank;
    const winners = eligible.filter(p => compareRank(ranks[p].rank, best) === 0);
    // 端数はディーラーの左から順に
    winners.sort((a, b) => ((g.players.indexOf(a) - g.button + g.players.length) % g.players.length) - ((g.players.indexOf(b) - g.button + g.players.length) % g.players.length));
    const share = Math.floor(amount / winners.length);
    winners.forEach((p, i) => { won[p] = (won[p] ?? 0) + share + (i < amount - share * winners.length ? 1 : 0); });
  }
  for (const [p, a] of Object.entries(won)) g.chips[p] += a;
  g.result = {
    fold: false,
    winners: won,
    shown: Object.fromEntries(contenders.map(p => [p, { cards: g.hole[p], hand: HAND_NAMES[ranks[p].rank[0]], best: ranks[p].cards.map(c => c.id) }])),
  };
  log(g, `ショーダウン: ${Object.entries(won).map(([p, a]) => `${name(g, p)} さん +${a}（${HAND_NAMES[ranks[p].rank[0]]}）`).join('、')}`);
  finishHand(g);
}

function finishHand(g) {
  g.turn = null;
  const alive = g.players.filter(p => g.chips[p] > 0);
  if (alive.length <= 1 || g.handNo >= g.options.hands) {
    g.phase = 'end';
    const top = Math.max(...g.players.map(p => g.chips[p]));
    g.winners = g.players.filter(p => g.chips[p] === top);
    log(g, `🏆 ${g.winners.map(p => name(g, p)).join('・')} さんの勝ち！（${top}チップ）`);
  } else g.phase = 'showdown';
}

export function act(g, pid, action, rng = Math.random) {
  if (!g.players.includes(pid)) throw new GameError('観戦中は操作できません');
  const type = action?.type;
  if (type === 'restart') {
    if (g.phase !== 'end') throw new GameError('まだゲームの途中です');
    const next = setup(g.players.map(p => ({ id: p, name: g.names[p], bot: g.bots.includes(p) })), rng, g.options);
    for (const k of Object.keys(g)) delete g[k];
    Object.assign(g, next);
    return;
  }
  if (type === 'next') {
    if (g.phase !== 'showdown') throw new GameError('まだ次のハンドには進めません');
    startHand(g, rng);
    g.seq++;
    return;
  }
  if (g.phase !== 'bet') throw new GameError('今は賭けられません');
  if (g.turn !== pid) throw new GameError('あなたの番ではありません');
  const toCall = g.currentBet - g.bet[pid];
  let text;
  if (type === 'fold') {
    g.folded[pid] = true;
    text = 'フォールド';
  } else if (type === 'check') {
    if (toCall > 0) throw new GameError(`チェックできません（コールは ${toCall}）`);
    text = 'チェック';
  } else if (type === 'call') {
    if (toCall <= 0) throw new GameError('コールする額がありません。チェックしてください');
    const a = Math.min(toCall, g.chips[pid]);
    post(g, pid, a);
    text = g.allin[pid] ? `コール ${a}（オールイン）` : `コール ${a}`;
  } else if (type === 'raise' || type === 'allin') {
    const max = g.bet[pid] + g.chips[pid];
    const to = type === 'allin' ? max : action.to;
    if (!Number.isInteger(to)) throw new GameError('額を決めてください');
    if (to <= g.currentBet) throw new GameError('今の賭け額より多くしてください');
    if (to > max) throw new GameError('チップが足りません');
    if (to < g.currentBet + g.minRaise && to < max) throw new GameError(`レイズは ${g.currentBet + g.minRaise} 以上にしてください`);
    g.minRaise = Math.max(g.minRaise, to - g.currentBet);
    g.currentBet = to;
    post(g, pid, to - g.bet[pid]);
    g.acted = [];
    text = g.allin[pid] ? `オールイン（${to}）` : (toCall > 0 || g.street === 'preflop' ? `レイズ ${to}` : `ベット ${to}`);
  } else throw new GameError('不明な操作です');
  if (!g.acted.includes(pid)) g.acted.push(pid);
  g.last = { by: pid, text };
  log(g, `${name(g, pid)}: ${text}`);
  g.seq++;
  nextActor(g, rng);
}

export function view(g, pid) {
  const seated = g.players.includes(pid);
  const open = (g.phase === 'showdown' || g.phase === 'end') && g.result;
  const me = seated && g.inHand.includes(pid) ? pid : null;
  const toCall = me && g.phase === 'bet' ? Math.max(0, g.currentBet - g.bet[me]) : 0;
  return {
    phase: g.phase,
    seq: g.seq,
    me: seated ? pid : null,
    handNo: g.handNo,
    totalHands: g.options.hands,
    bb: g.bb,
    street: g.street,
    board: g.board,
    pot: pot(g),
    hole: me ? g.hole[me] : null,
    turn: g.turn,
    toCall,
    currentBet: g.currentBet,
    minRaiseTo: g.currentBet + g.minRaise,
    myBet: me ? g.bet[me] : 0,
    last: g.last,
    result: open ? g.result : null,
    winners: g.phase === 'end' ? g.winners : null,
    log: g.log.slice(-14),
    players: g.players.map((p, i) => ({
      id: p, name: g.names[p], bot: g.bots.includes(p), chips: g.chips[p],
      inHand: g.inHand.includes(p), bet: g.bet[p] ?? 0, folded: !!g.folded[p], allin: !!g.allin[p],
      dealer: i === g.button, sb: p === g.sbPlayer, bbBlind: p === g.bbPlayer,
    })),
  };
}

// ---- CPU ----
// 見えている札から、ほかの残っている人に勝つ見込みをざっと試算（モンテカルロ）して決める
export function equity(hole, board, opponents, rng = Math.random, samples = 60) {
  const used = new Set([...hole, ...board].map(c => c.id));
  const rest = makeDeck().filter(c => !used.has(c.id));
  let score = 0;
  for (let t = 0; t < samples; t++) {
    const d = shuffle(rest.slice(), rng);
    const full = [...board, ...d.splice(0, 5 - board.length)];
    const mine = bestHand([...hole, ...full]).rank;
    let win = 1, tie = 0;
    for (let o = 0; o < opponents; o++) {
      const c = compareRank(mine, bestHand([d.pop(), d.pop(), ...full]).rank);
      if (c < 0) { win = 0; break; }
      if (c === 0) tie++;
    }
    score += win ? 1 / (1 + tie) : 0;
  }
  return score / samples;
}

export function bot(g, pid, rng = Math.random) {
  if (g.phase !== 'bet' || g.turn !== pid) return null;
  const opp = live(g).length - 1;
  const e = equity(g.hole[pid], g.board, opp, rng);
  const toCall = g.currentBet - g.bet[pid];
  const total = pot(g);
  const max = g.bet[pid] + g.chips[pid];
  const minTo = g.currentBet + g.minRaise;
  const raiseTo = mult => {
    const to = Math.max(minTo, g.currentBet + Math.round((total * mult) / 10) * 10);
    return to >= max ? { type: 'allin' } : { type: 'raise', to };
  };
  const fair = 1 / (opp + 1); // ふつうの勝ち見込み
  const strong = e > Math.min(0.85, fair * 1.9);
  const good = e > fair * 1.25;
  const bluff = rng() < 0.06;
  if (toCall <= 0) {
    if ((strong || bluff) && max > g.currentBet) return raiseTo(strong ? 0.75 : 0.5);
    if (good && rng() < 0.35 && max > g.currentBet) return raiseTo(0.5);
    return { type: 'check' };
  }
  const odds = toCall / (total + toCall);
  if (strong && max > g.currentBet && rng() < 0.6) return raiseTo(0.8);
  if (e > odds + 0.05 || (g.street === 'preflop' && toCall <= g.bb && e > fair * 0.8)) return { type: 'call' };
  return { type: 'fold' };
}
