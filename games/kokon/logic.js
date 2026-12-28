// 古今東西ゲーム（昔からある言葉の遊び。お題に合う言葉を順番に言っていき、言えなくなったり、だぶったりしたら抜ける）
//
// 採用ルール:
//   - お題（「果物」など）が出る。手番の人はお題に合う言葉を1つ書く（20文字まで）。思いつかなければ「パス」で抜ける
//   - もう出た言葉（読みが同じものも）は自動ではずれ
//   - ほかの人が「OK」「だめ」で決める。だめが OK より多ければはずれ（同じ数ならOK）。はずれたらその回は抜ける
//   - 最後まで残った1人がその回の勝ちで1点。決めた回数（標準3回）で点の多い人の勝ち
import { GameError, shuffle } from '../../js/util.js';
import { THEMES, normalize } from './themes.js';

export const ROUND_COUNTS = [1, 3, 5];
export const MAX_LEN = 20;

export function normalizeOptions(o) {
  return { rounds: ROUND_COUNTS.includes(Number(o?.rounds)) ? Number(o.rounds) : 3 };
}

const name = (g, p) => g.names[p];
const log = (g, text) => {
  g.log.push(text);
  if (g.log.length > 40) g.log.splice(0, g.log.length - 40);
};

export function clean(s) {
  if (typeof s !== 'string') return '';
  return s.replace(/[\u0000-\u001f\u007f]/g, '').replace(/\s+/g, ' ').trim();
}

export function setup(players, rng = Math.random, options) {
  if (players.length < 2 || players.length > 8) throw new GameError('古今東西ゲームは2〜8人で遊びます');
  const ids = players.map(p => p.id);
  const g = {
    players: ids,
    names: Object.fromEntries(players.map(p => [p.id, p.name])),
    bots: players.filter(p => p.bot).map(p => p.id),
    options: normalizeOptions(options),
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
  g.round = 0;
  g.score = Object.fromEntries(g.players.map(p => [p, 0]));
  g.themeOrder = shuffle(THEMES.map((_, i) => i), rng);
  g.winners = null;
  startRound(g);
}

function startRound(g) {
  g.round++;
  g.theme = g.themeOrder[(g.round - 1) % g.themeOrder.length];
  g.used = []; // { word, by, norm }
  g.alive = Object.fromEntries(g.players.map(p => [p, true]));
  g.turn = g.players[(g.first++) % g.players.length];
  g.phase = 'say'; // say | vote | roundEnd | end
  g.pending = null; // { by, word, norm, votes: {} }
  g.roundWinner = null;
  log(g, `第${g.round}回のお題は「${THEMES[g.theme].name}」！ ${name(g, g.turn)} さんから`);
}

const aliveList = g => g.players.filter(p => g.alive[p]);

function nextTurn(g) {
  if (aliveList(g).length <= 1) {
    const w = aliveList(g)[0] ?? null;
    g.roundWinner = w;
    if (w) g.score[w]++;
    g.phase = 'roundEnd';
    log(g, w ? `🎉 ${name(g, w)} さんが最後まで残った！ +1点` : 'だれも残らなかった');
    return;
  }
  const n = g.players.length;
  const i = g.players.indexOf(g.turn);
  for (let k = 1; k <= n; k++) {
    const p = g.players[(i + k) % n];
    if (g.alive[p]) { g.turn = p; break; }
  }
  g.phase = 'say';
}

function knockOut(g, p, why) {
  g.alive[p] = false;
  log(g, `💥 ${name(g, p)} さん${why}`);
}

function voters(g) {
  return g.players.filter(p => p !== g.pending.by);
}

function closeVote(g) {
  const pend = g.pending;
  const votes = Object.values(pend.votes);
  const ng = votes.filter(v => v === 'ng').length;
  const ok = votes.length - ng;
  g.lastVote = { by: pend.by, word: pend.word, ok, ng };
  if (ng > ok) {
    knockOut(g, pend.by, `の「${pend.word}」はだめ（OK ${ok}・だめ ${ng}）`);
  } else {
    g.used.push({ word: pend.word, by: pend.by, norm: pend.norm });
    log(g, `⭕ ${name(g, pend.by)}: 「${pend.word}」`);
  }
  g.pending = null;
  nextTurn(g);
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
    if (g.phase !== 'roundEnd') throw new GameError('まだ次へは進めません');
    if (g.round >= g.options.rounds) finish(g);
    else startRound(g);
    return;
  }
  if (type === 'vote') {
    if (g.phase !== 'vote') throw new GameError('いまは決めるときではありません');
    if (pid === g.pending.by) throw new GameError('自分の言葉には投票できません');
    if (g.pending.votes[pid]) throw new GameError('もう決めました');
    if (action.value !== 'ok' && action.value !== 'ng') throw new GameError('OK か だめ を選んでください');
    g.pending.votes[pid] = action.value;
    if (voters(g).every(p => g.pending.votes[p])) closeVote(g);
    return;
  }
  if (g.phase !== 'say') throw new GameError('いまは言えません');
  if (g.turn !== pid) throw new GameError('あなたの番ではありません');
  if (type === 'pass') {
    knockOut(g, pid, 'はパスして抜けた');
    nextTurn(g);
    return;
  }
  if (type !== 'say') throw new GameError('その操作はできません');
  const word = clean(action.word);
  if (!word) throw new GameError('言葉を書いてください');
  if ([...word].length > MAX_LEN) throw new GameError(`${MAX_LEN}文字までです`);
  const norm = normalize(word);
  if (!norm) throw new GameError('言葉を書いてください');
  if (g.used.some(u => u.norm === norm)) {
    g.lastVote = { by: pid, word, dup: true };
    knockOut(g, pid, `の「${word}」はもう出ていた`);
    nextTurn(g);
    return;
  }
  g.pending = { by: pid, word, norm, votes: {} };
  g.phase = 'vote';
}

