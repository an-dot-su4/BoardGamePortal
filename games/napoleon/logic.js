// ナポレオン（日本で昔から遊ばれているトランプ遊び。いちばん高く宣言した人が「ナポレオン」になり、
// こっそり決まる「副官」と組んで、ほかの全員（連合軍）と絵札を取り合う）
//
// 採用ルール（よくある遊び方を少しかんたんにしたもの）:
//   - 52枚（ジョーカーなし）。4人は13枚ずつ、5人は10枚ずつ＋山2枚、6人は8枚ずつ＋山4枚
//   - 絵札（10・J・Q・K・A）が1枚1点、全部で20点
//   - 親の左から順に「何点取るか」を宣言（12〜20）。前より大きくするかパス。パスした人はその回はもう宣言できない
//     最後まで残った人がナポレオン。全員パスなら配り直し
//   - ナポレオンは切り札のマークと「副官」の札を1枚決める。その札を持っている人が副官（出すまでだれにもわからない）
//     自分の手札や山の札を指名したら、ナポレオンは1人で戦う
//   - ナポレオンは山の札を手札に入れ、同じ枚数を捨てる（捨てた絵札はナポレオン側の点）
//   - ナポレオンから札を出す。出されたマークがあれば必ず出す。強い順:
//       マイティ（♠A） ＞ 正ジャック（切り札のJ） ＞ 裏ジャック（切り札と同じ色のもう1つのマークのJ。切り札として扱う）
//       ＞ 切り札 ＞ 最初に出されたマーク（数字の大きい順。Aがいちばん上）
//     ただし同じ回にマイティと ♥Q（よろめき）が出たら ♥Q の勝ち
//   - いちばん強い札を出した人がその回の札を取り、次に最初に出す
//   - 全部出し終えたら、ナポレオンと副官の絵札を合わせて宣言の点に届けばナポレオン側の勝ち
//     勝ち: ナポレオン +2（1人なら +4）・副官 +1・連合軍 −1　負け: ナポレオン −2・副官 −1・連合軍 +1
//   - 決めた回数（標準3回）で合計点の多い人の勝ち
import { GameError, shuffle } from '../../js/util.js';

export const SUITS = ['S', 'H', 'D', 'C'];
export const SUIT_MARK = { S: '♠', H: '♥', D: '♦', C: '♣' };
export const SUIT_NAME = { S: 'スペード', H: 'ハート', D: 'ダイヤ', C: 'クラブ' };
export const RANK_LABEL = { 2: '2', 3: '3', 4: '4', 5: '5', 6: '6', 7: '7', 8: '8', 9: '9', 10: '10', 11: 'J', 12: 'Q', 13: 'K', 14: 'A' };
export const MIN_BID = 12;
export const MAX_BID = 20;
export const HAND_COUNTS = [1, 3, 5];
export const MIGHTY = 'S14';
export const YOROMEKI = 'H12';
const MATE = { S: 'C', C: 'S', H: 'D', D: 'H' };

export const cardOf = id => ({ id, s: id[0], r: Number(id.slice(1)) });
export const cardLabel = id => SUIT_MARK[id[0]] + RANK_LABEL[Number(id.slice(1))];
export const isFace = id => Number(id.slice(1)) >= 10;
export const ALL_CARDS = SUITS.flatMap(s => Array.from({ length: 13 }, (_, k) => s + (k + 2)));

export function normalizeOptions(o) {
  return { hands: HAND_COUNTS.includes(Number(o?.hands)) ? Number(o.hands) : 3 };
}

const name = (g, p) => g.names[p];
const log = (g, text) => {
  g.log.push(text);
  if (g.log.length > 40) g.log.splice(0, g.log.length - 40);
};

// 札の実際のマーク（裏ジャックは切り札として扱う）
export function effSuit(id, trump) {
  if (trump && id === MATE[trump] + '11') return trump;
  return id[0];
}

export function power(id, led, trump) {
  if (id === MIGHTY) return 1000;
  if (trump && id === trump + '11') return 900;
  if (trump && id === MATE[trump] + '11') return 800;
  const r = Number(id.slice(1));
  const s = effSuit(id, trump);
  if (s === trump) return 500 + r;
  if (s === led) return 100 + r;
  return 0;
}

