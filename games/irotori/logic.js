// いろどり陣取り（オリジナルの陣取り。色を1つ選ぶと、自分の陣地がその色になり、となりの同じ色のマスを取りこむ）
//
// 採用ルール:
//   - 色のついたマスの盤（標準 12×12・6色）。各自が盤の角を1つずつ持って始める
//   - 手番では色を1つ選ぶ。自分の陣地は全部その色になり、陣地につながっている同じ色のマスがすべて自分のものになる
//   - 自分のいまの色と、ほかの人の陣地のいまの色は選べない（相手の色をふさぐ駆け引きができる）
//   - 全部のマスがだれかのものになるか、だれも1マスも広げられない手番が一周続いたら終わり。マスがいちばん多い人の勝ち
import { GameError } from '../../js/util.js';

export const COLORS = [
  { id: 0, name: 'あか', css: '#e5534b' },
  { id: 1, name: 'きいろ', css: '#f2c94c' },
  { id: 2, name: 'みどり', css: '#5cb85c' },
  { id: 3, name: 'あお', css: '#4a90d9' },
  { id: 4, name: 'むらさき', css: '#9b6bd1' },
  { id: 5, name: 'だいだい', css: '#f2994a' },
];
export const SIZES = [8, 12, 16];
export const MARKS = ['🐶', '🐱', '🐰', '🐻'];

export function normalizeOptions(o) {
  return { size: SIZES.includes(Number(o?.size)) ? Number(o.size) : 12 };
}

const name = (g, p) => g.names[p];
const log = (g, text) => {
  g.log.push(text);
  if (g.log.length > 30) g.log.splice(0, g.log.length - 30);
};

export const corners = n => [0, n * n - 1, n - 1, n * (n - 1)]; // 左上・右下・右上・左下（2人なら対角）

export function setup(players, rng = Math.random, options) {
  if (players.length < 2 || players.length > 4) throw new GameError('いろどり陣取りは2〜4人で遊びます');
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
  startGame(g, rng);
  return g;
}

const neighbors = (n, i) => {
  const r = Math.floor(i / n), c = i % n, out = [];
  if (r > 0) out.push(i - n);
  if (r < n - 1) out.push(i + n);
  if (c > 0) out.push(i - 1);
  if (c < n - 1) out.push(i + 1);
  return out;
};

function startGame(g, rng) {
  g.games++;
  const n = g.size;
  for (;;) {
    g.color = Array.from({ length: n * n }, () => Math.floor(rng() * COLORS.length));
    const cs = corners(n).slice(0, g.players.length);
    // 角どうしは別の色にする
    if (new Set(cs.map(i => g.color[i])).size === cs.length) break;
  }
  g.owner = new Array(n * n).fill(-1);
  g.players.forEach((p, k) => {
    const start = corners(n)[k];
    g.owner[start] = k;
    absorb(g, k); // 最初から同じ色でつながっている分も自分のもの
  });
  g.turnIdx = g.first % g.players.length;
  g.first++;
  g.phase = 'play';
  g.idle = 0; // 続けて0マスだった手番の数
  g.last = null;
  g.winners = null;
  log(g, `第${g.games}戦: ${name(g, g.players[g.turnIdx])} さんから`);
}

export const playerColor = (g, k) => g.color[corners(g.size)[k]];

// 陣地 k を、いまの色でつながる無主のマスまで広げる。増えたマスの数を返す
function absorb(g, k) {
  const n = g.size;
  const col = playerColor(g, k);
  const stack = [];
  for (let i = 0; i < n * n; i++) if (g.owner[i] === k) stack.push(i);
  let gained = 0;
  while (stack.length) {
    const i = stack.pop();
    for (const j of neighbors(n, i)) {
      if (g.owner[j] === -1 && g.color[j] === col) {
        g.owner[j] = k;
        g.color[j] = col;
        gained++;
        stack.push(j);
      }
    }
  }
  return gained;
}

// 色 c を選んだら何マス増えるか（盤は変えない）
export function gainOf(g, k, c) {
  const n = g.size;
  const seen = new Uint8Array(n * n);
  const stack = [];
  for (let i = 0; i < n * n; i++) if (g.owner[i] === k) { stack.push(i); seen[i] = 1; }
  let gained = 0;
  while (stack.length) {
    const i = stack.pop();
    for (const j of neighbors(n, i)) {
      if (seen[j] || g.owner[j] !== -1 || g.color[j] !== c) continue;
      seen[j] = 1;
      gained++;
      stack.push(j);
    }
  }
  return gained;
}

