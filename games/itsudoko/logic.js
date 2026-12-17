// いつどこで作文（昔からある「いつ・どこで・だれが・なにをした」の言葉遊びに、投票の点数をつけたもの）
//
// 採用ルール:
//   - 毎回、全員が「いつ」「どこで」「だれが」「なにをした」の4つの言葉をこっそり書く（1つ20文字まで）
//   - 全員が書いたら、4つの部分を人どうしで混ぜて、人数分のへんてこな文をつくる（なるべく1つの文に同じ人の言葉が重ならないように）
//   - だれの言葉かは伏せたまま、いちばん面白い文に1票ずつ投票する（自分の言葉が入った文にも入れてよい）
//   - 票が入った文の言葉を書いた人は、1票ごとに1点（自分で入れた票は自分の点にならない）
//   - 決めた回数（標準3回）で点の多い人の勝ち
import { GameError, shuffle } from '../../js/util.js';

export const PARTS = [
  { id: 'when', label: 'いつ', example: 'きのうの夜' },
  { id: 'where', label: 'どこで', example: '学校の屋上で' },
  { id: 'who', label: 'だれが', example: '校長先生が' },
  { id: 'what', label: 'なにをした', example: 'おどりだした' },
];
export const MAX_LEN = 20;
export const ROUND_COUNTS = [1, 2, 3, 4, 5];

// CPU とおまかせボタン用の言葉
export const WORDS = {
  when: ['きのうの夜', '朝ごはんのあと', '100年前', 'お正月に', '真夜中の3時に', '夏休みの最後の日', '雨の日に', '誕生日に', '昼休みに', 'いまから5分後', '満月の夜', '運動会の朝', '冬の寒い日に', '寝る直前に', '宇宙人が来た日'],
  where: ['学校の屋上で', 'コンビニで', 'お風呂で', '月の上で', '駅のホームで', '海の底で', '動物園で', '台所で', '富士山のてっぺんで', 'エレベーターの中で', '図書館で', 'おばあちゃんの家で', '遊園地で', '畑のまん中で', '雲の上で'],
  who: ['校長先生が', 'となりのネコが', 'お父さんが', 'ロボットが', '王様が', '忍者が', 'ペンギンが', '赤ちゃんが', 'おまわりさんが', 'かっぱが', 'お医者さんが', 'うちの犬が', '宇宙飛行士が', 'カブトムシが', 'おすもうさんが'],
  what: ['おどりだした', '大声で歌った', 'プリンを100個食べた', '空を飛んだ', '昼寝をした', 'けんかした', '泣きながら笑った', '逆立ちした', 'ラーメンを作った', '告白した', '迷子になった', '手品をした', 'くしゃみをした', '宝物を見つけた', 'かくれんぼした'],
};

export function normalizeOptions(o) {
  return { rounds: ROUND_COUNTS.includes(Number(o?.rounds)) ? Number(o.rounds) : 3 };
}

const name = (g, p) => g.names[p];
const log = (g, text) => {
  g.log.push(text);
  if (g.log.length > 40) g.log.splice(0, g.log.length - 40);
};

export function cleanWord(s) {
  if (typeof s !== 'string') return '';
  return s.replace(/[\u0000-\u001f\u007f]/g, '').replace(/\s+/g, ' ').trim();
}

export function setup(players, rng = Math.random, options) {
  if (players.length < 3 || players.length > 8) throw new GameError('いつどこで作文は3〜8人で遊びます');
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
  startGame(g);
  return g;
}

function startGame(g) {
  g.games++;
  g.round = 0;
  g.score = Object.fromEntries(g.players.map(p => [p, 0]));
  g.history = [];
  g.winners = null;
  startRound(g);
}

function startRound(g) {
  g.round++;
  g.phase = 'write';
  g.entries = {}; // pid -> { when, where, who, what }
  g.sentences = null; // [{ when: pid, where: pid, who: pid, what: pid }]
  g.votes = {}; // pid -> index
  g.gained = null;
}

// 文の組み合わせ: 部分ごとに人を並べ替え、1つの文に同じ人が重なる数がいちばん少ないものを選ぶ
export function mixSentences(players, rng) {
  const n = players.length;
  let best = null, bestBad = Infinity;
  for (let t = 0; t < 60 && bestBad > 0; t++) {
    const cols = PARTS.map(() => shuffle(players, rng));
    const sentences = Array.from({ length: n }, (_, i) => Object.fromEntries(PARTS.map((p, k) => [p.id, cols[k][i]])));
    const bad = sentences.reduce((s, x) => s + (PARTS.length - new Set(Object.values(x)).size), 0);
    if (bad < bestBad) { bestBad = bad; best = sentences; }
  }
  return best;
}

