// ハーツ（昔からあるトランプ遊び。♥ と ♠Q をなるべく取らないようにする）
//
// 採用ルール:
//   - 4人は52枚を13枚ずつ。3人は ♦2 を抜いて17枚ずつ
//   - 配ったあと、3枚を選んでほかの人へ渡す（4人: 左→右→向かい→渡さない のくり返し。3人: 左→右→渡さない）
//   - ♣2 を持っている人が最初に出す。出された札と同じマークがあれば必ず出す。いちばん強い（同じマークで数字が大きい）札を出した人がその回の札を取り、次に出す
//   - ♥ は、だれかが ♥ を捨てる（♥ がこわれる）まで最初には出せない（♥ しか持っていなければ出せる）
//   - 最初の回には ♥ と ♠Q を出せない（それしか出せないときは別）
//   - 取った ♥ は1枚1点、♠Q は13点。点は少ないほうがよい。ただし ♥ 全部と ♠Q を1人で取ったら（シュート・ザ・ムーン）、ほかの人全員に26点
//   - だれかが決めた点（標準100点）に届いたら終わり。点がいちばん少ない人の勝ち
import { GameError, shuffle } from '../../js/util.js';

export const SUITS = ['C', 'D', 'S', 'H'];
export const SUIT_MARK = { S: '♠', H: '♥', D: '♦', C: '♣' };
export const RANK_LABEL = { 2: '2', 3: '3', 4: '4', 5: '5', 6: '6', 7: '7', 8: '8', 9: '9', 10: '10', 11: 'J', 12: 'Q', 13: 'K', 14: 'A' };
export const LIMITS = [50, 100];
const QS = 'S12';

export function normalizeOptions(o) {
  return { limit: LIMITS.includes(Number(o?.limit)) ? Number(o.limit) : 100 };
}

export const cardLabel = c => SUIT_MARK[c.s] + RANK_LABEL[c.r];
export const points = c => (c.s === 'H' ? 1 : c.id === QS ? 13 : 0);
export const sortCards = cs => cs.slice().sort((a, b) => SUITS.indexOf(a.s) - SUITS.indexOf(b.s) || a.r - b.r);
const name = (g, p) => g.names[p];
const log = (g, text) => {
  g.log.push(text);
  if (g.log.length > 40) g.log.splice(0, g.log.length - 40);
};

export function makeDeck(n) {
  const deck = [];
  for (const s of SUITS) for (let r = 2; r <= 14; r++) deck.push({ id: s + r, s, r });
  return n === 3 ? deck.filter(c => c.id !== 'D2') : deck;
}

// 渡す向き（何人先か。0 は渡さない）
export function passOffset(n, round) {
  const cycle = n === 4 ? [1, -1, 2, 0] : [1, -1, 0];
  return cycle[(round - 1) % cycle.length];
}

