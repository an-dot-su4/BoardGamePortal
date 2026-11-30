// みんなでナンプレ（協力。9×9 のマスに 1〜9 を入れる数字パズルを、全員で同じ盤を解く）
//
// 採用ルール:
//   - 横の列・縦の列・太線で囲まれた 3×3 のブロックのどれにも、1〜9 が1つずつ入るように数字を入れる
//   - 答えはただ1つになるように作った問題。だれでも、いつでも、空いたマスに数字を入れられる（順番はない）
//   - 答えと違う数字を入れると、チームのライフが1つ減る（その数字は入らない）。ライフがなくなったら失敗
//   - 全部のマスが埋まったらチームの勝ち。だれが何マス入れたかも出る
import { GameError, shuffle } from '../../js/util.js';

export const LEVELS = { easy: { label: 'やさしい', givens: 40 }, normal: { label: 'ふつう', givens: 32 }, hard: { label: 'むずかしい', givens: 26 } };
export const LIVES = [1, 3, 5];
const THINK = { single: 3, deep: 8 }; // CPU が1マス入れるまでに考える回数（ホストは約0.7秒ごとに CPU を動かす）

export function normalizeOptions(o) {
  return {
    level: o?.level in LEVELS ? o.level : 'normal',
    lives: LIVES.includes(Number(o?.lives)) ? Number(o.lives) : 3,
  };
}

// ---- パズル ----
export const ROW = i => Math.floor(i / 9);
export const COL = i => i % 9;
export const BOX = i => Math.floor(ROW(i) / 3) * 3 + Math.floor(COL(i) / 3);
// 各マスと同じ列・行・ブロックのマス
export const PEERS = Array.from({ length: 81 }, (_, i) => {
  const s = new Set();
  for (let j = 0; j < 81; j++) if (j !== i && (ROW(j) === ROW(i) || COL(j) === COL(i) || BOX(j) === BOX(i))) s.add(j);
  return [...s];
});
export const UNITS = [
  ...Array.from({ length: 9 }, (_, r) => Array.from({ length: 9 }, (_, c) => r * 9 + c)),
  ...Array.from({ length: 9 }, (_, c) => Array.from({ length: 9 }, (_, r) => r * 9 + c)),
  ...Array.from({ length: 9 }, (_, b) => Array.from({ length: 9 }, (_, k) => (Math.floor(b / 3) * 3 + Math.floor(k / 3)) * 9 + (b % 3) * 3 + (k % 3))),
];

// そのマスに入れられる数字（ビット 1〜9）
export function candidates(grid, i) {
  if (grid[i]) return 0;
  let m = 0b1111111110;
  for (const j of PEERS[i]) if (grid[j]) m &= ~(1 << grid[j]);
  return m;
}
const bits = m => { const out = []; for (let n = 1; n <= 9; n++) if (m & (1 << n)) out.push(n); return out; };

// 解の数を limit まで数える（rng があれば数字を試す順を混ぜる）。found に最初の解を入れる
export function solve(grid, limit = 2, rng = null, found = null) {
  const g = grid.slice();
  let count = 0;
  const rec = () => {
    let best = -1, bestM = 0, bestN = 10;
    for (let i = 0; i < 81; i++) {
      if (g[i]) continue;
      const m = candidates(g, i);
      const n = bits(m).length;
      if (n === 0) return;
      if (n < bestN) { best = i; bestM = m; bestN = n; if (n === 1) break; }
    }
    if (best < 0) {
      count++;
      if (found && count === 1) found.push(...g);
      return;
    }
    const opts = rng ? shuffle(bits(bestM), rng) : bits(bestM);
    for (const n of opts) {
      g[best] = n;
      rec();
      if (count >= limit) return;
    }
    g[best] = 0;
  };
  rec();
  return count;
}

export function makePuzzle(rng, givens) {
  const full = [];
  solve(Array(81).fill(0), 1, rng, full);
  const puzzle = full.slice();
  let filled = 81;
  for (const i of shuffle([...Array(81).keys()], rng)) {
    if (filled <= givens) break;
    const keep = puzzle[i];
    puzzle[i] = 0;
    if (solve(puzzle, 2) !== 1) puzzle[i] = keep;
    else filled--;
  }
  return { puzzle, solution: full };
}

// ---- 進行 ----
const name = (g, p) => g.names[p];

export function setup(players, rng = Math.random, options = {}) {
  if (players.length < 1 || players.length > 6) throw new GameError('みんなでナンプレは1〜6人で遊びます');
  const ids = players.map(p => p.id);
  const g = {
    players: ids,
    names: Object.fromEntries(players.map(p => [p.id, p.name])),
    bots: players.filter(p => p.bot).map(p => p.id),
    options: normalizeOptions(options),
    games: 0,
    clears: 0,
    seq: 0,
  };
  startGame(g, rng);
  return g;
}

