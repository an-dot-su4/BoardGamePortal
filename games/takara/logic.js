// みんなで宝さがし（オリジナルの協力推理ゲーム。ひとりひとりが宝の場所のヒントを秘密に持ち、
// 「自分のヒントで宝がないとわかるマス」を消していくことで、言葉を使わずにヒントを伝え合う）
//
// 採用ルール:
//   - 6×6 の地図（森・川・山・草原・砂浜、村と塔）。宝は1マスにかくれていて、全員のヒントを合わせると1マスにしぼれる
//   - ゲーム中はチャットで話せない。手番の人は次のどちらかをする
//       消す: 自分のヒントでは宝がありえないマスを、3つまで消す（ヒントに合うマスは消せない）
//       掘る: 1マス掘る。宝なら全員の勝ち。はずれたらシャベルが1つ減る
//   - シャベル（標準3本）がなくなるか、決めた手番数（標準 12 手）を使い切ったら負け
import { GameError, shuffle } from '../../js/util.js';

export const N = 6;
export const TERRAINS = [
  { id: 'mori', name: '森', icon: '🌲', css: '#3f7d46' },
  { id: 'kawa', name: '川', icon: '🌊', css: '#3f7fbf' },
  { id: 'yama', name: '山', icon: '⛰️', css: '#8a7a64' },
  { id: 'sougen', name: '草原', icon: '🌾', css: '#9bc46b' },
  { id: 'suna', name: '砂浜', icon: '🏖️', css: '#e2c98a' },
];
export const MARKS = [{ id: 'mura', name: '村', icon: '🏠' }, { id: 'tou', name: '塔', icon: '🗼' }];
export const LEVELS = { easy: { digs: 4, turns: 16, label: 'やさしい' }, normal: { digs: 3, turns: 12, label: 'ふつう' }, hard: { digs: 2, turns: 9, label: 'むずかしい' } };

export function normalizeOptions(o) {
  return { level: o?.level in LEVELS ? o.level : 'normal' };
}

const name = (g, p) => g.names[p];
const log = (g, text) => {
  g.log.push(text);
  if (g.log.length > 40) g.log.splice(0, g.log.length - 40);
};
const rc = i => [Math.floor(i / N), i % N];
const dist = (a, b) => { const [r1, c1] = rc(a), [r2, c2] = rc(b); return Math.max(Math.abs(r1 - r2), Math.abs(c1 - c2)); };
const tname = id => TERRAINS.find(t => t.id === id).name;
const mname = id => MARKS.find(m => m.id === id).name;

// ヒント。text は画面に出す文、test は「そのマスに宝があってよいか」
export function clueText(c) {
  switch (c.kind) {
    case 'on': return `宝は${tname(c.t)}にある`;
    case 'off': return `宝は${tname(c.t)}にはない`;
    case 'near': return `宝は${mname(c.m)}から${c.d}マス以内にある`;
    case 'far': return `宝は${mname(c.m)}から${c.d}マスより遠い`;
    case 'half': return `宝は地図の${{ n: '北（上）', s: '南（下）', e: '東（右）', w: '西（左）' }[c.h]}半分にある`;
    case 'next': return `宝は${tname(c.t)}のとなり（たて・よこ・ななめ）にある`;
    default: return '?';
  }
}

export function clueOk(map, c, i) {
  const [r, col] = rc(i);
  switch (c.kind) {
    case 'on': return map.terrain[i] === c.t;
    case 'off': return map.terrain[i] !== c.t;
    case 'near': return dist(i, map.marks[c.m]) <= c.d;
    case 'far': return dist(i, map.marks[c.m]) > c.d;
    case 'half': return c.h === 'n' ? r < N / 2 : c.h === 's' ? r >= N / 2 : c.h === 'w' ? col < N / 2 : col >= N / 2;
    case 'next': {
      for (let dr = -1; dr <= 1; dr++) for (let dc = -1; dc <= 1; dc++) {
        if (!dr && !dc) continue;
        const rr = r + dr, cc = col + dc;
        if (rr >= 0 && rr < N && cc >= 0 && cc < N && map.terrain[rr * N + cc] === c.t && map.terrain[i] !== c.t) return true;
      }
      return false;
    }
    default: return false;
  }
}