export function setup(players, rng = Math.random, options = {}) {
  if (players.length < 3 || players.length > 4) throw new GameError('ハーツは3〜4人で遊びます（足りないときは CPU を入れてください）');
  const ids = players.map(p => p.id);
  const g = {
    players: ids,
    names: Object.fromEntries(players.map(p => [p.id, p.name])),
    bots: players.filter(p => p.bot).map(p => p.id),
    options: normalizeOptions(options),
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
  const deck = shuffle(makeDeck(g.players.length), rng);
  const per = deck.length / g.players.length;
  g.hands = Object.fromEntries(g.players.map(p => [p, sortCards(deck.splice(0, per))]));
  g.taken = Object.fromEntries(g.players.map(p => [p, []]));
  g.trick = []; // [{ by, card }]
  g.lastTrick = null;
  g.broken = false;
  g.trickNo = 1;
  g.result = null;
  g.offset = passOffset(g.players.length, g.round);
  g.passes = {};
  g.received = {};
  if (g.offset === 0) {
    log(g, `第${g.round}ディール（今回は渡しません）`);
    beginPlay(g);
  } else {
    g.phase = 'pass';
    g.turn = null;
    log(g, `第${g.round}ディール。3枚を${passName(g.offset, g.players.length)}へ渡します`);
  }
}

export const passName = (off, n) => (off === 1 ? '左の人' : off === -1 ? '右の人' : off === 2 && n === 4 ? '向かいの人' : 'なし');

function beginPlay(g) {
  g.phase = 'play';
  g.turn = g.players.find(p => g.hands[p].some(c => c.id === 'C2'));
  g.leader = g.turn;
}

// 今出せる札
export function legal(g, p) {
  const hand = g.hands[p];
  if (g.trick.length === 0) {
    if (g.trickNo === 1) return hand.filter(c => c.id === 'C2');
    if (!g.broken) {
      const non = hand.filter(c => c.s !== 'H');
      if (non.length) return non;
    }
    return hand;
  }
  const lead = g.trick[0].card.s;
  const follow = hand.filter(c => c.s === lead);
  if (follow.length) return follow;
  if (g.trickNo === 1) {
    const safe = hand.filter(c => !points(c));
    if (safe.length) return safe;
  }
  return hand;
}

function trickWinner(trick) {
  const lead = trick[0].card.s;
  return trick.filter(t => t.card.s === lead).reduce((a, b) => (b.card.r > a.card.r ? b : a)).by;
}

function endRound(g) {
  const pts = Object.fromEntries(g.players.map(p => [p, g.taken[p].reduce((s, c) => s + points(c), 0)]));
  const moon = g.players.find(p => pts[p] === 26);
  const add = moon ? Object.fromEntries(g.players.map(p => [p, p === moon ? 0 : 26])) : pts;
  for (const p of g.players) g.scores[p] += add[p];
  g.result = { pts, add, moon: moon ?? null };
  log(g, moon ? `🌙 ${name(g, moon)} さんがシュート・ザ・ムーン！ ほかの人に26点` : `点: ${g.players.map(p => `${name(g, p)} +${add[p]}`).join('・')}`);
  g.turn = null;
  if (g.players.some(p => g.scores[p] >= g.options.limit)) {
    g.phase = 'end';
    const low = Math.min(...g.players.map(p => g.scores[p]));
    g.winners = g.players.filter(p => g.scores[p] === low);
    log(g, `🏆 ${g.winners.map(p => name(g, p)).join('・')} さんの勝ち！（${low}点）`);
  } else g.phase = 'result';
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
    if (g.phase !== 'result') throw new GameError('まだ次のディールには進めません');
    startRound(g, rng);
    g.seq++;
    return;
  }
  if (type === 'pass') {
    if (g.phase !== 'pass') throw new GameError('今は渡すときではありません');
    if (g.passes[pid]) throw new GameError('もう渡す札を決めました');
    const ids = action.cards;
    if (!Array.isArray(ids) || ids.length !== 3 || new Set(ids).size !== 3) throw new GameError('渡す札を3枚選んでください');
    const cards = ids.map(id => g.hands[pid].find(c => c.id === id));
    if (cards.some(c => !c)) throw new GameError('手札にない札です');
    g.passes[pid] = cards;
    g.seq++;
    if (g.players.every(p => g.passes[p])) {
      const n = g.players.length;
      for (const p of g.players) g.hands[p] = g.hands[p].filter(c => !g.passes[p].includes(c));
      g.players.forEach((p, i) => {
        const to = g.players[(i + g.offset + n) % n];
        g.received[to] = g.passes[p];
        g.hands[to] = sortCards([...g.hands[to], ...g.passes[p]]);
      });
      log(g, '札を渡しました');
      beginPlay(g);
    }
    return;
  }
  if (type !== 'play') throw new GameError('不明な操作です');
  if (g.phase !== 'play') throw new GameError('今は札を出せません');
  if (g.turn !== pid) throw new GameError('あなたの番ではありません');
  const c = g.hands[pid].find(x => x.id === action.card);
  if (!c) throw new GameError('手札にない札です');
  if (!legal(g, pid).includes(c)) {
    if (g.trick.length && g.hands[pid].some(x => x.s === g.trick[0].card.s)) throw new GameError(`${SUIT_MARK[g.trick[0].card.s]} を出してください`);
    if (g.trickNo === 1) throw new GameError(g.trick.length ? '最初の回には ♥ と ♠Q は出せません' : '最初は ♣2 から出します');
    throw new GameError('♥ はまだ最初に出せません（♥ がこわれていません）');
  }
  g.hands[pid] = g.hands[pid].filter(x => x !== c);
  g.trick.push({ by: pid, card: c });
  if (c.s === 'H' && !g.broken) { g.broken = true; log(g, '💔 ♥ がこわれました'); }
  g.seq++;
  const n = g.players.length;
  if (g.trick.length < n) {
    g.turn = g.players[(g.players.indexOf(pid) + 1) % n];
    return;
  }
  const w = trickWinner(g.trick);
  const won = g.trick.map(t => t.card);
  g.taken[w].push(...won);
  const pts = won.reduce((s, x) => s + points(x), 0);
  g.lastTrick = { cards: g.trick, winner: w, pts };
  if (pts) log(g, `${name(g, w)} さんが ${pts}点の札を取った（${won.filter(points).map(cardLabel).join(' ')}）`);
  g.trick = [];
  g.trickNo++;
  g.turn = w;
  if (g.hands[w].length === 0) endRound(g);
}

