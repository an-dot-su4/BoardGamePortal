// 五目並べの画面
import { h } from '../../js/util.js';
import { COLORS, SIZES, pointName } from './logic.js';

const SVG = 'http://www.w3.org/2000/svg';

export function renderOptions(root, options, { editable, onChange }) {
  root.replaceChildren(
    h('h2', { style: { margin: 0 } }, '⚫ 五目並べの設定', editable ? '' : h('span', { class: 'small muted' }, '（ホストが決めます）')),
    h('div', { class: 'field' },
      h('label', {}, '盤の大きさ'),
      h('select', { class: 'input', disabled: !editable, onchange: e => onChange({ ...options, size: Number(e.target.value) }) },
        SIZES.map(n => h('option', { value: n, selected: options.size === n }, `${n}路${n === 15 ? '（標準）' : n === 9 ? '（短め）' : ''}`)),
      ),
    ),
  );
}

function starPoints(n) {
  const k = n === 9 ? [2, 4, 6] : n === 13 ? [3, 6, 9] : [3, 7, 11];
  return n === 9 ? [[2, 2], [2, 6], [4, 4], [6, 2], [6, 6]] : k.flatMap(r => k.map(c => [r, c]));
}

function boardLines(n) {
  const svg = document.createElementNS(SVG, 'svg');
  svg.setAttribute('viewBox', `0 0 ${n} ${n}`);
  svg.setAttribute('class', 'gm-lines');
  svg.setAttribute('aria-hidden', 'true');
  for (let k = 0; k < n; k++) {
    for (const [x1, y1, x2, y2] of [[0.5, k + 0.5, n - 0.5, k + 0.5], [k + 0.5, 0.5, k + 0.5, n - 0.5]]) {
      const l = document.createElementNS(SVG, 'line');
      Object.entries({ x1, y1, x2, y2 }).forEach(([a, v]) => l.setAttribute(a, v));
      svg.appendChild(l);
    }
  }
  for (const [r, c] of starPoints(n)) {
    const d = document.createElementNS(SVG, 'circle');
    d.setAttribute('cx', c + 0.5); d.setAttribute('cy', r + 0.5); d.setAttribute('r', 0.1);
    svg.appendChild(d);
  }
  return svg;
}

export function createUI(root, api) {
  let view = null;

  function render() {
    const v = view;
    const me = v.me;
    const n = v.size;
    const nameOf = id => v.players.find(p => p.id === id)?.name ?? '?';
    const meP = v.players.find(p => p.id === me);
    const myTurn = me && v.phase === 'play' && v.turn === me;
    const turnP = v.players.find(p => p.id === v.turn);

    let status;
    if (v.phase === 'end') status = h('strong', {}, v.winner ? `🏆 ${nameOf(v.winner)} さんの勝ち！` : '引き分け（盤が埋まりました）');
    else if (myTurn) status = h('strong', {}, `🟡 あなたの番です（${COLORS[meP.color].name}）。石を置く点を押してください`);
    else status = h('span', {}, `${nameOf(v.turn)} さん（${COLORS[turnP.color].name}）が考えています`);

    const line = new Set(v.line ?? []);
    const points = v.board.map((c, i) => {
      const can = myTurn && c === -1;
      const cls = ['gm-pt'];
      if (can) cls.push('can', 'ghost-' + COLORS[meP.color].id);
      return h('button', {
        class: cls.join(' '),
        type: 'button',
        disabled: !can,
        title: pointName(i, n),
        dataset: { cell: String(i) },
        onclick: can ? () => api.send({ type: 'place', cell: i }) : null,
      }, c >= 0 ? h('span', { class: ['gm-stone', COLORS[c].id, i === v.last && 'last', line.has(i) && 'win'].filter(Boolean).join(' ') }) : null);
    });

    const board = h('div', { class: 'gm-board' },
      h('div', { class: 'gm-grid', style: { gridTemplateColumns: `repeat(${n}, minmax(0, 1fr))`, gridTemplateRows: `repeat(${n}, minmax(0, 1fr))` } }, points),
    );
    board.prepend(boardLines(n));

    root.replaceChildren(
      h('div', { class: 'table gm' },
        h('div', { class: 'row', style: { justifyContent: 'space-between' } },
          h('strong', {}, `第${v.games}局・${n}路`),
          h('span', { class: 'small muted' }, `${v.moveCount}手目${v.last !== null ? `（直前 ${pointName(v.last, n)}）` : ''}`),
        ),
        h('div', { class: 'gm-players' }, v.players.map(p => h('div', { class: ['gm-player', p.id === v.turn && 'turn', p.id === me && 'me'].filter(Boolean).join(' ') },
          h('span', { class: 'gm-stone mini ' + COLORS[p.color].id }),
          h('span', {}, `${p.name}${p.bot ? '🤖' : ''}`),
          h('span', { class: 'small muted' }, `${p.wins}勝`),
        ))),
        h('div', { style: { margin: '6px 0 8px' } }, status),
        board,
        v.phase === 'end'
          ? h('div', { class: 'result-box' },
              h('h3', {}, v.winner ? `🏆 ${nameOf(v.winner)} さんの勝ち！` : '引き分け'),
              me ? h('button', { class: 'btn primary', type: 'button', onclick: () => api.send({ type: 'restart' }) }, 'もう一局（先手交代）') : null,
            )
          : me ? h('div', { class: 'game-actions' },
              h('button', { class: 'btn', type: 'button', onclick: () => { if (confirm('投了しますか？')) api.send({ type: 'resign' }); } }, '🏳️ 投了'),
            ) : null,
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