export function act(g, pid, action, rng = Math.random) {
  if (!g.players.includes(pid)) throw new GameError('参加者ではありません');
  const type = action?.type;
  if (type === 'restart') {
    if (g.phase !== 'end') throw new GameError('まだ途中です');
    startGame(g);
    log(g, `第${g.games}戦を始めます`);
    return;
  }
  if (type === 'write') {
    if (g.phase !== 'write') throw new GameError('いまは書くときではありません');
    if (g.entries[pid]) throw new GameError('もう書きました');
    const entry = {};
    for (const p of PARTS) {
      const w = cleanWord(action[p.id]);
      if (!w) throw new GameError(`「${p.label}」を書いてください`);
      if ([...w].length > MAX_LEN) throw new GameError(`「${p.label}」は${MAX_LEN}文字までです`);
      entry[p.id] = w;
    }
    g.entries[pid] = entry;
    if (g.players.every(p => g.entries[p])) {
      g.sentences = mixSentences(g.players, rng);
      g.phase = 'vote';
    }
    return;
  }
  if (type === 'vote') {
    if (g.phase !== 'vote') throw new GameError('いまは投票のときではありません');
    if (g.votes[pid] !== undefined) throw new GameError('もう投票しました');
    const i = action.index;
    if (!Number.isInteger(i) || i < 0 || i >= g.sentences.length) throw new GameError('文を選んでください');
    g.votes[pid] = i;
    if (g.players.every(p => g.votes[p] !== undefined)) closeVote(g);
    return;
  }
  if (type === 'next') {
    if (g.phase !== 'result') throw new GameError('まだ次へは進めません');
    if (g.round >= g.options.rounds) finish(g);
    else startRound(g);
    return;
  }
  throw new GameError('その操作はできません');
}

export function sentenceText(g, s) {
  return PARTS.map(p => g.entries[s[p.id]][p.id]).join('　');
}

function closeVote(g) {
  const gained = Object.fromEntries(g.players.map(p => [p, 0]));
  for (const [voter, i] of Object.entries(g.votes)) {
    const s = g.sentences[i];
    for (const p of PARTS) if (s[p.id] !== voter) gained[s[p.id]]++;
  }
  for (const p of g.players) g.score[p] += gained[p];
  g.gained = gained;
  g.phase = 'result';
  const counts = g.sentences.map((_, i) => Object.values(g.votes).filter(v => v === i).length);
  const top = Math.max(...counts);
  const best = g.sentences.findIndex((_, i) => counts[i] === top);
  g.history.push({ round: g.round, text: sentenceText(g, g.sentences[best]), votes: top });
  log(g, `第${g.round}回のいちばん: 「${sentenceText(g, g.sentences[best])}」（${top}票）`);
}

function finish(g) {
  g.phase = 'end';
  const top = Math.max(...g.players.map(p => g.score[p]));
  g.winners = g.players.filter(p => g.score[p] === top);
  for (const p of g.winners) g.wins[p]++;
  log(g, `🏆 ${g.winners.map(p => name(g, p)).join('・')} さんの勝ち！`);
}

export function view(g, pid) {
  const me = g.players.includes(pid) ? pid : null;
  const open = g.phase === 'result' || g.phase === 'end';
  const v = {
    phase: g.phase,
    games: g.games,
    round: g.round,
    rounds: g.options.rounds,
    me,
    log: g.log.slice(-10),
    history: g.history.slice(),
    winners: g.winners,
    myEntry: me && g.entries[me] ? { ...g.entries[me] } : null,
    myVote: me && g.votes[me] !== undefined ? g.votes[me] : null,
    players: g.players.map(p => ({
      id: p,
      name: g.names[p],
      bot: g.bots.includes(p),
      score: g.score[p],
      wins: g.wins[p],
      wrote: !!g.entries[p],
      voted: g.votes[p] !== undefined,
      gained: g.gained ? g.gained[p] : null,
    })),
    sentences: null,
  };
  if (g.sentences && g.phase !== 'end') {
    v.sentences = g.sentences.map((s, i) => ({
      parts: PARTS.map(p => g.entries[s[p.id]][p.id]),
      authors: open ? PARTS.map(p => s[p.id]) : null,
      votes: open ? Object.values(g.votes).filter(x => x === i).length : null,
      voters: open ? g.players.filter(p => g.votes[p] === i) : null,
    }));
  }
  return v;
}

export function bot(g, pid, rng = Math.random) {
  const pick = list => list[Math.floor(rng() * list.length)];
  if (g.phase === 'write' && !g.entries[pid]) {
    return { type: 'write', ...Object.fromEntries(PARTS.map(p => [p.id, pick(WORDS[p.id])])) };
  }
  if (g.phase === 'vote' && g.votes[pid] === undefined) {
    // 自分の言葉が少ない文を選びがち（同じなら気まぐれ）
    const own = g.sentences.map(s => PARTS.filter(p => s[p.id] === pid).length);
    const min = Math.min(...own);
    const pool = g.sentences.map((_, i) => i).filter(i => own[i] === min);
    return { type: 'vote', index: pick(pool) };
  }
  if (g.phase === 'result' && g.bots.length === g.players.length) return { type: 'next' };
  return null;
}
