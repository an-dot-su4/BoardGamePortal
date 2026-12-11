// リバーシ（2〜4人。はさんだ石を自分の色に変える陣取り）
//
// 採用ルール:
//   - 盤は 2人 8×8、3人 9×9、4人 10×10。まんなかに全員の石を交ぜて置いて始める
//   - 手番では、自分の石とのあいだにほかの人の石（だれの色でも）を一直線（縦・横・斜め）にはさめるマスに1つ置く。はさんだ石は全部自分の色になる
//   - 置けるマスがなければパス（自動）。だれも置けなくなったら終わり。石がいちばん多い人の勝ち
import { GameError } from '../../js/util.js';

export const sizeFor = n => (n === 2 ? 8 : n === 3 ? 9 : 10);
const DIRS = [[-1, -1], [-1, 0], [-1, 1], [0, -1], [0, 1], [1, -1], [1, 0], [1, 1]];
// まんなかの並べ方（人の番号）
const START = {
  2: [[1, 0], [0, 1]],
  3: [[0, 1, 2], [2, 0, 1], [1, 2, 0]],
  4: [[0, 1, 2, 3], [2, 3, 0, 1], [1, 0, 3, 2], [3, 2, 1, 0]],
};

const name = (g, p) => g.names[p];
const log = (g, text) => {
  g.log.push(text);
  if (g.log.length > 40) g.log.splice(0, g.log.length - 40);
};

export function setup(players, rng = Math.random) {
  if (players.length < 2 || players.length > 4) throw new GameError('リバーシは2〜4人で遊びます');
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
  startGame(g);
  return g;
}

function startGame(g) {
  g.games++;
  const n = sizeFor(g.players.length);
  g.size = n;
  g.board = Array(n * n).fill(-1);
  const pat = START[g.players.length];
  const k = pat.length;
  const off = Math.floor((n - k) / 2);
  pat.forEach((row, r) => row.forEach((who, c) => { g.board[(off + r) * n + off + c] = who; }));
  g.first = (g.first + 1) % g.players.length;
  g.turn = g.players[g.first];
  g.phase = 'play';
  g.winners = null;
  g.last = null;
  g.passes = [];
  log(g, `第${g.games}局。${name(g, g.turn)} さんから`);
}

// マス i に置いたときに返る石
export function flipsAt(board, n, i, me) {
  if (board[i] !== -1) return [];
  const r0 = Math.floor(i / n), c0 = i % n;
  const out = [];
  for (const [dr, dc] of DIRS) {
    const line = [];
    let r = r0 + dr, c = c0 + dc;
    while (r >= 0 && c >= 0 && r < n && c < n) {
      const v = board[r * n + c];
      if (v === -1) break;
      if (v === me) { if (line.length) out.push(...line); break; }
      line.push(r * n + c);
      r += dr; c += dc;
    }
  }
  return out;
}

export function moves(g, p) {
  const me = g.players.indexOf(p);
  const out = [];
  for (let i = 0; i < g.board.length; i++) if (g.board[i] === -1 && flipsAt(g.board, g.size, i, me).length) out.push(i);
  return out;
}

export const counts = g => g.players.map((_, i) => g.board.filter(v => v === i).length);

// 次に置ける人へ。だれも置けなければ終わり
function advance(g, from) {
  g.passes = [];
  const i = g.players.indexOf(from);
  for (let k = 1; k <= g.players.length; k++) {
    const q = g.players[(i + k) % g.players.length];
    if (moves(g, q).length) { g.turn = q; return; }
    g.passes.push(q);
  }
  const cnt = counts(g);
  const top = Math.max(...cnt);
  g.winners = g.players.filter((_, j) => cnt[j] === top);
  for (const p of g.winners) g.wins[p]++;
  g.phase = 'end';
  g.turn = null;
  g.passes = [];
  log(g, `🏆 ${g.winners.map(p => name(g, p)).join('・')} さんの勝ち！（${top}個）`);
}

export function act(g, pid, action, rng = Math.random) {
  if (!g.players.includes(pid)) throw new GameError('観戦中は置けません');
  const type = action?.type;
  if (type === 'restart') {
    if (g.phase !== 'end') throw new GameError('まだゲームの途中です');
    startGame(g);
    g.seq++;
    return;
  }
  if (type !== 'place') throw new GameError('不明な操作です');
  if (g.phase !== 'play') throw new GameError('もう終わっています');
  if (g.turn !== pid) throw new GameError('あなたの番ではありません');
  const i = action.cell;
  if (!Number.isInteger(i) || i < 0 || i >= g.board.length) throw new GameError('マスを選んでください');
  const me = g.players.indexOf(pid);
  const flips = flipsAt(g.board, g.size, i, me);
  if (!flips.length) throw new GameError('そこには置けません（ほかの人の石をはさめるマスに置きます）');
  g.board[i] = me;
  for (const j of flips) g.board[j] = me;
  g.last = { by: pid, cell: i, flips };
  g.seq++;
  advance(g, pid);
  if (g.passes.length && g.phase === 'play') log(g, `${g.passes.map(p => name(g, p)).join('・')} さんは置けないのでパス`);
}

export function view(g, pid) {
  return {
    phase: g.phase,
    seq: g.seq,
    me: g.players.includes(pid) ? pid : null,
    games: g.games,
    size: g.size,
    board: g.board,
    turn: g.turn,
    moves: g.phase === 'play' ? moves(g, g.turn) : [],
    last: g.last,
    passes: g.passes,
    winners: g.winners,
    log: g.log.slice(-10),
    players: g.players.map((p, i) => ({ id: p, name: g.names[p], bot: g.bots.includes(p), index: i, count: counts(g)[i], wins: g.wins[p] })),
  };
}

// ---- CPU ----
// すみは大切、すみのとなりは危ない。返す数は少しだけ見る
function weight(n, i) {
  const r = Math.floor(i / n), c = i % n;
  const edgeR = r === 0 || r === n - 1, edgeC = c === 0 || c === n - 1;
  if (edgeR && edgeC) return 100;
  const nearR = r <= 1 || r >= n - 2, nearC = c <= 1 || c >= n - 2;
  if (nearR && nearC) return -30;
  if (edgeR || edgeC) return 12;
  if (nearR || nearC) return -4;
  return 1;
}

export function bot(g, pid, rng = Math.random) {
  if (g.phase !== 'play' || g.turn !== pid) return null;
  const me = g.players.indexOf(pid);
  let best = null, top = -Infinity;
  for (const i of moves(g, pid)) {
    const s = weight(g.size, i) + flipsAt(g.board, g.size, i, me).length * 1.5 + rng();
    if (s > top) { top = s; best = i; }
  }
  return { type: 'place', cell: best };
}
