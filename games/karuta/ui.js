// いろはかるたの画面
import { h } from '../../js/util.js';
import { CPU_SPEEDS, FIELD_SIZES } from './logic.js';

export function renderOptions(root, options, { editable, onChange }) {
  root.replaceChildren(
    h('h2', { style: { margin: 0 } }, '🎴 いろはかるたの設定', editable ? '' : h('span', { class: 'small muted' }, '（ホストが決めます）')),
    h('div', { class: 'field' },
      h('label', {}, '場に並べる札の数'),
      h('select', { class: 'input', disabled: !editable, onchange: e => onChange({ ...options, field: Number(e.target.value) }) },
        FIELD_SIZES.map(n => h('option', { value: n, selected: options.field === n }, `${n}枚${n === 20 ? '（標準）' : ''}`)),
      ),
    ),
    h('div', { class: 'field' },
      h('label', {}, 'CPU の速さ'),
      h('select', { class: 'input', disabled: !editable, onchange: e => onChange({ ...options, cpu: e.target.value }) },
        Object.entries(CPU_SPEEDS).map(([id, s]) => h('option', { value: id, selected: options.cpu === id }, s.label + (id === 'normal' ? '（標準）' : ''))),
      ),
    ),
  );
}

const CHAR_MS = 160; // 読み札が1文字出る間隔

export function createUI(root, api) {
  let view = null;
  let readKey = '';
  let readStart = 0;
  let readingEl = null;
  const timer = setInterval(() => {
    if (!readingEl || !view || view.phase !== 'read') return;
    readingEl.textContent = shown();
  }, 80);

  const shown = () => {
    const t = view.reading ?? '';
    if (view.phase !== 'read') return t;
    const n = Math.min(t.length, Math.floor((Date.now() - readStart) / CHAR_MS) + 1);
    return t.slice(0, n);
  };

  function render() {
    const v = view;
    const me = v.me;
    const nameOf = id => v.players.find(p => p.id === id)?.name ?? '?';
    const canGrab = me && v.phase === 'read' && !v.locked;

    let status;
    if (v.phase === 'read') status = v.locked ? h('strong', { class: 'kr-locked' }, '😣 お手つき！ この札はもう取れません') : h('strong', {}, '🟡 読み札の最初の音の札を、すばやく押そう');
    else if (v.phase === 'got') status = h('strong', {}, v.result.by ? `${nameOf(v.result.by)} さんが「${v.answer}」を取りました` : `「${v.answer}」はだれも取れませんでした`);
    else status = h('strong', {}, `🏆 ${v.winners.map(nameOf).join('・')} さんの勝ち！`);

    readingEl = h('span', { class: 'kr-text' }, v.phase === 'end' ? '' : shown());
    const board = h('div', { class: 'kr-field' }, v.field.map(c => c
      ? h(canGrab ? 'button' : 'div', {
          class: ['kr-card', v.phase === 'got' && v.result.card === c.id && 'hit'].filter(Boolean).join(' '),
          type: canGrab ? 'button' : null, dataset: { card: c.id, kana: c.kana },
          onclick: canGrab ? () => api.send({ type: 'grab', card: c.id }) : null, 'aria-label': `${c.kana}の札`,
        }, h('span', {}, c.kana))
      : h('div', { class: 'kr-card empty' })));

    root.replaceChildren(
      h('div', { class: 'table' },
        h('div', { class: 'row', style: { justifyContent: 'space-between' } },
          h('strong', {}, `第${v.games}回`),
          h('span', { class: 'small muted' }, v.phase === 'end' ? '終わり' : `${v.readNo + 1}/${v.total}枚目`),
        ),
        v.phase !== 'end'
          ? h('div', { class: 'result-box kr-read' },
              h('span', { class: 'small muted' }, '読み札'),
              readingEl,
              v.phase === 'got' ? h('span', { class: 'kr-ans' }, `→「${v.answer}」`) : null,
            )
          : null,
        h('div', { style: { margin: '6px 0 8px' } }, status),
        board,
        v.phase === 'got' && me ? h('div', { class: 'game-actions' }, h('button', { class: 'btn primary', type: 'button', onclick: () => api.send({ type: 'next' }) }, '次の札へ')) : null,
        h('div', { class: 'seats' }, v.players.map(p =>
          h('div', { class: ['seat', p.id === me && 'me', p.locked && v.phase === 'read' && 'kr-out'].filter(Boolean).join(' ') },
            h('div', { class: 'name' }, p.name, p.bot ? ' 🤖' : ''),
            h('div', { class: 'small' }, `🎴 ${p.taken}枚`, p.misses ? h('span', { class: 'kr-miss' }, ` お手つき${p.misses}`) : ''),
            h('div', { class: 'small muted' }, `${p.score}点${p.wins ? `・${p.wins}勝` : ''}`),
          ),
        )),
        v.phase === 'end'
          ? h('div', { class: 'result-box' },
              h('h3', {}, `🏆 ${v.winners.map(nameOf).join('・')} さんの勝ち！`),
              h('ol', {}, v.players.slice().sort((a, b) => b.score - a.score).map(p => h('li', {}, `${p.name} — ${p.score}点（${p.taken}枚・お手つき${p.misses}）`))),
              me ? h('button', { class: 'btn primary', type: 'button', onclick: () => api.send({ type: 'restart' }) }, 'もう一回') : null,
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
      const k = `${next.games}-${next.readNo}`;
      if (k !== readKey) { readKey = k; readStart = Date.now(); }
      view = next;
      render();
    },
    destroy() {
      clearInterval(timer);
      root.replaceChildren();
    },
  };
}
