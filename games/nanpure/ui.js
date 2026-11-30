// みんなでナンプレの画面
import { h } from '../../js/util.js';
import { BOX, COL, LEVELS, LIVES, ROW, candidates } from './logic.js';

export function renderOptions(root, options, { editable, onChange }) {
  root.replaceChildren(
    h('h2', { style: { margin: 0 } }, '🔢 みんなでナンプレの設定', editable ? '' : h('span', { class: 'small muted' }, '（ホストが決めます）')),
    h('div', { class: 'field' },
      h('label', {}, 'むずかしさ'),
      h('select', { class: 'input', disabled: !editable, onchange: e => onChange({ ...options, level: e.target.value }) },
        Object.entries(LEVELS).map(([id, l]) => h('option', { value: id, selected: options.level === id }, `${l.label}（ヒント${l.givens}マス）${id === 'normal' ? '・標準' : ''}`)),
      ),
    ),
    h('div', { class: 'field' },
      h('label', {}, 'チームのライフ（まちがえられる回数）'),
      h('select', { class: 'input', disabled: !editable, onchange: e => onChange({ ...options, lives: Number(e.target.value) }) },
        LIVES.map(n => h('option', { value: n, selected: options.lives === n }, `${n}${n === 3 ? '（標準）' : ''}`)),
      ),
    ),
  );
}