// trick: [{ by, card }]
export function trickWinner(trick, trump) {
  const ids = trick.map(t => t.card);
  if (ids.includes(MIGHTY) && ids.includes(YOROMEKI)) return trick.find(t => t.card === YOROMEKI).by;
  const led = effSuit(trick[0].card, trump);
  let best = trick[0];
  for (const t of trick) if (power(t.card, led, trump) > power(best.card, led, trump)) best = t;
  return best.by;
}

export function sortHand(hand, trump) {
  const order = trump ? [trump, ...SUITS.filter(s => s !== trump)] : SUITS;
  return hand.slice().sort((a, b) => {
    const sa = effSuit(a, trump), sb = effSuit(b, trump);
    return order.indexOf(sa) - order.indexOf(sb) || power(b, sa, trump) - power(a, sb, trump) || Number(b.slice(1)) - Number(a.slice(1));
  });
}

export function setup(players, rng = Math.random, options) {
  if (players.length < 4 || players.length > 6) throw new GameError('ナポレオンは4〜6人で遊びます');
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
  g.handNo = 0;
  g.score = Object.fromEntries(g.players.map(p => [p, 0]));
  g.winners = null;
  startHand(g, rng);
}

function startHand(g, rng) {
  g.handNo++;
  g.dealer = (g.dealer + 1) % g.players.length;
  deal(g, rng);
}

function deal(g, rng) {
  const n = g.players.length;
  const per = Math.floor(52 / n);
  const deck = shuffle(ALL_CARDS, rng);
  g.hands = Object.fromEntries(g.players.map((p, k) => [p, deck.slice(k * per, (k + 1) * per)]));
  g.widow = deck.slice(n * per);
  g.phase = 'bid';
  g.high = 0;
  g.highBy = null;
  g.out = {};
  g.bidTurn = g.players[(g.dealer + 1) % n];
  g.napoleon = null;
  g.trump = null;
  g.adjCard = null;
  g.adjutant = null;
  g.revealed = false;
  g.discards = [];
  g.trick = [];
  g.lastTrick = null;
  g.turn = null;
  g.faces = Object.fromEntries(g.players.map(p => [p, 0]));
  g.result = null;
  log(g, `第${g.handNo}回: 親は ${name(g, g.players[g.dealer])} さん。${name(g, g.bidTurn)} さんから宣言`);
}

function nextBidder(g, from) {
  const n = g.players.length;
  const i = g.players.indexOf(from);
  for (let k = 1; k <= n; k++) {
    const p = g.players[(i + k) % n];
    if (!g.out[p] && p !== g.highBy) return p;
  }
  return null;
}

export function legal(g, p) {
  const hand = g.hands[p];
  if (!g.trick.length) return hand.slice();
  const led = effSuit(g.trick[0].card, g.trump);
  const follow = hand.filter(c => effSuit(c, g.trump) === led);
  return follow.length ? follow : hand.slice();
}

