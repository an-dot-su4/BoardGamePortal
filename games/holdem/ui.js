// ホールデム・ポーカーの画面
import { h } from '../../js/util.js';
import { HAND_COUNTS, RANK_LABEL, SUIT_MARK, cardLabel } from './logic.js';

export function renderOptions(root, options, { editable, onChange }) {
  root.replaceChildren(
    h('h2', { style: { margin: 0 } }, '🃏 ホールデム・ポーカーの設定', editable ? '' : h('span', { class: 'small muted' }, '（ホストが決めます）')),
    h('div', { class: 'field' },
      h('label', {}, 'ハンド数（チップが1人に集まったらそこで終わり）'),
      h('select', { class: 'input', disabled: !editable, onchange: e => onChange({ ...options, hands: Number(e.target.value) }) },
        HAND_COUNTS.map(n => h('option', { value: n, selected: options.hands === n }, `${n}ハンド${n === 20 ? '（標準）' : ''}`)),
      ),
    ),
  );
}

const red = s => s === 'H' || s === 'D';
function cardEl(c, { hi = false, back = false } = {}) {
  if (back) return h('span', { class: 'pcard hd-back' }, '🂠');
  return h('span', { class: ['pcard', red(c.s) && 'red', hi && 'hd-hi'].filter(Boolean).join(' '), 'aria-label': cardLabel(c), dataset: { card: c.id } },
    h('span', {}, RANK_LABEL[c.r]), h('span', { class: 'suit' }, SUIT_MARK[c.s]));
}

