// おぼえてリレー（オリジナルの協力ゲーム。光った順番を全員で覚え、1つずつリレーで答える）
//
// 採用ルール:
//   - 色のボタン（4色。ロビーで6色）が順に光る。全員が「覚えた！」を押したら答える番
//   - 答えは1つずつのリレー。1つ目は1番目の人、2つ目は次の人…と順番に、光った色を押していく（人数より長ければまた1番目の人から）
//   - 最後まで正しく押せたらクリア。光る数が1つ増えて、次の回へ（前の並びのうしろに1つ足される）
//   - まちがえるとチームのライフが1つ減り、同じ並びをもう一度見てやり直す。ライフがなくなったら終わり
//   - いくつの長さまでクリアできたかがチームの記録
import { GameError } from '../../js/util.js';

export const COLOR_COUNTS = [4, 6];
export const LIVES = 3;
export const START_LEN = 3;

export function normalizeOptions(o) {
  return { colors: COLOR_COUNTS.includes(Number(o?.colors)) ? Number(o.colors) : 4 };
}

const name = (g, p) => g.names[p];
const log = (g, text) => {
  g.log.push(text);
  if (g.log.length > 40) g.log.splice(0, g.log.length - 40);
};

export function setup(players, rng = Math.random, options = {}) {
  if (players.length < 1 || players.length > 8) throw new GameError('おぼえてリレーは1〜8人で遊びます');
  const ids = players.map(p => p.id);
  const g = {
    players: ids,
    names: Object.fromEntries(players.map(p => [p.id, p.name])),
    bots: players.filter(p => p.bot).map(p => p.id),
    options: normalizeOptions(options),
    best: 0, // これまでの最高記録（同じメンバーで）
    games: 0,
    log: [],
    seq: 0,
  };
  startGame(g, rng);
  return g;
}

function startGame(g, rng) {
  g.games++;
  g.pattern = Array.from({ length: START_LEN }, () => Math.floor(rng() * g.options.colors));
  g.lives = LIVES;
  g.cleared = 0;
  g.offset = 0; // 何人目から答えはじめるか（回ごとにずらす）
  g.miss = null;
  beginShow(g);
}

function beginShow(g) {
  g.phase = 'show';
  g.ready = Object.fromEntries(g.players.map(p => [p, false]));
  g.pos = 0;
  g.showNo = (g.showNo ?? 0) + 1;
}

export const answerer = g => g.players[(g.offset + g.pos) % g.players.length];

export function act(g, pid, action, rng = Math.random) {
  if (!g.players.includes(pid)) throw new GameError('観戦中は答えられません');
  const type = action?.type;
  if (type === 'restart') {
    if (g.phase !== 'end') throw new GameError('まだ続いています');
    startGame(g, rng);
    g.seq++;
    return;
  }
  if (type === 'ready') {
    if (g.phase !== 'show') throw new GameError('今は見る時間ではありません');
    g.ready[pid] = true;
    g.seq++;
    if (g.players.every(p => g.ready[p])) g.phase = 'input';
    return;
  }
  if (type !== 'press') throw new GameError('不明な操作です');
  if (g.phase !== 'input') throw new GameError('まだ答える時間ではありません');
  if (answerer(g) !== pid) throw new GameError('あなたの番ではありません');
  const c = action.color;
  if (!Number.isInteger(c) || c < 0 || c >= g.options.colors) throw new GameError('その色はありません');
  g.seq++;
  if (c !== g.pattern[g.pos]) {
    g.lives--;
    g.miss = { by: pid, pos: g.pos, pressed: c, right: g.pattern[g.pos] };
    log(g, `💥 ${name(g, pid)} さんが ${g.pos + 1}つ目をまちがえた（残りライフ ${g.lives}）`);
    if (g.lives <= 0) {
      g.phase = 'end';
      g.best = Math.max(g.best, g.cleared);
      log(g, `おしまい。チームの記録は ${g.cleared}個`);
      return;
    }
    beginShow(g);
    return;
  }
  g.miss = null;
  g.pos++;
  if (g.pos >= g.pattern.length) {
    g.cleared = g.pattern.length;
    g.best = Math.max(g.best, g.cleared);
    log(g, `✨ ${g.cleared}個クリア！`);
    g.pattern.push(Math.floor(rng() * g.options.colors));
    g.offset = (g.offset + 1) % g.players.length;
    beginShow(g);
  }
}

export function view(g, pid) {
  const showing = g.phase === 'show' || g.phase === 'end';
  return {
    phase: g.phase,
    seq: g.seq,
    me: g.players.includes(pid) ? pid : null,
    games: g.games,
    colors: g.options.colors,
    length: g.pattern.length,
    // 並びは見る時間（と終わったあと）だけ。答えている間は、もう答えたところまで
    pattern: showing ? g.pattern : g.pattern.slice(0, g.pos),
    showNo: g.showNo,
    pos: g.pos,
    answerer: g.phase === 'input' ? answerer(g) : null,
    lives: g.lives,
    cleared: g.cleared,
    best: g.best,
    miss: g.miss,
    log: g.log.slice(-10),
    players: g.players.map(p => ({ id: p, name: g.names[p], bot: g.bots.includes(p), ready: g.ready[p] })),
  };
}

// ---- CPU ----
// 見る時間はすぐ「覚えた」。答えるときは、長い並びほど少しずつまちがえやすい
export function bot(g, pid, rng = Math.random) {
  if (g.phase === 'show') return g.ready[pid] ? null : { type: 'ready' };
  if (g.phase !== 'input' || answerer(g) !== pid) return null;
  const right = g.pattern[g.pos];
  const err = Math.min(0.4, 0.004 * g.pattern.length * g.pattern.length);
  if (rng() < err) return { type: 'press', color: (right + 1 + Math.floor(rng() * (g.options.colors - 1))) % g.options.colors };
  return { type: 'press', color: right };
}
