// 海戦ゲーム（昔からある紙とえんぴつの遊び。自分の海に船をかくし、ほかの人の海を1マスずつ撃って沈め合う）
//
// 採用ルール:
//   - 7×7 の海に、長さ 4・3・2・2 の船を縦か横に置く。船どうしは辺も角もくっつけない（置き方はおまかせで並べ直せる）
//   - 全員が「これでOK」を押したら開始。手番の人は、まだ残っている相手を1人選び、その海の1マスを撃つ
//   - はずれ → 次の人へ。命中 → もう1回撃てる。船の全部のマスに当たると「撃沈」（長さだけ全員に知らされる）
//   - 撃沈した船のまわりのマスは船がないとわかるので、自動で印がつく
//   - 船を全部沈められた人は脱落。最後まで船が残った1人の勝ち
import { GameError } from '../../js/util.js';

export const SIZE = 7;
export const FLEET = [4, 3, 2, 2];
export const CELLS = SIZE * SIZE;
export const TOTAL = FLEET.reduce((a, b) => a + b, 0);

const name = (g, p) => g.names[p];
const log = (g, text) => {
  g.log.push(text);
  if (g.log.length > 40) g.log.splice(0, g.log.length - 40);
};
export const cellName = i => `${'ABCDEFGHIJ'[i % SIZE]}${Math.floor(i / SIZE) + 1}`;

const neighbors = i => {
  const r = Math.floor(i / SIZE), c = i % SIZE, out = [];
  for (let dr = -1; dr <= 1; dr++) for (let dc = -1; dc <= 1; dc++) {
    if (!dr && !dc) continue;
    const rr = r + dr, cc = c + dc;
    if (rr >= 0 && rr < SIZE && cc >= 0 && cc < SIZE) out.push(rr * SIZE + cc);
  }
  return out;
};

// 長さ len の船を start から dir（0=横, 1=縦）に置いたときのマス。はみ出すなら null
export function lineCells(start, len, dir) {
  const r = Math.floor(start / SIZE), c = start % SIZE;
  if (dir === 0 ? c + len > SIZE : r + len > SIZE) return null;
  return Array.from({ length: len }, (_, k) => (dir === 0 ? start + k : start + k * SIZE));
}

export function randomFleet(rng) {
  for (let attempt = 0; attempt < 200; attempt++) {
    const blocked = new Set();
    const ships = [];
    let ok = true;
    for (const len of FLEET) {
      const options = [];
      for (let s = 0; s < CELLS; s++) for (const dir of [0, 1]) {
        const cells = lineCells(s, len, dir);
        if (cells && cells.every(x => !blocked.has(x))) options.push(cells);
      }
      if (!options.length) { ok = false; break; }
      const cells = options[Math.floor(rng() * options.length)];
      ships.push({ len, cells, sunk: false });
      for (const x of cells) { blocked.add(x); neighbors(x).forEach(n => blocked.add(n)); }
    }
    if (ok) return ships;
  }
  throw new Error('船を置けませんでした');
}

export function setup(players, rng = Math.random) {
  if (players.length < 2 || players.length > 6) throw new GameError('海戦ゲームは2〜6人で遊びます');
  const ids = players.map(p => p.id);
  const g = {
    players: ids,
    names: Object.fromEntries(players.map(p => [p.id, p.name])),
    bots: players.filter(p => p.bot).map(p => p.id),
    wins: Object.fromEntries(ids.map(p => [p, 0])),
    games: 0,
    first: Math.floor(rng() * ids.length),
    log: [],
  };
  startGame(g, rng);
  return g;
}

function startGame(g, rng) {
  g.games++;
  g.phase = 'place';
  g.ships = Object.fromEntries(g.players.map(p => [p, randomFleet(rng)]));
  // 撃たれた記録（全員に公開）: null=まだ, 'm'=はずれ, 'h'=命中, 's'=撃沈した船, 'w'=撃沈した船のまわり（船なし）
  g.board = Object.fromEntries(g.players.map(p => [p, Array(CELLS).fill(null)]));
  g.ready = Object.fromEntries(g.players.map(p => [p, false]));
  g.alive = Object.fromEntries(g.players.map(p => [p, true]));
  g.outOrder = [];
  g.turn = null;
  g.last = null;
  g.winner = null;
  g.shots = Object.fromEntries(g.players.map(p => [p, 0]));
  log(g, `第${g.games}戦: 船を並べてください`);
}

function nextAlive(g, from) {
  const n = g.players.length;
  const i = g.players.indexOf(from);
  for (let k = 1; k <= n; k++) {
    const p = g.players[(i + k) % n];
    if (g.alive[p]) return p;
  }
  return from;
}

