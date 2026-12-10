// ダウト（昔からあるトランプ遊び。順番の数字だと言って札を裏向きに出す。うそだと思ったら「ダウト！」）
//
// 採用ルール:
//   - 52枚（ジョーカーなし）を全員に配る（余りは前の人から1枚ずつ）
//   - 手番の人は、場で決まっている数字（1→2→…→13→1…）だと言って、手札を1〜4枚裏向きに出す（本当でもうそでもよい）
//   - 次の人が出すまでの間なら、出した人以外のだれでも「ダウト！」と言える
//     札を開いて、1枚でも言った数字とちがえば、出した人が場の札を全部引き取る。全部本当なら、ダウトと言った人が全部引き取る
//   - ダウトがあってもなくても、次は出した人の次の人が、次の数字で出す
//   - 手札がなくなった人の勝ち（最後に出した札にダウトされて、うそがばれたら負けにならない）
import { GameError, shuffle } from '../../js/util.js';

export const SUITS = ['S', 'H', 'D', 'C'];
export const SUIT_MARK = { S: '♠', H: '♥', D: '♦', C: '♣' };
export const RANK_LABEL = { 1: 'A', 2: '2', 3: '3', 4: '4', 5: '5', 6: '6', 7: '7', 8: '8', 9: '9', 10: '10', 11: 'J', 12: 'Q', 13: 'K' };
export const cardLabel = c => SUIT_MARK[c.s] + RANK_LABEL[c.r];
const sortCards = cs => cs.slice().sort((a, b) => a.r - b.r || SUITS.indexOf(a.s) - SUITS.indexOf(b.s));
const BOT_WAIT = 2; // CPU が次に出す前に待つ回数（人がダウトを言うすきま）

const name = (g, p) => g.names[p];
const log = (g, text) => {
  g.log.push(text);
  if (g.log.length > 40) g.log.splice(0, g.log.length - 40);
};

export function setup(players, rng = Math.random) {
  if (players.length < 3 || players.length > 8) throw new GameError('ダウトは3〜8人で遊びます（足りないときは CPU を入れてください）');
  const ids = players.map(p => p.id);
  const g = {
    players: ids,
    names: Object.fromEntries(players.map(p => [p.id, p.name])),
    bots: players.filter(p => p.bot).map(p => p.id),
    wins: Object.fromEntries(ids.map(p => [p, 0])),
    first: Math.floor(rng() * ids.length),
    games: 0,
    log: [],
    seq: 0,
  };
  startGame(g, rng);
  return g;
}

function startGame(g, rng) {
  g.games++;
  const deck = [];
  for (const s of SUITS) for (let r = 1; r <= 13; r++) deck.push({ id: s + r, s, r });
  const d = shuffle(deck, rng);
  g.hands = Object.fromEntries(g.players.map(p => [p, []]));
  const start = g.first % g.players.length;
  d.forEach((c, i) => g.hands[g.players[(start + i) % g.players.length]].push(c));
  for (const p of g.players) g.hands[p] = sortCards(g.hands[p]);
  g.first++;
  g.pile = [];
  g.need = 1;
  g.turn = g.players[start];
  g.claim = null; // { by, n, cards, age, botDoubt }
  g.reveal = null;
  g.phase = 'play';
  g.winners = null;
  log(g, `第${g.games}戦。${name(g, g.turn)} さんから「1」`);
}

const nextOf = (g, p) => g.players[(g.players.indexOf(p) + 1) % g.players.length];

// 出した札が通った（次の人が出した・ダウトが外れた）。手札がなければその人の勝ち
function accept(g) {
  const c = g.claim;
  g.claim = null;
  if (c && g.hands[c.by].length === 0) {
    g.phase = 'end';
    g.winners = [c.by];
    g.wins[c.by]++;
    g.turn = null;
    log(g, `🏆 ${name(g, c.by)} さんが手札を出しきって勝ち！`);
    return true;
  }
  return false;
}

