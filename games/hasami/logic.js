// はさみ将棋（昔からある2人用の盤の遊び。駒をたて・よこにまっすぐ動かし、相手の駒を前後からはさんで取る）
//
// 採用ルール:
//   - 9×9 の盤。先手（歩）と後手（と）が、自分の側のいちばん手前の列に9枚ずつ並べる
//   - 手番では自分の駒を1つ、たてかよこにまっすぐ何マスでも動かす（ほかの駒は飛びこえられない）
//   - 動かした駒と自分の別の駒とで、相手の駒をたてかよこにはさんだら取る（何枚並んでいても、まとめてはさめば全部取れる）
//   - すみの駒は、そのとなり2マス（たて・よこ）を自分の駒でふさぐと取れる
//   - 自分から相手の駒の間に入ったときは取られない
//   - 決めた枚数（標準5枚）を先に取った人の勝ち。動かせる駒がなくなったら負け。300手で決まらなければ、多く取った人の勝ち
import { GameError } from '../../js/util.js';

export const N = 9;
export const GOALS = [3, 5, 8];
export const MAX_PLIES = 300;
export const PIECE = ['歩', 'と'];

export function normalizeOptions(o) {
  return { goal: GOALS.includes(Number(o?.goal)) ? Number(o.goal) : 5 };
}

const name = (g, p) => g.names[p];
const log = (g, text) => {
  g.log.push(text);
  if (g.log.length > 30) g.log.splice(0, g.log.length - 30);
};
export const sq = (r, c) => `${'９８７６５４３２１'[c]}${'一二三四五六七八九'[r]}`;
const DIRS = [[1, 0], [-1, 0], [0, 1], [0, -1]];

export function setup(players, rng = Math.random, options) {
  if (players.length !== 2) throw new GameError('はさみ将棋は2人で遊びます');
  const ids = players.map(p => p.id);
  const g = {
    players: ids,
    names: Object.fromEntries(players.map(p => [p.id, p.name])),
    bots: players.filter(p => p.bot).map(p => p.id),
    goal: normalizeOptions(options).goal,
    wins: Object.fromEntries(ids.map(p => [p, 0])),
    games: 0,
    first: Math.floor(rng() * 2),
    log: [],
  };
  startGame(g);
  return g;
}

function startGame(g) {
  g.games++;
  g.order = [g.players[g.first % 2], g.players[(g.first + 1) % 2]]; // order[0] が先手（歩・下）
  g.first++;
  g.board = new Array(N * N).fill(-1);
  for (let c = 0; c < N; c++) { g.board[(N - 1) * N + c] = 0; g.board[c] = 1; }
  g.side = 0;
  g.taken = [0, 0];
  g.plies = 0;
  g.phase = 'play';
  g.winner = null;
  g.last = null;
  log(g, `第${g.games}局: 先手（歩）${name(g, g.order[0])}・後手（と）${name(g, g.order[1])}`);
}

export function movesFrom(board, i) {
  const out = [];
  const r = Math.floor(i / N), c = i % N;
  for (const [dr, dc] of DIRS) {
    let rr = r + dr, cc = c + dc;
    while (rr >= 0 && rr < N && cc >= 0 && cc < N && board[rr * N + cc] === -1) {
      out.push(rr * N + cc);
      rr += dr; cc += dc;
    }
  }
  return out;
}

export function allMoves(board, side) {
  const out = [];
  for (let i = 0; i < N * N; i++) if (board[i] === side) for (const j of movesFrom(board, i)) out.push([i, j]);
  return out;
}

// side の駒が to に動いたあとに取れる相手の駒
export function capturesAt(board, to, side) {
  const foe = 1 - side;
  const r = Math.floor(to / N), c = to % N;
  const got = [];
  for (const [dr, dc] of DIRS) {
    const line = [];
    let rr = r + dr, cc = c + dc;
    while (rr >= 0 && rr < N && cc >= 0 && cc < N && board[rr * N + cc] === foe) {
      line.push(rr * N + cc);
      rr += dr; cc += dc;
    }
    if (line.length && rr >= 0 && rr < N && cc >= 0 && cc < N && board[rr * N + cc] === side) got.push(...line);
  }
  // すみ: となり2マスを自分の駒でふさいだら取る
  for (const [cr, cc2, a, b] of [[0, 0, 1, N], [0, N - 1, N - 2, 2 * N - 1], [N - 1, 0, (N - 2) * N, (N - 1) * N + 1], [N - 1, N - 1, (N - 1) * N - 1, N * N - 2]]) {
    const corner = cr * N + cc2;
    if (board[corner] === foe && (to === a || to === b) && board[a] === side && board[b] === side && !got.includes(corner)) got.push(corner);
  }
  return got;
}

