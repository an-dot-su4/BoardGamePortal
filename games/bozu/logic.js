// 坊主めくり（お正月の昔からの遊び。百人一首の絵札を山からめくり、殿・姫・坊主で札が行き来する）
// ここでは「1回の番で何枚でもめくれて、好きなところで止められる」押し引きのルールにしている
//
// 採用ルール:
//   - 札は100枚（殿 67枚・姫 21枚・坊主 12枚）。よく混ぜて山にする
//   - 手番の人は山から1枚ずつめくる。何枚めくってもよく、「止める」とその番にめくった殿を自分の札にできる
//     殿: その番の「めくり中」に置く（止めると自分のもの）
//     姫: 場にたまった札と、めくり中の札を全部もらう（番は続けられる）
//     坊主: めくり中の札と、それまでに集めた自分の札を全部、場に出す。番はおしまい
//   - 山がなくなったら終わり。持っている札がいちばん多い人の勝ち
import { GameError, shuffle } from '../../js/util.js';

export const KINDS = {
  tono: { name: '殿', icon: '🤴', count: 67 },
  hime: { name: '姫', icon: '👸', count: 21 },
  bozu: { name: '坊主', icon: '🧑‍🦲', count: 12 },
};

const name = (g, p) => g.names[p];
const log = (g, text) => {
  g.log.push(text);
  if (g.log.length > 40) g.log.splice(0, g.log.length - 40);
};

export function setup(players, rng = Math.random) {
  if (players.length < 1 || players.length > 8) throw new GameError('坊主めくりは1〜8人で遊びます');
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
  g.deck = shuffle(Object.entries(KINDS).flatMap(([k, v]) => Array(v.count).fill(k)), rng);
  g.pile = Object.fromEntries(g.players.map(p => [p, 0]));
  g.field = 0;
  g.pending = 0;
  g.turn = g.players[(g.first++) % g.players.length];
  g.drawn = { tono: 0, hime: 0, bozu: 0 };
  g.flips = 0;
  g.last = null;
  g.phase = 'play';
  g.winners = null;
  log(g, `第${g.games}戦: ${name(g, g.turn)} さんから`);
}

function nextTurn(g) {
  g.pending = 0;
  g.flips = 0;
  if (!g.deck.length) { finish(g); return; }
  g.turn = g.players[(g.players.indexOf(g.turn) + 1) % g.players.length];
}

export function act(g, pid, action, rng = Math.random) {
  if (!g.players.includes(pid)) throw new GameError('参加者ではありません');
  const type = action?.type;
  if (type === 'restart') {
    if (g.phase !== 'end') throw new GameError('まだ途中です');
    startGame(g, rng);
    return;
  }
  if (g.phase !== 'play') throw new GameError('勝負は終わりました');
  if (g.turn !== pid) throw new GameError('あなたの番ではありません');
  if (type === 'stop') {
    if (!g.flips) throw new GameError('少なくとも1枚はめくってください');
    g.pile[pid] += g.pending;
    if (g.pending) log(g, `✋ ${name(g, pid)} さんが止めて ${g.pending}枚もらった`);
    g.last = { by: pid, kind: 'stop', got: g.pending };
    nextTurn(g);
    return;
  }
  if (type !== 'draw') throw new GameError('その操作はできません');
  const card = g.deck.shift();
  g.drawn[card]++;
  g.flips++;
  if (card === 'tono') {
    g.pending++;
    g.last = { by: pid, kind: 'tono' };
  } else if (card === 'hime') {
    const got = g.field + g.pending + 1;
    g.pile[pid] += got;
    g.field = 0;
    g.pending = 0;
    g.last = { by: pid, kind: 'hime', got };
    log(g, `👸 ${name(g, pid)} さんが姫！ 場とめくり中の札を合わせて ${got}枚もらった`);
  } else {
    const lost = g.pile[pid] + g.pending;
    g.field += lost + 1;
    g.pile[pid] = 0;
    g.pending = 0;
    g.last = { by: pid, kind: 'bozu', lost };
    log(g, `🧑‍🦲 ${name(g, pid)} さんが坊主… ${lost}枚が場へ`);
    nextTurn(g);
    return;
  }
  if (!g.deck.length) {
    // 山がなくなったら、めくり中の札はそのままもらって終わり
    g.pile[pid] += g.pending;
    g.pending = 0;
    finish(g);
  }
}

function finish(g) {
  g.phase = 'end';
  g.turn = null;
  const top = Math.max(...g.players.map(p => g.pile[p]));
  g.winners = g.players.filter(p => g.pile[p] === top);
  for (const p of g.winners) g.wins[p]++;
  log(g, `🏆 ${g.winners.map(p => name(g, p)).join('・')} さんの勝ち！（${top}枚）`);
}

export function view(g, pid) {
  const me = g.players.includes(pid) ? pid : null;
  const left = Object.fromEntries(Object.entries(KINDS).map(([k, v]) => [k, v.count - g.drawn[k]]));
  return {
    phase: g.phase,
    games: g.games,
    me,
    turn: g.turn,
    deckCount: g.deck.length, // 山の順番は秘密。残りの種類ごとの枚数は、めくった札から数えられるので見せる
    left,
    field: g.field,
    pending: g.pending,
    flips: g.flips,
    last: g.last ? { ...g.last } : null,
    winners: g.winners,
    log: g.log.slice(-8),
    players: g.players.map(p => ({ id: p, name: g.names[p], bot: g.bots.includes(p), pile: g.pile[p], wins: g.wins[p] })),
  };
}

// 1枚めくったときの得の見こみ
export function drawValue(g, pid) {
  const n = g.deck.length;
  if (!n) return -Infinity;
  const left = { tono: KINDS.tono.count - g.drawn.tono, hime: KINDS.hime.count - g.drawn.hime, bozu: KINDS.bozu.count - g.drawn.bozu };
  return (left.tono / n) * 1 + (left.hime / n) * (g.field + 1) - (left.bozu / n) * (g.pile[pid] + g.pending + 1);
}

export function bot(g, pid, rng = Math.random) {
  if (g.phase !== 'play' || g.turn !== pid) return null;
  if (!g.flips) return { type: 'draw' };
  const style = ((g.players.indexOf(pid) * 5) % 7 - 3) * 0.15; // CPU ごとの強気・弱気
  return drawValue(g, pid) + style + (rng() - 0.5) * 0.4 > 0 ? { type: 'draw' } : { type: 'stop' };
}
