// いろはかるた（江戸いろはかるたの早取り）
//
// 採用ルール:
//   - 場に取り札（ひらがな1文字）を並べる（標準20枚）。読み札のことわざが1文字ずつ出てくる
//   - そのことわざの最初の音の札を、いちばん早く押した人が取る（例:「論より証拠」→「ろ」）
//   - ちがう札を押したら「お手つき」で1点減り、その読み札では、もう取れない
//   - 全員がお手つきしたら、その札はだれのものにもならない
//   - 場の札がなくなったら終わり。取った枚数 − お手つきの数 がいちばん多い人の勝ち
import { GameError, shuffle } from '../../js/util.js';
import { CARDS } from './cards.js';

export const FIELD_SIZES = [12, 20, 30];
export const CPU_SPEEDS = { slow: { label: 'ゆっくり', min: 6, max: 10 }, normal: { label: 'ふつう', min: 4, max: 7 }, fast: { label: 'はやい', min: 2, max: 4 } };
const MISS_RATE = 0.06;

export function normalizeOptions(o) {
  return {
    field: FIELD_SIZES.includes(Number(o?.field)) ? Number(o.field) : 20,
    cpu: o?.cpu in CPU_SPEEDS ? o.cpu : 'normal',
  };
}

const name = (g, p) => g.names[p];
const log = (g, text) => {
  g.log.push(text);
  if (g.log.length > 40) g.log.splice(0, g.log.length - 40);
};
export const score = (g, p) => g.taken[p].length - g.misses[p];

export function setup(players, rng = Math.random, options = {}) {
  if (players.length < 1 || players.length > 8) throw new GameError('いろはかるたは1〜8人で遊びます');
  const ids = players.map(p => p.id);
  const g = {
    players: ids,
    names: Object.fromEntries(players.map(p => [p.id, p.name])),
    bots: players.filter(p => p.bot).map(p => p.id),
    options: normalizeOptions(options),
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
  const picked = shuffle(CARDS.map((_, i) => i), rng).slice(0, g.options.field);
  g.field = picked; // 場の札（CARDS の番号）。取られたら null
  g.order = shuffle(picked, rng); // 読む順
  g.readNo = 0;
  g.taken = Object.fromEntries(g.players.map(p => [p, []]));
  g.misses = Object.fromEntries(g.players.map(p => [p, 0]));
  g.phase = 'read';
  g.winners = null;
  startReading(g, rng);
}

function startReading(g, rng) {
  g.current = g.order[g.readNo];
  g.locked = {};
  g.result = null;
  g.ticks = 0;
  const sp = CPU_SPEEDS[g.options.cpu];
  g.botAt = Object.fromEntries(g.bots.map(p => [p, sp.min + Math.floor(rng() * (sp.max - sp.min + 1))]));
  g.botMiss = Object.fromEntries(g.bots.map(p => [p, rng() < MISS_RATE]));
  g.phase = 'read';
}

function settle(g, by) {
  g.field = g.field.map(c => (c === g.current ? null : c));
  if (by) g.taken[by].push(g.current);
  g.result = { card: g.current, by };
  g.phase = 'got';
  g.ticks = 0;
  log(g, by ? `${name(g, by)} さんが「${CARDS[g.current].kana}」を取った` : `「${CARDS[g.current].kana}」はだれも取れなかった`);
}

export function act(g, pid, action, rng = Math.random) {
  if (!g.players.includes(pid)) throw new GameError('観戦中は取れません');
  const type = action?.type;
  if (type === 'restart') {
    if (g.phase !== 'end') throw new GameError('まだゲームの途中です');
    startGame(g, rng);
    g.seq++;
    return;
  }
  if (type === 'wait') {
    // CPU だけが使う「考え中」（ホストが CPU を動かし続けるため）
    if (!g.bots.includes(pid) || (g.phase !== 'read' && g.phase !== 'got')) throw new GameError('今はできません');
    g.ticks++;
    g.seq++;
    return;
  }
  if (type === 'next') {
    if (g.phase !== 'got') throw new GameError('まだ次の札には進めません');
    g.readNo++;
    g.seq++;
    if (g.readNo >= g.order.length) {
      g.phase = 'end';
      const top = Math.max(...g.players.map(p => score(g, p)));
      g.winners = g.players.filter(p => score(g, p) === top);
      for (const p of g.winners) g.wins[p]++;
      log(g, `🏆 ${g.winners.map(p => name(g, p)).join('・')} さんの勝ち！`);
      return;
    }
    startReading(g, rng);
    return;
  }
  if (type !== 'grab') throw new GameError('不明な操作です');
  if (g.phase !== 'read') throw new GameError('今は取れません');
  if (g.locked[pid]) throw new GameError('お手つきしたので、この札はもう取れません');
  const c = action.card;
  if (!Number.isInteger(c) || !g.field.includes(c)) throw new GameError('場にない札です');
  g.seq++;
  if (c === g.current) return settle(g, pid);
  g.locked[pid] = true;
  g.misses[pid]++;
  log(g, `😣 ${name(g, pid)} さんがお手つき（「${CARDS[c].kana}」）`);
  if (g.players.every(p => g.locked[p])) settle(g, null);
}

export function view(g, pid) {
  const seated = g.players.includes(pid);
  return {
    phase: g.phase,
    seq: g.seq,
    me: seated ? pid : null,
    games: g.games,
    readNo: g.readNo,
    total: g.order.length,
    field: g.field.map(c => (c === null ? null : { id: c, kana: CARDS[c].kana })),
    reading: g.phase === 'end' ? null : CARDS[g.current].text,
    answer: g.phase === 'got' ? CARDS[g.current].kana : null,
    result: g.result,
    locked: seated ? !!g.locked[pid] : false,
    winners: g.winners,
    log: g.log.slice(-10),
    players: g.players.map(p => ({
      id: p, name: g.names[p], bot: g.bots.includes(p), taken: g.taken[p].length, misses: g.misses[p], score: score(g, p),
      locked: !!g.locked[p], wins: g.wins[p],
    })),
  };
}

// ---- CPU ----
// ホストは約0.7秒ごとに CPU を1人だけ動かす。最初の CPU が「考え中」で時を進め、
// 決めた時間（ticks）がきた CPU から札を取りにいく（ときどきお手つき）
export function bot(g, pid, rng = Math.random) {
  if (g.phase === 'got') {
    if (g.bots[0] !== pid) return null;
    return g.ticks >= 3 ? { type: 'next' } : { type: 'wait' };
  }
  if (g.phase !== 'read' || g.locked[pid]) return null;
  if (g.ticks >= g.botAt[pid]) {
    if (g.botMiss[pid]) {
      const wrong = g.field.filter(c => c !== null && c !== g.current);
      if (wrong.length) return { type: 'grab', card: wrong[Math.floor(rng() * wrong.length)] }; // お手つきのあとはもう取れない
    }
    return { type: 'grab', card: g.current };
  }
  const first = g.bots.find(p => !g.locked[p]);
  return first === pid ? { type: 'wait' } : null;
}
