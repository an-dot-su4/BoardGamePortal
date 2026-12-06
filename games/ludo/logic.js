// ルドー（昔からあるすごろく系のレース。十字形のコースを一周して、自分の色のゴールにコマを全部入れる）
//
// 採用ルール:
//   - 2〜4人。2人は向かい合う色。1人のコマは4つ（ロビーで2つにすると短め）
//   - 手番ではサイコロを1つ振り、コマを1つその目だけ進める。巣のコマは 6 が出たときだけスタートのマスに出せる
//   - 6 が出たらもう1回振れる（3回続けて 6 なら、その手番は終わり）
//   - ほかの色のコマがいるマスにぴったり止まったら、そのコマを巣へ戻す（もう1回振れる）。★と各色のスタートのマスは安全で戻されない
//   - コースを一周したら自分の色の通路へ入り、ちょうどの目でゴールに入る（目が多すぎるコマは動かせない）
//   - いちばん先に自分のコマを全部ゴールに入れた人の勝ち
import { GameError } from '../../js/util.js';

export const COLORS = [
  { id: 0, name: '赤', css: '#e53935' },
  { id: 1, name: '緑', css: '#43a047' },
  { id: 2, name: '黄', css: '#fdd835' },
  { id: 3, name: '青', css: '#1e88e5' },
];
export const TRACK = 52;
export const HOME_LEN = 6; // 通路5マス＋ゴール
export const GOAL = TRACK - 2 + HOME_LEN; // 56: ゴール（スタートから数えた歩数。0〜50 コース・51〜55 通路）
export const SAFE = [0, 8, 13, 21, 26, 34, 39, 47];
export const PIECE_COUNTS = [2, 4];

export function normalizeOptions(o) {
  return { pieces: PIECE_COUNTS.includes(Number(o?.pieces)) ? Number(o.pieces) : 4 };
}

// コースのマス（15×15 の盤の行・列）。赤のスタートが 0。13 ずつ緑・黄・青のスタート
export const PATH = (() => {
  const p = [];
  for (let c = 1; c <= 5; c++) p.push([6, c]);
  for (let r = 5; r >= 0; r--) p.push([r, 6]);
  p.push([0, 7]);
  for (let r = 0; r <= 5; r++) p.push([r, 8]);
  for (let c = 9; c <= 14; c++) p.push([6, c]);
  p.push([7, 14]);
  for (let c = 14; c >= 9; c--) p.push([8, c]);
  for (let r = 9; r <= 14; r++) p.push([r, 8]);
  p.push([14, 7]);
  for (let r = 14; r >= 9; r--) p.push([r, 6]);
  for (let c = 5; c >= 0; c--) p.push([8, c]);
  p.push([7, 0]);
  p.push([6, 0]);
  return p;
})();
// 各色の通路（5マス）
export const HOME_PATH = [
  [1, 2, 3, 4, 5].map(c => [7, c]),
  [1, 2, 3, 4, 5].map(r => [r, 7]),
  [13, 12, 11, 10, 9].map(c => [7, c]),
  [13, 12, 11, 10, 9].map(r => [r, 7]),
];
const SEATS = { 2: [0, 2], 3: [0, 1, 2], 4: [0, 1, 2, 3] };

// コマの位置: -1 は巣、0〜50 はコース（自分のスタートから数えた歩数）、51〜55 は通路、56 はゴール
export const trackIndex = (color, step) => (step >= 0 && step < TRACK - 1 ? (step + color * 13) % TRACK : null);

const name = (g, p) => g.names[p];
const log = (g, text) => {
  g.log.push(text);
  if (g.log.length > 40) g.log.splice(0, g.log.length - 40);
};

export function setup(players, rng = Math.random, options = {}) {
  if (players.length < 2 || players.length > 4) throw new GameError('ルドーは2〜4人で遊びます');
  const ids = players.map(p => p.id);
  const opts = normalizeOptions(options);
  const g = {
    players: ids,
    names: Object.fromEntries(players.map(p => [p.id, p.name])),
    bots: players.filter(p => p.bot).map(p => p.id),
    options: opts,
    color: Object.fromEntries(ids.map((p, i) => [p, SEATS[ids.length][i]])),
    pieces: Object.fromEntries(ids.map(p => [p, Array(opts.pieces).fill(-1)])),
    wins: Object.fromEntries(ids.map(p => [p, 0])),
    turn: ids[Math.floor(rng() * ids.length)],
    phase: 'roll',
    dice: null,
    sixes: 0,
    last: null,
    winners: null,
    log: [],
    seq: 0,
  };
  log(g, `${name(g, g.turn)} さんから始めます`);
  return g;
}

// その目で動かせるコマ（番号）
export function movable(g, p, d) {
  return g.pieces[p].map((s, k) => {
    if (s === GOAL) return null;
    if (s === -1) return d === 6 ? k : null;
    return s + d <= GOAL ? k : null;
  }).filter(k => k !== null);
}

function nextTurn(g) {
  g.turn = g.players[(g.players.indexOf(g.turn) + 1) % g.players.length];
  g.sixes = 0;
  g.phase = 'roll';
  g.dice = null;
}

