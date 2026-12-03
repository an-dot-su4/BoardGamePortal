// ハーツの画面
import { h } from '../../js/util.js';
import { LIMITS, RANK_LABEL, SUIT_MARK, cardLabel, points } from './logic.js';

export function renderOptions(root, options, { editable, onChange }) {
  root.replaceChildren(
    h('h2', { style: { margin: 0 } }, '💔 ハーツの設定', editable ? '' : h('span', { class: 'small muted' }, '（ホストが決めます）')),
    h('div', { class: 'field' },
      h('label', {}, 'だれかがこの点に届いたら終わり'),
      h('select', { class: 'input', disabled: !editable, onchange: e => onChange({ ...options, limit: Number(e.target.value) }) },
        LIMITS.map(n => h('option', { value: n, selected: options.limit === n }, `${n}点${n === 100 ? '（標準）' : '（短め）'}`)),
      ),
    ),
  );
}

const red = s => s === 'H' || s === 'D';
function cardEl(c, { onclick = null, sel = false, dim = false, mini = false } = {}) {
  return h(onclick ? 'button' : 'span', {
    class: ['pcard', red(c.s) && 'red', sel && 'sel', dim && 'ht-dim', mini && 'mini', points(c) && 'ht-pt'].filter(Boolean).join(' '),
    type: onclick ? 'button' : null, onclick, dataset: { card: c.id }, 'aria-label': cardLabel(c),
  }, h('span', {}, RANK_LABEL[c.r]), h('span', { class: 'suit' }, SUIT_MARK[c.s]));
}

export function createUI(root, api) {
  let view = null;
  let sel = [];

  function render() {
    const v = view;
    const me = v.me;
    const nameOf = id => v.players.find(p => p.id === id)?.name ?? '?';
    const myTurn = me && v.phase === 'play' && v.turn === me;
    const can = new Set(v.legal);
    const passing = me && v.phase === 'pass' && !v.passed;

    let status;
    if (v.phase === 'pass') status = passing ? h('strong', {}, `🟡 ${v.passTo}へ渡す札を3枚選ぼう（${sel.length}/3）`) : h('span', {}, 'ほかの人が渡す札を選ぶのを待っています');
    else if (v.phase === 'play') {
      status = myTurn
        ? h('strong', {}, v.trick.length ? `🟡 あなたの番です。${SUIT_MARK[v.trick[0].card.s]} があれば出そう` : v.trickNo === 1 ? '🟡 ♣2 から出そう' : '🟡 あなたの番です。最初に出す札を選ぼう')
        : h('span', {}, `${nameOf(v.turn)} さんの番です`);
    } else if (v.phase === 'result') status = h('strong', {}, `第${v.round}ディールの結果`);
    else status = h('strong', {}, `🏆 ${v.winners.map(nameOf).join('・')} さんの勝ち！`);

    const seats = h('div', { class: 'seats' }, v.players.map(p =>
      h('div', { class: ['seat', p.id === v.turn && 'turn', p.id === me && 'me'].filter(Boolean).join(' ') },
        h('div', { class: 'name' }, p.name, p.bot ? ' 🤖' : ''),
        h('div', { class: 'small' }, `合計 ${p.score}点`, v.phase === 'pass' ? (p.passed ? ' ✅' : ' ⏳') : ''),
        h('div', { class: 'small muted' }, `今回 ${p.roundPts}点・🂠${p.count}`),
      ),
    ));

    const trickBox = v.phase === 'play' || v.phase === 'pass'
      ? h('div', { class: 'result-box ht-trick' },
          h('div', { class: 'small muted' }, v.phase === 'pass' ? `渡す向き: ${v.passTo}` : `${v.trickNo}回目${v.broken ? '・💔 ♥ はこわれています' : '・♥ はまだ最初に出せません'}`),
          h('div', { class: 'ht-played' }, v.trick.length
            ? v.trick.map(t => h('div', { class: 'ht-slot' }, cardEl(t.card), h('div', { class: 'small' }, nameOf(t.by))))
            : h('span', { class: 'small muted' }, v.phase === 'play' ? 'まだ出ていません' : '')),
          v.lastTrick && v.phase === 'play'
            ? h('div', { class: 'small muted ht-lastline' }, `前の回: ${nameOf(v.lastTrick.winner)} さんが取った（${v.lastTrick.pts}点） `, v.lastTrick.cards.map(t => cardEl(t.card, { mini: true })))
            : null,
        )
      : null;

    let result = null;
    if (v.result && (v.phase === 'result' || v.phase === 'end')) {
      result = h('div', { class: 'result-box' },
        h('h3', {}, v.phase === 'end' ? `🏆 ${v.winners.map(nameOf).join('・')} さんの勝ち！` : v.result.moon ? `🌙 ${nameOf(v.result.moon)} さんがシュート・ザ・ムーン！` : `第${v.round}ディールの点`),
        h('ol', {}, v.players.slice().sort((a, b) => a.score - b.score).map(p => h('li', {}, `${p.name} — ${p.score}点（今回 +${v.result.add[p.id]}）`))),
        h('div', { class: 'small muted' }, `だれかが ${v.limit}点に届いたら終わり。点が少ない人の勝ち`),
        me && v.phase === 'result' ? h('button', { class: 'btn primary', type: 'button', onclick: () => api.send({ type: 'next' }) }, '次のディールへ') : null,
        me && v.phase === 'end' ? h('button', { class: 'btn primary', type: 'button', onclick: () => api.send({ type: 'restart' }) }, 'もう一度遊ぶ') : null,
      );
    }

    let handBox;
    if (me) {
      const onclick = c => {
        if (passing) return () => { sel = sel.includes(c.id) ? sel.filter(x => x !== c.id) : sel.length < 3 ? [...sel, c.id] : sel; render(); };
        if (myTurn && can.has(c.id)) return () => api.send({ type: 'play', card: c.id });
        return null;
      };
      handBox = h('div', {},
        h('strong', {}, `あなたの手札（${v.hand.length}枚）`),
        v.received && v.phase === 'play' && v.trickNo === 1 ? h('div', { class: 'small muted' }, 'もらった札: ', v.received.map(c => cardEl(c, { mini: true }))) : null,
        h('div', { class: 'hand' }, v.hand.map(c => cardEl(c, { onclick: onclick(c), sel: sel.includes(c.id), dim: myTurn && !can.has(c.id) }))),
        passing
          ? h('div', { class: 'game-actions' }, h('button', { class: 'btn primary', type: 'button', disabled: sel.length !== 3, onclick: () => { const cards = sel; sel = []; api.send({ type: 'pass', cards }); } }, `この3枚を${v.passTo}へ渡す`))
          : null,
      );
    } else handBox = h('p', { class: 'muted' }, '👀 観戦中です');

    root.replaceChildren(
      h('div', { class: 'table' },
        h('div', { class: 'row', style: { justifyContent: 'space-between' } },
          h('strong', {}, `第${v.round}ディール`),
          h('span', { class: 'small muted' }, '♥ は1点・♠Q は13点。少ないほどよい'),
        ),
        h('div', { style: { margin: '6px 0 8px' } }, status),
        seats,
        result,
        trickBox,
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
      if (next.phase !== 'pass' || next.passed) sel = [];
      view = next;
      render();
    },
    destroy() {
      root.replaceChildren();
    },
  };
}
