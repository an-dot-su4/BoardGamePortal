// ゴーフィッシュ（昔からあるトランプ遊び。ほかの人に「〇を持ってる？」とたずねて、同じ数字4枚（ブック）を集める）
//
// 採用ルール:
//   - 52枚。2〜3人は7枚ずつ、4〜6人は5枚ずつ配り、残りは「うみ」（山札）
//   - 手番では、ほかの人を1人と、自分が1枚以上持っている数字を1つ選んでたずねる
//     持っていれば、その数字を全部もらえて、もう一度たずねられる
//     持っていなければ「ゴーフィッシュ！」。うみから1枚引く。引いたのがたずねた数字なら見せて、もう一度たずねられる。ちがえば手番終わり
//   - 同じ数字が4枚そろったら、すぐにブックとして出す
//   - 手札がなくなったら、自分の番にうみから1枚引く（うみもなければその人はおしまい）
//   - 13のブックが全部できたら終わり。ブックがいちばん多い人の勝ち
import { GameError, shuffle } from '../../js/util.js';

export const SUITS = ['S', 'H', 'D', 'C'];
export const SUIT_MARK = { S: '♠', H: '♥', D: '♦', C: '♣' };
export const RANK_LABEL = { 1: 'A', 2: '2', 3: '3', 4: '4', 5: '5', 6: '6', 7: '7', 8: '8', 9: '9', 10: '10', 11: 'J', 12: 'Q', 13: 'K' };
export const cardLabel = c => SUIT_MARK[c.s] + RANK_LABEL[c.r];
const sortCards = cs => cs.slice().sort((a, b) => a.r - b.r || SUITS.indexOf(a.s) - SUITS.indexOf(b.s));

const name = (g, p) => g.names[p];
const log = (g, text) => {
  g.log.push(text);
  if (g.log.length > 40) g.log.splice(0, g.log.length - 40);
};

export function setup(players, rng = Math.random) {
  if (players.length < 2 || players.length > 6) throw new GameError('ゴーフィッシュは2〜6人で遊びます');
  const ids = players.map(p => p.id);
  const g = {
    players: ids,
    names: Object.fromEntries(players.map(p => [p.id, p.name])),
    bots: players.filter(p => p.bot).map(p => p.id),
    wins: Object.fromEntries(ids.map(p => [p, 0])),
    first: Math.floor(rng() * ids.length),
    games: 0,
    log: [],
    seq: 0,
  };
  startGame(g, rng);
  return g;
}

function startGame(g, rng) {
  g.games++;
  const deck = [];
  for (const s of SUITS) for (let r = 1; r <= 13; r++) deck.push({ id: s + r, s, r });
  const d = shuffle(deck, rng);
  const n = g.players.length <= 3 ? 7 : 5;
  g.hands = Object.fromEntries(g.players.map(p => [p, sortCards(d.splice(0, n))]));
  g.pool = d;
  g.books = Object.fromEntries(g.players.map(p => [p, []]));
  // みんなに知られている「この人はこの数字を持っている」（たずねた・もらった数字）
  g.known = Object.fromEntries(g.players.map(p => [p, []]));
  g.first = (g.first + 1) % g.players.length;
  g.turn = g.players[g.first];
  g.phase = 'play';
  g.last = null;
  g.winners = null;
  for (const p of g.players) collectBooks(g, p);
  log(g, `第${g.games}戦。${name(g, g.turn)} さんから`);
  ensureCanAct(g);
}

function collectBooks(g, p) {
  const cnt = {};
  for (const c of g.hands[p]) cnt[c.r] = (cnt[c.r] ?? 0) + 1;
  for (const [r, n] of Object.entries(cnt)) {
    if (n < 4) continue;
    const rank = Number(r);
    g.hands[p] = g.hands[p].filter(c => c.r !== rank);
    g.books[p].push(rank);
    g.known[p] = g.known[p].filter(x => x !== rank);
    log(g, `📚 ${name(g, p)} さんが「${RANK_LABEL[rank]}」のブック！`);
  }
}

const totalBooks = g => g.players.reduce((s, p) => s + g.books[p].length, 0);

function finish(g) {
  const top = Math.max(...g.players.map(p => g.books[p].length));
  g.winners = g.players.filter(p => g.books[p].length === top);
  for (const p of g.winners) g.wins[p]++;
  g.phase = 'end';
  g.turn = null;
  log(g, `🏆 ${g.winners.map(p => name(g, p)).join('・')} さんの勝ち！（ブック${top}つ）`);
}

