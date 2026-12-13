// 10をつくれ！（4つの数字と ＋ − × ÷ とかっこで 10 を作る、昔からある計算遊びの早解き）
//
// 採用ルール:
//   - 毎問 0〜9 の数字が4つ出る（かならず10を作れる組み合わせ）。全員が同時に式を考える
//   - 4つの数字を1回ずつ全部使い、＋ − × ÷ とかっこだけで 10 になる式を出す（数字をつなげて 12 のようにするのはなし。わり算はわり切れなくてよい）
//   - いちばん早く正しい式を出した人が1点。まちがえた式を出すと、その問題はもう答えられない（お休み）
//   - 全員がお休みか「降参」したら、答えの一例を見せて次の問題へ
//   - 決めた問題数（標準10問）を解いて、点の多い人の勝ち
import { GameError, shuffle } from '../../js/util.js';

export const ROUND_COUNTS = [5, 10, 15];
export const CPU_SPEEDS = { slow: { label: 'ゆっくり', min: 16, max: 26 }, normal: { label: 'ふつう', min: 10, max: 17 }, fast: { label: 'はやい', min: 5, max: 9 } };
export const TARGET = 10;
const MAX_LEN = 60;

export function normalizeOptions(o) {
  return {
    rounds: ROUND_COUNTS.includes(Number(o?.rounds)) ? Number(o.rounds) : 10,
    cpu: o?.cpu in CPU_SPEEDS ? o.cpu : 'normal',
  };
}

// ---- 分数（約分した [分子, 分母]） ----
const gcd = (a, b) => (b ? gcd(b, a % b) : Math.abs(a));
const frac = (n, d = 1) => { if (d < 0) { n = -n; d = -d; } const k = gcd(n, d) || 1; return [n / k, d / k]; };
const OPS = {
  '+': (a, b) => frac(a[0] * b[1] + b[0] * a[1], a[1] * b[1]),
  '-': (a, b) => frac(a[0] * b[1] - b[0] * a[1], a[1] * b[1]),
  '*': (a, b) => frac(a[0] * b[0], a[1] * b[1]),
  '/': (a, b) => (b[0] === 0 ? null : frac(a[0] * b[1], a[1] * b[0])),
};
const isTen = f => f && f[0] === TARGET && f[1] === 1;

// 式を読む。全角・×÷・x も受けつける。{ value, digits } か、だめなら { error }
export function parse(text) {
  if (typeof text !== 'string' || !text.trim()) return { error: '式を入れてください' };
  if (text.length > MAX_LEN) return { error: '式が長すぎます' };
  const s = text.normalize('NFKC').replace(/[×xX]/g, '*').replace(/[÷]/g, '/').replace(/[−ー–]/g, '-').replace(/\s+/g, '');
  if (!/^[0-9+\-*/()]+$/.test(s)) return { error: '使えるのは 数字・＋ − × ÷・かっこ だけです' };
  let i = 0;
  const digits = [];
  const fail = msg => { throw new Error(msg); };
  const expr = () => {
    let v = term();
    while (s[i] === '+' || s[i] === '-') { const op = s[i++]; v = OPS[op](v, term()); }
    return v;
  };
  const term = () => {
    let v = factor();
    while (s[i] === '*' || s[i] === '/') {
      const op = s[i++];
      const r = factor();
      v = OPS[op](v, r);
      if (!v) fail('0 でわることはできません');
    }
    return v;
  };
  const factor = () => {
    if (s[i] === '(') { i++; const v = expr(); if (s[i] !== ')') fail('かっこが閉じていません'); i++; return v; }
    if (/[0-9]/.test(s[i] ?? '')) {
      const d = Number(s[i++]);
      if (/[0-9]/.test(s[i] ?? '')) fail('数字をつなげて使うことはできません');
      digits.push(d);
      return frac(d);
    }
    fail('式の形がおかしいです');
  };
  try {
    const value = expr();
    if (i !== s.length) fail('式の形がおかしいです');
    return { value, digits };
  } catch (e) {
    return { error: e.message };
  }
}

// 4つの数字で 10 を作る式を1つ探す（なければ null）
export function solve(nums) {
  const items = nums.map(n => ({ v: frac(n), s: String(n), p: 3 }));
  const rec = list => {
    if (list.length === 1) return isTen(list[0].v) ? list[0].s : null;
    for (let a = 0; a < list.length; a++) for (let b = 0; b < list.length; b++) {
      if (a === b) continue;
      const rest = list.filter((_, k) => k !== a && k !== b);
      const A = list[a], B = list[b];
      for (const op of ['+', '-', '*', '/']) {
        if ((op === '+' || op === '*') && a > b) continue;
        const v = OPS[op](A.v, B.v);
        if (!v) continue;
        const prec = op === '+' || op === '-' ? 1 : 2;
        const left = A.p < prec ? `(${A.s})` : A.s;
        const right = B.p < prec || (B.p === prec && (op === '-' || op === '/')) ? `(${B.s})` : B.s;
        const sym = { '+': '+', '-': '−', '*': '×', '/': '÷' }[op];
        const r = rec([...rest, { v, s: `${left}${sym}${right}`, p: prec }]);
        if (r) return r;
      }
    }
    return null;
  };
  return rec(items);
}