function makeMap(rng) {
  // 地形は、ばらまいた種から近い順に広げる（かたまりになる）
  const seeds = shuffle(Array.from({ length: N * N }, (_, i) => i), rng).slice(0, 8).map((cell, k) => ({ cell, t: TERRAINS[k % TERRAINS.length].id }));
  const terrain = Array.from({ length: N * N }, (_, i) => {
    let best = seeds[0], bd = Infinity;
    for (const s of seeds) {
      const [r1, c1] = rc(i), [r2, c2] = rc(s.cell);
      const d = Math.hypot(r1 - r2, c1 - c2) + rng() * 0.6;
      if (d < bd) { bd = d; best = s; }
    }
    return best.t;
  });
  const spots = shuffle(Array.from({ length: N * N }, (_, i) => i), rng);
  return { terrain, marks: { mura: spots[0], tou: spots[1] } };
}

function allClues(map) {
  const out = [];
  for (const t of TERRAINS) out.push({ kind: 'on', t: t.id }, { kind: 'off', t: t.id }, { kind: 'next', t: t.id });
  for (const m of MARKS) for (const d of [1, 2, 3]) out.push({ kind: 'near', m: m.id, d }, { kind: 'far', m: m.id, d });
  for (const h of ['n', 's', 'e', 'w']) out.push({ kind: 'half', h });
  return out;
}

const cellsOk = (map, clues) => Array.from({ length: N * N }, (_, i) => i).filter(i => clues.every(c => clueOk(map, c, i)));

// 宝と、全部合わせるとちょうど1マスになるヒントの組を作る
export function makePuzzle(count, rng) {
  for (let t = 0; t < 400; t++) {
    const map = makeMap(rng);
    const treasure = Math.floor(rng() * N * N);
    // 宝の場所で正しいヒントのうち、しぼりこみすぎない（ひとつで6マス以上残る）もの
    const pool = shuffle(allClues(map).filter(c => clueOk(map, c, treasure) && cellsOk(map, [c]).length >= 6 && cellsOk(map, [c]).length <= 30), rng);
    for (let s = 0; s < 30; s++) {
      const pick = shuffle(pool, rng).slice(0, count);
      if (pick.length < count) break;
      const left = cellsOk(map, pick);
      // ひとつでも欠けると決まらない（全員のヒントが必要）ようにする
      if (left.length !== 1) continue;
      if (count > 1 && pick.some((_, k) => cellsOk(map, pick.filter((__, j) => j !== k)).length === 1)) continue;
      return { map, treasure, clues: pick };
    }
  }
  throw new Error('宝の地図を作れませんでした');
}

export function setup(players, rng = Math.random, options) {
  if (players.length < 1 || players.length > 5) throw new GameError('みんなで宝さがしは1〜5人で遊びます');
  const ids = players.map(p => p.id);
  const g = {
    players: ids,
    names: Object.fromEntries(players.map(p => [p.id, p.name])),
    bots: players.filter(p => p.bot).map(p => p.id),
    options: normalizeOptions(options),
    first: Math.floor(rng() * ids.length),
    cleared: 0,
    failed: 0,
    games: 0,
    log: [],
  };
  startGame(g, rng);
  return g;
}

function startGame(g, rng) {
  g.games++;
  const n = g.players.length;
  const count = n === 1 ? 3 : n === 2 ? 4 : n;
  const pz = makePuzzle(count, rng);
  g.map = pz.map;
  g.treasure = pz.treasure;
  g.clues = Object.fromEntries(g.players.map(p => [p, []]));
  pz.clues.forEach((c, k) => g.clues[g.players[k % n]].push(c));
  g.gone = new Array(N * N).fill(null); // null | 'x'（消した） | 'dug'（掘ってはずれ）
  g.goneBy = new Array(N * N).fill(null);
  const lv = LEVELS[g.options.level];
  g.digs = lv.digs;
  g.turnsLeft = lv.turns + (n >= 4 ? 3 : 0); // 人数が多いとヒントも多いので少しおまけ
  g.turn = g.players[(g.first++) % n];
  g.phase = 'play';
  g.last = null;
  log(g, `第${g.games}の地図。宝は1マスだけ。${name(g, g.turn)} さんから`);
}

function advance(g) {
  g.turnsLeft--;
  if (g.phase !== 'play') return;
  if (g.turnsLeft <= 0) { lose(g, '手番を使い切った'); return; }
  g.turn = g.players[(g.players.indexOf(g.turn) + 1) % g.players.length];
}

function lose(g, why) {
  g.phase = 'lost';
  g.failed++;
  log(g, `😢 ${why}… 宝はここでした`);
}

