// さいころマス目（ロール＆ライト。全員が同じサイコロの目を、自分の 5×5 のマスに書きこむ）
//
// 採用ルール:
//   - 毎回サイコロを2個振り、その合計（2〜12）を全員が自分のマスのどこか空いた所に1つ書く（全員同時。書いたら動かせない）
//   - 25回でマスが全部うまったら終わり。横5列・縦5列のそれぞれで、5つの数の組み合わせに役がつく
//       ペア1点・ツーペア3点・スリーカード4点・ストレート（5つ連続）8点・フルハウス8点・フォーカード10点・ファイブカード15点
//   - 10列の合計点がいちばん多い人の勝ち
import { GameError } from '../../js/util.js';

export const SIZE = 5;
export const CELLS = SIZE * SIZE;
export const HANDS = [
  { id: 'five', name: 'ファイブカード', pts: 15 },
  { id: 'four', name: 'フォーカード', pts: 10 },
  { id: 'full', name: 'フルハウス', pts: 8 },
  { id: 'straight', name: 'ストレート', pts: 8 },
  { id: 'three', name: 'スリーカード', pts: 4 },
  { id: 'twopair', name: 'ツーペア', pts: 3 },
  { id: 'pair', name: 'ペア', pts: 1 },
];
const PTS = Object.fromEntries(HANDS.map(x => [x.id, x.pts]));

export const LINES = [
  ...Array.from({ length: SIZE }, (_, r) => Array.from({ length: SIZE }, (_, c) => r * SIZE + c)),
  ...Array.from({ length: SIZE }, (_, c) => Array.from({ length: SIZE }, (_, r) => r * SIZE + c)),
];

// 5つの数の役（そろっていなければ、今ある数でついている役）
export function handOf(nums) {
  const vals = nums.filter(Boolean);
  if (!vals.length) return null;
  const cnt = {};
  for (const v of vals) cnt[v] = (cnt[v] ?? 0) + 1;
  const groups = Object.values(cnt).sort((a, b) => b - a);
  if (groups[0] === 5) return 'five';
  if (groups[0] === 4) return 'four';
  if (groups[0] === 3 && groups[1] === 2) return 'full';
  if (vals.length === 5 && groups[0] === 1 && Math.max(...vals) - Math.min(...vals) === 4) return 'straight';
  if (groups[0] === 3) return 'three';
  if (groups[0] === 2 && groups[1] === 2) return 'twopair';
  if (groups[0] === 2) return 'pair';
  return null;
}
export const handPts = id => (id ? PTS[id] : 0);

export function scoreGrid(grid) {
  const lines = LINES.map(line => {
    const h = handOf(line.map(i => grid[i]));
    return { hand: h, pts: handPts(h) };
  });
  return { lines, total: lines.reduce((s, l) => s + l.pts, 0) };
}

const name = (g, p) => g.names[p];
const log = (g, text) => {
  g.log.push(text);
  if (g.log.length > 40) g.log.splice(0, g.log.length - 40);
};

export function setup(players, rng = Math.random) {
  if (players.length < 1 || players.length > 8) throw new GameError('さいころマス目は1〜8人で遊びます');
  const ids = players.map(p => p.id);
  const g = {
    players: ids,
    names: Object.fromEntries(players.map(p => [p.id, p.name])),
    bots: players.filter(p => p.bot).map(p => p.id),
    wins: Object.fromEntries(ids.map(p => [p, 0])),
    games: 0,
    log: [],
    seq: 0,
  };
  startGame(g, rng);
  return g;
}

function startGame(g, rng) {
  g.games++;
  g.grids = Object.fromEntries(g.players.map(p => [p, Array(CELLS).fill(0)]));
  g.rollNo = 0;
  g.phase = 'place';
  g.winners = null;
  g.last = {};
  roll(g, rng);
}

function roll(g, rng) {
  g.rollNo++;
  g.dice = [1 + Math.floor(rng() * 6), 1 + Math.floor(rng() * 6)];
  g.placed = {};
}