function startGame(g, rng) {
  g.games++;
  const { puzzle, solution } = makePuzzle(rng, LEVELS[g.options.level].givens);
  g.given = puzzle.map(n => n > 0);
  g.grid = puzzle;
  g.solution = solution;
  g.by = Array(81).fill(null);
  g.lives = g.options.lives;
  g.filled = Object.fromEntries(g.players.map(p => [p, 0]));
  g.misses = Object.fromEntries(g.players.map(p => [p, 0]));
  g.think = Object.fromEntries(g.bots.map(p => [p, 0]));
  g.last = null;
  g.miss = null;
  g.phase = 'play';
}

export function act(g, pid, action, rng = Math.random) {
  if (!g.players.includes(pid)) throw new GameError('観戦中は入れられません');
  const type = action?.type;
  if (type === 'restart') {
    if (g.phase === 'play') throw new GameError('まだ解いている途中です');
    startGame(g, rng);
    g.seq++;
    return;
  }
  if (type === 'think') {
    // CPU だけが使う「考え中」（ホストが CPU を動かし続けるため）
    if (!g.bots.includes(pid)) throw new GameError('不明な操作です');
    if (g.phase !== 'play') throw new GameError('今は考えられません');
    g.think[pid]++;
    return;
  }
  if (type !== 'place') throw new GameError('不明な操作です');
  if (g.phase !== 'play') throw new GameError('もう終わっています');
  const { cell, n } = action;
  if (!Number.isInteger(cell) || cell < 0 || cell > 80) throw new GameError('マスを選んでください');
  if (!Number.isInteger(n) || n < 1 || n > 9) throw new GameError('1〜9 を選んでください');
  if (g.grid[cell]) throw new GameError('そのマスはもう埋まっています');
  if (g.bots.includes(pid)) g.think[pid] = 0;
  g.seq++;
  if (g.solution[cell] !== n) {
    g.lives--;
    g.misses[pid]++;
    g.miss = { cell, n, by: pid, seq: g.seq };
    if (g.lives <= 0) g.phase = 'lost';
    return;
  }
  g.grid[cell] = n;
  g.by[cell] = pid;
  g.filled[pid]++;
  g.last = { cell, n, by: pid, seq: g.seq };
  if (g.grid.every(x => x)) {
    g.phase = 'won';
    g.clears++;
  }
}

export function view(g, pid) {
  const done = g.phase !== 'play';
  return {
    phase: g.phase,
    seq: g.seq,
    me: g.players.includes(pid) ? pid : null,
    games: g.games,
    clears: g.clears,
    level: g.options.level,
    lives: g.lives,
    maxLives: g.options.lives,
    grid: g.grid,
    given: g.given,
    by: g.by,
    last: g.last,
    miss: g.miss,
    // 答えは失敗したときだけ見せる（解いている間は送らない）
    solution: g.phase === 'lost' ? g.solution : null,
    players: g.players.map(p => ({ id: p, name: g.names[p], bot: g.bots.includes(p), filled: g.filled[p], misses: g.misses[p] })),
    done,
  };
}

// ---- CPU ----
// 見えている盤だけから、確実に決まるマス（候補が1つ／その列・行・ブロックでそこにしか入らない）を探す
export function findSingle(grid) {
  for (let i = 0; i < 81; i++) {
    if (grid[i]) continue;
    const c = bits(candidates(grid, i));
    if (c.length === 1) return { cell: i, n: c[0] };
  }
  for (const unit of UNITS) for (let n = 1; n <= 9; n++) {
    if (unit.some(i => grid[i] === n)) continue;
    const spots = unit.filter(i => !grid[i] && candidates(grid, i) & (1 << n));
    if (spots.length === 1) return { cell: spots[0], n };
  }
  return null;
}

export function bot(g, pid, rng = Math.random) {
  if (g.phase !== 'play') return null;
  const single = findSingle(g.grid);
  const need = single ? THINK.single : THINK.deep;
  if (g.think[pid] < need) return { type: 'think' };
  if (single) return { type: 'place', ...single };
  // 確実なマスが見つからないときは、見えている盤から最後まで解いて1マス入れる（時間をかける）
  const sol = [];
  if (!solve(g.grid, 1, null, sol)) return { type: 'think' };
  const empty = g.grid.map((v, i) => (v ? -1 : i)).filter(i => i >= 0);
  const cell = empty[Math.floor(rng() * empty.length)];
  return { type: 'place', cell, n: sol[cell] };
}
