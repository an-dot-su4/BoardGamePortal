// みんなでドット絵パズル（行と列の数字のヒントから塗るマスを決めていく、昔からある絵のパズルを全員で解く協力ゲーム）
//
// 採用ルール:
//   - 盤の左に行のヒント、上に列のヒント。数字はその行（列）で続けて塗るマスの数を、並んでいる順に表す
//     （「3 1」なら、3マス続けて塗り、1マス以上あけて、1マス塗る）
//   - 順番はなく、だれでもいつでもマスを塗れる。塗ってはいけないマスを塗るとチームのライフが1減り、そのマスには✕がつく
//   - ✕のメモはだれでもつけたり外したりできる（正しいかは調べない）。✕のマスは塗れない
//   - 塗るマスを全部塗ったらクリア（絵が出る）。ライフが0になったら失敗
//   - 盤は 10×10 の絵（10枚）か、5×5 の練習用（ランダム）
import { GameError, shuffle } from '../../js/util.js';
import { PICTURES } from './pictures.js';
import { cluesOf, solvable, solveGrid } from './solver.js';

export const SIZES = { picture: '10×10 の絵', small: '5×5（練習）' };
export const LIVES = [3, 5];
export const SPEEDS = { slow: 'ゆっくり', normal: 'ふつう', fast: 'はやい' };
const TICKS = { slow: 6, normal: 4, fast: 2 }; // CPU が1マス塗るまでの待ち（約0.7秒ずつ）

export function normalizeOptions(o) {
  return {
    size: o?.size in SIZES ? o.size : 'picture',
    lives: LIVES.includes(Number(o?.lives)) ? Number(o.lives) : 3,
    cpu: o?.cpu in SPEEDS ? o.cpu : 'normal',
  };
}

const name = (g, p) => g.names[p];
const log = (g, text) => {
  g.log.push(text);
  if (g.log.length > 30) g.log.splice(0, g.log.length - 30);
};

export function setup(players, rng = Math.random, options) {
  if (players.length < 1 || players.length > 6) throw new GameError('みんなでドット絵パズルは1〜6人で遊びます');
  const ids = players.map(p => p.id);
  const g = {
    players: ids,
    names: Object.fromEntries(players.map(p => [p.id, p.name])),
    bots: players.filter(p => p.bot).map(p => p.id),
    options: normalizeOptions(options),
    order: shuffle(PICTURES.map((_, i) => i), rng),
    picNext: 0,
    puzzleNo: 0,
    cleared: 0,
    failed: 0,
    log: [],
  };
  startPuzzle(g, rng);
  return g;
}

function randomPuzzle(n, rng) {
  for (let t = 0; t < 500; t++) {
    const sol = Array.from({ length: n * n }, () => (rng() < 0.6 ? 1 : 0));
    if (sol.some(x => x) && solvable(sol, n, n)) return sol;
  }
  // 念のため（ここには来ない）: 全部塗る
  return new Array(n * n).fill(1);
}

function startPuzzle(g, rng) {
  g.puzzleNo++;
  if (g.options.size === 'small') {
    g.w = g.h = 5;
    g.solution = randomPuzzle(5, rng);
    g.title = `練習 ${g.puzzleNo}`;
  } else {
    const pic = PICTURES[g.order[g.picNext % g.order.length]];
    g.picNext++;
    g.w = g.h = 10;
    g.solution = pic.rows.join('').split('').map(c => (c === '#' ? 1 : 0));
    g.title = pic.name;
  }
  g.clues = cluesOf(g.solution, g.w, g.h);
  g.cells = new Array(g.w * g.h).fill(0); // 0=まだ 1=塗った 2=まちがい（塗らないマス）
  g.marks = new Array(g.w * g.h).fill(false);
  g.need = g.solution.filter(x => x).length;
  g.filled = 0;
  g.lives = g.options.lives;
  g.phase = 'play';
  g.contrib = Object.fromEntries(g.players.map(p => [p, 0]));
  g.misses = Object.fromEntries(g.players.map(p => [p, 0]));
  g.ticks = 0;
  g.botFills = 0;
  g.last = null;
  log(g, `第${g.puzzleNo}問（${g.w}×${g.h}）スタート`);
}

