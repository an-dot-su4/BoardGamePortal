// ナポレオンの画面
import { h } from '../../js/util.js';
import { HAND_COUNTS, MAX_BID, MIN_BID, MIGHTY, RANK_LABEL, SUITS, SUIT_MARK, SUIT_NAME, YOROMEKI, cardLabel, isFace } from './logic.js';

export function renderOptions(root, options, { editable, onChange }) {
  root.replaceChildren(
    h('h2', { style: { margin: 0 } }, '👑 ナポレオンの設定', editable ? '' : h('span', { class: 'small muted' }, '（ホストが決めます）')),
    h('div', { class: 'field' },
      h('label', {}, '回数'),
      h('select', { class: 'input', disabled: !editable, onchange: e => onChange({ ...options, hands: Number(e.target.value) }) },
        HAND_COUNTS.map(n => h('option', { value: n, selected: options.hands === n }, `${n}回${n === 3 ? '（標準）' : ''}`)),
      ),
    ),
  );
}

const red = s => s === 'H' || s === 'D';
const MATE = { S: 'C', C: 'S', H: 'D', D: 'H' };

function special(id, trump) {
  if (id === MIGHTY) return 'マイティ';
  if (id === YOROMEKI) return 'よろめき';
  if (trump && id === trump + '11') return '正J';
  if (trump && id === MATE[trump] + '11') return '裏J';
  return null;
}

function cardEl(id, { onclick = null, sel = false, dim = false, mini = false, trump = null, adj = null } = {}) {
  const s = id[0], r = Number(id.slice(1));
  const sp = special(id, trump);
  return h(onclick ? 'button' : 'span', {
    class: ['pcard', red(s) && 'red', sel && 'sel', dim && 'np-dim', mini && 'mini', isFace(id) && 'np-face', sp && 'np-sp', id === adj && 'np-adj'].filter(Boolean).join(' '),
    type: onclick ? 'button' : null, onclick, dataset: { card: id }, 'aria-label': cardLabel(id), title: sp ?? '',
  }, h('span', {}, RANK_LABEL[r]), h('span', { class: 'suit' }, SUIT_MARK[s]), sp && !mini ? h('span', { class: 'np-tag' }, sp) : null);
}