export function act(g, pid, action, rng = Math.random) {
  if (!g.players.includes(pid)) throw new GameError('参加者ではありません');
  const type = action?.type;
  if (type === 'restart') {
    if (g.phase !== 'end') throw new GameError('まだ途中です');
    startGame(g, rng);
    return;
  }
  if (type === 'next') {
    if (g.phase !== 'result') throw new GameError('まだ次へは進めません');
    if (g.handNo >= g.options.hands) finish(g);
    else startHand(g, rng);
    return;
  }
  if (g.phase === 'bid') {
    if (g.bidTurn !== pid) throw new GameError('あなたの番ではありません');
    if (type === 'bid') {
      const a = action.amount;
      if (!Number.isInteger(a) || a < MIN_BID || a > MAX_BID) throw new GameError(`宣言は${MIN_BID}〜${MAX_BID}です`);
      if (a <= g.high) throw new GameError(`${g.high}より大きくしてください`);
      g.high = a;
      g.highBy = pid;
      log(g, `${name(g, pid)}: ${a}`);
    } else if (type === 'pass') {
      g.out[pid] = true;
      log(g, `${name(g, pid)}: パス`);
    } else throw new GameError('いまは宣言のときです');
    const nx = nextBidder(g, pid);
    if (nx) { g.bidTurn = nx; return; }
    if (!g.highBy) {
      log(g, '全員パスなので配り直します');
      deal(g, rng);
      return;
    }
    g.napoleon = g.highBy;
    g.bidTurn = null;
    g.phase = 'call';
    log(g, `👑 ${name(g, g.napoleon)} さんがナポレオン（${g.high}点）`);
    return;
  }
  if (g.phase === 'call') {
    if (type !== 'call') throw new GameError('ナポレオンが切り札と副官を決めるところです');
    if (pid !== g.napoleon) throw new GameError('ナポレオンではありません');
    const { trump, adjutant } = action;
    if (!SUITS.includes(trump)) throw new GameError('切り札を選んでください');
    if (!ALL_CARDS.includes(adjutant)) throw new GameError('副官の札を選んでください');
    g.trump = trump;
    g.adjCard = adjutant;
    const owner = g.players.find(p => g.hands[p].includes(adjutant));
    g.adjutant = owner && owner !== pid ? owner : null;
    log(g, `切り札は ${SUIT_MARK[trump]}${SUIT_NAME[trump]}。副官は ${cardLabel(adjutant)} を持つ人`);
    if (g.widow.length) {
      g.hands[pid].push(...g.widow);
      g.phase = 'exchange';
    } else beginPlay(g);
    return;
  }
  if (g.phase === 'exchange') {
    if (type !== 'discard') throw new GameError('ナポレオンが札を捨てるところです');
    if (pid !== g.napoleon) throw new GameError('ナポレオンではありません');
    const cards = action.cards;
    const k = g.widow.length;
    if (!Array.isArray(cards) || cards.length !== k || new Set(cards).size !== k) throw new GameError(`${k}枚選んでください`);
    const hand = g.hands[pid];
    if (!cards.every(c => typeof c === 'string' && hand.includes(c))) throw new GameError('手札にない札です');
    g.hands[pid] = hand.filter(c => !cards.includes(c));
    g.discards = cards.slice();
    beginPlay(g);
    return;
  }
  if (g.phase !== 'play') throw new GameError('いまはその操作はできません');
  if (type !== 'play') throw new GameError('その操作はできません');
  if (g.turn !== pid) throw new GameError('あなたの番ではありません');
  const card = action.card;
  if (typeof card !== 'string' || !g.hands[pid].includes(card)) throw new GameError('手札にない札です');
  if (!legal(g, pid).includes(card)) throw new GameError('最初に出されたマークがあれば、それを出してください');
  g.hands[pid] = g.hands[pid].filter(c => c !== card);
  g.trick.push({ by: pid, card });
  if (card === g.adjCard && g.adjutant) {
    g.revealed = true;
    log(g, `🎖️ ${cardLabel(card)} が出た！ 副官は ${name(g, pid)} さん`);
  }
  if (g.trick.length < g.players.length) {
    g.turn = g.players[(g.players.indexOf(pid) + 1) % g.players.length];
    return;
  }
  const w = trickWinner(g.trick, g.trump);
  const f = g.trick.filter(t => isFace(t.card)).length;
  g.faces[w] += f;
  g.lastTrick = { winner: w, cards: g.trick.slice(), faces: f };
  log(g, `${name(g, w)} さんが取った（絵札${f}枚）`);
  g.trick = [];
  g.turn = w;
  if (g.players.every(p => !g.hands[p].length)) endHand(g);
}

function beginPlay(g) {
  g.phase = 'play';
  g.turn = g.napoleon;
  for (const p of g.players) g.hands[p] = sortHand(g.hands[p], g.trump);
}

