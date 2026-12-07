// のびのびヘビ（オリジナル。順番に自分のヘビを1マスずつ伸ばし、動けなくなったら脱落。最後まで残った人の勝ち）
//
// 採用ルール:
//   - 盤は 2人 12×12、3〜4人 14×14。岩がいくつか置いてある。ヘビは盤の四すみ近くから始まる
//   - 自分の番には、ヘビの頭をとなり（上下左右）の空いたマスへ1つ伸ばす。通ったあとはずっと残る（自分にもほかの人にも壁になる）
//   - 自分の番に、頭のとなりに空いたマスがなければ脱落。最後まで残った人の勝ち（脱落が遅い順に順位）
import { GameError } from '../../js/util.js';

export const DIRS = { up: [-1, 0], down: [1, 0], left: [0, -1], right: [0, 1] };
export const sizeFor = n => (n <= 2 ? 12 : 14);
const ROCK = -1;

const name = (g, p) => g.names[p];
const log = (g, text) => {
  g.log.push(text);
  if (g.log.length > 40) g.log.splice(0, g.log.length - 40);
};

export function setup(players, rng = Math.random) {
  if (players.length < 2 || players.length > 4) throw new GameError('のびのびヘビは2〜4人で遊びます');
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
  startGame(g, rng);
  return g;
}

function startGame(g, rng) {
  g.games++;
  const n = sizeFor(g.players.length);
  g.size = n;
  g.board = Array(n * n).fill(null); // null: 空き / ROCK: 岩 / 人の番号（players の何番目か）
  const corners = [[2, 2], [n - 3, n - 3], [2, n - 3], [n - 3, 2]];
  const starts = g.players.length === 2 ? [corners[0], corners[1]] : corners.slice(0, g.players.length);
  g.heads = {};
  g.length = {};
  g.players.forEach((p, i) => {
    const [r, c] = starts[i];
    g.board[r * n + c] = i;
    g.heads[p] = r * n + c;
    g.length[p] = 1;
  });
  // 岩（スタートのまわり2マスには置かない。左右・上下対称に置いて公平にする）
  const near = i => starts.some(([r, c]) => Math.abs(Math.floor(i / n) - r) <= 2 && Math.abs((i % n) - c) <= 2);
  const rocks = Math.round(n * n * 0.04);
  let placed = 0, tries = 0;
  while (placed < rocks && tries++ < 500) {
    const r = Math.floor(rng() * n), c = Math.floor(rng() * n);
    const cells = [[r, c], [n - 1 - r, n - 1 - c], [r, n - 1 - c], [n - 1 - r, c]];
    if (cells.some(([a, b]) => g.board[a * n + b] !== null || near(a * n + b))) continue;
    for (const [a, b] of cells) if (g.board[a * n + b] === null) { g.board[a * n + b] = ROCK; placed++; }
  }
  g.alive = [...g.players];
  g.out = []; // 脱落した順
  g.first = (g.first + 1) % g.players.length;
  g.turn = g.players[g.first];
  g.phase = 'play';
  g.winners = null;
  g.last = null;
  log(g, `第${g.games}戦。${name(g, g.turn)} さんから`);
  checkStuck(g);
}

export function nextCell(g, from, dir) {
  const n = g.size;
  const [dr, dc] = DIRS[dir];
  const r = Math.floor(from / n) + dr, c = (from % n) + dc;
  if (r < 0 || c < 0 || r >= n || c >= n) return null;
  return r * n + c;
}

export const options = (g, p) => Object.keys(DIRS).filter(d => {
  const to = nextCell(g, g.heads[p], d);
  return to !== null && g.board[to] === null;
});

// 手番の人が動けなければ脱落させ、次の人へ（終わりまで）
function checkStuck(g) {
  while (g.phase === 'play' && !options(g, g.turn).length) {
    const p = g.turn;
    g.alive = g.alive.filter(x => x !== p);
    g.out.push(p);
    log(g, `💥 ${name(g, p)} さんは動けなくなって脱落（長さ ${g.length[p]}）`);
    if (g.alive.length <= 1) return finish(g);
    advance(g, p);
  }
}

function advance(g, from) {
  const i = g.players.indexOf(from);
  for (let k = 1; k <= g.players.length; k++) {
    const q = g.players[(i + k) % g.players.length];
    if (g.alive.includes(q)) { g.turn = q; return; }
  }
}

function finish(g) {
  g.phase = 'end';
  g.winners = [...g.alive];
  for (const p of g.winners) g.wins[p]++;
  g.turn = null;
  log(g, `🏆 ${g.winners.map(p => name(g, p)).join('・')} さんの勝ち！`);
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
  if (type !== 'move') throw new GameError('不明な操作です');
  if (g.phase !== 'play') throw new GameError('もう終わっています');
  if (g.turn !== pid) throw new GameError('あなたの番ではありません');
  if (!(action.dir in DIRS)) throw new GameError('向きを選んでください');
  if (!options(g, pid).includes(action.dir)) throw new GameError('そこへは伸ばせません');
  const to = nextCell(g, g.heads[pid], action.dir);
  g.board[to] = g.players.indexOf(pid);
  g.heads[pid] = to;
  g.length[pid]++;
  g.last = { by: pid, to };
  g.seq++;
  advance(g, pid);
  checkStuck(g);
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
    options: g.phase === 'play' ? options(g, g.turn) : [],
    last: g.last,
    winners: g.winners,
    out: g.out,
    log: g.log.slice(-10),
    players: g.players.map((p, i) => ({
      id: p, name: g.names[p], bot: g.bots.includes(p), index: i, head: g.heads[p], length: g.length[p],
      alive: g.alive.includes(p), wins: g.wins[p],
    })),
  };
}

// ---- CPU ----
// 動いたあとに「自分のほうが先にたどり着けるマス」の数（陣地）が最大になる向き。行き止まりに入りにくい
function territory(g, pid, head, board) {
  const n = g.size;
  const dist = Array(g.players.length).fill(null).map(() => new Int16Array(n * n).fill(-1));
  g.players.forEach((q, qi) => {
    if (!g.alive.includes(q)) return;
    const start = q === pid ? head : g.heads[q];
    const d = dist[qi];
    const queue = [start];
    d[start] = 0;
    for (let h = 0; h < queue.length; h++) {
      const x = queue[h];
      for (const dir of Object.keys(DIRS)) {
        const [dr, dc] = DIRS[dir];
        const r = Math.floor(x / n) + dr, c = (x % n) + dc;
        if (r < 0 || c < 0 || r >= n || c >= n) continue;
        const y = r * n + c;
        if (board[y] !== null || d[y] >= 0) continue;
        d[y] = d[x] + 1;
        queue.push(y);
      }
    }
  });
  const me = g.players.indexOf(pid);
  let mine = 0, reach = 0;
  for (let i = 0; i < n * n; i++) {
    const a = dist[me][i];
    if (a < 0) continue;
    reach++;
    const best = Math.min(...dist.map((d, qi) => (qi === me || d[i] < 0 ? Infinity : d[i])));
    if (a < best) mine++;
    else if (a === best) mine += 0.3;
  }
  return mine + reach * 0.05;
}

export function bot(g, pid, rng = Math.random) {
  if (g.phase !== 'play' || g.turn !== pid) return null;
  let best = null, top = -Infinity;
  for (const dir of options(g, pid)) {
    const to = nextCell(g, g.heads[pid], dir);
    const board = g.board.slice();
    board[to] = g.players.indexOf(pid);
    const s = territory(g, pid, to, board) + rng() * 0.5;
    if (s > top) { top = s; best = dir; }
  }
  return { type: 'move', dir: best };
}
