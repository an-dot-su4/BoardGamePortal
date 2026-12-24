// かくしたのはだれ？（オリジナルの推理ゲーム。森の家で、だれが・どこに・なにを隠したのかを、質問と札の見せ合いで当てる）
//
// 採用ルール:
//   - 「だれ」6枚・「どこ」6枚・「なに」6枚。それぞれ1枚ずつ、だれにも見せずに「答え」にする。残り15枚を全員に配る
//   - 手番の人は「推理」（だれ・どこ・なにを1つずつ言う）か「告発」をする
//   - 推理: 左の人から順に、言われた札を持っていれば1枚だけ推理した人にこっそり見せる（どれを見せるかは持ち主が選ぶ）。
//     持っていなければ「ない」と言って次の人へ。だれかが見せたら、そこで終わり
//   - 告発: 答えの3枚を言う。当たれば勝ち。外れたらその人はもう勝てないが、札を見せる役は続ける
//   - 全員が外したら答えを見せて終わり
import { GameError, shuffle } from '../../js/util.js';

export const CATS = [
  { id: 'who', label: 'だれ', cards: [['neko', '🐱 ねこ'], ['inu', '🐶 いぬ'], ['usagi', '🐰 うさぎ'], ['kuma', '🐻 くま'], ['kitsune', '🦊 きつね'], ['tanuki', '🦝 たぬき']] },
  { id: 'where', label: 'どこ', cards: [['daidokoro', '🍳 台所'], ['ima', '🛋️ 居間'], ['shinshitsu', '🛏️ 寝室'], ['niwa', '🌳 庭'], ['yaneura', '🕸️ 屋根裏'], ['ofuro', '🛁 お風呂']] },
  { id: 'what', label: 'なに', cards: [['cake', '🎂 ケーキ'], ['tebukuro', '🧤 手ぶくろ'], ['ehon', '📕 絵本'], ['suzu', '🔔 すず'], ['boushi', '🎩 ぼうし'], ['mafura', '🧣 マフラー']] },
];
export const CARD_NAME = Object.fromEntries(CATS.flatMap(c => c.cards));
export const CARD_CAT = Object.fromEntries(CATS.flatMap(c => c.cards.map(([id]) => [id, c.id])));
export const ALL = CATS.flatMap(c => c.cards.map(([id]) => id));
const IDS = Object.fromEntries(CATS.map(c => [c.id, c.cards.map(([id]) => id)]));

const name = (g, p) => g.names[p];
const log = (g, text) => {
  g.log.push(text);
  if (g.log.length > 40) g.log.splice(0, g.log.length - 40);
};
const trio = t => `${CARD_NAME[t.who]}・${CARD_NAME[t.where]}・${CARD_NAME[t.what]}`;