function endHand(g) {
  const team = [g.napoleon, g.adjutant].filter(Boolean);
  const discardFaces = g.discards.filter(isFace).length;
  const got = team.reduce((s, p) => s + g.faces[p], 0) + discardFaces;
  const ok = got >= g.high;
  const add = {};
  for (const p of g.players) {
    if (p === g.napoleon) add[p] = ok ? (g.adjutant ? 2 : 4) : -2;
    else if (p === g.adjutant) add[p] = ok ? 1 : -1;
    else add[p] = ok ? -1 : 1;
    g.score[p] += add[p];
  }
  g.result = { ok, got, bid: g.high, napoleon: g.napoleon, adjutant: g.adjutant, discardFaces, add, discards: g.discards.slice() };
  g.phase = 'result';
  g.turn = null;
  log(g, `${ok ? '🎉 ナポレオン側の勝ち' : '🛡️ 連合軍の勝ち'}（ナポレオン側 ${got}点 / 宣言 ${g.high}点）${g.adjutant ? '' : '・ナポレオンは1人でした'}`);
}

function finish(g) {
  g.phase = 'end';
  const top = Math.max(...g.players.map(p => g.score[p]));
  g.winners = g.players.filter(p => g.score[p] === top);
  for (const p of g.winners) g.wins[p]++;
  log(g, `🏆 ${g.winners.map(p => name(g, p)).join('・')} さんの勝ち！`);
}

export function view(g, pid) {
  const me = g.players.includes(pid) ? pid : null;
  const open = g.phase === 'result' || g.phase === 'end';
  const knowAdj = open || g.revealed || (me && me === g.adjutant);
  return {
    phase: g.phase,
    games: g.games,
    handNo: g.handNo,
    hands: g.options.hands,
    me,
    dealer: g.players[g.dealer],
    bidTurn: g.bidTurn,
    turn: g.phase === 'play' ? g.turn : g.phase === 'call' || g.phase === 'exchange' ? g.napoleon : g.phase === 'bid' ? g.bidTurn : null,
    high: g.high,
    highBy: g.highBy,
    napoleon: g.napoleon,
    trump: g.trump,
    adjCard: g.adjCard,
    adjutant: knowAdj ? g.adjutant : null,
    alone: open && g.napoleon ? !g.adjutant : null,
    widowCount: g.widow.length,
    hand: me ? g.hands[me].slice() : null,
    widow: me && me === g.napoleon && g.phase === 'exchange' ? g.widow.slice() : null,
    myDiscards: me && me === g.napoleon ? g.discards.slice() : null,
    legal: me && g.phase === 'play' && g.turn === me ? legal(g, me) : [],
    trick: g.trick.map(t => ({ ...t })),
    lastTrick: g.lastTrick ? { ...g.lastTrick, cards: g.lastTrick.cards.map(t => ({ ...t })) } : null,
    result: open && g.result ? { ...g.result } : null,
    winners: g.winners,
    log: g.log.slice(-10),
    players: g.players.map(p => ({
      id: p,
      name: g.names[p],
      bot: g.bots.includes(p),
      count: g.hands[p].length,
      faces: g.faces[p],
      out: !!g.out[p],
      score: g.score[p],
      wins: g.wins[p],
    })),
  };
}

// ── CPU ──
function suitStrength(hand, s) {
  let v = 0;
  for (const c of hand) {
    if (c === MIGHTY) v += 2;
    else if (c === s + '11') v += 2;
    else if (c === MATE[s] + '11') v += 1.8;
    else if (c[0] === s) v += Number(c.slice(1)) >= 12 ? 1.3 : 1;
    else if (Number(c.slice(1)) === 14) v += 0.8;
  }
  return v;
}

export function bestSuit(hand) {
  let best = 'S', bv = -1;
  for (const s of SUITS) {
    const v = suitStrength(hand, s);
    if (v > bv) { bv = v; best = s; }
  }
  return { suit: best, value: bv };
}

const ADJ_ORDER = t => [MIGHTY, t + '11', MATE[t] + '11', t + '14', YOROMEKI, t + '13', ...SUITS.filter(s => s !== t).map(s => s + '14'), t + '12'];