const name = (g, p) => g.names[p];
const log = (g, text) => {
  g.log.push(text);
  if (g.log.length > 40) g.log.splice(0, g.log.length - 40);
};

export function setup(players, rng = Math.random, options = {}) {
  if (players.length < 1 || players.length > 8) throw new GameError('10をつくれ！は1〜8人で遊びます');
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
  g.round = 0;
  g.scores = Object.fromEntries(g.players.map(p => [p, 0]));
  g.used = [];
  g.winners = null;
  nextRound(g, rng);
}

function nextRound(g, rng) {
  g.round++;
  let nums, sol, key;
  for (let t = 0; t < 500; t++) {
    nums = Array.from({ length: 4 }, () => Math.floor(rng() * 10));
    key = nums.slice().sort().join('');
    if (g.used.includes(key)) continue;
    sol = solve(nums);
    if (sol) break;
  }
  g.used.push(key);
  g.nums = nums;
  g.solution = sol;
  g.out = {}; // お休み（まちがえた・降参した）
  g.result = null;
  g.ticks = 0;
  const sp = CPU_SPEEDS[g.options.cpu];
  g.botAt = Object.fromEntries(g.bots.map(p => [p, sp.min + Math.floor(rng() * (sp.max - sp.min + 1))]));
  g.phase = 'solve';
}

function finishRound(g, by, expr) {
  if (by) g.scores[by]++;
  g.result = { by, expr: expr ?? g.solution, example: g.solution };
  g.phase = 'answer';
  g.ticks = 0;
  log(g, by ? `⭕ ${name(g, by)} さん: ${expr} ＝ 10` : `だれも作れず（例: ${g.solution} ＝ 10）`);
}

export function act(g, pid, action, rng = Math.random) {
  if (!g.players.includes(pid)) throw new GameError('観戦中は答えられません');
  const type = action?.type;
  if (type === 'restart') {
    if (g.phase !== 'end') throw new GameError('まだゲームの途中です');
    startGame(g, rng);
    g.seq++;
    return;
  }
  if (type === 'wait') {
    if (!g.bots.includes(pid) || g.phase === 'end') throw new GameError('今はできません');
    g.ticks++;
    g.seq++;
    return;
  }
  if (type === 'next') {
    if (g.phase !== 'answer') throw new GameError('まだ次の問題には進めません');
    g.seq++;
    if (g.round >= g.options.rounds) {
      g.phase = 'end';
      const top = Math.max(...g.players.map(p => g.scores[p]));
      g.winners = g.players.filter(p => g.scores[p] === top);
      for (const p of g.winners) g.wins[p]++;
      log(g, `🏆 ${g.winners.map(p => name(g, p)).join('・')} さんの勝ち！（${top}点）`);
      return;
    }
    nextRound(g, rng);
    return;
  }
  if (g.phase !== 'solve') throw new GameError('今は答えられません');
  if (g.out[pid]) throw new GameError('この問題はお休みです');
  if (type === 'giveup') {
    g.out[pid] = 'giveup';
    g.seq++;
    if (g.players.every(p => g.out[p])) finishRound(g, null);
    return;
  }
  if (type !== 'answer') throw new GameError('不明な操作です');
  const r = parse(action.expr);
  if (r.error) throw new GameError(r.error); // 形がおかしい式はお休みにしない（打ちまちがい）
  const want = g.nums.slice().sort().join(',');
  const got = r.digits.slice().sort().join(',');
  g.seq++;
  if (want !== got || !isTen(r.value)) {
    g.out[pid] = 'miss';
    log(g, `❌ ${name(g, pid)} さん: ${want !== got ? '数字の使い方がちがう' : '10 にならない'}（お休み）`);
    if (g.players.every(p => g.out[p])) finishRound(g, null);
    return;
  }
  finishRound(g, pid, String(action.expr).normalize('NFKC').replace(/\*/g, '×').replace(/\//g, '÷').replace(/-/g, '−').replace(/\s+/g, ''));
}

export function view(g, pid) {
  const seated = g.players.includes(pid);
  return {
    phase: g.phase,
    seq: g.seq,
    me: seated ? pid : null,
    games: g.games,
    round: g.round,
    totalRounds: g.options.rounds,
    nums: g.nums,
    out: seated ? g.out[pid] ?? null : null,
    // 答えの一例は、問題が終わってから
    result: g.phase === 'solve' ? null : g.result,
    winners: g.winners,
    log: g.log.slice(-10),
    players: g.players.map(p => ({ id: p, name: g.names[p], bot: g.bots.includes(p), score: g.scores[p], out: g.out[p] ?? null, wins: g.wins[p] })),
  };
}

// ---- CPU ----
// 決めた時間（ticks）がたったら答えを出す。最初の CPU が「考え中」で時を進める
export function bot(g, pid, rng = Math.random) {
  if (g.phase === 'answer') {
    if (g.bots[0] !== pid) return null;
    return g.ticks >= 4 ? { type: 'next' } : { type: 'wait' };
  }
  if (g.phase !== 'solve' || g.out[pid]) return null;
  if (g.ticks >= g.botAt[pid]) return { type: 'answer', expr: g.solution };
  const first = g.bots.find(p => !g.out[p]);
  return first === pid ? { type: 'wait' } : null;
}