export function blocked(g, k) {
  return new Set(g.players.map((_, j) => playerColor(g, j)));
}

export const countOf = (g, k) => g.owner.filter(o => o === k).length;

export function act(g, pid, action, rng = Math.random) {
  if (!g.players.includes(pid)) throw new GameError('参加者ではありません');
  const type = action?.type;
  if (type === 'restart') {
    if (g.phase !== 'end') throw new GameError('まだ途中です');
    startGame(g, rng);
    return;
  }
  if (g.phase !== 'play') throw new GameError('勝負は終わりました');
  if (type !== 'pick') throw new GameError('その操作はできません');
  const k = g.players.indexOf(pid);
  if (k !== g.turnIdx) throw new GameError('あなたの番ではありません');
  const c = action.color;
  if (!Number.isInteger(c) || c < 0 || c >= COLORS.length) throw new GameError('色を選んでください');
  if (blocked(g, k).has(c)) throw new GameError(c === playerColor(g, k) ? 'いまの自分の色は選べません' : 'ほかの人の陣地の色は選べません');
  for (let i = 0; i < g.owner.length; i++) if (g.owner[i] === k) g.color[i] = c;
  const gained = absorb(g, k);
  g.last = { by: pid, color: c, gained };
  log(g, `${name(g, pid)}: ${COLORS[c].name} で +${gained}`);
  g.idle = gained ? 0 : g.idle + 1;
  if (!g.owner.includes(-1) || g.idle >= g.players.length) {
    finish(g);
    return;
  }
  g.turnIdx = (g.turnIdx + 1) % g.players.length;
}

function finish(g) {
  g.phase = 'end';
  const counts = g.players.map((_, k) => countOf(g, k));
  const top = Math.max(...counts);
  g.winners = g.players.filter((_, k) => counts[k] === top);
  for (const p of g.winners) g.wins[p]++;
  log(g, `🏆 ${g.winners.map(p => name(g, p)).join('・')} さんの勝ち！（${top}マス）`);
}

export function view(g, pid) {
  const me = g.players.includes(pid) ? pid : null;
  const k = me ? g.players.indexOf(me) : -1;
  const myTurn = me && g.phase === 'play' && k === g.turnIdx;
  return {
    phase: g.phase,
    games: g.games,
    size: g.size,
    me,
    turn: g.phase === 'play' ? g.players[g.turnIdx] : null,
    color: g.color.slice(),
    owner: g.owner.slice(),
    last: g.last ? { ...g.last } : null,
    winners: g.winners,
    blocked: myTurn ? [...blocked(g, k)] : [],
    gains: myTurn ? COLORS.map(c => gainOf(g, k, c.id)) : null,
    log: g.log.slice(-8),
    players: g.players.map((p, j) => ({
      id: p, name: g.names[p], bot: g.bots.includes(p), mark: MARKS[j], color: playerColor(g, j), cells: countOf(g, j), wins: g.wins[p], home: corners(g.size)[j],
    })),
  };
}

export function bot(g, pid, rng = Math.random) {
  const k = g.players.indexOf(pid);
  if (g.phase !== 'play' || k !== g.turnIdx) return null;
  const bl = blocked(g, k);
  const others = g.players.map((_, j) => j).filter(j => j !== k);
  let best = null, bestV = -Infinity;
  for (const c of COLORS.map(x => x.id)) {
    if (bl.has(c)) continue;
    const gain = gainOf(g, k, c);
    // その色を相手が次に取りたがっているなら、先に取ると相手をふさげる
    const deny = Math.max(0, ...others.map(j => gainOf(g, j, c)));
    // 次の一手の伸びしろ（取ったあとに広がる先）をざっくり見る
    let next = 0;
    if (gain) {
      const sim = { size: g.size, owner: g.owner.slice(), color: g.color.slice(), players: g.players };
      for (let i = 0; i < sim.owner.length; i++) if (sim.owner[i] === k) sim.color[i] = c;
      absorb(sim, k);
      next = Math.max(...COLORS.map(x => (x.id === c ? 0 : gainOf(sim, k, x.id))));
    }
    const v = gain * 1.0 + deny * 0.35 + next * 0.3 + rng() * 0.5;
    if (v > bestV) { bestV = v; best = c; }
  }
  return { type: 'pick', color: best };
}
