// 五目並べ（昔からある盤の遊び。交互に石を置き、縦・横・ななめに5つ並べたら勝ち）
//
// 採用ルール:
//   - 2人専用。盤は 15路（設定で 9路・13路も）。黒（先手）と白が順番に1つずつ石を置く
//   - 縦・横・ななめのどれかに自分の石を5つ以上つなげたら勝ち（禁じ手なし。6つ以上でも勝ち）
//   - 盤が埋まったら引き分け。「投了」もできる
//   - もう一回のときは、先手（黒）が次の人に回る
import { GameError } from '../../js/util.js';

export const SIZES = [9, 13, 15];
export const COLORS = [
  { id: 'black', name: '黒' },
  { id: 'white', name: '白' },
];
export const LINE = 5;
const DIRS = [[0, 1], [1, 0], [1, 1], [1, -1]];

export function normalizeOptions(o) {
  return { size: SIZES.includes(Number(o?.size)) ? Number(o.size) : 15 };
}

const name = (g, p) => g.names[p];
const log = (g, text) => {
  g.log.push(text);
  if (g.log.length > 30) g.log.splice(0, g.log.length - 30);
};
export const pointName = (i, n) => `${'ABCDEFGHJKLMNOP'[i % n]}${n - Math.floor(i / n)}`;

export function setup(players, rng = Math.random, options) {
  if (players.length !== 2) throw new GameError('五目並べは2人で遊びます');
  const ids = players.map(p => p.id);
  const g = {
    players: ids,
    names: Object.fromEntries(players.map(p => [p.id, p.name])),
    bots: players.filter(p => p.bot).map(p => p.id),
    size: normalizeOptions(options).size,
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
  const n = g.players.length;
  // 先手が黒、後手が白
  g.order = Array.from({ length: n }, (_, k) => g.players[(g.first + k) % n]);
  g.first++;
  g.color = Object.fromEntries(g.order.map((p, k) => [p, k]));
  g.board = Array(g.size * g.size).fill(-1); // -1=空, それ以外は色の番号
  g.turnIdx = 0;
  g.moves = [];
  g.phase = 'play';
  g.winner = null;
  g.line = null;
  log(g, `第${g.games}局: ${g.order.map(p => `${COLORS[g.color[p]].name}=${name(g, p)}`).join('・')}`);
}

// i に置いた石からつながる、いちばん長い並び（マスの配列）
export function lineAt(board, n, i) {
  const c = board[i];
  if (c < 0) return [];
  let best = [i];
  const r0 = Math.floor(i / n), c0 = i % n;
  for (const [dr, dc] of DIRS) {
    const cells = [i];
    for (const s of [1, -1]) {
      let r = r0 + dr * s, cc = c0 + dc * s;
      while (r >= 0 && r < n && cc >= 0 && cc < n && board[r * n + cc] === c) {
        cells.push(r * n + cc);
        r += dr * s; cc += dc * s;
      }
    }
    if (cells.length > best.length) best = cells;
  }
  return best.sort((a, b) => a - b);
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
    end(g, other, null);
    log(g, `🏳️ ${name(g, pid)} さんが投了。${name(g, other)} さんの勝ち！`);
    return;
  }
  if (type !== 'place') throw new GameError('その操作はできません');
  if (g.order[g.turnIdx] !== pid) throw new GameError('あなたの番ではありません');
  const i = action.cell;
  if (!Number.isInteger(i) || i < 0 || i >= g.board.length) throw new GameError('置く場所を選んでください');
  if (g.board[i] !== -1) throw new GameError('そこにはもう石があります');
  g.board[i] = g.color[pid];
  g.moves.push(i);
  const line = lineAt(g.board, g.size, i);
  if (line.length >= LINE) {
    end(g, pid, line);
    log(g, `🏆 ${name(g, pid)} さん（${COLORS[g.color[pid]].name}）が${line.length}つ並べて勝ち！`);
    return;
  }
  if (g.moves.length === g.board.length) {
    end(g, null, null);
    log(g, '盤が埋まって引き分け');
    return;
  }
  g.turnIdx = (g.turnIdx + 1) % g.order.length;
}

function end(g, winner, line) {
  g.phase = 'end';
  g.winner = winner;
  g.line = line;
  if (winner) g.wins[winner]++;
}

export function view(g, pid) {
  return {
    phase: g.phase,
    games: g.games,
    size: g.size,
    me: g.players.includes(pid) ? pid : null,
    turn: g.phase === 'play' ? g.order[g.turnIdx] : null,
    board: g.board.slice(),
    last: g.moves.at(-1) ?? null,
    moveCount: g.moves.length,
    winner: g.winner,
    line: g.line ? g.line.slice() : null,
    log: g.log.slice(-8),
    players: g.order.map(p => ({ id: p, name: g.names[p], bot: g.bots.includes(p), color: g.color[p], wins: g.wins[p] })),
  };
}

// ── CPU ── 空いた点ごとに「自分が置いたときの並び」と「相手に置かれたときの並び」を点数にする
function runInfo(board, n, i, c, dr, dc) {
  // i に色 c を置いたと仮定したときの、その向きの連続数と両端が空いているか
  const r0 = Math.floor(i / n), c0 = i % n;
  let count = 1, open = 0;
  for (const s of [1, -1]) {
    let r = r0 + dr * s, cc = c0 + dc * s;
    while (r >= 0 && r < n && cc >= 0 && cc < n && board[r * n + cc] === c) { count++; r += dr * s; cc += dc * s; }
    if (r >= 0 && r < n && cc >= 0 && cc < n && board[r * n + cc] === -1) open++;
  }
  return { count, open };
}

function shapeScore(count, open) {
  if (count >= 5) return 1e6;
  if (open === 0) return 0;
  if (count === 4) return open === 2 ? 5e4 : 6e3;
  if (count === 3) return open === 2 ? 4e3 : 300;
  if (count === 2) return open === 2 ? 200 : 30;
  return open === 2 ? 10 : 2;
}

export function pointValue(board, n, i, c) {
  let s = 0, strong = 0;
  for (const [dr, dc] of DIRS) {
    const { count, open } = runInfo(board, n, i, c, dr, dc);
    const v = shapeScore(count, open);
    if (v >= 4e3) strong++;
    s += v;
  }
  if (strong >= 2) s += 2e4; // 四三・三三のような二方向の狙い
  return s;
}

export function bot(g, pid, rng = Math.random) {
  if (g.phase !== 'play' || g.order[g.turnIdx] !== pid) return null;
  const n = g.size, b = g.board, me = g.color[pid];
  if (!g.moves.length) {
    const c = Math.floor(n / 2);
    return { type: 'place', cell: c * n + c };
  }
  const foe = 1 - me;
  let best = -1, bestV = -Infinity;
  for (let i = 0; i < b.length; i++) {
    if (b[i] !== -1) continue;
    // 石の近く（2マス以内）だけ考える
    const r = Math.floor(i / n), c = i % n;
    let near = false;
    for (let dr = -2; dr <= 2 && !near; dr++) for (let dc = -2; dc <= 2; dc++) {
      const rr = r + dr, cc = c + dc;
      if (rr >= 0 && rr < n && cc >= 0 && cc < n && b[rr * n + cc] !== -1) { near = true; break; }
    }
    if (!near) continue;
    const attack = pointValue(b, n, i, me);
    const defense = pointValue(b, n, i, foe); // 相手に置かれたら困る点
    const v = attack * 1.1 + defense + rng() * 5;
    if (v > bestV) { bestV = v; best = i; }
  }
  if (best < 0) best = b.indexOf(-1);
  return { type: 'place', cell: best };
}
