// みんなでドット絵パズルの画面
import { h } from '../../js/util.js';
import { LIVES, SIZES, SPEEDS } from './logic.js';

export function renderOptions(root, options, { editable, onChange }) {
  const sel = (label, key, entries) => h('div', { class: 'field' },
    h('label', {}, label),
    h('select', { class: 'input', disabled: !editable, onchange: e => onChange({ ...options, [key]: key === 'lives' ? Number(e.target.value) : e.target.value }) },
      entries.map(([v, t]) => h('option', { value: v, selected: String(options[key]) === String(v) }, t)),
    ),
  );
  root.replaceChildren(
    h('h2', { style: { margin: 0 } }, '🖼️ みんなでドット絵パズルの設定', editable ? '' : h('span', { class: 'small muted' }, '（ホストが決めます）')),
    sel('盤', 'size', Object.entries(SIZES)),
    sel('ライフ', 'lives', LIVES.map(n => [n, `${n}${n === 3 ? '（標準）' : ''}`])),
    sel('CPUの速さ', 'cpu', Object.entries(SPEEDS)),
  );
}

export function createUI(root, api) {
  let view = null;
  let tool = 'fill'; // fill | mark

  function render() {
    const v = view;
    const me = v.me;
    const { w, h: hh } = v;
    const playing = v.phase === 'play' && me;
    const rowDone = r => v.cells.slice(r * w, r * w + w).filter(x => x === 1).length === v.clues.rows[r].reduce((a, b) => a + b, 0);
    const colDone = c => Array.from({ length: hh }, (_, r) => v.cells[r * w + c]).filter(x => x === 1).length === v.clues.cols[c].reduce((a, b) => a + b, 0);

    const grid = [h('div', { class: 'dp-corner' })];
    for (let c = 0; c < w; c++) {
      grid.push(h('div', { class: 'dp-clue col' + (colDone(c) ? ' done' : '') }, (v.clues.cols[c].length ? v.clues.cols[c] : [0]).map(n => h('span', {}, String(n)))));
    }
    for (let r = 0; r < hh; r++) {
      grid.push(h('div', { class: 'dp-clue row' + (rowDone(r) ? ' done' : '') }, (v.clues.rows[r].length ? v.clues.rows[r] : [0]).map(n => h('span', {}, String(n)))));
      for (let c = 0; c < w; c++) {
        const i = r * w + c;
        const st = v.cells[i];
        const sol = v.solution ? v.solution[i] : null;
        const cls = ['dp-cell'];
        if (st === 1) cls.push('fill');
        else if (st === 2) cls.push('miss');
        else if (v.marks[i]) cls.push('mark');
        if (sol === 1 && st !== 1) cls.push('reveal');
        if (c % 5 === 4 && c < w - 1) cls.push('edge-r');
        if (r % 5 === 4 && r < hh - 1) cls.push('edge-b');
        if (v.last && v.last.cell === i) cls.push('last');
        const can = playing && st === 0;
        grid.push(h('button', {
          class: cls.join(' '),
          type: 'button',
          disabled: !can,
          dataset: { cell: String(i) },
          onclick: can ? () => api.send({ type: tool, cell: i }) : null,
          oncontextmenu: can ? e => { e.preventDefault(); api.send({ type: 'mark', cell: i }); } : null,
        }, st === 2 || (st === 0 && v.marks[i]) ? '✕' : ''));
      }
    }
    const board = h('div', { class: 'dp-board', style: { gridTemplateColumns: `auto repeat(${w}, minmax(0, 1fr))` } }, grid);

    const hearts = h('span', { class: 'dp-lives' }, Array.from({ length: v.maxLives }, (_, k) => (k < v.lives ? '❤️' : '🖤')).join(''));

    let status;
    if (v.phase === 'clear') status = h('strong', {}, `🎉 クリア！ 絵は「${v.title}」でした`);
    else if (v.phase === 'over') status = h('strong', {}, `😵 ライフがなくなりました。絵は「${v.title}」でした`);
    else status = h('span', {}, `塗ったマス ${v.filled} / ${v.need}`);

    const tools = playing
      ? h('div', { class: 'game-actions dp-tools' },
          h('button', { class: 'btn' + (tool === 'fill' ? ' primary' : ''), type: 'button', onclick: () => { tool = 'fill'; render(); } }, '■ 塗る'),
          h('button', { class: 'btn' + (tool === 'mark' ? ' primary' : ''), type: 'button', onclick: () => { tool = 'mark'; render(); } }, '✕ メモ'),
          h('span', { class: 'small muted' }, tool === 'mark' ? '✕は塗らないマスのメモ。もう一度押すと外れる' : 'パソコンは右クリックでも✕'),
        )
      : null;

    root.replaceChildren(
      h('div', { class: 'table dp' },
        h('div', { class: 'row', style: { justifyContent: 'space-between' } },
          h('strong', {}, `第${v.puzzleNo}問（${w}×${hh}）`),
          hearts,
        ),
        h('div', { style: { margin: '6px 0 8px' } }, status),
        board,
        tools,
        v.phase !== 'play'
          ? h('div', { class: 'result-box' },
              h('div', {}, `これまで: クリア ${v.cleared}・失敗 ${v.failed}`),
              me ? h('button', { class: 'btn primary', type: 'button', onclick: () => api.send({ type: 'next' }) }, '次の問題へ') : null,
            )
          : null,
        h('div', { class: 'seats dp-seats' }, v.players.map(p => h('div', { class: 'seat' + (p.id === me ? ' me' : '') },
          h('div', { class: 'name' }, p.name, p.bot ? ' 🤖' : ''),
          h('div', { class: 'small' }, `塗った ${p.contrib}`, p.misses ? `・ミス ${p.misses}` : ''),
        ))),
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
