// みんなで宝さがしの画面
import { h } from '../../js/util.js';
import { LEVELS, MARKS, N, TERRAINS } from './logic.js';

export function renderOptions(root, options, { editable, onChange }) {
  root.replaceChildren(
    h('h2', { style: { margin: 0 } }, '🗺️ みんなで宝さがしの設定', editable ? '' : h('span', { class: 'small muted' }, '（ホストが決めます）')),
    h('div', { class: 'field' },
      h('label', {}, 'むずかしさ'),
      h('select', { class: 'input', disabled: !editable, onchange: e => onChange({ ...options, level: e.target.value }) },
        Object.entries(LEVELS).map(([id, l]) => h('option', { value: id, selected: options.level === id }, `${l.label}（シャベル${l.digs}本・${l.turns}手）`)),
      ),
    ),
  );
}

const T = Object.fromEntries(TERRAINS.map(t => [t.id, t]));

export function createUI(root, api) {
  let view = null;
  let mode = 'erase';
  let sel = [];
  let digSel = null;

  function render() {
    const v = view;
    const me = v.me;
    const nameOf = id => v.players.find(p => p.id === id)?.name ?? '?';
    const myTurn = me && v.phase === 'play' && v.turn === me;
    const erasable = new Set(v.myErasable);
    if (!myTurn) { sel = []; digSel = null; }
    sel = sel.filter(i => erasable.has(i));
    const markAt = Object.fromEntries(Object.entries(v.marks).map(([m, i]) => [i, MARKS.find(x => x.id === m).icon]));

    let status;
    if (v.phase === 'won') status = h('strong', {}, '🎉 宝を掘り当てた！ みんなの勝ち！');
    else if (v.phase === 'lost') status = h('strong', {}, '😢 宝は見つからなかった…');
    else if (myTurn) status = h('strong', {}, mode === 'erase' ? '✖️ あなたの番。自分のヒントで「宝がない」とわかるマスを3つまで消そう' : '⛏️ あなたの番。掘るマスを選ぼう');
    else status = h('span', {}, `${nameOf(v.turn)} さんが考えています（さがしている間はチャットできません）`);

    const grid = h('div', { class: 'tr-map' }, v.terrain.map((t, i) => {
      const g = v.gone[i];
      const isT = v.treasure === i;
      const can = myTurn && !g && (mode === 'erase' ? erasable.has(i) : true);
      const cls = ['tr-cell', g === 'x' && 'gone', g === 'dug' && 'dug', sel.includes(i) && 'sel', digSel === i && 'digsel', isT && 'treasure', can && 'can', v.last?.cells?.includes(i) && 'recent', v.last?.cell === i && 'recent'].filter(Boolean).join(' ');
      return h('button', {
        class: cls,
        type: 'button',
        disabled: !can,
        title: T[t].name,
        style: { background: T[t].css },
        dataset: { cell: String(i) },
        onclick: can ? () => {
          if (mode === 'erase') sel = sel.includes(i) ? sel.filter(x => x !== i) : sel.length < 3 ? [...sel, i] : sel;
          else digSel = digSel === i ? null : i;
          render();
        } : null,
      },
        h('span', { class: 'tr-t' }, T[t].icon),
        markAt[i] ? h('span', { class: 'tr-m' }, markAt[i]) : null,
        isT ? h('span', { class: 'tr-x' }, '💰') : g === 'dug' ? h('span', { class: 'tr-x' }, '🕳️') : g === 'x' ? h('span', { class: 'tr-x' }, '✖') : null,
      );
    }));

    const legend = h('div', { class: 'tr-legend small' }, TERRAINS.map(t => h('span', {}, h('span', { class: 'tr-sw', style: { background: t.css } }), `${t.icon}${t.name}`)), MARKS.map(m => h('span', {}, `${m.icon}${m.name}`)));

    const controls = myTurn
      ? h('div', { class: 'tr-controls' },
          h('div', { class: 'tr-modes' },
            h('button', { class: 'btn' + (mode === 'erase' ? ' primary' : ''), type: 'button', onclick: () => { mode = 'erase'; digSel = null; render(); } }, '✖️ 消す'),
            h('button', { class: 'btn' + (mode === 'dig' ? ' primary' : ''), type: 'button', onclick: () => { mode = 'dig'; sel = []; render(); } }, '⛏️ 掘る'),
          ),
          mode === 'erase'
            ? h('div', { class: 'game-actions' },
                h('button', { class: 'btn primary', type: 'button', disabled: !sel.length, onclick: () => { const cells = sel; sel = []; api.send({ type: 'erase', cells }); } }, sel.length ? `${sel.length}マス消す` : '消すマスを選んでください'),
                h('span', { class: 'small muted' }, `明るく光るマスが、あなたのヒントで消せるマス（${erasable.size}マス）`),
              )
            : h('div', { class: 'game-actions' },
                h('button', { class: 'btn primary', type: 'button', disabled: digSel === null, onclick: () => { const cell = digSel; digSel = null; api.send({ type: 'dig', cell }); } }, digSel === null ? '掘るマスを選んでください' : 'ここを掘る！'),
                h('span', { class: 'small muted' }, `はずれるとシャベルが1本へる（残り ${v.digs}本）`),
              ),
        )
      : null;

    const clues = me
      ? h('div', { class: 'result-box tr-clues' },
          h('strong', {}, '🤫 あなたのヒント（ほかの人には見えない）'),
          h('ul', {}, v.myClues.map(c => h('li', {}, c))),
        )
      : null;

    const end = v.phase !== 'play'
      ? h('div', { class: 'result-box' },
          h('h3', {}, v.phase === 'won' ? '🎉 みんなの勝ち！' : '😢 残念…'),
          h('div', { class: 'small' }, 'みんなのヒント:'),
          h('ul', { class: 'small' }, v.allClues.flatMap(x => x.clues.map(c => h('li', {}, `${nameOf(x.by)}: ${c}`)))),
          h('div', { class: 'small muted' }, `これまで: 成功 ${v.cleared}・失敗 ${v.failed}`),
          me ? h('button', { class: 'btn primary', type: 'button', onclick: () => api.send({ type: 'restart' }) }, '次の地図へ') : null,
        )
      : null;

    root.replaceChildren(
      h('div', { class: 'table tr' },
        h('div', { class: 'row', style: { justifyContent: 'space-between' } },
          h('strong', {}, `第${v.games}の地図（${v.level}）`),
          h('span', { class: 'tr-res' }, `⛏️×${v.digs}　⏳残り${v.turnsLeft}手`),
        ),
        h('div', { style: { margin: '6px 0 8px' } }, status),
        end,
        clues,
        grid,
        legend,
        controls,
        h('div', { class: 'seats' }, v.players.map(p => h('div', { class: ['seat', p.id === v.turn && v.phase === 'play' && 'turn', p.id === me && 'me'].filter(Boolean).join(' ') },
          h('div', { class: 'name' }, p.name, p.bot ? ' 🤖' : ''),
          h('div', { class: 'small muted' }, `ヒント ${p.clueCount}つ`),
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
      if (view && next.games !== view.games) { mode = 'erase'; sel = []; digSel = null; }
      view = next;
      render();
    },
    destroy() {
      root.replaceChildren();
    },
  };
}