export function act(g, pid, action, rng = Math.random) {
  if (!g.players.includes(pid)) throw new GameError('参加者ではありません');
  const type = action?.type;
  if (type === 'restart') {
    if (g.phase === 'play') throw new GameError('まださがしている途中です');
    startGame(g, rng);
    return;
  }
  if (g.phase !== 'play') throw new GameError('この地図は終わりました');
  if (g.turn !== pid) throw new GameError('あなたの番ではありません');
  if (type === 'erase') {
    const cells = action.cells;
    if (!Array.isArray(cells) || cells.length < 1 || cells.length > 3 || new Set(cells).size !== cells.length) throw new GameError('消すマスを1〜3つ選んでください');
    for (const i of cells) {
      if (!Number.isInteger(i) || i < 0 || i >= N * N) throw new GameError('マスを選んでください');
      if (g.gone[i]) throw new GameError('もう消えているマスです');
      if (g.clues[pid].every(c => clueOk(g.map, c, i))) throw new GameError('あなたのヒントでは、そのマスに宝がないとは言えません');
    }
    for (const i of cells) { g.gone[i] = 'x'; g.goneBy[i] = pid; }
    g.last = { by: pid, type: 'erase', cells: cells.slice() };
    log(g, `✖️ ${name(g, pid)} さんが ${cells.length}マス消した`);
    advance(g);
    return;
  }
  if (type === 'dig') {
    const i = action.cell;
    if (!Number.isInteger(i) || i < 0 || i >= N * N) throw new GameError('掘るマスを選んでください');
    if (g.gone[i]) throw new GameError('そのマスはもう消えています');
    g.last = { by: pid, type: 'dig', cell: i };
    if (i === g.treasure) {
      g.phase = 'won';
      g.cleared++;
      log(g, `🎉 ${name(g, pid)} さんが宝を掘り当てた！ みんなの勝ち！`);
      return;
    }
    g.gone[i] = 'dug';
    g.goneBy[i] = pid;
    g.digs--;
    log(g, `⛏️ ${name(g, pid)} さんが掘ったけど、はずれ（シャベル残り ${g.digs}）`);
    if (g.digs <= 0) { lose(g, 'シャベルがなくなった'); return; }
    advance(g);
    return;
  }
  throw new GameError('その操作はできません');
}

export const canChat = g => g.phase !== 'play'; // ヒントを口で言わないように、さがしている間は話せない

export function view(g, pid) {
  const me = g.players.includes(pid) ? pid : null;
  const done = g.phase !== 'play';
  return {
    phase: g.phase,
    games: g.games,
    me,
    turn: g.turn,
    terrain: g.map.terrain.slice(),
    marks: { ...g.map.marks },
    gone: g.gone.slice(),
    digs: g.digs,
    turnsLeft: g.turnsLeft,
    level: LEVELS[g.options.level].label,
    myClues: me ? g.clues[me].map(clueText) : [],
    // 自分のヒントで消せるマス（画面で選びやすくするため。自分のヒントから計算できる情報だけ）
    myErasable: me && !done ? g.gone.map((x, i) => (!x && g.clues[me].some(c => !clueOk(g.map, c, i)) ? i : -1)).filter(i => i >= 0) : [],
    allClues: done ? g.players.map(p => ({ by: p, clues: g.clues[p].map(clueText) })) : null,
    treasure: done ? g.treasure : null,
    last: g.last ? { ...g.last, cells: g.last.cells?.slice() } : null,
    cleared: g.cleared,
    failed: g.failed,
    log: g.log.slice(-10),
    players: g.players.map(p => ({ id: p, name: g.names[p], bot: g.bots.includes(p), clueCount: g.clues[p].length })),
  };
}

// CPU: 自分のヒントと、ほかの人が消したマスだけを手がかりにする
export function bot(g, pid, rng = Math.random) {
  if (g.phase !== 'play' || g.turn !== pid) return null;
  const mine = g.clues[pid];
  const open = g.gone.map((x, i) => (x ? -1 : i)).filter(i => i >= 0);
  const cand = open.filter(i => mine.every(c => clueOk(g.map, c, i)));
  if (cand.length === 1) return { type: 'dig', cell: cand[0] };
  const erasable = open.filter(i => !mine.every(c => clueOk(g.map, c, i)));
  // 手番が残り少ないときは、候補をしぼれていれば掘ってみる
  const risky = g.turnsLeft <= g.players.length && cand.length <= g.digs + 1;
  if (erasable.length && !risky) {
    // 候補に近いマス（まわりの人がまだ迷っていそうなところ）から消す
    const score = i => Math.min(...cand.map(c => dist(c, i))) + rng() * 0.5;
    const pick = erasable.slice().sort((a, b) => score(a) - score(b)).slice(0, 3);
    return { type: 'erase', cells: pick };
  }
  return { type: 'dig', cell: cand[Math.floor(rng() * cand.length)] ?? open[0] };
}