export function act(g, pid, action, rng = Math.random) {
  if (!g.players.includes(pid)) throw new GameError('観戦中は操作できません');
  const type = action?.type;
  if (type === 'restart') {
    if (g.phase !== 'end') throw new GameError('まだゲームの途中です');
    const keep = g.wins;
    const next = setup(g.players.map(p => ({ id: p, name: g.names[p], bot: g.bots.includes(p) })), rng, g.options);
    for (const k of Object.keys(g)) delete g[k];
    Object.assign(g, next, { wins: keep });
    return;
  }
  if (g.phase === 'end') throw new GameError('もう終わっています');
  if (g.turn !== pid) throw new GameError('あなたの番ではありません');

  if (type === 'roll') {
    if (g.phase !== 'roll') throw new GameError('先にコマを動かしてください');
    const d = 1 + Math.floor(rng() * 6);
    g.dice = d;
    g.seq++;
    if (d === 6) g.sixes++;
    if (g.sixes >= 3) {
      log(g, `${name(g, pid)}: 6 が3回続いたので手番終わり`);
      g.last = { by: pid, dice: d, note: 'three6' };
      return nextTurn(g);
    }
    if (!movable(g, pid, d).length) {
      g.last = { by: pid, dice: d, note: 'nomove' };
      if (d === 6) { g.phase = 'roll'; return; }
      return nextTurn(g);
    }
    g.phase = 'move';
    return;
  }

  if (type === 'move') {
    if (g.phase !== 'move') throw new GameError('先にサイコロを振ってください');
    const k = action.piece;
    if (!Number.isInteger(k) || !movable(g, pid, g.dice).includes(k)) throw new GameError('そのコマは動かせません');
    const d = g.dice;
    const from = g.pieces[pid][k];
    const to = from === -1 ? 0 : from + d;
    g.pieces[pid][k] = to;
    g.seq++;
    let bonus = d === 6;
    const captured = [];
    const ti = trackIndex(g.color[pid], to);
    if (ti !== null && !SAFE.includes(ti)) {
      for (const q of g.players) {
        if (q === pid) continue;
        g.pieces[q].forEach((s, j) => {
          if (trackIndex(g.color[q], s) === ti) { g.pieces[q][j] = -1; captured.push(q); }
        });
      }
    }
    if (captured.length) {
      bonus = true;
      log(g, `💥 ${name(g, pid)} さんが ${[...new Set(captured)].map(q => name(g, q)).join('・')} さんのコマを巣へ戻した`);
    }
    if (to === GOAL) {
      log(g, `🏁 ${name(g, pid)} さんのコマがゴール（${g.pieces[pid].filter(s => s === GOAL).length}/${g.options.pieces}）`);
      bonus = true;
    }
    g.last = { by: pid, dice: d, piece: k, from, to, captured: captured.length };
    if (g.pieces[pid].every(s => s === GOAL)) {
      g.phase = 'end';
      g.winners = [pid];
      g.wins[pid]++;
      g.turn = null;
      log(g, `🏆 ${name(g, pid)} さんの勝ち！`);
      return;
    }
    if (bonus) { g.phase = 'roll'; g.dice = null; return; }
    return nextTurn(g);
  }
  throw new GameError('不明な操作です');
}

export function view(g, pid) {
  return {
    phase: g.phase,
    seq: g.seq,
    me: g.players.includes(pid) ? pid : null,
    turn: g.turn,
    dice: g.dice,
    sixes: g.sixes,
    movable: g.phase === 'move' ? movable(g, g.turn, g.dice) : [],
    last: g.last,
    winners: g.winners,
    total: g.options.pieces,
    log: g.log.slice(-12),
    players: g.players.map(p => ({
      id: p, name: g.names[p], bot: g.bots.includes(p), color: g.color[p], pieces: g.pieces[p], wins: g.wins[p],
    })),
  };
}

// ---- CPU ----
// 取れるなら取る > ゴール > 巣から出す > 危ないコマを逃がす > いちばん進んでいるコマを進める
function danger(g, pid, step) {
  const ti = trackIndex(g.color[pid], step);
  if (ti === null || SAFE.includes(ti)) return 0;
  let n = 0;
  for (const q of g.players) {
    if (q === pid) continue;
    for (const s of g.pieces[q]) {
      const qi = trackIndex(g.color[q], s);
      if (qi === null) continue;
      const dist = (ti - qi + TRACK) % TRACK;
      if (dist >= 1 && dist <= 6) n++;
    }
  }
  return n;
}

export function bot(g, pid, rng = Math.random) {
  if (g.turn !== pid) return null;
  if (g.phase === 'roll') return { type: 'roll' };
  if (g.phase !== 'move') return null;
  const d = g.dice;
  let best = null, top = -Infinity;
  for (const k of movable(g, pid, d)) {
    const from = g.pieces[pid][k];
    const to = from === -1 ? 0 : from + d;
    const ti = trackIndex(g.color[pid], to);
    let s = 0;
    if (ti !== null && !SAFE.includes(ti)) {
      for (const q of g.players) if (q !== pid && g.pieces[q].some(x => trackIndex(g.color[q], x) === ti)) s += 50;
    }
    if (to === GOAL) s += 40;
    if (from === -1) s += 30;
    if (to >= TRACK - 1 && from < TRACK - 1) s += 20; // 通路に入れば安全
    s += (danger(g, pid, from) - danger(g, pid, to)) * 12;
    if (ti !== null && SAFE.includes(ti)) s += 8;
    s += to * 0.2 + rng();
    if (s > top) { top = s; best = k; }
  }
  return { type: 'move', piece: best };
}
