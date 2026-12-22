// スピード（昔からある2人用のトランプ遊び。順番はなく、場の札と数字が1つちがう札をどんどん出す早さくらべ）
//
// 採用ルール:
//   - 1人は赤（♥♦）、もう1人は黒（♠♣）の26枚ずつを山にする。山から4枚を自分の前に表向きに並べる（手元の札）
//   - 2人とも「せーの」を押したら、それぞれ山の1枚を真ん中の2つの台にめくって始める
//   - 順番はない。手元の札のうち、どちらかの台の札と数字が1つちがう札（Kの次はA、Aの前はK）を、早い者勝ちで台に出せる
//     出したところには山から1枚補われる
//   - 2人とも出せる札がなくなったら「めくる」。それぞれ山（なければ手元）の1枚を台に出してまた始める
//   - 山と手元の札を先に全部出しきった人の勝ち
import { GameError, shuffle } from '../../js/util.js';

export const SUIT_MARK = { S: '♠', H: '♥', D: '♦', C: '♣' };
export const RANK_LABEL = { 1: 'A', 2: '2', 3: '3', 4: '4', 5: '5', 6: '6', 7: '7', 8: '8', 9: '9', 10: '10', 11: 'J', 12: 'Q', 13: 'K' };
export const SPEEDS = { slow: 'ゆっくり', normal: 'ふつう', fast: 'はやい' };
const TICKS = { slow: 5, normal: 3, fast: 2 }; // CPU が1枚出すまでの待ち（約0.7秒ずつ）
export const FIELD = 4;

export function normalizeOptions(o) {
  return { cpu: o?.cpu in SPEEDS ? o.cpu : 'normal' };
}

export const rankOf = id => Number(id.slice(1));
export const cardLabel = id => SUIT_MARK[id[0]] + RANK_LABEL[rankOf(id)];
export const fits = (card, top) => {
  if (!top) return false;
  const d = Math.abs(rankOf(card) - rankOf(top));
  return d === 1 || d === 12;
};

const name = (g, p) => g.names[p];
const log = (g, text) => {
  g.log.push(text);
  if (g.log.length > 20) g.log.splice(0, g.log.length - 20);
};

export function setup(players, rng = Math.random, options) {
  if (players.length !== 2) throw new GameError('スピードは2人で遊びます');
  const ids = players.map(p => p.id);
  const g = {
    players: ids,
    names: Object.fromEntries(players.map(p => [p.id, p.name])),
    bots: players.filter(p => p.bot).map(p => p.id),
    options: normalizeOptions(options),
    wins: Object.fromEntries(ids.map(p => [p, 0])),
    games: 0,
    log: [],
  };
  startGame(g, rng);
  return g;
}

function startGame(g, rng) {
  g.games++;
  // 1局ごとに赤と黒を入れかえる
  const colors = g.games % 2 ? [['H', 'D'], ['S', 'C']] : [['S', 'C'], ['H', 'D']];
  g.deck = {};
  g.field = {};
  g.players.forEach((p, k) => {
    const cards = colors[k].flatMap(s => Array.from({ length: 13 }, (_, r) => s + (r + 1)));
    g.deck[p] = shuffle(cards, rng);
    g.field[p] = g.deck[p].splice(0, FIELD);
  });
  g.piles = [[], []];
  g.ready = Object.fromEntries(g.players.map(p => [p, false]));
  g.phase = 'ready';
  g.winner = null;
  g.ticks = 0;
  g.played = Object.fromEntries(g.players.map(p => [p, 0]));
  g.last = null;
  g.flips = 0;
  g.botTurn = 0;
  log(g, `第${g.games}局: 「せーの」を2人とも押したら始まります`);
}

const top = (g, k) => g.piles[k][g.piles[k].length - 1] ?? null;
const left = (g, p) => g.deck[p].length + g.field[p].filter(Boolean).length;

export function canPlay(g, p) {
  return g.field[p].some(c => c && (fits(c, top(g, 0)) || fits(c, top(g, 1))));
}
export const stalled = g => g.phase === 'play' && !g.players.some(p => canPlay(g, p));

// 2人がそれぞれ1枚ずつ台にめくる（山がなければ手元の札から）
function flip(g) {
  g.players.forEach((p, k) => {
    let c = g.deck[p].shift();
    if (!c) {
      const i = g.field[p].findIndex(Boolean);
      if (i >= 0) { c = g.field[p][i]; g.field[p][i] = null; }
    }
    if (c) g.piles[k].push(c);
  });
  g.flips++;
  g.ticks = 0;
  checkWin(g);
}