export function setup(players, rng = Math.random) {
  if (players.length < 3 || players.length > 6) throw new GameError('かくしたのはだれ？は3〜6人で遊びます');
  const ids = players.map(p => p.id);
  const g = {
    players: ids,
    names: Object.fromEntries(players.map(p => [p.id, p.name])),
    bots: players.filter(p => p.bot).map(p => p.id),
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
  g.answer = Object.fromEntries(CATS.map(c => [c.id, IDS[c.id][Math.floor(rng() * 6)]]));
  const rest = shuffle(ALL.filter(x => !Object.values(g.answer).includes(x)), rng);
  const n = g.players.length;
  const start = g.first % n;
  g.hands = Object.fromEntries(g.players.map(p => [p, []]));
  rest.forEach((c, i) => g.hands[g.players[(start + i) % n]].push(c));
  g.turn = g.players[start];
  g.first++;
  g.phase = 'turn'; // turn | show | end
  g.out = {};
  g.history = []; // { asker, ask, passes: [], refuter, shown(秘密) }
  g.pending = null; // show のとき: { asker, ask, passes, refuter }
  g.seen = Object.fromEntries(g.players.map(p => [p, []])); // 自分に見せられた札 { card, from }
  g.winner = null;
  log(g, `第${g.games}戦: ${name(g, g.turn)} さんから`);
}

function nextTurn(g) {
  const n = g.players.length;
  let i = g.players.indexOf(g.turn);
  for (let k = 1; k <= n; k++) {
    const p = g.players[(i + k) % n];
    if (!g.out[p]) { g.turn = p; return; }
  }
}

function finishAsk(g, refuter, card) {
  const pend = g.pending;
  g.history.push({ asker: pend.asker, ask: pend.ask, passes: pend.passes.slice(), refuter, shown: card });
  if (refuter) {
    g.seen[pend.asker].push({ card, from: refuter });
    log(g, `🃏 ${name(g, refuter)} さんが ${name(g, pend.asker)} さんに札を1枚見せた`);
  } else {
    log(g, `😮 だれも持っていなかった！`);
  }
  g.pending = null;
  g.phase = 'turn';
  nextTurn(g);
}

function askNext(g) {
  const pend = g.pending;
  const n = g.players.length;
  const start = g.players.indexOf(pend.asker);
  for (let k = pend.passes.length + 1; k < n; k++) {
    const p = g.players[(start + k) % n];
    const has = g.hands[p].filter(c => Object.values(pend.ask).includes(c));
    if (!has.length) { pend.passes.push(p); continue; }
    pend.refuter = p;
    if (has.length === 1) { finishAsk(g, p, has[0]); return; } // 1枚しかなければその札を見せる
    g.phase = 'show';
    return;
  }
  finishAsk(g, null, null);
}

function checkTrio(t) {
  return t && CATS.every(c => IDS[c.id].includes(t[c.id]));
}

export function act(g, pid, action, rng = Math.random) {
  if (!g.players.includes(pid)) throw new GameError('参加者ではありません');
  const type = action?.type;
  if (type === 'restart') {
    if (g.phase !== 'end') throw new GameError('まだ途中です');
    startGame(g, rng);
    return;
  }
  if (g.phase === 'end') throw new GameError('勝負は終わりました');
  if (g.phase === 'show') {
    if (type !== 'show') throw new GameError('札を見せる人を待っています');
    if (pid !== g.pending.refuter) throw new GameError('あなたが見せる番ではありません');
    const c = action.card;
    if (!Object.values(g.pending.ask).includes(c) || !g.hands[pid].includes(c)) throw new GameError('言われた札のうち、持っている札を選んでください');
    finishAsk(g, pid, c);
    return;
  }
  if (g.turn !== pid) throw new GameError('あなたの番ではありません');
  const t = action?.ask;
  if (!checkTrio(t)) throw new GameError('だれ・どこ・なにを1つずつ選んでください');
  const ask = { who: t.who, where: t.where, what: t.what };
  if (type === 'ask') {
    log(g, `🔍 ${name(g, pid)}: 「${trio(ask)}？」`);
    g.pending = { asker: pid, ask, passes: [], refuter: null };
    askNext(g);
    return;
  }
  if (type === 'accuse') {
    const ok = CATS.every(c => g.answer[c.id] === ask[c.id]);
    log(g, `⚖️ ${name(g, pid)} さんの告発: 「${trio(ask)}」`);
    if (ok) {
      g.phase = 'end';
      g.winner = pid;
      g.wins[pid]++;
      log(g, `🏆 正解！ ${name(g, pid)} さんの勝ち！`);
      return;
    }
    g.out[pid] = true;
    log(g, `❌ はずれ。${name(g, pid)} さんはもう勝てません`);
    if (g.players.every(p => g.out[p])) {
      g.phase = 'end';
      log(g, `全員はずれ。答えは「${trio(g.answer)}」でした`);
      return;
    }
    nextTurn(g);
    return;
  }
  throw new GameError('その操作はできません');
}

export function view(g, pid) {
  const me = g.players.includes(pid) ? pid : null;
  const end = g.phase === 'end';
  return {
    phase: g.phase,
    games: g.games,
    me,
    turn: g.turn,
    winner: g.winner,
    answer: end ? { ...g.answer } : null,
    hand: me ? g.hands[me].slice() : null,
    seen: me ? g.seen[me].map(x => ({ ...x })) : [],
    // 見せる番の人には、言われた札のうち持っているものを教える
    pending: g.pending ? { asker: g.pending.asker, ask: { ...g.pending.ask }, passes: g.pending.passes.slice(), refuter: g.pending.refuter } : null,
    history: g.history.map(hh => ({
      asker: hh.asker, ask: { ...hh.ask }, passes: hh.passes.slice(), refuter: hh.refuter,
      // 見せた札は、見せた人と見た人だけが知っている
      shown: me && (me === hh.asker || me === hh.refuter) ? hh.shown : null,
    })),
    log: g.log.slice(-10),
    players: g.players.map(p => ({ id: p, name: g.names[p], bot: g.bots.includes(p), count: g.hands[p].length, out: !!g.out[p], wins: g.wins[p] })),
  };
}

// ── CPU の推理: 知っていることだけから、札ごとの持ち主の候補をしぼる ──
export function knowledge(g, pid) {
  const owners = [...g.players, 'ans'];
  const poss = Object.fromEntries(ALL.map(c => [c, new Set(owners)]));
  const setOwner = (c, o) => { poss[c] = new Set([o]); };
  for (const c of g.hands[pid]) setOwner(c, pid);
  for (const c of ALL) if (!g.hands[pid].includes(c)) poss[c].delete(pid);
  for (const s of g.seen[pid]) setOwner(s.card, s.from);
  const atLeast = []; // [player, cards]
  for (const hh of g.history) {
    const cards = Object.values(hh.ask);
    for (const p of hh.passes) for (const c of cards) poss[c].delete(p);
    if (hh.refuter && hh.asker !== pid) atLeast.push([hh.refuter, cards]);
    if (!hh.refuter) for (const c of cards) for (const p of g.players) if (p !== hh.asker) poss[c].delete(p);
  }
  const counts = Object.fromEntries(g.players.map(p => [p, g.hands[p].length]));
  let changed = true;
  while (changed) {
    changed = false;
    const sizeBefore = ALL.reduce((s, c) => s + poss[c].size, 0);
    // 1つに決まった札は、ほかの持ち主の候補から外れない（札は1人だけ）…持ち主ごとの枚数で整理
    for (const cat of CATS) {
      const ids = IDS[cat.id];
      const ansKnown = ids.find(c => poss[c].size === 1 && poss[c].has('ans'));
      if (ansKnown) for (const c of ids) if (c !== ansKnown) poss[c].delete('ans');
      const canAns = ids.filter(c => poss[c].has('ans'));
      if (canAns.length === 1) setOwner(canAns[0], 'ans');
    }
    for (const p of g.players) {
      const sure = ALL.filter(c => poss[c].size === 1 && poss[c].has(p));
      if (sure.length >= counts[p]) for (const c of ALL) if (!sure.includes(c)) poss[c].delete(p);
      const maybe = ALL.filter(c => poss[c].has(p));
      if (maybe.length === counts[p]) for (const c of maybe) setOwner(c, p);
    }
    for (const [p, cards] of atLeast) {
      const can = cards.filter(c => poss[c].has(p));
      if (can.length === 1) setOwner(can[0], p);
    }
    const sizeAfter = ALL.reduce((s, c) => s + poss[c].size, 0);
    if (sizeAfter !== sizeBefore) changed = true;
  }
  return poss;
}

export function bot(g, pid, rng = Math.random) {
  if (g.phase === 'show') {
    if (g.pending.refuter !== pid) return null;
    const has = g.hands[pid].filter(c => Object.values(g.pending.ask).includes(c));
    // 前に同じ人へ見せた札があれば、それを見せる（新しい情報を渡さない）
    const before = g.history.filter(hh => hh.refuter === pid && hh.asker === g.pending.asker).map(hh => hh.shown);
    const again = has.find(c => before.includes(c));
    return { type: 'show', card: again ?? has[Math.floor(rng() * has.length)] };
  }
  if (g.phase !== 'turn' || g.turn !== pid) return null;
  const poss = knowledge(g, pid);
  const solved = {};
  for (const cat of CATS) {
    const ans = IDS[cat.id].filter(c => poss[c].size === 1 && poss[c].has('ans'));
    if (ans.length === 1) solved[cat.id] = ans[0];
  }
  if (Object.keys(solved).length === 3) return { type: 'accuse', ask: solved };
  const ask = {};
  for (const cat of CATS) {
    if (solved[cat.id]) {
      // わかっている部分は、自分の札か答えを入れて、ほかの部分を調べる
      const mine = IDS[cat.id].filter(c => g.hands[pid].includes(c));
      ask[cat.id] = mine.length && rng() < 0.6 ? mine[Math.floor(rng() * mine.length)] : solved[cat.id];
    } else {
      const open = IDS[cat.id].filter(c => poss[c].has('ans'));
      ask[cat.id] = open[Math.floor(rng() * open.length)];
    }
  }
  return { type: 'ask', ask };
}
