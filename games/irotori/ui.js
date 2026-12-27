// いろどり陣取りの画面
import { h } from '../../js/util.js';
import { COLORS, SIZES } from './logic.js';

export function renderOptions(root, options, { editable, onChange }) {
  root.replaceChildren(
    h('h2', { style: { margin: 0 } }, '🎨 いろどり陣取りの設定', editable ? '' : h('span', { class: 'small muted' }, '（ホストが決めます）')),
    h('div', { class: 'field' },
      h('label', {}, '盤の大きさ'),
      h('select', { class: 'input', disabled: !editable, onchange: e => onChange({ ...options, size: Number(e.target.value) }) },
        SIZES.map(n => h('option', { value: n, selected: options.size === n }, `${n}×${n}${n === 12 ? '（標準）' : n === 8 ? '（短め）' : '（長め）'}`)),
      ),
    ),
  );
}

export function createUI(root, api) {
  let view = null;

  function render() {
    const v = view;
    const me = v.me;
    const n = v.size;
    const nameOf = id => v.players.find(p => p.id === id)?.name ?? '?';
    const myTurn = me && v.phase === 'play' && v.turn === me;
    const total = n * n;
    const homes = Object.fromEntries(v.players.map((p, k) => [p.home, p.mark]));

    let status;
    if (v.phase === 'end') status = h('strong', {}, `🏆 ${v.winners.map(nameOf).join('・')} さんの勝ち！`);
    else if (myTurn) status = h('strong', {}, '🎨 あなたの番です。色を選んで陣地を広げよう');
    else status = h('span', {}, `${nameOf(v.turn)} さんが色を選んでいます`);

    const board = h('div', { class: 'ir-board', style: { gridTemplateColumns: `repeat(${n}, minmax(0, 1fr))`, gridTemplateRows: `repeat(${n}, minmax(0, 1fr))` } },
      v.color.map((c, i) => {
        const o = v.owner[i];
        return h('div', {
          class: ['ir-cell', o >= 0 ? `own own-${o}` : 'free'].join(' '),
          style: { background: COLORS[c].css },
          dataset: { cell: String(i) },
        }, homes[i] ?? '');
      }),
    );

    const picker = myTurn
      ? h('div', { class: 'ir-picker' }, COLORS.map(c => {
          const bl = v.blocked.includes(c.id);
          return h('button', {
            class: 'ir-color' + (bl ? ' blocked' : ''),
            type: 'button',
            disabled: bl,
            style: { background: c.css },
            dataset: { color: String(c.id) },
            title: c.name,
            onclick: () => api.send({ type: 'pick', color: c.id }),
          }, bl ? '✕' : `+${v.gains[c.id]}`);
        }))
      : null;

    const players = h('div', { class: 'ir-players' }, v.players.map(p => h('div', { class: ['ir-p', p.id === v.turn && 'turn', p.id === me && 'me'].filter(Boolean).join(' ') },
      h('span', { class: 'ir-sw', style: { background: COLORS[p.color].css } }, p.mark),
      h('span', { class: 'ir-name' }, p.name, p.bot ? ' 🤖' : ''),
      h('span', { class: 'ir-bar' }, h('span', { class: 'ir-fill', style: { width: `${(p.cells / total) * 100}%`, background: COLORS[p.color].css } })),
      h('span', { class: 'ir-count' }, `${p.cells}マス`),
    )));

    root.replaceChildren(
      h('div', { class: 'table ir' },
        h('div', { class: 'row', style: { justifyContent: 'space-between' } },
          h('strong', {}, `第${v.games}戦・${n}×${n}`),
          h('span', { class: 'small muted' }, v.last ? `直前: ${nameOf(v.last.by)} が ${COLORS[v.last.color].name} で +${v.last.gained}` : ''),
        ),
        h('div', { style: { margin: '6px 0 8px' } }, status),
        players,
        board,
        picker,
        myTurn ? h('div', { class: 'small muted', style: { textAlign: 'center' } }, '数字は増えるマスの数。✕は自分やほかの人の陣地の色（選べない）') : null,
        v.phase === 'end' && me ? h('div', { class: 'game-actions' }, h('button', { class: 'btn primary', type: 'button', onclick: () => api.send({ type: 'restart' }) }, 'もう一回（新しい盤）')) : null,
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
