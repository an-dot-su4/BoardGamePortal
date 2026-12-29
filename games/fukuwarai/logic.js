// 福笑い（お正月の昔からの遊び。目かくしをして、顔のりんかくの上にまゆ・目・鼻・口を置いていく）
//
// 採用ルール（画面で遊べるようにしたもの）:
//   - 毎回、顔のりんかくが1つ出る。全員が同時に、決まった順番（右まゆ→左まゆ→右目→左目→鼻→口）でパーツを置く場所を押す
//   - 置いたパーツは自分にも見えない（目かくし）。だれがどこに置いたかも、全員が置き終わるまで見えない
//   - 全員が置き終わったら、みんなの顔を見せ合う。もとの場所に近いほど点が高い（1つ10点・6つで60点）
//   - 決めた回数（標準3回・顔は毎回ちがう）で合計点がいちばん多い人の勝ち
import { GameError, shuffle } from '../../js/util.js';

export const PARTS = [
  { id: 'browR', label: '右まゆ' },
  { id: 'browL', label: '左まゆ' },
  { id: 'eyeR', label: '右目' },
  { id: 'eyeL', label: '左目' },
  { id: 'nose', label: '鼻' },
  { id: 'mouth', label: '口' },
];
// 顔ごとの、パーツのもとの場所（0〜1。左上が 0,0）。右・左は顔から見て
export const FACES = [
  { id: 'otafuku', name: 'おたふく', target: { browR: [0.33, 0.36], browL: [0.67, 0.36], eyeR: [0.34, 0.46], eyeL: [0.66, 0.46], nose: [0.5, 0.58], mouth: [0.5, 0.72] } },
  { id: 'neko', name: 'ねこ', target: { browR: [0.32, 0.4], browL: [0.68, 0.4], eyeR: [0.33, 0.5], eyeL: [0.67, 0.5], nose: [0.5, 0.62], mouth: [0.5, 0.72] } },
  { id: 'oni', name: 'おに', target: { browR: [0.34, 0.33], browL: [0.66, 0.33], eyeR: [0.35, 0.43], eyeL: [0.65, 0.43], nose: [0.5, 0.56], mouth: [0.5, 0.71] } },
  { id: 'tako', name: 'たこ', target: { browR: [0.36, 0.3], browL: [0.64, 0.3], eyeR: [0.37, 0.4], eyeL: [0.63, 0.4], nose: [0.5, 0.5], mouth: [0.5, 0.6] } },
];
export const ROUND_COUNTS = [1, 3, 4];

export function normalizeOptions(o) {
  return { rounds: ROUND_COUNTS.includes(Number(o?.rounds)) ? Number(o.rounds) : 3 };
}

const name = (g, p) => g.names[p];
const log = (g, text) => {
  g.log.push(text);
  if (g.log.length > 30) g.log.splice(0, g.log.length - 30);
};

// 1つのパーツの点（もとの場所からの近さ。0〜10）
export function partScore(pos, target) {
  const d = Math.hypot(pos[0] - target[0], pos[1] - target[1]);
  return Math.max(0, Math.round(10 - d * 50));
}

export function setup(players, rng = Math.random, options) {
  if (players.length < 1 || players.length > 8) throw new GameError('福笑いは1〜8人で遊びます');
  const ids = players.map(p => p.id);
  const g = {
    players: ids,
    names: Object.fromEntries(players.map(p => [p.id, p.name])),
    bots: players.filter(p => p.bot).map(p => p.id),
    options: normalizeOptions(options),
    wins: Object.fromEntries(ids.map(p => [p, 0])),
    games: 0,
    log: [],
  };
  startGame(g, rng);
  return g;
}

function startGame(g, rng) {
  g.games++;
  g.round = 0;
  g.total = Object.fromEntries(g.players.map(p => [p, 0]));
  g.faceOrder = shuffle(FACES.map((_, i) => i), rng);
  g.history = [];
  g.winners = null;
  startRound(g);
}