function finish(g) {
  g.phase = 'end';
  const top = Math.max(...g.players.map(p => g.score[p]));
  g.winners = g.players.filter(p => g.score[p] === top);
  for (const p of g.winners) g.wins[p]++;
  log(g, `🏆 ${g.winners.map(p => name(g, p)).join('・')} さんの勝ち！（${top}点）`);
}

export function view(g, pid) {
  const me = g.players.includes(pid) ? pid : null;
  return {
    phase: g.phase,
    games: g.games,
    round: g.round,
    rounds: g.options.rounds,
    me,
    theme: THEMES[g.theme].name,
    turn: g.turn,
    used: g.used.map(u => ({ word: u.word, by: u.by })),
    pending: g.pending ? { by: g.pending.by, word: g.pending.word, voted: Object.keys(g.pending.votes), myVote: me ? g.pending.votes[me] ?? null : null } : null,
    lastVote: g.lastVote ? { ...g.lastVote } : null,
    roundWinner: g.roundWinner,
    winners: g.winners,
    log: g.log.slice(-10),
    players: g.players.map(p => ({ id: p, name: g.names[p], bot: g.bots.includes(p), alive: g.alive[p], score: g.score[p], wins: g.wins[p] })),
  };
}

export function bot(g, pid, rng = Math.random) {
  if (g.phase === 'vote') {
    if (pid === g.pending.by || g.pending.votes[pid]) return null;
    const known = THEMES[g.theme].words.some(w => normalize(w) === g.pending.norm);
    // 知っている言葉は OK。知らない言葉もたいていは OK にする（人の答えをむやみに止めない）
    return { type: 'vote', value: known || rng() < 0.85 ? 'ok' : 'ng' };
  }
  if (g.phase === 'say' && g.turn === pid) {
    const used = new Set(g.used.map(u => u.norm));
    const left = THEMES[g.theme].words.filter(w => !used.has(normalize(w)));
    // 言葉が少なくなるほど思いつきにくい
    const total = THEMES[g.theme].words.length;
    if (!left.length || rng() < 0.15 * (1 - left.length / total)) return { type: 'pass' };
    return { type: 'say', word: left[Math.floor(rng() * left.length)] };
  }
  return null;
}