export function act(g, pid, action, rng = Math.random) {
  if (!g.players.includes(pid)) throw new GameError('観戦中は操作できません');
  const type = action?.type;
  if (type === 'restart') {
    if (g.phase !== 'end') throw new GameError('まだゲームの途中です');
    startGame(g, rng);
    g.seq++;
    return;
  }
  if (g.phase !== 'play') throw new GameError('もう終わっています');

  if (type === 'wait') {
    if (!g.bots.includes(pid) || !g.claim) throw new GameError('今はできません');
    g.claim.age++;
    g.seq++;
    return;
  }

  if (type === 'doubt') {
    const c = g.claim;
    if (!c) throw new GameError('ダウトできる札がありません');
    if (c.by === pid) throw new GameError('自分の出した札にはダウトできません');
    const lie = c.cards.some(x => x.r !== c.n);
    const loser = lie ? c.by : pid;
    g.reveal = { by: c.by, doubter: pid, n: c.n, cards: c.cards, lie, loser, took: g.pile.length };
    g.hands[loser] = sortCards([...g.hands[loser], ...g.pile]);
    log(g, `❗ ${name(g, pid)} さんが「ダウト！」→ ${lie ? `うそでした。${name(g, c.by)} さんが` : `本当でした。${name(g, pid)} さんが`}場の${g.pile.length}枚を引き取る`);
    g.pile = [];
    g.seq++;
    if (!lie) accept(g);
    else g.claim = null;
    return;
  }

  if (type !== 'play') throw new GameError('不明な操作です');
  if (g.turn !== pid) throw new GameError('あなたの番ではありません');
  const ids = action.cards;
  if (!Array.isArray(ids) || ids.length < 1 || ids.length > 4 || new Set(ids).size !== ids.length) throw new GameError('出す札を1〜4枚選んでください');
  const cards = ids.map(id => g.hands[pid].find(c => c.id === id));
  if (cards.some(c => !c)) throw new GameError('手札にない札です');
  // 前の人の札は、これで通ったことになる
  if (g.claim && accept(g)) return;
  g.hands[pid] = g.hands[pid].filter(c => !cards.includes(c));
  g.pile.push(...cards);
  g.claim = { by: pid, n: g.need, cards, age: 0, botDoubt: {} };
  // CPU がこの札にダウトするかを、出たときに決めておく（見えている情報だけで）
  // ダウトしたい CPU が何人いても、言うのはくじで選んだ1人（席の順でかたよらないように）
  const want = g.bots.filter(b => b !== pid && wantsDoubt(g, b, rng));
  if (want.length) g.claim.botDoubt[want[Math.floor(rng() * want.length)]] = true;
  g.reveal = null;
  log(g, `${name(g, pid)}: 「${RANK_LABEL[g.need]}」を${cards.length}枚`);
  g.need = g.need % 13 + 1;
  g.turn = nextOf(g, pid);
  g.seq++;
}

export function view(g, pid) {
  const seated = g.players.includes(pid);
  const c = g.claim;
  return {
    phase: g.phase,
    seq: g.seq,
    me: seated ? pid : null,
    games: g.games,
    hand: seated ? g.hands[pid] : [],
    need: g.need,
    turn: g.turn,
    pileCount: g.pile.length,
    claim: c ? { by: c.by, n: c.n, count: c.cards.length } : null,
    reveal: g.reveal,
    winners: g.winners,
    log: g.log.slice(-12),
    players: g.players.map(p => ({ id: p, name: g.names[p], bot: g.bots.includes(p), count: g.hands[p].length, wins: g.wins[p] })),
  };
}

// ---- CPU ----
// 自分の手札から「ありえない」と分かればかならずダウト。最後の1枚などあやしい場面は高めの確率で
function wantsDoubt(g, b, rng) {
  const c = g.claim;
  const mine = g.hands[b].filter(x => x.r === c.n).length;
  if (mine + c.cards.length > 4) return true;
  let p = 0.06 + (c.cards.length - 1) * 0.12 + mine * 0.08;
  if (g.hands[c.by].length === 0) p += 0.5;
  else if (g.hands[c.by].length <= 2) p += 0.15;
  return rng() < p;
}

export function bot(g, pid, rng = Math.random) {
  if (g.phase !== 'play') return null;
  const c = g.claim;
  if (c && c.by !== pid && c.botDoubt[pid]) return { type: 'doubt' };
  // ほかの CPU がダウトするつもりなら先にゆずる
  if (c && g.bots.some(b => b !== c.by && c.botDoubt[b])) return null;
  if (g.turn !== pid) return null;
  if (c && c.age < BOT_WAIT) return { type: 'wait' };
  const hand = g.hands[pid];
  const real = hand.filter(x => x.r === g.need);
  let cards;
  if (real.length) {
    cards = real.slice(0, 4);
    if (rng() < 0.2 && hand.length > cards.length && cards.length < 4) {
      // ついでに1枚うそを混ぜる（次に回ってくるまで遠い数字）
      const far = hand.filter(x => x.r !== g.need).sort((a, b) => ((b.r - g.need + 13) % 13) - ((a.r - g.need + 13) % 13));
      cards = [...cards, far[0]];
    }
  } else {
    // ないときは、次に回ってくるのがいちばん遠い数字の札を1枚
    const far = hand.slice().sort((a, b) => ((b.r - g.need + 13) % 13) - ((a.r - g.need + 13) % 13));
    cards = [far[0]];
  }
  return { type: 'play', cards: cards.map(x => x.id) };
}