export function act(g, pid, action, rng = Math.random) {
  if (!g.players.includes(pid)) throw new GameError('参加者ではありません');
  const type = action?.type;
  if (type === 'restart') {
    if (g.phase !== 'end') throw new GameError('まだ勝負の途中です');
    startGame(g, rng);
    return;
  }
  if (g.phase === 'place') {
    if (type === 'shuffle') {
      if (g.ready[pid]) throw new GameError('OK を取り消してから並べ直してください');
      g.ships[pid] = randomFleet(rng);
      return;
    }
    if (type === 'ready') {
      g.ready[pid] = true;
      if (g.players.every(p => g.ready[p])) {
        g.phase = 'play';
        g.turn = g.players[g.first % g.players.length];
        g.first++;
        log(g, `開始！ ${name(g, g.turn)} さんから撃ちます`);
      }
      return;
    }
    if (type === 'unready') {
      g.ready[pid] = false;
      return;
    }
    throw new GameError('いまは船を並べるときです');
  }
  if (g.phase !== 'play') throw new GameError('勝負は終わりました');
  if (type !== 'fire') throw new GameError('その操作はできません');
  if (g.turn !== pid) throw new GameError('あなたの番ではありません');
  const { target, cell } = action;
  if (typeof target !== 'string' || !g.players.includes(target)) throw new GameError('相手を選んでください');
  if (target === pid) throw new GameError('自分の海は撃てません');
  if (!g.alive[target]) throw new GameError('その人の船はもう全部沈んでいます');
  if (!Number.isInteger(cell) || cell < 0 || cell >= CELLS) throw new GameError('マスを選んでください');
  const board = g.board[target];
  if (board[cell] !== null) throw new GameError('そのマスはもう撃っています');

  g.shots[pid]++;
  const ship = g.ships[target].find(s => s.cells.includes(cell));
  const at = `${name(g, pid)} → ${name(g, target)} の ${cellName(cell)}`;
  if (!ship) {
    board[cell] = 'm';
    g.last = { by: pid, target, cell, result: 'miss' };
    log(g, `💧 ${at}: はずれ`);
    g.turn = nextAlive(g, pid);
    return;
  }
  board[cell] = 'h';
  if (!ship.cells.every(x => board[x] === 'h')) {
    g.last = { by: pid, target, cell, result: 'hit' };
    log(g, `💥 ${at}: 命中！ もう1回`);
    return;
  }
  ship.sunk = true;
  for (const x of ship.cells) board[x] = 's';
  for (const x of ship.cells) for (const n of neighbors(x)) if (board[n] === null) board[n] = 'w';
  g.last = { by: pid, target, cell, result: 'sunk', len: ship.len };
  log(g, `🔥 ${at}: 長さ${ship.len}の船を撃沈！`);
  if (g.ships[target].every(s => s.sunk)) {
    g.alive[target] = false;
    g.outOrder.push(target);
    log(g, `☠️ ${name(g, target)} さんの船が全部沈みました`);
    const left = g.players.filter(p => g.alive[p]);
    if (left.length === 1) {
      g.phase = 'end';
      g.winner = left[0];
      g.wins[left[0]]++;
      g.turn = null;
      log(g, `🏆 ${name(g, left[0])} さんの勝ち！`);
    }
  }
}

export function view(g, pid) {
  const me = g.players.includes(pid) ? pid : null;
  const reveal = g.phase === 'end';
  return {
    phase: g.phase,
    games: g.games,
    me,
    turn: g.turn,
    winner: g.winner,
    last: g.last,
    log: g.log.slice(-12),
    players: g.players.map(p => ({
      id: p,
      name: g.names[p],
      bot: g.bots.includes(p),
      ready: g.ready[p],
      alive: g.alive[p],
      wins: g.wins[p],
      shots: g.shots[p],
      board: g.board[p].slice(),
      sunk: g.ships[p].filter(s => s.sunk).map(s => s.len),
      left: TOTAL - g.board[p].filter(x => x === 'h' || x === 's').length,
      ships: p === me || reveal ? g.ships[p].map(s => ({ len: s.len, cells: s.cells.slice(), sunk: s.sunk })) : null,
      out: g.outOrder.indexOf(p),
    })),
  };
}

// その海でまだ撃っていないマスごとの「船がありそうな度合い」（公開の情報だけで数える）
export function heat(board, sunkLens) {
  const rest = FLEET.slice();
  for (const l of sunkLens) rest.splice(rest.indexOf(l), 1);
  const hits = new Set(board.map((x, i) => (x === 'h' ? i : -1)).filter(i => i >= 0));
  const w = Array(CELLS).fill(0);
  for (const len of new Set(rest)) {
    const count = rest.filter(l => l === len).length;
    for (let s = 0; s < CELLS; s++) for (const dir of [0, 1]) {
      const cells = lineCells(s, len, dir);
      if (!cells || cells.some(x => board[x] === 'm' || board[x] === 'w' || board[x] === 's')) continue;
      const k = cells.filter(x => hits.has(x)).length;
      if (hits.size && !k) continue; // 当たりがあるときは、それを含む置き方だけ考える
      const weight = count * (k ? 100 ** k : 1);
      for (const x of cells) if (board[x] === null) w[x] += weight;
    }
  }
  return w;
}

export function bot(g, pid, rng = Math.random) {
  if (g.phase === 'place') return g.ready[pid] ? null : { type: 'ready' };
  if (g.phase !== 'play' || g.turn !== pid) return null;
  const foes = g.players.filter(p => p !== pid && g.alive[p]);
  const wounded = foes.filter(p => g.board[p].includes('h'));
  const pool = wounded.length ? wounded : foes;
  const target = pool[Math.floor(rng() * pool.length)];
  const sunk = g.ships[target].filter(s => s.sunk).map(s => s.len);
  const w = heat(g.board[target], sunk);
  let best = [], bestW = -1;
  g.board[target].forEach((x, i) => {
    if (x !== null) return;
    const v = w[i] + rng() * 0.5;
    if (v > bestW) { bestW = v; best = [i]; }
  });
  return { type: 'fire', target, cell: best[0] };
}
