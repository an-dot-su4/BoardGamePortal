// のびのびヘビの画面
import { h } from '../../js/util.js';
import { DIRS, nextCell } from './logic.js';

export const COLORS = ['#e53935', '#1e88e5', '#43a047', '#f9a825'];
const FACES = ['🐍', '🐲', '🦎', '🐉'];
const ARROW = { up: '↑', down: '↓', left: '←', right: '→' };
const KEYS = { ArrowUp: 'up', ArrowDown: 'down', ArrowLeft: 'left', ArrowRight: 'right' };

export function createUI(root, api) {
  let view = null;

  const move = dir => {
    const v = view;
    if (v && v.me && v.turn === v.me && v.options.includes(dir)) api.send({ type: 'move', dir });
  };
  function onKey(e) {
    if (e.target.closest?.('input, textarea, select')) return;
    const dir = KEYS[e.key];
    if (dir && view?.turn === view?.me) { e.preventDefault(); move(dir); }
  }
  document.addEventListener('keydown', onKey);

  function render() {
    const v = view;
    const me = v.me;
    const nameOf = id => v.players.find(p => p.id === id)?.name ?? '?';
    const myTurn = me && v.phase === 'play' && v.turn === me;
    const mine = v.players.find(p => p.id === me);
    const n = v.size;
    // 自分の番なら、伸ばせるマス → 向き
    const targets = {};
    if (myTurn) for (const d of v.options) targets[nextCell({ size: n }, mine.head, d)] = d;
    const headOf = Object.fromEntries(v.players.filter(p => p.alive).map(p => [p.head, p]));

    const cells = v.board.map((x, i) => {
      const t = targets[i];
      const head = headOf[i];
      const style = x !== null && x >= 0 ? { background: COLORS[x] } : null;
      return h(t ? 'button' : 'div', {
        class: ['hb-cell', x === -1 && 'rock', x !== null && x >= 0 && 'body', head && 'head', t && 'can', v.last?.to === i && 'last'].filter(Boolean).join(' '),
        style, type: t ? 'button' : null, onclick: t ? () => move(t) : null, dataset: t ? { dir: t } : {},
        'aria-label': t ? `${ARROW[t]} へ伸ばす` : null,
      }, head ? FACES[head.index] : x === -1 ? '🪨' : t ? ARROW[t] : '');
    });

    let status;
    if (v.phase === 'end') status = h('strong', {}, v.winners.length ? `🏆 ${v.winners.map(nameOf).join('・')} さんの勝ち！` : '引き分け');
    else if (myTurn) status = h('strong', {}, '🟡 あなたの番です。光っているマスか矢印でヘビを伸ばそう');
    else if (mine && !mine.alive) status = h('span', {}, '💥 あなたは脱落しました。最後まで見守ろう');
    else status = h('span', {}, `${nameOf(v.turn)} さんの番です`);

    root.replaceChildren(
      h('div', { class: 'table' },
        h('div', { class: 'row', style: { justifyContent: 'space-between' } },
          h('strong', {}, `第${v.games}戦`),
          h('span', { class: 'small muted' }, '動けなくなったら脱落。最後まで残った人の勝ち'),
        ),
        h('div', { style: { margin: '6px 0 8px' } }, status),
        h('div', { class: 'seats' }, v.players.map(p =>
          h('div', { class: ['seat', p.id === v.turn && 'turn', p.id === me && 'me', !p.alive && 'hb-dead'].filter(Boolean).join(' ') },
            h('div', { class: 'name' }, h('span', { class: 'hb-dot', style: { background: COLORS[p.index] } }), p.name, p.bot ? ' 🤖' : ''),
            h('div', { class: 'small' }, p.alive ? `${FACES[p.index]} 長さ ${p.length}` : `💥 脱落（長さ ${p.length}）`),
            h('div', { class: 'small muted' }, `${p.wins}勝`),
          ),
        )),
        h('div', { class: 'hb-board', style: { gridTemplateColumns: `repeat(${n}, minmax(0, 1fr))`, gridTemplateRows: `repeat(${n}, minmax(0, 1fr))` } }, cells),
        myTurn
          ? h('div', { class: 'hb-pad' }, ['up', 'left', 'down', 'right'].map(d => h('button', {
              class: ['btn', `hb-${d}`].join(' '), type: 'button', disabled: !v.options.includes(d), onclick: () => move(d), 'aria-label': `${ARROW[d]} へ伸ばす`,
            }, ARROW[d])))
          : null,
        v.phase === 'end'
          ? h('div', { class: 'result-box' },
              h('h3', {}, v.winners.length ? `🏆 ${v.winners.map(nameOf).join('・')} さんの勝ち！` : '引き分け'),
              h('ol', {}, [...v.winners, ...v.out.slice().reverse()].map(id => h('li', {}, `${nameOf(id)}（長さ ${v.players.find(p => p.id === id).length}）`))),
              me ? h('button', { class: 'btn primary', type: 'button', onclick: () => api.send({ type: 'restart' }) }, 'もう一戦') : null,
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
      document.removeEventListener('keydown', onKey);
      root.replaceChildren();
    },
  };
}