function startRound(g) {
  g.round++;
  g.face = g.faceOrder[(g.round - 1) % g.faceOrder.length];
  g.placed = Object.fromEntries(g.players.map(p => [p, []])); // [[x, y], ...] PARTS の順
  g.phase = 'place';
  g.scores = null;
  log(g, `第${g.round}回の顔は「${FACES[g.face].name}」`);
}

export function act(g, pid, action, rng = Math.random) {
  if (!g.players.includes(pid)) throw new GameError('参加者ではありません');
  const type = action?.type;
  if (type === 'restart') {
    if (g.phase !== 'end') throw new GameError('まだ途中です');
    startGame(g, rng);
    return;
  }
  if (type === 'next') {
    if (g.phase !== 'reveal') throw new GameError('まだ次へは進めません');
    if (g.round >= g.options.rounds) finish(g);
    else startRound(g);
    return;
  }
  if (type !== 'place') throw new GameError('その操作はできません');
  if (g.phase !== 'place') throw new GameError('いまは置けません');
  const mine = g.placed[pid];
  if (mine.length >= PARTS.length) throw new GameError('もう全部置きました');
  const { x, y } = action;
  if (typeof x !== 'number' || typeof y !== 'number' || !Number.isFinite(x) || !Number.isFinite(y) || x < 0 || x > 1 || y < 0 || y > 1) throw new GameError('顔の上を押してください');
  mine.push([Math.round(x * 1000) / 1000, Math.round(y * 1000) / 1000]);
  if (g.players.every(p => g.placed[p].length === PARTS.length)) reveal(g);
}

function reveal(g) {
  const face = FACES[g.face];
  g.scores = {};
  for (const p of g.players) {
    const each = PARTS.map((part, k) => partScore(g.placed[p][k], face.target[part.id]));
    const sum = each.reduce((a, b) => a + b, 0);
    g.scores[p] = { each, sum };
    g.total[p] += sum;
  }
  const best = Math.max(...g.players.map(p => g.scores[p].sum));
  const top = g.players.filter(p => g.scores[p].sum === best);
  g.history.push({ round: g.round, face: face.name, top, best });
  g.phase = 'reveal';
  log(g, `😂 みんなの顔ができた！ いちばんは ${top.map(p => name(g, p)).join('・')} さん（${best}点）`);
}

function finish(g) {
  g.phase = 'end';
  const top = Math.max(...g.players.map(p => g.total[p]));
  g.winners = g.players.filter(p => g.total[p] === top);
  for (const p of g.winners) g.wins[p]++;
  log(g, `🏆 ${g.winners.map(p => name(g, p)).join('・')} さんの勝ち！（${top}点）`);
}

export function view(g, pid) {
  const me = g.players.includes(pid) ? pid : null;
  const open = g.phase !== 'place';
  return {
    phase: g.phase,
    games: g.games,
    round: g.round,
    rounds: g.options.rounds,
    me,
    face: FACES[g.face].id,
    faceName: FACES[g.face].name,
    target: open ? { ...FACES[g.face].target } : null,
    myCount: me ? g.placed[me].length : 0, // 置いた場所は自分にも見せない（目かくし）
    winners: g.winners,
    history: g.history.map(x => ({ ...x, top: x.top.slice() })),
    log: g.log.slice(-8),
    players: g.players.map(p => ({
      id: p,
      name: g.names[p],
      bot: g.bots.includes(p),
      count: g.placed[p].length,
      placed: open ? g.placed[p].map(xy => xy.slice()) : null,
      score: open && g.scores ? { each: g.scores[p].each.slice(), sum: g.scores[p].sum } : null,
      total: g.total[p],
      wins: g.wins[p],
    })),
  };
}

// CPU は「だいたいこのへん」と、ずれながら置く
export function bot(g, pid, rng = Math.random) {
  if (g.phase !== 'place') return null;
  const k = g.placed[pid].length;
  if (k >= PARTS.length) return null;
  const t = FACES[g.face].target[PARTS[k].id];
  const noise = () => (rng() + rng() + rng() - 1.5) * 0.12;
  const clamp = v => Math.max(0, Math.min(1, v));
  return { type: 'place', x: clamp(t[0] + noise()), y: clamp(t[1] + noise()) };
}