export function createUI(root, api) {
  let view = null;

  function render() {
    const v = view;
    const me = v.me;
    const nameOf = id => v.players.find(p => p.id === id)?.name ?? '?';
    const mine = v.players.find(p => p.id === me);
    const myTurn = me && v.phase === 'bet' && v.turn === me;
    const shown = v.result?.shown ?? {};
    const won = v.result?.winners ?? {};
    // 勝った人の5枚だけ光らせる
    const bestIds = new Set(Object.entries(shown).filter(([p]) => won[p]).flatMap(([, s]) => s.best));

    let status;
    if (v.phase === 'bet') status = myTurn ? h('strong', {}, v.toCall ? `🟡 あなたの番です（コールは ${v.toCall}）` : '🟡 あなたの番です') : h('span', {}, `${nameOf(v.turn)} さんの番です`);
    else if (v.phase === 'showdown') status = h('strong', {}, '次のハンドへ進もう');
    else status = h('strong', {}, `🏆 ${v.winners.map(nameOf).join('・')} さんの勝ち！`);

    const seats = h('div', { class: 'seats' }, v.players.map(p =>
      h('div', { class: ['seat', p.id === v.turn && 'turn', p.id === me && 'me', (p.folded || !p.inHand) && 'hd-out'].filter(Boolean).join(' ') },
        h('div', { class: 'name' }, p.dealer ? h('span', { class: 'hd-btn', title: 'ディーラー' }, 'D') : '', p.name, p.bot ? ' 🤖' : ''),
        h('div', { class: 'small' }, `🪙 ${p.chips}`, p.sb ? h('span', { class: 'muted' }, ' SB') : '', p.bbBlind ? h('span', { class: 'muted' }, ' BB') : ''),
        h('div', { class: 'small' },
          !p.inHand ? h('span', { class: 'muted' }, 'チップなし')
            : p.folded ? h('span', { class: 'muted' }, 'フォールド')
              : p.allin ? h('strong', { class: 'hd-allin' }, 'オールイン')
                : p.bet ? `賭け ${p.bet}` : h('span', { class: 'muted' }, '—'),
          won[p.id] ? h('strong', { class: 'hd-won' }, ` +${won[p.id]}`) : '',
        ),
        shown[p.id] && p.id !== me
          ? h('div', { class: 'hd-shown' }, shown[p.id].cards.map(c => cardEl(c, { hi: bestIds.has(c.id) && won[p.id] })), h('div', { class: 'small' }, shown[p.id].hand))
          : null,
      ),
    ));

    const STREET = { preflop: 'プリフロップ', flop: 'フロップ', turn: 'ターン', river: 'リバー' };
    const board = h('div', { class: 'result-box hd-table' },
      h('div', { class: 'row', style: { justifyContent: 'space-between' } },
        h('span', { class: 'small muted' }, STREET[v.street] ?? ''),
        h('strong', {}, `ポット 🪙 ${v.pot}`),
      ),
      h('div', { class: 'hd-board' }, Array.from({ length: 5 }, (_, i) => v.board[i] ? cardEl(v.board[i], { hi: bestIds.has(v.board[i].id) }) : h('span', { class: 'pcard hd-slot' }, ''))),
    );

    let result = null;
    if (v.result && (v.phase === 'showdown' || v.phase === 'end')) {
      const lines = Object.entries(won).map(([p, a]) => `${nameOf(p)} さん +${a}${shown[p] ? `（${shown[p].hand}）` : ''}`);
      result = h('div', { class: 'result-box' },
        h('h3', {}, v.result.fold ? `${lines[0]}（ほかの人がおりた）` : `ショーダウン: ${lines.join('、')}`),
        v.phase === 'end'
          ? h('ol', {}, v.players.slice().sort((a, b) => b.chips - a.chips).map(p => h('li', {}, `${p.name} — 🪙 ${p.chips}`)))
          : null,
        me && v.phase === 'showdown' ? h('button', { class: 'btn primary', type: 'button', onclick: () => api.send({ type: 'next' }) }, '次のハンドへ') : null,
        me && v.phase === 'end' ? h('button', { class: 'btn primary', type: 'button', onclick: () => api.send({ type: 'restart' }) }, 'もう一度遊ぶ') : null,
      );
    }

    let actions = null;
    if (myTurn) {
      const max = mine.bet + mine.chips;
      const raises = [];
      const add = (label, to) => {
        if (to > v.currentBet && to < max && to >= v.minRaiseTo && !raises.some(r => r.to === to)) raises.push({ label, to });
      };
      add(`${v.currentBet ? 'レイズ' : 'ベット'} ${v.minRaiseTo}`, v.minRaiseTo);
      const potTo = v.currentBet + v.toCall + v.pot; // ポットと同じ額を上乗せ
      add(`ポット ${potTo}`, potTo);
      const halfTo = v.currentBet + Math.round((v.toCall + v.pot) / 20) * 10;
      add(`½ポット ${halfTo}`, halfTo);
      raises.sort((a, b) => a.to - b.to);
      actions = h('div', { class: 'game-actions hd-actions' },
        h('button', { class: 'btn', type: 'button', onclick: () => api.send({ type: 'fold' }) }, 'フォールド'),
        v.toCall
          ? h('button', { class: 'btn primary', type: 'button', onclick: () => api.send({ type: 'call' }) }, v.toCall >= mine.chips ? `コール ${mine.chips}（オールイン）` : `コール ${v.toCall}`)
          : h('button', { class: 'btn primary', type: 'button', onclick: () => api.send({ type: 'check' }) }, 'チェック'),
        v.toCall < mine.chips ? raises.map(r => h('button', { class: 'btn', type: 'button', onclick: () => api.send({ type: 'raise', to: r.to }) }, r.label)) : null,
        v.toCall < mine.chips ? h('button', { class: 'btn hd-allin-btn', type: 'button', onclick: () => api.send({ type: 'allin' }) }, `オールイン ${max}`) : null,
      );
    }

    const handBox = mine?.inHand && v.hole
      ? h('div', { class: 'hd-mine' },
          h('strong', {}, 'あなたの手札'),
          h('div', { class: 'hand' }, v.hole.map(c => cardEl(c, { hi: bestIds.has(c.id) && won[me] }))),
          shown[me] ? h('span', { class: 'small' }, shown[me].hand) : null,
        )
      : me ? h('p', { class: 'muted' }, 'チップがなくなったので見ています') : h('p', { class: 'muted' }, '👀 観戦中です');

    root.replaceChildren(
      h('div', { class: 'table' },
        h('div', { class: 'row', style: { justifyContent: 'space-between' } },
          h('strong', {}, `第${v.handNo}ハンド / 全${v.totalHands}`),
          h('span', { class: 'small muted' }, `ブラインド ${v.bb / 2}/${v.bb}`, v.last ? `・直前: ${nameOf(v.last.by)} ${v.last.text}` : ''),
        ),
        h('div', { style: { margin: '6px 0 8px' } }, status),
        seats,
        result,
        board,
        handBox,
        actions,
        h('details', { style: { marginTop: '12px' } },
          h('summary', { class: 'small' }, 'ルールと役の強さ'),
          h('ol', { class: 'small' }, api.rules.map(r => h('li', {}, r))),
        ),
        h('div', { class: 'log', style: { marginTop: '8px' } }, v.log.slice().reverse().map(l => h('div', { class: 'small muted' }, l))),
      ),
    );
  }

  return {
    update(next) {
      view = next;
      render();
    },
    destroy() {
      root.replaceChildren();
    },
  };
}
