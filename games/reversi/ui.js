// リバーシの画面
import { h } from '../../js/util.js';
import { flipsAt } from './logic.js';

export const COLORS = [
  { name: '黒', fill: '#1d1d1d', edge: '#000' },
  { name: '白', fill: '#f7f7f2', edge: '#999' },
  { name: '赤', fill: '#d63a2f', edge: '#7a1a14' },
  { name: '青', fill: '#2c6fd1', edge: '#123d7a' },
];

export function createUI(root, api) {
  let view = null;
  // 置く前に返る石を見せる（PC のマウス）。描き直すとマウスの下の要素が入れかわって
  // また mouseenter が起きるので、描き直さずに印だけ付け外しする
  let boardEl = null;
  const showPreview = i => {
    const v = view;
    const mine = v.players.find(p => p.id === v.me);
    const set = new Set(flipsAt(v.board, v.size, i, mine.index));
    boardEl?.querySelectorAll('.rv-cell').forEach(el => el.classList.toggle('preview', set.has(Number(el.dataset.cell))));
  };
  const clearPreview = () => boardEl?.querySelectorAll('.rv-cell.preview').forEach(el => el.classList.remove('preview'));

  function render() {
    const v = view;
    const me = v.me;
    const nameOf = id => v.players.find(p => p.id === id)?.name ?? '?';
    const myTurn = me && v.phase === 'play' && v.turn === me;
    const mine = v.players.find(p => p.id === me);
    const can = new Set(myTurn ? v.moves : []);
    const flipped = new Set(v.last?.flips ?? []);

    const cells = v.board.map((x, i) => {
      const ok = can.has(i);
      return h(ok ? 'button' : 'div', {
        class: ['rv-cell', ok && 'can', v.last?.cell === i && 'last'].filter(Boolean).join(' '),
        type: ok ? 'button' : null, dataset: { cell: i },
        onclick: ok ? () => api.send({ type: 'place', cell: i }) : null,
        onmouseenter: ok ? () => showPreview(i) : null,
        onmouseleave: ok ? clearPreview : null,
        'aria-label': ok ? 'ここに置く' : null,
      }, x >= 0 ? h('span', { class: ['rv-disc', flipped.has(i) && 'flip'].filter(Boolean).join(' '), style: { background: COLORS[x].fill, borderColor: COLORS[x].edge } }) : ok ? h('span', { class: 'rv-dot', style: { background: COLORS[mine.index].fill } }) : null);
    });

    let status;
    if (v.phase === 'end') status = h('strong', {}, `🏆 ${v.winners.map(nameOf).join('・')} さんの勝ち！`);
    else if (myTurn) status = h('strong', {}, '🟡 あなたの番です。点のあるマスに置こう（はさんだ石が自分の色になる）');
    else status = h('span', {}, `${nameOf(v.turn)} さんの番です`);

    root.replaceChildren(
      h('div', { class: 'table' },
        h('div', { class: 'row', style: { justifyContent: 'space-between' } },
          h('strong', {}, `第${v.games}局`),
          h('span', { class: 'small muted' }, v.passes?.length ? `${v.passes.map(nameOf).join('・')} さんはパス` : '置けないときは自動でパス'),
        ),
        h('div', { style: { margin: '6px 0 8px' } }, status),
        h('div', { class: 'seats' }, v.players.map(p =>
          h('div', { class: ['seat', p.id === v.turn && 'turn', p.id === me && 'me'].filter(Boolean).join(' ') },
            h('div', { class: 'name' }, h('span', { class: 'rv-mini', style: { background: COLORS[p.index].fill, borderColor: COLORS[p.index].edge } }), p.name, p.bot ? ' 🤖' : ''),
            h('div', { class: 'small' }, `${COLORS[p.index].name}・${p.count}個`),
            h('div', { class: 'small muted' }, `${p.wins}勝`),
          ),
        )),
        (boardEl = h('div', { class: 'rv-board', style: { gridTemplateColumns: `repeat(${v.size}, minmax(0, 1fr))`, gridTemplateRows: `repeat(${v.size}, minmax(0, 1fr))` } }, cells)),
        v.phase === 'end'
          ? h('div', { class: 'result-box' },
              h('h3', {}, `🏆 ${v.winners.map(nameOf).join('・')} さんの勝ち！`),
              h('ol', {}, v.players.slice().sort((a, b) => b.count - a.count).map(p => h('li', {}, `${p.name}（${COLORS[p.index].name}）— ${p.count}個`))),
              me ? h('button', { class: 'btn primary', type: 'button', onclick: () => api.send({ type: 'restart' }) }, 'もう一局') : null,
            )
          : null,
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
