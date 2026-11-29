// NGワードゲーム（会話の遊び。自分にだけ見えない「NGワード」をうっかり言ったらアウト）
//
// 採用ルール:
//   - 各自に NGワードが1つずつ配られる。ほかの人の NGワードは見えるが、自分のものだけは見えない
//   - お題をきっかけに、この画面のチャットで自由におしゃべりする（部屋の共通チャットはゲーム中は止まる）
//   - 自分の NGワードを書きこんだらアウト（ひらがな・カタカナ・漢字・言いかえも自動で見つける）
//     アウトになっても会話は続けてよい（ほかの人に言わせるのを手伝える）
//   - 最後の1人になるか、決めた発言数（標準60）に届いたら終わり。残っていた人の勝ち
import { GameError, shuffle } from '../../js/util.js';
import { TOPICS, WORDS } from './words.js';

export const LIMITS = [30, 60, 100];
const MAX_LEN = 80;
const KEEP = 80; // 残しておく発言の数

export function normalizeOptions(o) {
  return { limit: LIMITS.includes(Number(o?.limit)) ? Number(o.limit) : 60 };
}

// 比べるための形（全角半角・大文字小文字・カタカナとひらがなをそろえ、空白を取る）
export function norm(s) {
  return String(s).normalize('NFKC').toLowerCase()
    .replace(/[ァ-ヶ]/g, c => String.fromCharCode(c.charCodeAt(0) - 0x60))
    .replace(/\s+/g, '');
}
export const hits = (text, word) => word.forms.some(f => norm(text).includes(norm(f)));

const name = (g, p) => g.names[p];

export function setup(players, rng = Math.random, options = {}) {
  if (players.length < 2 || players.length > 8) throw new GameError('NGワードゲームは2〜8人で遊びます');
  const ids = players.map(p => p.id);
  const g = {
    players: ids,
    names: Object.fromEntries(players.map(p => [p.id, p.name])),
    options: normalizeOptions(options),
    wins: Object.fromEntries(ids.map(p => [p, 0])),
    games: 0,
    seq: 0,
  };
  startGame(g, rng);
  return g;
}

function startGame(g, rng) {
  g.games++;
  const words = shuffle(WORDS.map((_, i) => i), rng).slice(0, g.players.length);
  g.word = Object.fromEntries(g.players.map((p, i) => [p, words[i]]));
  g.topic = TOPICS[Math.floor(rng() * TOPICS.length)];
  g.out = {};
  g.msgs = [];
  g.count = 0;
  g.phase = 'talk';
  g.winners = null;
}

export function canChat(g) {
  return g.phase !== 'talk';
}

export function act(g, pid, action, rng = Math.random) {
  if (!g.players.includes(pid)) throw new GameError('観戦中は話せません');
  const type = action?.type;
  if (type === 'restart') {
    if (g.phase !== 'end') throw new GameError('まだゲームの途中です');
    startGame(g, rng);
    g.seq++;
    return;
  }
  if (type === 'topic') {
    if (g.phase !== 'talk') throw new GameError('今はお題を変えられません');
    const others = TOPICS.filter(t => t !== g.topic);
    g.topic = others[Math.floor(rng() * others.length)];
    g.msgs.push({ n: ++g.count, by: null, text: `${name(g, pid)} さんがお題を変えました: 「${g.topic}」`, sys: true });
    g.count--; // お知らせは発言数に数えない
    trim(g);
    g.seq++;
    return;
  }
  if (type !== 'say') throw new GameError('不明な操作です');
  if (g.phase !== 'talk') throw new GameError('今は話せません');
  if (typeof action.text !== 'string') throw new GameError('文字を入れてください');
  const text = action.text.replace(/[\u0000-\u001f\u007f]/g, ' ').trim();
  if (!text) throw new GameError('文字を入れてください');
  if (text.length > MAX_LEN) throw new GameError(`${MAX_LEN}文字までにしてください`);
  const msg = { n: ++g.count, by: pid, text };
  if (!g.out[pid] && hits(text, WORDS[g.word[pid]])) {
    g.out[pid] = g.count;
    msg.hit = WORDS[g.word[pid]].show;
  }
  g.msgs.push(msg);
  trim(g);
  g.seq++;
  const alive = g.players.filter(p => !g.out[p]);
  if (alive.length <= 1 || g.count >= g.options.limit) {
    g.phase = 'end';
    g.winners = alive;
    for (const p of alive) g.wins[p]++;
  }
}

function trim(g) {
  if (g.msgs.length > KEEP) g.msgs.splice(0, g.msgs.length - KEEP);
}

export function view(g, pid) {
  const end = g.phase === 'end';
  return {
    phase: g.phase,
    seq: g.seq,
    me: g.players.includes(pid) ? pid : null,
    games: g.games,
    topic: g.topic,
    count: g.count,
    limit: g.options.limit,
    msgs: g.msgs,
    winners: g.winners,
    players: g.players.map(p => ({
      id: p,
      name: g.names[p],
      wins: g.wins[p],
      out: !!g.out[p],
      // 自分の NGワードは、アウトになるか終わるまで見せない
      word: p !== pid || g.out[p] || end ? WORDS[g.word[p]].show : null,
    })),
  };
}
