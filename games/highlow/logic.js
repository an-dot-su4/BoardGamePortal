// ハイ＆ロー（昔からあるトランプの当てっこ遊びを、みんなで同時に遊ぶ押し引きゲームにしたもの）
//
// 採用ルール:
//   - 52枚（A=1 … K=13）。1回ごとに1枚めくって始める
//   - 全員がこっそり「⬆ 高い」「⬇ 低い」「🏠 降りる」を選ぶ。そろったら次の札をめくる
//   - 当たれば「たまり」に点が入る。点は当てにくい予想ほど大きい（12 ÷ 当たりになる数の種類。少なくとも1点）
//     例: 7のあと「高い」（8〜Kの6種類）は2点、2のあと「低い」（Aだけ）は12点
//   - はずれたら、その回のたまりは消えて休み。同じ数が出たら当たりでもはずれでもなく、たまりはそのまま
//   - 降りると、たまりを自分の点にしてその回は休み。全員が休みになったらその回は終わり
//   - 決めた回数（標準5回）で合計点がいちばん多い人の勝ち
import { GameError, shuffle } from '../../js/util.js';

export const ROUND_COUNTS = [3, 5, 8];
export const LABEL = n => ({ 1: 'A', 11: 'J', 12: 'Q', 13: 'K' })[n] ?? String(n);

export function normalizeOptions(o) {
  return { rounds: ROUND_COUNTS.includes(Number(o?.rounds)) ? Number(o.rounds) : 5 };
}

// いまの札 n のあと、予想 dir が当たったときの点
export function gainOf(n, dir) {
  const ways = dir === 'high' ? 13 - n : n - 1;
  return ways <= 0 ? 0 : Math.max(1, Math.round(12 / ways));
}

const name = (g, p) => g.names[p];
const log = (g, text) => {
  g.log.push(text);
  if (g.log.length > 40) g.log.splice(0, g.log.length - 40);
};
const SUITS = ['S', 'H', 'D', 'C'];
const newDeck = rng => shuffle(SUITS.flatMap(s => Array.from({ length: 13 }, (_, i) => s + (i + 1))), rng);
export const rankOf = id => Number(id.slice(1));

export function setup(players, rng = Math.random, options) {
  if (players.length < 1 || players.length > 8) throw new GameError('ハイ＆ローは1〜8人で遊びます');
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
  g.deck = newDeck(rng);
  g.used = [];
  g.winners = null;
  startRound(g, rng);
}

function draw(g, rng) {
  if (!g.deck.length) {
    g.deck = newDeck(rng);
    g.used = [];
    log(g, '🔀 山札がなくなったので、全部混ぜ直した');
  }
  const c = g.deck.shift();
  g.used.push(c);
  return c;
}

function startRound(g, rng) {
  g.round++;
  g.phase = 'guess';
  g.row = [draw(g, rng)]; // この回にめくった札
  g.pot = Object.fromEntries(g.players.map(p => [p, 0]));
  g.state = Object.fromEntries(g.players.map(p => [p, 'in'])); // in | banked | bust
  g.choice = {};
  g.lastFlip = null;
  g.roundGain = Object.fromEntries(g.players.map(p => [p, 0]));
  log(g, `第${g.round}回: 最初の札は ${LABEL(rankOf(g.row[0]))}`);
}

const active = g => g.players.filter(p => g.state[p] === 'in');
export const current = g => rankOf(g.row[g.row.length - 1]);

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
    else startRound(g, rng);
    return;
  }
  if (type !== 'choose') throw new GameError('その操作はできません');
  if (g.phase !== 'guess') throw new GameError('いまは選べません');
  if (g.state[pid] !== 'in') throw new GameError('この回はもう休みです');
  const c = action.choice;
  if (!['high', 'low', 'bank'].includes(c)) throw new GameError('⬆・⬇・🏠 から選んでください');
  if (c !== 'bank' && gainOf(current(g), c) === 0) throw new GameError(`${LABEL(current(g))} より${c === 'high' ? '高い' : '低い'}数はありません`);
  g.choice[pid] = c; // そろうまでは選び直せる
  if (active(g).every(p => g.choice[p])) resolve(g, rng);
}