const cellOk = (g, c) => Number.isInteger(c) && c >= 0 && c < g.w * g.h;

export function act(g, pid, action, rng = Math.random) {
  if (!g.players.includes(pid)) throw new GameError('参加者ではありません');
  const type = action?.type;
  if (type === 'next') {
    if (g.phase === 'play') throw new GameError('まだ解いている途中です');
    startPuzzle(g, rng);
    return;
  }
  if (g.phase !== 'play') throw new GameError('この問題は終わりました');
  if (type === 'tick') {
    if (!g.bots.includes(pid)) throw new GameError('その操作はできません');
    g.ticks++;
    return;
  }
  const c = action?.cell;
  if (!cellOk(g, c)) throw new GameError('マスを選んでください');
  if (type === 'mark') {
    if (g.cells[c] !== 0) throw new GameError('そのマスはもう決まっています');
    g.marks[c] = !g.marks[c];
    return;
  }
  if (type !== 'fill') throw new GameError('その操作はできません');
  if (g.cells[c] !== 0) throw new GameError('そのマスはもう決まっています');
  if (g.marks[c]) throw new GameError('✕のマスは塗れません（先に✕を外してください）');
  if (g.bots.includes(pid)) { g.ticks = 0; g.botFills++; }
  if (g.solution[c]) {
    g.cells[c] = 1;
    g.filled++;
    g.contrib[pid]++;
    g.last = { cell: c, ok: true, by: pid };
    if (g.filled === g.need) {
      g.phase = 'clear';
      g.cleared++;
      log(g, `🎉 クリア！「${g.title}」の絵が出ました`);
    }
    return;
  }
  g.cells[c] = 2;
  g.lives--;
  g.misses[pid]++;
  g.last = { cell: c, ok: false, by: pid };
  log(g, `💥 ${name(g, pid)} さんが塗らないマスを塗った（ライフ ${g.lives}）`);
  if (g.lives <= 0) {
    g.phase = 'over';
    g.failed++;
    log(g, '😵 ライフがなくなりました');
  }
}

export function view(g, pid) {
  const done = g.phase !== 'play';
  return {
    phase: g.phase,
    me: g.players.includes(pid) ? pid : null,
    puzzleNo: g.puzzleNo,
    w: g.w,
    h: g.h,
    clues: { rows: g.clues.rows.map(r => r.slice()), cols: g.clues.cols.map(c => c.slice()) },
    cells: g.cells.slice(),
    marks: g.marks.slice(),
    lives: g.lives,
    maxLives: g.options.lives,
    need: g.need,
    filled: g.filled,
    title: done ? g.title : null,
    solution: done ? g.solution.slice() : null,
    last: g.last ? { ...g.last } : null,
    cleared: g.cleared,
    failed: g.failed,
    log: g.log.slice(-8),
    players: g.players.map(p => ({ id: p, name: g.names[p], bot: g.bots.includes(p), contrib: g.contrib[p], misses: g.misses[p] })),
  };
}

// 見えている情報（塗ったマスと、まちがいで✕になったマス）からヒントで確定する塗るマス
export function deducible(g) {
  const known = g.cells.map(x => (x === 1 ? 1 : x === 2 ? 0 : -1));
  const res = solveGrid(g.clues.rows, g.clues.cols, known);
  if (!res) return [];
  return res.map((x, i) => (x === 1 && g.cells[i] === 0 ? i : -1)).filter(i => i >= 0);
}

export function bot(g, pid, rng = Math.random) {
  if (g.phase !== 'play') return null;
  if (g.ticks < TICKS[g.options.cpu]) return { type: 'tick' };
  // 塗る役は CPU で順番に
  if (g.bots[g.botFills % g.bots.length] !== pid) return null;
  const list = deducible(g).filter(i => !g.marks[i]);
  if (!list.length) return null;
  return { type: 'fill', cell: list[Math.floor(rng() * list.length)] };
}