export function createUI(root, api) {
  let view = null;
  let sel = []; // 捨てる札
  let callTrump = null;
  let callSuit = 'S';
  let callRank = 14;

  function render() {
    const v = view;
    const me = v.me;
    const nameOf = id => v.players.find(p => p.id === id)?.name ?? '?';
    const t = v.trump;
    const myTurn = me && v.turn === me;

    let status;
    if (v.phase === 'bid') status = myTurn ? h('strong', {}, `🟡 あなたの番です。何点取るか宣言するか、パス（いま ${v.high || 'なし'}）`) : h('span', {}, `${nameOf(v.bidTurn)} さんが宣言を考えています`);
    else if (v.phase === 'call') status = myTurn ? h('strong', {}, '👑 あなたがナポレオン！ 切り札と副官の札を決めてください') : h('span', {}, `ナポレオンの ${nameOf(v.napoleon)} さんが切り札と副官を決めています`);
    else if (v.phase === 'exchange') status = myTurn ? h('strong', {}, `👑 山の${v.widowCount}枚が手札に入りました。${v.widowCount}枚捨ててください（${sel.length}/${v.widowCount}）`) : h('span', {}, `${nameOf(v.napoleon)} さんが山の札と入れかえています`);
    else if (v.phase === 'play') status = myTurn ? h('strong', {}, v.trick.length ? '🟡 あなたの番です（最初に出たマークがあれば、それを出す）' : '🟡 あなたの番です。最初に出す札を選ぼう') : h('span', {}, `${nameOf(v.turn)} さんの番です`);
    else if (v.phase === 'result') status = h('strong', {}, v.result.ok ? '🎉 ナポレオン側の勝ち！' : '🛡️ 連合軍の勝ち！');
    else status = h('strong', {}, `🏆 ${v.winners.map(nameOf).join('・')} さんの勝ち！`);

    const info = v.napoleon
      ? h('div', { class: 'np-info' },
          h('span', {}, `👑 ${nameOf(v.napoleon)}（${v.high}点）`),
          t ? h('span', { class: red(t) ? 'np-red' : '' }, `切り札 ${SUIT_MARK[t]}`) : null,
          v.adjCard ? h('span', { class: 'np-cards' }, '副官 ', cardEl(v.adjCard, { mini: true, trump: t }), v.adjutant ? ` = ${nameOf(v.adjutant)}` : v.alone ? '（1人）' : '（だれ？）') : null,
        )
      : null;

    const seats = h('div', { class: 'seats' }, v.players.map(p => {
      const role = p.id === v.napoleon ? '👑' : p.id === v.adjutant ? '🎖️' : '';
      return h('div', { class: ['seat', p.id === v.turn && 'turn', p.id === me && 'me'].filter(Boolean).join(' ') },
        h('div', { class: 'name' }, role, p.name, p.bot ? ' 🤖' : ''),
        h('div', { class: 'small' }, `合計 ${p.score}点`),
        h('div', { class: 'small muted' }, v.phase === 'bid' ? (p.out ? 'パス' : p.id === v.highBy ? `宣言 ${v.high}` : '…') : `絵札 ${p.faces}・🂠${p.count}`),
      );
    }));

    let center = null;
    if (v.phase === 'bid' && myTurn) {
      const from = Math.max(MIN_BID, v.high + 1);
      center = h('div', { class: 'result-box' },
        h('div', { class: 'small muted' }, '絵札（10・J・Q・K・A）は全部で20枚。ナポレオンになったら、副官と合わせて宣言した枚数を取れば勝ち'),
        h('div', { class: 'np-bids' },
          Array.from({ length: MAX_BID - from + 1 }, (_, k) => from + k).map(n => h('button', { class: 'btn np-bid', type: 'button', onclick: () => api.send({ type: 'bid', amount: n }) }, String(n))),
          h('button', { class: 'btn np-pass', type: 'button', onclick: () => api.send({ type: 'pass' }) }, 'パス'),
        ),
      );
    } else if (v.phase === 'call' && myTurn) {
      const adj = callSuit + callRank;
      const mine = v.hand.includes(adj);
      center = h('div', { class: 'result-box np-call' },
        h('div', {}, h('strong', {}, '切り札'), h('div', { class: 'np-row' }, SUITS.map(s => h('button', { class: ['btn', 'np-suit', red(s) && 'np-red', callTrump === s && 'on'].filter(Boolean).join(' '), type: 'button', onclick: () => { callTrump = s; render(); } }, `${SUIT_MARK[s]} ${SUIT_NAME[s]}`)))),
        h('div', {}, h('strong', {}, '副官の札'), h('div', { class: 'small muted' }, 'この札を持っている人が副官になる（マイティ・正J・Aなど強い札がよく使われる）'),
          h('div', { class: 'np-row' }, SUITS.map(s => h('button', { class: ['btn', 'np-suit', red(s) && 'np-red', callSuit === s && 'on'].filter(Boolean).join(' '), type: 'button', onclick: () => { callSuit = s; render(); } }, SUIT_MARK[s]))),
          h('div', { class: 'np-row' }, [14, 13, 12, 11, 10, 9, 8, 7, 6, 5, 4, 3, 2].map(r => h('button', { class: ['btn', 'np-rank', callRank === r && 'on'].filter(Boolean).join(' '), type: 'button', onclick: () => { callRank = r; render(); } }, RANK_LABEL[r]))),
          h('div', { class: 'np-row np-cards' }, '副官: ', cardEl(adj, { mini: true, trump: callTrump }), mine ? h('span', { class: 'small' }, '（自分の札なので1人で戦う）') : ''),
        ),
        h('div', { class: 'game-actions' }, h('button', { class: 'btn primary', type: 'button', disabled: !callTrump, onclick: () => api.send({ type: 'call', trump: callTrump, adjutant: adj }) }, callTrump ? 'これで決定' : '切り札を選んでください')),
      );
    } else if (v.phase === 'play' || (v.phase === 'exchange')) {
      center = h('div', { class: 'result-box np-trick' },
        h('div', { class: 'np-played' }, v.trick.length
          ? v.trick.map(x => h('div', { class: 'np-slot' }, cardEl(x.card, { trump: t, adj: v.adjCard }), h('div', { class: 'small' }, nameOf(x.by))))
          : h('span', { class: 'small muted' }, v.phase === 'play' ? 'まだ出ていません' : '')),
        v.lastTrick ? h('div', { class: 'small muted np-last' }, `前の回: ${nameOf(v.lastTrick.winner)} さんが取った（絵札${v.lastTrick.faces}） `, v.lastTrick.cards.map(x => cardEl(x.card, { mini: true, trump: t }))) : null,
      );
    } else if (v.phase === 'result' || v.phase === 'end') {
      const r = v.result;
      center = h('div', { class: 'result-box' },
        h('h3', {}, v.phase === 'end' ? `🏆 ${v.winners.map(nameOf).join('・')} さんの勝ち！` : r.ok ? '🎉 ナポレオン側の勝ち！' : '🛡️ 連合軍の勝ち！'),
        r ? h('div', {}, `ナポレオン ${nameOf(r.napoleon)}・副官 ${r.adjutant ? nameOf(r.adjutant) : 'なし（1人）'} → 絵札 ${r.got}枚（宣言 ${r.bid}・捨て札の絵札 ${r.discardFaces}）`) : null,
        r ? h('div', { class: 'small muted np-cards' }, '捨て札: ', r.discards.length ? r.discards.map(c => cardEl(c, { mini: true })) : 'なし') : null,
        h('ol', {}, v.players.slice().sort((a, b) => b.score - a.score).map(p => h('li', {}, `${p.name} — ${p.score}点${r ? `（今回 ${r.add[p.id] > 0 ? '+' : ''}${r.add[p.id]}）` : ''}${p.wins ? `・${p.wins}勝` : ''}`))),
        me && v.phase === 'result' ? h('button', { class: 'btn primary', type: 'button', onclick: () => api.send({ type: 'next' }) }, v.handNo >= v.hands ? '最終結果へ' : '次の回へ') : null,
        me && v.phase === 'end' ? h('button', { class: 'btn primary', type: 'button', onclick: () => api.send({ type: 'restart' }) }, 'もう一度遊ぶ') : null,
      );
    }

    let handBox;
    if (v.phase === 'result' || v.phase === 'end') handBox = null;
    else if (me && v.hand) {
      const legal = new Set(v.legal);
      const exchanging = v.phase === 'exchange' && myTurn;
      const onclick = c => {
        if (exchanging) return () => { sel = sel.includes(c) ? sel.filter(x => x !== c) : sel.length < v.widowCount ? [...sel, c] : sel; render(); };
        if (v.phase === 'play' && myTurn && legal.has(c)) return () => api.send({ type: 'play', card: c });
        return null;
      };
      handBox = h('div', {},
        h('strong', {}, `あなたの手札（${v.hand.length}枚）`, me === v.adjutant && me !== v.napoleon && v.phase === 'play' ? h('span', { class: 'np-secret' }, ' 🎖️ あなたが副官（ナポレオンの味方）') : ''),
        exchanging && v.widow ? h('div', { class: 'small muted np-cards' }, '山から来た札: ', v.widow.map(c => cardEl(c, { mini: true, trump: t }))) : null,
        h('div', { class: 'hand' }, v.hand.map(c => cardEl(c, { onclick: onclick(c), sel: sel.includes(c), dim: v.phase === 'play' && myTurn && !legal.has(c), trump: t, adj: v.adjCard }))),
        exchanging ? h('div', { class: 'game-actions' }, h('button', { class: 'btn primary', type: 'button', disabled: sel.length !== v.widowCount, onclick: () => { const cards = sel; sel = []; api.send({ type: 'discard', cards }); } }, `この${v.widowCount}枚を捨てる`)) : null,
      );
    } else handBox = h('p', { class: 'muted' }, '👀 観戦中です');

    root.replaceChildren(
      h('div', { class: 'table np' },
        h('div', { class: 'row', style: { justifyContent: 'space-between' } },
          h('strong', {}, `第${v.handNo}回 / 全${v.hands}回`),
          h('span', { class: 'small muted' }, `親 ${nameOf(v.dealer)}`),
        ),
        info,
        h('div', { style: { margin: '6px 0 8px' } }, status),
        seats,
        center,
        handBox,
        h('details', { style: { marginTop: '12px' } },
          h('summary', { class: 'small' }, 'ルール'),
          h('ol', { class: 'small' }, api.rules.map(r => h('li', {}, r))),
        ),
        h('div', { class: 'log', style: { marginTop: '8px' } }, v.log.slice().reverse().map(l => h('div', { class: 'small muted' }, l))),
      ),
    );
  }

  return {
    update(next) {
      if (next.phase !== 'exchange') sel = [];
      if (next.phase !== 'call') callTrump = null;
      view = next;
      render();
    },
    destroy() {
      root.replaceChildren();
    },
  };
}
