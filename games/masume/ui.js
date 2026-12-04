// さいころマス目の画面
import { h } from '../../js/util.js';
import { CELLS, HANDS, LINES, SIZE, handOf, handPts, scoreGrid } from './logic.js';

const FACE = ['', '⚀', '⚁', '⚂', '⚃', '⚄', '⚅'];
const HAND_NAME = Object.fromEntries(HANDS.map(x => [x.id, x.name]));
const SHORT = { five: '5カード', four: '4カード', full: 'フルハウス', straight: 'ストレート', three: '3カード', twopair: '2ペア', pair: 'ペア' };

function gridEl(grid, { onclick = null, last = null, mini = false } = {}) {
  const sc = scoreGrid(grid);
  const rowHand = r => sc.lines[r];
  const colHand = c => sc.lines[SIZE + c];
  const tag = l => h('span', { class: ['ms-tag', l.pts && 'on'].filter(Boolean).join(' ') }, l.hand ? (mini ? String(l.pts) : `${SHORT[l.hand]} ${l.pts}`) : mini ? '' : '—');
  const rows = [];
  for (let r = 0; r < SIZE; r++) {
    const cells = [];
    for (let c = 0; c < SIZE; c++) {
      const i = r * SIZE + c;
      const n = grid[i];
      const can = onclick && !n;
      cells.push(h(can ? 'button' : 'span', {
        class: ['ms-cell', n && 'filled', can && 'can', last === i && 'last'].filter(Boolean).join(' '),
        type: can ? 'button' : null, onclick: can ? () => onclick(i) : null, dataset: { cell: i },
        'aria-label': n ? String(n) : '空き',
      }, n ? String(n) : ''));
    }
    cells.push(tag(rowHand(r)));
    rows.push(...cells);
  }
  for (let c = 0; c < SIZE; c++) rows.push(tag(colHand(c)));
  rows.push(h('span', { class: 'ms-total' }, `${sc.total}`));
  return h('div', { class: ['ms-grid', mini && 'mini'].filter(Boolean).join(' ') }, rows);
}

export function createUI(root, api) {
  let view = null;

  function render() {
    const v = view;
    const me = v.me;
    const nameOf = id => v.players.find(p => p.id === id)?.name ?? '?';
    const mine = v.players.find(p => p.id === me);
    const sum = v.dice[0] + v.dice[1];
    const canPlace = me && v.phase === 'place' && v.myPlaced === null;
    const waiting = v.players.filter(p => !p.placed).map(p => p.name);

    let status;
    if (v.phase === 'place') status = canPlace ? h('strong', {}, `🟡 「${sum}」を書くマスを選ぼう`) : h('span', {}, `ほかの人が書くのを待っています（${waiting.join('・')}）`);
    else status = h('strong', {}, `🏆 ${v.winners.map(nameOf).join('・')} さんの勝ち！`);

    const others = v.players.filter(p => p.id !== me);
    root.replaceChildren(
      h('div', { class: 'table' },
        h('div', { class: 'row', style: { justifyContent: 'space-between' } },
          h('strong', {}, `第${v.games}回`),
          h('span', { class: 'small muted' }, v.phase === 'place' ? `${v.rollNo}/${CELLS}投目` : '終わり'),
        ),
        v.phase === 'place'
          ? h('div', { class: 'result-box ms-roll' },
              h('span', { class: 'ms-dice', 'aria-hidden': 'true' }, FACE[v.dice[0]], FACE[v.dice[1]]),
              h('span', {}, `${v.dice[0]} ＋ ${v.dice[1]} ＝ `, h('strong', { class: 'ms-sum' }, String(sum))),
            )
          : null,
        h('div', { style: { margin: '6px 0 8px' } }, status),
        v.phase === 'end'
          ? h('div', { class: 'result-box' },
              h('h3', {}, `🏆 ${v.winners.map(nameOf).join('・')} さんの勝ち！`),
              h('ol', {}, v.players.slice().sort((a, b) => b.score - a.score).map(p => h('li', {}, `${p.name} — ${p.score}点`))),
              me ? h('button', { class: 'btn primary', type: 'button', onclick: () => api.send({ type: 'restart' }) }, 'もう一回') : null,
            )
          : null,
        mine
          ? h('div', {},
              h('strong', {}, `あなたのマス — ${mine.score}点`),
              gridEl(mine.grid, { onclick: canPlace ? i => api.send({ type: 'place', cell: i }) : null, last: v.myPlaced ?? v.last[me] }),
            )
          : h('p', { class: 'muted' }, '👀 観戦中です'),
        others.length
          ? h('div', { class: 'ms-others' }, others.map(p => h('div', { class: 'ms-other' },
              h('div', { class: 'small' }, p.name, p.bot ? ' 🤖' : '', ` ${p.score}点`, v.phase === 'place' ? (p.placed ? ' ✅' : ' ⏳') : '', p.wins ? ` ・${p.wins}勝` : ''),
              gridEl(p.grid, { mini: true, last: v.last[p.id] }),
            )))
          : null,
        h('details', { style: { marginTop: '12px' } },
          h('summary', { class: 'small' }, '役と点数'),
          h('ul', { class: 'small' }, HANDS.map(x => h('li', {}, `${x.name} … ${x.pts}点`))),
          h('ol', { class: 'small' }, api.rules.map(r => h('li', {}, r))),
        ),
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
