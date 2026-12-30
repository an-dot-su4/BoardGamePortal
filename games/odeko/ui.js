// おでこポーカーの画面
import { h } from '../../js/util.js';
import { RANK_LABEL, ROUND_COUNTS, rankOf } from './logic.js';

export function renderOptions(root, options, { editable, onChange }) {
  root.replaceChildren(
    h('h2', { style: { margin: 0 } }, '🤔 おでこポーカーの設定', editable ? '' : h('span', { class: 'small muted' }, '（ホストが決めます）')),
    h('div', { class: 'field' },
      h('label', {}, '回数'),
      h('select', { class: 'input', disabled: !editable, onchange: e => onChange({ ...options, rounds: Number(e.target.value) }) },
        ROUND_COUNTS.map(n => h('option', { value: n, selected: options.rounds === n }, `${n}回${n === 8 ? '（標準）' : ''}`)),
      ),
    ),
  );
}

const MARK = { S: '♠', H: '♥', D: '♦', C: '♣' };
const red = id => id[0] === 'H' || id[0] === 'D';
function cardEl(id, cls = '') {
  if (!id) return h('span', { class: 'pcard od-back ' + cls }, '？');
  return h('span', { class: ['pcard', red(id) && 'red', cls].filter(Boolean).join(' ') }, h('span', {}, RANK_LABEL[rankOf(id)]), h('span', { class: 'suit' }, MARK[id[0]]));
}

export function createUI(root, api) {
  let view = null;

  function render() {
    const v = view;
    const me = v.me;
    const meP = v.players.find(p => p.id === me);
    const nameOf = id => v.players.find(p => p.id === id)?.name ?? '?';
    const myTurn = me && v.phase === 'bet' && v.turn === me;

    let status;
    if (v.phase === 'end') status = h('strong', {}, `🏆 ${v.winners.map(nameOf).join('・')} さんの勝ち！`);
    else if (v.phase === 'show') status = h('strong', {}, v.result.alone ? `🏅 ${nameOf(v.result.winners[0])} さんの勝ち（ほかの人がおりた）` : `🃏 勝負！ ${v.result.winners.map(nameOf).join('・')} さんの勝ち`);
    else if (myTurn) status = h('strong', {}, '🤔 あなたの番です。自分の札は見えない…みんなの札と様子から考えよう');
    else if (meP && !meP.in && meP.playing) status = h('span', {}, 'おりました。勝負の行方を見守ろう');
    else status = h('span', {}, `${nameOf(v.turn)} さんが考えています`);

    const seats = h('div', { class: 'od-seats' }, v.players.map(p => {
      const win = v.result?.winners?.includes(p.id);
      return h('div', { class: ['od-seat', p.id === v.turn && 'turn', p.id === me && 'me', p.playing && !p.in && 'fold', win && 'win'].filter(Boolean).join(' ') },
        h('div', { class: 'od-name' }, p.id === v.dealer ? '👑' : '', p.name, p.bot ? ' 🤖' : ''),
        p.playing ? cardEl(p.card, p.id === me && !p.card ? 'mine' : '') : h('span', { class: 'small muted' }, '見学'),
        h('div', { class: 'small' }, `🪙${p.chips}`),
        p.playing ? h('div', { class: 'small od-bet' }, p.in ? `賭け ${p.bet}` : 'おりた') : null,
        win && v.result.gain[p.id] ? h('div', { class: 'od-gain' }, `+${v.result.gain[p.id]}`) : null,
      );
    }));

    const actions = myTurn
      ? h('div', { class: 'game-actions od-actions' },
          h('button', { class: 'btn od-fold', type: 'button', onclick: () => api.send({ type: 'fold' }) }, 'おりる'),
          h('button', { class: 'btn primary', type: 'button', onclick: () => api.send({ type: 'call' }) }, v.current > meP.bet ? `コール（${v.current - meP.bet}枚）` : 'そのまま'),
          [1, 2, 3].map(by => h('button', { class: 'btn', type: 'button', disabled: v.current + by > v.cap, onclick: () => api.send({ type: 'raise', by }) }, `レイズ +${by}`)),
        )
      : null;

    const tail = v.phase === 'show'
      ? h('div', { class: 'game-actions' }, me ? h('button', { class: 'btn primary', type: 'button', onclick: () => api.send({ type: 'next' }) }, v.round >= v.rounds ? '最終結果へ' : '次の回へ') : null)
      : v.phase === 'end'
        ? h('div', { class: 'result-box' },
            h('h3', {}, `🏆 ${v.winners.map(nameOf).join('・')} さんの勝ち！`),
            h('ol', {}, v.players.slice().sort((a, b) => b.chips - a.chips).map(p => h('li', {}, `${p.name} — 🪙${p.chips}枚${p.wins ? `・${p.wins}勝` : ''}`))),
            me ? h('button', { class: 'btn primary', type: 'button', onclick: () => api.send({ type: 'restart' }) }, 'もう一回') : null,
          )
        : null;

    root.replaceChildren(
      h('div', { class: 'table od' },
        h('div', { class: 'row', style: { justifyContent: 'space-between' } },
          h('strong', {}, v.phase === 'end' ? '最終結果' : `第${v.round}回 / 全${v.rounds}回`),
          h('span', { class: 'small muted' }, 'A がいちばん強い・2 がいちばん弱い'),
        ),
        h('div', { style: { margin: '6px 0 8px' } }, status),
        h('div', { class: 'od-pot' }, `場のチップ 🪙${v.pot}`, v.phase === 'bet' ? h('span', { class: 'small muted' }, `　いまの賭け ${v.current}枚（上限 ${v.cap}枚）`) : ''),
        seats,
        actions,
        tail,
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
      view = next;
      render();
    },
    destroy() {
      root.replaceChildren();
    },
  };
}