export function bot(g, pid, rng = Math.random) {
  const hand = g.hands[pid];
  if (g.phase === 'bid') {
    if (g.bidTurn !== pid) return null;
    const { value } = bestSuit(hand);
    const per = hand.length;
    // 手札の枚数で目安を合わせる（10枚が基準）
    const limit = Math.floor((g.players.length === 4 ? 8 : 7) + value * (10 / per) + (rng() - 0.5));
    const next = Math.max(MIN_BID, g.high + 1);
    return next <= Math.min(limit, MAX_BID) ? { type: 'bid', amount: next } : { type: 'pass' };
  }
  if (g.phase === 'call') {
    if (g.napoleon !== pid) return null;
    const { suit } = bestSuit(hand);
    const adj = ADJ_ORDER(suit).find(c => !hand.includes(c)) ?? ALL_CARDS.find(c => !hand.includes(c));
    return { type: 'call', trump: suit, adjutant: adj };
  }
  if (g.phase === 'exchange') {
    if (g.napoleon !== pid) return null;
    const t = g.trump;
    const keep = c => power(c, c[0], t) + (isFace(c) ? 0 : 0);
    const cards = hand.slice().sort((a, b) => {
      const ta = effSuit(a, t) === t || a === MIGHTY ? 1 : 0, tb = effSuit(b, t) === t || b === MIGHTY ? 1 : 0;
      return ta - tb || keep(a) - keep(b);
    }).slice(0, g.widow.length);
    return { type: 'discard', cards };
  }
  if (g.phase === 'play') {
    if (g.turn !== pid) return null;
    const t = g.trump;
    const can = legal(g, pid);
    // 味方の見当: ナポレオンと副官は組。連合軍からは、ナポレオンとわかった副官以外が味方
    const isNapSide = p => p === g.napoleon || (p === g.adjutant && (g.revealed || pid === g.adjutant || pid === g.napoleon));
    const meNap = pid === g.napoleon || pid === g.adjutant;
    const friend = p => p === pid || (meNap ? isNapSide(p) && (pid === g.napoleon ? g.revealed && p === g.adjutant : p === g.napoleon) : !isNapSide(p));
    const byPower = (a, b, led) => power(a, led, t) - power(b, led, t);
    if (!g.trick.length) {
      // 先に出す: 強い切り札がそろっていれば切り札から、なければ切り札以外のいちばん強い札
      const strong = can.filter(c => power(c, c[0], t) >= 800 || (effSuit(c, t) === t && Number(c.slice(1)) >= 13));
      if (meNap && strong.length) return { type: 'play', card: strong.sort((a, b) => byPower(b, a, effSuit(b, t)))[0] };
      const aces = can.filter(c => effSuit(c, t) !== t && Number(c.slice(1)) === 14 && c !== MIGHTY);
      if (aces.length) return { type: 'play', card: aces[0] };
      const plain = can.filter(c => effSuit(c, t) !== t && c !== MIGHTY);
      const pool = plain.length ? plain : can;
      return { type: 'play', card: pool.slice().sort((a, b) => Number(a.slice(1)) - Number(b.slice(1)))[0] };
    }
    const led = effSuit(g.trick[0].card, t);
    const cur = trickWinner(g.trick, t);
    const last = g.trick.length === g.players.length - 1;
    const facesIn = g.trick.filter(x => isFace(x.card)).length;
    const winsWith = c => trickWinner([...g.trick, { by: pid, card: c }], t) === pid;
    const low = list => list.slice().sort((a, b) => byPower(a, b, led) || Number(a.slice(1)) - Number(b.slice(1)))[0];
    if (friend(cur) && cur !== pid) {
      const curCard = g.trick.find(x => x.by === cur).card;
      const safe = last || power(curCard, led, t) >= 500;
      const faces = can.filter(c => isFace(c) && !winsWith(c));
      if (safe && faces.length) return { type: 'play', card: low(faces) };
      const nonFace = can.filter(c => !isFace(c));
      return { type: 'play', card: low(nonFace.length ? nonFace : can) };
    }
    const winners = can.filter(winsWith);
    if (winners.length && (facesIn > 0 || winners.some(isFace) || meNap)) {
      const w = low(winners);
      if (last || power(w, led, t) >= 500 || Number(w.slice(1)) >= 13) return { type: 'play', card: w };
    }
    const dump = can.filter(c => !isFace(c));
    return { type: 'play', card: low(dump.length ? dump : can) };
  }
  return null;
}