function resolve(g, rng) {
  const prev = current(g);
  // 先に降りる人を片づける
  for (const p of active(g)) {
    if (g.choice[p] === 'bank') {
      g.state[p] = 'banked';
      g.total[p] += g.pot[p];
      g.roundGain[p] = g.pot[p];
      log(g, `🏠 ${name(g, p)} さんが降りて ${g.pot[p]}点`);
    }
  }
  const guessers = active(g);
  const results = {};
  if (guessers.length) {
    const card = draw(g, rng);
    g.row.push(card);
    const n = rankOf(card);
    for (const p of guessers) {
      const dir = g.choice[p];
      if (n === prev) results[p] = 'same';
      else if ((dir === 'high') === (n > prev)) {
        const gain = gainOf(prev, dir);
        g.pot[p] += gain;
        results[p] = `+${gain}`;
      } else {
        results[p] = 'bust';
        g.state[p] = 'bust';
        g.pot[p] = 0;
      }
    }
    const busted = guessers.filter(p => results[p] === 'bust');
    log(g, `🂠 ${LABEL(prev)} → ${LABEL(n)}${n === prev ? '（同じ数）' : ''}${busted.length ? `　💥 ${busted.map(p => name(g, p)).join('・')}` : ''}`);
  }
  g.lastFlip = { choice: { ...g.choice }, results };
  g.choice = {};
  if (!active(g).length) {
    g.phase = 'roundEnd';
    log(g, `第${g.round}回おわり`);
  }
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
  const counts = {};
  for (const id of g.deck) counts[rankOf(id)] = (counts[rankOf(id)] || 0) + 1;
  return {
    phase: g.phase,
    games: g.games,
    round: g.round,
    rounds: g.options.rounds,
    me,
    row: g.row.slice(),
    current: current(g),
    deckCount: g.deck.length,
    remaining: counts, // 山に残っている数ごとの枚数（めくった札は全員が見ているので公開）
    myChoice: me ? g.choice[me] ?? null : null,
    lastFlip: g.lastFlip ? { choice: { ...g.lastFlip.choice }, results: { ...g.lastFlip.results } } : null,
    winners: g.winners,
    log: g.log.slice(-8),
    players: g.players.map(p => ({
      id: p,
      name: g.names[p],
      bot: g.bots.includes(p),
      total: g.total[p],
      pot: g.pot[p],
      state: g.state[p],
      chose: !!g.choice[p],
      roundGain: g.roundGain[p],
      wins: g.wins[p],
    })),
  };
}

// 山に残っている札から、当たる確率を数える
export function chance(g, dir) {
  const n = current(g);
  let win = 0, lose = 0;
  for (const id of g.deck) {
    const r = rankOf(id);
    if (r === n) continue;
    if ((dir === 'high') === (r > n)) win++; else lose++;
  }
  return win + lose ? win / (win + lose) : 0;
}

export function bot(g, pid, rng = Math.random) {
  if (g.phase !== 'guess' || g.state[pid] !== 'in' || g.choice[pid]) return null;
  const n = current(g);
  const opts = ['high', 'low'].filter(d => gainOf(n, d) > 0).map(d => ({ d, p: chance(g, d), gain: gainOf(n, d) }));
  const best = opts.sort((a, b) => b.p - a.p)[0];
  const pot = g.pot[pid];
  // 期待値: 当たれば pot+gain、はずれれば 0。降りれば pot
  const keep = best.p * (pot + best.gain) * 1.05; // 少しだけ強気
  const style = 0.85 + ((g.players.indexOf(pid) * 13) % 7) / 20; // CPU ごとの強気・弱気
  if (pot > 0 && keep * style < pot + (rng() - 0.5) * 0.6) return { type: 'choose', choice: 'bank' };
  return { type: 'choose', choice: best.d };
}