function applyMove(board, from, to, side) {
  board[to] = side;
  board[from] = -1;
  const got = capturesAt(board, to, side);
  for (const x of got) board[x] = -1;
  return got;
}

export function act(g, pid, action) {
  if (!g.players.includes(pid)) throw new GameError('参加者ではありません');
  const type = action?.type;
  if (type === 'restart') {
    if (g.phase !== 'end') throw new GameError('まだ対局中です');
    startGame(g);
    return;
  }
  if (g.phase !== 'play') throw new GameError('対局は終わりました');
  if (type === 'resign') {
    const other = g.players.find(p => p !== pid);
    end(g, other);
    log(g, `🏳️ ${name(g, pid)} さんが投了。${name(g, other)} さんの勝ち！`);
    return;
  }
  if (type !== 'move') throw new GameError('その操作はできません');
  if (g.order[g.side] !== pid) throw new GameError('あなたの番ではありません');
  const { from, to } = action;
  if (!Number.isInteger(from) || !Number.isInteger(to) || from < 0 || to < 0 || from >= N * N || to >= N * N) throw new GameError('駒と行き先を選んでください');
  if (g.board[from] !== g.side) throw new GameError('自分の駒を選んでください');
  if (!movesFrom(g.board, from).includes(to)) throw new GameError('たてかよこに、ほかの駒を飛びこえずに動かしてください');
  const got = applyMove(g.board, from, to, g.side);
  g.taken[g.side] += got.length;
  g.plies++;
  g.last = { from, to, got, side: g.side };
  if (got.length) log(g, `✂️ ${name(g, pid)}: ${sq(Math.floor(to / N), to % N)} で ${got.length}枚取った（計${g.taken[g.side]}枚）`);
  if (g.taken[g.side] >= g.goal) { end(g, pid); log(g, `🏆 ${name(g, pid)} さんが${g.goal}枚取って勝ち！`); return; }
  g.side = 1 - g.side;
  if (!allMoves(g.board, g.side).length) {
    end(g, pid);
    log(g, `🏆 ${name(g, g.order[g.side])} さんは動かせる駒がない。${name(g, pid)} さんの勝ち！`);
    return;
  }
  if (g.plies >= MAX_PLIES) {
    const w = g.taken[0] === g.taken[1] ? null : g.order[g.taken[0] > g.taken[1] ? 0 : 1];
    end(g, w);
    log(g, w ? `${MAX_PLIES}手で終わり。多く取った ${name(g, w)} さんの勝ち` : `${MAX_PLIES}手で終わり。引き分け`);
  }
}

function end(g, winner) {
  g.phase = 'end';
  g.winner = winner;
  if (winner) g.wins[winner]++;
}

export function view(g, pid) {
  const me = g.players.includes(pid) ? pid : null;
  const mySide = me ? g.order.indexOf(me) : -1;
  return {
    phase: g.phase,
    games: g.games,
    me,
    mySide,
    goal: g.goal,
    board: g.board.slice(),
    turn: g.phase === 'play' ? g.order[g.side] : null,
    side: g.side,
    taken: g.taken.slice(),
    plies: g.plies,
    last: g.last ? { ...g.last, got: g.last.got.slice() } : null,
    winner: g.winner,
    log: g.log.slice(-8),
    players: g.order.map((p, k) => ({ id: p, name: g.names[p], bot: g.bots.includes(p), side: k, wins: g.wins[p] })),
  };
}

// ── CPU: 2手先まで読む（自分が取る数 − 相手にすぐ取り返される数）──
export function bot(g, pid, rng = Math.random) {
  if (g.phase !== 'play' || g.order[g.side] !== pid) return null;
  const side = g.side;
  const moves = allMoves(g.board, side);
  let best = null, bestV = -Infinity;
  for (const [from, to] of moves) {
    const b = g.board.slice();
    const got = applyMove(b, from, to, side).length;
    if (g.taken[side] + got >= g.goal) return { type: 'move', from, to };
    let worst = 0;
    for (const [f2, t2] of allMoves(b, 1 - side)) {
      const n = capturesAt((() => { const bb = b.slice(); bb[t2] = 1 - side; bb[f2] = -1; return bb; })(), t2, 1 - side).length;
      if (n > worst) worst = n;
    }
    // 前に出るほど少しよい（相手をおさえる）
    const r = Math.floor(to / N);
    const advance = side === 0 ? (N - 1 - r) : r;
    const v = got * 10 - worst * 9 + advance * 0.05 + rng() * 0.5;
    if (v > bestV) { bestV = v; best = { type: 'move', from, to }; }
  }
  return best;
}