export function createUI(root, api) {
  let view = null;
  let sel = null; // 選んでいるマス
  let memoMode = false;
  let memos = {}; // マス → 自分だけのメモ（Set）。画面だけで持つ
  let lastGame = 0;
  let missSeq = 0, missAt = 0, missTimer = null;

  function place(n) {
    const v = view;
    if (sel === null || v.phase !== 'play' || !v.me || v.grid[sel]) return;
    if (memoMode) {
      const s = new Set(memos[sel] ?? []);
      if (s.has(n)) s.delete(n); else s.add(n);
      memos[sel] = s;
      return render();
    }
    api.send({ type: 'place', cell: sel, n });
  }

  function onKey(e) {
    if (!view || e.target.closest?.('input, textarea, select')) return;
    if (/^[1-9]$/.test(e.key)) { place(Number(e.key)); e.preventDefault(); return; }
    const mv = { ArrowUp: -9, ArrowDown: 9, ArrowLeft: -1, ArrowRight: 1 }[e.key];
    if (mv !== undefined) {
      sel = sel === null ? 40 : Math.min(80, Math.max(0, sel + mv));
      e.preventDefault();
      render();
    }
  }
  document.addEventListener('keydown', onKey);

  function render() {
    const v = view;
    const me = v.me;
    const nameOf = id => v.players.find(p => p.id === id)?.name ?? '?';
    const selN = sel !== null ? v.grid[sel] : 0;
    const missing = sel !== null && !v.grid[sel];
    const showMiss = v.miss && Date.now() - missAt < 1600 && v.miss.seq === missSeq;

    const cells = v.grid.map((n, i) => {
      const peer = sel !== null && i !== sel && (ROW(i) === ROW(sel) || COL(i) === COL(sel) || BOX(i) === BOX(sel));
      const shown = n || (v.solution && v.solution[i]);
      const cls = [
        'np-cell',
        v.given[i] ? 'given' : n ? 'placed' : '',
        !n && v.solution ? 'answer' : '',
        i === sel && 'sel',
        peer && 'peer',
        selN && n === selN && 'same',
        v.last?.cell === i && 'last',
        showMiss && v.miss.cell === i && 'miss',
        COL(i) % 3 === 2 && COL(i) < 8 && 'br',
        ROW(i) % 3 === 2 && ROW(i) < 8 && 'bb',
      ].filter(Boolean).join(' ');
      const memo = !n && memos[i]?.size
        ? h('span', { class: 'np-memo' }, Array.from({ length: 9 }, (_, k) => h('i', {}, memos[i].has(k + 1) ? String(k + 1) : '')))
        : null;
      return h('button', {
        class: cls, type: 'button', dataset: { cell: i },
        'aria-label': `${ROW(i) + 1}行${COL(i) + 1}列 ${n || '空き'}`,
        onclick: () => { sel = sel === i ? null : i; render(); },
      }, showMiss && v.miss.cell === i ? String(v.miss.n) : shown ? String(shown) : memo ?? '');
    });

    // 数字ごとの残り
    const left = Array.from({ length: 10 }, () => 9);
    for (const n of v.grid) if (n) left[n]--;
    const canPlay = v.phase === 'play' && me;
    const pad = canPlay
      ? h('div', { class: 'np-pad' },
          Array.from({ length: 9 }, (_, k) => k + 1).map(n => h('button', {
            class: ['btn', 'np-num', !left[n] && 'done'].filter(Boolean).join(' '), type: 'button', disabled: !left[n] || !missing,
            onclick: () => place(n),
          }, h('strong', {}, String(n)), h('small', {}, left[n] ? `残${left[n]}` : '✓'))),
          h('button', { class: ['btn', 'np-tool', memoMode && 'primary'].filter(Boolean).join(' '), type: 'button', 'aria-pressed': String(memoMode), onclick: () => { memoMode = !memoMode; render(); } }, memoMode ? '✏️ メモ中' : '✏️ メモ'),
          h('button', { class: 'btn np-tool', type: 'button', disabled: !missing || !memos[sel]?.size, onclick: () => { delete memos[sel]; render(); } }, '🧽 メモを消す'),
          h('button', { class: 'btn np-tool', type: 'button', disabled: !missing, onclick: () => { memos[sel] = new Set(candidatesList(v.grid, sel)); render(); } }, '💡 候補をメモ'),
        )
      : null;

    let status;
    if (v.phase === 'play') status = h('span', {}, sel === null ? 'マスを選んでから数字を押そう（パソコンは数字キーと矢印キーも使える）' : v.grid[sel] ? '空いたマスを選ぼう' : memoMode ? '✏️ メモ: 押した数字を自分だけのメモに書く' : '数字を押すと入る。まちがえるとチームのライフが減る');
    else if (v.phase === 'won') status = h('strong', {}, '🎉 クリア！ みんなで解きました');
    else status = h('strong', {}, '💔 ライフがなくなりました。うすい数字が答えです');

    root.replaceChildren(
      h('div', { class: 'table' },
        h('div', { class: 'row', style: { justifyContent: 'space-between', alignItems: 'center' } },
          h('strong', {}, `第${v.games}問・${LEVELS[v.level].label}`),
          h('span', { class: 'np-lives', 'aria-label': `ライフ ${v.lives}` }, '❤️'.repeat(Math.max(0, v.lives)) + '🤍'.repeat(Math.max(0, v.maxLives - v.lives))),
        ),
        h('div', { style: { margin: '6px 0' } }, status),
        showMiss ? h('div', { class: 'small np-misstext' }, `✖ ${nameOf(v.miss.by)} さんの「${v.miss.n}」はちがいました`) : null,
        h('div', { class: 'np-grid' }, cells),
        pad,
        h('div', { class: 'seats' }, v.players.map(p =>
          h('div', { class: ['seat', p.id === me && 'me'].filter(Boolean).join(' ') },
            h('div', { class: 'name' }, p.name, p.bot ? ' 🤖' : ''),
            h('div', { class: 'small' }, `✅ ${p.filled}マス`),
            h('div', { class: 'small muted' }, p.misses ? `✖ ${p.misses}回` : '　'),
          ),
        )),
        v.phase !== 'play'
          ? h('div', { class: 'result-box' },
              h('h3', {}, v.phase === 'won' ? `🎉 クリア！（これまで ${v.clears}問クリア）` : '💔 失敗…'),
              me ? h('button', { class: 'btn primary', type: 'button', onclick: () => api.send({ type: 'restart' }) }, '次の問題へ') : null,
            )
          : null,
        h('details', { style: { marginTop: '12px' } },
          h('summary', { class: 'small' }, 'ルール'),
          h('ol', { class: 'small' }, api.rules.map(r => h('li', {}, r))),
        ),
      ),
    );
  }

  const candidatesList = (grid, i) => {
    const m = candidates(grid, i);
    return Array.from({ length: 9 }, (_, k) => k + 1).filter(n => m & (1 << n));
  };

  return {
    update(next) {
      if (next.games !== lastGame) { memos = {}; sel = null; lastGame = next.games; }
      // 埋まったマスのメモは消す
      for (const k of Object.keys(memos)) if (next.grid[k]) delete memos[k];
      if (next.miss && next.miss.seq !== missSeq) {
        missSeq = next.miss.seq;
        missAt = Date.now();
        clearTimeout(missTimer);
        missTimer = setTimeout(() => view && render(), 1700);
      }
      view = next;
      render();
    },
    destroy() {
      document.removeEventListener('keydown', onKey);
      clearTimeout(missTimer);
      root.replaceChildren();
    },
  };
}