// 手番の人が動けるようにする（手札が空なら1枚引く／引けなければ次の人へ）。だれも動けなければ終わり
function ensureCanAct(g) {
  for (let k = 0; k <= g.players.length; k++) {
    if (totalBooks(g) >= 13) return finish(g);
    const p = g.turn;
    if (g.hands[p].length) return;
    if (g.pool.length) {
      g.hands[p] = sortCards([...g.hands[p], g.pool.pop()]);
      collectBooks(g, p);
      if (g.hands[p].length) return;
      continue;
    }
    g.turn = g.players[(g.players.indexOf(p) + 1) % g.players.length];
  }
  finish(g);
}

function passTurn(g) {
  g.turn = g.players[(g.players.indexOf(g.turn) + 1) % g.players.length];
  ensureCanAct(g);
}

export function act(g, pid, action, rng = Math.random) {
  if (!g.players.includes(pid)) throw new GameError('観戦中は操作できません');
  const type = action?.type;
  if (type === 'restart') {
    if (g.phase !== 'end') throw new GameError('まだゲームの途中です');
    startGame(g, rng);
    g.seq++;
    return;
  }
  if (type !== 'ask') throw new GameError('不明な操作です');
  if (g.phase !== 'play') throw new GameError('もう終わっています');
  if (g.turn !== pid) throw new GameError('あなたの番ではありません');
  const { target, rank } = action;
  if (target === pid || !g.players.includes(target)) throw new GameError('たずねる相手を選んでください');
  if (!Number.isInteger(rank) || !g.hands[pid].some(c => c.r === rank)) throw new GameError('自分が持っている数字だけたずねられます');
  g.seq++;
  if (!g.known[pid].includes(rank)) g.known[pid].push(rank);
  const got = g.hands[target].filter(c => c.r === rank);
  if (got.length) {
    g.hands[target] = g.hands[target].filter(c => c.r !== rank);
    g.known[target] = g.known[target].filter(x => x !== rank);
    g.hands[pid] = sortCards([...g.hands[pid], ...got]);
    g.last = { by: pid, target, rank, got: got.length };
    log(g, `${name(g, pid)}「${name(g, target)} さん、${RANK_LABEL[rank]} ある？」→ ${got.length}枚もらった`);
    collectBooks(g, pid);
    ensureCanAct(g);
    return;
  }
  // ゴーフィッシュ
  let drew = null;
  if (g.pool.length) {
    drew = g.pool.pop();
    g.hands[pid] = sortCards([...g.hands[pid], drew]);
  }
  const lucky = drew && drew.r === rank;
  g.last = { by: pid, target, rank, got: 0, fished: !!drew, lucky };
  log(g, `${name(g, pid)}「${name(g, target)} さん、${RANK_LABEL[rank]} ある？」→ 🐟 ゴーフィッシュ！${lucky ? `（引いたのが ${RANK_LABEL[rank]}！ もう一度）` : ''}`);
  collectBooks(g, pid);
  if (lucky) { ensureCanAct(g); return; }
  passTurn(g);
}

export function view(g, pid) {
  const seated = g.players.includes(pid);
  const last = g.last ? { ...g.last } : null;
  return {
    phase: g.phase,
    seq: g.seq,
    me: seated ? pid : null,
    games: g.games,
    hand: seated ? g.hands[pid] : [],
    // 自分が引いた札は自分にだけ（ほかの人には、たずねた数字が当たったかどうかだけ）
    poolCount: g.pool.length,
    turn: g.turn,
    last,
    winners: g.winners,
    log: g.log.slice(-12),
    players: g.players.map(p => ({ id: p, name: g.names[p], bot: g.bots.includes(p), count: g.hands[p].length, books: g.books[p], known: g.known[p], wins: g.wins[p] })),
  };
}

// ---- CPU ----
// みんなに知られている「だれが何を持っているか」を使ってたずねる。わからなければ、自分の多い数字を手札の多い人へ
export function bot(g, pid, rng = Math.random) {
  if (g.phase !== 'play' || g.turn !== pid) return null;
  const mine = {};
  for (const c of g.hands[pid]) mine[c.r] = (mine[c.r] ?? 0) + 1;
  const others = g.players.filter(p => p !== pid && g.hands[p].length);
  if (!others.length) {
    const any = g.players.find(p => p !== pid);
    return { type: 'ask', target: any, rank: Number(Object.keys(mine)[0]) };
  }
  // 知っている情報で当たる見こみがあるもの（自分の枚数が多い数字を優先）
  const sure = [];
  for (const q of others) for (const r of g.known[q]) if (mine[r]) sure.push({ q, r, n: mine[r] });
  if (sure.length) {
    sure.sort((a, b) => b.n - a.n || rng() - 0.5);
    return { type: 'ask', target: sure[0].q, rank: sure[0].r };
  }
  const ranks = Object.keys(mine).map(Number).sort((a, b) => mine[b] - mine[a] || rng() - 0.5);
  const target = others.slice().sort((a, b) => g.hands[b].length - g.hands[a].length || rng() - 0.5)[0];
  return { type: 'ask', target, rank: ranks[0] };
}
