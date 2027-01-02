// はさみ将棋の画面
import { h } from '../../js/util.js';
import { GOALS, N, PIECE, movesFrom } from './logic.js';

export function renderOptions(root, options, { editable, onChange }) {
  root.replaceChildren(
    h('h2', { style: { margin: 0 } }, '♟️ はさみ将棋の設定', editable ? '' : h('span', { class: 'small muted' }, '（ホストが決めます）')),
    h('div', { class: 'field' },
      h('label', {}, '何枚取ったら勝ち'),
      h('select', { class: 'input', disabled: !editable, onchange: e => onChange({ ...options, goal: Number(e.target.value) }) },
        GOALS.map(n => h('option', { value: n, selected: options.goal === n }, `${n}枚${n === 5 ? '（標準）' : n === 3 ? '（短め）' : '（長め）'}`)),
      ),
    ),
  );
}

export function createUI(root, api) {
  let view = null;
  let sel = null;

  function render() {
    const v = view;
    const me = v.me;
    const nameOf = id => v.players.find(p => p.id === id)?.name ?? '?';
    const myTurn = me && v.phase === 'play' && v.turn === me;
    const mySide = v.mySide;
    if (!myTurn || (sel !== null && v.board[sel] !== mySide)) sel = null;
    const dests = sel !== null ? new Set(movesFrom(v.board, sel)) : new Set();
    // 後手は自分の駒が手前に来るように盤を回す
    const flip = mySide === 1;

    let status;
    if (v.phase === 'end') status = h('strong', {}, v.winner ? `🏆 ${nameOf(v.winner)} さんの勝ち！` : '引き分け');
    else if (myTurn) status = h('strong', {}, sel === null ? `🟡 あなたの番（${PIECE[mySide]}）。動かす駒を選んでください` : '行き先を選んでください（もう一度押すと取り消し）');
    else status = h('span', {}, `${nameOf(v.turn)} さん（${PIECE[v.side]}）が考えています`);

    const cells = [];
    for (let k = 0; k < N * N; k++) {
      const i = flip ? N * N - 1 - k : k;
      const p = v.board[i];
      const isLast = v.last && (v.last.to === i || v.last.from === i);
      const wasTaken = v.last?.got?.includes(i);
      const canPick = myTurn && p === mySide;
      const canGo = dests.has(i);
      cells.push(h('button', {
        class: ['hs-cell', isLast && 'last', wasTaken && 'taken', sel === i && 'sel', canGo && 'go'].filter(Boolean).join(' '),
        type: 'button',
        disabled: !(canPick || canGo),
        dataset: { cell: String(i) },
        onclick: canGo ? () => { const from = sel; sel = null; api.send({ type: 'move', from, to: i }); }
          : canPick ? () => { sel = sel === i ? null : i; render(); } : null,
      }, p >= 0 ? h('span', { class: `hs-piece s${p}${flip ? ' flip' : ''}` }, PIECE[p]) : wasTaken ? h('span', { class: 'hs-ghost' }, '✂') : null));
    }

    const counts = h('div', { class: 'hs-counts' }, v.players.map(p => h('div', { class: ['hs-pl', p.id === v.turn && 'turn', p.id === me && 'me'].filter(Boolean).join(' ') },
      h('span', { class: `hs-piece mini s${p.side}` }, PIECE[p.side]),
      h('span', {}, p.name, p.bot ? ' 🤖' : ''),
      h('strong', {}, `${v.taken[p.side]} / ${v.goal}枚`),
      p.wins ? h('span', { class: 'small muted' }, `${p.wins}勝`) : null,
    )));

    root.replaceChildren(
      h('div', { class: 'table hs' },
        h('div', { class: 'row', style: { justifyContent: 'space-between' } },
          h('strong', {}, `第${v.games}局`),
          h('span', { class: 'small muted' }, `${v.plies}手目`),
        ),
        counts,
        h('div', { style: { margin: '6px 0 8px' } }, status),
        h('div', { class: 'hs-board' }, cells),
        v.phase === 'end'
          ? h('div', { class: 'result-box' },
              h('h3', {}, v.winner ? `🏆 ${nameOf(v.winner)} さんの勝ち！` : '引き分け'),
              me ? h('button', { class: 'btn primary', type: 'button', onclick: () => api.send({ type: 'restart' }) }, 'もう一局（先手交代）') : null,
            )
          : me ? h('div', { class: 'game-actions' }, h('button', { class: 'btn', type: 'button', onclick: () => { if (confirm('投了しますか？')) api.send({ type: 'resign' }); } }, '🏳️ 投了')) : null,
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