export function act(g, pid, action, rng = Math.random) {
  if (!g.players.includes(pid)) throw new GameError('観戦中は書きこめません');
  const type = action?.type;
  if (type === 'restart') {
    if (g.phase !== 'end') throw new GameError('まだゲームの途中です');
    startGame(g, rng);
    g.seq++;
    return;
  }
  if (type !== 'place') throw new GameError('不明な操作です');
  if (g.phase !== 'place') throw new GameError('今は書きこめません');
  if (g.placed[pid] !== undefined) throw new GameError('この目はもう書きこみました');
  const cell = action.cell;
  if (!Number.isInteger(cell) || cell < 0 || cell >= CELLS) throw new GameError('マスを選んでください');
  if (g.grids[pid][cell]) throw new GameError('そのマスにはもう書いてあります');
  g.grids[pid][cell] = g.dice[0] + g.dice[1];
  g.placed[pid] = cell;
  g.seq++;
  if (!g.players.every(p => g.placed[p] !== undefined)) return;
  g.last = { ...g.placed };
  if (g.rollNo >= CELLS) {
    g.phase = 'end';
    const totals = Object.fromEntries(g.players.map(p => [p, scoreGrid(g.grids[p]).total]));
    const top = Math.max(...Object.values(totals));
    g.winners = g.players.filter(p => totals[p] === top);
    for (const p of g.winners) g.wins[p]++;
    log(g, `🏆 ${g.winners.map(p => name(g, p)).join('・')} さんの勝ち！（${top}点）`);
    return;
  }
  roll(g, rng);
}

export function view(g, pid) {
  return {
    phase: g.phase,
    seq: g.seq,
    me: g.players.includes(pid) ? pid : null,
    games: g.games,
    rollNo: g.rollNo,
    dice: g.dice,
    myPlaced: g.players.includes(pid) ? g.placed[pid] ?? null : null,
    last: g.last,
    winners: g.winners,
    log: g.log.slice(-8),
    players: g.players.map(p => ({
      id: p, name: g.names[p], bot: g.bots.includes(p), wins: g.wins[p],
      grid: g.grids[p], placed: g.placed[p] !== undefined, score: scoreGrid(g.grids[p]).total,
    })),
  };
}

// ---- CPU ----
// 同じ数が集まる列・連続しそうな列を育てる。置いたときの列の「伸びしろ」がいちばん大きいマスへ
function linePotential(nums) {
  const vals = nums.filter(Boolean);
  const empty = nums.length - vals.length;
  let s = handPts(handOf(nums)) * 2;
  const cnt = {};
  for (const v of vals) cnt[v] = (cnt[v] ?? 0) + 1;
  const kinds = Object.keys(cnt).length;
  // 同じ数がまとまっているほど良い（種類が多すぎると役になりにくい）
  if (kinds > 2) s -= (kinds - 2) * 1.2;
  // ストレートの見こみ: 全部ちがう数で、幅が4以内
  if (vals.length && kinds === vals.length && Math.max(...vals) - Math.min(...vals) <= 4) s += vals.length * 0.9;
  return s + empty * 0.1;
}

export function bot(g, pid, rng = Math.random) {
  if (g.phase !== 'place' || g.placed[pid] !== undefined) return null;
  const grid = g.grids[pid];
  const v = g.dice[0] + g.dice[1];
  let best = [], top = -Infinity;
  for (let i = 0; i < CELLS; i++) {
    if (grid[i]) continue;
    let s = 0;
    for (const line of LINES) {
      if (!line.includes(i)) continue;
      const before = line.map(j => grid[j]);
      const after = line.map(j => (j === i ? v : grid[j]));
      s += linePotential(after) - linePotential(before);
    }
    s += rng() * 0.05;
    if (s > top) { top = s; best = [i]; } else if (s === top) best.push(i);
  }
  return { type: 'place', cell: best[0] };
}