export function view(g, pid) {
  const seated = g.players.includes(pid);
  const myTurn = seated && g.phase === 'play' && g.turn === pid;
  return {
    phase: g.phase,
    seq: g.seq,
    me: seated ? pid : null,
    round: g.round,
    limit: g.options.limit,
    passTo: g.offset ? passName(g.offset, g.players.length) : null,
    hand: seated ? g.hands[pid] : [],
    passed: seated ? (g.passes[pid] ?? null) : null,
    received: seated ? (g.received[pid] ?? null) : null,
    legal: myTurn ? legal(g, pid).map(c => c.id) : [],
    trick: g.trick,
    lastTrick: g.lastTrick,
    trickNo: g.trickNo,
    broken: g.broken,
    turn: g.turn,
    result: g.result,
    winners: g.phase === 'end' ? g.winners : null,
    log: g.log.slice(-12),
    players: g.players.map(p => ({
      id: p, name: g.names[p], bot: g.bots.includes(p), score: g.scores[p], count: g.hands[p].length,
      roundPts: g.taken[p].reduce((s, c) => s + points(c), 0), passed: !!g.passes[p],
    })),
  };
}

// ---- CPU ----
const danger = c => (c.id === QS ? 100 : c.s === 'S' && c.r > 12 ? 80 + c.r : c.s === 'H' ? 40 + c.r : c.r);

export function bot(g, pid, rng = Math.random) {
  if (g.phase === 'pass') {
    if (g.passes[pid]) return null;
    const pick = g.hands[pid].slice().sort((a, b) => danger(b) - danger(a) || rng() - 0.5).slice(0, 3);
    return { type: 'pass', cards: pick.map(c => c.id) };
  }
  if (g.phase !== 'play' || g.turn !== pid) return null;
  const opts = legal(g, pid);
  const lowest = cs => cs.reduce((a, b) => (b.r < a.r ? b : a));
  const highest = cs => cs.reduce((a, b) => (b.r > a.r ? b : a));
  if (!g.trick.length) {
    // 出す: 少ないマークの低い札（♥ と、♠Q を持っているときの ♠ はなるべく避ける）
    const hasQ = g.hands[pid].some(c => c.id === QS);
    const pref = opts.filter(c => c.s !== 'H' && !(hasQ && c.s === 'S'));
    const pool = pref.length ? pref : opts;
    return { type: 'play', card: lowest(pool).id };
  }
  const lead = g.trick[0].card.s;
  const follow = opts.filter(c => c.s === lead);
  if (follow.length) {
    const top = Math.max(...g.trick.filter(t => t.card.s === lead).map(t => t.card.r));
    const under = follow.filter(c => c.r < top);
    const pts = g.trick.reduce((s, t) => s + points(t.card), 0);
    const last = g.trick.length === g.players.length - 1;
    if (last && pts === 0) {
      const noQ = follow.filter(c => c.id !== QS);
      return { type: 'play', card: highest(noQ.length ? noQ : follow).id };
    }
    if (under.length) return { type: 'play', card: highest(under).id };
    const noQ = follow.filter(c => c.id !== QS);
    return { type: 'play', card: (noQ.length ? lowest(noQ) : follow[0]).id };
  }
  // 出された色がない: 危ない札を捨てる
  return { type: 'play', card: opts.slice().sort((a, b) => danger(b) - danger(a))[0].id };
}