function checkWin(g) {
  const done = g.players.filter(p => left(g, p) === 0);
  if (!done.length) return;
  g.phase = 'end';
  // 同時に出しきったら（めくりで同時にゼロ）引き分け
  g.winner = done.length === 1 ? done[0] : null;
  if (g.winner) g.wins[g.winner]++;
  log(g, g.winner ? `🏆 ${name(g, g.winner)} さんが出しきって勝ち！` : '同時に出しきって引き分け');
}

export function act(g, pid, action, rng = Math.random) {
  if (!g.players.includes(pid)) throw new GameError('参加者ではありません');
  const type = action?.type;
  if (type === 'restart') {
    if (g.phase !== 'end') throw new GameError('まだ勝負の途中です');
    startGame(g, rng);
    return;
  }
  if (type === 'ready') {
    if (g.phase !== 'ready') throw new GameError('もう始まっています');
    g.ready[pid] = true;
    if (g.players.every(p => g.ready[p])) {
      g.phase = 'play';
      flip(g);
      g.flips = 0;
      log(g, 'せーの！');
    }
    return;
  }
  if (g.phase !== 'play') throw new GameError('いまは出せません');
  if (type === 'tick') {
    if (!g.bots.includes(pid)) throw new GameError('その操作はできません');
    g.ticks++;
    return;
  }
  if (type === 'flip') {
    if (!stalled(g)) throw new GameError('まだ出せる札があります');
    flip(g);
    log(g, `🔄 ${name(g, pid)} さんの合図でめくった`);
    return;
  }
  if (type !== 'play') throw new GameError('その操作はできません');
  const { slot, pile } = action;
  if (!Number.isInteger(slot) || slot < 0 || slot >= FIELD) throw new GameError('手元の札を選んでください');
  if (pile !== 0 && pile !== 1) throw new GameError('台を選んでください');
  const card = g.field[pid][slot];
  if (!card) throw new GameError('そこには札がありません');
  if (!fits(card, top(g, pile))) throw new GameError('数字が1つちがう札しか出せません（間に合わなかったかも）');
  g.piles[pile].push(card);
  g.field[pid][slot] = g.deck[pid].shift() ?? null;
  g.played[pid]++;
  g.last = { by: pid, card, pile };
  if (g.bots.includes(pid)) { g.ticks = 0; g.botTurn++; }
  checkWin(g);
}

export function view(g, pid) {
  const me = g.players.includes(pid) ? pid : null;
  return {
    phase: g.phase,
    games: g.games,
    me,
    winner: g.winner,
    piles: [top(g, 0), top(g, 1)],
    pileCounts: g.piles.map(x => x.length),
    stalled: stalled(g),
    last: g.last ? { ...g.last } : null,
    flips: g.flips,
    log: g.log.slice(-6),
    players: g.players.map(p => ({
      id: p,
      name: g.names[p],
      bot: g.bots.includes(p),
      ready: g.ready[p],
      field: g.field[p].slice(), // 手元の札は表向き（相手にも見える）
      deck: g.deck[p].length, // 山は枚数だけ
      left: left(g, p),
      played: g.played[p],
      wins: g.wins[p],
    })),
  };
}

export function bot(g, pid, rng = Math.random) {
  if (g.phase === 'ready') return g.ready[pid] ? null : { type: 'ready' };
  if (g.phase !== 'play') return null;
  if (g.ticks < TICKS[g.options.cpu]) return { type: 'tick' };
  if (stalled(g)) return { type: 'flip' };
  const moves = [];
  g.field[pid].forEach((c, slot) => {
    if (!c) return;
    for (const pile of [0, 1]) if (fits(c, top(g, pile))) moves.push({ type: 'play', slot, pile });
  });
  if (!moves.length) return null;
  // CPU が2人のときは、出せる CPU のうち順番に1人だけが出す（席の早い CPU ばかり出さないように）
  const order = g.bots.map((_, k) => g.bots[(k + g.botTurn) % g.bots.length]).filter(b => canPlay(g, b));
  if (order[0] !== pid) return null;
  return moves[Math.floor(rng() * moves.length)];
}
